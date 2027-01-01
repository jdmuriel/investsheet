/** Lectura de las compras de una cartera para la solapa «Compras» de `/analisis` (`#lib/engine/purchases.ts`). */
import type { DatabaseSync } from 'node:sqlite';
import { isIsoDate } from '#lib/date-input.ts';
import { purchaseAnalysis, purchaseYears, type PurchaseAnalysis, type PurchaseOperation, type PurchaseSecurity } from '#lib/engine/purchases.ts';

export interface PurchasesView {
	/** Años con compras o ventas, del más reciente al más antiguo. */
	years: number[];
	/** Año elegido, o null si se ha pedido un rango de fechas. */
	year: number | null;
	from: string;
	to: string;
	/** true si se incluyen las ventas (restando). */
	withSales: boolean;
	analysis: PurchaseAnalysis;
}

/**
 * Parámetros de la dirección: `anio` (un año; sin él, el más reciente con compras), o `desde` y `hasta` (un rango, que
 * manda sobre el año; el que falte queda abierto), y `ventas=1` para restar las ventas.
 */
export function loadPurchases(db: DatabaseSync, portfolioId: number, params: URLSearchParams, today: string): PurchasesView {
	const operations = db.prepare('SELECT date, security_id AS securityId, purchase_eur AS purchaseEur FROM operation WHERE portfolio_id = ? AND purchase_eur <> 0').all(portfolioId) as unknown as PurchaseOperation[];
	const securities = db.prepare('SELECT id, ticker, name, country, sector, supersector FROM security').all() as unknown as PurchaseSecurity[];
	const years = purchaseYears(operations);
	const withSales = params.get('ventas') === '1';

	const date = (name: string) => {
		const v = params.get(name)?.trim() ?? '';
		return isIsoDate(v) ? v : null;
	};
	const since = date('desde');
	const until = date('hasta');
	let year: number | null = null;
	let from: string;
	let to: string;
	if (since || until) {
		from = since ?? operations.reduce((min, o) => (o.date < min ? o.date : min), today);
		to = until ?? today;
		if (from > to) [from, to] = [to, from];
	} else {
		const asked = Number(params.get('anio'));
		year = Number.isInteger(asked) && asked > 1900 && asked < 3000 ? asked : (years[0] ?? Number(today.slice(0, 4)));
		from = `${year}-01-01`;
		to = `${year}-12-31`;
	}
	return { years, year, from, to, withSales, analysis: purchaseAnalysis(operations, securities, { from, to, onlyBuys: !withSales }) };
}
