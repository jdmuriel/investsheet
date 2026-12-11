import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import type { MiSnapshot } from '../engine/myinvestor.ts';
import { openDatabase } from './db.ts';
import { deviceId, endSession, getSession, importProposals, MyInvestorClient, newSession, proposals, saveReview, suggestedFrom, type Fetch, type ImportSession } from './myinvestor.ts';

// Todos los datos de estas pruebas son inventados.
let db: DatabaseSync;
beforeEach(() => {
	db = openDatabase(':memory:');
	db.exec(`
		INSERT INTO portfolio (id, name) VALUES (1, 'Prueba'), (2, 'Otra');
		INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (1, 1, 'MYINV', 'MyInvestor', 'EUR'), (2, 2, 'OTRA', 'Otra', 'EUR');
		INSERT INTO security (id, ticker, currency) VALUES (1, 'ACME', 'EUR'), (2, 'WDG', 'USD');
	`);
});

const snapshot: MiSnapshot = {
	format: 'investsheet-myinvestor',
	version: 1,
	fetchedAt: '2026-06-30T10:00:00Z',
	account: { id: 'A1', alias: 'Cuenta', iban: 'ES00', currency: 'EUR' },
	from: '2026-01-01',
	to: '2026-06-30',
	flows: [
		{ reference: 'F0', operationType: 'TRANSFERENCIA RECIBIDA', operationDate: '2026-03-01', concept: 'APORTACION', amount: 200 },
		{ reference: 'F1', operationClass: 'RENDIMIENTOS DE VALORES', operationType: 'ABONO DE DIVIDENDO', operationDate: '2026-03-10', concept: 'ACME SA', amount: 8.1, operationRef: 'ACME SA @ 20 0001' },
		{ reference: 'F2', operationType: 'OTRO', operationDate: '2026-03-11', concept: 'DESCONOCIDO', amount: 1 }
	],
	events: [
		{
			eventId: 'E1',
			eventType: 'DE',
			isin: 'ES0000000001',
			ticker: 'ACME',
			toolDescription: 'ACME SA',
			operationDate: '2026-03-09',
			detail: { eventType: 'DE', eventCurrency: 'EUR', taxSharesMarketExpenses: 0.5, taxSharesOriginWithholding: 0, taxSharesDestinationWithholding: 0.095 }
		}
	],
	orders: [{ id: 'O1', operation: 'COMPRA', status: 'COMPLETE', toolName: 'ACME SA', ticker: 'ACME', currency: 'EUR', detail: { executionDate: '2026-03-02', executedShares: 20, priceCurrency: 9, grossAmountOperationCurrency: 180, netAmountCurrency: 182 } }]
};

