<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { date } from '#lib/format.ts';
	import { readPage } from '#lib/page-data.ts';
	import Dialog from './Dialog.svelte';
	import OperationEditor from './OperationEditor.svelte';

	// Edición de un movimiento en ventana emergente, con los datos de su página (`/movimientos/[id]`).
	interface Props {
		id: number;
		onclose: () => void;
		/** Tras guardar (con el id guardado) o borrar; la pantalla de debajo debe recargarse. */
		ondone: (what: 'saved' | 'deleted', id: number) => void;
		/** «Duplicar con la fecha de hoy» en la ventana de alta, con los parámetros de `/movimientos/nuevo`; sin él, se va a su página. */
		onduplicate?: (search: string) => void;
	}
	let { id: initialId, onclose, ondone, onduplicate }: Props = $props();
	// svelte-ignore state_referenced_locally
	let id = $state(initialId);

	let loaded = $state<Record<string, any> | null>(null);
	let problem = $state<string | null>(null);
	async function load() {
		const r = await readPage(`/movimientos/${id}`, 'No se ha podido cargar el movimiento.');
		if ('data' in r) loaded = r.data;
		else problem = r.error;
	}
	function duplicate(e: MouseEvent) {
		if (!onduplicate || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		onduplicate(new URL((e.currentTarget as HTMLAnchorElement).href).search);
	}
	$effect(() => {
		void id;
		load();
	});
</script>

<Dialog title={loaded ? `Editar movimiento · ${date(loaded.record.date)}` : 'Editar movimiento'} {onclose} wide>
	{#if problem}
		<p class="neg">{problem}</p>
	{:else if loaded}
		{#if loaded.record.supported}
			<p class="links"><a href="/movimientos/nuevo?cartera={loaded.portfolioId}&copiar={loaded.record.id}" onclick={duplicate}>Duplicar con la fecha de hoy</a> <a href="/movimientos/{loaded.record.id}">Abrir en su página</a></p>
		{/if}
		{#key loaded.record.id}
			<OperationEditor
				data={loaded}
				ondone={(what) => ondone(what, loaded!.record.id)}
				onrefresh={async () => {
					await Promise.all([load(), invalidateAll()]);
				}}
				onopen={(other) => ((loaded = null), (id = other))}
				focus
			/>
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
