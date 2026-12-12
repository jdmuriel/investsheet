<script lang="ts">
	import { page } from '$app/state';
	import { monthName, type CompareRow } from '#lib/engine/history.ts';
	import type { UpcomingRow } from '#lib/engine/upcoming.ts';
	import { causeDetail, causeText, diffText, isMoved, signedEur } from '#lib/dividend-notes.ts';
	import { date, eur, num, price } from '#lib/format.ts';
	import { link } from './link.ts';
	import type { PageData } from './$types';

	/**
	 * Solapa «Próximos dividendos»: lo cobrado y lo previsto este mes y el siguiente, por fecha de cobro, frente al
	 * mismo mes del año anterior. Lo previsto sale del calendario vigente con las acciones de hoy, y su fecha, del
	 * mismo cobro hace un año.
	 */
	let { data }: { data: Extract<PageData, { tab: 'proximos' }> } = $props();
	const field = $derived(data.measure === 'neto' ? 'net' : 'gross');
	const amount = (c: CompareRow['current']) => (c ? c[field] : 0);
	const short = (iso: string) => date(iso).slice(0, 5);
	const title = (month: string) => monthName(month).replace(/^./, (c) => c.toUpperCase());
	const paid = (r: UpcomingRow) => !!r.current && !r.estimated;

	function notes(r: UpcomingRow, base: string): string {
		const out: string[] = [];
		if (r.late) out.push(`debía cobrarse hacia el ${short(r.date!)} y no está anotado`);
		else if (r.estimated && !r.date) out.push(`sin cobro en ${monthName(base)}: no se puede estimar la fecha`);
		const cause = causeText(r);
		if (cause) out.push(cause);
		const text = out.join('; ');
		return text && text[0].toUpperCase() + text.slice(1);
	}
	function dateTitle(r: UpcomingRow): string | undefined {
		if (!r.current) return undefined;
		if (!r.estimated) return 'Cobrado';
		if (!r.date) return 'Sin fecha estimada';
		return `Estimada: el cobro de hace un año fue el ${date(r.baseDate!)}; pasa al lunes si cae en fin de semana`;
	}
</script>

