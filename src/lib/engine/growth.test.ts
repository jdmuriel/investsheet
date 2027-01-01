import { describe, expect, it } from 'vitest';
import { growth, growthYears } from './growth.ts';
import { buildHistory, type Month, type Payment } from './history.ts';

// Datos inventados. Importes en céntimos; el dividendo por acción, en unidades de la moneda.
let next = 1;
const ids = new Map<string, number>();
function pay(date: string, ticker: string, shares: number, dps: number, currency = 'EUR', rate = 1): Payment {
	if (!ids.has(ticker)) ids.set(ticker, next++);
	const gross = Math.round((shares * dps * 100) / rate);
	return { date, securityId: ids.get(ticker)!, ticker, account: 'A', shares, dps, currency, gross, net: Math.round(gross * 0.81) };
}
const id = (t: string) => ids.get(t)!;
/** Cuatro pagos trimestrales en un año con las acciones de cada trimestre. */
const quarters = (year: number, ticker: string, shares: number[], dps: number, currency = 'EUR', rate = 1) =>
	shares.map((q, i) => pay(`${year}-${String(i * 3 + 3).padStart(2, '0')}-15`, ticker, q, dps, currency, rate));
/** Acciones a fin de mes: `held[ticker][mes]`, con la última conocida hacia atrás. */
function heldAt(held: Record<string, Record<Month, number>>) {
	return (securityId: number, month: Month) => {
		const ticker = [...ids.entries()].find(([, v]) => v === securityId)?.[0] ?? '';
		const known = Object.entries(held[ticker] ?? {})
			.filter(([m]) => m <= month)
			.sort();
		return known.at(-1)?.[1] ?? 0;
	};
}
const parts = (r: { organic: number; purchases: number; carry: number; fx: number; unexplained: number }) => ({ organic: r.organic, purchases: r.purchases, carry: r.carry, fx: r.fx, unexplained: r.unexplained });

