/** Lectura de las fuentes de precios y tipos de cambio (RF-43 a RF-46): solo interpretación de texto, sin red. */
import { parseDecimal } from './form.ts';

/** Filas de un CSV, con comillas dobles y saltos de línea dentro de un campo. */
export function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const src = text.replace(/^﻿/, '');
	for (let i = 0; i < src.length; i++) {
		const ch = src[i];
		if (quoted) {
			if (ch === '"' && src[i + 1] === '"') {
				field += '"';
				i++;
			} else if (ch === '"') quoted = false;
			else field += ch;
		} else if (ch === '"') quoted = true;
		else if (ch === ',') {
			row.push(field);
			field = '';
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && src[i + 1] === '\n') i++;
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
		} else field += ch;
	}
	if (field !== '' || row.length) {
		row.push(field);
		rows.push(row);
	}
	return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

export interface SheetPrice {
	/** Ticker tal como figura en la hoja de precios, en mayúsculas (p. ej. `BME:ACME`). */
	ticker: string;
	/** Precio en unidades de `currency`: los que llegan en peniques (`GBX`) se pasan a libras. */
	price: number;
	currency: string | null;
	/** Fecha del precio (AAAA-MM-DD), si la hoja la trae. */
	date: string | null;
}

const isRealDate = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/**
 * Fecha de la hoja de precios. Con barras, el orden depende de la configuración regional de la hoja:
 * `3/12/2026` es el 3 de diciembre en una hoja española y el 12 de marzo en una estadounidense.
 * Como es la fecha de la última cotización, se toma la lectura más reciente que no pase de `today`;
 * si las dos pasan, la más temprana (y quien llama la descarta por futura).
 */
function sheetDate(text: string, today: string): string | null {
	const t = text.trim();
	let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
	if (m) return `${m[1]}-${m[2]}-${m[3]}`;
	m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
	if (!m) return null;
	const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const candidates = [isRealDate(y, b, a) ? iso(y, b, a) : null, isRealDate(y, a, b) ? iso(y, a, b) : null].filter((d): d is string => d != null).sort();
	const past = candidates.filter((d) => d <= today);
	return past.at(-1) ?? candidates[0] ?? null;
}

/**
 * Pestaña `actual` de la hoja de precios: ticker, precio, moneda y fecha, con o sin fila de títulos.
 * Las filas sin precio válido (errores de la fuente, celdas vacías) no dan precio: sus tickers van en
 * `invalid`, salvo la primera fila, que puede ser la de títulos. `today` (AAAA-MM-DD) sirve para leer
 * las fechas con barras en el orden que tenga sentido.
 */
export function parsePriceSheet(text: string, today = '9999-12-31'): { prices: SheetPrice[]; invalid: string[] } {
	const prices: SheetPrice[] = [];
	const invalid: string[] = [];
	parseCsv(text).forEach(([ticker = '', priceText = '', currencyText = '', dateText = ''], row) => {
		if (!ticker.trim()) return;
		const price = parseDecimal(priceText);
		if (price == null || !Number.isFinite(price) || price <= 0) {
			if (row > 0) invalid.push(ticker.trim().toUpperCase());
			return;
		}
		const currency = currencyText.trim().toUpperCase() || null;
		const pence = currency === 'GBX' || currency === 'GBP.P' || currencyText.trim() === 'GBp';
		prices.push({ ticker: ticker.trim().toUpperCase(), price: pence ? price / 100 : price, currency: pence ? 'GBP' : currency, date: sheetDate(dateText, today) });
	});
	return { prices, invalid };
}

/** Solo los precios válidos de la hoja (ver `parsePriceSheet`). */
export function parsePriceCsv(text: string, today = '9999-12-31'): SheetPrice[] {
	return parsePriceSheet(text, today).prices;
}

export interface FxRate {
	currency: string;
	date: string;
	/** Unidades de la moneda por euro. */
	rate: number;
}

/** Ficheros de referencia del BCE (diario, 90 días o histórico): un bloque por fecha con una línea por moneda. */
export function parseEcbXml(xml: string, currencies?: Set<string>): FxRate[] {
	const out: FxRate[] = [];
	const day = /<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]\s*>([\s\S]*?)<\/Cube>/g;
	for (let d = day.exec(xml); d; d = day.exec(xml)) {
		const line = /<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]\s*\/>/g;
		for (let r = line.exec(d[2]); r; r = line.exec(d[2])) {
			const rate = Number(r[2]);
			if ((!currencies || currencies.has(r[1])) && rate > 0) out.push({ currency: r[1], date: d[1], rate });
		}
	}
	return out;
}
