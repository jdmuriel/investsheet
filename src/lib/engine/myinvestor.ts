/**
 * Importación desde MyInvestor (tarea 4.7): de los datos que devuelve la API de su aplicación a
 * operaciones propuestas, con los campos del formulario de alta. Puro: sin red ni base de datos.
 * Formato de la API y criterios de cruce en docs/myinvestor.md.
 */
import { eur, num, price as unitPrice, rate } from '../format.ts';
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
	/** En los dividendos: «NOMBRE @ títulos referencia». */
	operationRef?: string | null;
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
	| 'dudosa';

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
	status: ProposalStatus;
	notes: string[];
	/** Operación ya importada o anotada con la que coincide. */
	matchId: number | null;
	/** Referencias de los movimientos de la cuenta que explica (para no proponerlos otra vez). */
	flowRefs: string[];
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

export interface ProposeContext {
	/** Valor de la aplicación para un ISIN, nombre (normalizado con `normalizeName`) o ticker de MyInvestor. */
	findSecurity: (isin: string, ticker: string, name: string) => number | null;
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
export function normalizeName(value: string | null | undefined): string {
	return text(value).replace(/@\s*$/, '').replace(/\s+/g, ' ').trim().toUpperCase();
}
/** Número para un campo de formulario: con punto, sin separador de miles. */
function field(value: number, decimals = 2): string {
	return Number.isFinite(value) ? String(Math.round(value * 10 ** decimals) / 10 ** decimals) : '';
}
const money = (c: Cents) => field(c / 100);
const show = (c: Cents) => eur(c);

/** Títulos de un dividendo, del final de `operationRef`: «NOMBRE @ 21 0001» → 21. */
export function dividendShares(operationRef: string | null | undefined): number | null {
	const m = /@\s+([0-9]+(?:[.,][0-9]+)?)\s+[0-9]+\s*$/.exec(text(operationRef));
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
	return { key, date, type: null, securityId: null, isin: '', ticker: '', name: '', concept, cash, fields: {}, detail: '', status: 'nueva', notes: [], matchId: null, flowRefs: [] };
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
	const isin = text(d.instrumentIsin);
	const ticker = text(order.ticker);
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

function dividendProposal(flow: MiFlow, events: MiEvent[], ctx: ProposeContext, accountCurrency: string): Proposal {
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
		p.ticker = text(event.ticker);
	}
	p.securityId = ctx.findSecurity(p.isin, p.ticker, p.name);
	const shares = dividendShares(flow.operationRef);
	const d = event?.detail;
	const grossPs = toNumber(d?.taxSharesMarketExpenses);
	const originPs = toNumber(d?.taxSharesOriginWithholding ?? 0);
	const destPs = toNumber(d?.taxSharesDestinationWithholding ?? 0);
	if (!event || !d || !shares || !(grossPs > 0) || !(originPs >= 0) || !(destPs >= 0)) {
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

const isInterest = (f: MiFlow) => text(f.operationClass) === INTEREST_CLASS || /INTERESES/i.test(text(f.operationType)) || (/INTERES/i.test(text(f.concept)) && !/RETEN/i.test(text(f.concept)));
const isInterestTax = (f: MiFlow) => text(f.operationType).toUpperCase() === 'RETE.LIQUIDA' || /RETENC/i.test(text(f.concept)) || /RETENC/i.test(text(f.operationType));

function interestProposal(flow: MiFlow, flows: MiFlow[], used: Set<string>, accountCurrency: string): Proposal {
	const date = apiDate(flow.operationDate);
	const gross = cents(toNumber(flow.amount));
	const p = base(flowKey(flow), date, text(flow.concept), gross);
	p.type = 'INTERESES';
	p.flowRefs.push(flow.reference);
	// La retención llega como un cargo aparte del mismo día.
	const tax = flows.find((f) => !used.has(f.reference) && f !== flow && isInterestTax(f) && toNumber(f.amount) < 0 && days(apiDate(f.operationDate), date) <= 1);
	let withheld = 0;
	if (tax) {
		used.add(tax.reference);
		p.flowRefs.push(tax.reference);
		withheld = -cents(toNumber(tax.amount));
		p.cash = gross - withheld;
	} else if (text(flow.operationType).toUpperCase() === 'LIQUIDAC. INTERESES') p.notes.push('Liquidación antigua: el importe ya es neto de retención.');
	else p.notes.push('No se ha encontrado la retención: revisar si la hay.');
	p.fields = { currency: accountCurrency, amount: money(gross), whtDest: money(withheld) };
	p.detail = `bruto ${show(gross)}; retención ${show(withheld)}`;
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
	const proposals: Proposal[] = [];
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
			proposals.push(dividendProposal(flow, snapshot.events, ctx, accountCurrency));
		} else if (amount > 0 && isInterest(flow)) {
			used.add(flow.reference);
			proposals.push(interestProposal(flow, flows, used, accountCurrency));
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
	return p.status === 'nueva' || p.status === 'revisar';
}