describe('propuestas e importación', () => {
	it('reconoce el valor por ticker, importa lo elegido una sola vez y recuerda el ISIN', () => {
		const list = proposals(db, 1, snapshot);
		expect(list.map((p) => [p.type, p.status])).toEqual([
			['APORTACION', 'nueva'],
			['COMPRA', 'revisar'],
			['DIVIDENDOS', 'nueva'],
			[null, 'incompleta']
		]);
		const result = importProposals(db, 1, 1, snapshot, list.map((p) => ({ key: p.key, type: p.type ? undefined : 'INTERESES' })));
		expect(result).toEqual({ saved: 4, failed: [] });
		const rows = db.prepare('SELECT type, source, external_ref, notes FROM operation ORDER BY date, seq').all();
		expect(rows).toMatchObject([
			{ type: 'APORTACION', source: 'myinvestor', external_ref: 'myinvestor:mov:F0' },
			{ type: 'COMPRA', external_ref: 'myinvestor:orden:O1', notes: 'MyInvestor: ACME SA' },
			{ type: 'DIVIDENDOS', external_ref: 'myinvestor:mov:F1' },
			{ type: 'INTERESES', external_ref: 'myinvestor:mov:F2' }
		]);
		expect(db.prepare('SELECT isin FROM security WHERE id = 1').get()).toEqual({ isin: 'ES0000000001' });
		const balance = db.prepare('SELECT sum(amount) AS s FROM cash_leg WHERE account_id = 1').get() as { s: number };
		expect(balance.s).toBe(20000 - 18200 + 810 + 100);
		// Una segunda vez no hay nada nuevo.
		expect(proposals(db, 1, snapshot).every((p) => p.status === 'importada')).toBe(true);
		expect(importProposals(db, 1, 1, snapshot, list.map((p) => ({ key: p.key, type: 'INTERESES' })))).toEqual({ saved: 0, failed: [] });
		expect(suggestedFrom(db, 1)).toBe('2026-03-04');
	});

	it('recuerda el valor elegido para un nombre de MyInvestor y deja cambiarlo', () => {
		// Dividendos sin evento: solo traen el nombre, y el ticker no coincide con ningún valor.
		const flow = (reference: string, date: string) => ({ reference, operationClass: 'RENDIMIENTOS DE VALORES', operationType: 'ABONO DE DIVIDENDO', operationDate: date, concept: 'WIDGET CORP @', amount: 3, operationRef: 'WIDGET CORP @ 10 0001' });
		const first: MiSnapshot = { ...snapshot, flows: [flow('D1', '2026-02-10')], events: [], orders: [] };
		const [p] = proposals(db, 1, first);
		expect(p).toMatchObject({ name: 'WIDGET CORP', securityId: null, status: 'incompleta' });
		expect(importProposals(db, 1, 1, first, [{ key: p.key, securityId: 2 }])).toEqual({ saved: 1, failed: [] });
		// La siguiente descarga ya lo reconoce.
		const next: MiSnapshot = { ...first, flows: [flow('D2', '2026-05-10')] };
		const [q] = proposals(db, 1, next);
		expect(q.securityId).toBe(2);
		expect(q.notes.join(' ')).not.toMatch(/Elige el valor/);
		// Lo elegido en pantalla manda sobre lo recordado, y pasa a ser lo recordado.
		expect(importProposals(db, 1, 1, next, [{ key: q.key, securityId: 1 }])).toEqual({ saved: 1, failed: [] });
		expect(db.prepare("SELECT security_id AS s FROM operation WHERE external_ref = 'myinvestor:mov:D2'").get()).toEqual({ s: 1 });
		expect(proposals(db, 1, { ...first, flows: [flow('D3', '2026-08-10')] })[0].securityId).toBe(1);
	});

	it('un dividendo sin evento se importa con el desglose del calendario y la retención en origen del valor', () => {
		db.exec(`
			UPDATE security SET wht_source_pct = 0.15, wht_dest_pct = 0.04 WHERE id = 2;
			INSERT INTO dividend_schedule (security_id, valid_from, currency, months_json) VALUES (2, '2026-11-01', 'USD', '[0,0,0.6,0,0,0.6,0,0,0.6,0,0,0.6]');
			INSERT INTO fx_rate (currency, date, rate, source) VALUES ('USD', '2026-03-01', 1.1, 'ecb');
		`);
		// 3 × 0,60 = 1,80 USD, 15 % en origen y 19 % de lo que queda en destino (la regla de MyInvestor, no el 4 % del valor).
		const credit = { reference: 'W1', operationClass: 'RENDIMIENTOS DE VALORES', operationType: 'ABONO DE DIVIDENDO', operationDate: '2026-03-02', concept: 'WIDGET INC @ 3', amount: 1.13 };
		const snap: MiSnapshot = { ...snapshot, flows: [credit], events: [], orders: [] };
		const [p] = proposals(db, 1, snap);
		expect(p).toMatchObject({ securityId: null, status: 'incompleta' });
		// Se elige el valor en pantalla: al importar se recuerda y se calcula el desglose (el calendario empieza después: vale el primero).
		expect(importProposals(db, 1, 1, snap, [{ key: p.key, securityId: 2 }])).toEqual({ saved: 1, failed: [] });
		const op = db.prepare("SELECT input_json AS j FROM operation WHERE external_ref = 'myinvestor:mov:W1'").get() as { j: string };
		expect(JSON.parse(op.j)).toMatchObject({ quantity: '3', price: '0.6', currency: 'USD', amount: '1.8', whtSource: '0.27', whtDest: '0.29', cashTotal: '1.13' });
		expect(db.prepare("SELECT notes FROM operation WHERE external_ref = 'myinvestor:mov:W1'").get()).toEqual({ notes: 'MyInvestor: WIDGET INC @ 3. Desglose calculado a partir del calendario de dividendos.' });
	});

	it('un dividendo sin evento toma el dividendo por acción de otro cobro del mismo valor en otra cuenta, o el indicado', () => {
		db.exec(`
			UPDATE security SET wht_source_pct = 0.15 WHERE id = 2;
			INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (3, 1, 'OTRO', 'Otro bróker', 'EUR');
			INSERT INTO dividend_schedule (security_id, valid_from, currency, months_json) VALUES (2, '2026-01-01', 'USD', '[0,0,0.7,0,0,0.7,0,0,0.7,0,0,0.7]');
			INSERT INTO fx_rate (currency, date, rate, source) VALUES ('USD', '2026-03-01', 1.1, 'ecb');
			INSERT INTO operation (id, portfolio_id, date, seq, type, account_id, security_id, quantity, price, currency, amount_local, notes) VALUES
				(50, 1, '2026-03-04', 1, 'DIVIDENDOS', 3, 2, 10, 0.61, 'USD', 610, NULL),
				(51, 1, '2026-03-02', 1, 'DIVIDENDOS', 3, 2, 10, 0.65, 'USD', 650, 'Desglose calculado a partir del calendario de dividendos.');
		`);
		const credit = { reference: 'W2', operationClass: 'RENDIMIENTOS DE VALORES', operationType: 'ABONO DE DIVIDENDO', operationDate: '2026-03-02', concept: 'WIDGET INC @ 3', amount: 1.13 };
		const snap: MiSnapshot = { ...snapshot, flows: [credit], events: [], orders: [] };
		db.exec("INSERT INTO setting (key, value) VALUES ('myinvestor.valor.WIDGET INC', '2')");
		const [p] = proposals(db, 1, snap);
		// El calculado no cuenta; el de la otra cuenta, sí.
		expect(p.estimate).toMatchObject({ perShare: 0.61, source: 'anotado' });
		expect(proposals(db, 1, snap, { [p.key]: 0.62 })[0].fields.price).toBe('0.62');
		expect(importProposals(db, 1, 1, snap, [{ key: p.key, perShare: 0.62 }])).toEqual({ saved: 1, failed: [] });
		const op = db.prepare("SELECT price, notes FROM operation WHERE external_ref = 'myinvestor:mov:W2'").get();
		expect(op).toEqual({ price: 0.62, notes: 'MyInvestor: WIDGET INC @ 3. Dividendo por acción indicado al importar; retenciones calculadas.' });
	});

	it('los depósitos van como traspasos a la cuenta de depósitos de la cartera, y las notas dicen lo calculado', () => {
		db.exec("INSERT INTO account (id, portfolio_id, code, name, currency) VALUES (4, 1, 'MIDEP', 'Depósito MyInvestor', 'EUR')");
		const flows = [
			{ reference: 'P1', operationClass: 'MOVIMIENTOS DEPOSITOS', operationType: 'CARGO P/DEPOSITO', operationDate: '2026-03-02', concept: 'APERTURA DEP.: 000011', amount: -100 },
			{ reference: 'P2', operationClass: 'MOVIMIENTOS DEPOSITOS', operationType: 'ABONO LIQUIDAC DEPO', operationDate: '2026-06-02', concept: 'INTERESES DEP.: 000011', amount: 100.81 }
		];
		const snap: MiSnapshot = { ...snapshot, flows: [snapshot.flows[0], ...flows], events: [], orders: [] };
		const list = proposals(db, 1, snap);
		expect(list.map((p) => [p.type, p.status])).toEqual([
			['APORTACION', 'nueva'],
			['TRASPASO', 'nueva'],
			['TRASPASO', 'nueva'],
			['INTERESES', 'revisar']
		]);
		expect(importProposals(db, 1, 1, snap, list.map((p) => ({ key: p.key })))).toEqual({ saved: 4, failed: [] });
		const balances = db.prepare('SELECT account_id AS a, sum(amount) AS s FROM cash_leg GROUP BY account_id ORDER BY account_id').all();
		expect(balances).toEqual([
			{ a: 1, s: 20000 + 81 },
			{ a: 4, s: 0 }
		]);
		expect(db.prepare("SELECT notes FROM operation WHERE type = 'INTERESES'").get()).toEqual({ notes: 'MyInvestor: INTERESES DEP.: 000011. Retención calculada (19 %).' });
	});

	it('no importa a una cuenta de otra cartera ni sin el tipo elegido', () => {
		expect(importProposals(db, 1, 2, snapshot, [{ key: 'myinvestor:mov:F0' }]).failed[0].errors[0]).toMatch(/cartera/);
		expect(importProposals(db, 1, 1, snapshot, [{ key: 'myinvestor:mov:F2' }]).failed[0].errors).toEqual(['Falta elegir el tipo.']);
	});
});

