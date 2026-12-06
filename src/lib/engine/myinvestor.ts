/**
 * Importación desde MyInvestor (tarea 4.7): de los datos que devuelve la API de su aplicación a
 * operaciones propuestas, con los campos del formulario de alta. Puro: sin red ni base de datos.
 * Formato de la API y criterios de cruce en docs/myinvestor.md.
 */
import { date as showDate, eur, num, price as unitPrice, rate } from '../format.ts';
import type { RawInput } from './form.ts';
import type { OperationType } from './operations.ts';
import type { Cents } from './types.ts';

// ——— Datos de la API, con solo los campos que se usan (todos opcionales salvo los imprescindibles) ———

/** Movimiento de la cuenta de efectivo (`flowList`). `amount` lleva signo. */
export interface MiFlow {
	reference: string;
	operationClass?: string | null;
	operationType?: string | null;
	/** ISO (con o sin hora) o milisegundos desde 1970. */
	operationDate: string | number;
	valueDate?: string | number | null;
	concept?: string | null;
	amount: number | string;
	currency?: string | null;
	/** En los dividendos: referencia con «NOMBRE @ títulos» en medio; el concepto es «NOMBRE @ títulos». */
	operationRef?: string | null;
	/** En la liquidación de un depósito: intereses bruto y neto. */
	depositSettlementDetails?: { amount?: number | string | null; grossInterestAmount?: number | string | null; netInterestAmount?: number | string | null; taxesPercentage?: number | string | null } | null;
}

/** Detalle de un evento financiero (dividendo), con importes por acción en la moneda del evento. */
export interface MiEventDetail {
	eventType?: string | null;
	eventCurrency?: string | null;
	originEmissionIsin?: string | null;
	/** Bruto por acción (el nombre del campo es el de la API). */
	taxSharesMarketExpenses?: number | string | null;
	taxSharesOriginWithholding?: number | string | null;
	taxSharesDestinationWithholding?: number | string | null;
	marketExpensesPercent?: number | string | null;
	/** Porcentajes de retención (15 = 15 %). */
	originWithholdingPercent?: number | string | null;
	destinationWithholdingPercent?: number | string | null;
	operationDate?: string | number | null;
	execDate?: string | number | null;
	valueDate?: string | number | null;
}

export interface MiEvent {
	eventId: string;
	/** `DE` = dividendo. */
	eventType?: string | null;
	isin?: string | null;
	ticker?: string | null;
	toolDescription?: string | null;
	operationDate?: string | number | null;
	execDate?: string | number | null;
	valueDate?: string | number | null;
	detail?: MiEventDetail | null;
	/** Por qué no se pudo descargar el detalle, si falló. */
	detailError?: string | null;
}

export interface MiOrderDetail {
	orderDate?: string | null;
	executionDate?: string | null;
	executedShares?: number | string | null;
	priceCurrency?: number | string | null;
	/** Importe bruto en la moneda del valor. */
	grossAmountOperationCurrency?: number | string | null;
	/** Total cargado (compra) o abonado (venta), en la moneda del valor. */
	netAmountCurrency?: number | string | null;
	tradeCommissions?: number | string | null;
	otherCommissions?: number | string | null;
	instrumentIsin?: string | null;
}

export interface MiOrder {
	id: string;
	/** Contiene «COMPRA» o «VENTA», o es `PURCHASE_VARIABLE_INCOME_CASH` / `SALE_VARIABLE_INCOME_CASH`. */
	operation?: string | null;
	status?: string | null;
	orderStatus?: string | null;
	toolName?: string | null;
	ticker?: string | null;
	isin?: string | null;
	currency?: string | null;
	orderDate?: string | null;
	detail?: MiOrderDetail | null;
}

/** Lo descargado de una cuenta de MyInvestor (efectivo y su cuenta de valores) entre dos fechas. Se puede guardar como JSON y volver a cargar. */
export interface MiSnapshot {
	format: 'investsheet-myinvestor';
	version: 1;
	fetchedAt: string;
	account: { id: string; alias: string; iban: string; currency: string };
	from: string;
	to: string;
	flows: MiFlow[];
	events: MiEvent[];
	orders: MiOrder[];
}

export function isSnapshot(value: unknown): value is MiSnapshot {
	const v = value as MiSnapshot | null;
	return v != null && typeof v === 'object' && v.format === 'investsheet-myinvestor' && v.version === 1 && Array.isArray(v.flows) && Array.isArray(v.events) && Array.isArray(v.orders) && typeof v.account?.id === 'string';
}

// ——— Propuestas ———

export type ProposalStatus =
	/** Lista para importar. */
	| 'nueva'
	/** Se puede importar, pero conviene mirarla (avisos). */
	| 'revisar'
	/** Falta algo que hay que elegir (tipo o valor). */
	| 'incompleta'
	/** Ya importada antes (misma referencia). */
	| 'importada'
	/** Ya está anotada a mano (misma fecha aproximada, tipo e importe). */
	| 'anotada'
	/** Hay una anotada parecida (mismo valor y fecha, otro importe): puede estar repetida. */
	| 'dudosa'
	/** Cobro anulado por MyInvestor junto con su anulación: no se anota. */
	| 'anulada';

