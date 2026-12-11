import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './db.ts';
import { MIGRATIONS } from './migrations.ts';
import { currentSchedules, deleteChange, deleteScheduleVersion, listChanges, saveSchedule, scheduleVersions, syncDividendEstimate, updateChange } from './dividends.ts';
import { fxOn, latestFx, latestQuotes, marketStatus, refreshFx, refreshMarketIfStale, refreshPrices, saveManualPrice, savePrice, setSetting } from './market.ts';

// Todos los datos de estas pruebas son inventados.
let db: DatabaseSync;
const ACME = 1;
const USCO = 2;
const UKCO = 3;

beforeEach(() => {
	db = openDatabase(':memory:');
	db.exec(`
		INSERT INTO portfolio (id, name) VALUES (1, 'Prueba');
		INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (1, 1, 'BANCO', 'Banco', 'EUR');
		INSERT INTO security (id, ticker, price_ticker, currency) VALUES (1, 'ACME', 'BME:ACME', 'EUR'), (2, 'USCO', NULL, 'USD'), (3, 'UKCO', 'LON:UKCO', 'GBP');
	`);
});

const serving = (body: string, ok = true) => async () => ({ ok, status: ok ? 200 : 500, text: async () => body });
const months = (pairs: Record<number, string>) => Object.fromEntries(Object.entries(pairs).map(([m, v]) => [`m${m}`, v]));

describe('precios', () => {
	it('guarda los precios de la hoja por ticker de precios o por ticker, y avisa de los desconocidos', async () => {
		const csv = 'Ticker,Precio,Moneda,Fecha\nBME:ACME,"12,5",EUR,2030-06-03\nUSCO,330,USD,\nLON:UKCO,1250,GBX,\nNYSE:NADA,5,USD,';
		const result = await refreshPrices(db, { url: 'x', fetch: serving(csv), today: '2030-06-04' });
		expect(result).toEqual({ ok: true, updated: 3, unknown: ['NYSE:NADA'], invalid: [] });
		expect(latestQuotes(db)).toEqual(
			new Map([
				[ACME, { date: '2030-06-03', price: 12.5, currency: 'EUR', source: 'sheet' }],
				[USCO, { date: '2030-06-04', price: 330, currency: 'USD', source: 'sheet' }],
				[UKCO, { date: '2030-06-04', price: 12.5, currency: 'GBP', source: 'sheet' }]
			])
		);
		expect(marketStatus(db).pricesError).toBeNull();
	});

	it('si la lectura falla conserva lo último guardado y anota el error', async () => {
		savePrice(db, ACME, '2030-06-01', 11, 'EUR', 'sheet');
		const result = await refreshPrices(db, { url: 'x', fetch: serving('', false), today: '2030-06-04' });
		expect(result.ok).toBe(false);
		expect(latestQuotes(db).get(ACME)).toMatchObject({ price: 11, date: '2030-06-01' });
		expect(marketStatus(db).pricesError).toContain('500');
		expect((await refreshPrices(db, { url: 'x', fetch: serving('<html>no es la hoja</html>') })).ok).toBe(false);
	});

	it('un precio tecleado a mano no lo pisa la hoja ese mismo día, y en blanco se borra', async () => {
		expect(saveManualPrice(db, ACME, { price: '13,20', date: '2020-06-04' })).toEqual({ ok: true });
		await refreshPrices(db, { url: 'x', fetch: serving('ACME,12,EUR,'), today: '2020-06-04' });
		expect(latestQuotes(db).get(ACME)).toMatchObject({ price: 13.2, source: 'manual' });
		await refreshPrices(db, { url: 'x', fetch: serving('ACME,12,EUR,'), today: '2020-06-05' });
		expect(latestQuotes(db).get(ACME)).toMatchObject({ price: 12, source: 'sheet', date: '2020-06-05' });
		expect(saveManualPrice(db, ACME, { price: 'caro', date: '2020-06-04' }).ok).toBe(false);
		saveManualPrice(db, ACME, { price: '', date: '2020-06-04' });
		expect(db.prepare('SELECT count(*) AS n FROM price WHERE security_id = 1').get()).toEqual({ n: 1 });
	});
});

