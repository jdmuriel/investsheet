<script lang="ts">
	import { page } from '$app/state';
	import type { Attachment } from 'svelte/attachments';
	import { MONTH_NAMES, MONTH_SHORT } from '#lib/engine/dividends.ts';
	import type { GrowthRow, GrowthStep } from '#lib/engine/growth.ts';
	import { eur, num, pct, price, rate, symbol } from '#lib/format.ts';
	import { link } from './link.ts';
	import type { PageData } from './$types';

	/**
	 * Solapa «Análisis crecimiento»: lo cobrado en un año completo frente al anterior, en total y valor a valor, repartido
	 * entre orgánico (dividendo por acción), compras y ventas del año, compras y ventas del año anterior y tipo de cambio
	 * (RF-40, solapa `Crecimiento div` de la hoja). Cálculo en `#lib/engine/growth.ts`. Al pasar el ratón por una cifra
	 * (o al tocarla en el móvil) se explica de dónde sale.
	 */
	let { data }: { data: Extract<PageData, { tab: 'crecimiento' }> } = $props();
	const g = $derived(data.growth);
	const year = $derived(data.year);
	const prev = $derived(data.year - 1);
	const signed = (v: number) => (v ? `${v > 0 ? '+' : ''}${eur(v)}` : '');
	const signedEur = (v: number) => `${v > 0 ? '+' : ''}${eur(v)} €`;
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
				return `sin cobro en ${year}`;
			case 'sin-datos':
				return 'faltan acciones o dividendo por acción: sin reparto';
		}
		if (r.base && r.current && r.base.payments !== r.current.payments) return `${r.current.payments} ${r.current.payments === 1 ? 'cobro' : 'cobros'}, por ${r.base.payments} en ${prev}`;
		return '';
	}

	// --- Explicaciones ---------------------------------------------------------------------------------------------

	type Column = 'ticker' | 'dpsBase' | 'base' | 'dpsCurrent' | 'dps' | 'current' | 'diff' | 'organic' | 'purchases' | 'carry' | 'fx' | 'unexplained';
	const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
	const acc = (q: number) => `${num(Math.round(q * 10000) / 10000)} acc.`;
	const measureWord = $derived(data.measure === 'neto' ? 'neto' : 'bruto');

	/** Nombre del cobro: el mes, o los dos meses si se ha movido, o el mes con el año si no tiene pareja. */
	function when(s: GrowthStep): string {
		if (s.monthOld != null && s.monthNow != null) return s.monthOld === s.monthNow ? MONTH_SHORT[s.monthNow - 1] : `${MONTH_SHORT[s.monthOld - 1]} ${prev} → ${MONTH_SHORT[s.monthNow - 1]} ${year}`;
		return s.monthNow != null ? `${MONTH_SHORT[s.monthNow - 1]} ${year}` : `${MONTH_SHORT[s.monthOld! - 1]} ${prev}`;
	}
	/** Acciones de antes y de después con que se calcula el efecto de las acciones, y las del 1 de enero entre ellas. */
	function quantities(s: GrowthStep, start: number): { q0: number; q1: number; mid: number } {
		const q0 = s.old ? s.old.shares : clamp(s.heldOther ?? 0, 0, s.now!.shares);
		const q1 = s.now ? s.now.shares : clamp(s.heldOther ?? 0, 0, s.old!.shares);
		return { q0, q1, mid: clamp(start, Math.min(q0, q1), Math.max(q0, q1)) };
	}
	const perShare = (cents: number) => price(cents / 100, 'EUR');
	/** Aviso de los importes en divisa o en neto, que no salen de multiplicar tal cual. */
	function basis(r: GrowthRow): string[] {
		const out: string[] = [];
		if (r.currency !== 'EUR') out.push(`Importes en € al cambio medio ${r.currency}/EUR de ${prev}${r.fxBase ? ` (${rate(r.fxBase)})` : ''}.`);
		if (data.measure === 'neto') out.push('En neto: tras retenciones, que también entran en el orgánico si cambian.');
		return out;
	}
	function rounding(r: GrowthRow, key: 'organic' | 'purchases' | 'carry'): string[] {
		const d = r[key] - r.steps.reduce((a, s) => a + s[key], 0);
		return d ? [`Redondeo: ${signedEur(d)}`] : [];
	}
	function paid(r: GrowthRow, which: 'old' | 'now'): string[] {
		const y = which === 'old' ? prev : year;
		if (!r.steps.length) return [`Cobrado en ${y} (${measureWord}): ${eur((which === 'old' ? r.base : r.current)?.amount ?? 0)} €.`, 'Faltan acciones o dividendo por acción de algún cobro.'];
		const exact = r.currency === 'EUR' && data.measure === 'bruto';
		const lines = r.steps.flatMap((s) => {
			const p = s[which];
			const m = which === 'old' ? s.monthOld : s.monthNow;
			return p && m ? [`${MONTH_SHORT[m - 1]}: ${acc(p.shares)} × ${price(p.dps, r.currency)} ${exact ? '=' : '→'} ${eur(p.amount)} €`] : [];
		});
		const side = which === 'old' ? r.base : r.current;
		return [`Cobrado en ${y} (${measureWord}), cobro a cobro:`, ...lines, `Total: ${eur(side?.amount ?? 0)} €`, ...(exact ? [] : [r.currency !== 'EUR' ? 'En €, al cambio de cada cobro.' : 'En neto, tras retenciones.'])];
	}
	function dpsSum(r: GrowthRow, which: 'old' | 'now'): string[] {
		const y = which === 'old' ? prev : year;
		const side = which === 'old' ? r.base : r.current;
		if (!r.steps.length || !side) return ['Faltan datos.'];
		const parts = r.steps.flatMap((s) => {
			const p = s[which];
			const m = which === 'old' ? s.monthOld : s.monthNow;
			return p && m ? [`${MONTH_SHORT[m - 1]} ${price(p.dps)}`] : [];
		});
		return [`Suma de lo cobrado por acción en ${y}:`, `${parts.join(' + ')} = ${price(side.dps, r.currency)}`, 'Ajustado por splits. Si solo se tuvo parte del año, es solo lo de esos cobros.'];
	}

	function explain(r: GrowthRow, col: Column): string[] {
		switch (col) {
			case 'ticker':
				return [`Acciones a 31/12/${prev}: ${num(r.sharesBase)}`, `Acciones a 31/12/${year}: ${num(r.sharesEnd)}`, `Cobros en ${prev}: ${r.base?.payments ?? 0}; en ${year}: ${r.current?.payments ?? 0}`];
			case 'base':
				return paid(r, 'old');
			case 'current':
				return paid(r, 'now');
			case 'dpsBase':
				return dpsSum(r, 'old');
			case 'dpsCurrent':
				return dpsSum(r, 'now');
			case 'dps': {
				const pairs = r.steps.filter((s) => s.old && s.now);
				if (!pairs.length) return [`Ningún cobro de ${year} tiene pareja en ${prev}: no hay variación que medir.`];
				const d0 = pairs.reduce((a, s) => a + s.old!.dps, 0);
				const d1 = pairs.reduce((a, s) => a + s.now!.dps, 0);
				return [`Dividendo por acción de los cobros con pareja en los dos años:`, ...pairs.map((s) => `${when(s)}: ${price(s.old!.dps)} → ${price(s.now!.dps)}`), `Suma: ${price(d0, r.currency)} → ${price(d1, r.currency)} = ${share(d1 / d0 - 1, 1) || '0,0 %'}`];
			}
			case 'diff': {
				const parts = [`orgánico ${signedEur(r.organic)}`, `compras y ventas de ${year} ${signedEur(r.purchases)}`, `compras y ventas de ${prev} ${signedEur(r.carry)}`, `cambio ${signedEur(r.fx)}`];
				if (r.unexplained) parts.push(`sin repartir ${signedEur(r.unexplained)}`);
				return [`Cobrado en ${year} ${eur(r.current?.amount ?? 0)} € − cobrado en ${prev} ${eur(r.base?.amount ?? 0)} € = ${signedEur(r.diff)}`, 'Se reparte en:', ...parts];
			}
			case 'organic': {
				if (!r.steps.length) return ['Sin reparto: faltan datos.'];
				const lines = r.steps
					.filter((s) => s.organic)
					.map((s) => {
						if (s.old && s.now) {
							const q = Math.min(s.old.shares, s.now.shares);
							const local = r.currency === 'EUR' ? '' : `${price(q * (s.now.dps - s.old.dps), r.currency)} → `;
							return `${when(s)}: ${acc(q)} × (${price(s.now.dps)} − ${price(s.old.dps)}) ${r.currency === 'EUR' ? '€' : symbol(r.currency)} = ${local}${signedEur(s.organic)}`;
						}
						if (s.now) return `${when(s)}: sin cobro en ${prev}, teniendo ${acc(clamp(s.heldOther ?? 0, 0, s.now.shares))} en ${MONTH_NAMES[s.monthNow! - 1]} de ${prev}: ${signedEur(s.organic)}`;
						return `${when(s)}: sin cobro en ${year}, teniendo ${acc(clamp(s.heldOther ?? 0, 0, s.old!.shares))} en ${MONTH_NAMES[s.monthOld! - 1]} de ${year}: ${signedEur(s.organic)}`;
					});
				if (!lines.length && !rounding(r, 'organic').length) return ['El dividendo por acción no ha cambiado en ningún cobro.'];
				return ['Variación del dividendo por acción sobre las acciones que cobraron los dos años, cobro a cobro (un cobro sin pareja teniendo las acciones cuenta entero):', ...lines, ...rounding(r, 'organic'), ...basis(r)];
			}
			case 'purchases':
			case 'carry': {
				if (!r.steps.length) return ['Sin reparto: faltan datos.'];
				const key = col;
				const lines = r.steps
					.filter((s) => s[key])
					.map((s) => {
						const { q0, q1, mid } = quantities(s, r.sharesBase);
						const [from, to] = key === 'carry' ? [q0, mid] : [mid, q1];
						const d = to - from;
						const lone = s.old && s.now ? '' : ` (sin cobro en ${s.now ? prev : year})`;
						return `${when(s)}${lone}: de ${acc(from)} a ${acc(to)}: ${d > 0 ? '+' : '-'}${num(Math.round(Math.abs(d) * 10000) / 10000)} × ${perShare(s.value)} = ${signedEur(s[key])}`;
					});
				const head =
					key === 'carry'
						? `Acciones compradas o vendidas en ${prev}, que en ${year} cobran (o dejan de cobrar) el año entero: de las que cobraron en cada cobro de ${prev} a las ${num(r.sharesBase)} del 1 de enero.`
						: `Acciones compradas o vendidas en ${year}: de las ${num(r.sharesBase)} del 1 de enero a las de cada cobro.`;
				if (!lines.length && !rounding(r, key).length) return [head, 'Sin efecto en este valor.'];
				return [head, ...lines, ...rounding(r, key), `Cada acción se valora con el dividendo de ${year} (el de ${prev} si se reducen).`, ...basis(r)];
			}
			case 'fx':
				if (r.currency === 'EUR') return ['Valor en euros: sin efecto del tipo de cambio.'];
				if (r.fxBase == null || r.fxCurrent == null || r.atOldRate == null) return [`Sin cobros en los dos años no se compara el cambio: lo cobrado va entero a las demás partes.`];
				return [`Cambio medio ${r.currency}/EUR de los cobros: ${prev} ${rate(r.fxBase)}; ${year} ${rate(r.fxCurrent)}.`, `Lo cobrado en ${year}, ${eur(r.current?.amount ?? 0)} €, al cambio de ${prev} serían ${eur(r.atOldRate)} €.`, `Diferencia: ${signedEur(r.fx)}`];
			case 'unexplained':
				return ['Falta el nº de acciones o el dividendo por acción de algún cobro, o cambia la moneda: la diferencia no se reparte.'];
		}
	}
	/** Explicación de las tarjetas del resumen. */
	const CARDS: Record<string, () => string[]> = {
		organic: () => ['Lo que cambia el dividendo por acción que paga la empresa, sobre las acciones que cobraron los dos años.', 'Incluye cobros nuevos, extraordinarios, suspendidos o recortados teniendo las acciones.'],
		purchases: () => [`Lo que aportan las acciones compradas en ${year}, o quitan las vendidas, desde las del 1 de enero.`],
		carry: () => [`Lo que aportan las acciones compradas en ${prev} (o quitan las vendidas), que en ${year} cobran todo el año: de las que cobraron cada cobro de ${prev} a las del 1 de enero.`],
		fx: () => [`Efecto del tipo de cambio: lo cobrado en ${year} frente a lo que sería con el cambio medio de ${prev}.`],
		diff: () => ['Orgánico + compras y ventas de los dos años + tipo de cambio = diferencia exacta.']
	};

	// Ventana emergente propia: la del navegador (`title`) recorta los textos largos.
	let tip = $state<{ lines: string[]; left: number; top: number | null; bottom: number | null; owner: HTMLElement } | null>(null);
	let pointer = 'mouse';
	function open(node: HTMLElement, lines: string[]) {
		const r = node.getBoundingClientRect();
		const width = Math.min(480, innerWidth - 16);
		const below = r.bottom + 240 < innerHeight;
		tip = { lines, left: clamp(r.left, 8, innerWidth - width - 8), top: below ? r.bottom + 4 : null, bottom: below ? null : innerHeight - r.top + 4, owner: node };
	}
	const close = () => (tip = null);
	/** Enlaza un elemento con su explicación: al pasar el ratón, o al tocarlo en una pantalla táctil. */
	const explained =
		(lines: () => string[]): Attachment<HTMLElement> =>
		(node) => {
			const down = (ev: PointerEvent) => (pointer = ev.pointerType);
			const enter = (ev: PointerEvent) => ev.pointerType === 'mouse' && open(node, lines());
			const leave = (ev: PointerEvent) => ev.pointerType === 'mouse' && close();
			const click = (ev: MouseEvent) => {
				if (pointer === 'mouse') return;
				if ((ev.target as HTMLElement).closest('a')) return;
				if (tip?.owner === node) close();
				else open(node, lines());
			};
			node.addEventListener('pointerdown', down);
			node.addEventListener('pointerenter', enter);
			node.addEventListener('pointerleave', leave);
			node.addEventListener('click', click);
			return () => {
				node.removeEventListener('pointerdown', down);
				node.removeEventListener('pointerenter', enter);
				node.removeEventListener('pointerleave', leave);
				node.removeEventListener('click', click);
				if (tip?.owner === node) close();
			};
		};
	const cell = (r: GrowthRow, col: Column) => explained(() => explain(r, col));
	function outside(ev: PointerEvent) {
		if (tip && !tip.owner.contains(ev.target as Node)) close();
	}
