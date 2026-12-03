import { describe, expect, it } from 'vitest';
import { apiDate, dividendShares, fitFxRate, proposeOperations, selectedByDefault, type MiSnapshot, type ProposeContext } from './myinvestor.ts';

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
	it('saca los títulos del final de la referencia del dividendo', () => {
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