describe('tickers que la lectura no puede usar', () => {
	it('se guardan con la lectura: sin valor en la aplicación y sin precio válido en la hoja', async () => {
		await refreshPrices(db, { url: 'x', fetch: serving('Ticker,Precio\nBME:ACME,12,EUR,\nNYSE:NADA,5,USD,\nUSCO,#N/A,USD,'), today: '2030-06-04' });
		expect(marketStatus(db)).toMatchObject({ pricesUnknown: ['NYSE:NADA'], pricesInvalid: ['USCO'] });
		await refreshPrices(db, { url: 'x', fetch: serving('BME:ACME,12,EUR,\nUSCO,330,USD,'), today: '2030-06-05' });
		expect(marketStatus(db)).toMatchObject({ pricesUnknown: [], pricesInvalid: [] });
	});
});

describe('puesta al día', () => {
	it('tras una llamada sin nada que leer, la siguiente forzada sí lee', async () => {
		const previous = process.env.PRICES_CSV_URL;
		process.env.PRICES_CSV_URL = 'x';
		try {
			const now = new Date().toISOString();
			setSetting(db, 'prices_checked_at', now);
			setSetting(db, 'fx_checked_at', now);
			let reads = 0;
			const fetch = async () => (reads++, { ok: true, status: 200, text: async () => 'BME:ACME,12,EUR,' });
			expect(await refreshMarketIfStale(db, { fetch })).toEqual({});
			expect(reads).toBe(0);
			const done = await refreshMarketIfStale(db, { fetch, force: true });
			expect(done.prices).toMatchObject({ ok: true, updated: 1 });
			expect(reads).toBe(2);
			expect(latestQuotes(db).get(ACME)).toMatchObject({ price: 12 });
		} finally {
			if (previous === undefined) delete process.env.PRICES_CSV_URL;
			else process.env.PRICES_CSV_URL = previous;
		}
	});
});

describe('fechas de la hoja de precios', () => {
	it('una hoja estadounidense (mes/día/año) guarda el precio en su día', async () => {
		const csv = 'Ticker,Precio,Moneda,Fecha\nBME:ACME,12,EUR,12/3/2030 13:15:47\nUSCO,330,USD,12/2/2030 16:00:00';
		await refreshPrices(db, { url: 'x', fetch: serving(csv), today: '2030-12-03' });
		expect(latestQuotes(db).get(ACME)).toMatchObject({ date: '2030-12-03', price: 12 });
		expect(latestQuotes(db).get(USCO)).toMatchObject({ date: '2030-12-02', price: 330 });
	});

	it('la migración 11 devuelve a su día los precios guardados con la fecha al revés', () => {
		const put = db.prepare('INSERT INTO price (security_id, date, price, currency, source, fetched_at) VALUES (?,?,?,?,?,?)');
		// ACME: el 1/12 por la mañana se guardó bien (11) y por la tarde al revés, como 12 de enero (12); luego 2 y 3 de diciembre.
		put.run(ACME, '2030-12-01', 11, 'EUR', 'sheet', '2030-12-01 08:00:00');
		put.run(ACME, '2030-01-12', 12, 'EUR', 'sheet', '2030-12-01 20:00:00');
		put.run(ACME, '2030-02-12', 13, 'EUR', 'sheet', '2030-12-02 20:00:00');
		put.run(ACME, '2030-03-12', 14, 'EUR', 'sheet', '2030-12-03 18:00:00');
		// USCO: un precio a mano el 1/12 se respeta; el de la hoja de ese día, al revés, sobra.
		put.run(USCO, '2030-12-01', 300, 'USD', 'manual', '2030-12-01 09:00:00');
		put.run(USCO, '2030-01-12', 301, 'USD', 'sheet', '2030-12-01 20:00:00');
		// Precios bien fechados que no se tocan: uno antiguo de la hoja leído ese mismo día y uno de la hoja antigua.
		put.run(UKCO, '2030-05-11', 10, 'GBP', 'sheet', '2030-05-11 18:00:00');
		put.run(UKCO, '2030-01-12', 9, 'GBP', 'legacy', '2030-12-05 10:00:00');
		// Solo la migración 11: las posteriores ya están aplicadas.
		db.exec(MIGRATIONS.find((m) => m.version === 11)!.sql);
		const rows = (id: number) => db.prepare('SELECT date, price, source FROM price WHERE security_id = ? ORDER BY date').all(id).map((r) => ({ ...r }));
		expect(rows(ACME)).toEqual([
			{ date: '2030-12-01', price: 12, source: 'sheet' },
			{ date: '2030-12-02', price: 13, source: 'sheet' },
			{ date: '2030-12-03', price: 14, source: 'sheet' }
		]);
		expect(rows(USCO)).toEqual([{ date: '2030-12-01', price: 300, source: 'manual' }]);
		expect(rows(UKCO)).toEqual([
			{ date: '2030-01-12', price: 9, source: 'legacy' },
			{ date: '2030-05-11', price: 10, source: 'sheet' }
		]);
	});
});