export interface Proposal {
	/** Referencia externa única, que se guarda en la operación para no importarla dos veces. */
	key: string;
	date: string;
	/** Tipo propuesto; `null` si el movimiento no se reconoce y hay que elegirlo. */
	type: OperationType | null;
	/** Valor de la aplicación; `null` si no se ha encontrado. */
	securityId: number | null;
	/** Identificación del valor en MyInvestor, para elegirlo o recordarlo. `name` va normalizado (`normalizeName`). */
	isin: string;
	ticker: string;
	name: string;
	/** Texto del movimiento en MyInvestor. */
	concept: string;
	/** Efecto en la cuenta, con signo, en su moneda. */
	cash: Cents;
	/** Campos del formulario de alta (sin cuenta, valor ni tipo, que se añaden al importar). */
	fields: RawInput;
	/** Resumen legible: «21 × 0,50 EUR; bruto 10,50; retenciones 2,00». */
	detail: string;
	/** Texto que se añade a las notas de la operación, p. ej. si el desglose es calculado. */
	memo: string;
	status: ProposalStatus;
	notes: string[];
	/** Operación ya importada o anotada con la que coincide. */
	matchId: number | null;
	/** Referencias de los movimientos de la cuenta que explica (para no proponerlos otra vez). */
	flowRefs: string[];
	/** En un dividendo sin desglose en MyInvestor, con qué se ha calculado: el dividendo por acción se puede cambiar. */
	estimate: DividendEstimate | null;
}

/** Operación ya anotada en la cuenta, para no proponer otra vez lo que se tecleó a mano. */
export interface ExistingOperation {
	id: number;
	date: string;
	type: string;
	securityId: number | null;
	/** Efecto en la cuenta, con signo. */
	cash: Cents;
}

export interface DividendHint {
	currency: string;
	perShare: number | null;
	whtSource: number;
	/** Dividendo por acción de otro cobro del mismo valor anotado en la aplicación a pocos días (de otra cuenta). */
	recorded?: { perShare: number; date: string } | null;
}

/** Retenciones que aplica MyInvestor (fracciones): en origen, por valor si hay eventos suyos; en destino, una sola. */
interface MiRates {
	origin: Map<string, number>;
	dest: number;
}
/** Retención en destino si ningún evento la trae. */
const DEFAULT_DEST_RATE = 0.19;

function withholdingRates(events: MiEvent[]): MiRates {
	const origin = new Map<string, number>();
	const dest: number[] = [];
	for (const e of events) {
		const o = e.detail?.originWithholdingPercent;
		const d = e.detail?.destinationWithholdingPercent;
		if (o != null && o !== '' && Number.isFinite(toNumber(o))) origin.set(normalizeName(e.toolDescription), toNumber(o) / 100);
		if (d != null && d !== '' && toNumber(d) > 0) dest.push(Math.round(toNumber(d) * 100) / 10000);
	}
	const counts = new Map<number, number>();
	for (const d of dest) counts.set(d, (counts.get(d) ?? 0) + 1);
	const common = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
	return { origin, dest: common ?? DEFAULT_DEST_RATE };
}

export interface ProposeContext {
	/** Valor de la aplicación para un ISIN, nombre (normalizado con `normalizeName`) o ticker de MyInvestor. */
	findSecurity: (isin: string, ticker: string, name: string) => number | null;
	/**
	 * Lo que sabe la aplicación del dividendo de un valor en una fecha, para estimar el desglose cuando MyInvestor no
	 * lo da: moneda y dividendo por acción del calendario (ese mes o uno al lado; `null` si no hay) y retención en
	 * origen del valor (fracción). La de destino no sirve: la aplicación la guarda como la aplican otros brókeres.
	 */
	dividendHint?: (securityId: number, date: string) => DividendHint | null;
	/** Dividendo por acción indicado en la pantalla para un cobro sin desglose (por la clave de la propuesta). */
	perShare?: (key: string) => number | null;
	/** Cuenta de la aplicación a la que se importa y la de sus depósitos (traspasos de apertura y vencimiento). */
	accountId?: number | null;
	depositAccountId?: number | null;
	/** Referencias externas ya importadas, con su operación. */
	imported: Map<string, number>;
	/** Operaciones de la cuenta sin referencia externa. */
	existing: ExistingOperation[];
	/** Cambio del BCE (unidades por euro) de una fecha, para contrastar o suplir el deducido. */
	fxOn: (currency: string, date: string) => number | null;
}

/** Días de margen entre el movimiento de la cuenta y la fecha del evento u orden. */
const SETTLEMENT_DAYS = 5;
/** Días de margen para dar por anotada una operación tecleada a mano. */
const MATCH_DAYS = 4;
/** Diferencia con el cambio del BCE a partir de la que se avisa. */
const FX_TOLERANCE = 0.015;

const DIVIDEND_CLASS = 'RENDIMIENTOS DE VALORES';
const INTEREST_CLASS = 'LIQUIDACION INTERESES CUENTA';
const DEPOSIT_CLASS = 'MOVIMIENTOS DEPOSITOS';

// ——— Utilidades ———

