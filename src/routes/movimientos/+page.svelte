<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import NewOperationDialog from '#lib/components/NewOperationDialog.svelte';
	import OperationDialog from '#lib/components/OperationDialog.svelte';
	import { amount, date, eur, num, pct, symbol } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let search = $state('');
	let type = $state('');
	// `valor=TICKER` en la dirección: solo los movimientos de ese valor (se llega desde la cartera, con todos los años).
	const security = $derived(page.url.searchParams.get('valor')?.toUpperCase() || null);
	const withoutSecurity = $derived.by(() => {
		const u = new URL(page.url.href);
		u.searchParams.delete('valor');
		return u.pathname + u.search;
	});

	const types = $derived([...new Set(data.rows.map((r) => r.type))].sort());
	const visible = $derived(
		data.rows.filter((r) => {
			if (type && r.type !== type) return false;
			if (security && (r.ticker ?? '').toUpperCase() !== security) return false;
			if (!search) return true;
			const q = search.toLowerCase();
			return r.description.toLowerCase().includes(q) || (r.ticker ?? '').toLowerCase().includes(q) || (r.account ?? '').toLowerCase().includes(q);
		})
	);
	const current = $derived(data.years.find((y) => y.year === data.year));

	// En móvil la lista va de lo más reciente a lo más antiguo.
	const newestFirst = $derived([...visible].reverse());
	// Las columnas de acumulados quedan fijas a la derecha; cada una necesita saber cuántas tiene detrás.
	// «Capital invertido» y «Ganancias año» se pueden ocultar (cookie `acumulados`).
	// svelte-ignore state_referenced_locally
	let showTotals = $state(data.showTotals);
	function toggleTotals() {
		showTotals = !showTotals;
		document.cookie = `acumulados=${showTotals ? 1 : 0}; path=/movimientos; max-age=31536000; samesite=lax`;
	}
	const extra = $derived(showTotals ? 2 : 0);
	const accCount = $derived(extra + data.accounts.length);

	// Edición en ventana emergente; al guardar se recarga el listado (los acumulados de esa fila y las siguientes)
	// y queda resaltada la operación guardada.
	let editing = $state<number | null>(null);
	function edit(e: MouseEvent, id: number) {
		if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		editing = id;
	}
	async function edited(what: 'saved' | 'deleted', id: number) {
		editing = null;
		if (what === 'deleted') return invalidateAll();
		const url = new URL(page.url.href);
		url.searchParams.set('op', String(id));
		await goto(url.pathname + url.search, { replace: true, reset: false, refreshAll: true });
	}

	// Alta (y duplicado) en ventana emergente: tras cada guardado se recarga el listado de debajo.
	let creating = $state<string | null>(null);
	function create(e: MouseEvent) {
		if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		creating = new URL((e.currentTarget as HTMLAnchorElement).href).search;
	}
	async function created(id: number, last: boolean) {
		if (!last) return invalidateAll();
		creating = null;
		await edited('saved', id);
	}

	let ledger: HTMLDivElement | undefined = $state();
	// Abiertas o cerradas como se dejaron (cookie `metricas`, un año); sin preferencia, cerradas solo en móvil.
	// svelte-ignore state_referenced_locally
	let metricsOpen = $state(data.metricsOpen ?? true);
	const isMobile = () => window.matchMedia('(max-width: 700px)').matches;
	$effect(() => {
		if (data.metricsOpen == null && isMobile()) metricsOpen = false;
	});
	// Solo se guarda lo que hace el usuario: el cierre automático en móvil también dispara `toggle`.
	function metricsClicked() {
		const open = !metricsOpen;
		document.cookie = `metricas=${open ? 1 : 0}; path=/movimientos; max-age=31536000; samesite=lax`;
	}
	$effect(() => {
		// Al abrir (o cambiar de periodo o cartera) queda a la vista lo más reciente; tras guardar, la operación guardada.
		void data.rows;
		const saved = data.saved && document.getElementById(`${isMobile() ? 'm' : 'op'}-${data.saved.id}`);
		if (saved) saved.scrollIntoView({ block: 'center' });
		else if (ledger) ledger.scrollTop = ledger.scrollHeight;
	});
	// El cambio, con cuatro decimales como mucho en la tabla (el completo, al pasar el ratón).
	const fx = (rate: number | null) => (rate == null ? '' : num(Math.round(rate * 1e4) / 1e4));
	const signed = (cents: number) => `${cents > 0 ? '+' : ''}${eur(cents)}`;
