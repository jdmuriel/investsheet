import { describe, expect, it } from 'vitest';
import { apiDate, dividendBreakdown, dividendShares, fitFxRate, grossFromNet, normalizeName, proposeOperations, selectedByDefault, type MiSnapshot, type ProposeContext } from './myinvestor.ts';

// Todos los datos de estas pruebas son inventados.
const SECURITIES: Record<string, number> = { ES0000000001: 1, US0000000002: 2 };

function snapshot(parts: Partial<MiSnapshot>): MiSnapshot {
	return { format: 'investsheet-myinvestor', version: 1, fetchedAt: '2026-06-30T10:00:00Z', account: { id: 'A1', alias: 'Cuenta', iban: 'ES00', currency: 'EUR' }, from: '2026-01-01', to: '2026-06-30', flows: [], events: [], orders: [], ...parts };
}
function context(parts: Partial<ProposeContext> = {}): ProposeContext {
	return { findSecurity: (isin) => SECURITIES[isin] ?? null, imported: new Map(), existing: [], fxOn: (currency) => (currency === 'USD' ? 1.1 : null), ...parts };
}

const acmeDividend = {
	flow: { reference: 'F1', operationClass: 'RENDIMIENTOS DE VALORES', operationType: 'ABONO DE DIVIDENDO', operationDate: '2026-02-10T09:00:00.000Z', concept: 'ACME SA @', amount: 8.1, currency: 'EUR', operationRef: 'ACME SA @ 20 0001' },
	event: {
		eventId: 'E1',
		eventType: 'DE',
		isin: 'ES0000000001',
		ticker: 'ACME',
		toolDescription: 'ACME SA',
		operationDate: '2026-02-09',
		detail: { eventType: 'DE', eventCurrency: 'EUR', originEmissionIsin: 'ES0000000001', taxSharesMarketExpenses: '0.5', taxSharesOriginWithholding: '0', taxSharesDestinationWithholding: '0.095', marketExpensesPercent: 0 }
	}
};

describe('utilidades', () => {
	it('lee fechas de la API en hora de Madrid', () => {
		expect(apiDate('2026-02-09')).toBe('2026-02-09');
		expect(apiDate('20260209')).toBe('2026-02-09');
		expect(apiDate('2026-02-09T23:30:00.000Z')).toBe('2026-02-10');
		expect(apiDate(Date.UTC(2026, 1, 9, 12))).toBe('2026-02-09');
		expect(apiDate('')).toBe('');
	});
	it('saca el nombre del concepto, sin títulos ni anulación', () => {
		expect(normalizeName('ACME SA @ 20')).toBe('ACME SA');
		expect(normalizeName('ANUL. ACME  SA @ 20')).toBe('ACME SA');
		expect(normalizeName('acme sa @')).toBe('ACME SA');
	});
	it('saca los títulos del concepto o del final de la referencia del dividendo', () => {
		expect(dividendShares('ACME SA @ 20')).toBe(20);
		expect(dividendShares('0000000011ACME SA @ 20            12345678900001')).toBe(20);
		expect(dividendShares('ACME SA @ 20 0001')).toBe(20);
		expect(dividendShares('ACME SA @ 2.5 0001')).toBe(2.5);
		expect(dividendShares('ACME SA')).toBeNull();
	});
	it('ajusta el cambio para que el neto en euros cuadre al céntimo', () => {
		const { rate, fees } = fitFxRate(1000, 150, 773);
		expect(fees).toBe(0);
		expect(Math.round(1000 / rate) - Math.round(150 / rate)).toBe(773);
		expect(Math.abs(rate - 850 / 773)).toBeLessThan(1e-3);
	});
});