describe('crecimiento anual de los dividendos', () => {
	it('solo sube el dividendo: todo es orgánico', () => {
		const h = buildHistory([...quarters(2030, 'AAA', [100, 100, 100, 100], 0.5), ...quarters(2031, 'AAA', [100, 100, 100, 100], 0.55)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ AAA: { '2029-12': 100 } }) });
		expect(g).toMatchObject({ baseTotal: 20000, total: 22000, diff: 2000, organic: 2000, purchases: 0, carry: 0, fx: 0 });
		expect(g.rows[0].dpsChange).toBeCloseTo(0.1);
	});

	it('compra a mitad del año analizado, con el dividendo igual: todo es compra', () => {
		const h = buildHistory([...quarters(2030, 'BBB', [100, 100, 100, 100], 1), ...quarters(2031, 'BBB', [100, 100, 200, 200], 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ BBB: { '2029-12': 100, '2031-06': 200 } }) });
		expect(parts(g)).toEqual({ organic: 0, purchases: 20000, carry: 0, fx: 0, unexplained: 0 });
	});

	it('lo comprado el año anterior que cobra ya el año completo es arrastre, no orgánico', () => {
		// 100 acciones todo 2030 y 100 más en junio de 2030; 200 todo 2031. Dividendo igual.
		const h = buildHistory([...quarters(2030, 'CCC', [100, 100, 200, 200], 1), ...quarters(2031, 'CCC', [200, 200, 200, 200], 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ CCC: { '2029-12': 100, '2030-06': 200 } }) });
		expect(g.diff).toBe(20000);
		expect(parts(g)).toEqual({ organic: 0, purchases: 0, carry: 20000, fx: 0, unexplained: 0 });
	});

	it('con ventas, el orgánico se mide solo sobre las acciones que cobraron', () => {
		// 100 acciones en 2030; en 2031 se venden 50 en junio y el dividendo sube un 10 %.
		const h = buildHistory([...quarters(2030, 'DDD', [100, 100, 100, 100], 1), ...quarters(2031, 'DDD', [100, 100, 50, 50], 1.1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ DDD: { '2029-12': 100, '2031-06': 50 } }) });
		expect(g.diff).toBe(-7000);
		// Subida de 0,10 en cada uno de los 300 cobros por acción del año; el resto, la venta.
		expect(parts(g)).toEqual({ organic: 3000, purchases: -10000, carry: 0, fx: 0, unexplained: 0 });
	});

	it('valor comprado a mitad del año anterior: los cobros que faltaban entonces son arrastre', () => {
		const h = buildHistory([pay('2030-09-15', 'HALF', 100, 1), pay('2030-12-15', 'HALF', 100, 1), ...quarters(2031, 'HALF', [100, 100, 100, 100], 1.05)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ HALF: { '2030-07': 100 } }) });
		expect(g.diff).toBe(22000);
		// Subida de 0,05 en los dos cobros que ya había; los otros dos, por las acciones compradas en 2030.
		expect(parts(g)).toEqual({ organic: 1000, purchases: 0, carry: 21000, fx: 0, unexplained: 0 });
		expect(g.rows[0].dpsChange).toBeCloseTo(0.05);
	});

	it('cobro movido al mes de al lado: se empareja', () => {
		const h = buildHistory([pay('2030-06-28', 'MOV', 10, 1), pay('2031-07-02', 'MOV', 10, 1.1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ MOV: { '2029-12': 10 } }) });
		expect(parts(g)).toEqual({ organic: 100, purchases: 0, carry: 0, fx: 0, unexplained: 0 });
	});

	it('separa el efecto del tipo de cambio', () => {
		// Mismo dividendo en dólares; el dólar pasa de 1 a 1,25 por euro.
		const h = buildHistory([...quarters(2030, 'USA', [100, 100, 100, 100], 1, 'USD', 1), ...quarters(2031, 'USA', [100, 100, 100, 100], 1, 'USD', 1.25)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ USA: { '2029-12': 100 } }) });
		expect(g.diff).toBe(-8000);
		expect(parts(g)).toEqual({ organic: 0, purchases: 0, carry: 0, fx: -8000, unexplained: 0 });
	});

	it('valor nuevo comprado el año anterior sin cobrar: arrastre; comprado este año: compra', () => {
		const h = buildHistory([...quarters(2030, 'OLD', [10, 10, 10, 10], 1), pay('2031-03-15', 'OLD', 10, 1), pay('2031-03-15', 'NEW', 30, 1), pay('2031-09-15', 'NEW', 30, 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ OLD: { '2029-12': 10 }, NEW: { '2030-12': 10, '2031-02': 30 } }) });
		const n = g.rows.find((r) => r.securityId === id('NEW'))!;
		expect(n.cause).toBe('nuevo');
		// 10 de las 30 acciones ya estaban el 1 de enero.
		expect(parts(n)).toEqual({ organic: 0, purchases: 4000, carry: 2000, fx: 0, unexplained: 0 });
	});

	it('vendido el año anterior después del último cobro: arrastre negativo', () => {
		const h = buildHistory([...quarters(2030, 'SOLD', [10, 10, 10, 10], 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ SOLD: { '2029-12': 10, '2030-12': 0 } }) });
		expect(g.rows[0]).toMatchObject({ cause: 'vendido', carry: -4000, purchases: 0, organic: 0 });
	});

	it('vendido durante el año analizado: venta', () => {
		const h = buildHistory([...quarters(2030, 'SOLD2', [10, 10, 10, 10], 1), pay('2031-03-15', 'SOLD2', 10, 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ SOLD2: { '2029-12': 10, '2031-04': 0 } }) });
		const r = g.rows[0];
		expect(r.diff).toBe(-3000);
		expect(parts(r)).toEqual({ organic: 0, purchases: -3000, carry: 0, fx: 0, unexplained: 0 });
	});

	it('en cartera sin cobrar nada: recorte del dividendo', () => {
		const h = buildHistory([...quarters(2030, 'CUT', [10, 10, 10, 10], 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ CUT: { '2029-12': 10 } }) });
		expect(g.rows[0]).toMatchObject({ cause: 'sin-cobro', organic: -4000, purchases: 0 });
	});

	it('vuelve a pagar tras un año suspendido: orgánico', () => {
		const h = buildHistory([pay('2029-06-15', 'SUS', 10, 1), pay('2031-06-15', 'SUS', 10, 1)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ SUS: { '2028-12': 10 } }) });
		expect(g.rows[0]).toMatchObject({ cause: 'reanuda', organic: 1000, purchases: 0 });
	});

	it('ajusta por splits el dividendo por acción y las acciones', () => {
		// Split 2×1 en enero de 2031: 100 acciones a 1 pasan a 200 a 0,5. Sin cambio real.
		const h = buildHistory([...quarters(2030, 'SPL', [100, 100, 100, 100], 1), ...quarters(2031, 'SPL', [200, 200, 200, 200], 0.5)]);
		const g = growth(h, 2031, 'bruto', { splits: [{ securityId: id('SPL'), date: '2031-01-20', factor: 2 }], held: heldAt({ SPL: { '2029-12': 100, '2031-01': 200 } }) });
		expect(parts(g)).toEqual({ organic: 0, purchases: 0, carry: 0, fx: 0, unexplained: 0 });
		expect(g.rows[0]).toMatchObject({ sharesBase: 200, sharesEnd: 200 });
		expect(g.rows[0].base!.dps).toBeCloseTo(2);
	});

	it('sin datos de acciones no reparte la diferencia', () => {
		const h = buildHistory([{ ...pay('2030-05-05', 'ND', 10, 1), shares: null }, pay('2031-05-05', 'ND', 10, 1.2)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ ND: { '2029-12': 10 } }) });
		expect(g.rows[0]).toMatchObject({ cause: 'sin-datos', unexplained: 200, organic: 0 });
	});

	it('las partes suman siempre la diferencia, también en neto', () => {
		const h = buildHistory([...quarters(2030, 'MIXA', [33, 35, 40, 41], 0.37, 'USD', 1.07), ...quarters(2031, 'MIXA', [41, 38, 50, 52], 0.41, 'USD', 1.13)]);
		for (const m of ['bruto', 'neto'] as const) {
			const g = growth(h, 2031, m, { held: heldAt({ MIXA: { '2029-12': 33, '2030-12': 41, '2031-12': 52 } }) });
			expect(g.organic + g.purchases + g.carry + g.fx + g.unexplained).toBe(g.diff);
		}
	});

	it('detalle cobro a cobro: cada pareja con lo que aporta y, en divisa, los cambios medios', () => {
		const h = buildHistory([...quarters(2030, 'DET', [100, 100, 100, 100], 1, 'USD', 1), ...quarters(2031, 'DET', [100, 100, 150, 150], 1.1, 'USD', 1.25)]);
		const g = growth(h, 2031, 'bruto', { held: heldAt({ DET: { '2029-12': 100, '2031-07': 150 } }) });
		const r = g.rows[0];
		expect(r.steps.map((s) => [s.monthOld, s.monthNow])).toEqual([[3, 3], [6, 6], [9, 9], [12, 12]]);
		// Junio: 100 acciones × 0,10 $ de subida al cambio de 2030 (1 $/€) = 10 €.
		expect(r.steps[1]).toMatchObject({ old: { shares: 100, dps: 1, amount: 10000 }, now: { shares: 100 }, organic: 1000, purchases: 0, carry: 0 });
		// Septiembre: 50 acciones más × 1,10 $ = 55 € de compras.
		expect(r.steps[2]).toMatchObject({ organic: 1000, purchases: 5500, carry: 0 });
		expect(r.steps[2].value).toBeCloseTo(110);
		expect(r).toMatchObject({ fxBase: 1, fxCurrent: 1.25, atOldRate: 55000 });
		const sum = (k: 'organic' | 'purchases' | 'carry') => r.steps.reduce((a, s) => a + s[k], 0);
		expect([sum('organic'), sum('purchases'), sum('carry')]).toEqual([r.organic, r.purchases, r.carry]);
	});

	it('años analizables: desde el siguiente al primero con cobros hasta el último pedido', () => {
		const h = buildHistory([pay('2028-05-05', 'Y', 1, 1), pay('2030-05-05', 'Y', 1, 1)]);
		expect(growthYears(h, 2031)).toEqual([2031, 2030, 2029]);
	});
});
