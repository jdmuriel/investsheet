/**
 * Análisis anual del crecimiento de los dividendos (RF-40, solapa `Crecimiento div` de la hoja): lo cobrado en un año
 * frente al anterior, valor a valor, repartido entre crecimiento orgánico (lo que paga la empresa por acción),
 * acciones (compras y ventas) y tipo de cambio.
 *
 * Método, valor a valor, con acciones y dividendo por acción ajustados por splits:
 * - Tipo de cambio: lo cobrado en el año se pasa al cambio medio del año anterior; la diferencia es el efecto divisa.
 * - Cada cobro del año se empareja con el del mismo mes del año anterior (o del mes de al lado, si se ha movido).
 *   En cada pareja, como la fórmula de la hoja: acciones = (acciones ahora − antes) × dividendo de ahora (el de antes
 *   si bajan), y orgánico = el resto, es decir, las acciones comunes × la variación del dividendo por acción.
 * - Un cobro sin pareja es orgánico si en la fecha del otro año se tenían acciones (dividendo nuevo, extraordinario,
 *   suspendido o recortado a cero) y efecto de las acciones si no (compra o venta).
 * - El efecto de las acciones se parte en compras y ventas del año anterior (de las acciones del cobro del año anterior a las
 *   del 1 de enero: lo comprado o vendido el año anterior, que ahora cobra o deja de cobrar el año completo) y las
 *   compras o ventas del año (de las del 1 de enero a las del cobro).
 * - Lo que queda, incluidos los redondeos y, en neto, los cambios de retención, va al orgánico, de modo que
 *   orgánico + compras y ventas de los dos años + divisa = diferencia exacta.
 *
 * Orgánico más compras y ventas del año anterior es lo que daba el método de años anteriores (dividendo del año con las acciones del 1 de
 * enero menos lo cobrado el año anterior) cuando no hay ventas ni divisas.
 * Puro: recibe el historial ya construido y las acciones de cada valor a fin de mes. Importes en céntimos de euro.
 */
import type { Cell, History, Measure, Month, Split } from './history.ts';
import type { Cents } from './types.ts';

/**
 * Situación de un valor, para explicarla:
 * - `sigue`: cobra en los dos años.
 * - `nuevo`: primer año con cobros; `vuelve`: ya cobró antes, pero no el año anterior.
 * - `reanuda`: no cobró el año anterior aunque se tenía (dividendo suspendido) y vuelve a pagar.
 * - `vendido`: no cobra este año y ya no hay acciones; `sin-cobro`: no cobra, pero sigue en cartera.
 * - `sin-datos`: falta el nº de acciones o el dividendo por acción de algún cobro, o cambia la moneda: la diferencia no se reparte.
 */
export type GrowthCause = 'sigue' | 'nuevo' | 'vuelve' | 'reanuda' | 'vendido' | 'sin-cobro' | 'sin-datos';

export interface GrowthSide {
	/** Cobrado en el año, en la medida elegida. */
	amount: Cents;
	/** Cobrado por acción en el año, en `currency` y en acciones de fin del año analizado; nulo si no se sabe. */
	dps: number | null;
	/** Meses con cobro. */
	payments: number;
}

export interface GrowthParts {
	organic: Cents;
	/** Compras (o ventas, en negativo) del año analizado. */
	purchases: Cents;
	/** Lo que aporta, al cobrar el año completo, lo comprado o vendido el año anterior. */
	carry: Cents;
	fx: Cents;
	/** Lo que no se puede repartir por falta de datos (`sin-datos`). */
	unexplained: Cents;
}

/**
 * Un cobro del año analizado con su pareja del año anterior, o uno de los dos solo, con lo que aporta a cada parte.
 * Sirve para explicar de dónde sale cada cifra.
 */
export interface GrowthStep {
	/** Meses (1 a 12) del cobro en cada año; nulo si no lo hay. */
	monthOld: number | null;
	monthNow: number | null;
	/** Acciones y dividendo por acción (en la moneda del valor, ajustados por splits) e importe cobrado en la medida elegida. */
	old: { shares: number; dps: number; amount: Cents } | null;
	now: { shares: number; dps: number; amount: Cents } | null;
	/** En un cobro sin pareja, acciones que se tenían a fin del mismo mes del otro año. */
	heldOther: number | null;
	/** Euros por acción con que se valora el cambio de acciones (en céntimos, en la medida elegida y al cambio del año anterior). */
	value: number;
	/** Aportación a cada parte, en céntimos redondeados. */
	organic: Cents;
	purchases: Cents;
	carry: Cents;
}

