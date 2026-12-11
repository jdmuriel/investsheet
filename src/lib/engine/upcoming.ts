/**
 * Próximos dividendos: lo cobrado y lo previsto en el mes en curso y el siguiente, con la fecha de cobro
 * (real o estimada) y la comparación con el mismo mes del año anterior, como en la vista Mes del historial.
 */
import { addMonths, compareMonth, monthOf, type Cell, type CompareRow, type Comparison, type History, type Measure, type Month, type Split } from './history.ts';
import type { HoldingRow } from './portfolio.ts';
import type { Cents } from './types.ts';

/** Cobro previsto por el calendario de dividendos vigente, con las acciones de hoy. */
export interface ExpectedPayment {
	month: Month;
	securityId: number;
	ticker: string;
	shares: number;
	/** Dividendo por acción previsto en el mes, en `currency`. */
	dps: number;
	currency: string;
	gross: Cents;
	net: Cents;
}

export interface UpcomingRow extends CompareRow {
	/** Fecha de cobro: la real si ya se ha cobrado; si no, la estimada; `null` si no se puede estimar. */
	date: string | null;
	/** `true` si el importe y la fecha son previstos, no cobrados. */
	estimated: boolean;
	/** Fecha del mismo cobro hace un año, de la que sale la estimada. */
	baseDate: string | null;
	/** Previsto, con la fecha estimada ya pasada, y sin cobro anotado. */
	late: boolean;
}

export interface UpcomingMonth extends Omit<Comparison, 'rows'> {
	rows: UpcomingRow[];
	/** Parte del total ya cobrada y parte prevista, en la medida elegida. */
	received: Cents;
	pending: Cents;
}

/**
 * Cobros que prevé el calendario vigente en los meses pedidos, con las acciones de hoy: el bruto es el de la
 * previsión mensual del cuadro y el neto descuenta las retenciones en origen y destino, como en el PADI.
 */
export function expectedPayments(rows: Pick<HoldingRow, 'id' | 'ticker' | 'shares' | 'months' | 'monthly' | 'dpaCurrency' | 'whtSourcePct' | 'whtDestPct'>[], months: Month[]): ExpectedPayment[] {
	return rows.flatMap((r) =>
		months.flatMap((month) => {
			const i = Number(month.slice(5, 7)) - 1;
			const dps = r.months?.[i] ?? 0;
			const gross = r.monthly[i];
			if (!dps || !gross || !r.dpaCurrency) return [];
			const net = Math.round(gross * (1 - (r.whtSourcePct ?? 0)) * (1 - (r.whtDestPct ?? 0)));
			return [{ month, securityId: r.id, ticker: r.ticker, shares: r.shares, dps, currency: r.dpaCurrency, gross, net }];
		})
	);
}

const DAY = 86_400_000;
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * El mismo día un año después (el 29 de febrero pasa al 28) y, si cae en sábado o domingo, el lunes siguiente.
 */
export function sameDayNextYear(date: string): string {
	const [y, m, d] = date.split('-').map(Number);
	const t = Date.UTC(y + 1, m - 1, Math.min(d, daysIn(y + 1, m)));
	const weekday = new Date(t).getUTCDay();
	const shift = weekday === 6 ? 2 : weekday === 0 ? 1 : 0;
	return new Date(t + shift * DAY).toISOString().slice(0, 10);
}

/** Primer cobro de un valor en un mes, o `null`. */
function firstPayment(h: History, securityId: number, month: Month): string | null {
	return h.payments.find((p) => p.securityId === securityId && monthOf(p.date) === month)?.date ?? null;
}

/**
 * Meses `months` (normalmente el en curso y el siguiente) con lo cobrado y, para los valores que aún no han
 * cobrado lo que prevé su calendario, lo previsto. La comparación se hace sobre una copia del historial en la
 * que lo previsto cuenta como cobrado, para explicar las diferencias igual que en la vista Mes.
 */
export function upcomingDividends(
	h: History,
	expected: ExpectedPayment[],
	months: Month[],
	m: Measure,
	opts: { today: string; splits?: Split[]; heldAt?: (month: Month) => (securityId: number) => number }
): UpcomingMonth[] {
	const merged = new Map([...h.months].map(([mo, row]) => [mo, new Map(row)]));
	const tickers = new Map(h.tickers);
	const estimated = new Set<string>();
	for (const e of expected) {
		if (!months.includes(e.month) || h.months.get(e.month)?.has(e.securityId)) continue;
		let row = merged.get(e.month);
		if (!row) merged.set(e.month, (row = new Map()));
		const cell: Cell = { gross: e.gross, net: e.net, shares: e.shares, dps: e.dps, currency: e.currency, count: 0 };
		row.set(e.securityId, cell);
		tickers.set(e.securityId, e.ticker);
		estimated.add(`${e.month}/${e.securityId}`);
	}
	const view: History = { ...h, months: merged, tickers };
	const amount = (c: Cell | null) => (c ? (m === 'bruto' ? c.gross : c.net) : 0);

	return months.map((month) => {
		const cmp = compareMonth(view, month, 'anual', m, { today: opts.today, splits: opts.splits, held: opts.heldAt?.(month) });
		const rows = cmp.rows.map((r): UpcomingRow => {
			const isEstimate = estimated.has(`${month}/${r.securityId}`);
			const baseDate = firstPayment(h, r.securityId, cmp.base);
			if (!r.current) return { ...r, date: null, estimated: false, baseDate, late: false };
			if (!isEstimate) return { ...r, date: firstPayment(h, r.securityId, month), estimated: false, baseDate, late: false };
			const date = baseDate ? sameDayNextYear(baseDate) : null;
			return { ...r, date, estimated: true, baseDate, late: date != null && date < opts.today };
		});
		// Por fecha de cobro; sin fecha, al final (primero lo previsto sin fecha, luego lo que solo cobró el año pasado).
		const rank = (r: UpcomingRow) => (r.date ?? (r.current ? '9998' : '9999'));
		rows.sort((a, b) => rank(a).localeCompare(rank(b)) || a.ticker.localeCompare(b.ticker));
		const pending = rows.filter((r) => r.estimated).reduce((t, r) => t + amount(r.current), 0);
		return { ...cmp, rows, received: cmp.total - pending, pending };
	});
}
