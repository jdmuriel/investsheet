/**
 * Exportación de validación de `Control cartera` (RF-49, tarea 2.7): el cuadro de cartera con la disposición
 * de esa solapa (una columna por valor, las mismas filas y el histórico de cobros por mes) y sus diferencias con
 * la hoja. Puro: recibe el cuadro ya calculado y los cobros.
 */
import { totalCost, totalReducedCost, totalShares } from './engine.ts';
import type { History, Month } from './history.ts';
import { colName, type SheetCell, type SheetRows } from './log-export.ts';
import type { PortfolioView, SecurityInfo } from './portfolio.ts';
import { MICRO, type State } from './types.ts';

/** Filas de `Control cartera` (columna A con el rótulo; B, totales; desde C, un valor por columna). */
export const CC = {
	ticker: 1, country: 2, shares: 3, avgEur: 4, currency: 5, fx: 6, cost: 7, reducedCost: 8, price: 9, sector: 10,
	capital: 11, capitalLessCash: 12, priceEur: 13, avgLocal: 14, valueLocal: 15, value: 16, gain: 17, gainPct: 18,
	whtSource: 20, whtDest: 21, yocNet: 23, yieldGross: 24, yieldNet: 25, dividendGross: 27, dividendNet: 28, dpaEur: 29,
	/** Doce filas, de enero a diciembre: dividendo por acción previsto, en moneda local. */
	schedule: 30,
	/** Doce filas: bruto previsto de cada mes, en euros; y su total. */
	monthly: 42, monthlyTotal: 54,
	dividendWeight: 55, weight: 56, received: 57, recovered: 58, sinceLastBuy: 59, reinvest: 60, taxRate: 61,
	historyTitle: 62, historyHeader: 63, historyStart: 64
} as const;
export const LABEL_COL = 1;
export const TOTAL_COL = 2;
export const FIRST_COL = 3;
/** Rótulos de la columna A, para la exportación y para reconocer la disposición de la hoja. */
const LABELS: Record<number, string> = {
	1: 'Ticker', 2: 'Country', 3: 'Nº Acciones', 4: 'Precio de compra promedio (€)', 5: 'Moneda', 6: 'Moneda - cambio desde eur', 7: 'Coste activos (€)', 8: 'Coste activos reducido (€)',
	9: 'Precio actual (Moneda local)', 10: 'Sector / Supersector', 11: 'Capital aportado', 12: 'Capital - liquidez', 13: 'P. act. Euros', 14: 'Precio medio (moneda local)', 15: 'Valor actual (moneda local)',
	16: 'Valor actual (€)', 17: 'P/G (€)', 18: 'P/G (%)', 20: 'Retención Origen', 21: 'Retención Destino', 23: 'YOC neto', 24: 'RPD bruta a precio actual', 25: 'RPD neta a precio actual',
	27: 'Dividendo Bruto (€)', 28: 'Dividendo Neto (€)', 29: 'DPA B. Total (€)', 30: 'Dividendos futuros ordinarios confirmados', 33: 'Media mensual Bruta:', 35: 'Media mensual Neta:',
	42: 'Dividendo Mensual bruto previsto (€)', 55: 'Porcentaje total dividendos brutos', 56: 'Porcentaje sobre total valor mercado', 57: 'Importe bruto cobrado histórico', 58: 'Imp. bruto % sobre compra',
	59: 'Importe bruto cobrado desde última compra', 60: 'Reinvertir divis S/N?', 61: 'Impuestos:', 62: 'Historial cobro dividendos brutos'
};
const MONTH_LETTERS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export type CcUnit = 'money' | 'pct' | 'shares' | 'price' | 'rate' | 'text';
/** Unidad de cada fila, para el formato y la tolerancia al comparar. */
export function rowUnit(row: number): CcUnit {
	if (row >= CC.historyStart) return 'money';
	if (row >= CC.schedule && row < CC.schedule + 12) return 'rate';
	if (row >= CC.monthly && row <= CC.monthlyTotal) return 'money';
	switch (row) {
		case CC.shares:
			return 'shares';
		case CC.fx:
			return 'rate';
		case CC.avgEur: case CC.price: case CC.priceEur: case CC.avgLocal: case CC.dpaEur:
			return 'price';
		case CC.gainPct: case CC.whtSource: case CC.whtDest: case CC.yocNet: case CC.yieldGross: case CC.yieldNet: case CC.dividendWeight: case CC.weight: case CC.recovered: case CC.taxRate:
			return 'pct';
		case CC.ticker: case CC.country: case CC.currency: case CC.sector: case CC.reinvest:
			return 'text';
		default:
			return 'money';
	}
}
const TOLERANCE: Record<CcUnit, number> = { money: 0.011, pct: 0.0001, shares: 1e-6, price: 0.0001, rate: 1e-6, text: 0 };
/**
 * El dividendo previsto de la aplicación suma los doce meses redondeados al céntimo y la hoja multiplica sin redondear:
 * hasta medio céntimo por mes en cada valor, y la suma de todos en los totales.
 */
