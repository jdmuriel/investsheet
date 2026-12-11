import { error, fail, type Cookies } from '@sveltejs/kit';
import { isSnapshot, selectedByDefault } from '#lib/engine/myinvestor.ts';
import { OPERATION_TYPES } from '#lib/engine/operations.ts';
import {
	deviceId,
	endSession,
	getSession,
	importProposals,
	MyInvestorClient,
	newSession,
	proposals,
	rememberAccount,
	rememberChoices,
	rememberedAccount,
	REVIEW_DAYS,
	saveReview,
	suggestedFrom,
	today,
	type ImportChoice,
	type ImportSession
} from '#lib/server/myinvestor.ts';
import { getDb, listAccounts, listSecurities } from '#lib/server/store.ts';
import type { Actions, PageServerLoad } from './$types';

const COOKIE = 'myinvestor';
/** La cookie dura lo que la revisión guardada (`REVIEW_DAYS` sin usarla) y se renueva en cada uso. */
const cookieOptions = { path: '/ajustes/myinvestor', httpOnly: true, sameSite: 'lax' as const, maxAge: REVIEW_DAYS * 86_400 };

/** Tipos que se pueden elegir para un movimiento que no se reconoce. */
const CHOOSABLE = ['APORTACION', 'RETIRADA', 'INTERESES', 'GASTOS', 'DIVIDENDOS', 'VENTADERECHOS', 'DEVOLUCIONPRIMA', 'INGRESOPROMOCION', 'PERDIDASFONDOS', 'COMPENSACIONFONDOS'] as const;