describe('tipos de cambio', () => {
	const xml = `<Cube><Cube time="2030-06-03"><Cube currency="USD" rate="1.1"/><Cube currency="GBP" rate="0.85"/><Cube currency="JPY" rate="160"/></Cube>
		<Cube time="2030-05-31"><Cube currency="USD" rate="1.08"/></Cube></Cube>`;

	it('guarda los cambios del BCE de las monedas en uso y devuelve el del último día hábil anterior', async () => {
		const result = await refreshFx(db, { fetch: serving(xml) });
		expect(result).toMatchObject({ ok: true, updated: 3 });
		expect(fxOn(db, 'USD', '2030-06-02')).toEqual({ rate: 1.08, date: '2030-05-31' });
		expect(fxOn(db, 'USD', '2030-06-10')).toEqual({ rate: 1.1, date: '2030-06-03' });
		expect(fxOn(db, 'USD', '2030-01-01')).toBeNull();
		expect(fxOn(db, 'EUR', '2030-01-01')).toEqual({ rate: 1, date: '2030-01-01' });
		expect(latestFx(db).get('GBP')).toEqual({ rate: 0.85, date: '2030-06-03' });
		expect(latestFx(db).has('JPY')).toBe(false);
	});

	it('si el BCE no responde anota el error y no borra nada', async () => {
		await refreshFx(db, { fetch: serving(xml) });
		expect((await refreshFx(db, { fetch: serving('', false) })).ok).toBe(false);
		expect(latestFx(db).size).toBe(2);
		expect(marketStatus(db).fxError).toContain('BCE');
	});
});

