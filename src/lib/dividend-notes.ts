/** Textos de la comparación de un valor con el mismo mes de otro año: vista Mes del historial y próximos dividendos. */
import { monthName, type CompareRow } from './engine/history.ts';
import { eur, num, pct, price } from './format.ts';

export type MoneyField = 'gross' | 'net';

export const signedEur = (v: number) => `${v > 0 ? '+' : ''}${eur(v)} €`;
export const isMoved = (r: CompareRow | null) => r?.cause === 'adelanta' || r?.cause === 'atrasa';

/** Diferencia con el otro mes; si el cobro solo se ha movido de mes, lo dice en vez del importe. */
export function diffText(r: CompareRow | null): string {
	if (!r) return '';
	if (r.cause === 'adelanta') return 'se adelanta';
	if (r.cause === 'atrasa') return 'se atrasa';
	return signedEur(r.diff);
}

/** Causa de la diferencia: qué ha cambiado (dividendo, acciones, divisa) o por qué falta uno de los cobros. */
export function causeText(r: CompareRow | null): string {
	if (!r) return '';
	switch (r.cause) {
		case 'nuevo':
			return 'nuevo';
		case 'vuelve':
			return 'vuelve a cobrar';
		case 'adelanta':
		case 'atrasa':
			return `cobro de ${monthName(r.movedFrom!)}`;
		case 'no-trimestral':
			return 'no paga cada trimestre';
		case 'vendido':
			return 'vendido';
		case 'pendiente':
			return 'pendiente de cobro';
		case 'sin-cobro':
			return 'sin cobro este mes';
		case 'sin-datos':
			return 'faltan acciones o dividendo por acción';
	}
	const parts: string[] = [];
	if (r.dividend) parts.push(`${r.dividend > 0 ? 'sube' : 'baja'} dividendo ${r.dividendChange! > 0 ? '+' : ''}${pct(r.dividendChange)}`);
	if (r.shares) parts.push(`${r.shares > 0 ? 'más' : 'menos'} acciones (${r.sharesChange! > 0 ? '+' : ''}${num(Math.round(r.sharesChange! * 1e4) / 1e4)})`);
	if (!parts.length) parts.push('sin cambios');
	if (r.parts && Math.abs(r.parts.fx) >= 100) parts.push(`divisa ${signedEur(r.parts.fx)}`);
	return parts.join(', ');
}

/** Detalle para el `title` de la causa: el cobro de antes y el reparto de la diferencia. */
export function causeDetail(r: CompareRow | null, field: MoneyField): string | undefined {
	if (!r?.base) return undefined;
	const b = r.base;
	const before = `Antes: ${b.shares == null ? '?' : num(b.shares)} acciones × ${price(b.dps, b.currency)} = ${eur(b[field])} €`;
	if (!r.parts) return before;
	return `${before}\nAcciones ${signedEur(r.parts.shares)} · dividendo ${signedEur(r.parts.dividend)} · divisa y redondeo ${signedEur(r.parts.fx)}`;
}