it('entra siempre con el mismo identificador de dispositivo', () => {
	const id = deviceId(db);
	expect(id).toMatch(/^[0-9a-f-]{36}$/);
	expect(deviceId(db)).toBe(id);
});

describe('revisión guardada', () => {
	// Una sesión que no está en memoria, como tras parar o reiniciar la máquina.
	const lost = (id: string): ImportSession => ({ id, expires: 0, client: null, pending: null, accounts: [], signature: null, snapshot, appAccountId: 1, perShare: { F1: 0.5 } });

	it('sigue disponible sin la sesión en memoria, sin acceso a MyInvestor', () => {
		saveReview(db, lost('perdida'));
		const s = getSession(db, 'perdida');
		expect(s?.client).toBeNull();
		expect([s?.snapshot?.flows.length, s?.appAccountId, s?.perShare]).toEqual([3, 1, { F1: 0.5 }]);
	});

	it('se borra al terminar y al quitar lo descargado', () => {
		const s = newSession();
		s.snapshot = snapshot;
		s.appAccountId = 1;
		saveReview(db, s);
		s.snapshot = null;
		saveReview(db, s);
		expect(getSession(db, s.id)?.snapshot).toBeNull();
		saveReview(db, lost('otra'));
		endSession(db, 'otra');
		expect(getSession(db, 'otra')).toBeNull();
	});

	it('caduca tras días sin usarla, también la que sigue en memoria', () => {
		const s = newSession();
		s.snapshot = snapshot;
		s.appAccountId = 1;
		saveReview(db, s);
		db.prepare('UPDATE import_review SET updated_at = ?').run('2000-01-01T00:00:00.000Z');
		expect(getSession(db, s.id)?.snapshot).toBeNull();
		expect(db.prepare('SELECT count(*) AS n FROM import_review').get()).toEqual({ n: 0 });
	});
});