export interface GrowthRow extends GrowthParts {
	securityId: number;
	ticker: string;
	currency: string;
	base: GrowthSide | null;
	current: GrowthSide | null;
	/** Acciones al final de cada año, en acciones de fin del año analizado (ajustadas por splits). */
	sharesBase: number;
	sharesEnd: number;
	/** Variación del dividendo por acción en los cobros emparejados, en fracción; nula si no hay ninguno. */
	dpsChange: number | null;
	diff: Cents;
	cause: GrowthCause;
	/** Detalle cobro a cobro, en orden de mes (vacío en `sin-datos`). */
	steps: GrowthStep[];
	/** Cambio medio de cada año (moneda por euro, del bruto), si el valor no es en euros y cobra los dos años. */
	fxBase: number | null;
	fxCurrent: number | null;
	/** Lo cobrado en el año analizado, pasado al cambio medio del anterior. */
	atOldRate: Cents | null;
}

export interface Growth extends GrowthParts {
	year: number;
	total: Cents;
	baseTotal: Cents;
	diff: Cents;
	rows: GrowthRow[];
}

export interface GrowthOptions {
	splits?: Split[];
	/** Acciones de un valor al final de un mes. */
	held: (securityId: number, month: Month) => number;
}

/** Un mes con cobro, en acciones y dividendo de fin del año analizado. */
interface Slot {
	month: number;
	shares: number;
	dps: number;
	amount: Cents;
}

interface Side {
	amount: Cents;
	gross: Cents;
	/** Cobrado en moneda local (acciones × dividendo por acción). */
	local: number;
	slots: Slot[];
	currency: string;
}

const value = (c: Cell, m: Measure): Cents => (m === 'bruto' ? c.gross : c.net);
const monthKey = (year: number, month: number): Month => `${year}-${String(month).padStart(2, '0')}`;

/** Producto de los splits de un valor posteriores al mes `from` y hasta el mes `to`, incluidos los de ese mes. */
function splitFactor(splits: Split[], id: number, from: Month, to: Month): number {
	return splits.filter((s) => s.securityId === id && s.date.slice(0, 7) > from && s.date.slice(0, 7) <= to).reduce((f, s) => f * s.factor, 1);
}

/** Lo de un valor en un año; `null` sin cobros y `'sin-datos'` si falta algún dato para repartir. */
function side(h: History, id: number, year: number, m: Measure, splits: Split[], end: Month): Side | 'sin-datos' | null {
	const cells: [number, Cell][] = [];
	for (let i = 1; i <= 12; i++) {
		const c = h.months.get(monthKey(year, i))?.get(id);
		if (c) cells.push([i, c]);
	}
	if (!cells.length) return null;
	const currency = cells[0][1].currency;
	if (cells.some(([, c]) => c.currency !== currency || c.shares == null || !(c.shares > 0) || c.dps == null || !(c.dps > 0))) return 'sin-datos';
	return {
		amount: cells.reduce((a, [, c]) => a + value(c, m), 0),
		gross: cells.reduce((a, [, c]) => a + c.gross, 0),
		local: cells.reduce((a, [, c]) => a + c.shares! * c.dps!, 0),
		slots: cells.map(([i, c]) => {
			const f = splitFactor(splits, id, monthKey(year, i), end);
			return { month: i, shares: c.shares! * f, dps: c.dps! / f, amount: value(c, m) };
		}),
		currency
	};
}

