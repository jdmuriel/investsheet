<script lang="ts">
	import { date, eur } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const STATUS: Record<string, string> = { nueva: 'Nueva', revisar: 'Revisar', incompleta: 'Falta elegir', importada: 'Ya importada', anotada: 'Ya anotada', dudosa: '¿Repetida?' };
	const COUNTED: Record<string, string> = { nueva: 'nuevos', revisar: 'para revisar', incompleta: 'por completar', importada: 'ya importados', anotada: 'ya anotados a mano', dudosa: 'quizá repetidos' };
	const typeLabel = (type: string | null) => data.types.find((t) => t.type === type)?.label ?? { COMPRA: 'Compra', VENTA: 'Venta' }[type ?? ''] ?? '';

	// Cuenta de la aplicación propuesta: la recordada para esa cuenta de MyInvestor o la primera de MyInvestor.
	const guess = () => data.appAccounts.find((a) => /MYINV/i.test(a.code))?.id ?? data.appAccounts[0]?.id;
	let miAccount = $state('');
	let appAccount = $state<number | undefined>(undefined);
	$effect.pre(() => {
		if (!miAccount && data.accounts.length) miAccount = data.accounts[0].id;
	});
	$effect.pre(() => {
		const remembered = data.accounts.find((a) => a.id === miAccount)?.remembered;
		if (appAccount == null || remembered) appAccount = remembered ?? guess();
	});
	let from = $state('');
	$effect.pre(() => {
		from = data.appAccounts.find((a) => a.id === appAccount)?.from ?? '';
	});

	/** Tipo elegido en cada fila sin tipo, para pedir el valor cuando haga falta. */
	let chosen = $state<Record<string, string>>({});
	const needsSecurity = (type: string | null) => type === 'COMPRA' || type === 'VENTA' || Boolean(data.types.find((t) => t.type === type)?.needsSecurity);

	const counts = $derived.by(() => {
		const c: Record<string, number> = {};
		for (const p of data.result?.proposals ?? []) c[p.status] = (c[p.status] ?? 0) + 1;
		return c;
	});
</script>

<h1>Importar desde MyInvestor</h1>

