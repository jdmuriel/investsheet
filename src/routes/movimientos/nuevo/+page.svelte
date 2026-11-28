<script lang="ts">
	import OperationCreator from '#lib/components/OperationCreator.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<header class="page">
	<h1>Nuevo movimiento</h1>
	<a href="/movimientos?cartera={data.portfolioId}">Volver al listado</a>
</header>

<OperationCreator {data} rejected={form} />

<style>
	.page {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: baseline;
		margin-bottom: 1rem;
	}
	h1 {
		font-size: 1.2rem;
		margin: 0;
	}
</style>