describe('dividendos', () => {
	it('cruza el abono con el evento y desglosa bruto y retenciones', () => {
		const [p] = proposeOperations(snapshot({ flows: [acmeDividend.flow], events: [acmeDividend.event] }), context());
		expect(p).toMatchObject({ key: 'myinvestor:mov:F1', date: '2026-02-10', type: 'DIVIDENDOS', securityId: 1, cash: 810, status: 'nueva' });
		expect(p.fields).toEqual({ quantity: '20', price: '0.5', currency: 'EUR', amount: '10', whtSource: '0', whtDest: '1.9', cashTotal: '8.1' });
		expect(selectedByDefault(p)).toBe(true);
	});

	it('un dividendo en dólares deduce el cambio del neto abonado', () => {
		const flow = { reference: 'F2', operationClass: 'RENDIMIENTOS DE VALORES', operationType: 'ABONO DE DIVIDENDO', operationDate: '2026-03-15', concept: 'WIDGET INC', amount: '7.73', operationRef: 'WIDGET INC @ 10 0002' };
		const event = { eventId: 'E2', eventType: 'DE', isin: 'US0000000002', toolDescription: 'WIDGET INC', operationDate: '2026-03-13', detail: { eventType: 'DE', eventCurrency: 'USD', taxSharesMarketExpenses: 1, taxSharesOriginWithholding: 0.15, taxSharesDestinationWithholding: 0 } };
		const [p] = proposeOperations(snapshot({ flows: [flow], events: [event] }), context({ fxOn: () => 1.1 }));
		expect(p).toMatchObject({ type: 'DIVIDENDOS', securityId: 2, cash: 773, status: 'nueva' });
		expect(p.fields).toMatchObject({ currency: 'USD', amount: '10', whtSource: '1.5', whtDest: '0', cashTotal: '7.73' });
		expect(Number(p.fields.fxRate)).toBeCloseTo(8.5 / 7.73, 3);
	});

	it('avisa si el cambio deducido se aleja del BCE', () => {
		const flow = { reference: 'F2', operationClass: 'RENDIMIENTOS DE VALORES', operationDate: '2026-03-15', concept: 'WIDGET INC', amount: 7.73, operationRef: 'WIDGET INC @ 10 0002' };
		const event = { eventId: 'E2', eventType: 'DE', isin: 'US0000000002', toolDescription: 'WIDGET INC', operationDate: '2026-03-13', detail: { eventCurrency: 'USD', taxSharesMarketExpenses: 1, taxSharesOriginWithholding: 0.15, taxSharesDestinationWithholding: 0 } };
		const [p] = proposeOperations(snapshot({ flows: [flow], events: [event] }), context({ fxOn: () => 1.3 }));
		expect(p.status).toBe('revisar');
		expect(p.notes[0]).toMatch(/BCE/);
	});

	it('sin evento propone el neto para completarlo a mano', () => {
		const [p] = proposeOperations(snapshot({ flows: [acmeDividend.flow] }), context());
		expect(p).toMatchObject({ type: 'DIVIDENDOS', status: 'incompleta', fields: { amount: '8.1', cashTotal: '8.1', quantity: '20' } });
		expect(selectedByDefault(p)).toBe(false);
	});

	it('explica por qué falta el desglose', () => {
		const note = (events: object[]) => proposeOperations(snapshot({ flows: [acmeDividend.flow], events: events as MiSnapshot['events'] }), context())[0].notes.join(' ');
		expect(note([])).toMatch(/ningún dividendo/);
		expect(note([{ ...acmeDividend.event, detail: null, detailError: 'MyInvestor respondió 500' }])).toMatch(/No se pudo descargar el detalle del evento \(MyInvestor respondió 500\)/);
	});

	it('absorbe en la retención en destino un céntimo de redondeo a favor', () => {
		const [p] = proposeOperations(snapshot({ flows: [{ ...acmeDividend.flow, amount: 8.11 }], events: [acmeDividend.event] }), context());
		expect(p.fields).toMatchObject({ amount: '10', whtDest: '1.89', cashTotal: '8.11' });
	});
});

