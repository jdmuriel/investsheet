<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { readPage } from '#lib/page-data.ts';
	import Dialog from './Dialog.svelte';
	import OperationCreator from './OperationCreator.svelte';

	// Alta de movimientos en ventana emergente, con los datos de `/movimientos/nuevo`. «Guardar y añadir otra»
	// deja la ventana abierta con tipo, cuenta y fecha, para anotar varios seguidos solo con el teclado.
	interface Props {
		/** Parámetros de `/movimientos/nuevo` (cartera y, si se duplica, `copiar`). */
		search: string;
		onclose: () => void;
		/** Tras cada guardado: la pantalla de debajo debe recargarse. `last` si la ventana se cierra con él. */
		onsaved: (id: number, last: boolean) => void;
	}
	let { search, onclose, onsaved }: Props = $props();

	let loaded = $state<Record<string, any> | null>(null);
	let rejected = $state<{ errors: string[]; warnings: string[]; raw?: Record<string, string> } | null>(null);
	let problem = $state<string | null>(null);
	let query = $state('');
	async function load(next: string) {
		const r = await readPage(`/movimientos/nuevo?${next}`, 'No se ha podido abrir el formulario.');
		if ('data' in r) ((loaded = r.data), (rejected = null), (query = next));
		else problem = r.error;
	}
	$effect(() => {
		load(search.replace(/^\?/, ''));
	});

	const submit: SubmitFunction = () =>
		async ({ result }) => {
			if (result.type === 'failure') rejected = (result.data as typeof rejected) ?? null;
			else if (result.type === 'error') rejected = { errors: [result.error.message], warnings: [] };
			else if (result.type === 'redirect') {
				const to = new URL(result.location, location.href);
				if (to.pathname === '/movimientos/nuevo') {
					onsaved(Number(to.searchParams.get('guardado')), false);
					await load(to.searchParams.toString());
				} else onsaved(Number(to.searchParams.get('op')), true);
			}
		};
</script>

<Dialog title="Nuevo movimiento" {onclose} wide>
	{#if problem}
		<p class="neg">{problem}</p>
	{:else if loaded}
		<p class="links"><a href="/movimientos/nuevo?{query}">Abrir en su página</a></p>
		{#key loaded}
			<OperationCreator data={loaded} {rejected} {submit} focus />
		{/key}
	{:else}
		<p class="muted">Cargando…</p>
	{/if}
</Dialog>

<style>
	.neg {
		color: var(--neg);
	}
	.muted {
		color: var(--muted);
	}
	.links {
		display: flex;
		gap: 1rem;
		margin: 0 0 0.6rem;
		font-size: 12px;
	}
</style>
