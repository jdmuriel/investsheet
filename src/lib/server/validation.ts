/**
 * Exportación de validación (RF-49): libro de cálculo con el registro de cada cartera en la disposición
 * de la solapa `Log` de la hoja antigua y su cuadro de cartera en la de `Control cartera` y, si se da una
 * copia de la hoja como referencia, solapas con las diferencias.
 */
import ExcelJS from 'exceljs';
import type { DatabaseSync } from 'node:sqlite';
import { Writable } from 'node:stream';
import config from '../../../scripts/legacy-config.json' with { type: 'json' };
import {
	FIRST_ROW, HEADER_ROW, buildLog, colIndex, defaultBlocks, defaultYears, diffLog, fixedColumns, yearsFromReference,
	type LogComparison, type LogLayout, type LogModel, type SheetRows
} from '../engine/log-export.ts';
import { run } from '../engine/engine.ts';
import { portfolioView } from '../engine/portfolio.ts';
import {
	CC, FIRST_COL, TOTAL_COL, buildControlCartera, diffControlCartera, historyMonths, layoutProblems, referenceQuotes, rowUnit,
	type CcColumn, type CcDifference, type CcModel
} from '../engine/portfolio-export.ts';
import { currentSchedules } from './dividends.ts';
import { loadHistory } from './history.ts';
import { readSheets } from './legacy-sheet.ts';
import { latestFx, latestQuotes, type StoredQuote } from './market.ts';
import { listSecurityInfo } from './portfolio.ts';
import { listAccounts, listPortfolios, listSecurities, loadOperations } from './store.ts';

/** Valores de los bloques del registro principal, en el orden de sus columnas en la hoja. */
export const MAIN_LOG_TICKERS = [
	'SAN', 'TEF', 'ABE', 'ENG', 'BME', 'NTGY', 'TRE', 'RED', 'EBRO', 'ACS', 'ELE', 'IBE', 'SAB', 'AMS', 'VIS', 'LOG', 'ITX', 'MRL', 'MAP', 'T', 'WBD', 'PEAK', 'BPL', 'VZ', 'KHC', 'GIS', 'TXN', 'MO', 'PM',
	'AAPL', 'MSFT', 'INTC', 'JNJ', 'DIS', 'MMM', 'ABBV', 'SPG', 'O', 'XOM', 'SBUX', 'CSCO', 'KO', 'PEP', 'HSY', 'CVS', 'PFE', 'TROW', 'LMT', 'BIPC', 'BEPC', 'BIP', 'BEP', 'BPY',
	'AMS:SHELL', 'AMS:RDSB', 'AMS:NN', 'AMS:UNA', 'LON:BATS', 'LON:RDSA', 'LON:RIO', 'LON:AV'
];

const aliases: Record<string, string> = config.tickerAliases;
/** Ticker de la aplicación para una etiqueta de la hoja («LON:BATS» → «BATS»). */
const baseTicker = (label: string) => {
	const t = label.toUpperCase().split(':').pop()!.trim();
	return aliases[t] ?? t;
};
const text = (v: unknown) => (v == null ? '' : String(v).trim());

export interface ValidationOptions {
	/** Solapas `Log…` de la hoja antigua, para ordenar igual las columnas y comparar. */
	reference?: Map<string, SheetRows>;
	/** Solo se informan diferencias desde esta fecha. */
	from?: string;
	/** Fecha de hoy (AAAA-MM-DD), para la columna «Año en curso». */
	today: string;
}

/** Cuadro de cartera de una cartera con la disposición de `Control cartera`, y sus diferencias si hay referencia. */
export interface PortfolioSheet {
	sheet: string;
	model: CcModel;
	differences: CcDifference[] | null;
}

export interface ValidationResult {
	models: LogModel[];
	comparisons: LogComparison[];
	portfolios: PortfolioSheet[];
	notes: string[];
}