describe('cliente', () => {
	function fakeApi(routes: Record<string, (body: Record<string, string> | null, headers: Record<string, string>) => [number, unknown]>): { fetch: Fetch; calls: string[] } {
		const calls: string[] = [];
		const fetch = (async (url: string, init: RequestInit) => {
			const path = url.replace('https://api.myinvestor.es', '');
			calls.push(`${init.method} ${path}`);
			const route = Object.keys(routes).find((r) => `${init.method} ${path}`.startsWith(r));
			if (!route) return new Response('{}', { status: 404 });
			const [status, body] = routes[route](init.body ? JSON.parse(String(init.body)) : null, init.headers as Record<string, string>);
			return new Response(JSON.stringify(body), { status });
		}) as unknown as Fetch;
		return { fetch, calls };
	}
	const token = (status = 200) => [status, { payload: { data: { accessToken: 'T', refreshToken: 'R', refreshExpiresIn: 60 } } }] as [number, unknown];

	it('entra con el código de la primera respuesta', async () => {
		const api = fakeApi({
			'POST /login/api/v2/auth/token': (body) => (body?.code === '123456' ? token() : body?.code ? [400, {}] : [202, { payload: { data: { otpId: 'OTP', signatureRequestId: 'SIG' } } }])
		});
		const client = new MyInvestorClient(api.fetch);
		const first = await client.login('usuario', 'clave');
		expect(first).toEqual({ status: 'code', processId: 'OTP|SIG' });
		expect(await client.confirm('usuario', 'clave', 'OTP|SIG', '000000')).toEqual({ status: 'error', message: expect.stringMatching(/incorrect/) });
		expect(await client.confirm('usuario', 'clave', 'OTP|SIG', '123456')).toEqual({ status: 'ok' });
		expect(client.loggedIn).toBe(true);
	});

	it('pide el SMS si la firma lo exige y valida el código antes de volver a pedir el acceso', async () => {
		const sig = '11111111-2222-3333-4444-555555555555';
		let validated = false;
		const api = fakeApi({
			'POST /login/api/v2/auth/token': () => (validated ? token() : [202, { payload: { data: { signatureRequestId: sig, pendingSignatureMethods: [['OTP_SMS']] } } }]),
			[`POST /signature/api/v3/public/signature/${sig}?method=OTP_SMS`]: () => [200, { payload: { data: { signatureId: 'S1' } } }],
			[`POST /signature/api/v3/public/signature/${sig}/validate/S1`]: (body) => {
				validated = body?.code === '654321';
				return [200, { payload: { data: { status: validated ? 'COMPLETE' : 'PENDING' } } }];
			}
		});
		const client = new MyInvestorClient(api.fetch);
		const first = await client.login('usuario', 'clave');
		expect(first).toEqual({ status: 'code', processId: `${sig}|S1` });
		expect(await client.confirm('usuario', 'clave', `${sig}|S1`, '654321')).toEqual({ status: 'ok' });
	});

	it('el captcha se explica', async () => {
		const api = fakeApi({ 'POST /login/api/v2/auth/token': () => [403, { status: { code: 'SECURITY_001', message: 'captcha' } }] });
		const result = await new MyInvestorClient(api.fetch).login('usuario', 'clave');
		expect(result).toMatchObject({ status: 'error', message: expect.stringMatching(/captcha/) });
	});

	it('descarga movimientos por tramos, eventos con el detalle de los dividendos del periodo y órdenes ejecutadas con su detalle', async () => {
		const api = fakeApi({
			'GET /cperf-server/api/v2/cash-accounts/C1/flows': () => [200, { payload: { data: { flowList: [{ reference: 'F', operationDate: '2026-02-01', amount: 1 }] } } }],
			'GET /broker/v2/financial-events?': () => [200, { payload: { data: [{ eventId: 'E1', eventType: 'DE', operationDate: '2026-02-01' }, { eventId: 'E2', eventType: 'de', operationDate: Date.UTC(2026, 2, 10) }, { eventId: 'E0', eventType: 'DE', operationDate: '2020-01-01' }, { eventId: 'X1', eventType: 'SP', operationDate: '2026-02-01' }] } }],
			'GET /broker/v2/financial-events/E1': () => [200, { payload: { data: { eventCurrency: 'EUR' } } }],
			'GET /broker/v2/stock-orders?': () => [200, { payload: { data: [{ id: 'O1', status: 'COMPLETE' }, { id: 'O2', status: 'CANCEL' }] } }],
			'GET /broker/v2/stock-orders/O1': () => [200, { payload: { data: { executedShares: 1 } } }]
		});
		const client = new MyInvestorClient(api.fetch);
		const result = await client.snapshot({ id: 'C1', uuid: '', alias: 'Cuenta', iban: 'ES00', currency: 'EUR', securitiesAccountId: 'V1' }, '2026-01-01', '2026-06-30');
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(api.calls.filter((c) => c.includes('/flows'))).toEqual([
			'GET /cperf-server/api/v2/cash-accounts/C1/flows?dateFrom=20260501&dateTo=20260630',
			'GET /cperf-server/api/v2/cash-accounts/C1/flows?dateFrom=20260301&dateTo=20260430',
			'GET /cperf-server/api/v2/cash-accounts/C1/flows?dateFrom=20260101&dateTo=20260228'
		]);
		expect(result.snapshot.flows).toHaveLength(1);
		// Se guardan todos los eventos; el detalle, solo de los dividendos del periodo (también con la fecha en milisegundos).
		expect(result.snapshot.events.map((e) => [e.eventId, e.detail ?? null, e.detailError ?? null])).toEqual([
			['E1', { eventCurrency: 'EUR' }, null],
			['E2', null, 'MyInvestor respondió 404 a /broker/v2/financial-events/E2.'],
			['E0', null, null],
			['X1', null, null]
		]);
		expect(result.snapshot.orders.map((o) => [o.id, o.detail ?? null])).toEqual([
			['O1', { executedShares: 1 }],
			['O2', null]
		]);
	});

	it('si MyInvestor pide firmar los movimientos antiguos, devuelve la solicitud', async () => {
		const api = fakeApi({ 'GET /cperf-server/api/v2/cash-accounts/C1/flows': () => [200, { payload: { data: { signatureRequestId: 'R1', pendingSignatureMethods: ['INAPP'] } } }] });
		const result = await new MyInvestorClient(api.fetch).flows({ id: 'C1', uuid: '', alias: '', iban: '', currency: 'EUR', securitiesAccountId: null }, '2026-01-01', '2026-02-28');
		expect(result).toEqual({ ok: false, signatureRequestId: 'R1', methods: ['INAPP'] });
	});
});
