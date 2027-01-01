<script lang="ts">
	import { page } from '$app/state';
	import type { GrowthRow } from '#lib/engine/growth.ts';
	import { eur, num, pct, price } from '#lib/format.ts';
	import { link } from './link.ts';
	import type { PageData } from './$types';

	/**
	 * Solapa «Análisis crecimiento»: lo cobrado en un año completo frente al anterior, en total y valor a valor, repartido
	 * entre orgánico (dividendo por acción), compras o ventas del año, arrastre de las del año anterior y tipo de cambio
	 * (RF-40, solapa `Crecimiento div` de la hoja). Cálculo en `#lib/engine/growth.ts`.
	 */
	let { data }: { data: Extract<PageData, { tab: 'crecimiento' }> } = $props();
	const g = $derived(data.growth);
	const prev = $derived(data.year - 1);
	const signed = (v: number) => (v ? `${v > 0 ? '+' : ''}${eur(v)}` : '');
	const share = (v: number, base: number) => (base ? `${v > 0 ? '+' : ''}${pct(v / base)}` : '');
	const showUnexplained = $derived(g.unexplained !== 0 || g.rows.some((r) => r.unexplained !== 0));

	/** Columnas por las que se puede ordenar; sin ninguna, el orden de la cartera. */
	type Key = 'ticker' | 'base' | 'current' | 'dps' | 'diff' | 'organic' | 'purchases' | 'carry' | 'fx';
	let sortKey = $state<Key | null>(null);
	let desc = $state(true);
	const keyValue = (r: GrowthRow, k: Key): number | string => {
		if (k === 'ticker') return r.ticker;
		if (k === 'base') return r.base?.amount ?? 0;
		if (k === 'current') return r.current?.amount ?? 0;
		if (k === 'dps') return r.dpsChange ?? -Infinity;
		return r[k];
	};
	const rows = $derived.by(() => {
		if (!sortKey) return g.rows;
		const k = sortKey;
		const dir = desc ? -1 : 1;
		return [...g.rows].sort((a, b) => {
			const x = keyValue(a, k);
			const y = keyValue(b, k);
			return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * dir || a.ticker.localeCompare(b.ticker);
		});
	});
	function sortBy(k: Key) {
		if (sortKey === k) {
			if (desc === (k === 'ticker')) sortKey = null;
			else desc = !desc;
		} else {
			sortKey = k;
			desc = k !== 'ticker';
		}
	}
	const arrow = (k: Key) => (sortKey === k ? (desc ? ' ↓' : ' ↑') : '');

	/** Por qué falta un año o qué tiene de particular el valor. */
	function note(r: GrowthRow): string {
		switch (r.cause) {
			case 'nuevo':
				return 'nuevo';
			case 'vuelve':
				return 'vuelve a cobrar';
			case 'reanuda':
				return `vuelve a pagar (sin cobro en ${prev})`;
			case 'vendido':
				return 'vendido';
			case 'sin-cobro':
				return `sin cobro en ${data.year}`;
			case 'sin-datos':
				return 'faltan acciones o dividendo por acción: sin reparto';
		}
		if (r.base && r.current && r.base.payments !== r.current.payments) return `${r.current.payments} ${r.current.payments === 1 ? 'cobro' : 'cobros'}, por ${r.base.payments} en ${prev}`;
		return '';
	}
	const title = (r: GrowthRow) =>
		[`Acciones a 31/12/${prev}: ${num(r.sharesBase)}`, `Acciones a 31/12/${data.year}: ${num(r.sharesEnd)}`, r.base ? `Cobros en ${prev}: ${r.base.payments}` : '', r.current ? `Cobros en ${data.year}: ${r.current.payments}` : ''].filter(Boolean).join('\n');
</script>