/** Nombre de la solapa de la hoja de la que salió la cartera: el que guardó la importación o, si no, `Log` + nombre. */
function sheetName(db: DatabaseSync, portfolio: { id: number; name: string }, index: number): string {
	const row = db.prepare("SELECT legacy_ref FROM operation WHERE portfolio_id = ? AND legacy_ref LIKE '%!%' ORDER BY id LIMIT 1").get(portfolio.id) as { legacy_ref: string } | undefined;
	if (row) return row.legacy_ref.slice(0, row.legacy_ref.indexOf('!'));
	return index === 0 ? 'Log' : `Log${portfolio.name}`.slice(0, 31);
}

function layoutFor(db: DatabaseSync, portfolio: { id: number; name: string }, index: number, operations: { date: string }[], options: ValidationOptions, notes: string[]): LogLayout {
	const sheet = sheetName(db, portfolio, index);
	const main = sheet === 'Log';
	const reference = options.reference?.get(sheet);
	const f = fixedColumns(main);
	const securities = new Map(listSecurities(db).map((s) => [s.ticker, s.id]));

	let labels = main ? MAIN_LOG_TICKERS : [];
	let blocks = defaultBlocks(labels.length);
	if (main && reference) {
		// Con la hoja delante mandan sus columnas: los bloques empiezan donde se repite el primer valor.
		const header = reference[HEADER_ROW] ?? [];
		const start = colIndex('AE');
		const end = header.findIndex((v, c) => c >= start && /^total/i.test(text(v)));
		const found = end > start ? header.slice(start, end).map(text) : [];
		const repeats = header.map((v, c) => (c > end && found.length && text(v) === found[0] ? c : -1)).filter((c) => c > 0);
		if (found.length && repeats.length >= 3) {
			labels = found;
			blocks = { costStart: start, reducedStart: repeats[0], sharesStart: repeats[2] };
		} else notes.push(`No se han reconocido los bloques por valor de la solapa «${sheet}»: se usa la disposición conocida.`);
	}
	const tickers = labels.map((label) => ({ label, securityId: securities.get(baseTicker(label)) ?? null }));

	const accounts = listAccounts(portfolio.id, db);
	const codeRow = reference?.[7] ?? [];
	const used = new Set<number>();
	const placed = accounts.map((a, i) => {
		let col = f.cash + i;
		if (reference) {
			col = codeRow.findIndex((v, c) => c >= f.cash && c < f.cash + 6 && text(v).toUpperCase() === a.code.toUpperCase());
			if (col < 0) notes.push(`La cuenta ${a.code} no tiene columna de saldo en la solapa «${sheet}»: no se exporta ni se compara.`);
		}
		if (col > 0) used.add(col);
		return { col, id: a.id, name: a.name, code: a.code, currency: a.currency };
	});

	const firstYear = Number((operations[0]?.date ?? options.today).slice(0, 4));
	const years = reference ? yearsFromReference(reference, main) : defaultYears(main, Number(options.today.slice(0, 4)), firstYear);
	return { sheet, main, accounts: placed.filter((a) => a.col > 0), tickers, ...blocks, years: years.length ? years : defaultYears(main, Number(options.today.slice(0, 4)), firstYear) };
}

const CONTROL = 'Control cartera';

/**
 * Cuadro de cartera con la disposición de `Control cartera`. Con la hoja como referencia, las columnas son las suyas
 * y se calcula con sus precios y cambios, para que las diferencias sean de cálculo o de datos y no de la hora del precio.
 */