const FORECAST_ROWS = new Set<number>([27, 28, 54]);
const FORECAST_TOLERANCE = 0.07;
const FORECAST_TOTAL_TOLERANCE = 1;
/** Lo que se compara en los valores sin acciones: la hoja sigue mostrando su precio y calendario, la aplicación no. */
const WITHOUT_SHARES = new Set<number>([3, 7, 8, 57, 59, 60]);

export interface CcColumn {
	/** Ticker como lo pone la hoja (formato de Google Finance: `BME:SAN`, `LON:BATS`, `KO`). */
	label: string;
	securityId: number | null;
}

export interface CcInputs {
	view: PortfolioView;
	/** Estado del registro, para lo cobrado y el coste de los valores que ya no tienen acciones. */
	state: State;
	securities: SecurityInfo[];
	/** Moneda de cotización de cada valor. */
	currencyOf: Map<number, string>;
	/** Unidades de cada moneda por euro. */
	fx: Map<string, number>;
	columns: CcColumn[];
	history: History;
	/** Meses del bloque de histórico, en orden (la hoja tiene una fila por mes con algún cobro). */
	historyMonths: Month[];
}

export interface CcModel {
	columns: CcColumn[];
	/** Filas con índice 1 y columnas con índice 1, como `SheetRows`. */
	cells: SheetRows;
	/** Última fila con datos. */
	lastRow: number;
	/** Columna del total de cada mes del histórico, tras los valores. */
	historyTotalCol: number;
}

/** Los valores de Londres van en peniques en la hoja: precio, cambio y dividendos locales, por cien. */
const inPence = (label: string) => /^LON:/i.test(label);
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;
const eur = (cents: number | null | undefined) => (cents == null ? null : cents / 100);