const madrid = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
/** Fecha AAAA-MM-DD en hora de Madrid de un valor de la API; vacía si no se entiende. */
export function apiDate(value: string | number | null | undefined): string {
	if (value == null || value === '') return '';
	if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
	if (typeof value === 'string' && /^\d{8}$/.test(value)) return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`;
	const d = typeof value === 'number' ? new Date(value) : new Date(value);
	return Number.isNaN(d.getTime()) ? '' : madrid.format(d);
}

function toNumber(value: number | string | null | undefined): number {
	if (value == null || value === '') return NaN;
	return typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
}
const cents = (value: number) => Math.round(value * 100);
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
const text = (value: string | null | undefined) => (value ?? '').trim();
/** Nombre normalizado para comparar el concepto de un movimiento con el nombre de un evento. */
/** Nombre del valor en un concepto de MyInvestor: «ANUL. NOMBRE @ 3» → «NOMBRE». */
export function normalizeName(value: string | null | undefined): string {
	return text(value)
		.replace(/^\s*ANUL\.\s*/i, '')
		.replace(/@.*$/, '')
		.replace(/\s+/g, ' ')
		.trim()
		.toUpperCase();
}
/** Número para un campo de formulario: con punto, sin separador de miles. */
function field(value: number, decimals = 2): string {
	return Number.isFinite(value) ? String(Math.round(value * 10 ** decimals) / 10 ** decimals) : '';
}
const money = (c: Cents) => field(c / 100);
const show = (c: Cents) => eur(c);

/** Títulos de un dividendo, tras la arroba del concepto («NOMBRE @ 21») o de la referencia («NOMBRE @ 21 0001»). */
export function dividendShares(value: string | null | undefined): number | null {
	const m = /@\s*([0-9]+(?:[.,][0-9]+)?)(?:\s+[0-9]+)?\s*$/.exec(text(value));
	return m ? Number(m[1].replace(',', '.')) : null;
}

/**
 * Cambio (unidades por euro) con el que el neto en divisa da exactamente el neto abonado en euros,
 * redondeando bruto y retenciones por separado como hace el generador de operaciones. Devuelve el más
 * cercano al cociente que cuadre; si ninguno cuadra, el que deja la menor diferencia no negativa (que irá a gastos).
 */
export function fitFxRate(gross: Cents, tax: Cents, netEur: Cents): { rate: number; fees: Cents } {
	const base = (gross - tax) / netEur;
	const feesAt = (rate: number) => Math.round(gross / rate) - Math.round(tax / rate) - netEur;
	let best: { rate: number; fees: Cents } | null = null;
	for (let k = 0; k <= 5000; k++) {
		for (const sign of k === 0 ? [1] : [1, -1]) {
			const rate = Math.round((base + sign * k * 1e-7) * 1e9) / 1e9;
			if (rate <= 0) continue;
			const fees = feesAt(rate);
			if (fees === 0) return { rate, fees };
			if (fees > 0 && (!best || fees < best.fees)) best = { rate, fees };
		}
	}
	return best ?? { rate: Math.round(base * 1e9) / 1e9, fees: 0 };
}

// ——— Clasificación ———

function flowKey(flow: MiFlow) {
	return `myinvestor:mov:${flow.reference}`;
}

function base(key: string, date: string, concept: string, cash: Cents): Proposal {
	return { key, date, type: null, securityId: null, isin: '', ticker: '', name: '', concept, cash, fields: {}, detail: '', memo: '', status: 'nueva', notes: [], matchId: null, flowRefs: [], estimate: null };
}

/** Evento de dividendo (`DE`). */
export const isDividendEvent = (e: { eventType?: string | null }) => text(e.eventType).toUpperCase() === 'DE';

export function eventDates(e: { operationDate?: string | number | null; execDate?: string | number | null; valueDate?: string | number | null }): string[] {
	return [e.operationDate, e.execDate, e.valueDate].map(apiDate).filter(Boolean);
}

function orderSide(order: MiOrder): 'buy' | 'sell' | null {
	const op = text(order.operation).toUpperCase();
	if (op.includes('COMPRA') || op === 'PURCHASE_VARIABLE_INCOME_CASH') return 'buy';
	if (op.includes('VENTA') || op === 'SALE_VARIABLE_INCOME_CASH') return 'sell';
	return null;
}

function orderProposal(order: MiOrder, flows: MiFlow[], used: Set<string>, ctx: ProposeContext, accountCurrency: string): Proposal | null {
	const status = text(order.status ?? order.orderStatus).toUpperCase();
	const side = orderSide(order);
	const d = order.detail;
	if (status !== 'COMPLETE' || !side || !d) return null;
	const shares = toNumber(d.executedShares);
	if (!(shares > 0)) return null;
	const date = apiDate(d.executionDate) || apiDate(d.orderDate) || apiDate(order.orderDate);
	const currency = text(order.currency).toUpperCase() || accountCurrency;
	const gross = cents(toNumber(d.grossAmountOperationCurrency));
	const net = cents(toNumber(d.netAmountCurrency));
	const price = toNumber(d.priceCurrency);
	const isin = text(d.instrumentIsin) || text(order.isin);
	const ticker = bareTicker(order.ticker);
	const p = base(`myinvestor:orden:${order.id}`, date, text(order.toolName), 0);
	p.type = side === 'buy' ? 'COMPRA' : 'VENTA';
	p.isin = isin;
	p.ticker = ticker;
	p.name = normalizeName(order.toolName);
	p.securityId = ctx.findSecurity(isin, ticker, p.name);
	if (!(gross > 0) || !(net > 0)) {
		p.status = 'incompleta';
		p.notes.push('La orden no trae importes.');
		return p;
	}
	const sign = side === 'buy' ? -1 : 1;
	// Movimiento de la cuenta que la liquida: mismo sentido, pocos días después y, en euros, el mismo importe.
	const candidates = flows.filter((f) => !used.has(f.reference) && Math.sign(toNumber(f.amount)) === sign && days(apiDate(f.operationDate), date) <= SETTLEMENT_DAYS);
	const name = normalizeName(order.toolName);
	const flow =
		currency === accountCurrency
			? candidates.find((f) => Math.abs(cents(toNumber(f.amount))) === net)
			: (candidates.find((f) => (ticker && normalizeName(f.concept).includes(ticker.toUpperCase())) || (name && normalizeName(f.concept).includes(name))) ?? (candidates.length === 1 ? candidates[0] : undefined));
	let cashTotal = net;
	let fx = 1;
	if (currency !== accountCurrency) {
		if (flow) {
			// Cambio efectivo: lo cargado o abonado en divisa entre lo que se movió en euros.
			cashTotal = Math.abs(cents(toNumber(flow.amount)));
			fx = Math.round((net / cashTotal) * 1e9) / 1e9;
			const ecb = ctx.fxOn(currency, date);
			if (ecb && Math.abs(fx / ecb - 1) > FX_TOLERANCE) p.notes.push(`El cambio deducido (${rate(fx)}) se aleja del BCE (${rate(ecb)}).`);
		} else {
			const ecb = ctx.fxOn(currency, date);
			if (!ecb) {
				p.status = 'incompleta';
				p.notes.push(`No hay cambio ${currency}/EUR de esa fecha.`);
				return p;
			}
			fx = ecb;
			cashTotal = Math.round(net / ecb);
			p.notes.push('No se ha encontrado el cargo en la cuenta: importe en euros con el cambio del BCE.');
		}
	} else if (!flow) p.notes.push('No se ha encontrado el movimiento en la cuenta.');
	if (flow) {
		used.add(flow.reference);
		p.flowRefs.push(flow.reference);
	}
	p.cash = sign * cashTotal;
	p.fields = { quantity: field(shares, 6), price: field(price, 6), currency, amount: money(gross), cashTotal: money(cashTotal), ...(currency === 'EUR' ? {} : { fxRate: field(fx, 9) }) };
	const fees = side === 'buy' ? net - gross : gross - net;
	p.detail = `${num(shares)} × ${unitPrice(price)} ${currency}; importe ${show(gross)}; gastos ${show(fees)}${currency === accountCurrency ? '' : `; cambio ${rate(fx)}`}`;
	return p;
}

/** Ticker de MyInvestor sin el mercado: «PEP US» → «PEP». */
const bareTicker = (value: string | null | undefined) => text(value).split(/\s+/)[0] ?? '';

type KnownSecurities = Map<string, { isin: string; ticker: string }>;
/** Nombre → ISIN y ticker, de todos los eventos y órdenes descargados (aunque no sean del cobro que se busca). */
function knownSecurities(snapshot: MiSnapshot): KnownSecurities {
	const known: KnownSecurities = new Map();
	const add = (name: string | null | undefined, isin: string | null | undefined, ticker: string | null | undefined) => {
		const key = normalizeName(name);
		if (key && text(isin) && !known.has(key)) known.set(key, { isin: text(isin), ticker: bareTicker(ticker) });
	};
	for (const e of snapshot.events) add(e.toolDescription, e.isin, e.ticker);
	for (const o of snapshot.orders) add(o.toolName, o.detail?.instrumentIsin ?? o.isin, o.ticker);
	return known;
}

function dividendProposal(flow: MiFlow, events: MiEvent[], known: KnownSecurities, rates: MiRates, ctx: ProposeContext, accountCurrency: string): Proposal {
	const date = apiDate(flow.operationDate);
	const net = cents(toNumber(flow.amount));
	const p = base(flowKey(flow), date, text(flow.concept), net);
	p.type = 'DIVIDENDOS';
	p.flowRefs.push(flow.reference);
	const name = normalizeName(flow.concept);
	const flowDates = [date, apiDate(flow.valueDate)].filter(Boolean);
	const matches = events.filter((e) => isDividendEvent(e) && normalizeName(e.toolDescription) === name && eventDates(e).some((ed) => flowDates.some((fd) => days(fd, ed) <= SETTLEMENT_DAYS)));
	const event = matches.length === 1 ? matches[0] : null;
	// El nombre del abono identifica el valor aunque no se encuentre el evento: se recuerda al importar.
	p.name = name;
	if (event) {
		p.isin = text(event.isin);
		p.ticker = bareTicker(event.ticker);
	} else if (known.has(name)) {
		p.isin = known.get(name)!.isin;
		p.ticker = known.get(name)!.ticker;
	}
	p.securityId = ctx.findSecurity(p.isin, p.ticker, p.name);
	const shares = dividendShares(flow.concept) ?? dividendShares(flow.operationRef);
	const d = event?.detail;
	const grossPs = toNumber(d?.taxSharesMarketExpenses);
	const originPs = toNumber(d?.taxSharesOriginWithholding ?? 0);
	const destPs = toNumber(d?.taxSharesDestinationWithholding ?? 0);
	if (!event || !d || !shares || !(grossPs > 0) || !(originPs >= 0) || !(destPs >= 0)) {
		// MyInvestor solo da el desglose de los dividendos recientes: el resto se estima con lo que sabe la aplicación.
		const hint = shares && p.securityId != null && matches.length <= 1 ? (ctx.dividendHint?.(p.securityId, date) ?? null) : null;
		const originRate = rates.origin.get(name) ?? hint?.whtSource ?? 0;
		if (shares && hint && estimateDividend(p, net, shares, hint, originRate, rates.dest, ctx, accountCurrency)) return p;
		// Sin desglose: se propone el neto como bruto, para completarlo a mano.
		p.status = 'incompleta';
		p.notes.push(
			matches.length > 1
				? 'Hay varios eventos que encajan con este cobro.'
				: !events.some(isDividendEvent)
					? 'MyInvestor no ha devuelto ningún dividendo de la cuenta de valores: falta el desglose.'
					: !event
						? 'No se ha encontrado el evento del dividendo: falta el desglose.'
						: event.detailError
							? `No se pudo descargar el detalle del evento (${event.detailError}).`
							: !shares
								? 'No se sabe cuántas acciones cobraron el dividendo.'
								: 'El evento no trae el desglose por acción.'
		);
		p.fields = { currency: accountCurrency, amount: money(net), cashTotal: money(net), ...(shares ? { quantity: field(shares, 6) } : {}) };
		p.detail = `neto ${show(net)} ${accountCurrency}`;
		return p;
	}
	if (toNumber(d.marketExpensesPercent ?? 0)) p.notes.push('El evento lleva gastos de mercado.');
	const currency = text(d.eventCurrency).toUpperCase() || accountCurrency;
	const gross = cents(grossPs * shares);
	const origin = cents(originPs * shares);
	let dest = cents(destPs * shares);
	const fields: RawInput = { quantity: field(shares, 6), price: field(grossPs, 6), currency };
	if (currency === accountCurrency) {
		const diff = gross - origin - dest - net;
		if (diff < 0) {
			// El neto abonado es mayor que el calculado: la diferencia de redondeo sale de la retención en destino.
			dest += diff;
			if (dest < 0) {
				p.status = 'revisar';
				p.notes.push(`El neto abonado (${show(net)}) es mayor que el bruto menos retenciones.`);
				dest = 0;
			}
		} else if (diff > 2) p.notes.push(`El neto abonado es ${show(diff)} menor que el bruto menos retenciones: irá a gastos.`);
	} else {
		// Dividendo en divisa abonado en euros: el cambio se deduce del neto.
		const fit = fitFxRate(gross, origin + dest, net);
		fields.fxRate = field(fit.rate, 9);
		const ecb = ctx.fxOn(currency, date);
		if (ecb && Math.abs(fit.rate / ecb - 1) > FX_TOLERANCE) p.notes.push(`El cambio deducido (${rate(fit.rate)}) se aleja del BCE (${rate(ecb)}).`);
		if (fit.fees > 2) p.notes.push(`Quedan ${show(fit.fees)} ${accountCurrency} de diferencia, que irán a gastos.`);
	}
	Object.assign(fields, { amount: money(gross), whtSource: money(origin), whtDest: money(dest), cashTotal: money(net) });
	p.fields = fields;
	p.detail = `${num(shares)} × ${unitPrice(grossPs)} ${currency}; bruto ${show(gross)}; retención origen ${show(origin)}, destino ${show(dest)}${fields.fxRate ? `; cambio ${rate(Number(fields.fxRate))}` : ''}`;
	return p;
}

/** Margen entre el dividendo por acción del calendario y el que sale del neto, para darlo por bueno. */
const HINT_TOLERANCE = 0.03;

/**
 * Datos de un dividendo sin desglose en MyInvestor con los que se calcula el desglose para un dividendo por acción
 * dado (`dividendBreakdown`). Viaja con la propuesta para que la pantalla recalcule al cambiar el dividendo por acción.
 */
export interface DividendEstimate {
	shares: number;
	/** Neto abonado, en la moneda de la cuenta. */
	net: Cents;
	/** Moneda del dividendo y de la cuenta. */
	currency: string;
	accountCurrency: string;
	/** Retenciones de MyInvestor (fracciones); la de destino va sobre el bruto menos la de origen. */
	originRate: number;
	destRate: number;
	/** Cambio del BCE de la fecha (1 en la moneda de la cuenta). */
	ecb: number;
	/** Dividendo por acción propuesto y de dónde sale. */
	perShare: number;
	source: 'anotado' | 'calendario' | 'neto' | 'indicado';
}

export interface DividendBreakdown {
	fields: RawInput;
	detail: string;
	/** Por qué no cuadra (retención en destino o cambio fuera de lo esperado), si no cuadra. */
	problem: string | null;
	/** Lo que irá a gastos, en la moneda de la cuenta. */
	fees: Cents;
	/** La retención en destino saldría negativa: el dividendo por acción no puede ser. */
	impossible: boolean;
}

/**
 * Desglose de un dividendo sin detalle en MyInvestor para un dividendo por acción, con el neto abonado y las
 * retenciones de MyInvestor, que aplica la de destino sobre el bruto menos la de origen. El neto queda siempre
 * exacto: en euros se ajusta la retención en destino; en divisa, el cambio. Lo usan el servidor y la pantalla.
 */
export function dividendBreakdown(e: Omit<DividendEstimate, 'perShare' | 'source'>, perShare: number): DividendBreakdown {
	// Redondeo al céntimo sin el error de la coma flotante (3 × 0,345 = 1,035 → 1,04).
	const gross = Math.round(Number((perShare * e.shares * 100).toFixed(4)));
	const origin = Math.round(gross * e.originRate);
	const expected = Math.round((gross - origin) * e.destRate);
	const fields: RawInput = { quantity: field(e.shares, 6), price: field(perShare, 6), currency: e.currency };
	let dest = expected;
	let fees = 0;
	let problem: string | null = null;
	if (e.currency === e.accountCurrency) {
		// En euros, lo que no cuadra con el neto se ajusta en la retención en destino.
		dest = gross - origin - e.net;
		if (dest < 0 || Math.abs(dest - expected) > 2) problem = `Las retenciones no cuadran con el neto abonado: retención en destino de ${show(dest)} en lugar de ${show(expected)}.`;
	} else {
		// En divisa, el cambio se ajusta para que el neto cuadre.
		const fit = fitFxRate(gross, origin + expected, e.net);
		fields.fxRate = field(fit.rate, 9);
		fees = fit.fees;
		if (Math.abs(fit.rate / e.ecb - 1) > FX_TOLERANCE) problem = `El cambio deducido (${rate(fit.rate)}) se aleja del BCE (${rate(e.ecb)}): revisar el dividendo por acción.`;
	}
	Object.assign(fields, { amount: money(gross), whtSource: money(origin), whtDest: money(dest), cashTotal: money(e.net) });
	const detail = `${num(e.shares)} × ${unitPrice(perShare)} ${e.currency}; bruto ${show(gross)}; retención origen ${show(origin)}, destino ${show(dest)}${fields.fxRate ? `; cambio ${rate(Number(fields.fxRate))}` : ''}`;
	return { fields, detail, problem, fees, impossible: dest < 0 };
}

/**
 * Desglose estimado de un dividendo sin detalle en MyInvestor. El dividendo por acción es, por este orden, el
 * indicado en la pantalla, el de otro cobro del mismo valor anotado en la aplicación, el del calendario o el que
 * sale del neto con el cambio del BCE; de los tres últimos, el primero que cuadre.
 */
function estimateDividend(p: Proposal, net: Cents, shares: number, hint: DividendHint, originRate: number, destRate: number, ctx: ProposeContext, accountCurrency: string): boolean {
	const currency = hint.currency.toUpperCase();
	const keep = (1 - originRate) * (1 - destRate);
	if (!(keep > 0) || !(net > 0)) return false;
	const ecb = currency === accountCurrency ? 1 : ctx.fxOn(currency, p.date);
	if (!ecb) return false;
	const data = { shares, net, currency, accountCurrency, originRate, destRate, ecb };
	// Dividendo por acción que sale del neto (con el cambio del BCE si va en divisa).
	const implied = Math.round((((net / 100 / keep) * ecb) / shares) * 10000) / 10000;
	const calendar = hint.perShare != null && hint.perShare > 0 && Math.abs(hint.perShare / implied - 1) <= HINT_TOLERANCE ? hint.perShare : null;
	const recorded = hint.recorded && hint.recorded.perShare > 0 ? hint.recorded.perShare : null;
	const given = ctx.perShare?.(p.key) ?? null;
	type Try = { perShare: number; source: DividendEstimate['source']; result: DividendBreakdown };
	const attempt = (perShare: number, source: DividendEstimate['source']): Try => ({ perShare, source, result: dividendBreakdown(data, perShare) });
	const tries = [
		...(recorded != null ? [attempt(recorded, 'anotado')] : []),
		...(calendar != null ? [attempt(calendar, 'calendario')] : []),
		attempt(implied, 'neto')
	];
	const proposed = tries.find((t) => !t.result.problem) ?? tries[0];
	const chosen = given != null && given > 0 && given !== proposed.perShare ? attempt(given, 'indicado') : proposed;
	if (chosen.result.impossible) return false;
	p.estimate = { ...data, perShare: chosen.perShare, source: chosen.source };
	p.fields = chosen.result.fields;
	p.status = 'revisar';
	const rates = `retenciones del ${pctText(originRate)} en origen y ${pctText(destRate)} en destino`;
	const others = [
		recorded != null && chosen.source !== 'anotado' ? `el cobro anotado el ${showDate(hint.recorded!.date)} dice ${unitPrice(recorded)} ${currency}` : '',
		hint.perShare && chosen.source !== 'calendario' ? `el calendario dice ${unitPrice(hint.perShare)} ${currency}` : ''
	].filter(Boolean);
	const from = {
		indicado: 'el dividendo por acción indicado',
		anotado: `el dividendo por acción del cobro anotado el ${showDate(hint.recorded?.date ?? '')}`,
		calendario: 'el dividendo del calendario',
		neto: 'el neto abonado'
	}[chosen.source];
	p.notes.unshift(`MyInvestor no da el desglose de este cobro: calculado con ${from} y ${rates}${others.length ? `; ${others.join(' y ')} por acción` : ''}.`);
	p.memo = {
		indicado: 'Dividendo por acción indicado al importar; retenciones calculadas.',
		anotado: 'Desglose calculado a partir de otro cobro anotado del mismo dividendo.',
		calendario: 'Desglose calculado a partir del calendario de dividendos.',
		neto: 'Desglose calculado a partir del neto abonado y las retenciones de MyInvestor.'
	}[chosen.source];
	if (chosen.result.problem) p.notes.push(chosen.result.problem);
	if (chosen.result.fees > 2) p.notes.push(`Quedan ${show(chosen.result.fees)} ${accountCurrency} de diferencia, que irán a gastos.`);
	p.detail = chosen.result.detail;
	return true;
}

const pctText = (fraction: number) => `${String(Math.round(fraction * 10000) / 100).replace('.', ',')} %`;

const isDeposit = (f: MiFlow) => text(f.operationClass).toUpperCase() === DEPOSIT_CLASS;

/** Número del depósito, al final del concepto: «APERTURA DEP.: 0000123» o «INTERESES DEP.: 0000123». */
const depositNumber = (f: MiFlow) => /(\d{4,})\s*$/.exec(text(f.concept))?.[1] ?? '';

/**
 * Bruto de unos intereses de los que solo se sabe el neto: el que, menos su retención redondeada al céntimo, da el
 * neto exacto.
 */
export function grossFromNet(net: Cents, rate: number): Cents {
	const guess = Math.round(net / (1 - rate));
	for (const delta of [0, 1, -1, 2, -2, 3, -3]) if (guess + delta - Math.round((guess + delta) * rate) === net) return guess + delta;
	return guess;
}

/** Traspaso entre la cuenta importada y la de depósitos. `out`: apertura (sale de la cuenta); si no, devolución. */
function depositTransfer(key: string, flow: MiFlow, amount: Cents, out: boolean, ctx: ProposeContext, note: string): Proposal {
	const p = base(key, apiDate(flow.operationDate), text(flow.concept), out ? -amount : amount);
	p.flowRefs.push(flow.reference);
	p.detail = `${out ? 'apertura' : 'devolución del capital'} del depósito ${depositNumber(flow)}`.trim();
	if (ctx.depositAccountId == null || ctx.accountId == null) {
		p.status = 'incompleta';
		p.fields = { amount: money(amount) };
		p.notes.push(`${note} Para anotarlo como traspaso, crea en la cartera una cuenta para los depósitos (con «DEP» en el código o «depósito» en el nombre); si no, elige el tipo.`);
		return p;
	}
	p.type = 'TRASPASO';
	const [from, to] = out ? [ctx.accountId, ctx.depositAccountId] : [ctx.depositAccountId, ctx.accountId];
	p.fields = { account: String(from), toAccount: String(to), amount: money(amount) };
	return p;
}

/**
 * Movimientos de depósitos. La apertura es un traspaso a la cuenta de depósitos. El vencimiento es un abono con el
 * capital y los intereses netos: se parte en el traspaso de vuelta del capital y los intereses (con el bruto de la
 * liquidación o, si no viene, calculado con la retención de MyInvestor). El capital sale de la liquidación o de la
 * apertura del mismo depósito, si está en la descarga.
 */
function depositProposals(flow: MiFlow, flows: MiFlow[], ctx: ProposeContext, destRate: number, accountCurrency: string): Proposal[] | null {
	const total = cents(toNumber(flow.amount));
	if (total < 0) return [depositTransfer(flowKey(flow), flow, -total, true, ctx, 'Apertura de un depósito.')];
	const d = flow.depositSettlementDetails;
	const number = depositNumber(flow);
	const opening = number ? flows.find((f) => f !== flow && isDeposit(f) && toNumber(f.amount) < 0 && depositNumber(f) === number) : undefined;
	const principal = cents(toNumber(d?.amount)) || (opening ? -cents(toNumber(opening.amount)) : 0);
	const netInterest = total - principal;
	if (!(principal > 0) || netInterest < 0) return null;
	const back = depositTransfer(flowKey(flow), flow, principal, false, ctx, `Capital devuelto por el depósito (el abono de ${show(total)} incluye ${show(netInterest)} de intereses netos).`);
	if (netInterest === 0) return [back];
	const date = apiDate(flow.operationDate);
	const interest = base(`${flowKey(flow)}:intereses`, date, text(flow.concept), netInterest);
	interest.type = 'INTERESES';
	interest.flowRefs.push(flow.reference);
	let gross = cents(toNumber(d?.grossInterestAmount));
	if (!(gross >= netInterest)) {
		gross = grossFromNet(netInterest, destRate);
		interest.status = 'revisar';
		interest.notes.push(`La liquidación no trae el bruto: retención calculada del ${pctText(destRate)}.`);
		interest.memo = `Retención calculada (${pctText(destRate)}).`;
	}
	interest.fields = { currency: accountCurrency, amount: money(gross), whtDest: money(gross - netInterest) };
	interest.detail = `intereses del depósito: bruto ${show(gross)}; retención ${show(gross - netInterest)}`;
	return [back, interest];
}

const isInterest = (f: MiFlow) => text(f.operationClass) === INTEREST_CLASS || /INTERESES/i.test(text(f.operationType)) || (/INTERES/i.test(text(f.concept)) && !/RETEN/i.test(text(f.concept)));
const isInterestTax = (f: MiFlow) => text(f.operationType).toUpperCase() === 'RETE.LIQUIDA' || /RETENC/i.test(text(f.concept)) || /RETENC/i.test(text(f.operationType));

function interestProposal(flow: MiFlow, flows: MiFlow[], used: Set<string>, destRate: number, accountCurrency: string): Proposal {
	const date = apiDate(flow.operationDate);
	const credited = cents(toNumber(flow.amount));
	const p = base(flowKey(flow), date, text(flow.concept), credited);
	p.type = 'INTERESES';
	p.flowRefs.push(flow.reference);
	// La retención llega como un cargo aparte del mismo día.
	const tax = flows.find((f) => !used.has(f.reference) && f !== flow && isInterestTax(f) && toNumber(f.amount) < 0 && days(apiDate(f.operationDate), date) <= 1);
	if (tax) {
		// Lo abonado es el bruto y la retención se carga aparte.
		used.add(tax.reference);
		p.flowRefs.push(tax.reference);
		const withheld = -cents(toNumber(tax.amount));
		p.cash = credited - withheld;
		p.fields = { currency: accountCurrency, amount: money(credited), whtDest: money(withheld) };
		p.detail = `bruto ${show(credited)}; retención ${show(withheld)}`;
	} else {
		// Sin cargo de retención aparte, lo abonado ya es neto: el bruto se calcula con la retención de MyInvestor.
		const gross = grossFromNet(credited, destRate);
		p.fields = { currency: accountCurrency, amount: money(gross), whtDest: money(gross - credited) };
		p.detail = `bruto ${show(gross)}; retención ${show(gross - credited)}`;
		p.notes.push(`Lo abonado es neto: retención calculada del ${pctText(destRate)}.`);
		p.memo = `Retención calculada (${pctText(destRate)}).`;
	}
	if (p.notes.length) p.status = 'revisar';
	return p;
}

function otherProposal(flow: MiFlow, accountCurrency: string): Proposal {
	const date = apiDate(flow.operationDate);
	const amount = cents(toNumber(flow.amount));
	const p = base(flowKey(flow), date, text(flow.concept), amount);
	p.flowRefs.push(flow.reference);
	const words = `${text(flow.operationClass)} ${text(flow.operationType)} ${text(flow.concept)}`.toUpperCase();
	p.fields = { currency: accountCurrency, amount: money(Math.abs(amount)) };
	p.detail = [text(flow.operationClass), text(flow.operationType)].filter(Boolean).join(' · ');
	if (/DEPOSITO|DEPÓSITO/.test(words)) {
		p.status = 'incompleta';
		p.notes.push('Movimiento de un depósito: elige cómo anotarlo.');
	} else if (amount > 0 && /TRANSF|TRASPASO|INGRESO|BIZUM/.test(words)) p.type = 'APORTACION';
	else if (amount < 0 && /COMISI|CUSTODIA/.test(words)) p.type = 'GASTOS';
	else if (amount < 0 && /TRANSF|TRASPASO|REINTEGRO/.test(words)) {
		p.type = 'RETIRADA';
		p.status = 'revisar';
		p.notes.push('Salida de dinero: comprobar que es una retirada.');
	} else {
		p.status = 'incompleta';
		p.notes.push('Movimiento no reconocido: elige el tipo.');
	}
	return p;
}

const isCancellation = (f: MiFlow) => /^\s*ANUL\./i.test(text(f.concept)) && toNumber(f.amount) < 0;
/** Parte de la referencia anterior al nombre, que comparten el abono y su anulación. */
const refPrefix = (f: MiFlow) => text(f.operationRef).slice(0, Math.max(0, text(f.operationRef).indexOf(normalizeName(f.concept).split(' ')[0])));

/**
 * Anulaciones de MyInvestor («ANUL. NOMBRE @ 3»): se emparejan con el abono que anulan (mismo nombre e importe,
 * hasta 15 días antes, y si puede ser la misma referencia) y los dos quedan fuera, en una sola propuesta.
 */
function cancellations(flows: MiFlow[]): Proposal[] {
	const result: Proposal[] = [];
	const taken = new Set<string>();
	for (const cancel of flows.filter(isCancellation)) {
		const date = apiDate(cancel.operationDate);
		const name = normalizeName(cancel.concept);
		const amount = -cents(toNumber(cancel.amount));
		const candidates = flows.filter(
			(f) => f !== cancel && !taken.has(f.reference) && !isCancellation(f) && cents(toNumber(f.amount)) === amount && normalizeName(f.concept) === name && apiDate(f.operationDate) <= date && days(apiDate(f.operationDate), date) <= 15
		);
		const prefix = refPrefix(cancel);
		const original = candidates.find((f) => prefix && refPrefix(f) === prefix) ?? candidates.sort((a, b) => apiDate(b.operationDate).localeCompare(apiDate(a.operationDate)))[0];
		if (!original) continue;
		taken.add(original.reference);
		const p = base(flowKey(cancel), date, text(cancel.concept), 0);
		p.status = 'anulada';
		p.name = name;
		p.flowRefs.push(cancel.reference, original.reference);
		p.notes.push(`Anula el abono del ${showDate(apiDate(original.operationDate))} (${show(amount)}): ninguno de los dos se anota.`);
		p.detail = 'Abono y anulación';
		result.push(p);
	}
	return result;
}

/** Marca lo ya importado o tecleado a mano. Cada operación anotada solo explica una propuesta. */
function markExisting(proposals: Proposal[], ctx: ProposeContext): void {
	const taken = new Set<number>();
	for (const p of proposals) {
		const imported = ctx.imported.get(p.key);
		if (imported != null) {
			p.status = 'importada';
			p.matchId = imported;
			continue;
		}
		if (!p.type) continue;
		const near = ctx.existing.filter((o) => !taken.has(o.id) && o.type === p.type && days(o.date, p.date) <= MATCH_DAYS && (p.securityId == null || o.securityId == null || o.securityId === p.securityId));
		const same = near.filter((o) => o.cash === p.cash).sort((a, b) => days(a.date, p.date) - days(b.date, p.date))[0];
		if (same) {
			taken.add(same.id);
			p.status = 'anotada';
			p.matchId = same.id;
		} else if (p.securityId != null && near.some((o) => o.securityId === p.securityId)) {
			const other = near.find((o) => o.securityId === p.securityId)!;
			p.status = 'dudosa';
			p.notes.push(`Hay un ${p.type === 'DIVIDENDOS' ? 'dividendo' : 'movimiento'} del mismo valor anotado el ${other.date} por ${show(other.cash)}: ¿está repetido?`);
		}
	}
}

/** Operaciones propuestas para lo descargado, en orden de fecha; dentro del día, primero las entradas de dinero. */
export function proposeOperations(snapshot: MiSnapshot, ctx: ProposeContext): Proposal[] {
	const accountCurrency = text(snapshot.account.currency).toUpperCase() || 'EUR';
	const flows = snapshot.flows.filter((f) => f.reference && toNumber(f.amount) !== 0 && apiDate(f.operationDate));
	const used = new Set<string>();
	const known = knownSecurities(snapshot);
	const rates = withholdingRates(snapshot.events);
	const proposals: Proposal[] = [];
	for (const p of cancellations(flows)) {
		for (const ref of p.flowRefs) used.add(ref);
		proposals.push(p);
	}
	for (const order of snapshot.orders) {
		const p = orderProposal(order, flows, used, ctx, accountCurrency);
		if (p) proposals.push(p);
	}
	for (const flow of flows) {
		if (used.has(flow.reference)) continue;
		const amount = toNumber(flow.amount);
		const kind = text(flow.operationType).toUpperCase();
		if (amount > 0 && (text(flow.operationClass) === DIVIDEND_CLASS || /DIVIDENDO/.test(kind))) {
			used.add(flow.reference);
			proposals.push(dividendProposal(flow, snapshot.events, known, rates, ctx, accountCurrency));
		} else if (isDeposit(flow)) {
			const parts = depositProposals(flow, flows, ctx, rates.dest, accountCurrency);
			if (parts) {
				used.add(flow.reference);
				proposals.push(...parts);
			}
		} else if (amount > 0 && isInterest(flow)) {
			used.add(flow.reference);
			proposals.push(interestProposal(flow, flows, used, rates.dest, accountCurrency));
		}
	}
	for (const flow of flows) {
		if (used.has(flow.reference)) continue;
		used.add(flow.reference);
		proposals.push(otherProposal(flow, accountCurrency));
	}
	for (const p of proposals) {
		if (p.securityId == null && (p.type === 'DIVIDENDOS' || p.type === 'COMPRA' || p.type === 'VENTA')) {
			p.status = 'incompleta';
			p.notes.push(`Elige el valor (${[p.ticker, p.isin, p.name].filter(Boolean).join(' · ') || 'sin identificar'}).`);
		} else if (p.status === 'nueva' && p.notes.length) p.status = 'revisar';
	}
	markExisting(proposals, ctx);
	return proposals.sort((a, b) => a.date.localeCompare(b.date) || Math.sign(b.cash) - Math.sign(a.cash) || a.key.localeCompare(b.key));
}

/** Se marca para importar por defecto: lo nuevo y lo que solo pide un vistazo. */
export function selectedByDefault(p: Proposal): boolean {
	// (`anulada`, `importada`, `anotada`, `dudosa` e `incompleta` quedan sin marcar.)
	return p.status === 'nueva' || p.status === 'revisar';
}