</script>

<form method="GET" class="filters">
	<input type="hidden" name="cartera" value={data.portfolioId} />
	{#if security}<input type="hidden" name="valor" value={security} />{/if}
	<label>
		Periodo
		<select name="periodo" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
			{#each [['ultimos', 'Últimos movimientos'], ['mes', 'Mes en curso'], ['trimestre', 'Trimestre en curso'], ['actual', 'Año en curso']] as [key, label] (key)}
				<option value={key} selected={key === data.period}>{label}</option>
			{/each}
			{#each data.pastYears as y (y)}
				<option value={y} selected={String(y) === data.period}>{y}</option>
			{/each}
			<option value="todos" selected={data.period === 'todos'}>Todos</option>
		</select>
	</label>
	<label>
		Tipo
		<select bind:value={type}>
			<option value="">Todos</option>
			{#each types as t (t)}
				<option>{t}</option>
			{/each}
		</select>
	</label>
	<label class="grow">
		Buscar
		<input type="search" bind:value={search} placeholder="descripción, valor o cuenta" />
	</label>
	{#if security}<span class="chip">Valor: <strong>{security}</strong> <a href={withoutSecurity} aria-label="Quitar el filtro de valor" title="Ver todos los valores">✕</a></span>{/if}
	<span class="count">{visible.length} de {data.rows.length} movimientos</span>
	<a class="new" href="/movimientos/nuevo?cartera={data.portfolioId}" onclick={create}>Nuevo movimiento</a>
	<label class="check desktop"><input type="checkbox" checked={showTotals} onchange={toggleTotals} /> Capital invertido y ganancias del año</label>
	<a class="reconcile" href="/conciliacion?cartera={data.portfolioId}">Conciliar saldos</a>
</form>

<dl class="summary mobile">
	{#each data.summary.cash as c (c.name)}
		<div><dt>{c.name}</dt><dd class:neg={c.amount < 0}>{amount(c.amount, c.currency)}</dd></div>
	{/each}
	<div><dt>Capital invertido</dt><dd>{eur(data.summary.invested)} €</dd></div>
	<div><dt>Ganancias {data.currentYear}</dt><dd class:neg={data.summary.yearResult < 0}>{eur(data.summary.yearResult)} €</dd></div>
</dl>

{#if data.saved}
	<p class="saved">
		Guardado: {data.saved.description}.
		{#each data.saved.balances as b (b.name)}
			Saldo de {b.name} tras la operación: <strong class:neg={b.amount < 0}>{amount(b.amount, b.currency)}</strong>.
		{/each}
	</p>
{/if}

{#if data.warnings > 0}
	<p class="warning">El motor ha emitido {data.warnings} avisos al recalcular esta cartera.</p>
{/if}

<details class="metrics" bind:open={metricsOpen}>
	<summary onclick={metricsClicked}>Métricas anuales y objetivos</summary>
	{#if data.goals.rows.length}
		<div class="scroll goals">
			<table>
				<thead>
					<tr>
						<th>Objetivos de {data.goals.year}</th>
						<th>Objetivo</th>
						<th>Conseguido</th>
						<th>% conseguido</th>
						<th>Falta</th>
					</tr>
				</thead>
				<tbody>
					{#each data.goals.rows as g (g.key)}
						<!-- Va bien si lo conseguido supera la parte del año transcurrida; en los gastos, que son un tope, al revés. -->
						{@const onTrack = g.achieved == null ? null : g.ceiling ? g.achieved <= data.goals.elapsed : g.achieved >= data.goals.elapsed}
						<tr>
							<td title={data.goals.notes[g.key]}>{g.label}{g.ceiling ? ' (tope)' : ''}{#if data.goals.notes[g.key]}<span class="hint" aria-hidden="true"> ⓘ</span>{/if}</td>
							<td>{eur(g.goal)}</td>
							<td>{eur(g.actual)}</td>
							<td class:ok={onTrack === true} class:neg={onTrack === false}>{pct(g.achieved)}</td>
							<td>{eur(Math.max(0, g.goal - g.actual))}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot>
					<tr>
						<td colspan="3">Año transcurrido · <a href="/ajustes/objetivos?cartera={data.portfolioId}">cambiar objetivos</a></td>
						<td>{pct(data.goals.elapsed)}</td>
						<td></td>
					</tr>
				</tfoot>
			</table>
		</div>
	{:else}
		<p class="nogoals">Sin objetivos para {data.goals.year}: <a href="/ajustes/objetivos?cartera={data.portfolioId}">fijarlos</a>.</p>
	{/if}
	<div class="scroll">
		<table>
			<thead>
				<tr>
					<th>Año</th>
					<th>Aumento de capital</th>
					<th>Ingresos brutos</th>
					<th>Gastos</th>
					<th>Rendimiento bruto</th>
					<th>Rendimiento neto</th>
					<th>Compras netas</th>
					<th>Plusvalías realizadas</th>
				</tr>
			</thead>
			<tbody>
				{#each data.years as y (y.year)}
					<tr class:current={y === current}>
						<td>{y.year}</td>
						<td>{eur(y.capital)}</td>
						<td>{eur(y.gross)}</td>
						<td>{eur(y.fees)}</td>
						<td>{eur(y.gross - y.fees)}</td>
						<td>{eur(y.gross - y.tax - y.fees)}</td>
						<td>{eur(y.purchases)}</td>
						<td class:neg={y.realizedGain < 0}>{eur(y.realizedGain)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</details>

<div class="scroll ledger desktop" bind:this={ledger} style="--acc-count: {accCount}">
	<table>
		<thead>
			<tr>
				<th class="l" aria-label="Acciones"></th>
				<th class="l">Fecha</th>
				<th class="l">Descripción</th>
				<th class="l">Operación</th>
				<th class="l">Valor</th>
				<th>Cantidad</th>
				<th>Precio</th>
				<th class="l" title="Moneda">M.</th>
				<th>Cambio</th>
				<th class="l">Cuenta</th>
				<th>Bruto €</th>
				<th title="Impuestos €">Imp. €</th>
				<th>Gastos €</th>
				<th>Resultado €</th>
				<th>Capital ±</th>
				<th>Compra €</th>
				{#if showTotals}
					<th class="acc first" style="--acc-i: 0">Capital invertido</th>
					<th class="acc" style="--acc-i: 1">Ganancias año</th>
				{/if}
				{#each data.accounts as a, i (a.id)}
					<th class="acc" class:first={!showTotals && i === 0} style="--acc-i: {i + extra}" title={a.name}>{a.code} ({symbol(a.currency)})</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each visible as r (r.id)}
				<tr id="op-{r.id}" class:saved={r.id === data.saved?.id}>
					<td class="l actions">
						{#if r.canCopy}<a href="/movimientos/nuevo?cartera={data.portfolioId}&copiar={r.id}" onclick={create} title="Duplicar con la fecha de hoy" aria-label="Duplicar {r.description}">⧉</a>{/if}
					</td>
					<td class="l nowrap"><a href="/movimientos/{r.id}" title="Editar" onclick={(e) => edit(e, r.id)}>{date(r.date).slice(0, 6) + r.date.slice(2, 4)}</a></td>
					<td class="l desc" title={r.description}>{r.description}</td>
					<td class="l type" title={r.type}>{r.type}</td>
					<td class="l">{r.ticker ?? ''}</td>
					<td>{num(r.quantity)}</td>
					<td>{num(r.price)}</td>
					<td class="l">{symbol(r.currency)}</td>
					<td title={r.fxRate != null && r.fxRate !== 1 ? num(r.fxRate) : undefined}>{fx(r.fxRate)}</td>
					<td class="l">{r.account ?? ''}</td>
					<td>{eur(r.grossEur, true)}</td>
					<td>{eur(r.taxEur, true)}</td>
					<td>{eur(r.feesEur, true)}</td>
					<td class:neg={r.netEur < 0}>{eur(r.netEur, true)}</td>
					<td class:neg={r.capitalEur < 0}>{eur(r.capitalEur, true)}</td>
					<td class:neg={r.purchaseEur < 0}>{eur(r.purchaseEur, true)}</td>
					{#if showTotals}
						<td class="acc first" style="--acc-i: 0">{eur(r.invested)}</td>
						<td class="acc" style="--acc-i: 1" class:neg={r.yearResult < 0}>{eur(r.yearResult)}</td>
					{/if}
					{#each r.cash as c, i (i)}
						<td class="acc" class:first={!showTotals && i === 0} style="--acc-i: {i + extra}" class:neg={c < 0}>{eur(c)}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<!-- Vista reducida para móvil: lo esencial de cada movimiento, y el detalle al tocarlo. -->
<ul class="cards mobile">
	{#each newestFirst as r (r.id)}
		<li id="m-{r.id}" class:saved={r.id === data.saved?.id}>
			<details>
				<summary>
					<span class="when">{date(r.date).slice(0, 5)}<small>{r.date.slice(0, 4)}</small></span>
					<span class="what">
						<span class="desc">{r.description || r.type}</span>
						<small>{[r.type, r.ticker, r.account].filter(Boolean).join(' · ')}</small>
					</span>
					<span class="amounts">
						{#each r.moves as m (m.account)}
							<span class:neg={m.amount < 0}>{signed(m.amount)} {symbol(m.currency)}</span>
							<small>saldo {eur(m.balance)}</small>
						{:else}
							<small>sin efectivo</small>
						{/each}
					</span>
				</summary>
				<dl>
					{#if r.quantity != null}<div><dt>Cantidad</dt><dd>{num(r.quantity)}</dd></div>{/if}
					{#if r.price != null}<div><dt>Precio</dt><dd>{num(r.price)} {symbol(r.currency)}</dd></div>{/if}
					{#if r.fxRate != null && r.fxRate !== 1}<div><dt>Cambio</dt><dd>{num(r.fxRate)}</dd></div>{/if}
					{#if r.grossEur}<div><dt>Bruto</dt><dd>{eur(r.grossEur)} €</dd></div>{/if}
					{#if r.taxEur}<div><dt>Impuestos</dt><dd>{eur(r.taxEur)} €</dd></div>{/if}
					{#if r.feesEur}<div><dt>Gastos</dt><dd>{eur(r.feesEur)} €</dd></div>{/if}
					{#if r.netEur}<div><dt>Resultado</dt><dd class:neg={r.netEur < 0}>{eur(r.netEur)} €</dd></div>{/if}
					{#if r.capitalEur}<div><dt>Capital ±</dt><dd class:neg={r.capitalEur < 0}>{eur(r.capitalEur)} €</dd></div>{/if}
					{#if r.purchaseEur}<div><dt>Compra</dt><dd class:neg={r.purchaseEur < 0}>{eur(r.purchaseEur)} €</dd></div>{/if}
					<div><dt>Capital invertido</dt><dd>{eur(r.invested)} €</dd></div>
					<div><dt>Ganancias del año</dt><dd class:neg={r.yearResult < 0}>{eur(r.yearResult)} €</dd></div>
					{#each data.accounts as a, i (a.id)}
						<div><dt>{a.name}</dt><dd class:neg={r.cash[i] < 0}>{amount(r.cash[i], a.currency)}</dd></div>
					{/each}
				</dl>
				<p class="links">
					<a href="/movimientos/{r.id}" onclick={(e) => edit(e, r.id)}>Editar</a>
					{#if r.canCopy}<a href="/movimientos/nuevo?cartera={data.portfolioId}&copiar={r.id}" onclick={create}>Duplicar con la fecha de hoy</a>{/if}
				</p>
			</details>
		</li>
	{/each}
</ul>

<!-- Lo de arriba, repetido debajo para no tener que volver arriba tras desplazarse. -->
<p class="bottom">
	<span class="count">{visible.length} de {data.rows.length} movimientos</span>
	<a class="new" href="/movimientos/nuevo?cartera={data.portfolioId}" onclick={create}>Nuevo movimiento</a>
</p>

{#if creating != null}
	<NewOperationDialog search={creating} onclose={() => (creating = null)} onsaved={created} />
{/if}

{#if editing != null}
	<OperationDialog id={editing} onclose={() => (editing = null)} ondone={edited} onduplicate={(search) => ((editing = null), (creating = search))} />
{/if}

<style>
	.bottom {
		display: flex;
		gap: 1rem;
		align-items: center;
		justify-content: flex-end;
		margin: 0.5rem 0 0;
	}
	label.check {
		display: flex;
		gap: 0.3rem;
		align-items: center;
		align-self: end;
		font-size: 12px;
		color: var(--muted);
	}
	.chip {
		align-self: end;
		padding: 0.2rem 0.6rem;
		border: 1px solid var(--accent);
		border-radius: 999px;
		background: color-mix(in srgb, var(--accent) 12%, var(--bg));
	}
	.chip a {
		margin-left: 0.3rem;
		color: var(--muted);
		text-decoration: none;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1rem;
		align-items: end;
		margin-bottom: 0.75rem;
	}
	label {
		display: grid;
		gap: 0.15rem;
		font-size: 12px;
		color: var(--muted);
	}
	label.grow {
		flex: 1 1 14rem;
	}
	select,
	input {
		font: inherit;
		padding: 0.3rem 0.4rem;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--bg);
		color: var(--fg);
	}
	.count {
		color: var(--muted);
		font-size: 12px;
	}
	.warning {
		color: var(--neg);
	}
	.new {
		padding: 0.3rem 0.8rem;
		border-radius: 4px;
		background: var(--accent);
		color: var(--bg);
		font-weight: 600;
		text-decoration: none;
	}
	p.saved {
		margin: 0 0 0.75rem;
		padding: 0.5rem 0.8rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--soft);
	}
	tr.saved td {
		background: color-mix(in srgb, var(--accent) 18%, transparent);
	}
	td.actions {
		padding-right: 0;
	}
	td.actions a {
		display: inline-block;
		padding: 0 0.3rem;
		font-size: 15px;
		line-height: 1;
		color: var(--accent);
		text-decoration: none;
	}
	td a {
		color: inherit;
		text-decoration-color: var(--muted);
	}
	.metrics {
		margin-bottom: 0.75rem;
	}
	.metrics summary {
		cursor: pointer;
		color: var(--muted);
		margin-bottom: 0.3rem;
	}
	.metrics .scroll {
		max-height: 13rem;
	}
	.goals .hint {
		color: var(--muted);
		cursor: help;
	}
	.metrics .goals {
		max-height: none;
		margin-bottom: 0.5rem;
		width: fit-content;
		max-width: 100%;
	}
	.goals th:first-child,
	.goals td:first-child {
		text-align: left;
	}
	.goals tfoot td,
	.nogoals {
		color: var(--muted);
	}
	.goals tfoot a {
		color: inherit;
	}
	.nogoals {
		margin: 0 0 0.5rem;
	}
	.scroll {
		overflow: auto;
		border: 1px solid var(--line);
		border-radius: 6px;
	}
	.ledger {
		max-height: calc(100vh - 13rem);
	}
	table {
		border-collapse: collapse;
		width: 100%;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		padding: 0.25rem 0.5rem;
		text-align: right;
		white-space: nowrap;
		border-bottom: 1px solid var(--line);
	}
	th {
		position: sticky;
		top: 0;
		background: var(--soft);
		font-weight: 600;
		font-size: 12px;
		z-index: 1;
	}
	.l {
		text-align: left;
	}
	/* Letra algo más pequeña y apretada en todo el listado, para que quepan las columnas. */
	.ledger table {
		font-size: 12.5px;
		letter-spacing: -0.02em;
	}
	.ledger :is(th, td) {
		padding: 0.2rem 0.25rem;
	}
	.ledger .type {
		max-width: 6rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.desc {
		max-width: 10rem;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.acc {
		background: var(--soft);
	}
	.reconcile {
		font-size: 12px;
	}
	.mobile {
		display: none;
	}
	/* Acumulados siempre a la vista: columnas de ancho fijo pegadas al borde derecho. */
	@media (min-width: 1100px) {
		.ledger .acc {
			--acc-w: 5rem;
			position: sticky;
			right: calc(var(--acc-w) * (var(--acc-count) - 1 - var(--acc-i)));
			box-sizing: border-box;
			width: var(--acc-w);
			min-width: var(--acc-w);
			max-width: var(--acc-w);
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.ledger th.acc {
			z-index: 2;
			white-space: normal;
			vertical-align: bottom;
		}
		.ledger .acc.first {
			box-shadow: inset 1px 0 0 var(--line);
		}
		.ledger tbody tr:hover td.acc {
			background: color-mix(in srgb, var(--accent) 8%, var(--soft));
		}
		.ledger tr.saved td.acc {
			background: color-mix(in srgb, var(--accent) 18%, var(--soft));
		}
	}
	@media (max-width: 700px) {
		.desktop {
			display: none;
		}
		.mobile {
			display: block;
		}
		.count {
			flex-basis: 100%;
		}
		dl.summary {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 0.4rem 1rem;
			margin: 0 0 0.75rem;
			padding: 0.5rem 0.7rem;
			border: 1px solid var(--line);
			border-radius: 6px;
			background: var(--soft);
		}
	}
	dt {
		font-size: 12px;
		color: var(--muted);
	}
	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
	.cards {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line);
	}
	.cards li {
		border-bottom: 1px solid var(--line);
	}
	.cards li.saved {
		background: color-mix(in srgb, var(--accent) 18%, transparent);
	}
	.cards summary {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 0.6rem;
		align-items: start;
		padding: 0.5rem 0.2rem;
		cursor: pointer;
		list-style: none;
	}
	.cards summary::-webkit-details-marker {
		display: none;
	}
	.cards summary > span {
		display: grid;
		min-width: 0;
	}
	.cards small {
		font-size: 11px;
		color: var(--muted);
	}
	.cards .desc {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cards details[open] .desc {
		white-space: normal;
	}
	.cards .amounts {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.cards details dl {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.3rem 1rem;
		margin: 0;
		padding: 0.2rem 0.2rem 0.5rem;
	}
	.cards .links {
		display: flex;
		gap: 1.5rem;
		margin: 0;
		padding: 0 0.2rem 0.7rem;
	}
	.neg {
		color: var(--neg);
	}
	.ok {
		color: var(--accent);
	}
	tr.current td {
		font-weight: 600;
	}
	tbody tr:hover td {
		background: color-mix(in srgb, var(--accent) 8%, transparent);
	}
</style>
