<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { date, eur } from '#lib/format.ts';
	import OperationForm from './OperationForm.svelte';

	// Alta de un movimiento: aviso del último guardado, de la copia y formulario. Lo usan `/movimientos/nuevo` y `NewOperationDialog`.
	interface Props {
		/** Datos de la carga de `/movimientos/nuevo`. */
		data: Record<string, any>;
		/** Respuesta de un envío rechazado. */
		rejected?: { errors: string[]; warnings: string[]; raw?: Record<string, string> } | null;
		/** En ventana emergente: envío sin recargar la página. */
		submit?: SubmitFunction;
		/** Al abrirse, el foco va al primer campo que falta, para seguir solo con el teclado. */
		focus?: boolean;
	}
	let { data, rejected = null, submit, focus = false }: Props = $props();

	let box: HTMLDivElement | undefined = $state();
	$effect(() => {
		if (!focus || !box) return;
		// Tras «Guardar y añadir otra» quedan tipo, cuenta y fecha: se sigue por el valor.
		const target = data.saved ? (box.querySelector('select[name=security]') ?? box.querySelector('select[name=account]')) : box.querySelector('select[name=type]');
		(target as HTMLElement | null)?.focus();
	});
</script>

<div bind:this={box}>
	{#if data.saved && !rejected}
		<p class="saved">
			Guardado: <a href="/movimientos/{data.saved.id}">{data.saved.description}</a>.
			{#each data.accounts.filter((a: { id: number }) => data.saved?.accountIds.includes(a.id)) as a (a.id)}
				Saldo de {a.name}: {eur(data.balances[a.id])} {a.currency}.
			{/each}
		</p>
	{/if}

	{#if data.copied}
		<p class="saved">Copia de «{data.copied.description}» del {date(data.copied.date)}, con la fecha de hoy. Revisa los campos antes de guardar.</p>
	{/if}

	{#key `${data.saved?.id}-${data.copied?.id}`}
		<OperationForm
			accounts={data.accounts}
			securities={data.securities}
			holdings={data.holdings}
			balances={data.balances}
			schedules={data.schedules}
			initial={data.initial}
			{rejected}
			action="/movimientos/nuevo?cartera={data.portfolioId}"
			allowAnother
			duplicate={data.copied != null}
			{submit}
		/>
	{/key}
</div>

<style>
	.saved {
		padding: 0.5rem 0.8rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--soft);
		max-width: 46rem;
		box-sizing: border-box;
		margin-top: 0;
	}
</style>
