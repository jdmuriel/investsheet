/**
 * Importación desde MyInvestor (4.7): cliente de la API de su aplicación, sesiones de importación en
 * memoria y alta de las operaciones elegidas. La API no está documentada; cómo se usa y de dónde sale,
 * en docs/myinvestor.md. Nunca se guarda la contraseña: solo vive en memoria hasta completar el acceso.
 */
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { eventDates, isDividendEvent, proposeOperations, type DividendHint, type ExistingOperation, type MiEvent, type MiFlow, type MiOrder, type MiSnapshot, type Proposal } from '../engine/myinvestor.ts';
import { isOperationType, typeDefinition } from '../engine/operations.ts';
import { scheduleVersions } from './dividends.ts';
import { fxOn, getSetting, setSetting } from './market.ts';
import { saveOperation } from './operations.ts';

export type Fetch = typeof fetch;
const BASE = 'https://api.myinvestor.es';
const TIMEOUT = 30_000;

/** Cuenta de efectivo de MyInvestor con su cuenta de valores asociada. */
export interface MiAccount {
	id: string;
	uuid: string;
	alias: string;
	iban: string;
	currency: string;
	securitiesAccountId: string | null;
}

export type LoginResult = { status: 'ok' } | { status: 'code'; processId: string } | { status: 'error'; message: string };
export type FlowsResult = { ok: true; flows: MiFlow[] } | { ok: false; signatureRequestId: string; methods: string[] };

const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
export const today = () => madrid.format(new Date());
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
/** Primer día del mes que queda `months - 1` meses antes del de `iso`: tramos de meses completos. */
const stepStart = (iso: string, months: number, from: string) => {
	const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - months, 1));
	const start = d.toISOString().slice(0, 10);
	return start > from ? start : from;
};
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const methodsOf = (data: { pendingSignatureMethods?: unknown }) => ((data.pendingSignatureMethods as unknown[]) ?? []).flat().map(String);

export class MyInvestorClient {
	private headers: Record<string, string>;
	private fetcher: Fetch;
	readonly deviceId: string;
	// Sin propiedades en el constructor: los scripts se ejecutan con Node sin compilar.
	constructor(fetcher: Fetch = fetch, deviceId: string = randomUUID()) {
		this.fetcher = fetcher;
		this.deviceId = deviceId;
		this.headers = {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			Origin: BASE,
			Referer: BASE,
			'User-Agent': 'Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
			'x-myinvestor-app': 'version=3.135.1,platform=web',
			'x-device-id': deviceId
		};
	}

	get loggedIn(): boolean {
		return 'Authorization' in this.headers;
	}

