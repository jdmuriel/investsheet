/**
 * Análisis de compras de un periodo (solapa «Compras» de `/analisis`, como las hojas «Compras año …» del libro
 * «Análisis empresas»): cuánto se ha comprado de cada valor, país y supersector y sector, con su peso sobre el total.
 *
 * El importe es el de compra sin comisiones (`purchaseEur`, el de la métrica «compras»): positivo en compras de acciones
 * y de derechos, negativo en ventas. Con «solo compras» se quedan las operaciones de importe positivo; con «todo» las
 * ventas restan, como en la tabla dinámica «compras y ventas» de la hoja. La clasificación (país, sector, supersector)
 * es la actual del valor.
 */
import type { Cents } from './types.ts';

export interface PurchaseOperation {
	date: string;
	securityId?: number | null;
	purchaseEur: Cents;
}

export interface PurchaseSecurity {
	id: number;
	ticker: string;
	name: string | null;
	country: string | null;
	sector: string | null;
	supersector: string | null;
}

export interface PurchaseGroup {
	/** Ticker, país o sector; «Sin clasificar» si el valor no lo tiene. */
	label: string;
	/** Nombre del valor, solo en la tabla por valor. */
	name?: string | null;
	/** País del valor, solo en la tabla por valor. */
	country?: string | null;
	amount: Cents;
	/** Peso sobre el total del periodo (con «todo», sobre el neto: puede salir negativo o de más del 100 %). */
	weight: number;
	/** Nº de compras (operaciones de importe positivo). */
	buys: number;
	/** Nº de ventas (operaciones de importe negativo); siempre 0 con «solo compras». */
	sells: number;
}

export interface SupersectorGroup extends PurchaseGroup {
	sectors: PurchaseGroup[];
}

export interface PurchaseAnalysis {
	total: Cents;
	buys: number;
	sells: number;
	/** Importe comprado y vendido por separado (el vendido, positivo). */
	bought: Cents;
	sold: Cents;
	bySecurity: PurchaseGroup[];
	byCountry: PurchaseGroup[];
	bySupersector: SupersectorGroup[];
}

export const UNCLASSIFIED = 'Sin clasificar';

export interface PurchaseOptions {
	/** Primer y último día del periodo, ambos incluidos (AAAA-MM-DD). */
	from: string;
	to: string;
	/** true: solo compras; false: compras menos ventas. */
	onlyBuys: boolean;
}

interface Acc {
	amount: Cents;
	buys: number;
	sells: number;
}

const add = (map: Map<string, Acc>, key: string, amount: Cents) => {
	const a = map.get(key) ?? { amount: 0, buys: 0, sells: 0 };
	a.amount += amount;
	if (amount > 0) a.buys++;
	else a.sells++;
	map.set(key, a);
};

/** De mayor a menor importe; a igual importe, por nombre. */
const sorted = (map: Map<string, Acc>, total: Cents): PurchaseGroup[] =>
	[...map]
		.map(([label, a]) => ({ label, amount: a.amount, weight: total ? a.amount / total : 0, buys: a.buys, sells: a.sells }))
		.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));

export function purchaseAnalysis(operations: PurchaseOperation[], securities: PurchaseSecurity[], options: PurchaseOptions): PurchaseAnalysis {
	const byId = new Map(securities.map((s) => [s.id, s]));
	const security = new Map<string, Acc>();
	const country = new Map<string, Acc>();
	const supersector = new Map<string, Acc>();
	const sector = new Map<string, Map<string, Acc>>();
	const info = new Map<string, PurchaseSecurity | undefined>();
	let total = 0;
	let bought = 0;
	let sold = 0;
	let buys = 0;
	let sells = 0;

	for (const op of operations) {
		if (op.purchaseEur === 0 || op.date < options.from || op.date > options.to) continue;
		if (options.onlyBuys && op.purchaseEur < 0) continue;
		const s = op.securityId != null ? byId.get(op.securityId) : undefined;
		const ticker = s?.ticker ?? UNCLASSIFIED;
		info.set(ticker, s);
		total += op.purchaseEur;
		if (op.purchaseEur > 0) {
			bought += op.purchaseEur;
			buys++;
		} else {
			sold -= op.purchaseEur;
			sells++;
		}
		add(security, ticker, op.purchaseEur);
		add(country, s?.country || UNCLASSIFIED, op.purchaseEur);
		const sup = s?.supersector || UNCLASSIFIED;
		add(supersector, sup, op.purchaseEur);
		if (!sector.has(sup)) sector.set(sup, new Map());
		add(sector.get(sup)!, s?.sector || UNCLASSIFIED, op.purchaseEur);
	}

	return {
		total,
		buys,
		sells,
		bought,
		sold,
		bySecurity: sorted(security, total).map((g) => ({ ...g, name: info.get(g.label)?.name ?? null, country: info.get(g.label)?.country ?? null })),
		byCountry: sorted(country, total),
		bySupersector: sorted(supersector, total).map((g) => ({ ...g, sectors: sorted(sector.get(g.label)!, total) }))
	};
}

/** Años con alguna compra o venta, del más reciente al más antiguo. */
export function purchaseYears(operations: PurchaseOperation[]): number[] {
	const years = new Set<number>();
	for (const op of operations) if (op.purchaseEur !== 0) years.add(Number(op.date.slice(0, 4)));
	return [...years].sort((a, b) => b - a);
}
