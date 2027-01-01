import { describe, expect, it } from 'vitest';
import { apiSave } from './api.ts';
import { openDatabase } from './db.ts';
import { loadPurchases } from './purchases.ts';

// Datos inventados.
function fixture() {
	const db = openDatabase(':memory:');
	db.exec(`
		INSERT INTO portfolio (id, name) VALUES (1, 'Prueba'), (2, 'Otra');
		INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (1, 1, 'BANCO', 'Banco', 'EUR'), (2, 2, 'OTRO', 'Otro', 'EUR');
		INSERT INTO security (id, ticker, currency, country, sector, supersector) VALUES
			(1, 'ACME', 'EUR', 'US', 'Technology', 'Sensitive'), (2, 'BETA', 'EUR', 'ES', 'Utilities', 'Defensive');
	`);
	const save = (portfolio: number, body: object) => expect(apiSave(db, portfolio, null, body).status).toBe(201);
	save(1, { type: 'APORTACION', date: '2030-01-01', account: 'BANCO', amount: 10000 });
	save(1, { type: 'COMPRA', date: '2030-02-01', account: 'BANCO', security: 'ACME', quantity: 10, amount: 100 });
	save(1, { type: 'COMPRA', date: '2031-03-01', account: 'BANCO', security: 'ACME', quantity: 10, amount: 300 });
	save(1, { type: 'COMPRA', date: '2031-06-01', account: 'BANCO', security: 'BETA', quantity: 10, amount: 100, fees: 5 });
	save(1, { type: 'VENTA', date: '2031-09-01', account: 'BANCO', security: 'ACME', quantity: 5, amount: 200 });
	save(2, { type: 'APORTACION', date: '2031-01-01', account: 'OTRO', amount: 10000 });
	save(2, { type: 'COMPRA', date: '2031-03-01', account: 'OTRO', security: 'BETA', quantity: 10, amount: 999 });
	return db;
}
const params = (q: string) => new URLSearchParams(q);

describe('compras de un periodo', () => {
	it('sin año, el más reciente con compras; solo la cartera pedida y sin comisiones', () => {
		const v = loadPurchases(fixture(), 1, params(''), '2032-01-15');
		expect(v).toMatchObject({ years: [2031, 2030], year: 2031, from: '2031-01-01', to: '2031-12-31', withSales: false });
		expect(v.analysis).toMatchObject({ total: 40000, buys: 2, sells: 0 });
		expect(v.analysis.bySecurity.map((g) => [g.label, g.amount])).toEqual([
			['ACME', 30000],
			['BETA', 10000]
		]);
	});

	it('con ventas, restan', () => {
		const v = loadPurchases(fixture(), 1, params('anio=2031&ventas=1'), '2032-01-15');
		expect(v.analysis).toMatchObject({ total: 20000, buys: 2, sells: 1, sold: 20000 });
		expect(v.analysis.bySupersector.map((g) => [g.label, g.amount])).toEqual([
			['Defensive', 10000],
			['Sensitive', 10000]
		]);
	});

	it('un rango de fechas manda sobre el año; sin principio, desde la primera compra', () => {
		const db = fixture();
		expect(loadPurchases(db, 1, params('anio=2031&desde=2030-01-01&hasta=2031-03-31'), '2032-01-15')).toMatchObject({ year: null, from: '2030-01-01', to: '2031-03-31', analysis: { total: 40000, buys: 2 } });
		expect(loadPurchases(db, 1, params('hasta=2030-12-31'), '2032-01-15')).toMatchObject({ from: '2030-02-01', to: '2030-12-31', analysis: { total: 10000 } });
		expect(loadPurchases(db, 1, params('desde=2031-05-01'), '2032-01-15')).toMatchObject({ from: '2031-05-01', to: '2032-01-15', analysis: { total: 10000 } });
	});
});