function session(cookies: Cookies): ImportSession | null {
	const s = getSession(getDb(), cookies.get(COOKIE));
	if (s) cookies.set(COOKIE, s.id, cookieOptions);
	return s;
}
function startSession(cookies: Cookies): ImportSession {
	endSession(getDb(), cookies.get(COOKIE));
	const s = newSession();
	cookies.set(COOKIE, s.id, cookieOptions);
	return s;
}
function portfolioFrom(locals: App.Locals) {
	if (locals.portfolioId == null) error(404, 'No hay ninguna cartera');
	return locals.portfolioId;
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const load: PageServerLoad = ({ url, locals, cookies }) => {
	void url.searchParams.get('cartera');
	const portfolioId = portfolioFrom(locals);
	const db = getDb();
	const s = session(cookies);
	const appAccounts = listAccounts(portfolioId, db).filter((a) => !a.closed);
	const step = s?.snapshot ? 'propuestas' : s?.pending ? 'codigo' : s?.signature ? 'firma' : s?.client?.loggedIn ? 'cuentas' : 'entrar';
	const base = {
		step,
		today: today(),
		appAccounts: appAccounts.map((a) => ({ id: a.id, code: a.code, name: a.name, from: suggestedFrom(db, a.id) })),
		types: CHOOSABLE.map((t) => ({ type: t, label: OPERATION_TYPES[t].label, needsSecurity: 'security' in OPERATION_TYPES[t].fields })),
		accounts: (s?.accounts ?? []).map((a) => ({ id: a.id, alias: a.alias, iban: a.iban ? `…${a.iban.slice(-4)}` : '', currency: a.currency, remembered: rememberedAccount(db, a.id) }))
	};
	if (!s?.snapshot || s.appAccountId == null) return { ...base, result: null };
	const account = db.prepare('SELECT a.id, a.code, a.name, a.currency, p.name AS portfolio FROM account a JOIN portfolio p ON p.id = a.portfolio_id WHERE a.id = ?').get(s.appAccountId) as
		| { id: number; code: string; name: string; currency: string; portfolio: string }
		| undefined;
	if (!account) return { ...base, result: null };
	const list = proposals(db, s.appAccountId, s.snapshot, s.perShare);
	return {
		...base,
		result: {
			account,
			from: s.snapshot.from,
			to: s.snapshot.to,
			source: `${s.snapshot.account.alias || 'Cuenta'} ${s.snapshot.account.iban ? `…${s.snapshot.account.iban.slice(-4)}` : ''}`.trim(),
			securities: listSecurities(db).map((x) => ({ id: x.id, ticker: x.ticker, name: x.name ?? '' })),
			proposals: list.map((p) => ({ ...p, selected: selectedByDefault(p) }))
		}
	};
};

/** Elecciones de la pantalla: de las filas marcadas o, para recalcular, de todas las que tienen valor elegido. */
function readChoices(data: FormData, onlyMarked: boolean): ImportChoice[] {
	const keys = onlyMarked
		? data.getAll('k').map(String)
		: [...data.keys()].filter((k) => k.startsWith('valor:')).map((k) => k.slice('valor:'.length));
	const perShare = readPerShare(data);
	return keys.map((key) => {
		const security = String(data.get(`valor:${key}`) ?? '');
		return { key, type: String(data.get(`tipo:${key}`) ?? '') || undefined, securityId: /^\d+$/.test(security) ? Number(security) : null, perShare: perShare[key] ?? null };
	});
}

/** Dividendo por acción tecleado en los cobros sin desglose (campos `dpa:<clave>`); los vacíos o no válidos no cuentan. */
function readPerShare(data: FormData): Record<string, number> {
	const result: Record<string, number> = {};
	for (const [name, value] of data.entries()) {
		if (!name.startsWith('dpa:')) continue;
		const n = Number(String(value).trim().replace(',', '.'));
		if (Number.isFinite(n) && n > 0) result[name.slice('dpa:'.length)] = n;
	}
	return result;
}

export const actions: Actions = {
	entrar: async ({ request, cookies }) => {
		const data = await request.formData();
		const user = String(data.get('usuario') ?? '').trim();
		const password = String(data.get('clave') ?? '');
		if (!user || !password) return fail(400, { error: 'Falta el usuario o la contraseña.' });
		const s = startSession(cookies);
		s.client = new MyInvestorClient(fetch, deviceId(getDb()));
		try {
			const result = await s.client.login(user, password);
			if (result.status === 'error') {
				endSession(getDb(), s.id);
				return fail(400, { error: result.message });
			}
			if (result.status === 'code') s.pending = { user, password, processId: result.processId };
			else s.accounts = await s.client.accounts();
		} catch (e) {
			endSession(getDb(), s.id);
			return fail(502, { error: `No se ha podido entrar en MyInvestor: ${message(e)}` });
		}
	},

	codigo: async ({ request, cookies }) => {
		const s = session(cookies);
		if (!s?.client || !s.pending) return fail(400, { error: 'El acceso a MyInvestor ha caducado: vuelve a entrar.' });
		const code = String((await request.formData()).get('codigo') ?? '');
		try {
			const result = await s.client.confirm(s.pending.user, s.pending.password, s.pending.processId, code);
			if (result.status !== 'ok') return fail(400, { error: result.status === 'error' ? result.message : 'MyInvestor pide otro código.' });
			s.pending = null;
			s.accounts = await s.client.accounts();
		} catch (e) {
			return fail(502, { error: `No se ha podido entrar en MyInvestor: ${message(e)}` });
		}
	},

	descargar: async ({ request, cookies, locals }) => {
		const portfolioId = portfolioFrom(locals);
		const s = session(cookies);
		if (!s?.client?.loggedIn) return fail(400, { error: 'El acceso a MyInvestor ha caducado: vuelve a entrar.' });
		const data = await request.formData();
		const account = s.accounts.find((a) => a.id === data.get('cuenta'));
		const appAccountId = Number(data.get('destino'));
		const from = String(data.get('desde') ?? '');
		const to = String(data.get('hasta') ?? '') || today();
		if (!account) return fail(400, { error: 'Elige la cuenta de MyInvestor.' });
		if (!listAccounts(portfolioId, getDb()).some((a) => a.id === appAccountId)) return fail(400, { error: 'Elige la cuenta de la aplicación.' });
		if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || from > to) return fail(400, { error: 'Revisa las fechas.' });
		rememberAccount(getDb(), account.id, appAccountId);
		try {
			const result = await s.client.snapshot(account, from, to);
			if (result.ok) {
				s.snapshot = result.snapshot;
				s.appAccountId = appAccountId;
				s.perShare = {};
				saveReview(getDb(), s);
				return;
			}
			if (!result.methods.includes('INAPP')) return fail(400, { error: `MyInvestor pide una firma que no se sabe hacer (${result.methods.join(', ') || 'sin método'}). Prueba con una fecha más reciente.` });
			await s.client.requestSignature(result.signatureRequestId);
			s.signature = { requestId: result.signatureRequestId, accountId: account.id, appAccountId, from, to };
		} catch (e) {
			return fail(502, { error: `No se han podido descargar los movimientos: ${message(e)}` });
		}
	},

	firmado: async ({ cookies }) => {
		const s = session(cookies);
		if (!s?.client?.loggedIn || !s.signature) return fail(400, { error: 'El acceso a MyInvestor ha caducado: vuelve a entrar.' });
		const pending = s.signature;
		const account = s.accounts.find((a) => a.id === pending.accountId);
		if (!account) return fail(400, { error: 'El acceso a MyInvestor ha caducado: vuelve a entrar.' });
		try {
			const status = await s.client.signatureStatus(pending.requestId);
			if (status !== 'COMPLETE') return fail(400, { error: status === 'PENDING' ? 'Todavía no está aprobada en la aplicación de MyInvestor.' : `La firma ha quedado como «${status}»: vuelve a descargar.` });
			const result = await s.client.snapshot(account, pending.from, pending.to, pending.requestId);
			if (!result.ok) return fail(400, { error: 'MyInvestor sigue pidiendo la firma.' });
			s.signature = null;
			s.snapshot = result.snapshot;
			s.appAccountId = pending.appAccountId;
			s.perShare = {};
			saveReview(getDb(), s);
		} catch (e) {
			return fail(502, { error: `No se han podido descargar los movimientos: ${message(e)}` });
		}
	},

	fichero: async ({ request, cookies, locals }) => {
		const portfolioId = portfolioFrom(locals);
		const data = await request.formData();
		const file = data.get('fichero');
		const appAccountId = Number(data.get('destino'));
		if (!(file instanceof File) || file.size === 0) return fail(400, { error: 'Elige el fichero.' });
		if (!listAccounts(portfolioId, getDb()).some((a) => a.id === appAccountId)) return fail(400, { error: 'Elige la cuenta de la aplicación.' });
		let snapshot: unknown;
		try {
			snapshot = JSON.parse(await file.text());
		} catch {
			return fail(400, { error: 'El fichero no es JSON.' });
		}
		if (!isSnapshot(snapshot)) return fail(400, { error: 'El fichero no es una descarga de MyInvestor hecha con investsheet.' });
		const s = session(cookies) ?? startSession(cookies);
		s.snapshot = snapshot;
		s.appAccountId = appAccountId;
		s.perShare = {};
		saveReview(getDb(), s);
		rememberAccount(getDb(), snapshot.account.id, appAccountId);
	},

	importar: async ({ request, cookies }) => {
		const s = session(cookies);
		if (!s?.snapshot || s.appAccountId == null) return fail(400, { error: `No queda ninguna descarga en revisión (se descarta tras ${REVIEW_DAYS} días sin usarla): vuelve a descargar.` });
		const db = getDb();
		const account = db.prepare('SELECT portfolio_id FROM account WHERE id = ?').get(s.appAccountId) as { portfolio_id: number } | undefined;
		if (!account) return fail(400, { error: 'La cuenta ya no existe.' });
		const data = await request.formData();
		const choices = readChoices(data, true);
		if (!choices.length) return fail(400, { error: 'No has marcado ninguna.' });
		s.perShare = readPerShare(data);
		saveReview(db, s);
		return { imported: importProposals(db, account.portfolio_id, s.appAccountId, s.snapshot, choices) };
	},

	/** Recuerda los valores elegidos y vuelve a calcular las propuestas, sin importar nada. */
	recalcular: async ({ request, cookies }) => {
		const s = session(cookies);
		if (!s?.snapshot || s.appAccountId == null) return fail(400, { error: `No queda ninguna descarga en revisión (se descarta tras ${REVIEW_DAYS} días sin usarla): vuelve a descargar.` });
		const data = await request.formData();
		s.perShare = readPerShare(data);
		saveReview(getDb(), s);
		rememberChoices(getDb(), s.appAccountId, s.snapshot, readChoices(data, false));
	},

	volver: async ({ cookies }) => {
		const s = session(cookies);
		if (s) {
			s.snapshot = null;
			s.signature = null;
			s.perShare = {};
			saveReview(getDb(), s);
		}
	},

	salir: async ({ cookies }) => {
		endSession(getDb(), cookies.get(COOKIE));
		cookies.delete(COOKIE, { path: cookieOptions.path });
	}
};
