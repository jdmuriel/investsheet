import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './db.ts';
import { GOAL_NOTE_MAX, goalYears, loadGoalNotes, loadGoals, saveGoals } from './goals.ts';

// Todos los datos de estas pruebas son inventados.
let db: DatabaseSync;

beforeEach(() => {
	db = openDatabase(':memory:');
	db.exec(`INSERT INTO portfolio (id, name) VALUES (1, 'Prueba'), (2, 'Otra')`);
});

const audits = () => db.prepare(`SELECT action, before_json AS before, after_json AS after FROM audit_log WHERE entity = 'goal' ORDER BY id`).all() as { action: string; before: string | null; after: string }[];

describe('objetivos anuales', () => {
	it('guarda los objetivos tecleados, por cartera y año, con auditoría', () => {
		const result = saveGoals(db, 1, 2031, { capital: '1.200,50', netYield: '480', fees: '', desconocida: '7' });
		expect(result).toEqual({ ok: true, goals: { capital: 120050, netYield: 48000 }, notes: {} });
		expect(loadGoals(db, 1, 2031)).toEqual({ capital: 120050, netYield: 48000 });
		expect(loadGoals(db, 1, 2030)).toEqual({});
		expect(loadGoals(db, 2, 2031)).toEqual({});
		expect(audits()).toEqual([{ action: 'create', before: null, after: JSON.stringify({ year: 2031, capital: 120050, netYield: 48000 }) }]);
	});

	it('al volver a guardar sustituye los del año: un campo en blanco quita el objetivo', () => {
		saveGoals(db, 1, 2031, { capital: '1000', gross: '300' });
		saveGoals(db, 1, 2032, { gross: '350' });
		saveGoals(db, 1, 2031, { capital: '', gross: '320', purchases: '0' });
		expect(loadGoals(db, 1, 2031)).toEqual({ gross: 32000, purchases: 0 });
		expect(loadGoals(db, 1, 2032)).toEqual({ gross: 35000 });
		expect(goalYears(db, 1)).toEqual([2032, 2031]);
		expect(audits().at(-1)).toMatchObject({ action: 'update', before: JSON.stringify({ year: 2031, capital: 100000, gross: 30000 }) });
	});

	it('guardar sin cambios no deja rastro', () => {
		saveGoals(db, 1, 2031, { gross: '300' });
		saveGoals(db, 1, 2031, { gross: '300,00' });
		expect(audits()).toHaveLength(1);
	});

	it('rechaza importes que no se entienden o negativos, sin tocar lo guardado', () => {
		saveGoals(db, 1, 2031, { gross: '300' });
		const result = saveGoals(db, 1, 2031, { gross: 'mucho', fees: '-5' });
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.errors).toHaveLength(2);
		expect(loadGoals(db, 1, 2031)).toEqual({ gross: 30000 });
		expect(saveGoals(db, 9, 2031, { gross: '1' }).ok).toBe(false);
		expect(saveGoals(db, 1, 31, { gross: '1' }).ok).toBe(false);
	});

	it('guarda un comentario por objetivo, de hasta GOAL_NOTE_MAX caracteres, y solo si hay objetivo', () => {
		const long = 'x'.repeat(250);
		expect(saveGoals(db, 1, 2031, { gross: '300', note_gross: '  Subidas previstas  ', capital: '1000', note_capital: long })).toMatchObject({ ok: true, notes: { gross: 'Subidas previstas', capital: long } });
		expect(loadGoalNotes(db, 1, 2031)).toEqual({ capital: long, gross: 'Subidas previstas' });
		// Cambiar solo el comentario también se guarda y deja rastro.
		saveGoals(db, 1, 2031, { gross: '300', note_gross: 'Otra razón', capital: '1000' });
		expect(loadGoalNotes(db, 1, 2031)).toEqual({ gross: 'Otra razón' });
		expect(JSON.parse(audits().at(-1)!.after)).toEqual({ year: 2031, gross: 30000, capital: 100000, notes: { gross: 'Otra razón' } });
		expect(saveGoals(db, 1, 2031, { note_fees: 'Sin objetivo' })).toMatchObject({ ok: false, errors: [expect.stringMatching(/necesita un objetivo/)] });
		expect(saveGoals(db, 1, 2031, { gross: '1', note_gross: 'y'.repeat(GOAL_NOTE_MAX + 1) })).toMatchObject({ ok: false });
		expect(loadGoals(db, 1, 2031)).toEqual({ gross: 30000, capital: 100000 });
	});
});