/** Cuadro de cartera con la disposición de `Control cartera`. */
export function buildControlCartera(inputs: CcInputs): CcModel {
	const cells: SheetRows = [];
	const put = (row: number, col: number, value: SheetCell | undefined) => {
		if (value != null && !(typeof value === 'number' && !Number.isFinite(value))) (cells[row] ??= [])[col] = value;
	};
	for (const [row, label] of Object.entries(LABELS)) put(Number(row), LABEL_COL, label);
	put(CC.ticker, TOTAL_COL, 'Total');
	MONTH_LETTERS.forEach((m, i) => {
		put(CC.schedule + i, TOTAL_COL, m);
		put(CC.monthly + i, TOTAL_COL, m);
	});
	put(CC.monthlyTotal, TOTAL_COL, 'TOTAL');

	const { rows, totals } = inputs.view;
	const byId = new Map(rows.map((r) => [r.id, r]));
	const info = new Map(inputs.securities.map((s) => [s.id, s]));
	const historyTotalCol = FIRST_COL + inputs.columns.length;

	inputs.columns.forEach((column, i) => {
		const col = FIRST_COL + i;
		put(CC.ticker, col, column.label);
		if (column.securityId == null) return;
		const id = column.securityId;
		const s = info.get(id);
		const r = byId.get(id);
		const position = inputs.state.positions.get(id);
		const unit = inPence(column.label) ? 100 : 1;
		const currency = r?.quote?.currency ?? inputs.currencyOf.get(id) ?? 'EUR';
		const fx = currency === 'EUR' ? 1 : (inputs.fx.get(currency) ?? null);
		put(CC.country, col, s?.country ?? null);
		put(CC.currency, col, unit === 100 && currency === 'GBP' ? 'GBX' : currency);
		put(CC.fx, col, fx == null ? null : fx * unit);
		put(CC.sector, col, s?.sector ?? null);
		put(CC.whtSource, col, s?.whtSourcePct ?? 0);
		put(CC.whtDest, col, s?.whtDestPct ?? 0);
		put(CC.reinvest, col, s?.reinvest ? 'Sí' : 'No');
		if (r?.quote) put(CC.price, col, r.quote.price * unit);
		if (r?.priceEur != null) put(CC.priceEur, col, r.priceEur);
		const shares = totalShares(position) / MICRO;
		put(CC.shares, col, shares);
		put(CC.cost, col, eur(totalCost(position)));
		put(CC.reducedCost, col, eur(totalReducedCost(position)));
		put(CC.received, col, eur((position?.dividendsGross ?? 0) + (position?.returnsGross ?? 0)));
		put(CC.sinceLastBuy, col, eur(position?.dividendsSinceLastBuy ?? 0));
		if (r) {
			put(CC.avgEur, col, r.averagePrice);
			if (fx != null) put(CC.avgLocal, col, r.averagePrice * fx * unit);
			if (r.quote) put(CC.valueLocal, col, r.quote.price * unit * shares);
			put(CC.value, col, eur(r.value));
			put(CC.gain, col, eur(r.gain));
			put(CC.gainPct, col, r.gainPct);
			put(CC.yocNet, col, r.yocNet);
			put(CC.yieldGross, col, r.yieldGross);
			put(CC.yieldNet, col, r.yieldNet);
			put(CC.dividendGross, col, eur(r.dividendGross));
			put(CC.dividendNet, col, eur(r.dividendNet));
			put(CC.dpaEur, col, r.dpaEur);
			// Como en la hoja, el calendario va en la moneda de la columna (la del precio), aunque el valor pague en otra.
			const dpaCurrency = r.dpaCurrency ?? currency;
			const dpaFx = dpaCurrency === 'EUR' ? 1 : (inputs.fx.get(dpaCurrency) ?? null);
			const scheduleFactor = dpaCurrency === currency ? (currency === 'GBP' ? unit : 1) : fx != null && dpaFx ? (fx * unit) / dpaFx : null;
			if (scheduleFactor != null) r.months?.forEach((m, k) => put(CC.schedule + k, col, round(m * scheduleFactor, 8)));
			r.monthly.forEach((m, k) => put(CC.monthly + k, col, eur(m)));
			put(CC.monthlyTotal, col, eur(r.dividendGross));
			put(CC.dividendWeight, col, r.dividendWeight);
			put(CC.weight, col, r.weight);
			put(CC.recovered, col, r.recovered);
		} else put(CC.recovered, col, totalCost(position) ? ((position?.dividendsGross ?? 0) + (position?.returnsGross ?? 0)) / totalCost(position) : null);
	});

	// Totales (columna B y las medias mensuales en la columna A).
	put(CC.cost, TOTAL_COL, eur(totals.cost));
	put(CC.reducedCost, TOTAL_COL, eur(totals.reducedCost));
	put(CC.capital, TOTAL_COL, eur(totals.capital));
	put(CC.capitalLessCash, TOTAL_COL, eur(totals.capital - totals.liquidity));
	put(CC.value, TOTAL_COL, eur(totals.value));
	put(CC.gain, TOTAL_COL, eur(totals.totalGain));
	put(CC.gainPct, TOTAL_COL, totals.capital ? totals.totalGain / totals.capital : null);
	put(CC.yocNet, TOTAL_COL, totals.yocNet);
	put(CC.yieldGross, TOTAL_COL, totals.yieldGross);
	put(CC.yieldNet, TOTAL_COL, totals.yieldNet);
	put(CC.dividendGross, TOTAL_COL, eur(totals.padiGross));
	put(CC.dividendNet, TOTAL_COL, eur(totals.padiNet));
	put(CC.taxRate, TOTAL_COL, totals.taxRate);
	put(34, LABEL_COL, eur(totals.monthlyGross));
	put(36, LABEL_COL, eur(totals.monthlyNet));
	for (let k = 0; k < 12; k++) put(CC.monthly + k, historyTotalCol, eur(rows.reduce((a, r) => a + r.monthly[k], 0)));
	put(CC.monthlyTotal, historyTotalCol, eur(totals.padiGross));

	// Histórico de cobros brutos por mes.
	put(CC.historyHeader, LABEL_COL, 'Año');
	put(CC.historyHeader, TOTAL_COL, 'Mes');
	inputs.historyMonths.forEach((month, i) => {
		const row = CC.historyStart + i;
		put(row, LABEL_COL, Number(month.slice(0, 4)));
		put(row, TOTAL_COL, Number(month.slice(5, 7)));
		const cellsOfMonth = inputs.history.months.get(month);
		inputs.columns.forEach((column, k) => {
			const gross = column.securityId == null ? 0 : (cellsOfMonth?.get(column.securityId)?.gross ?? 0);
			if (gross) put(row, FIRST_COL + k, gross / 100);
		});
		let total = 0;
		for (const cell of cellsOfMonth?.values() ?? []) total += cell.gross;
		put(row, historyTotalCol, total / 100);
	});
	return { columns: inputs.columns, cells, lastRow: CC.historyStart + inputs.historyMonths.length - 1, historyTotalCol };
}

