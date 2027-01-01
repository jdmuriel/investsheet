<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { dateTime } from '#lib/format.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	/** Menú desplegado en el móvil, donde se pliega tras el botón de tres rayas. Se cierra al cambiar de pantalla. */
	let menuOpen = $state(false);
	afterNavigate(() => (menuOpen = false));

	// Al cambiar de cartera se sigue en la misma pantalla, salvo en la ficha de una operación, que es de la cartera anterior.
	const target = $derived(/^\/movimientos\/\d+/.test(page.url.pathname) ? '/movimientos' : page.url.pathname);
	const versionTitle = $derived(
		data.version.commit ? `Versión ${data.version.version} (${data.version.commit.slice(0, 7)})${data.version.builtAt ? `, desplegada el ${dateTime(data.version.builtAt)}` : ''}` : `Versión ${data.version.version}, servidor de desarrollo`
	);
	const kept = $derived(['periodo', 'fecha', 'anio'].filter((key) => page.url.searchParams.has(key)).map((key) => [key, page.url.searchParams.get(key)!]));
</script>

<svelte:head>
	<title>Inversión</title>
</svelte:head>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (menuOpen = false)} />

<header class="app" class:open={menuOpen}>
	<strong>Inversión</strong>
	<button type="button" class="toggle" aria-label="Menú" aria-expanded={menuOpen} aria-controls="menu" onclick={() => (menuOpen = !menuOpen)}>
		<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" /></svg>
	</button>
	<nav id="menu"><a href="/">Cartera</a> <a href="/movimientos">Movimientos</a> <a href="/dividendos?vista=proximos">Dividendos</a> <a href="/analisis">Análisis</a> <a href="/seleccion">Selección</a> <a href="/conciliacion">Conciliación</a> <a href="/ajustes">Ajustes</a></nav>
	{#if data.portfolios.length > 1}
		<form method="GET" action={target} class="portfolio">
			{#each kept as [key, value] (key)}<input type="hidden" name={key} {value} />{/each}
			<label>
				Cartera
				<select name="cartera" onchange={(e) => e.currentTarget.form?.requestSubmit()}>
					{#each data.portfolios as p (p.id)}
						<option value={p.id} selected={p.id === data.portfolioId}>{p.name}</option>
					{/each}
				</select>
			</label>
		</form>
	{:else if data.portfolios.length === 1}
		<span class="portfolio">{data.portfolios[0].name}</span>
	{/if}
	<span class="version" title={versionTitle}>v{data.version.version}</span>
	<form method="POST" action="/auth/logout" class="logout"><button>Salir</button></form>
</header>
<main>{@render children()}</main>

<style>
	:global(:root) {
		--bg: #fff;
		--fg: #1c2024;
		--muted: #60646c;
		--line: #e0e3e8;
		--soft: #f4f6f8;
		--accent: #0b6bcb;
		--neg: #c62828;
		/* Subidas y bajadas: claro para lo reseñable, oscuro para lo grande. */
		--up-fg: #1d6b34;
		--up-soft: #dcf2e2;
		--up-strong: #2e7d32;
		--down-fg: #a3221a;
		--down-soft: #fde2df;
		--down-strong: #c62828;
		--on-strong: #fff;
		/* Compras marcadas en los gráficos de evolución. */
		--buy: #8a4fd0;
		color-scheme: light dark;
	}
	@media (prefers-color-scheme: dark) {
		:global(:root) {
			--bg: #111418;
			--fg: #e6e8eb;
			--muted: #9aa1ab;
			--line: #2a2f37;
			--soft: #1a1e24;
			--accent: #6cb2ff;
			--neg: #ff8a80;
			--up-fg: #8fdca5;
			--up-soft: #17331f;
			--up-strong: #23753a;
			--down-fg: #ffb4ab;
			--down-soft: #42201d;
			--down-strong: #b3261e;
			--buy: #c6a2ff;
		}
	}
	:global(body) {
		margin: 0;
		background: var(--bg);
		color: var(--fg);
		font: 14px/1.4 system-ui, sans-serif;
	}
	:global(a) {
		color: var(--accent);
	}
	header.app {
		display: flex;
		gap: 0.4rem 1.5rem;
		flex-wrap: wrap;
		align-items: baseline;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--line);
	}
	nav {
		display: flex;
		gap: 0.2rem 1rem;
		flex: 1;
		flex-wrap: wrap;
	}
	.portfolio label {
		display: flex;
		gap: 0.4rem;
		align-items: baseline;
		font-size: 12px;
		color: var(--muted);
	}
	.portfolio select {
		font: inherit;
		font-weight: 600;
		padding: 0.15rem 0.3rem;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--bg);
		color: var(--fg);
	}
	.version {
		font-size: 12px;
		color: var(--muted);
	}
	header.app button {
		font: inherit;
		background: none;
		border: 1px solid var(--line);
		border-radius: 4px;
		color: var(--muted);
		cursor: pointer;
	}
	main {
		padding: 1rem;
	}
	.toggle {
		display: none;
	}
	/* En el móvil: nombre, cartera y botón de tres rayas en una línea; el resto, plegado debajo. */
	@media (max-width: 700px) {
		header.app {
			align-items: center;
			gap: 0.5rem 0.75rem;
		}
		header.app .portfolio {
			order: 1;
			margin-left: auto;
		}
		header.app .toggle {
			order: 2;
			display: grid;
			place-items: center;
			padding: 0.3rem;
			color: var(--fg);
		}
		.toggle svg {
			width: 1.25rem;
			height: 1.25rem;
			fill: none;
			stroke: currentColor;
			stroke-width: 2;
			stroke-linecap: round;
		}
		nav,
		.version,
		.logout {
			display: none;
		}
		header.app.open nav {
			order: 3;
			display: flex;
			flex-direction: column;
			flex-basis: 100%;
			gap: 0;
		}
		nav a {
			padding: 0.55rem 0.2rem;
			border-top: 1px solid var(--line);
			font-size: 16px;
		}
		header.app.open .version {
			order: 4;
			display: block;
		}
		header.app.open .logout {
			order: 5;
			display: block;
			margin-left: auto;
		}
	}
</style>