<!-- Estado del cobro: ✓ ya cobrado, ✗ debía haberse cobrado y no está anotado. -->
{#snippet mark(r: UpcomingRow)}
	{#if paid(r)}
		<svg class="mark paid" viewBox="0 0 16 16" role="img" aria-label="Cobrado"><path d="M2.5 8.5l3.5 3.5 7.5-8" /></svg>
	{:else if r.late}
		<svg class="mark late" viewBox="0 0 16 16" role="img" aria-label="No anotado"><path d="M4 4l8 8M12 4l-8 8" /></svg>
	{/if}
{/snippet}

<div class="bar">
	<span role="group" aria-label="Importe" class="seg">
		{#each [['bruto', 'Bruto'], ['neto', 'Neto']] as [key, label] (key)}
			<a href={link(page.url, { medida: key })} class:on={data.measure === key} aria-current={data.measure === key ? 'true' : undefined}>{label}</a>
		{/each}
	</span>
</div>

{#each data.upcoming as m (m.month)}
	<h2>{title(m.month)}</h2>
	<p class="summary">
		<span>Cobrado {eur(m.received)} €</span>
		<span>Pendiente {eur(m.pending)} €</span>
		<span><strong>Total {eur(m.total)} €</strong></span>
		<span class="muted">{monthName(m.base)}: {eur(m.baseTotal)} €</span>
		{#if m.baseTotal}<span class:neg={m.total < m.baseTotal}>{signedEur(m.total - m.baseTotal)}</span>{/if}
	</p>
	{#if m.rows.length === 0}
		<p class="muted">Sin cobros previstos ni cobrados.</p>
	{:else}
		<div class="scroll desktop">
			<table>
				<colgroup>
					<col class="w-date" />
					<col class="w-ticker" />
					<col class="w-shares" />
					<col span="3" class="w-num" />
					<col class="w-diff" />
					<col />
				</colgroup>
				<thead>
					<tr>
						<th class="l" rowspan="2">Fecha de cobro</th>
						<th class="l first" rowspan="2">Valor</th>
						<th colspan="3" class="group">{monthName(m.month)}</th>
						<th colspan="3" class="group">{monthName(m.base)}</th>
					</tr>
					<tr>
						<th>Acciones</th>
						<th>Por acción</th>
						<th>Importe</th>
						<th>Importe</th>
						<th>Diferencia</th>
						<th class="l">Notas</th>
					</tr>
				</thead>
				<tbody>
					{#each m.rows as r (r.securityId)}
						<tr class:late={r.late}>
							<td class="l" class:estimated={r.estimated} title={dateTitle(r)}>{@render mark(r)}{#if r.date}{r.estimated ? '≈ ' : ''}{short(r.date)}{:else if r.current}—{/if}</td>
							<td class="l first"><a href={link(page.url, { vista: 'historial', ver: 'valor', valor: r.securityId })} title="Todos los cobros de {r.ticker}">{r.ticker}</a></td>
							<td>{r.current?.shares == null ? '' : num(r.current.shares)}</td>
							<td class:estimated={r.estimated}>{r.current ? price(r.current.dps, r.current.currency) : ''}</td>
							<td class:estimated={r.estimated} title={r.estimated ? 'Previsto con el calendario y las acciones de hoy' : 'Cobrado'}>{r.current ? eur(amount(r.current)) : ''}</td>
							<td class="sep">{r.base ? eur(amount(r.base)) : ''}</td>
							<td class:neg={!isMoved(r) && r.diff < 0} class:moved={isMoved(r)} title={signedEur(r.diff)}>{diffText(r)}</td>
							<td class="l notes" class:neg={r.late} title={causeDetail(r, field)}>{notes(r, m.base)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<td class="l"></td>
						<td class="l first">Total</td>
						<td></td>
						<td></td>
						<td>{eur(m.total)}</td>
						<td class="sep">{eur(m.baseTotal)}</td>
						<td class:neg={m.total < m.baseTotal}>{signedEur(m.total - m.baseTotal)}</td>
						<td></td>
					</tr>
				</tfoot>
			</table>
		</div>
		<!-- En el móvil, una línea por cobro en vez de la tabla, que no cabe. -->
		<ul class="mobile cards">
			{#each m.rows as r (r.securityId)}
				{@const note = notes(r, m.base)}
				<li class:late={r.late}>
					<div class="line">
						<span class="when" class:estimated={r.estimated} title={dateTitle(r)}>{@render mark(r)}{#if r.date}{r.estimated ? '≈ ' : ''}{short(r.date)}{:else if r.current}—{/if}</span>
						<a href={link(page.url, { vista: 'historial', ver: 'valor', valor: r.securityId })}>{r.ticker}</a>
						<span class="amount" class:estimated={r.estimated}>{r.current ? `${eur(amount(r.current))} €` : ''}</span>
					</div>
					<div class="line sub">
						<span>{#if r.current}{r.current.shares == null ? '?' : num(r.current.shares)} × {price(r.current.dps, r.current.currency)}{/if}</span>
						<span>{#if r.base}{monthName(m.base).replace(/ de /, ' ')}: {eur(amount(r.base))} €{/if}</span>
						<span class:neg={!isMoved(r) && r.diff < 0} class:moved={isMoved(r)}>{diffText(r)}</span>
					</div>
					{#if note}<div class="note" class:neg={r.late}>{note}</div>{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/each}

<p class="muted">
	Importes {data.measure === 'neto' ? 'netos' : 'brutos'} en €; lo cobrado por acción, en la moneda del valor. Lo que aún no se ha cobrado va en cursiva: el importe sale del calendario de dividendos con las acciones de hoy, y la fecha (≈) es la del mismo cobro hace un año, pasada al lunes si cae en sábado o domingo. Lo ya cobrado lleva su fecha real y ✓; lo que debía haberse cobrado y no está anotado, ✗.
</p>

<style>
	.bar {
		margin-bottom: 0.25rem;
	}
	.seg {
		display: inline-flex;
		border: 1px solid var(--line);
		border-radius: 6px;
		overflow: hidden;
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
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		margin: 0 0 0.5rem;
	}
	/* Mismas columnas en las dos tablas, para comparar un mes con otro. */
	table {
		table-layout: fixed;
		min-width: 46rem;
	}
	.w-date {
		width: 5.5rem;
	}
	.w-ticker,
	.w-shares {
		width: 4.5rem;
	}
	.w-num {
		width: 5rem;
	}
	.w-diff {
		width: 6rem;
	}
	/* Las cabeceras se parten en dos líneas para no ensanchar las columnas (más específico que el `nowrap` común). */
	:global(.dividendos) thead th {
		white-space: normal;
		vertical-align: bottom;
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
	.estimated {
		font-style: italic;
		color: var(--muted);
	}
	.mark {
		width: 0.95em;
		height: 0.95em;
		margin-right: 0.3em;
		vertical-align: -0.12em;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.mark.paid {
		color: var(--up-strong);
	}
	.mark.late {
		color: var(--neg);
	}
	.notes {
		color: var(--muted);
		font-size: 13px;
	}
	/* Más específico que el `nowrap` común de las celdas (`.dividendos td`). */
	tbody td.notes {
		white-space: normal;
	}
	.notes.neg {
		color: var(--neg);
	}
	.first {
		background: var(--bg);
	}
	thead .first,
	tfoot .first {
		background: var(--soft);
	}
	.moved {
		color: var(--accent);
	}
	.mobile {
		display: none;
	}
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line);
		font-variant-numeric: tabular-nums;
	}
	.cards li {
		padding: 0.4rem 0.2rem;
		border-bottom: 1px solid var(--line);
	}
	.cards .line {
		display: grid;
		grid-template-columns: 5.25rem 1fr auto;
		gap: 0.5rem;
		align-items: baseline;
	}
	.cards .sub {
		grid-template-columns: 1fr auto auto;
		gap: 0.75rem;
		font-size: 12px;
		color: var(--muted);
	}
	.cards .amount {
		text-align: right;
	}
	.cards .note {
		font-size: 12px;
		color: var(--muted);
	}
	.cards .note.neg {
		color: var(--neg);
	}
	@media (max-width: 700px) {
		.desktop {
			display: none;
		}
		.mobile {
			display: block;
		}
	}
</style>