/** Meses del histórico: los de la hoja, si se tiene; si no, los que tienen algún cobro y todos los del año en curso. */
export function historyMonths(history: History, today: string, reference?: SheetRows): Month[] {
	if (reference) {
		const out: Month[] = [];
		for (let r = CC.historyStart; r < reference.length; r++) {
			const year = reference[r]?.[LABEL_COL];
			const month = reference[r]?.[TOTAL_COL];
			if (typeof year !== 'number' || typeof month !== 'number') break;
			out.push(`${year}-${String(month).padStart(2, '0')}`);
		}
		if (out.length) return out;
	}
	const months = new Set(history.months.keys());
	for (let m = 1; m <= 12; m++) months.add(`${today.slice(0, 4)}-${String(m).padStart(2, '0')}`);
	return [...months].sort();
}

/** Precios y cambios de la hoja (filas 9 y 6), en libras los de peniques: para comparar con los mismos precios. */
export function referenceQuotes(reference: SheetRows, columns: CcColumn[]): { prices: Map<number, { price: number; currency: string }>; fx: Map<string, number> } {
	const prices = new Map<number, { price: number; currency: string }>();
	const fx = new Map<string, number>();
	columns.forEach((column, i) => {
		const col = FIRST_COL + i;
		const raw = String(reference[CC.currency]?.[col] ?? '').trim().toUpperCase();
		const pence = raw === 'GBX';
		const currency = pence ? 'GBP' : raw;
		const price = reference[CC.price]?.[col];
		const rate = reference[CC.fx]?.[col];
		if (column.securityId != null && typeof price === 'number' && price > 0 && /^[A-Z]{3}$/.test(currency)) prices.set(column.securityId, { price: pence ? price / 100 : price, currency });
		if (/^[A-Z]{3}$/.test(currency) && currency !== 'EUR' && typeof rate === 'number' && rate > 0 && !fx.has(currency)) fx.set(currency, pence ? rate / 100 : rate);
	});
	return { prices, fx };
}

/** Comprueba que la hoja tiene la disposición conocida; devuelve los rótulos que no cuadran. */
export function layoutProblems(reference: SheetRows): string[] {
	const problems: string[] = [];
	for (const row of [CC.shares, CC.cost, CC.value, CC.received, CC.historyTitle]) {
		const label = String(reference[row]?.[LABEL_COL] ?? '').trim();
		if (label.toLowerCase() !== LABELS[row].toLowerCase()) problems.push(`fila ${row}: «${label}» en lugar de «${LABELS[row]}»`);
	}
	return problems;
}

export interface CcDifference {
	row: number;
	/** Rótulo de la fila (o «Histórico AAAA-MM»). */
	concept: string;
	/** Ticker de la columna, o «Total». */
	column: string;
	cell: string;
	reference: SheetCell;
	app: SheetCell;
	difference: number | null;
	/** Código de la incidencia conocida que lo explica (docs/incidencias-migracion.md). */
	known: string | null;
}

/** Valores cuyo coste difiere por los traspasos (incidencia C9). */
const TRANSFERRED = new Set(['CVS', 'DIS', 'ENG', 'MMM', 'PFE', 'SPG', 'UNA', 'SHELL']);
const COST_ROWS = new Set<number>([CC.avgEur, CC.cost, CC.reducedCost, CC.avgLocal, CC.gain, CC.gainPct, CC.yocNet, CC.recovered]);

/** Incidencia conocida que explica una diferencia, según la fila y el valor. */
export function knownIncidence(row: number, ticker: string, total: boolean): string | null {
	const base = ticker.split(':').pop()!.toUpperCase();
	if (row >= CC.historyStart) return 'C11';
	if (total && row === CC.yocNet) return 'C12';
	if (!total && base === 'SAN' && row === CC.avgEur) return 'H16';
	if (row === CC.capital || row === CC.capitalLessCash || (total && (row === CC.gain || row === CC.gainPct))) return 'C5';
	if (row === CC.received || row === CC.recovered) return 'C6';
	if (row === CC.sinceLastBuy) return 'C10';
	if (COST_ROWS.has(row) && (total ? true : TRANSFERRED.has(ticker.split(':').pop()!.toUpperCase()))) return 'C9';
	return null;
}