describe('dividendos con el formato de MyInvestor', () => {
	// Como llegan: el concepto con los títulos y la referencia de ancho fijo con el nombre en medio.
	const credit = (reference: string, date: string, name: string, shares: number, amount: number) => ({
		reference,
		operationClass: 'RENDIMIENTOS DE VALORES',
		operationType: 'ABONO DE DIVIDENDO',
		operationDate: `${date}T00:00:00.000Z`,
		concept: `${name} @ ${shares}`,
		amount,
		operationRef: `00000000110000${reference}${name} @ ${shares}          99990000${date.replaceAll('-', '')}0`
	});
	const widgetEvent = (date: string, gross: number) => ({
		eventId: `E-${date}`,
		eventType: 'DE',
		isin: 'US0000000002',
		ticker: 'WDG US',
		toolDescription: 'WIDGET INC',
		operationDate: `${date}T00:00:00Z`,
		detail: { eventCurrency: 'USD', taxSharesMarketExpenses: gross, taxSharesOriginWithholding: gross * 0.15, taxSharesDestinationWithholding: gross * 0.85 * 0.19, originWithholdingPercent: 15, destinationWithholdingPercent: 19 }
	});
	const hints = (perShare: number | null) => ({ dividendHint: () => ({ currency: 'USD', perShare, whtSource: 0.15 }), fxOn: () => 1.1 });

	it('cruza con el evento aunque el concepto lleve los títulos, y el ticker va sin mercado', () => {
		// 3 × 0,60 = 1,80 USD; − 0,27 en origen; − 0,29 (19 % de 1,53) en destino = 1,24 USD ≈ 1,13 EUR.
		const [p] = proposeOperations(snapshot({ flows: [credit('R1', '2026-11-27', 'WIDGET INC', 3, 1.13)], events: [widgetEvent('2026-11-27', 0.6)] }), context());
		expect(p).toMatchObject({ type: 'DIVIDENDOS', securityId: 2, ticker: 'WDG', status: 'nueva' });
		expect(p.fields).toMatchObject({ quantity: '3', price: '0.6', amount: '1.8', whtSource: '0.27', whtDest: '0.29', cashTotal: '1.13' });
	});

	it('sin evento del cobro, el valor sale de otro evento y el desglose del calendario y las retenciones de MyInvestor', () => {
		const snap = snapshot({ flows: [credit('R2', '2026-03-02', 'WIDGET INC', 3, 1.13)], events: [widgetEvent('2026-11-27', 0.6)] });
		const [p] = proposeOperations(snap, context(hints(0.6)));
		expect(p).toMatchObject({ securityId: 2, isin: 'US0000000002', ticker: 'WDG', status: 'revisar' });
		expect(p.fields).toMatchObject({ quantity: '3', price: '0.6', currency: 'USD', amount: '1.8', whtSource: '0.27', whtDest: '0.29', cashTotal: '1.13' });
		expect(Number(p.fields.fxRate)).toBeCloseTo(1.24 / 1.13, 6);
		expect(p.notes[0]).toMatch(/calendario y retenciones del 15 % en origen y 19 % en destino/);
		expect(selectedByDefault(p)).toBe(true);
	});

	it('si el calendario no cuadra con el neto, el dividendo por acción sale del neto', () => {
		const [p] = proposeOperations(snapshot({ flows: [credit('R3', '2026-03-02', 'WIDGET INC', 3, 1.13)], events: [widgetEvent('2026-11-27', 0.6)] }), context(hints(0.8)));
		expect(p.status).toBe('revisar');
		expect(Number(p.fields.price)).toBeCloseTo(0.6, 2);
		expect(p.notes[0]).toMatch(/el calendario dice 0,80 USD por acción/);
	});

	it('manda el dividendo por acción de otro cobro anotado del mismo valor, aunque el calendario diga otro', () => {
		const recorded = { dividendHint: () => ({ currency: 'USD', perShare: 0.8, whtSource: 0.15, recorded: { perShare: 0.61, date: '2026-03-03' } }), fxOn: () => 1.1 };
		const [p] = proposeOperations(snapshot({ flows: [credit('R8', '2026-03-02', 'WIDGET INC', 3, 1.13)], events: [widgetEvent('2026-11-27', 0.6)] }), context(recorded));
		expect(p.fields).toMatchObject({ price: '0.61', amount: '1.83' });
		expect(p.estimate).toMatchObject({ perShare: 0.61, source: 'anotado', currency: 'USD', shares: 3, net: 113 });
		expect(p.notes[0]).toMatch(/cobro anotado el 03\/03\/2026 y retenciones .*; el calendario dice 0,80 USD por acción/);
		expect(p.memo).toMatch(/otro cobro anotado/);
	});

	it('el dividendo por acción indicado en la pantalla manda, y el cambio se ajusta al neto', () => {
		const given = { ...hints(0.6), perShare: (key: string) => (key === 'myinvestor:mov:R9' ? 0.62 : null) };
		const [p] = proposeOperations(snapshot({ flows: [credit('R9', '2026-03-02', 'WIDGET INC', 3, 1.13)], events: [widgetEvent('2026-11-27', 0.6)] }), context(given));
		expect(p.estimate).toMatchObject({ perShare: 0.62, source: 'indicado' });
		// 1,86 − 0,28 − 0,30 = 1,28 USD por 1,13 EUR.
		expect(p.fields).toMatchObject({ price: '0.62', amount: '1.86', whtSource: '0.28', whtDest: '0.3', cashTotal: '1.13' });
		expect(Number(p.fields.fxRate)).toBeCloseTo(1.28 / 1.13, 6);
		expect(p.memo).toBe('Dividendo por acción indicado al importar; retenciones calculadas.');
		expect(p.notes[0]).toMatch(/calculado con el dividendo por acción indicado .*; el calendario dice 0,60 USD por acción/);
	});

	it('el desglose para un dividendo por acción redondea el bruto sin el error de la coma flotante', () => {
		const estimate = { shares: 3, net: 60, currency: 'USD', accountCurrency: 'EUR', originRate: 0.15, destRate: 0.19, ecb: 1.17 };
		// 3 × 0,345 = 1,035 → 1,04 (en coma flotante sale 103,4999… céntimos).
		const b = dividendBreakdown(estimate, 0.345);
		expect(b.fields).toMatchObject({ price: '0.345', amount: '1.04', whtSource: '0.16', whtDest: '0.17', cashTotal: '0.6' });
		expect(Number(b.fields.fxRate)).toBeCloseTo(0.71 / 0.6, 6);
		expect(b.problem).toBeNull();
		expect(dividendBreakdown(estimate, 0.5).problem).toMatch(/se aleja del BCE/);
		expect(dividendBreakdown({ ...estimate, currency: 'EUR' }, 0.2).impossible).toBe(true);
	});

	it('en euros, lo que no cuadra va a la retención en destino', () => {
		const eurHint = { dividendHint: () => ({ currency: 'EUR', perShare: 0.5, whtSource: 0 }) };
		// 20 × 0,50 = 10; 19 % = 1,90; neto 8,11: un céntimo menos de retención.
		const [p] = proposeOperations(snapshot({ flows: [credit('R4', '2026-02-10', 'ACME SA', 20, 8.11)], events: [{ ...acmeDividend.event, operationDate: '2026-11-01', detail: null }] }), context(eurHint));
		expect(p).toMatchObject({ securityId: 1, status: 'revisar' });
		expect(p.fields).toMatchObject({ price: '0.5', amount: '10', whtSource: '0', whtDest: '1.89', cashTotal: '8.11' });
	});

	it('un abono anulado y su anulación quedan fuera juntos', () => {
		const original = credit('R5', '2026-05-29', 'WIDGET INC', 3, 1.08);
		const cancel = { ...credit('R6', '2026-06-01', 'WIDGET INC', 3, -1.08), concept: 'ANUL. WIDGET INC @ 3', operationRef: original.operationRef.replace('WIDGET', 'ANUL. WIDGET') };
		const again = credit('R7', '2026-06-01', 'WIDGET INC', 3, 1.1);
		const result = proposeOperations(snapshot({ flows: [original, cancel, again] }), context());
		expect(result.map((p) => [p.key, p.status, p.cash])).toEqual([
			['myinvestor:mov:R7', 'incompleta', 110],
			['myinvestor:mov:R6', 'anulada', 0]
		]);
		expect(result[1].flowRefs).toEqual(['R6', 'R5']);
		expect(selectedByDefault(result[1])).toBe(false);
	});
});

