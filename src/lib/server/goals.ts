/** Objetivos anuales de cada cartera (RF-26). Cada cambio deja rastro en `audit_log`. */
import type { DatabaseSync } from 'node:sqlite';
import { parseDecimal } from '../engine/form.ts';
import { GOAL_METRICS, isGoalMetric, type GoalMetric, type Goals } from '../engine/goals.ts';

/** Comentario explicativo de cada objetivo; las métricas sin comentario no aparecen. */
export type GoalNotes = Partial<Record<GoalMetric, string>>;

/** Longitud máxima del comentario de un objetivo. */
export const GOAL_NOTE_MAX = 1000;

/** Campo del formulario con el comentario de una métrica. */
export const noteField = (metric: GoalMetric) => `note_${metric}`;

export function loadGoals(db: DatabaseSync, portfolioId: number, year: number): Goals {
	const goals: Goals = {};
	const rows = db.prepare('SELECT metric, amount_eur AS amount FROM goal WHERE portfolio_id = ? AND year = ?').all(portfolioId, year) as { metric: string; amount: number }[];
	for (const r of rows) if (isGoalMetric(r.metric)) goals[r.metric] = r.amount;
	return goals;
}

export function loadGoalNotes(db: DatabaseSync, portfolioId: number, year: number): GoalNotes {
	const notes: GoalNotes = {};
	const rows = db.prepare("SELECT metric, note FROM goal WHERE portfolio_id = ? AND year = ? AND coalesce(note, '') <> ''").all(portfolioId, year) as { metric: string; note: string }[];
	for (const r of rows) if (isGoalMetric(r.metric)) notes[r.metric] = r.note;
	return notes;
}

/** Años con algún objetivo anotado, del más reciente al más antiguo. */
export function goalYears(db: DatabaseSync, portfolioId: number): number[] {
	return (db.prepare('SELECT DISTINCT year FROM goal WHERE portfolio_id = ? ORDER BY year DESC').all(portfolioId) as { year: number }[]).map((r) => r.year);
}

export type GoalsResult = { ok: true; goals: Goals; notes: GoalNotes } | { ok: false; errors: string[] };

/**
 * Sustituye los objetivos de un año por los tecleados (`fields`, un importe en euros por clave de métrica y su
 * comentario en `note_<clave>`). Una métrica en blanco se queda sin objetivo; un comentario necesita objetivo.
 */
export function saveGoals(db: DatabaseSync, portfolioId: number, year: number, fields: Record<string, string>): GoalsResult {
	if (!Number.isInteger(year) || year < 1990 || year > 2200) return { ok: false, errors: ['El año no es válido.'] };
	if (!db.prepare('SELECT 1 FROM portfolio WHERE id = ?').get(portfolioId)) return { ok: false, errors: ['La cartera no existe.'] };
	const errors: string[] = [];
	const goals: Goals = {};
	const notes: GoalNotes = {};
	for (const m of GOAL_METRICS) {
		const note = (fields[noteField(m.key)] ?? '').trim();
		if (note.length > GOAL_NOTE_MAX) errors.push(`El comentario de «${m.label}» pasa de ${GOAL_NOTE_MAX} caracteres.`);
		const amount = parseDecimal(fields[m.key]);
		if (amount == null) {
			if (note) errors.push(`El comentario de «${m.label}» necesita un objetivo.`);
			continue;
		}
		if (!Number.isFinite(amount) || amount < 0) errors.push(`El objetivo de «${m.label}» no es un importe válido.`);
		else goals[m.key] = Math.round(amount * 100);
		if (note) notes[m.key] = note;
	}
	if (errors.length) return { ok: false, errors };

	const before = loadGoals(db, portfolioId, year);
	const notesBefore = loadGoalNotes(db, portfolioId, year);
	if (JSON.stringify(before) === JSON.stringify(goals) && JSON.stringify(notesBefore) === JSON.stringify(notes)) return { ok: true, goals, notes };
	db.exec('BEGIN IMMEDIATE');
	try {
		db.prepare('DELETE FROM goal WHERE portfolio_id = ? AND year = ?').run(portfolioId, year);
		const insert = db.prepare('INSERT INTO goal (portfolio_id, year, metric, amount_eur, note) VALUES (?,?,?,?,?)');
		for (const [metric, amount] of Object.entries(goals)) insert.run(portfolioId, year, metric, amount, notes[metric as GoalMetric] ?? null);
		const had = Object.keys(before).length > 0;
		const withNotes = (g: Goals, n: GoalNotes) => ({ year, ...g, ...(Object.keys(n).length ? { notes: n } : {}) });
		db.prepare('INSERT INTO audit_log (entity, entity_id, action, before_json, after_json) VALUES (?,?,?,?,?)').run('goal', portfolioId, had ? 'update' : 'create', had ? JSON.stringify(withNotes(before, notesBefore)) : null, JSON.stringify(withNotes(goals, notes)));
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
	return { ok: true, goals, notes };
}