function buildPortfolioSheet(db: DatabaseSync, portfolio: { id: number; name: string }, main: boolean, options: ValidationOptions, notes: string[]): PortfolioSheet {
	const sheet = main ? CONTROL : `Control ${portfolio.name}`.slice(0, 31);
	const { state } = run(loadOperations(portfolio.id, db));
	const securities = listSecurities(db);
	let reference = main ? options.reference?.get(CONTROL) : undefined;
	if (reference) {
		const problems = layoutProblems(reference);
		if (problems.length) {
			notes.push(`La solapa «${CONTROL}» no tiene la disposición conocida (${problems.join('; ')}): no se compara.`);
			reference = undefined;
		}
	} else if (main && options.reference) notes.push(`La hoja de referencia no tiene la solapa «${CONTROL}»: el cuadro de cartera no se compara.`);

	let columns: CcColumn[];
	if (reference) {
		const ids = new Map(securities.map((s) => [s.ticker, s.id]));
		columns = [];
		for (let c = FIRST_COL; ; c++) {
			const label = text(reference[CC.ticker]?.[c]);
			if (!label) break;
			columns.push({ label, securityId: ids.get(baseTicker(label)) ?? null });
		}
		const unknown = columns.filter((c) => c.securityId == null).map((c) => c.label);
		if (unknown.length) notes.push(`Columnas de «${CONTROL}» sin valor en la aplicación: ${unknown.join(', ')}.`);
	} else {
		// Sin hoja: los valores que han pasado por la cartera, en el orden del cuadro.
		const order = (db.prepare('SELECT security_id AS id FROM portfolio_security WHERE portfolio_id = ? ORDER BY sort_order').all(portfolio.id) as { id: number }[]).map((r) => r.id);
		const ever = new Set(state.positions.keys());
		const byTicker = new Map(securities.map((s) => [s.id, s.ticker]));
		const ids = [...order.filter((id) => ever.has(id)), ...[...ever].filter((id) => !order.includes(id)).sort((a, b) => (byTicker.get(a) ?? '').localeCompare(byTicker.get(b) ?? ''))];
		const labels = new Map((db.prepare('SELECT id, coalesce(nullif(price_ticker, \'\'), ticker) AS label FROM security').all() as { id: number; label: string }[]).map((r) => [r.id, r.label]));
		columns = ids.map((id) => ({ label: labels.get(id) ?? String(id), securityId: id }));
	}

	const quotes: Map<number, StoredQuote | { price: number; currency: string; date: string }> = latestQuotes(db);
	const fx = new Map([...latestFx(db)].map(([currency, r]) => [currency, r.rate]));
	if (reference) {
		const sheetQuotes = referenceQuotes(reference, columns);
		for (const [id, q] of sheetQuotes.prices) quotes.set(id, { ...q, date: options.today });
		for (const [currency, rate] of sheetQuotes.fx) fx.set(currency, rate);
	}
	const view = portfolioView({
		state,
		securities: listSecurityInfo(db),
		quotes,
		schedules: currentSchedules(db),
		fx,
		cash: listAccounts(portfolio.id, db).map((a) => ({ currency: a.currency, amount: state.cash.get(a.id) ?? 0 })),
		month: Number(options.today.slice(5, 7))
	});
	const listed = new Set(columns.map((c) => c.securityId));
	const missing = view.rows.filter((r) => !listed.has(r.id)).map((r) => r.ticker);
	if (missing.length) notes.push(`Valores con acciones sin columna en «${sheet}»: ${missing.join(', ')}.`);
	const history = loadHistory(db, portfolio.id).history;
	const model = buildControlCartera({
		view,
		state,
		securities: listSecurityInfo(db),
		currencyOf: new Map(securities.filter((s) => s.currency).map((s) => [s.id, s.currency!])),
		fx,
		columns,
		history,
		historyMonths: historyMonths(history, options.today, reference)
	});
	return { sheet, model, differences: reference ? diffControlCartera(model, reference) : null };
}