describe('compras y ventas', () => {
	const order = {
		id: 'O1',
		operation: 'COMPRA',
		status: 'COMPLETE',
		toolName: 'ACME SA',
		ticker: 'ACME',
		currency: 'EUR',
		detail: { executionDate: '2026-04-02T08:00:00Z', executedShares: 10, priceCurrency: 12.5, grossAmountOperationCurrency: 125, netAmountCurrency: 127, instrumentIsin: 'ES0000000001' }
	};

	it('una compra en euros se cruza con su cargo y no se repite como movimiento suelto', () => {
		const charge = { reference: 'F3', operationClass: 'VALORES', operationType: 'COMPRA', operationDate: '2026-04-03', concept: 'COMPRA ACME SA', amount: -127 };
		const result = proposeOperations(snapshot({ orders: [order], flows: [charge] }), context());
		expect(result).toHaveLength(1);
		expect(result[0]).toMatchObject({ key: 'myinvestor:orden:O1', type: 'COMPRA', date: '2026-04-02', securityId: 1, cash: -12700, flowRefs: ['F3'], status: 'nueva' });
		expect(result[0].fields).toEqual({ quantity: '10', price: '12.5', currency: 'EUR', amount: '125', cashTotal: '127' });
	});

	it('una venta en dólares toma el cambio efectivo del abono en euros', () => {
		const sale = { ...order, id: 'O2', operation: 'SALE_VARIABLE_INCOME_CASH', toolName: 'WIDGET INC', ticker: 'WDG', currency: 'USD', detail: { ...order.detail, instrumentIsin: 'US0000000002', grossAmountOperationCurrency: 110, netAmountCurrency: 108.9 } };
		const credit = { reference: 'F4', operationDate: '2026-04-03', concept: 'VENTA WDG', amount: 99 };
		const [p] = proposeOperations(snapshot({ orders: [sale], flows: [credit] }), context());
		expect(p).toMatchObject({ type: 'VENTA', securityId: 2, cash: 9900, status: 'nueva' });
		expect(p.fields).toMatchObject({ currency: 'USD', amount: '110', cashTotal: '99', fxRate: '1.1' });
	});

	it('las órdenes no ejecutadas no se proponen', () => {
		expect(proposeOperations(snapshot({ orders: [{ ...order, status: 'CANCEL' }] }), context())).toHaveLength(0);
	});

	it('sin valor en la aplicación queda incompleta', () => {
		const [p] = proposeOperations(snapshot({ orders: [{ ...order, detail: { ...order.detail, instrumentIsin: 'XX' } }] }), context());
		expect(p.status).toBe('incompleta');
		expect(p.notes.join(' ')).toMatch(/Elige el valor/);
	});
});

