<script lang="ts">
	import { date, eur, eurWhole, pct } from '#lib/format.ts';
	import type { PageData } from './$types';

	/**
	 * Solapa «Ranking» (solapa `Análisis cartera` de la hoja): los valores de la cartera por valor de mercado, con su peso,
	 * coste, resultado y dividendo bruto previsto, hoy o al cierre de un año anterior. Sale del cuadro de cartera
	 * (`#lib/engine/portfolio.ts`) calculado a esa fecha.
	 */
	let { data }: { data: Extract<PageData, { purchases: null }> } = $props();
	type Row = (typeof data.rows)[number];
	const t = $derived(data.totals);
	const asOf = $derived(data.year ? `${data.year}-12-31` : null);

	/** Puesto de cada valor por valor de mercado, que se conserva al ordenar por otra columna. */
	const rank = $derived(new Map([...data.rows].sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.ticker.localeCompare(b.ticker)).map((r, i) => [r.id, i + 1])));

	type Key = 'rank' | 'ticker' | 'country' | 'value' | 'cost' | 'gainPct' | 'dividend';
	let sortKey = $state<Key>('value');
	let desc = $state(true);
	const text = (k: Key) => k === 'ticker' || k === 'country';
	const keyValue = (r: Row, k: Key): number | string => {
		if (k === 'rank') return rank.get(r.id) ?? 0;
		if (k === 'ticker') return r.ticker;
		if (k === 'country') return r.country ?? '';
		return r[k] ?? -Infinity;
	};
	const rows = $derived.by(() => {
		const k = sortKey;
		const dir = desc ? -1 : 1;
		return [...data.rows].sort((a, b) => {
			const x = keyValue(a, k);
			const y = keyValue(b, k);
			return (typeof x === 'string' ? x.localeCompare(y as string) : x === y ? 0 : x < (y as number) ? -1 : 1) * dir || a.ticker.localeCompare(b.ticker);
		});
	});
	function sortBy(k: Key) {
		if (sortKey === k) desc = !desc;
		else {
			sortKey = k;
			// Los textos y el puesto empiezan de menor a mayor; los importes, de mayor a menor.
			desc = !text(k) && k !== 'rank';
		}
	}
	const arrow = (k: Key) => (sortKey === k ? (desc ? ' ↓' : ' ↑') : '');

	/** Precio de una fecha anterior a la del ranking (hoy, la del último precio más reciente). */
	const reference = $derived(asOf ?? data.newestQuote);
	const stale = (r: Row) => r.quoteDate != null && reference != null && r.quoteDate < reference;
	const columns: [Key, string][] = [
		['rank', 'Nº'],
		['ticker', 'Valor'],
		['country', 'País'],
		['value', 'Valor de mercado'],
		['cost', 'Coste'],
		['gainPct', 'P/G'],
		['dividend', 'Dividendo bruto']
	];
</script>