/** Calcula el registro de cada cartera con la disposición de la hoja y, si hay referencia, sus diferencias. */
export function buildValidation(db: DatabaseSync, options: ValidationOptions): ValidationResult {
	const notes: string[] = [];
	const models: LogModel[] = [];
	const comparisons: LogComparison[] = [];
	const portfolios: PortfolioSheet[] = [];
	const tickerOf = new Map(listSecurities(db).map((s) => [s.id, s.ticker]));
	listPortfolios(db).forEach((portfolio, index) => {
		const operations = loadOperations(portfolio.id, db);
		const layout = layoutFor(db, portfolio, index, operations, options, notes);
		const model = buildLog(operations, layout);
		models.push(model);
		portfolios.push(buildPortfolioSheet(db, portfolio, layout.main, options, notes));

		if (layout.main) {
			// Valores con movimientos en posiciones que no tienen columna: no aparecen en los bloques.
			const listed = new Set(layout.tickers.map((t) => t.securityId));
			const missing = new Set<string>();
			for (const op of operations) for (const leg of op.positions) for (const id of [leg.securityId, leg.toSecurityId]) if (id != null && !listed.has(id)) missing.add(tickerOf.get(id) ?? String(id));
			if (missing.size) notes.push(`Valores de «${layout.sheet}» sin columna en los bloques por valor: ${[...missing].sort().join(', ')}.`);
		}

		const reference = options.reference?.get(layout.sheet);
		if (reference) {
			const overrides = config.overrides.filter((o) => o.sheet === layout.sheet).map((o) => ({ date: o.match.date, ticker: o.match.ticker, set: o.set.date }));
			comparisons.push(diffLog(model, reference, { from: options.from, overrides }));
		} else if (options.reference) notes.push(`La hoja de referencia no tiene la solapa «${layout.sheet}»: esa cartera no se compara.`);
	});
	return { models, comparisons, portfolios, notes };
}

const MONEY = '#,##0.00;[Red]-#,##0.00';
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

// El libro se escribe en flujo, fila a fila: con cientos de miles de celdas, montarlo entero en memoria no cabe en el servidor.
type Writer = InstanceType<typeof ExcelJS.stream.xlsx.WorkbookWriter>;

function writeLog(workbook: Writer, model: LogModel): void {
	const { layout } = model;
	const ws = workbook.addWorksheet(layout.sheet, { views: [{ state: 'frozen', xSplit: 4, ySplit: HEADER_ROW }] });
	const f = fixedColumns(layout.main);
	const shares = new Set(model.columns.filter((c) => c.unit === 'shares').map((c) => c.col));
	const amounts = new Set(model.columns.filter((c) => c.unit === 'money').map((c) => c.col));
	for (let c = f.amountLocal || f.net; c <= f.cash + 6; c++) amounts.add(c);
	const last = Math.max(...model.columns.map((c) => c.col), f.cash + 6);
	ws.columns = Array.from({ length: last }, (_, i) => {
		const col = i + 1;
		if (col === 3) return { width: 11, style: { numFmt: 'dd/mm/yyyy' } };
		if (col === 4) return { width: 44 };
		if (col === 5) return { width: 18 };
		if (amounts.has(col)) return { width: 13, style: { numFmt: MONEY } };
		return { width: shares.has(col) ? 9 : 10 };
	});

	for (let r = 1; r <= HEADER_ROW; r++) {
		// Las filas van con índice 1 y la columna A vacía: ExcelJS toma así una matriz sin elemento 0.
		const row = ws.addRow(model.header[r] ?? []);
		if (r === HEADER_ROW) {
			row.font = { bold: true };
			row.alignment = { wrapText: true, vertical: 'bottom' };
		}
		// Los años de la cabecera comparten columna con importes: no deben tomar su formato.
		if (r === 1) for (const y of layout.years) if (typeof y.label === 'number') row.getCell(y.col).numFmt = '0';
		row.commit();
	}
	const blockStart = layout.tickers.length ? layout.costStart : Infinity;
	for (const { date, cells } of model.rows) {
		// En los bloques por valor los ceros se dejan en blanco: son la mayoría de las celdas.
		const values = cells.map((value, c) => (c === 3 ? asDate(date) : c >= blockStart && value === 0 ? null : value));
		ws.addRow(values).commit();
	}
	ws.commit();
}