	private async request(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Response> {
		return this.fetcher(BASE + path, { method, headers: { ...this.headers, ...extra }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
	}
	private async data<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
		const response = await this.request(method, path, body, extra);
		if (!response.ok) throw new Error(`MyInvestor respondió ${response.status} a ${path.split('?')[0]}.`);
		return ((await response.json()) as { payload: { data: T } }).payload.data;
	}

	/** Primer paso del acceso. Puede pedir un código (SMS) o entrar directamente. */
	async login(user: string, password: string): Promise<LoginResult> {
		const response = await this.request('POST', '/login/api/v2/auth/token', { customerId: user, password });
		if (response.status === 202) {
			const data = ((await response.json()) as { payload?: { data?: Record<string, unknown> } }).payload?.data ?? {};
			if (data.otpId && data.signatureRequestId) return { status: 'code', processId: `${data.otpId}|${data.signatureRequestId}` };
			if (data.signatureRequestId && methodsOf(data).includes('OTP_SMS')) {
				const sms = await this.data<{ signatureId: string }>('POST', `/signature/api/v3/public/signature/${data.signatureRequestId}?method=OTP_SMS`);
				return { status: 'code', processId: `${data.signatureRequestId}|${sms.signatureId}` };
			}
			return { status: 'error', message: `MyInvestor pide una confirmación que no se sabe hacer (${methodsOf(data).join(', ') || 'sin método'}).` };
		}
		return this.finish(response);
	}

	/** Segundo paso: el código recibido por SMS. */
	async confirm(user: string, password: string, processId: string, code: string): Promise<LoginResult> {
		const [left, right] = processId.split('|');
		if (!/^\d{6}$/.test(code.trim())) return { status: 'error', message: 'El código tiene seis cifras.' };
		if (isUuid(left)) {
			const validated = await this.request('POST', `/signature/api/v3/public/signature/${left}/validate/${right}`, { code: code.trim() });
			if (!validated.ok) return { status: 'error', message: 'Código incorrecto.' };
			const status = ((await validated.json()) as { payload?: { data?: { status?: string } } }).payload?.data?.status;
			if (status !== 'COMPLETE') return { status: 'error', message: 'Código incorrecto.' };
			return this.finish(await this.request('POST', '/login/api/v2/auth/token', { customerId: user, password }));
		}
		return this.finish(await this.request('POST', '/login/api/v2/auth/token', { customerId: user, password, otpId: left, signatureRequestId: right, code: code.trim() }));
	}

	private async finish(response: Response): Promise<LoginResult> {
		if (response.ok && response.status !== 202) {
			const token = ((await response.json()) as { payload?: { data?: { accessToken?: string } } }).payload?.data?.accessToken;
			if (!token) return { status: 'error', message: 'MyInvestor no ha devuelto el acceso.' };
			this.headers.Authorization = `Bearer ${token}`;
			return { status: 'ok' };
		}
		if (response.status === 400) return { status: 'error', message: 'Usuario, contraseña o código incorrectos.' };
		if (response.status === 403) {
			const body = (await response.json().catch(() => ({}))) as { status?: { code?: string; message?: string } };
			if (body.status?.code === 'SECURITY_001') return { status: 'error', message: 'MyInvestor pide un captcha desde este servidor. Suele pasarse solo: prueba otra vez dentro de unas horas sin reintentar entretanto, o descarga los datos con el script local y súbelos como fichero (docs/myinvestor.md).' };
			return { status: 'error', message: body.status?.message || 'MyInvestor ha rechazado el acceso.' };
		}
		return { status: 'error', message: `MyInvestor respondió ${response.status}.` };
	}

	async accounts(): Promise<MiAccount[]> {
		const cash = await this.data<Record<string, unknown>[]>('GET', '/cperf-server/api/v2/cash-accounts/self');
		const securities = await this.data<Record<string, unknown>[]>('GET', '/cperf-server/api/v2/securities-accounts/self-basic');
		return cash
			.filter((a) => (a.status === 'ACTIVE' || a.active === true) && a.accountType === 'CASH_ACCOUNT')
			.map((a) => ({
				id: String(a.accountId ?? ''),
				uuid: a.accountUuid && a.accountUuid !== 'null' ? String(a.accountUuid) : '',
				alias: String(a.alias ?? ''),
				iban: String(a.iban ?? ''),
				currency: String(a.currency ?? 'EUR'),
				securitiesAccountId: (securities.find((s) => s.cashAccountId === a.accountId)?.accountId as string | undefined) ?? null
			}));
	}

	/** Movimientos de la cuenta. Si MyInvestor exige firmar en su aplicación, devuelve la solicitud. */
	async flows(account: MiAccount, from: string, to: string, signatureId?: string): Promise<FlowsResult> {
		const extra = signatureId ? { 'x-signature-id': signatureId } : undefined;
		const one = async (a: string, b: string) => {
			const path = account.uuid
				? `/account/api/v3/account/${account.uuid}/flows?dateFrom=${a}&dateTo=${b}`
				: `/cperf-server/api/v2/cash-accounts/${account.id}/flows?dateFrom=${a.replaceAll('-', '')}&dateTo=${b.replaceAll('-', '')}`;
			return this.data<{ flowList?: MiFlow[]; signatureRequestId?: string; pendingSignatureMethods?: unknown }>('GET', path, undefined, extra);
		};
		if (signatureId) {
			const data = await one(from, to);
			if (data.signatureRequestId) throw new Error('MyInvestor no ha aceptado la firma.');
			return { ok: true, flows: data.flowList ?? [] };
		}
		const flows: MiFlow[] = [];
		// De dos en dos meses hacia atrás, como su aplicación.
		for (let end = to; end >= from; ) {
			const start = stepStart(end, 2, from);
			const data = await one(start, end);
			if (data.signatureRequestId) return { ok: false, signatureRequestId: data.signatureRequestId, methods: methodsOf(data) };
			flows.push(...(data.flowList ?? []));
			end = addDays(start, -1);
		}
		return { ok: true, flows: [...new Map(flows.map((f) => [f.reference, f])).values()] };
	}

	/** Pide la firma en la aplicación del móvil, para los movimientos antiguos. */
	async requestSignature(signatureRequestId: string): Promise<void> {
		await this.data('POST', `/signature/api/v3/signature/${signatureRequestId}?method=INAPP`);
	}
	async signatureStatus(signatureRequestId: string): Promise<string> {
		return String((await this.data<{ status?: string }>('GET', `/signature/api/v3/signature?signatureRequestId=${signatureRequestId}`)).status ?? '');
	}

	/**
	 * Eventos de la cuenta de valores; los dividendos (`DE`) del periodo, con su detalle. Se guardan todos, también
	 * los que no son del periodo, para poder ver en la descarga qué ha devuelto MyInvestor.
	 */
	async events(securitiesAccountId: string, from: string, to: string): Promise<MiEvent[]> {
		const all = await this.data<MiEvent[]>('GET', `/broker/v2/financial-events?accountId=${securitiesAccountId}`);
		if (!Array.isArray(all)) throw new Error('MyInvestor ha devuelto los eventos de la cuenta de valores en un formato desconocido.');
		const min = addDays(from, -10);
		const max = addDays(to, 10);
		for (const e of all) {
			if (!isDividendEvent(e) || !eventDates(e).some((d) => d >= min && d <= max)) continue;
			try {
				e.detail = await this.data<MiEvent['detail']>('GET', `/broker/v2/financial-events/${e.eventId}?accountId=${securitiesAccountId}`);
			} catch (error) {
				e.detail = null;
				e.detailError = error instanceof Error ? error.message : String(error);
			}
		}
		return all;
	}

	/** Órdenes de compra y venta entre dos fechas; las ejecutadas, con su detalle. */
	async orders(securitiesAccountId: string, from: string, to: string): Promise<MiOrder[]> {
		const orders: MiOrder[] = [];
		for (let end = to; end >= from; ) {
			const start = stepStart(end, 4, from);
			orders.push(...(await this.data<MiOrder[]>('GET', `/broker/v2/stock-orders?stockAccountId=${securitiesAccountId}&dateFrom=${start}&dateTo=${end}&type=ALL`)));
			end = addDays(start, -1);
		}
		// Una orden en el límite de dos tramos podría llegar dos veces.
		const unique = [...new Map(orders.map((o) => [o.id, o])).values()];
		for (const o of unique) if (String(o.status ?? o.orderStatus ?? '').toUpperCase() === 'COMPLETE') o.detail = await this.data<MiOrder['detail']>('GET', `/broker/v2/stock-orders/${o.id}`);
		return unique;
	}

	/** Todo lo de una cuenta entre dos fechas. */
	async snapshot(account: MiAccount, from: string, to: string, signatureId?: string): Promise<{ ok: true; snapshot: MiSnapshot } | { ok: false; signatureRequestId: string; methods: string[] }> {
		const flows = await this.flows(account, from, to, signatureId);
		if (!flows.ok) return flows;
		const events = account.securitiesAccountId ? await this.events(account.securitiesAccountId, from, to) : [];
		const orders = account.securitiesAccountId ? await this.orders(account.securitiesAccountId, from, to) : [];
		return {
			ok: true,
			snapshot: { format: 'investsheet-myinvestor', version: 1, fetchedAt: new Date().toISOString(), account: { id: account.id, alias: account.alias, iban: account.iban, currency: account.currency }, from, to, flows: flows.flows, events, orders }
		};
	}
}

// ——— Sesiones de importación ———
// El acceso a MyInvestor (cliente con su token, credenciales a la espera del código, firma pendiente) vive solo en
// memoria y caduca a los 30 minutos sin uso: solo hace falta para descargar. Lo descargado y lo tecleado en la
// revisión se guardan además en la base (`import_review`, `saveReview`), porque revisar lleva tiempo y entretanto la
// máquina puede pararse por inactividad o reiniciarse con un despliegue.

export interface ImportSession {
	id: string;
	expires: number;
	client: MyInvestorClient | null;
	/** Credenciales mientras se espera el código; se borran al entrar. */
	pending: { user: string; password: string; processId: string } | null;
	accounts: MiAccount[];
	/** Descarga a la espera de que se firme en la aplicación de MyInvestor. */
	signature: { requestId: string; accountId: string; appAccountId: number; from: string; to: string } | null;
	snapshot: MiSnapshot | null;
	appAccountId: number | null;
	/** Dividendo por acción indicado en la pantalla para los cobros sin desglose, por clave de propuesta. */
	perShare: Record<string, number>;
}

const TTL = 30 * 60_000;
/** Días que se conserva una revisión sin usarla. */
export const REVIEW_DAYS = 7;
const sessions = new Map<string, ImportSession>();

const blankSession = (id: string): ImportSession => ({ id, expires: Date.now() + TTL, client: null, pending: null, accounts: [], signature: null, snapshot: null, appAccountId: null, perShare: {} });
const reviewCutoff = () => new Date(Date.now() - REVIEW_DAYS * 86_400_000).toISOString();

/**
 * Sesión de importación de una cookie. Si ya no está en memoria (caducó o se reinició la máquina) pero queda su
 * revisión en la base, se rehace sin acceso a MyInvestor: se puede seguir revisando e importar, no descargar.
 */
export function getSession(db: DatabaseSync, id: string | undefined): ImportSession | null {
	const now = Date.now();
	for (const [key, s] of sessions) if (s.expires < now) sessions.delete(key);
	db.prepare('DELETE FROM import_review WHERE updated_at < ?').run(reviewCutoff());
	if (!id) return null;
	let s = sessions.get(id);
	const review = db.prepare('SELECT snapshot_json, account_id, per_share_json FROM import_review WHERE id = ?').get(id) as
		| { snapshot_json: string; account_id: number; per_share_json: string }
		| undefined;
	if (review) {
		db.prepare('UPDATE import_review SET updated_at = ? WHERE id = ?').run(new Date(now).toISOString(), id);
		if (!s?.snapshot) {
			s ??= blankSession(id);
			s.snapshot = JSON.parse(review.snapshot_json) as MiSnapshot;
			s.appAccountId = review.account_id;
			s.perShare = JSON.parse(review.per_share_json) as Record<string, number>;
			sessions.set(id, s);
		}
	} else if (s?.snapshot) {
		// La revisión caducó o se borró la cuenta de destino: no se sigue con lo que quede en memoria.
		s.snapshot = null;
		s.appAccountId = null;
		s.perShare = {};
	}
	if (!s) return null;
	s.expires = now + TTL;
	return s;
}
export function newSession(): ImportSession {
	const s = blankSession(randomUUID());
	sessions.set(s.id, s);
	return s;
}
export function endSession(db: DatabaseSync, id: string | undefined): void {
	if (!id) return;
	sessions.delete(id);
	db.prepare('DELETE FROM import_review WHERE id = ?').run(id);
}
/** Guarda en la base la revisión de la sesión (lo descargado, la cuenta y los dividendos por acción), o la borra si no hay. */
export function saveReview(db: DatabaseSync, s: ImportSession): void {
	if (!s.snapshot || s.appAccountId == null) {
		db.prepare('DELETE FROM import_review WHERE id = ?').run(s.id);
		return;
	}
	db.prepare(
		`INSERT INTO import_review (id, snapshot_json, account_id, per_share_json, updated_at) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (id) DO UPDATE SET snapshot_json = excluded.snapshot_json, account_id = excluded.account_id,
			per_share_json = excluded.per_share_json, updated_at = excluded.updated_at`
	).run(s.id, JSON.stringify(s.snapshot), s.appAccountId, JSON.stringify(s.perShare), new Date().toISOString());
}

// ——— Propuestas y alta ———

/**
 * Identificador de dispositivo (`x-device-id`) con el que la aplicación entra en MyInvestor: se crea la primera vez y
 * se repite siempre, como hace su aplicación. Con uno nuevo en cada entrada, MyInvestor ve cada vez un móvil
 * desconocido y es más fácil que pida un captcha (`SECURITY_001`).
 */
export function deviceId(db: DatabaseSync): string {
	const saved = getSetting(db, 'myinvestor.dispositivo');
	if (saved) return saved;
	const id = randomUUID();
	setSetting(db, 'myinvestor.dispositivo', id);
	return id;
}

/** Cuenta de la aplicación recordada para una cuenta de MyInvestor. */
export function rememberedAccount(db: DatabaseSync, miAccountId: string): number | null {
	const v = getSetting(db, `myinvestor.cuenta.${miAccountId}`);
	return v ? Number(v) : null;
}
export function rememberAccount(db: DatabaseSync, miAccountId: string, appAccountId: number): void {
	setSetting(db, `myinvestor.cuenta.${miAccountId}`, String(appAccountId));
}

/** Fecha desde la que conviene descargar: unos días antes de la última operación de la cuenta (lo repetido se reconoce). */
export function suggestedFrom(db: DatabaseSync, appAccountId: number): string {
	const last = (db.prepare('SELECT max(o.date) AS d FROM operation o JOIN cash_leg c ON c.operation_id = o.id WHERE c.account_id = ?').get(appAccountId) as { d: string | null }).d;
	return last ? addDays(last, -7) : `${today().slice(0, 4)}-01-01`;
}

/** Valor elegido para un nombre de MyInvestor, recordado al importar (los abonos de dividendo solo traen el nombre). */
const nameKey = (name: string) => `myinvestor.valor.${name}`;
function rememberedSecurity(db: DatabaseSync, name: string): number | null {
	const id = name ? Number(getSetting(db, nameKey(name))) : NaN;
	return Number.isInteger(id) && db.prepare('SELECT 1 FROM security WHERE id = ?').get(id) ? id : null;
}

/** Valor de la aplicación: por ISIN, por el nombre recordado o por un ticker que solo tenga un valor. */
function findSecurity(db: DatabaseSync, isin: string, ticker: string, name: string): number | null {
	if (isin) {
		const row = db.prepare('SELECT id FROM security WHERE isin = ?').get(isin) as { id: number } | undefined;
		if (row) return row.id;
	}
	const remembered = rememberedSecurity(db, name);
	if (remembered != null) return remembered;
	if (ticker) {
		const rows = db.prepare('SELECT id FROM security WHERE upper(ticker) = upper(?) OR upper(price_ticker) = upper(?)').all(ticker, ticker) as { id: number }[];
		if (rows.length === 1) return rows[0].id;
	}
	return null;
}

/** Días de margen para tomar el dividendo por acción de otro cobro del mismo valor (los brókeres pagan en días distintos). */
const RECORDED_DAYS = 10;

/**
 * Para estimar un dividendo sin desglose: retención en origen del valor; dividendo por acción del calendario vigente en
 * esa fecha, del mes del cobro o, si ese mes no tiene, del anterior o el siguiente (el pago puede caer en el borde); y el
 * de otro cobro del mismo valor y moneda anotado a pocos días en otra cuenta, salvo que también fuera calculado.
 */
function dividendHint(db: DatabaseSync, appAccountId: number, securityId: number, date: string): DividendHint | null {
	const security = db.prepare('SELECT currency, wht_source_pct AS o FROM security WHERE id = ?').get(securityId) as { currency: string | null; o: number | null } | undefined;
	if (!security) return null;
	// La versión vigente en esa fecha; si el calendario empieza después (el importado de la hoja), la primera.
	const versions = scheduleVersions(db, securityId);
	const schedule = versions.filter((v) => v.validFrom <= date).at(-1) ?? versions[0];
	const currency = schedule?.currency ?? security.currency;
	if (!currency) return null;
	const month = Number(date.slice(5, 7)) - 1;
	const perShare = schedule ? ([month, month - 1, month + 1].map((m) => schedule.months[(m + 12) % 12] ?? 0).find((v) => v > 0) ?? null) : null;
	const other = db
		.prepare(
			`SELECT date, price, quantity, amount_local AS amount FROM operation
			 WHERE type = 'DIVIDENDOS' AND security_id = ? AND currency = ? AND (account_id IS NULL OR account_id <> ?)
			   AND date BETWEEN ? AND ? AND coalesce(notes, '') NOT LIKE '%Desglose calculado%'
			   AND (price > 0 OR (quantity > 0 AND amount_local > 0))
			 ORDER BY abs(julianday(date) - julianday(?)), id DESC LIMIT 1`
		)
		.get(securityId, currency, appAccountId, addDays(date, -RECORDED_DAYS), addDays(date, RECORDED_DAYS), date) as { date: string; price: number | null; quantity: number | null; amount: number | null } | undefined;
	const recordedPerShare = other ? (other.price && other.price > 0 ? other.price : Math.round((other.amount! / 100 / other.quantity!) * 1e6) / 1e6) : 0;
	return { currency, perShare, whtSource: security.o ?? 0, recorded: recordedPerShare > 0 ? { perShare: recordedPerShare, date: other!.date } : null };
}

/** Recuerda el valor elegido en pantalla para el nombre de MyInvestor de cada propuesta. */
export function rememberChoices(db: DatabaseSync, appAccountId: number, snapshot: MiSnapshot, choices: ImportChoice[]): void {
	const chosen = new Map(choices.filter((c) => c.securityId != null).map((c) => [c.key, c.securityId!]));
	if (!chosen.size) return;
	for (const p of proposals(db, appAccountId, snapshot)) {
		const id = chosen.get(p.key);
		if (id != null && p.name && id !== p.securityId && db.prepare('SELECT 1 FROM security WHERE id = ?').get(id)) setSetting(db, nameKey(p.name), String(id));
	}
}

/** Cuenta de los depósitos: de la misma cartera y moneda, con «DEP» en el código o «depósito» en el nombre. */
function depositAccount(db: DatabaseSync, appAccountId: number): number | null {
	const rows = db
		.prepare(
			`SELECT d.id, d.code, d.name FROM account d JOIN account a ON a.id = ?
			 WHERE d.portfolio_id = a.portfolio_id AND d.currency = a.currency AND d.id <> a.id`
		)
		.all(appAccountId) as { id: number; code: string; name: string | null }[];
	const found = rows.filter((r) => /DEP/i.test(r.code) || /dep[oó]sito/i.test(r.name ?? ''));
	return found.length === 1 ? found[0].id : null;
}

/** `perShare`: dividendo por acción indicado en la pantalla para los cobros sin desglose, por clave de propuesta. */
export function proposals(db: DatabaseSync, appAccountId: number, snapshot: MiSnapshot, perShare: Record<string, number> = {}): Proposal[] {
	const imported = new Map((db.prepare("SELECT external_ref, id FROM operation WHERE external_ref LIKE 'myinvestor:%'").all() as { external_ref: string; id: number }[]).map((r) => [r.external_ref, r.id]));
	const existing = db
		.prepare(
			`SELECT o.id, o.date, o.type, o.security_id AS securityId, sum(c.amount) AS cash
			 FROM operation o JOIN cash_leg c ON c.operation_id = o.id AND c.account_id = ?
			 WHERE o.external_ref IS NULL AND o.date BETWEEN ? AND ?
			 GROUP BY o.id`
		)
		.all(appAccountId, addDays(snapshot.from, -10), addDays(snapshot.to, 10)) as unknown as ExistingOperation[];
	return proposeOperations(snapshot, {
		findSecurity: (isin, ticker, name) => findSecurity(db, isin, ticker, name),
		dividendHint: (securityId, date) => dividendHint(db, appAccountId, securityId, date),
		perShare: (key) => perShare[key] ?? null,
		accountId: appAccountId,
		depositAccountId: depositAccount(db, appAccountId),
		imported,
		existing,
		fxOn: (currency, date) => fxOn(db, currency, date)?.rate ?? null
	});
}

export interface ImportChoice {
	key: string;
	/** Tipo elegido para un movimiento no reconocido. */
	type?: string;
	/** Valor elegido; manda sobre el reconocido. */
	securityId?: number | null;
	/** Dividendo por acción indicado para un cobro sin desglose. */
	perShare?: number | null;
}
export interface ImportResult {
	saved: number;
	failed: { key: string; date: string; concept: string; errors: string[] }[];
}

/** Da de alta las propuestas elegidas, en orden de fecha, recalculándolas del extracto (no se fía de lo que llega del navegador). */
export function importProposals(db: DatabaseSync, portfolioId: number, appAccountId: number, snapshot: MiSnapshot, choices: ImportChoice[]): ImportResult {
	const account = db.prepare('SELECT portfolio_id FROM account WHERE id = ?').get(appAccountId) as { portfolio_id: number } | undefined;
	if (!account || account.portfolio_id !== portfolioId) return { saved: 0, failed: [{ key: '', date: '', concept: '', errors: ['La cuenta no es de esta cartera.'] }] };
	const byKey = new Map(choices.map((c) => [c.key, c]));
	const result: ImportResult = { saved: 0, failed: [] };
	// Los valores elegidos quedan recordados antes de calcular, para que los dividendos salgan con su desglose.
	rememberChoices(db, appAccountId, snapshot, choices);
	const perShare = Object.fromEntries(choices.filter((c) => c.perShare != null && c.perShare > 0).map((c) => [c.key, c.perShare!]));
	for (const p of proposals(db, appAccountId, snapshot, perShare)) {
		const choice = byKey.get(p.key);
		if (!choice || p.status === 'importada' || p.status === 'anulada') continue;
		const type = p.type ?? choice.type ?? '';
		const securityId = choice.securityId ?? p.securityId ?? null;
		const fail = (errors: string[]) => result.failed.push({ key: p.key, date: p.date, concept: p.concept, errors });
		if (!isOperationType(type)) {
			fail(['Falta elegir el tipo.']);
			continue;
		}
		const needsSecurity = 'security' in typeDefinition(type).fields;
		if (needsSecurity && securityId == null) {
			fail(['Falta elegir el valor.']);
			continue;
		}
		const raw: Record<string, string> = {
			...p.fields,
			type,
			date: p.date,
			// El traspaso de vuelta de un depósito sale de la cuenta de depósitos: la cuenta viene en la propuesta.
			account: p.fields.account ?? String(appAccountId),
			security: needsSecurity ? String(securityId) : '',
			notes: [`MyInvestor: ${p.concept}`.trim(), p.memo].filter(Boolean).join('. ')
		};
		const saved = saveOperation(db, portfolioId, null, raw, { confirmed: true, source: 'myinvestor', externalRef: p.key });
		if (!saved.ok) {
			fail([...saved.errors, ...saved.warnings]);
			continue;
		}
		result.saved++;
		// El ISIN queda en el valor y el nombre de MyInvestor, recordado, para reconocerlo la próxima vez.
		if (needsSecurity && p.isin && !db.prepare('SELECT 1 FROM security WHERE isin = ?').get(p.isin)) db.prepare('UPDATE security SET isin = ? WHERE id = ? AND isin IS NULL').run(p.isin, securityId);
	}
	return result;
}