describe('calendario y cambios de dividendo', () => {
	it('la primera versión del calendario no es un cambio', () => {
		expect(saveSchedule(db, ACME, { date: '2030-01-01', ...months({ 1: '0,20', 7: '0,30' }) })).toMatchObject({ ok: true, changeId: null, change: null });
		expect(currentSchedules(db).get(ACME)).toMatchObject({ validFrom: '2030-01-01', currency: 'EUR' });
		expect(currentSchedules(db).get(ACME)!.months.slice(0, 7)).toEqual([0.2, 0, 0, 0, 0, 0, 0.3]);
		expect(listChanges(db)).toEqual([]);
	});

	it('un cambio de dividendo versiona el calendario y deja constancia en una sola acción', async () => {
		await refreshFx(db, { fetch: serving('<Cube time="2030-03-01"><Cube currency="USD" rate="1.25"/></Cube>') });
		saveSchedule(db, USCO, { date: '2030-01-01', ...months({ 3: '1', 6: '1', 9: '1', 12: '1' }) });
		const result = saveSchedule(db, USCO, { date: '2030-03-10', change: '1', url: 'https://ejemplo.test/nota', ...months({ 3: '1,1', 6: '1,1', 9: '1,1', 12: '1,1' }) });
		expect(result.ok).toBe(true);
		expect(listChanges(db)).toMatchObject([{ ticker: 'USCO', date: '2030-03-10', oldAnnual: 4, newAnnual: 4.4, currency: 'USD', fxRate: 1.25, url: 'https://ejemplo.test/nota' }]);
		// Las dos versiones se conservan: el calendario de una fecha pasada se puede reconstruir.
		expect(currentSchedules(db, '2030-02-01').get(USCO)!.months[2]).toBe(1);
		expect(currentSchedules(db).get(USCO)!.months[2]).toBe(1.1);
		expect(db.prepare(`SELECT count(*) AS n FROM audit_log WHERE entity IN ('dividend_schedule', 'dividend_change')`).get()).toEqual({ n: 3 });
		expect(deleteChange(db, listChanges(db)[0].id)).toBe(true);
		expect(listChanges(db)).toEqual([]);
	});

	it('un cambio anterior al calendario importado toma ese calendario como el de antes y lo sustituye', () => {
		// El importado lleva la fecha de la importación (15 de marzo) aunque ya regía antes.
		saveSchedule(db, ACME, { date: '2030-03-15', ...months({ 1: '0,5', 7: '0,5' }) });
		const result = saveSchedule(db, ACME, { date: '2030-03-10', change: '1', ...months({ 1: '0,6', 7: '0,6' }) });
		expect(result.ok).toBe(true);
		expect(listChanges(db)).toMatchObject([{ date: '2030-03-10', oldAnnual: 1, newAnnual: 1.2 }]);
		expect(scheduleVersions(db, ACME).map((v) => v.validFrom)).toEqual(['2030-03-10']);
		expect(currentSchedules(db).get(ACME)!.months[0]).toBe(0.6);
		// Al borrar el cambio, todo vuelve a como estaba.
		expect(deleteChange(db, listChanges(db)[0].id)).toBe(true);
		expect(scheduleVersions(db, ACME)).toMatchObject([{ validFrom: '2030-03-15', months: [0.5, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0] }]);
	});

	it('un cambio con fecha pasada no quita las versiones posteriores que sí cambiaban algo', () => {
		saveSchedule(db, ACME, { date: '2030-01-01', ...months({ 1: '1' }) });
		saveSchedule(db, ACME, { date: '2030-06-01', change: '1', ...months({ 1: '2' }) });
		saveSchedule(db, ACME, { date: '2030-03-01', change: '1', ...months({ 1: '1,5' }) });
		expect(scheduleVersions(db, ACME).map((v) => [v.validFrom, v.months[0]])).toEqual([
			['2030-01-01', 1],
			['2030-03-01', 1.5],
			['2030-06-01', 2]
		]);
		expect(listChanges(db).map((c) => [c.date, c.oldAnnual, c.newAnnual])).toEqual([
			['2030-06-01', 1, 2],
			['2030-03-01', 1, 1.5]
		]);
		// Borrar el cambio de marzo quita su versión y deja las demás.
		deleteChange(db, listChanges(db)[1].id);
		expect(scheduleVersions(db, ACME).map((v) => v.validFrom)).toEqual(['2030-01-01', '2030-06-01']);
	});

	it('borra una versión del calendario anotada por error', () => {
		saveSchedule(db, ACME, { date: '2030-01-01', ...months({ 1: '1' }) });
		saveSchedule(db, ACME, { date: '2030-02-01', ...months({ 1: '2' }) });
		expect(deleteScheduleVersion(db, ACME, '2030-02-01')).toBe(true);
		expect(deleteScheduleVersion(db, ACME, '2030-02-01')).toBe(false);
		expect(currentSchedules(db).get(ACME)!.months[0]).toBe(1);
	});

	it('rechaza un cambio sin variación, sin tipo de cambio o con importes no válidos', () => {
		saveSchedule(db, USCO, { date: '2030-01-01', ...months({ 3: '4' }) });
		expect(saveSchedule(db, USCO, { date: '2030-03-10', change: '1', ...months({ 3: '5' }) })).toMatchObject({ ok: false });
		expect(saveSchedule(db, USCO, { date: '2030-03-10', change: '1', fxRate: '1,2', ...months({ 3: '5' }) })).toMatchObject({ ok: true });
		expect(saveSchedule(db, ACME, { date: '2030-01-01', ...months({ 1: '1' }) }).ok).toBe(true);
		expect(saveSchedule(db, ACME, { date: '2030-02-01', change: '1', ...months({ 6: '1' }) })).toMatchObject({ ok: false });
		expect(saveSchedule(db, ACME, { date: 'ayer', ...months({ 1: '-1' }) })).toMatchObject({ ok: false });
		expect(saveSchedule(db, 99, { date: '2030-01-01' }).ok).toBe(false);
	});
});