/** Empareja los meses con cobro de los dos años: primero el mismo mes y después el de al lado. */
function pair(old: Slot[], now: Slot[]): { pairs: [Slot, Slot][]; onlyOld: Slot[]; onlyNow: Slot[] } {
	const pairs: [Slot, Slot][] = [];
	const freeOld = new Set(old);
	const freeNow = new Set(now);
	for (const gap of [0, 1])
		for (const n of now) {
			if (!freeNow.has(n)) continue;
			const o = old.find((o) => freeOld.has(o) && Math.abs(o.month - n.month) === gap);
			if (!o) continue;
			pairs.push([o, n]);
			freeOld.delete(o);
			freeNow.delete(n);
		}
	return { pairs, onlyOld: [...freeOld], onlyNow: [...freeNow] };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Compara lo cobrado en `year` con lo cobrado en el año anterior. */
export function growth(h: History, year: number, m: Measure, opts: GrowthOptions): Growth {
	const splits = opts.splits ?? [];
	const end = monthKey(year, 12);
	const prevEnd = monthKey(year - 1, 12);
	/** Acciones al final de un mes, en acciones de fin del año analizado. */
	const held = (id: number, month: Month) => opts.held(id, month) * splitFactor(splits, id, month, end);
	const rows: GrowthRow[] = [];
	for (const id of h.tickers.keys()) {
		const b = side(h, id, year - 1, m, splits, end);
		const c = side(h, id, year, m, splits, end);
		if (!b && !c) continue;
		const amount = (s: Side | 'sin-datos' | null, y: number) => (s === 'sin-datos' ? yearAmount(h, id, y, m) : (s?.amount ?? 0));
		const baseAmount = amount(b, year - 1);
		const currentAmount = amount(c, year);
		const start = held(id, prevEnd);
		const row: GrowthRow = {
			securityId: id,
			ticker: h.tickers.get(id) ?? '',
			currency: (typeof c === 'object' && c?.currency) || (typeof b === 'object' && b?.currency) || currencyOf(h, id, year) || 'EUR',
			base: b ? { amount: baseAmount, dps: b === 'sin-datos' ? null : b.slots.reduce((a, s) => a + s.dps, 0), payments: paymentMonths(h, id, year - 1) } : null,
			current: c ? { amount: currentAmount, dps: c === 'sin-datos' ? null : c.slots.reduce((a, s) => a + s.dps, 0), payments: paymentMonths(h, id, year) } : null,
			sharesBase: start,
			sharesEnd: held(id, end),
			dpsChange: null,
			diff: currentAmount - baseAmount,
			cause: 'sigue',
			organic: 0,
			purchases: 0,
			carry: 0,
			fx: 0,
			unexplained: 0,
			steps: [],
			fxBase: null,
			fxCurrent: null,
			atOldRate: null
		};
		if (b === 'sin-datos' || c === 'sin-datos' || (b && c && b.currency !== c.currency)) {
			row.cause = 'sin-datos';
			row.unexplained = row.diff;
		} else {
			split(row, b, c, start, year, (month) => held(id, month));
			row.cause = b && c ? 'sigue' : c ? newCause(h, id, year, (month) => held(id, month)) : row.sharesEnd > 0 ? 'sin-cobro' : 'vendido';
		}
		rows.push(row);
	}
	const sum = (k: keyof GrowthParts) => rows.reduce((a, r) => a + r[k], 0);
	const total = rows.reduce((a, r) => a + (r.current?.amount ?? 0), 0);
	const baseTotal = rows.reduce((a, r) => a + (r.base?.amount ?? 0), 0);
	return { year, total, baseTotal, diff: total - baseTotal, rows, organic: sum('organic'), purchases: sum('purchases'), carry: sum('carry'), fx: sum('fx'), unexplained: sum('unexplained') };
}

/** Reparte la diferencia de un valor con datos completos. */
function split(row: GrowthRow, b: Side | null, c: Side | null, start: number, year: number, held: (month: Month) => number): void {
	// El año analizado al cambio del anterior (cambio = moneda local por euro, del bruto).
	const atOldRate = b && c && row.currency !== 'EUR' ? (c.amount * (c.local / c.gross)) / (b.local / b.gross) : (c?.amount ?? 0);
	// Euros (en la medida elegida) por unidad de moneda local: el año analizado, al cambio del anterior.
	const e1 = c ? atOldRate / c.local : 0;
	const e0 = b ? b.amount / b.local : 0;
	let shares = 0;
	let carry = 0;
	const steps: GrowthStep[] = [];
	/**
	 * Un cobro (o pareja): pasa de `q0` a `q1` acciones valoradas a `v` euros por acción, y de `before` a `after` euros
	 * en total (el año analizado al cambio del anterior). La parte de las acciones que va por las del 1 de enero es del año anterior.
	 */
	const step = (o: Slot | null, n: Slot | null, q0: number, q1: number, v: number, before: number, after: number, heldOther: number | null) => {
		const sh = (q1 - q0) * v;
		const ca = (clamp(start, Math.min(q0, q1), Math.max(q0, q1)) - q0) * v;
		shares += sh;
		carry += ca;
		const info = (x: Slot | null) => x && { shares: x.shares, dps: x.dps, amount: x.amount };
		steps.push({ monthOld: o?.month ?? null, monthNow: n?.month ?? null, old: info(o), now: info(n), heldOther, value: v, organic: Math.round(after - before - sh), purchases: Math.round(sh - ca), carry: Math.round(ca) });
	};
	const { pairs, onlyOld, onlyNow } = pair(b?.slots ?? [], c?.slots ?? []);
	for (const [o, n] of pairs) step(o, n, o.shares, n.shares, n.shares >= o.shares ? n.dps * e1 : o.dps * e0, o.shares * o.dps * e0, n.shares * n.dps * e1, null);
	// Sin pareja: lo que se tenía en la fecha del otro año cobra o deja de cobrar por la empresa (orgánico); el resto, por las acciones.
	for (const n of onlyNow) {
		const had = held(monthKey(year - 1, n.month));
		step(null, n, clamp(had, 0, n.shares), n.shares, n.dps * e1, 0, n.shares * n.dps * e1, had);
	}
	for (const o of onlyOld) {
		const kept = held(monthKey(year, o.month));
		step(o, null, o.shares, clamp(kept, 0, o.shares), o.dps * e0, o.shares * o.dps * e0, 0, kept);
	}
	row.steps = steps.sort((x, y) => (x.monthNow ?? x.monthOld!) - (y.monthNow ?? y.monthOld!) || (x.monthOld ?? 0) - (y.monthOld ?? 0));
	if (b && c && row.currency !== 'EUR') [row.fxBase, row.fxCurrent, row.atOldRate] = [b.local / (b.gross / 100), c.local / (c.gross / 100), Math.round(atOldRate)];
	if (pairs.length) row.dpsChange = pairs.reduce((a, [, n]) => a + n.dps, 0) / pairs.reduce((a, [o]) => a + o.dps, 0) - 1;
	row.fx = Math.round((c?.amount ?? 0) - atOldRate);
	row.carry = Math.round(carry);
	row.purchases = Math.round(shares) - row.carry;
	row.organic = row.diff - row.fx - row.carry - row.purchases;
}

/** Situación de un valor que cobra este año y no el anterior. */
function newCause(h: History, id: number, year: number, held: (month: Month) => number): GrowthCause {
	const first = h.first.get(id);
	if (first == null || Number(first.slice(0, 4)) >= year) return 'nuevo';
	// Se tuvo todo el año anterior sin cobrar: dividendo suspendido.
	const kept = Array.from({ length: 13 }, (_, i) => (i ? monthKey(year - 1, i) : monthKey(year - 2, 12))).every((mo) => held(mo) > 0);
	return kept ? 'reanuda' : 'vuelve';
}

function cellsOf(h: History, id: number, year: number): Cell[] {
	const out: Cell[] = [];
	for (let i = 1; i <= 12; i++) {
		const c = h.months.get(monthKey(year, i))?.get(id);
		if (c) out.push(c);
	}
	return out;
}
const yearAmount = (h: History, id: number, year: number, m: Measure) => cellsOf(h, id, year).reduce((a, c) => a + value(c, m), 0);
const paymentMonths = (h: History, id: number, year: number) => cellsOf(h, id, year).length;
const currencyOf = (h: History, id: number, year: number) => (cellsOf(h, id, year)[0] ?? cellsOf(h, id, year - 1)[0])?.currency;

/** Años que se pueden analizar: del siguiente al primero con cobros hasta `lastYear`, del más reciente al más antiguo. */
export function growthYears(h: History, lastYear: number): number[] {
	const years = [...h.months.keys()].map((m) => Number(m.slice(0, 4)));
	if (!years.length) return [];
	const out: number[] = [];
	for (let y = lastYear; y > Math.min(...years); y--) out.push(y);
	return out;
}