const FORMATS: Record<string, string> = { money: MONEY, pct: '0.00%', shares: '#,##0.######', price: '#,##0.0000', rate: '#,##0.000000' };

function writeControlCartera(workbook: Writer, { sheet, model }: PortfolioSheet): void {
	const ws = workbook.addWorksheet(sheet, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
	ws.columns = Array.from({ length: model.historyTotalCol }, (_, i) => ({ width: i === 0 ? 38 : i === 1 ? 14 : 11 }));
	for (let r = 1; r <= model.lastRow; r++) {
		const row = ws.addRow(model.cells[r] ?? []);
		const format = FORMATS[rowUnit(r)];
		if (format) row.eachCell((cell, col) => {
			if (typeof cell.value === 'number' && !(r >= CC.historyStart && col <= TOTAL_COL)) cell.numFmt = format;
		});
		if (r === 1) row.font = { bold: true };
		row.commit();
	}
	ws.commit();
}

function writeControlDifferences(workbook: Writer, portfolios: PortfolioSheet[]): void {
	const ws = workbook.addWorksheet('Diferencias cartera', { views: [{ state: 'frozen', ySplit: 1 }] });
	ws.columns = [
		{ header: 'Solapa', width: 16 }, { header: 'Celda', width: 8 }, { header: 'Concepto', width: 40 }, { header: 'Valor', width: 12 },
		{ header: 'Hoja', width: 14 }, { header: 'Aplicación', width: 14 }, { header: 'Diferencia', width: 13 }, { header: 'Incidencia conocida', width: 12 }
	];
	ws.getRow(1).font = { bold: true };
	for (const p of portfolios)
		for (const d of p.differences ?? []) {
			const row = ws.addRow([p.sheet, d.cell, d.concept, d.column, d.reference, d.app, d.difference, d.known]);
			const format = FORMATS[rowUnit(d.row)];
			if (format) for (const c of [5, 6, 7]) row.getCell(c).numFmt = format;
			row.commit();
		}
	ws.commit();
}

function writeNotes(workbook: Writer, lines: string[]): void {
	const ws = workbook.addWorksheet('Notas');
	ws.columns = [{ width: 120 }];
	for (const line of lines) ws.addRow([line]).commit();
	ws.commit();
}

function writeDifferences(workbook: Writer, result: ValidationResult, options: ValidationOptions): void {
	const ws = workbook.addWorksheet('Diferencias', { views: [{ state: 'frozen', ySplit: 1 }] });
	ws.columns = [
		{ header: 'Solapa', width: 14 }, { header: 'Fecha', width: 11, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Columna', width: 8 }, { header: 'Concepto', width: 38 }, { header: 'Tipo', width: 20 },
		{ header: 'Hoja', width: 14 }, { header: 'Aplicación', width: 14 }, { header: 'Diferencia', width: 13 }, { header: 'Cambio de la diferencia', width: 13 }
	];
	ws.getRow(1).font = { bold: true };
	for (const comparison of result.comparisons) {
		// Primero lo que sigue sin cuadrar a día de hoy; después, el detalle por fecha.
		const order = (kind: string) => (kind === 'Diferencia vigente' ? 0 : kind === 'Métrica anual' ? 1 : 2);
		const sorted = [...comparison.differences].sort((a, b) => order(a.kind) - order(b.kind) || (order(a.kind) === 2 ? (a.date ?? '').localeCompare(b.date ?? '') : 0));
		for (const d of sorted) {
			const row = ws.addRow([d.sheet, d.date ? asDate(d.date) : null, d.cell, d.column, d.kind, d.reference, d.app, d.difference, d.change ?? null]);
			const format = /^Acciones /.test(d.column) ? '#,##0.######' : MONEY;
			for (const c of [6, 7, 8, 9]) row.getCell(c).numFmt = format;
			row.commit();
		}
	}
	ws.commit();

	const lines = ['Exportación de validación: el registro de cada cartera tal como lo calcula la aplicación, con las columnas de la hoja.'];
	if (options.from) lines.push(`Solo se detallan diferencias desde el ${options.from.slice(8)}/${options.from.slice(5, 7)}/${options.from.slice(0, 4)}; las vigentes se muestran siempre.`);
	lines.push(
		'',
		'Cómo leer la solapa «Diferencias» (diferencia = aplicación − hoja; no se informa de un céntimo o menos):',
		'· Diferencia vigente: acumulados que no coinciden en la última fecha comparable. Es lo que queda por cuadrar.',
		'· Métrica anual: celdas de la cabecera de métricas que no coinciden.',
		'· Movimientos del día: la suma de los importes de las operaciones de esa fecha no coincide (falta una operación, o tiene otro importe u otra fecha).',
		'· Acumulado: saldo, capital, ganancias, coste o acciones al cierre de esa fecha. Solo aparece cuando la diferencia cambia; una diferencia que se arrastra igual no se repite.',
		'Los acumulados solo se comparan en las fechas en que la hoja está ordenada; alrededor de una fila descolocada se comparan únicamente los movimientos del día.',
		''
	);
	for (const c of result.comparisons)
		lines.push(`${c.sheet}: ${c.referenceRows} filas en la hoja, ${c.checkpoints} cierres de día comparados (último: ${c.lastCheckpoint ?? '—'}), ${c.skippedDates} fechas sin comparar acumulados, ${c.differences.length} diferencias.`);
	lines.push(
		'',
		'Cómo leer la solapa «Diferencias cartera» (cuadro de cartera frente a «Control cartera»; diferencia = aplicación − hoja):',
		'· El cuadro de la aplicación se calcula con los precios y cambios de la hoja (filas 6 y 9), para que no salgan diferencias por la hora del precio.',
		'· Tolerancia: un céntimo en importes, una centésima de punto en porcentajes y una millonésima en acciones, cambios y dividendos por acción.',
		'· «Incidencia conocida» remite a docs/incidencias-migracion.md: C5 capital aportado (la apertura de 2014), C6 cobrado histórico, C9 coste de los valores traspasados, C10 cobrado desde la última compra, C11 histórico mensual de cobros.'
	);
	for (const p of result.portfolios) if (p.differences) lines.push(`${p.sheet}: ${p.differences.length} diferencias, ${p.differences.filter((d) => !d.known).length} sin incidencia conocida.`);
	if (result.notes.length) lines.push('', ...result.notes);
	writeNotes(workbook, lines);
}

/** Genera el libro de validación (formato .xlsx). */
export async function exportValidation(db: DatabaseSync, options: ValidationOptions): Promise<{ data: Uint8Array; result: ValidationResult }> {
	const result = buildValidation(db, options);
	const chunks: Buffer[] = [];
	const stream = new Writable({
		write(chunk: Buffer, _encoding, done) {
			chunks.push(chunk);
			done();
		}
	});
	const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true, useSharedStrings: false });
	if (options.reference) {
		writeDifferences(workbook, result, options);
		if (result.portfolios.some((p) => p.differences)) writeControlDifferences(workbook, result.portfolios);
	} else if (result.notes.length) writeNotes(workbook, result.notes);
	for (const model of result.models) writeLog(workbook, model);
	for (const p of result.portfolios) writeControlCartera(workbook, p);
	await workbook.commit();
	return { data: new Uint8Array(Buffer.concat(chunks)), result };
}

/** Lee de un libro las solapas que sirven de referencia: los registros (`Log`, `Log…`) y `Control cartera`. */
export function readReference(path: string): Promise<Map<string, SheetRows>> {
	return readSheets(path, (name) => name.startsWith('Log') || name === CONTROL);
}