{#if form?.error}<p class="error">{form.error}</p>{/if}

{#if data.step === 'entrar'}
	<section>
		<p>
			Entra con el usuario y la contraseña de MyInvestor del titular de la cuenta. La contraseña no se guarda: solo se usa para entrar. MyInvestor enviará un código por SMS. Luego eliges la cuenta y las fechas, y ves las
			operaciones propuestas antes de guardar nada.
		</p>
		<form method="POST" action="?/entrar" class="grid">
			<label>Usuario (DNI o NIE) <input name="usuario" autocomplete="username" required /></label>
			<label>Contraseña <input name="clave" type="password" autocomplete="current-password" required /></label>
			<div><button>Entrar</button></div>
		</form>
	</section>
	<section>
		<h2>O cargar una descarga guardada</h2>
		<p>Fichero JSON descargado antes desde esta pantalla o con el script local (<code>npm run myinvestor</code>).</p>
		<form method="POST" action="?/fichero" enctype="multipart/form-data" class="grid">
			<label>Fichero <input type="file" name="fichero" accept=".json,application/json" required /></label>
			<label
				>Cuenta de la aplicación
				<select name="destino" required>
					{#each data.appAccounts as a (a.id)}<option value={a.id} selected={a.id === guess()}>{a.code} — {a.name}</option>{/each}
				</select>
			</label>
			<div><button>Cargar</button></div>
		</form>
	</section>
{:else if data.step === 'codigo'}
	<section>
		<p>MyInvestor ha enviado un código por SMS al móvil del titular.</p>
		<form method="POST" action="?/codigo" class="grid">
			<label>Código <input name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="\d{6}" required /></label>
			<div><button>Continuar</button></div>
		</form>
	</section>
{:else if data.step === 'firma'}
	<section>
		<p>MyInvestor pide confirmar en su aplicación del móvil el acceso a los movimientos más antiguos. Apruébalo allí y pulsa «Ya lo he aprobado».</p>
		<form method="POST" action="?/firmado"><button>Ya lo he aprobado</button></form>
		<form method="POST" action="?/volver"><button class="link">Elegir otras fechas</button></form>
	</section>
{:else if data.step === 'cuentas'}
	<section>
		<form method="POST" action="?/descargar" class="grid">
			<label
				>Cuenta de MyInvestor
				<select name="cuenta" bind:value={miAccount}>
					{#each data.accounts as a (a.id)}<option value={a.id}>{a.alias || 'Cuenta'} {a.iban} ({a.currency})</option>{/each}
				</select>
			</label>
			<label
				>Cuenta de la aplicación
				<select name="destino" bind:value={appAccount}>
					{#each data.appAccounts as a (a.id)}<option value={a.id}>{a.code} — {a.name}</option>{/each}
				</select>
			</label>
			<label>Desde <input type="date" name="desde" bind:value={from} max={data.today} required /></label>
			<label>Hasta <input type="date" name="hasta" value={data.today} max={data.today} required /></label>
			<div><button>Descargar movimientos</button></div>
		</form>
		<p class="hint">Desde una semana antes de la última operación de la cuenta: lo ya anotado se reconoce y no se vuelve a proponer.</p>
	</section>
{:else if data.result}
	{@const r = data.result}
	<section>
		<p>
			{r.source}, del {date(r.from)} al {date(r.to)}, a la cuenta <strong>{r.account.code}</strong> ({r.account.name}) de la cartera <strong>{r.account.portfolio}</strong>.
			{r.proposals.length} movimientos:
			{Object.entries(counts)
				.map(([s, n]) => `${n} ${COUNTED[s]}`)
				.join(', ')}.
			<a href="/ajustes/myinvestor/datos" download>Guardar la descarga (JSON)</a>
		</p>
		{#if form?.imported}
			<p class="ok">Guardadas {form.imported.saved} operaciones.</p>
			{#each form.imported.failed as f (f.key)}<p class="error">{f.date ? date(f.date) : ''} {f.concept}: {f.errors.join(' ')}</p>{/each}
		{/if}
		<form method="POST" action="?/importar">
			<table>
				<thead><tr><th></th><th>Fecha</th><th>Tipo</th><th>Valor</th><th>Concepto en MyInvestor</th><th>Detalle</th><th class="num">En cuenta</th><th>Estado</th></tr></thead>
				<tbody>
					{#each r.proposals as p (p.key)}
						{@const done = p.status === 'importada' || p.status === 'anotada'}
						{@const type = p.type ?? chosen[p.key] ?? ''}
						<tr class:done class:attention={p.status === 'incompleta' || p.status === 'dudosa'}>
							<td><input type="checkbox" name="k" value={p.key} checked={p.selected} disabled={p.status === 'importada'} aria-label="Importar" /></td>
							<td>{date(p.date)}</td>
							<td>
								{#if p.type}{typeLabel(p.type)}{:else if done}—{:else}
									<select name={`tipo:${p.key}`} bind:value={chosen[p.key]} aria-label="Tipo">
										<option value="">— tipo —</option>
										{#each data.types as t (t.type)}<option value={t.type}>{t.label}</option>{/each}
									</select>
								{/if}
							</td>
							<td>
								{#if p.securityId != null}{r.securities.find((x) => x.id === p.securityId)?.ticker}
								{:else if needsSecurity(type) && !done}
									<select name={`valor:${p.key}`} aria-label="Valor">
										<option value="">— {p.ticker || p.name || 'valor'} —</option>
										{#each r.securities as x (x.id)}<option value={x.id}>{x.ticker}{x.name ? ` — ${x.name}` : ''}</option>{/each}
									</select>
								{/if}
							</td>
							<td>{p.concept}{#if p.isin}<br /><small>{p.isin}</small>{/if}</td>
							<td><small>{p.detail}</small></td>
							<td class="num">{eur(p.cash)} {r.account.currency}</td>
							<td>
								{STATUS[p.status]}
								{#if p.matchId}(<a href={`/movimientos/${p.matchId}`}>ver</a>){/if}
								{#each p.notes as n, i (i)}<br /><small>{n}</small>{/each}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<p><button>Importar las marcadas</button></p>
		</form>
		<form method="POST" action="?/volver"><button class="link">Descargar otras fechas o cuenta</button></form>
	</section>
{/if}

{#if data.step !== 'entrar'}
	<form method="POST" action="?/salir"><button class="link">Salir de MyInvestor</button></form>
{/if}

<style>
	.grid {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem 1rem;
		align-items: end;
	}
	.grid label {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	table {
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	th,
	td {
		text-align: left;
		padding: 0.25rem 0.6rem 0.25rem 0;
		vertical-align: top;
		border-bottom: 1px solid var(--line, #ddd);
	}
	.num {
		text-align: right;
		white-space: nowrap;
	}
	tr.done {
		opacity: 0.55;
	}
	tr.attention td:last-child {
		color: var(--neg);
	}
	.hint {
		color: var(--muted, #666);
		font-size: 0.9rem;
	}
	.error {
		color: var(--neg);
	}
	.ok {
		color: var(--accent);
	}
	button.link {
		background: none;
		border: none;
		padding: 0;
		color: var(--accent);
		cursor: pointer;
		text-decoration: underline;
	}
	section {
		overflow-x: auto;
	}
</style>
