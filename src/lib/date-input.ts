/**
 * Fechas tecleadas como AAAA-MM-DD (componente `DateInput`). El campo de fecha del navegador muestra el orden de
 * su idioma (mes/día/año en inglés), así que la aplicación usa un campo de texto con el orden ISO en todas partes.
 */

/** ¿Es una fecha AAAA-MM-DD que existe? */
export function isIsoDate(value: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!m) return false;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const date = new Date(Date.UTC(y, mo - 1, d));
	return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * Completa lo tecleado al salir del campo: «20261206» → «2026-12-06», «2026-1-6» → «2026-01-06»; vale también
 * con barras o puntos («2026/1/6»). Lo que no se entiende se deja como está.
 */
export function normalizeIsoDate(value: string): string {
	const v = value.trim();
	const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
	if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
	const parts = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
	if (parts) return `${parts[1]}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}`;
	return v;
}

/**
 * Lo tecleado mientras se escribe al final del campo: pone el guion tras el año y el mes, para teclear solo cifras
 * (el teclado numérico del móvil no siempre lo tiene), y cambia barras, puntos y espacios por guiones.
 */
export function typingIsoDate(value: string): string {
	let v = value.replace(/[/.\s]/g, '-').replace(/-{2,}/g, '-');
	v = v.replace(/^(\d{4})(\d)/, '$1-$2').replace(/^(\d{4}-\d{2})(\d)/, '$1-$2');
	if (/^\d{4}$/.test(v) || /^\d{4}-\d{2}$/.test(v)) v += '-';
	return v.slice(0, 10);
}

/** Por qué no vale una fecha (vacío si vale o está en blanco; si es obligatoria lo dice el navegador). */
export function dateProblem(value: string, min?: string | null, max?: string | null): string {
	if (!value) return '';
	if (!isIsoDate(value)) return 'Escribe la fecha como año-mes-día, por ejemplo 2026-01-31.';
	if (min && value < min) return `La fecha no puede ser anterior a ${min}.`;
	if (max && value > max) return `La fecha no puede ser posterior a ${max}.`;
	return '';
}
