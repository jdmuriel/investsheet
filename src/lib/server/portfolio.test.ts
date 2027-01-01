import { describe, expect, it } from 'vitest';
import { openDatabase } from './db.ts';
import { apiSave } from './api.ts';
import { yearEndsWithPrices } from './market.ts';
import { loadPortfolio, savePortfolioOrder } from './portfolio.ts';

// Datos inventados.
describe('orden de la cartera', () => {
	it('guarda el orden nuevo de los valores que se ven y conserva el de las demás carteras', () => {
		const db = openDatabase(':memory:');
		db.exec(`
			INSERT INTO portfolio (id, name) VALUES (1, 'Prueba'), (2, 'Otra');
			INSERT INTO security (id, ticker) VALUES (1, 'AAA'), (2, 'BBB'), (3, 'CCC'), (4, 'DDD');
			INSERT INTO portfolio_security (portfolio_id, security_id, sort_order) VALUES (1, 1, 0), (1, 2, 1), (1, 3, 2), (2, 3, 0), (2, 1, 1);
		`);
		savePortfolioOrder(db, 1, [3, 4, 1, 99]);
		const order = (p: number) => (db.prepare('SELECT security_id AS id FROM portfolio_security WHERE portfolio_id = ? ORDER BY sort_order').all(p) as { id: number }[]).map((r) => r.id);
		expect(order(1)).toEqual([3, 2, 4, 1]);
		expect(order(2)).toEqual([3, 1]);
	});
});

describe('cartera a una fecha', () => {
	it('toma las acciones, el precio, el cambio y el calendario de ese día o anteriores', () => {
		const db = openDatabase(':memory:');
		db.exec(`
			INSERT INTO portfolio (id, name) VALUES (1, 'Prueba');
			INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (1, 1, 'BANCO', 'Banco', 'EUR');
			INSERT INTO security (id, ticker, currency, country) VALUES (1, 'ACME', 'USD', 'US'), (2, 'BETA', 'EUR', 'ES');
			INSERT INTO price (security_id, date, price, currency, source) VALUES
				(1, '2029-12-30', 20, 'USD', 'sheet'), (1, '2030-06-01', 30, 'USD', 'sheet'), (2, '2030-06-01', 5, 'EUR', 'sheet');
			INSERT INTO fx_rate (currency, date, rate) VALUES ('USD', '2029-12-31', 2), ('USD', '2030-06-01', 1.5);
			INSERT INTO dividend_schedule (security_id, valid_from, currency, months_json) VALUES
				(1, '2029-01-01', 'USD', '[0,0,1,0,0,0,0,0,1,0,0,0]'), (1, '2030-03-01', 'USD', '[0,0,2,0,0,0,0,0,2,0,0,0]');
		`);
		const save = (body: object) => expect(apiSave(db, 1, null, body).status).toBe(201);
		save({ type: 'APORTACION', date: '2029-01-01', account: 'BANCO', amount: 10000 });
		save({ type: 'COMPRA', date: '2029-02-01', account: 'BANCO', security: 'ACME', quantity: 10, amount: 100 });
		save({ type: 'COMPRA', date: '2030-02-01', account: 'BANCO', security: 'ACME', quantity: 10, amount: 100 });
		save({ type: 'COMPRA', date: '2030-02-01', account: 'BANCO', security: 'BETA', quantity: 100, amount: 400 });

		const end = loadPortfolio(db, 1, '2030-07-01', '2029-12-31');
		expect(end.rows.map((r) => [r.ticker, r.shares, r.value, r.dividendGross, r.weight])).toEqual([['ACME', 10, 10000, 1000, 1]]);
		expect(end.totals).toMatchObject({ count: 1, value: 10000, reducedCost: 10000, gain: 0, padiGross: 1000 });
		expect(end.newestQuote).toBe('2029-12-30');

		const now = loadPortfolio(db, 1, '2030-07-01');
		expect(now.rows.map((r) => [r.ticker, r.shares, r.value, r.dividendGross])).toEqual([
			['ACME', 20, 40000, 5334],
			['BETA', 100, 50000, null]
		]);
		expect(now.totals).toMatchObject({ count: 2, value: 90000, reducedCost: 60000, unscheduled: ['BETA'] });
	});

	it('ofrece los cierres de año anteriores con precios de diciembre', () => {
		const db = openDatabase(':memory:');
		db.exec(`
			INSERT INTO security (id, ticker) VALUES (1, 'ACME');
			INSERT INTO price (security_id, date, price, currency, source) VALUES
				(1, '2028-11-30', 1, 'EUR', 'legacy'), (1, '2029-12-15', 1, 'EUR', 'sheet'), (1, '2030-12-31', 1, 'EUR', 'sheet'), (1, '2031-12-01', 1, 'EUR', 'manual');
		`);
		expect(yearEndsWithPrices(db, 2031)).toEqual([2030, 2029]);
	});
});