const asNumber = (v: SheetCell | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const asText = (v: SheetCell | undefined) => (v == null ? '' : String(v).trim());

/** Celdas que difieren entre la hoja y la aplicación, más allá de la tolerancia de cada fila. Solo los valores que están en las dos. */
export function diffControlCartera(model: CcModel, reference: SheetRows): CcDifference[] {
	const out: CcDifference[] = [];
	const conceptOf = (row: number) => {
		if (row >= CC.historyStart) return `Histórico ${asText(model.cells[row]?.[LABEL_COL])}-${asText(model.cells[row]?.[TOTAL_COL]).padStart(2, '0')}`;
		if (row === 34 || row === 36) return row === 34 ? 'Media mensual bruta' : 'Media mensual neta';
		if (row >= CC.schedule && row < CC.schedule + 12) return `${LABELS[CC.schedule]} (${row - CC.schedule + 1})`;
		if (row >= CC.monthly && row < CC.monthly + 12) return `${LABELS[CC.monthly]} (${row - CC.monthly + 1})`;
		return LABELS[row] ?? (row === CC.monthlyTotal ? 'Dividendo mensual: total' : `Fila ${row}`);
	};
	const compare = (row: number, col: number, label: string, tolerance?: number) => {
		const unit = rowUnit(row);
		const ref = reference[row]?.[col] ?? null;
		const app = model.cells[row]?.[col] ?? null;
		if (unit === 'text') {
			const a = asText(app).toUpperCase();
			const b = asText(ref).toUpperCase();
			if (a !== b && b) out.push({ row, concept: conceptOf(row), column: label, cell: `${colName(col)}${row}`, reference: ref, app, difference: null, known: null });
			return;
		}
		// Un error de la hoja (#DIV/0!) o un texto se trata como vacío; vacío y cero son lo mismo.
		const b = asNumber(ref) ?? 0;
		const a = asNumber(app) ?? 0;
		if (typeof ref === 'string' && asNumber(app) == null) return;
		if (Math.abs(a - b) <= (tolerance ?? TOLERANCE[unit])) return;
		out.push({ row, concept: conceptOf(row), column: label, cell: `${colName(col)}${row}`, reference: ref, app, difference: a - b, known: knownIncidence(row, label, col === TOTAL_COL || col === model.historyTotalCol) });
	};
	const totalOnly = new Set<number>([CC.capital, CC.capitalLessCash, 33, 35, CC.taxRate]);
	const perSecurity = Object.keys(LABELS).map(Number).filter((r) => r > CC.ticker && r < CC.historyTitle && !totalOnly.has(r));
	for (let r = CC.schedule; r < CC.schedule + 12; r++) perSecurity.push(r);
	for (let r = CC.monthly; r <= CC.monthlyTotal; r++) perSecurity.push(r);
	const rowsToCompare = [...new Set(perSecurity)].sort((a, b) => a - b);
	model.columns.forEach((column, i) => {
		if (column.securityId == null) return;
		const col = FIRST_COL + i;
		const held = (asNumber(model.cells[CC.shares]?.[col]) ?? 0) > 0 || (asNumber(reference[CC.shares]?.[col]) ?? 0) > 0;
		for (const row of rowsToCompare) if (held || WITHOUT_SHARES.has(row)) compare(row, col, column.label, FORECAST_ROWS.has(row) || (row >= CC.monthly && row < CC.monthlyTotal) ? FORECAST_TOLERANCE : undefined);
		for (let row = CC.historyStart; row <= model.lastRow; row++) compare(row, col, column.label);
	});
	for (const row of [CC.cost, CC.reducedCost, CC.capital, CC.capitalLessCash, CC.value, CC.gain, CC.gainPct, CC.yocNet, CC.yieldGross, CC.yieldNet, CC.dividendGross, CC.dividendNet, CC.taxRate])
		compare(row, TOTAL_COL, 'Total', FORECAST_ROWS.has(row) ? FORECAST_TOTAL_TOLERANCE : undefined);
	for (const row of [34, 36]) compare(row, LABEL_COL, 'Total', FORECAST_TOTAL_TOLERANCE);
	for (let row = CC.monthly; row <= CC.monthlyTotal; row++) compare(row, model.historyTotalCol, 'Total', FORECAST_TOTAL_TOLERANCE);
	for (let row = CC.historyStart; row <= model.lastRow; row++) compare(row, model.historyTotalCol, 'Total');
	return out.sort((a, b) => a.row - b.row);
}
