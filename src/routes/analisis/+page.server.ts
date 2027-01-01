import { redirect } from '@sveltejs/kit';
import { refreshMarketIfStale, yearEndsWithPrices } from '#lib/server/market.ts';
import { loadPortfolio } from '#lib/server/portfolio.ts';
import { loadPurchases } from '#lib/server/purchases.ts';
import { getDb } from '#lib/server/store.ts';
import type { PageServerLoad } from './$types';

/** Solapas de la página. La última elegida se recuerda en la cookie `analisis`; sin cookie, la primera. */
const TABS = ['ranking', 'compras'] as const;
export type Tab = (typeof TABS)[number];
const YEAR = 60 * 60 * 24 * 365;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const load: PageServerLoad = async ({ url, locals, cookies }) => {
	// La cartera llega por `locals`, pero depende del parámetro: leerlo hace que la carga se repita al cambiarla desde la barra.
	void url.searchParams.get('cartera');
	const portfolioId = locals.portfolioId;
	if (portfolioId == null) redirect(303, '/ajustes');
	const db = getDb();
	const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());

	const asked = url.searchParams.get('vista');
	const tab: Tab = (TABS as readonly string[]).includes(asked ?? '') ? (asked as Tab) : (TABS as readonly string[]).includes(cookies.get('analisis') ?? '') ? (cookies.get('analisis') as Tab) : TABS[0];
	if (asked === tab) cookies.set('analisis', tab, { path: '/', maxAge: YEAR, httpOnly: false, sameSite: 'lax' });

	if (tab === 'compras') return { portfolioId, tab, purchases: loadPurchases(db, portfolioId, url.searchParams, today) };

	// Ranking (solapa `Análisis cartera` de la hoja): hoy o al cierre de un año anterior del que haya precios de diciembre.
	const years = yearEndsWithPrices(db, Number(today.slice(0, 4)));
	const year = Number(url.searchParams.get('anio')) || null;
	const asOf = year != null && years.includes(year) ? `${year}-12-31` : null;
	// Hoy, precios con más de una hora: se leen antes de pintar, pero sin hacer esperar más de unos segundos (RF-43, RF-46).
	if (!asOf) await Promise.race([refreshMarketIfStale(db), wait(4000)]);
	const portfolio = loadPortfolio(db, portfolioId, today, asOf ?? undefined);
	return {
		portfolioId,
		tab,
		purchases: null,
		years,
		year: asOf ? year : null,
		rows: portfolio.rows.map((r) => ({
			id: r.id,
			ticker: r.ticker,
			name: r.name,
			country: r.country,
			value: r.value,
			weight: r.weight,
			cost: r.reducedCost,
			gain: r.gain,
			gainPct: r.gainPct,
			dividend: r.dividendGross,
			dividendWeight: r.dividendWeight,
			quoteDate: r.quote?.date ?? null
		})),
		totals: {
			count: portfolio.totals.count,
			value: portfolio.totals.value,
			cost: portfolio.totals.reducedCost,
			gain: portfolio.totals.gain,
			gainPct: portfolio.totals.gainPct,
			dividend: portfolio.totals.padiGross,
			unpriced: portfolio.totals.unpriced,
			unscheduled: portfolio.totals.unscheduled
		},
		oldestQuote: portfolio.oldestQuote,
		newestQuote: portfolio.newestQuote
	};
};
