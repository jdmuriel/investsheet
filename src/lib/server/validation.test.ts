import { describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { CC, FIRST_COL, TOTAL_COL, knownIncidence, layoutProblems, referenceQuotes } from '../engine/portfolio-export.ts';
import type { SheetRows } from '../engine/log-export.ts';
import { openDatabase } from './db.ts';
import { saveOperation } from './operations.ts';
import { buildValidation, exportValidation } from './validation.ts';

// Todos los datos de estas pruebas son inventados.
function setup(): DatabaseSync {
	const db = openDatabase(':memory:');
	db.exec(`
		INSERT INTO portfolio (id, name) VALUES (1, 'Prueba');
		INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (1, 1, 'BANCO', 'Banco', 'EUR');
		INSERT INTO security (id, ticker, price_ticker, currency, country, sector, wht_source_pct, wht_dest_pct, reinvest) VALUES
			(1, 'ACME', 'BME:ACME', 'EUR', 'ES', 'Industrial', 0, 0.19, 1),
			(2, 'WDG', 'WDG', 'USD', 'US', 'Technology', 0.15, 0.04, 0),
			(3, 'BRIT', 'LON:BRIT', 'GBP', 'UK', 'Consumer', 0, 0.19, 1);
		INSERT INTO portfolio_security (portfolio_id, security_id, sort_order) VALUES (1, 2, 0), (1, 1, 1), (1, 3, 2);
		INSERT INTO price (security_id, date, price, currency, source) VALUES (1, '2026-06-01', 12, 'EUR', 'manual'), (2, '2026-06-01', 110, 'USD', 'manual'), (3, '2026-06-01', 2.5, 'GBP', 'manual');
		INSERT INTO fx_rate (currency, date, rate, source) VALUES ('USD', '2026-06-01', 1.1, 'ecb'), ('GBP', '2026-06-01', 0.85, 'ecb');
		INSERT INTO dividend_schedule (security_id, valid_from, currency, months_json) VALUES
			(1, '2026-01-01', 'EUR', '[0,0,0,0,0,0.3,0,0,0,0,0,0.2]'),
			(2, '2026-01-01', 'USD', '[0,0,0.5,0,0,0.5,0,0,0.5,0,0,0.5]'),
			(3, '2026-01-01', 'USD', '[0,0,0,0.11,0,0,0,0,0,0,0,0]');
	`);
	const save = (fields: Record<string, string>) => {
		const r = saveOperation(db, 1, null, fields, true);
		if (!r.ok) throw new Error(r.errors.join(' '));
	};
	save({ type: 'APORTACION', date: '2026-01-02', account: '1', amount: '5000' });
	save({ type: 'COMPRA', date: '2026-01-05', account: '1', security: '1', quantity: '100', price: '10', fees: '2' });
	save({ type: 'COMPRA', date: '2026-01-06', account: '1', security: '2', quantity: '10', price: '100', currency: 'USD', fxRate: '1.25' });
	save({ type: 'COMPRA', date: '2026-01-07', account: '1', security: '3', quantity: '40', price: '2', currency: 'GBP', fxRate: '0.8' });
	save({ type: 'VENTA', date: '2026-02-07', account: '1', security: '3', quantity: '30', price: '3', currency: 'GBP', fxRate: '0.8' });
	save({ type: 'DIVIDENDOS', date: '2026-03-20', account: '1', security: '2', quantity: '10', price: '0.5', currency: 'USD', fxRate: '1.25', amount: '5', whtSource: '0.75', whtDest: '0.2' });
	return db;
}

const at = (cells: SheetRows, row: number, col: number) => cells[row]?.[col] ?? null;

describe('cuadro con la disposición de Control cartera', () => {
	it('sin hoja: una columna por valor en el orden de la cartera, con totales e histórico', () => {
		const db = setup();
		const { portfolios } = buildValidation(db, { today: '2026-06-15' });
		const [p] = portfolios;
		expect(p.sheet).toBe('Control cartera');
		expect(p.differences).toBeNull();
		expect(p.model.columns.map((c) => c.label)).toEqual(['WDG', 'BME:ACME', 'LON:BRIT']);
		const { cells } = p.model;
		const [wdg, acme, brit] = [FIRST_COL, FIRST_COL + 1, FIRST_COL + 2];
		expect(at(cells, CC.ticker, TOTAL_COL)).toBe('Total');
		expect(at(cells, CC.shares, acme)).toBe(100);
		expect(at(cells, CC.cost, acme)).toBe(1002);
		expect(at(cells, CC.avgEur, acme)).toBeCloseTo(10.02, 6);
		expect(at(cells, CC.value, acme)).toBe(1200);
		expect(at(cells, CC.reinvest, acme)).toBe('Sí');
		expect(at(cells, CC.price, wdg)).toBe(110);
		expect(at(cells, CC.fx, wdg)).toBe(1.1);
		expect(at(cells, CC.schedule + 2, wdg)).toBe(0.5);
		expect(at(cells, CC.monthly + 5, acme)).toBe(30);
		expect(at(cells, CC.monthlyTotal, acme)).toBe(50);
		// Cada mes se redondea al céntimo: 4 × 4,55 + 50 + 1.
		expect(at(cells, CC.dividendGross, TOTAL_COL)).toBeCloseTo(69.2, 6);
		// Londres va en peniques.
		expect(at(cells, CC.currency, brit)).toBe('GBX');
		expect(at(cells, CC.fx, brit)).toBe(85);
		expect(at(cells, CC.shares, brit)).toBe(10);
		expect(at(cells, CC.price, brit)).toBe(250);
		// Paga en dólares: el calendario va, como en la hoja, en la moneda de la columna (0,11 USD = 8,5 peniques).
		expect(at(cells, CC.schedule + 3, brit)).toBeCloseTo(8.5, 6);
		// Histórico: el cobro de marzo, en euros, y el total del mes tras las columnas.
		const months = (cells.slice(CC.historyStart) as SheetRows).map((r) => `${r?.[1]}-${r?.[2]}`);
		const march = CC.historyStart + months.indexOf('2026-3');
		expect(at(cells, march, wdg)).toBe(4);
		expect(at(cells, march, p.model.historyTotalCol)).toBe(4);
		expect(at(cells, CC.received, wdg)).toBe(4);
	});

	it('con la hoja: toma sus columnas y precios y da solo las diferencias reales, con su incidencia', () => {
		const db = setup();
		const own = buildValidation(db, { today: '2026-06-15' }).portfolios[0].model.cells;
		// La «hoja» es el propio cuadro, con las columnas en otro orden, otro precio y dos diferencias.
		const reference: SheetRows = own.map((row) => (row ? [...row] : row));
		for (const row of reference) if (row) [row[FIRST_COL], row[FIRST_COL + 1]] = [row[FIRST_COL + 1], row[FIRST_COL]];
		reference[CC.price][FIRST_COL] = 13; // ACME a 13 en la hoja: la aplicación calcula con ese precio.
		reference[CC.value][FIRST_COL] = 1300;
		reference[CC.gain][FIRST_COL] = 1300 - 1002;
		reference[CC.cost][FIRST_COL + 1] = 1240; // coste de WDG distinto
		reference[CC.received][FIRST_COL + 1] = 5; // cobrado distinto
		reference[CC.avgEur][FIRST_COL + 1] = '#DIV/0!'; // un error de la hoja se señala
		const { portfolios } = buildValidation(db, { today: '2026-06-15', reference: new Map([['Control cartera', reference]]) });
		const [p] = portfolios;
		expect(p.model.columns.map((c) => c.label)).toEqual(['BME:ACME', 'WDG', 'LON:BRIT']);
		const found = p.differences!.map((d) => [d.cell, d.column, d.known]);
		expect(found).toContainEqual(['D7', 'WDG', null]);
		expect(found).toContainEqual(['D57', 'WDG', 'C6']);
		expect(found).toContainEqual(['D4', 'WDG', null]);
		// La aplicación valora ACME con el precio de la hoja: valor y ganancia coinciden.
		expect(at(p.model.cells, CC.value, FIRST_COL)).toBe(1300);
		expect(found.filter((d) => ['C9', 'C16', 'C17'].includes(d[0] as string))).toEqual([]);
	});

	it('el libro lleva las solapas del cuadro y de sus diferencias', async () => {
		const db = setup();
		const own = buildValidation(db, { today: '2026-06-15' }).portfolios[0].model.cells;
		const { data } = await exportValidation(db, { today: '2026-06-15', reference: new Map([['Control cartera', own]]) });
		const ExcelJS = (await import('exceljs')).default;
		const wb = new ExcelJS.Workbook();
		await wb.xlsx.load(Buffer.from(data) as unknown as ArrayBuffer);
		expect(wb.worksheets.map((w) => w.name)).toEqual(['Diferencias', 'Notas', 'Diferencias cartera', 'Log', 'Control cartera']);
		expect(wb.getWorksheet('Diferencias cartera')!.rowCount).toBe(1);
	});
});

describe('disposición e incidencias', () => {
	it('reconoce una hoja con otra disposición', () => {
		expect(layoutProblems([])).toHaveLength(5);
	});
	it('lee precios y cambios de la hoja, con Londres en peniques', () => {
		const reference: SheetRows = [];
		reference[CC.currency] = [null, null, null, 'GBX', 'USD', 'EUR'];
		reference[CC.price] = [null, null, null, 250, 110, 'n/d'];
		reference[CC.fx] = [null, null, null, 85, 1.1, 1];
		const { prices, fx } = referenceQuotes(reference, [{ label: 'LON:BRIT', securityId: 3 }, { label: 'WDG', securityId: 2 }, { label: 'ACME', securityId: 1 }]);
		expect(prices.get(3)).toEqual({ price: 2.5, currency: 'GBP' });
		expect(prices.get(2)).toEqual({ price: 110, currency: 'USD' });
		expect(prices.has(1)).toBe(false);
		expect([...fx]).toEqual([['GBP', 0.85], ['USD', 1.1]]);
	});
	it('atribuye las diferencias conocidas', () => {
		expect(knownIncidence(CC.historyStart + 3, 'KO', false)).toBe('C11');
		expect(knownIncidence(CC.capital, 'Total', true)).toBe('C5');
		expect(knownIncidence(CC.cost, 'DIS', false)).toBe('C9');
		expect(knownIncidence(CC.cost, 'KO', false)).toBeNull();
		expect(knownIncidence(CC.yocNet, 'Total', true)).toBe('C12');
		expect(knownIncidence(CC.schedule, 'AMS:SHELL', false)).toBeNull();
		expect(knownIncidence(CC.avgEur, 'BME:SAN', false)).toBe('H16');
	});
});