<form method="GET" class="filters">
	<input type="hidden" name="cartera" value={data.portfolioId} />
	<input type="hidden" name="vista" value="crecimiento" />
	<label>
		Año
		<select name="anio" onchange={(ev) => ev.currentTarget.form?.requestSubmit()}>
			{#each data.years as y (y)}<option value={y} selected={y === data.year}>{y} frente a {y - 1}</option>{/each}
		</select>
	</label>
	<span role="group" aria-label="Importe" class="seg">
		{#each [['bruto', 'Bruto'], ['neto', 'Neto']] as const as [key, label] (key)}
			<a href={link(page.url, { medida: key })} class:on={data.measure === key} aria-current={data.measure === key ? 'true' : undefined}>{label}</a>
		{/each}
	</span>
</form>

{#if !data.years.length}
	<p class="muted">Hacen falta dos años con dividendos cobrados para comparar.</p>
{:else}
	<div class="summary">
		<div>
			<span class="muted">Cobrado en {data.year}</span>
			<strong>{eur(g.total)} €</strong>
			<span class="muted">{prev}: {eur(g.baseTotal)} €</span>
		</div>
		<div>
			<span class="muted">Diferencia</span>
			<strong class:neg={g.diff < 0}>{signed(g.diff) || '0,00'} €</strong>
			<span class:neg={g.diff < 0}>{share(g.diff, g.baseTotal)}</span>
		</div>
		<div class="main">
			<span class="muted">Orgánico</span>
			<strong class:neg={g.organic < 0}>{signed(g.organic) || '0,00'} €</strong>
			<span class:neg={g.organic < 0}>{share(g.organic, g.baseTotal)}</span>
		</div>
		<div>
			<span class="muted">Compras y ventas del año</span>
			<strong class:neg={g.purchases < 0}>{signed(g.purchases) || '0,00'} €</strong>
			<span class:neg={g.purchases < 0}>{share(g.purchases, g.baseTotal)}</span>
		</div>
		<div>
			<span class="muted">Arrastre de {prev}</span>
			<strong class:neg={g.carry < 0}>{signed(g.carry) || '0,00'} €</strong>
			<span class:neg={g.carry < 0}>{share(g.carry, g.baseTotal)}</span>
		</div>
		<div>
			<span class="muted">Tipo de cambio</span>
			<strong class:neg={g.fx < 0}>{signed(g.fx) || '0,00'} €</strong>
			<span class:neg={g.fx < 0}>{share(g.fx, g.baseTotal)}</span>
		</div>
		{#if g.unexplained}
			<div>
				<span class="muted">Sin repartir</span>
				<strong>{signed(g.unexplained)} €</strong>
				<span>{share(g.unexplained, g.baseTotal)}</span>
			</div>
		{/if}
	</div>
	<p class="muted narrow">
		Con el método de años anteriores (el dividendo del año con las acciones del 1 de enero, frente a lo cobrado en {prev}), el orgánico sería orgánico más arrastre: <strong>{signed(g.organic + g.carry) || '0,00'} €</strong>
		({share(g.organic + g.carry, g.baseTotal)}). Ese método cuenta como orgánico lo que aporta en {data.year} lo comprado en {prev} y no sirve si hay ventas.
	</p>

	<h2>Valor a valor</h2>
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th class="l first" rowspan="2"><button type="button" onclick={() => sortBy('ticker')}>Valor{arrow('ticker')}</button></th>
					<th colspan="2" class="group dps-span">{prev}</th>
					<th colspan="3" class="group dps-span">{data.year}</th>
					<th class="group dps-narrow">{prev}</th>
					<th colspan="2" class="group dps-narrow">{data.year}</th>
					<th colspan={showUnexplained ? 6 : 5} class="group">Diferencia</th>
					<th class="l" rowspan="2">Nota</th>
				</tr>
				<tr>
					<th class="dps">Por acción</th>
					<th><button type="button" onclick={() => sortBy('base')}>Cobrado{arrow('base')}</button></th>
					<th class="sep dps">Por acción</th>
					<th><button type="button" onclick={() => sortBy('dps')} title="Variación del dividendo por acción en los cobros que se pueden emparejar con el año anterior">Var.{arrow('dps')}</button></th>
					<th><button type="button" onclick={() => sortBy('current')}>Cobrado{arrow('current')}</button></th>
					<th class="sep"><button type="button" onclick={() => sortBy('diff')}>Total{arrow('diff')}</button></th>
					<th><button type="button" onclick={() => sortBy('organic')}>Orgánico{arrow('organic')}</button></th>
					<th><button type="button" onclick={() => sortBy('purchases')} title="Compras del año; en negativo, ventas">Compras{arrow('purchases')}</button></th>
					<th><button type="button" onclick={() => sortBy('carry')}>Arrastre{arrow('carry')}</button></th>
					<th><button type="button" onclick={() => sortBy('fx')}>Cambio{arrow('fx')}</button></th>
					{#if showUnexplained}<th>Sin repartir</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each rows as r (r.securityId)}
					<tr title={title(r)}>
						<td class="l first"><a href={link(page.url, { vista: 'historial', ver: 'valor', valor: r.securityId, anio: null })} title="Todos los cobros de {r.ticker}">{r.ticker}</a></td>
						<td class="dps">{r.base ? price(r.base.dps, r.currency) : ''}</td>
						<td>{r.base ? eur(r.base.amount) : ''}</td>
						<td class="sep dps">{r.current ? price(r.current.dps, r.currency) : ''}</td>
						<td class:neg={(r.dpsChange ?? 0) < -0.0005}>{r.dpsChange == null ? '' : share(r.dpsChange, 1)}</td>
						<td>{r.current ? eur(r.current.amount) : ''}</td>
						<td class="sep" class:neg={r.diff < 0}>{signed(r.diff)}</td>
						<td class:neg={r.organic < 0}>{signed(r.organic)}</td>
						<td class:neg={r.purchases < 0}>{signed(r.purchases)}</td>
						<td class:neg={r.carry < 0}>{signed(r.carry)}</td>
						<td class:neg={r.fx < 0}>{signed(r.fx)}</td>
						{#if showUnexplained}<td>{signed(r.unexplained)}</td>{/if}
						<td class="l note">{note(r)}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<td class="l first">Total</td>
					<td class="dps"></td>
					<td>{eur(g.baseTotal)}</td>
					<td class="sep dps"></td>
					<td></td>
					<td>{eur(g.total)}</td>
					<td class="sep" class:neg={g.diff < 0}>{signed(g.diff)}</td>
					<td class:neg={g.organic < 0}>{signed(g.organic)}</td>
					<td class:neg={g.purchases < 0}>{signed(g.purchases)}</td>
					<td class:neg={g.carry < 0}>{signed(g.carry)}</td>
					<td class:neg={g.fx < 0}>{signed(g.fx)}</td>
					{#if showUnexplained}<td>{signed(g.unexplained)}</td>{/if}
					<td></td>
				</tr>
			</tfoot>
		</table>
	</div>

	<h2>Todos los años</h2>
	<div class="scroll narrow-table">
		<table>
			<thead>
				<tr>
					<th class="l">Año</th>
					<th>Cobrado</th>
					<th>Diferencia</th>
					<th>Orgánico</th>
					<th>Compras</th>
					<th>Arrastre</th>
					<th>Cambio</th>
				</tr>
			</thead>
			<tbody>
				{#each data.overview as y (y.year)}
					<tr class:sel={y.year === data.year}>
						<td class="l"><a href={link(page.url, { anio: y.year })}>{y.year}</a></td>
						<td>{eur(y.total)}</td>
						<td class:neg={y.diff < 0}>{signed(y.diff)} <span class="muted">{share(y.diff, y.baseTotal)}</span></td>
						<td class:neg={y.organic < 0}>{signed(y.organic)} <span class="muted">{share(y.organic, y.baseTotal)}</span></td>
						<td class:neg={y.purchases < 0}>{signed(y.purchases)}</td>
						<td class:neg={y.carry < 0}>{signed(y.carry)}</td>
						<td class:neg={y.fx < 0}>{signed(y.fx)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<p class="muted narrow">
		Importes {data.measure === 'neto' ? 'netos' : 'brutos'} en €: dividendos, ventas de derechos y devoluciones de prima, por fecha de abono; el dividendo por acción, en la moneda del valor y ajustado por splits. Cada cobro se compara con el del mismo mes del año anterior (o del mes de al lado, si se ha movido):
		<strong>orgánico</strong> es lo que cambia el dividendo por acción sobre las acciones que cobraron los dos años, y también un cobro nuevo, extraordinario o que desaparece teniendo las acciones;
		<strong>compras</strong>, lo que aportan las acciones compradas (o quitan las vendidas) este año; <strong>arrastre</strong>, lo que aporta cobrar el año completo lo comprado o vendido en {prev}; <strong>cambio</strong>, el efecto del tipo de cambio frente al cambio medio de {prev}. Las cuatro partes suman la diferencia.
		{#if data.measure === 'neto'}En neto, un cambio de retención cuenta como orgánico.{/if}
	</p>
{/if}

<style>
	.seg {
		display: inline-flex;
		border: 1px solid var(--line);
		border-radius: 6px;
		overflow: hidden;
		align-self: end;
	}
	.seg a {
		padding: 0.25rem 0.7rem;
		color: var(--muted);
		text-decoration: none;
		font-size: 14px;
	}
	.seg a + a {
		border-left: 1px solid var(--line);
	}
	.seg a.on {
		background: var(--soft);
		color: var(--fg);
		font-weight: 600;
	}
	.summary {
		display: flex;
		gap: 0.5rem 2rem;
		flex-wrap: wrap;
		margin: 0.25rem 0 0.5rem;
	}
	.summary div {
		display: grid;
		gap: 0.1rem;
		align-content: start;
	}
	.summary strong {
		font-size: 1.15rem;
		font-variant-numeric: tabular-nums;
	}
	.summary .main strong {
		color: var(--accent);
	}
	.summary .main strong.neg {
		color: var(--neg);
	}
	.narrow {
		max-width: 60rem;
	}
	.narrow-table {
		max-width: 52rem;
	}
	th button {
		font: inherit;
		color: inherit;
		background: none;
		border: none;
		padding: 0;
		cursor: pointer;
	}
	th.group {
		text-align: center;
		border-left: 1px solid var(--line);
	}
	thead tr:nth-child(2) th {
		top: 1.6rem;
	}
	.sep {
		border-left: 1px solid var(--line);
	}
	.note {
		color: var(--muted);
		font-size: 13px;
	}
	.first {
		position: sticky;
		left: 0;
		background: var(--bg);
		z-index: 1;
	}
	thead .first,
	tfoot .first {
		background: var(--soft);
		z-index: 2;
	}
	tr.sel td {
		font-weight: 600;
	}
	/* En el móvil, sin las columnas de dividendo por acción (el cambio sigue en «Var.»). */
	.dps-narrow {
		display: none;
	}
	@media (max-width: 700px) {
		.dps {
			display: none;
		}
		.dps-span {
			display: none;
		}
		.dps-narrow {
			display: table-cell;
		}
	}
</style>
