import { describe, expect, it } from 'vitest';
import { dateProblem, isIsoDate, normalizeIsoDate, typingIsoDate } from './date-input.ts';

describe('fechas tecleadas como año-mes-día', () => {
	it('solo valen fechas que existen', () => {
		expect(isIsoDate('2026-12-06')).toBe(true);
		expect(isIsoDate('2028-02-29')).toBe(true);
		expect(isIsoDate('2026-02-29')).toBe(false);
		expect(isIsoDate('2026-13-01')).toBe(false);
		expect(isIsoDate('06/12/2026')).toBe(false);
		expect(isIsoDate('2026-1-6')).toBe(false);
	});
	it('completa lo tecleado al salir del campo', () => {
		expect(normalizeIsoDate(' 20261206 ')).toBe('2026-12-06');
		expect(normalizeIsoDate('2026-1-6')).toBe('2026-01-06');
		expect(normalizeIsoDate('2026/12/6')).toBe('2026-12-06');
		expect(normalizeIsoDate('6/12/2026')).toBe('6/12/2026');
	});
	it('pone los guiones mientras se teclean cifras', () => {
		expect(typingIsoDate('2026')).toBe('2026-');
		expect(typingIsoDate('20261')).toBe('2026-1');
		expect(typingIsoDate('2026-12')).toBe('2026-12-');
		expect(typingIsoDate('2026-120')).toBe('2026-12-0');
		expect(typingIsoDate('2026--')).toBe('2026-');
		expect(typingIsoDate('2026-1-')).toBe('2026-1-');
		expect(typingIsoDate('2026/')).toBe('2026-');
		expect(typingIsoDate('2026-12-061')).toBe('2026-12-06');
	});
	it('explica por qué no vale', () => {
		expect(dateProblem('')).toBe('');
		expect(dateProblem('2026-12-06', '2026-01-01', '2026-12-31')).toBe('');
		expect(dateProblem('2026-12-32')).toMatch(/año-mes-día/);
		expect(dateProblem('2026-12-07', null, '2026-12-06')).toMatch(/posterior a 2026-12-06/);
		expect(dateProblem('2025-12-31', '2026-01-01')).toMatch(/anterior/);
	});
});
