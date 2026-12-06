<!--
	Campo de fecha que se teclea siempre como año-mes-día (2026-12-06), sea cual sea el idioma del navegador, con un
	botón para elegirla en el calendario del navegador. Se envía con el formulario igual que un campo de fecha normal.
	Funciones de apoyo en date-input.ts.
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { dateProblem, isIsoDate, normalizeIsoDate, typingIsoDate } from '#lib/date-input.ts';

	interface Props extends Omit<HTMLInputAttributes, 'type' | 'value' | 'min' | 'max'> {
		value?: string | null;
		min?: string | null;
		max?: string | null;
	}
	let { value = $bindable(''), min, max, oninput, onchange, ...rest }: Props = $props();

	let input: HTMLInputElement;
	let picker: HTMLInputElement;

	// El navegador no deja enviar el formulario con una fecha que no existe o fuera de los límites.
	$effect(() => {
		input.setCustomValidity(dateProblem(value ?? '', min, max));
	});

	function handleInput(e: Event & { currentTarget: EventTarget & HTMLInputElement }) {
		const el = e.currentTarget;
		const typing = (e as unknown as InputEvent).inputType === 'insertText' && el.selectionStart === el.value.length;
		if (typing) {
			const v = typingIsoDate(el.value);
			if (v !== el.value) el.value = v;
		}
		value = el.value;
		oninput?.(e);
	}

	function handleChange(e: Event & { currentTarget: EventTarget & HTMLInputElement }) {
		const el = e.currentTarget;
		const v = normalizeIsoDate(el.value);
		if (v !== el.value) el.value = v;
		value = v;
		input.setCustomValidity(dateProblem(v, min, max));
		onchange?.(e);
	}

	function openPicker() {
		try {
			picker.showPicker();
		} catch {
			picker.focus();
			picker.click();
		}
	}

	/** Lo elegido en el calendario pasa al campo como si se hubiera tecleado. */
	function fromPicker() {
		if (!picker.value) return;
		input.value = picker.value;
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.dispatchEvent(new Event('change', { bubbles: true }));
	}
</script>

<span class="date-input">
	<input
		{...rest}
		bind:this={input}
		type="text"
		value={value ?? ''}
		inputmode="numeric"
		autocomplete="off"
		spellcheck="false"
		maxlength="10"
		placeholder="aaaa-mm-dd"
		title={rest.title ?? 'Año-mes-día, por ejemplo 2026-01-31'}
		oninput={handleInput}
		onchange={handleChange}
	/>
	<button type="button" class="pick" onclick={openPicker} disabled={rest.disabled} aria-label="Elegir en el calendario" title="Elegir en el calendario">
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"
			><rect x="1.5" y="2.5" width="13" height="12" rx="1.5" fill="none" stroke="currentColor" /><path d="M1.5 6h13M5 1v3M11 1v3" stroke="currentColor" fill="none" /></svg
		>
	</button>
	<input bind:this={picker} class="picker" type="date" tabindex="-1" aria-hidden="true" value={isIsoDate(value ?? '') ? value : ''} min={min ?? undefined} max={max ?? undefined} onchange={fromPicker} />
</span>

<style>
	.date-input {
		position: relative;
		display: inline-flex;
		align-items: stretch;
		gap: 0.25rem;
		max-width: 100%;
	}
	input[type='text'] {
		font: inherit;
		font-variant-numeric: tabular-nums;
		padding: 0.3rem 0.45rem;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--bg);
		color: var(--fg);
		width: 7.5em;
		min-width: 0;
		box-sizing: content-box;
	}
	input[type='text']:invalid:not(:focus):not(:placeholder-shown) {
		border-color: var(--neg);
	}
	.pick {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0 0.4rem;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--bg);
		color: var(--muted);
		cursor: pointer;
	}
	.pick:hover:not(:disabled) {
		color: var(--fg);
	}
	/* El campo de fecha del navegador solo sirve para abrir su calendario: invisible, bajo el campo de texto. */
	.picker {
		position: absolute;
		left: 0;
		bottom: 0;
		width: 1px;
		height: 1px;
		padding: 0;
		border: 0;
		opacity: 0;
		pointer-events: none;
	}
</style>