describe('movimientos de la cuenta', () => {
	it('junta los intereses con su retención', () => {
		const flows = [
			{ reference: 'F5', operationClass: '0', operationType: 'INTERESES S/F', operationDate: '2026-05-01', concept: 'INTERESES', amount: 1 },
			{ reference: 'F6', operationClass: 'ME', operationType: 'RETE.LIQUIDA', operationDate: '2026-05-01', concept: 'RETENCION', amount: -0.19 }
		];
		const result = proposeOperations(snapshot({ flows }), context());
		expect(result).toHaveLength(1);
		expect(result[0]).toMatchObject({ type: 'INTERESES', cash: 81, fields: { amount: '1', whtDest: '0.19' }, flowRefs: ['F5', 'F6'], status: 'nueva' });
	});

	it('una transferencia recibida es una aportación; lo desconocido pide el tipo', () => {
		const flows = [
			{ reference: 'F7', operationType: 'TRANSFERENCIA RECIBIDA', operationDate: '2026-05-02', concept: 'APORTACION', amount: 50 },
			{ reference: 'F8', operationType: 'OTRO', operationDate: '2026-05-03', concept: 'ALGO', amount: 3 }
		];
		const [a, b] = proposeOperations(snapshot({ flows }), context());
		expect(a).toMatchObject({ type: 'APORTACION', cash: 5000, fields: { amount: '50' }, status: 'nueva' });
		expect(b).toMatchObject({ type: null, status: 'incompleta' });
	});
});

describe('intereses de la cuenta', () => {
	it('lo abonado es neto: el bruto sale con la retención de MyInvestor, que da el neto exacto', () => {
		expect(grossFromNet(81, 0.19)).toBe(100);
		const g = grossFromNet(1234, 0.19);
		expect(g - Math.round(g * 0.19)).toBe(1234);
		const flow = { reference: 'L1', operationClass: 'LIQUIDACION INTERESES CUENTA', operationType: 'LIQUIDAC. INTERESES', operationDate: '2026-03-09', concept: 'PERIODO 08/02/2026 08/03/2026', amount: 0.81 };
		const [p] = proposeOperations(snapshot({ flows: [flow] }), context());
		expect(p).toMatchObject({ type: 'INTERESES', cash: 81, status: 'revisar', fields: { amount: '1', whtDest: '0.19' }, memo: 'Retención calculada (19 %).' });
	});
});

