import { error } from '@sveltejs/kit';
import { getSession } from '#lib/server/myinvestor.ts';
import { getDb } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

/** Lo descargado de MyInvestor, como JSON: para revisarlo o volver a cargarlo más tarde. */
export const GET: RequestHandler = ({ cookies }) => {
	const snapshot = getSession(getDb(), cookies.get('myinvestor'))?.snapshot;
	if (!snapshot) error(404, 'No hay ninguna descarga de MyInvestor en curso.');
	return new Response(JSON.stringify(snapshot, null, '\t'), {
		headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="myinvestor-${snapshot.from}-${snapshot.to}.json"` }
	});
};
