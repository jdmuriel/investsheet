<script lang="ts">
	import Compras from './Compras.svelte';
	import Ranking from './Ranking.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const TABS = [
		['ranking', 'Ranking'],
		['compras', 'Compras']
	] as const;
</script>

<div class="analisis">
	<header class="page"><h1>Análisis</h1></header>

	<nav class="tabs" aria-label="Solapas de análisis">
		{#each TABS as [key, label] (key)}
			<a href="?cartera={data.portfolioId}&vista={key}" class:on={data.tab === key} aria-current={data.tab === key ? 'page' : undefined}>{label}</a>
		{/each}
	</nav>

	{#if data.purchases}
		<Compras portfolioId={data.portfolioId} view={data.purchases} />
	{:else}
		<Ranking {data} />
	{/if}
</div>

<style>
	h1 {
		font-size: 1.3rem;
		margin: 0;
	}
	.tabs {
		display: flex;
		gap: 0.25rem;
		flex-wrap: wrap;
		border-bottom: 1px solid var(--line);
		margin: 0.75rem 0;
	}
	.tabs a {
		padding: 0.4rem 0.8rem;
		border: 1px solid transparent;
		border-bottom: none;
		border-radius: 6px 6px 0 0;
		color: var(--muted);
		text-decoration: none;
		margin-bottom: -1px;
	}
	.tabs a.on {
		color: var(--fg);
		background: var(--bg);
		border-color: var(--line);
		font-weight: 600;
	}
	/* Estilos comunes de las solapas, que son componentes aparte. */
	.analisis :global(.filters) {
		display: flex;
		gap: 0.5rem 1rem;
		align-items: end;
		flex-wrap: wrap;
		margin-bottom: 0.75rem;
	}
	.analisis :global(label) {
		display: grid;
		gap: 0.15rem;
		font-size: 12px;
		color: var(--muted);
	}
	.analisis :global(select) {
		font: inherit;
		padding: 0.25rem 0.4rem;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--bg);
		color: var(--fg);
	}
	.analisis :global(.muted) {
		color: var(--muted);
	}
	.analisis :global(.neg) {
		color: var(--neg);
	}
	.analisis :global(.warning) {
		padding: 0.4rem 0.6rem;
		border-left: 3px solid var(--neg);
		background: var(--soft);
		max-width: 60rem;
	}
</style>