</script>

<svelte:window onscroll={close} onkeydown={(ev) => ev.key === 'Escape' && close()} onpointerdown={outside} />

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
			<span class="muted">Cobrado en {year}</span>
			<strong>{eur(g.total)} €</strong>
			<span class="muted">{prev}: {eur(g.baseTotal)} €</span>
		</div>
		<div class="help" {@attach explained(CARDS.diff)}>
			<span class="muted">Diferencia</span>
			<strong class:neg={g.diff < 0}>{signed(g.diff) || '0,00'} €</strong>
			<span class:neg={g.diff < 0}>{share(g.diff, g.baseTotal)}</span>
		</div>
		<div class="main help" {@attach explained(CARDS.organic)}>
			<span class="muted">Orgánico</span>
			<strong class:neg={g.organic < 0}>{signed(g.organic) || '0,00'} €</strong>
			<span class:neg={g.organic < 0}>{share(g.organic, g.baseTotal)}</span>
		</div>
		<div class="help" {@attach explained(CARDS.purchases)}>
			<span class="muted">Compras y ventas de {year}</span>
			<strong class:neg={g.purchases < 0}>{signed(g.purchases) || '0,00'} €</strong>
			<span class:neg={g.purchases < 0}>{share(g.purchases, g.baseTotal)}</span>
		</div>
		<div class="help" {@attach explained(CARDS.carry)}>
			<span class="muted">Compras y ventas de {prev}</span>
			<strong class:neg={g.carry < 0}>{signed(g.carry) || '0,00'} €</strong>
			<span class:neg={g.carry < 0}>{share(g.carry, g.baseTotal)}</span>
		</div>
		<div class="help" {@attach explained(CARDS.fx)}>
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

	<h2>Valor a valor</h2>
	<div class="scroll" onscroll={close}>
		<table>
			<thead>
				<tr>
					<th class="l first" rowspan="2"><button type="button" onclick={() => sortBy('ticker')}>Valor{arrow('ticker')}</button></th>
					<th colspan="2" class="group dps-span">{prev}</th>
					<th colspan="3" class="group dps-span">{year}</th>
					<th class="group dps-narrow">{prev}</th>
					<th colspan="2" class="group dps-narrow">{year}</th>
					<th colspan={showUnexplained ? 6 : 5} class="group">Diferencia</th>
					<th class="l" rowspan="2">Nota</th>
				</tr>
				<tr>
					<th class="dps">Por acción</th>
					<th><button type="button" onclick={() => sortBy('base')}>Cobrado{arrow('base')}</button></th>
					<th class="sep dps">Por acción</th>
					<th><button type="button" onclick={() => sortBy('dps')}>Var.{arrow('dps')}</button></th>
					<th><button type="button" onclick={() => sortBy('current')}>Cobrado{arrow('current')}</button></th>
					<th class="sep"><button type="button" onclick={() => sortBy('diff')}>Total{arrow('diff')}</button></th>
					<th><button type="button" onclick={() => sortBy('organic')}>Orgánico{arrow('organic')}</button></th>
					<th><button type="button" onclick={() => sortBy('purchases')}>Compras y<br />ventas {year}{arrow('purchases')}</button></th>
					<th><button type="button" onclick={() => sortBy('carry')}>Compras y<br />ventas {prev}{arrow('carry')}</button></th>
					<th><button type="button" onclick={() => sortBy('fx')}>Cambio{arrow('fx')}</button></th>
					{#if showUnexplained}<th>Sin repartir</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each rows as r (`${data.year}-${data.measure}-${r.securityId}`)}
					<tr>
						<td class="l first help" {@attach cell(r, 'ticker')}><a href={link(page.url, { vista: 'historial', ver: 'valor', valor: r.securityId, anio: null })}>{r.ticker}</a></td>
						<td class="dps help" {@attach cell(r, 'dpsBase')}>{r.base ? price(r.base.dps, r.currency) : ''}</td>
						<td class="help" {@attach cell(r, 'base')}>{r.base ? eur(r.base.amount) : ''}</td>
						<td class="sep dps help" {@attach cell(r, 'dpsCurrent')}>{r.current ? price(r.current.dps, r.currency) : ''}</td>
						<td class="help" class:neg={(r.dpsChange ?? 0) < -0.0005} {@attach cell(r, 'dps')}>{r.dpsChange == null ? '' : share(r.dpsChange, 1)}</td>
						<td class="help" {@attach cell(r, 'current')}>{r.current ? eur(r.current.amount) : ''}</td>
						<td class="sep help" class:neg={r.diff < 0} {@attach cell(r, 'diff')}>{signed(r.diff)}</td>
						<td class="help" class:neg={r.organic < 0} {@attach cell(r, 'organic')}>{signed(r.organic)}</td>
						<td class="help" class:neg={r.purchases < 0} {@attach cell(r, 'purchases')}>{signed(r.purchases)}</td>
						<td class="help" class:neg={r.carry < 0} {@attach cell(r, 'carry')}>{signed(r.carry)}</td>
						<td class="help" class:neg={r.fx < 0} {@attach cell(r, 'fx')}>{signed(r.fx)}</td>
						{#if showUnexplained}<td class="help" {@attach cell(r, 'unexplained')}>{signed(r.unexplained)}</td>{/if}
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
	<p class="muted small">Pasa el ratón por una cifra (o tócala en el móvil) para ver de dónde sale.</p>

	<h2>Todos los años</h2>
	<div class="scroll narrow-table">
		<table>
			<thead>
				<tr>
					<th class="l">Año</th>
					<th>Cobrado</th>
					<th>Diferencia</th>
					<th>Orgánico</th>
					<th>Compras y ventas<br />del año</th>
					<th>Compras y ventas<br />del año anterior</th>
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
		<strong>compras y ventas de {year}</strong>, lo que aportan las acciones compradas (o quitan las vendidas) este año; <strong>compras y ventas de {prev}</strong>, lo que aporta cobrar el año completo lo comprado o vendido en {prev}; <strong>cambio</strong>, el efecto del tipo de cambio frente al cambio medio de {prev}. Las cuatro partes suman la diferencia.
		{#if data.measure === 'neto'}En neto, un cambio de retención cuenta como orgánico.{/if}
	</p>
{/if}

{#if tip}
	<div class="tip" role="tooltip" style:left="{tip.left}px" style:top={tip.top == null ? null : `${tip.top}px`} style:bottom={tip.bottom == null ? null : `${tip.bottom}px`}>
		{#each tip.lines as line, i (i)}<div>{line}</div>{/each}
	</div>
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
	.help {
		cursor: help;
	}
	.narrow {
		max-width: 60rem;
	}
	.small {
		font-size: 13px;
		margin: 0.3rem 0 0;
	}
	.narrow-table {
		max-width: 56rem;
	}
	th button {
		font: inherit;
		color: inherit;
		background: none;
		border: none;
		padding: 0;
		cursor: pointer;
		text-align: inherit;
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
	.tip {
		position: fixed;
		z-index: 50;
		max-width: min(30rem, calc(100vw - 16px));
		padding: 0.5rem 0.7rem;
		background: var(--bg);
		color: var(--fg);
		border: 1px solid var(--line);
		border-radius: 6px;
		box-shadow: 0 4px 14px rgb(0 0 0 / 0.18);
		font-size: 13px;
		line-height: 1.45;
		font-variant-numeric: tabular-nums;
		pointer-events: none;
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
