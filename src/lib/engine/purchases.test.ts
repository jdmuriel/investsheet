import { describe, expect, it } from 'vitest';
import { purchaseAnalysis, purchaseYears, UNCLASSIFIED, type PurchaseOperation, type PurchaseSecurity } from './purchases.ts';

// Datos inventados. Importes en céntimos.
const securities: PurchaseSecurity[] = [
	{ id: 1, ticker: 'AAA', name: 'Alfa', country: 'US', sector: 'Consumer', supersector: 'Defensive' },
	{ id: 2, ticker: 'BBB', name: 'Beta', country: 'ES', sector: 'Utilities', supersector: 'Defensive' },
	{ id: 3, ticker: 'CCC', name: 'Gamma', country: 'US', sector: 'Financial', supersector: 'Cyclical' },
	{ id: 4, ticker: 'DDD', name: null, country: null, sector: null, supersector: null }
];
const op = (date: string, securityId: number | null, purchaseEur: number): PurchaseOperation => ({ date, securityId, purchaseEur });
const operations = [
	op('2030-12-31', 1, 99900), // fuera del periodo
	op('2031-01-10', 1, 30000),
	op('2031-02-07', 2, 50000),
	op('2031-03-01', null, 0), // dividendo u otra operación sin compra
	op('2031-04-07', 1, 20000),
	op('2031-05-20', 3, 40000),
	op('2031-07-08', 3, -10000), // venta
	op('2031-09-01', 4, 10000),
	op('2032-01-02', 2, 77700) // fuera del periodo
];
const year = { from: '2031-01-01', to: '2031-12-31' };

describe('análisis de compras', () => {
	it('solo compras: importe, peso y nº de compras por valor, de mayor a menor', () => {
		const a = purchaseAnalysis(operations, securities, { ...year, onlyBuys: true });
		expect(a).toMatchObject({ total: 150000, buys: 5, sells: 0, bought: 150000, sold: 0 });
		expect(a.bySecurity.map((g) => [g.label, g.amount, g.buys, g.sells])).toEqual([
			['AAA', 50000, 2, 0],
			['BBB', 50000, 1, 0],
			['CCC', 40000, 1, 0],
			['DDD', 10000, 1, 0]
		]);
		expect(a.bySecurity[0]).toMatchObject({ name: 'Alfa', country: 'US', weight: 50000 / 150000 });
		expect(a.bySecurity.reduce((s, g) => s + g.weight, 0)).toBeCloseTo(1);
	});

	it('con todo, las ventas restan', () => {
		const a = purchaseAnalysis(operations, securities, { ...year, onlyBuys: false });
		expect(a).toMatchObject({ total: 140000, buys: 5, sells: 1, bought: 150000, sold: 10000 });
		expect(a.bySecurity.find((g) => g.label === 'CCC')).toMatchObject({ amount: 30000, buys: 1, sells: 1, weight: 30000 / 140000 });
	});

	it('por país, con los valores sin país aparte', () => {
		const a = purchaseAnalysis(operations, securities, { ...year, onlyBuys: true });
		expect(a.byCountry.map((g) => [g.label, g.amount, g.buys])).toEqual([
			['US', 90000, 3],
			['ES', 50000, 1],
			[UNCLASSIFIED, 10000, 1]
		]);
	});

	it('por supersector y, dentro, por sector, con el peso sobre el total', () => {
		const a = purchaseAnalysis(operations, securities, { ...year, onlyBuys: false });
		expect(a.bySupersector.map((g) => [g.label, g.amount, g.sectors.map((s) => [s.label, s.amount])])).toEqual([
			[
				'Defensive',
				100000,
				[
					['Consumer', 50000],
					['Utilities', 50000]
				]
			],
			['Cyclical', 30000, [['Financial', 30000]]],
			[UNCLASSIFIED, 10000, [[UNCLASSIFIED, 10000]]]
		]);
		expect(a.bySupersector[0].sectors[0].weight).toBeCloseTo(50000 / 140000);
	});

	it('un rango de fechas incluye los dos extremos', () => {
		const a = purchaseAnalysis(operations, securities, { from: '2031-02-07', to: '2031-04-07', onlyBuys: true });
		expect(a.total).toBe(70000);
		expect(a.buys).toBe(2);
	});

	it('sin compras en el periodo, todo vacío y sin pesos', () => {
		const a = purchaseAnalysis(operations, securities, { from: '2040-01-01', to: '2040-12-31', onlyBuys: true });
		expect(a).toMatchObject({ total: 0, buys: 0, bySecurity: [], byCountry: [], bySupersector: [] });
	});

	it('años con compras o ventas, del más reciente al más antiguo', () => {
		expect(purchaseYears(operations)).toEqual([2032, 2031, 2030]);
	});
});