describe('dividendo estimado', () => {
	const estimate = (id: number) => (db.prepare('SELECT dividend_estimate AS e FROM security WHERE id = ?').get(id) as { e: number | null }).e;

	it('sigue al calendario vigente al guardarlo, al anotar o borrar un cambio y al borrar una versión', () => {
		db.exec('UPDATE security SET dividend_estimate = 9 WHERE id = 1');
		saveSchedule(db, ACME, { date: '2030-01-01', ...months({ 1: '0,5', 7: '0,5' }) });
		expect(estimate(ACME)).toBe(1);
		saveSchedule(db, ACME, { date: '2030-06-01', change: '1', ...months({ 1: '0,6', 7: '0,65' }) });
		expect(estimate(ACME)).toBe(1.25);
		deleteChange(db, listChanges(db)[0].id);
		expect(estimate(ACME)).toBe(1);
		saveSchedule(db, ACME, { date: '2030-07-01', ...months({ 1: '0,7', 7: '0,7' }) });
		expect(estimate(ACME)).toBe(1.4);
		deleteScheduleVersion(db, ACME, '2030-07-01');
		expect(estimate(ACME)).toBe(1);
		// Sin calendario, el estimado tecleado se respeta.
		db.exec('UPDATE security SET dividend_estimate = 2 WHERE id = 2');
		syncDividendEstimate(db, USCO);
		expect(estimate(USCO)).toBe(2);
	});

	it('con el calendario en otra moneda, lo pasa a la del valor con el último cambio', () => {
		db.exec(`INSERT INTO fx_rate (currency, date, rate) VALUES ('USD', '2030-01-01', 1.1), ('USD', '2030-02-01', 1.25), ('GBP', '2030-02-01', 0.8)`);
		saveSchedule(db, ACME, { date: '2030-01-01', currency: 'USD', ...months({ 3: '0,5', 9: '0,5' }) });
		expect(estimate(ACME)).toBe(0.8);
		saveSchedule(db, UKCO, { date: '2030-01-01', currency: 'USD', ...months({ 3: '1' }) });
		expect(estimate(UKCO)).toBe(0.64);
	});

	it('la migración 13 hace el mismo cálculo que syncDividendEstimate', () => {
		db.exec(`INSERT INTO fx_rate (currency, date, rate) VALUES ('USD', '2030-02-01', 1.25), ('GBP', '2030-02-01', 0.8)`);
		saveSchedule(db, ACME, { date: '2030-01-01', currency: 'USD', ...months({ 3: '0,5', 9: '0,5' }) });
		saveSchedule(db, USCO, { date: '2030-01-01', ...months({ 3: '0,3', 6: '0,3', 9: '0,3', 12: '0,3' }) });
		saveSchedule(db, USCO, { date: '2030-05-01', change: '1', fxRate: '1,2', ...months({ 3: '0,3', 6: '0,33', 9: '0,33', 12: '0,33' }) });
		saveSchedule(db, UKCO, { date: '2030-01-01', ...months({ 4: '0,1234567' }) });
		const synced = [ACME, USCO, UKCO].map(estimate);
		expect(synced).toEqual([0.8, 1.29, 0.123457]);
		db.exec('UPDATE security SET dividend_estimate = 7');
		db.exec(MIGRATIONS.find((m) => m.version === 13)!.sql);
		expect([ACME, USCO, UKCO].map(estimate)).toEqual(synced);
	});
});

