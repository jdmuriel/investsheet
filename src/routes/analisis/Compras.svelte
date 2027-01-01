<script lang="ts">
	import DateInput from '#lib/components/DateInput.svelte';
	import type { PurchaseGroup } from '#lib/engine/purchases.ts';
	import { date, eur, pct } from '#lib/format.ts';
	import type { PageData } from './$types';

	/**
	 * Solapa «Compras» (hojas «Compras año …» del libro «Análisis empresas»): lo comprado en un año o en un rango de
	 * fechas por valor, por país y por supersector y sector, con el peso sobre el total y el nº de compras. Con «Incluir
	 * ventas», las ventas restan. Cálculo en `#lib/engine/purchases.ts`.
	 */
	let { portfolioId, view }: { portfolioId: number; view: NonNullable<PageData['purchases']> } = $props();
	const a = $derived(view.analysis);

	const RANGE = 'rango';
	// Se pueden cambiar en el formulario y vuelven a lo cargado al recargar los datos.
	let period = $derived(view.year != null ? String(view.year) : RANGE);
	let from = $derived(view.from);
	let to = $derived(view.to);
	const years = $derived(view.year != null && !view.years.includes(view.year) ? [view.year, ...view.years] : view.years);

	function choosePeriod(ev: Event & { currentTarget: HTMLSelectElement }) {
		period = ev.currentTarget.value;
		// Un año se ve al elegirlo; un rango, al pulsar «Ver» tras poner las fechas.
		if (period !== RANGE) {
			const form = ev.currentTarget.form;
			queueMicrotask(() => form?.requestSubmit());
		}
	}
	const submit = (ev: Event & { currentTarget: HTMLInputElement }) => ev.currentTarget.form?.requestSubmit();
</script>

{#snippet cells(g: PurchaseGroup)}
	<td class:neg={g.amount < 0}>{eur(g.amount)}</td>
	<td class="weight" class:neg={g.weight < 0}>{pct(g.weight)}</td>
	<td>{g.buys || ''}</td>
	{#if view.withSales}<td>{g.sells || ''}</td>{/if}
{/snippet}

{#snippet head(label: string, extra?: string)}
	<thead>
		<tr>
			<th class="l">{label}</th>
			{#if extra}<th class="l">{extra}</th>{/if}
			<th>Importe</th>
			<th>%</th>
			<th title="Nº de compras">Compras</th>
			{#if view.withSales}<th title="Nº de ventas">Ventas</th>{/if}
		</tr>
	</thead>
{/snippet}

{#snippet foot(span: number)}
	<tfoot>
		<tr>
			<td class="l" colspan={span}>Total</td>
			<td class:neg={a.total < 0}>{eur(a.total)}</td>
			<td class="weight">{a.total ? pct(1) : ''}</td>
			<td>{a.buys || ''}</td>
			{#if view.withSales}<td>{a.sells || ''}</td>{/if}
		</tr>
	</tfoot>
{/snippet}

<form method="GET" class="filters">
	<input type="hidden" name="cartera" value={portfolioId} />
	<input type="hidden" name="vista" value="compras" />
	<label>
		Periodo
		<select name={period === RANGE ? undefined : 'anio'} value={period} onchange={choosePeriod}>
			{#each years as y (y)}<option value={String(y)}>{y}</option>{/each}
			<option value={RANGE}>Rango de fechas…</option>
		</select>
	</label>
	{#if period === RANGE}
		<label>Desde <DateInput name="desde" bind:value={from} required /></label>
		<label>Hasta <DateInput name="hasta" bind:value={to} min={from} required /></label>
		<button>Ver</button>
	{/if}
	<label class="check"><input type="checkbox" name="ventas" value="1" checked={view.withSales} onchange={submit} /> Incluir ventas (restan)</label>
	<noscript><button>Ver</button></noscript>
</form>

<dl class="summary">
	<div><dt>{view.withSales ? 'Compras menos ventas' : 'Compras'}</dt><dd class:neg={a.total < 0}>{eur(a.total)} €</dd><dd class="sub">del {date(view.from)} al {date(view.to)}</dd></div>
	<div><dt>Nº de compras</dt><dd>{a.buys}</dd><dd class="sub">{a.bySecurity.filter((g) => g.buys).length} valores</dd></div>
	{#if view.withSales}
		<div><dt>Comprado</dt><dd>{eur(a.bought)} €</dd></div>
		<div><dt>Vendido</dt><dd>{eur(a.sold)} €</dd><dd class="sub">{a.sells} {a.sells === 1 ? 'venta' : 'ventas'}</dd></div>
	{/if}
</dl>

{#if !a.bySecurity.length}
	<p class="muted">No hay {view.withSales ? 'compras ni ventas' : 'compras'} del {date(view.from)} al {date(view.to)}.</p>
{:else}
	<div class="tables">
		<section>
			<h2>Por valor</h2>
			<table>
				{@render head('Valor', 'País')}
				<tbody>
					{#each a.bySecurity as g (g.label)}
						<tr>
							<td class="l ticker" title={g.name ?? undefined}>{g.label}</td>
							<td class="l">{g.country ?? ''}</td>
							{@render cells(g)}
						</tr>
					{/each}
				</tbody>
				{@render foot(2)}
			</table>
		</section>

		<section>
			<h2>Por país</h2>
			<table>
				{@render head('País')}
				<tbody>
					{#each a.byCountry as g (g.label)}
						<tr><td class="l">{g.label}</td>{@render cells(g)}</tr>
					{/each}
				</tbody>
				{@render foot(1)}
			</table>
		</section>

		<section>
			<h2>Por supersector y sector</h2>
			<table>
				{@render head('Supersector / sector')}
				<tbody>
					{#each a.bySupersector as g (g.label)}
						<tr class="group"><td class="l">{g.label}</td>{@render cells(g)}</tr>
						{#each g.sectors as s (s.label)}
							<tr class="sub"><td class="l">{s.label}</td>{@render cells(s)}</tr>
						{/each}
					{/each}
				</tbody>
				{@render foot(1)}
			</table>
		</section>
	</div>
	<p class="muted note">
		Importes en euros, de compra sin comisiones, al cambio de cada operación. Cuentan las compras de acciones y de derechos{#if view.withSales}; las ventas restan, así que el % es sobre el neto y puede salir negativo o de más del 100 %{/if}. País, sector y supersector son los que tiene hoy cada valor (se cambian en Ajustes → Valores).
	</p>
{/if}

<style>
	.check {
		display: flex !important;
		align-items: center;
		gap: 0.3rem;
		font-size: inherit !important;
		color: var(--fg) !important;
		padding-bottom: 0.3rem;
	}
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
	.tables {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem 2rem;
		align-items: flex-start;
	}
	h2 {
		font-size: 1rem;
		margin: 0 0 0.35rem;
	}
	section {
		max-width: 100%;
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
		border: 1px solid var(--line);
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
		background: var(--soft);
		font-size: 12px;
		color: var(--muted);
	}
	tfoot td {
		background: var(--soft);
		font-weight: 600;
		border-bottom: none;
	}
	td.weight {
		color: var(--muted);
		padding-left: 0.2rem;
	}
	td.ticker,
	tr.group td {
		font-weight: 600;
	}
	tr.group td {
		background: var(--soft);
	}
	tr.sub td:first-child {
		padding-left: 1.5rem;
	}
	.note {
		font-size: 12px;
		max-width: 60rem;
	}
</style>