describe('depósitos', () => {
	const flows = [
		{ reference: 'P1', operationClass: 'MOVIMIENTOS DEPOSITOS', operationType: 'CARGO P/DEPOSITO', operationDate: '2026-06-09', concept: 'APERTURA DEP.:  000011', amount: -1000 },
		{ reference: 'P2', operationClass: 'MOVIMIENTOS DEPOSITOS', operationType: 'ABONO LIQUIDAC DEPO', operationDate: '2026-09-09', concept: 'INTERESES DEP.: 000011', amount: 1004.05 }
	];
	it('con cuenta de depósitos, apertura y devolución son traspasos y los intereses se calculan si no hay liquidación', () => {
		const result = proposeOperations(snapshot({ flows }), context({ accountId: 7, depositAccountId: 8 }));
		expect(result.map((p) => [p.key, p.type, p.cash, p.status])).toEqual([
			['myinvestor:mov:P1', 'TRASPASO', -100000, 'nueva'],
			['myinvestor:mov:P2', 'TRASPASO', 100000, 'nueva'],
			['myinvestor:mov:P2:intereses', 'INTERESES', 405, 'revisar']
		]);
		expect(result[0].fields).toEqual({ account: '7', toAccount: '8', amount: '1000' });
		expect(result[1].fields).toEqual({ account: '8', toAccount: '7', amount: '1000' });
		expect(result[2].fields).toEqual({ currency: 'EUR', amount: '5', whtDest: '0.95' });
	});

	it('el vencimiento se parte en intereses con su retención y capital devuelto', () => {
		const flows = [
			{ reference: 'P1', operationClass: 'MOVIMIENTOS DEPOSITOS', operationType: 'CARGO P/DEPOSITO', operationDate: '2026-06-09', concept: 'APERTURA DEP.: 01', amount: -1000 },
			{ reference: 'P2', operationClass: 'MOVIMIENTOS DEPOSITOS', operationType: 'ABONO LIQUIDAC DEPO', operationDate: '2026-09-09', concept: 'INTERESES DEP.: 01', amount: 1004.05, depositSettlementDetails: { amount: 1000, grossInterestAmount: 5, netInterestAmount: 4.05, taxesPercentage: 19 } }
		];
		const result = proposeOperations(snapshot({ flows }), context());
		expect(result.map((p) => [p.key, p.type, p.cash, p.status])).toEqual([
			['myinvestor:mov:P1', null, -100000, 'incompleta'],
			['myinvestor:mov:P2', null, 100000, 'incompleta'],
			['myinvestor:mov:P2:intereses', 'INTERESES', 405, 'nueva']
		]);
		expect(result[2].fields).toEqual({ currency: 'EUR', amount: '5', whtDest: '0.95' });
	});
});

describe('lo ya anotado', () => {
	const flows = [acmeDividend.flow];
	const events = [acmeDividend.event];

	it('lo importado antes se reconoce por su referencia', () => {
		const [p] = proposeOperations(snapshot({ flows, events }), context({ imported: new Map([['myinvestor:mov:F1', 5]]) }));
		expect(p).toMatchObject({ status: 'importada', matchId: 5 });
		expect(selectedByDefault(p)).toBe(false);
	});

	it('lo tecleado a mano con el mismo importe y fecha cercana se da por anotado', () => {
		const [p] = proposeOperations(snapshot({ flows, events }), context({ existing: [{ id: 9, date: '2026-02-08', type: 'DIVIDENDOS', securityId: 1, cash: 810 }] }));
		expect(p).toMatchObject({ status: 'anotada', matchId: 9 });
	});

	it('el mismo valor con otro importe queda en duda y sin marcar', () => {
		const [p] = proposeOperations(snapshot({ flows, events }), context({ existing: [{ id: 9, date: '2026-02-08', type: 'DIVIDENDOS', securityId: 1, cash: 700 }] }));
		expect(p.status).toBe('dudosa');
		expect(selectedByDefault(p)).toBe(false);
	});
});