describe('corrección de un cambio de dividendo', () => {
	it('cambia la fecha y toma el cambio del BCE de la nueva; su versión del calendario se mueve con él', () => {
		db.exec(`INSERT INTO fx_rate (currency, date, rate) VALUES ('USD', '2030-01-01', 1.1), ('USD', '2031-05-14', 1.13)`);
		saveSchedule(db, USCO, { date: '2030-01-01', ...months({ 2: '0,25', 5: '0,25', 8: '0,25', 11: '0,25' }) });
		saveSchedule(db, USCO, { date: '2030-05-14', change: '1', note: 'Sube', ...months({ 2: '0,26', 5: '0,26', 8: '0,26', 11: '0,26' }) });
		const id = listChanges(db)[0].id;
		const result = updateChange(db, id, { date: '2031-05-14' });
		expect(result).toMatchObject({ ok: true, change: { date: '2031-05-14', oldAnnual: 1, newAnnual: 1.04, currency: 'USD', fxRate: 1.13, note: 'Sube' } });
		expect(scheduleVersions(db, USCO).map((v) => v.validFrom)).toEqual(['2030-01-01', '2031-05-14']);
		expect(currentSchedules(db, '2031-01-01').get(USCO)!.months[1]).toBe(0.25);
		// Con fxRate indicado manda ese.
		expect(updateChange(db, id, { date: '2031-05-15', fxRate: 1.2 })).toMatchObject({ ok: true, change: { date: '2031-05-15', fxRate: 1.2 } });
	});

	it('un cambio importado sin versión propia solo cambia de fecha; el calendario no se toca', () => {
		db.exec(`INSERT INTO fx_rate (currency, date, rate) VALUES ('USD', '2030-01-01', 1.1)`);
		saveSchedule(db, USCO, { date: '2031-11-14', ...months({ 2: '0,27', 5: '0,27', 8: '0,27', 11: '0,27' }) });
		db.exec(`INSERT INTO dividend_change (id, security_id, date, old_annual, new_annual, currency, fx_rate) VALUES (7, 2, '2030-05-14', 1.04, 1.08, 'USD', 1.1)`);
		expect(updateChange(db, 7, { date: '2031-05-14' })).toMatchObject({ ok: true, change: { date: '2031-05-14', oldAnnual: 1.04, newAnnual: 1.08, fxRate: 1.1 } });
		expect(scheduleVersions(db, USCO).map((v) => v.validFrom)).toEqual(['2031-11-14']);
	});

	it('no mueve la versión a una fecha que ya tiene otra, ni acepta fechas no válidas', () => {
		saveSchedule(db, ACME, { date: '2030-01-01', ...months({ 1: '1' }) });
		saveSchedule(db, ACME, { date: '2030-03-01', change: '1', ...months({ 1: '2' }) });
		const id = listChanges(db)[0].id;
		expect(updateChange(db, id, { date: '2030-01-01' })).toMatchObject({ ok: false, errors: [expect.stringMatching(/ya tiene una versión/)] });
		expect(updateChange(db, id, { date: '14/05/2030' })).toMatchObject({ ok: false });
		expect(listChanges(db)[0].date).toBe('2030-03-01');
	});
});
