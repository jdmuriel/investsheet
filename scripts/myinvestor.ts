/**
 * Descarga los movimientos de una cuenta de MyInvestor a un fichero JSON, para subirlo después en
 * Ajustes → «Importar desde MyInvestor». Sirve cuando MyInvestor no deja entrar desde el servidor
 * (pide captcha): desde el ordenador de casa entra como desde el navegador.
 *
 *   node scripts/myinvestor.ts salida.json [desde AAAA-MM-DD] [hasta AAAA-MM-DD]
 *
 * Pide usuario, contraseña y el código del SMS; no guarda nada más que el fichero, que contiene datos
 * reales: no se versiona.
 */
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { MyInvestorClient, today } from '../src/lib/server/myinvestor.ts';

const [, , outPath, fromArg, toArg] = process.argv;
if (!outPath) {
	console.error('Uso: node scripts/myinvestor.ts <salida.json> [desde AAAA-MM-DD] [hasta AAAA-MM-DD]');
	process.exit(1);
}
const to = toArg ?? today();
const from = fromArg ?? `${to.slice(0, 4)}-01-01`;

const rl = createInterface({ input: process.stdin, output: process.stdout });
/** Pregunta sin mostrar lo que se teclea. */
async function secret(question: string): Promise<string> {
	const output = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
	const write = output._writeToOutput;
	output._writeToOutput = (s: string) => (s.startsWith(question) ? output.output.write(s) : undefined);
	try {
		return await rl.question(question);
	} finally {
		output._writeToOutput = write;
		process.stdout.write('\n');
	}
}

const client = new MyInvestorClient();
const user = (await rl.question('Usuario (DNI o NIE): ')).trim();
const password = await secret('Contraseña: ');
let login = await client.login(user, password);
while (login.status === 'code') {
	const code = await rl.question('Código del SMS: ');
	const result = await client.confirm(user, password, login.processId, code);
	if (result.status === 'error') console.error(result.message);
	login = result.status === 'error' && /código|Código/.test(result.message) ? login : result;
}
if (login.status !== 'ok') {
	console.error(login.message);
	process.exit(1);
}

const accounts = await client.accounts();
accounts.forEach((a, i) => console.log(`${i + 1}. ${a.alias || 'Cuenta'} …${a.iban.slice(-4)} (${a.currency})`));
const account = accounts.length === 1 ? accounts[0] : accounts[Number(await rl.question('Cuenta: ')) - 1];
if (!account) {
	console.error('Cuenta desconocida.');
	process.exit(1);
}
let result = await client.snapshot(account, from, to);
if (!result.ok) {
	if (!result.methods.includes('INAPP')) {
		console.error(`MyInvestor pide una firma que no se sabe hacer (${result.methods.join(', ')}). Prueba con una fecha más reciente.`);
		process.exit(1);
	}
	await client.requestSignature(result.signatureRequestId);
	await rl.question('Aprueba el acceso en la aplicación de MyInvestor y pulsa Intro. ');
	const status = await client.signatureStatus(result.signatureRequestId);
	if (status !== 'COMPLETE') {
		console.error(`La firma está «${status}».`);
		process.exit(1);
	}
	result = await client.snapshot(account, from, to, result.signatureRequestId);
	if (!result.ok) {
		console.error('MyInvestor sigue pidiendo la firma.');
		process.exit(1);
	}
}
rl.close();
writeFileSync(outPath, JSON.stringify(result.snapshot, null, '\t'));
const s = result.snapshot;
console.log(`${s.flows.length} movimientos, ${s.events.length} dividendos y ${s.orders.length} órdenes del ${from} al ${to}: ${outPath}`);