<form method="GET" class="filters">
	<input type="hidden" name="cartera" value={data.portfolioId} />
	<input type="hidden" name="vista" value="ranking" />
	<label>
		Fecha
		<select name="anio" onchange={(ev) => ev.currentTarget.form?.requestSubmit()}>
			<option value="" selected={data.year == null}>Hoy</option>
			{#each data.years as y (y)}<option value={y} selected={y === data.year}>Cierre de {y}</option>{/each}
		</select>
	</label>
	<noscript><button>Ver</button></noscript>
	{#if data.oldestQuote}
		<span class="muted">
			{#if data.oldestQuote === data.newestQuote}Precios del {date(data.oldestQuote)}{:else}Precios del {date(data.oldestQuote)} al {date(data.newestQuote!)}{/if}{#if asOf}; acciones, tipos de cambio y calendario de dividendos a {date(asOf)}{/if}
		</span>
	{/if}
</form>

<dl class="summary">
	<div><dt>Valores</dt><dd>{t.count}</dd></div>
	<div><dt>Valor de mercado</dt><dd>{eur(t.value)} €</dd></div>
	<div>
		<dt>Coste</dt>
		<dd>{eur(t.cost)} €</dd>
		{#if t.gainPct != null}<dd class="sub" class:neg={t.gain < 0}>{t.gain > 0 ? '+' : ''}{eur(t.gain)} € · {t.gain > 0 ? '+' : ''}{pct(t.gainPct)}</dd>{/if}
	</div>
	<div><dt>Dividendo bruto previsto</dt><dd>{eur(t.dividend)} €</dd><dd class="sub">anual, con el calendario {asOf ? `vigente a ${date(asOf)}` : 'vigente'}</dd></div>
</dl>

{#if t.unpriced.length}
	<p class="warning">Sin precio o sin tipo de cambio{asOf ? ` a ${date(asOf)}` : ''}, fuera del valor de mercado: {t.unpriced.join(', ')}.</p>
{/if}
{#if t.unscheduled.length}
	<p class="warning">Sin calendario de dividendos{asOf ? ` a ${date(asOf)}` : ''}: {t.unscheduled.join(', ')}.</p>
{/if}

{#if !data.rows.length}
	<p class="muted">No hay valores en cartera{asOf ? ` a ${date(asOf)}` : ''}.</p>
{:else}
	<div class="scroll">
		<table>
			<thead>
				<tr>
					{#each columns as [key, label] (key)}
						<th class:l={text(key)} class:first={key === 'rank'} class:tk={key === 'ticker'} colspan={key === 'value' || key === 'dividend' ? 2 : 1} aria-sort={sortKey === key ? (desc ? 'descending' : 'ascending') : undefined}>
							<button type="button" onclick={() => sortBy(key)}>{label}{arrow(key)}</button>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as r (r.id)}
					<tr>
						<td class="first muted">{rank.get(r.id)}</td>
						<td class="l ticker tk" title={r.name ?? undefined}>{r.ticker}</td>
						<td class="l">{r.country ?? ''}</td>
						<td title={stale(r) ? `Precio del ${date(r.quoteDate!)}` : undefined}>{eurWhole(r.value)}{#if stale(r)}<span class="muted"> *</span>{/if}</td>
						<td class="weight">{pct(r.weight)}</td>
						<td>{eurWhole(r.cost)}</td>
						<td class:neg={(r.gainPct ?? 0) < 0} title={r.gain == null ? undefined : `${r.gain > 0 ? '+' : ''}${eur(r.gain)} €`}>{r.gainPct == null ? '' : `${r.gainPct > 0 ? '+' : ''}${pct(r.gainPct)}`}</td>
						<td>{eurWhole(r.dividend)}</td>
						<td class="weight">{pct(r.dividendWeight)}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<td class="first"></td>
					<td class="l tk" colspan="2">{t.count} valores</td>
					<td>{eurWhole(t.value)}</td>
					<td class="weight">{t.value ? pct(1) : ''}</td>
					<td>{eurWhole(t.cost)}</td>
					<td class:neg={t.gain < 0}>{t.gainPct == null ? '' : `${t.gainPct > 0 ? '+' : ''}${pct(t.gainPct)}`}</td>
					<td>{eurWhole(t.dividend)}</td>
					<td class="weight">{t.dividend ? pct(1) : ''}</td>
				</tr>
			</tfoot>
		</table>
	</div>
	<p class="muted note">
		Importes en euros. Coste: el reducido (compras menos ventas de derechos y devoluciones de prima); la P/G compara con él el valor de mercado. Dividendo bruto: el previsto en un año con las acciones y el calendario de dividendos{asOf ? ` a ${date(asOf)}` : ''}, sin extraordinarios.
		{#if rows.some(stale)}Con * , el precio es de un día anterior (se ve al pasar el ratón).{/if}
	</p>
{/if}

<style>
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 2rem;
		margin: 0 0 0.75rem;
	}
	.summary dt {
		font-size: 12px;
		color: var(--muted);
	}
	.summary dd {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.summary dd.sub {
		font-size: 12px;
		font-weight: normal;
		color: var(--muted);
	}
	.summary dd.sub.neg {
		color: var(--neg);
	}
	.scroll {
		overflow: auto;
		max-height: calc(100vh - 16rem);
		min-height: 12rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		width: fit-content;
		max-width: 100%;
	}
	table {
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		padding: 0.25rem 0.5rem;
		text-align: right;
		white-space: nowrap;
		border-bottom: 1px solid var(--line);
	}
	.l {
		text-align: left;
	}
	thead th {
		position: sticky;
		top: 0;
		background: var(--soft);
		font-size: 12px;
		color: var(--muted);
		z-index: 1;
	}
	th button {
		font: inherit;
		color: inherit;
		background: none;
		border: none;
		padding: 0;
		cursor: pointer;
		text-align: inherit;
	}
	thead th[colspan] {
		text-align: center;
	}
	tfoot td {
		position: sticky;
		bottom: 0;
		background: var(--soft);
		font-weight: 600;
		border-bottom: none;
	}
	td.weight {
		color: var(--muted);
		padding-left: 0.2rem;
	}
	td.ticker {
		font-weight: 600;
	}
	/* En el móvil sobra el puesto (es el orden por defecto) y el valor queda fijo al desplazar la tabla. */
	@media (max-width: 600px) {
		.first {
			display: none;
		}
		.tk {
			position: sticky;
			left: 0;
			background: var(--bg);
		}
		thead th.tk,
		tfoot td.tk {
			background: var(--soft);
			z-index: 2;
		}
	}
	.note {
		font-size: 12px;
		max-width: 60rem;
	}
</style>
