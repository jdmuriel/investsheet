import { apiDividendChanges, apiSaveDividendSchedule } from '#lib/server/api.ts';
import { readBody, send } from '#lib/server/api-http.ts';
import { getDb } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => send(apiDividendChanges(getDb(), url.searchParams.get('security')));

export const POST: RequestHandler = async ({ request }) => {
	const body = await readBody(request);
	const ticker = body != null && typeof body === 'object' && 'security' in body && typeof body.security === 'string' ? body.security : null;
	if (!ticker) return send({ status: 422, body: { error: 'Falta el valor («security»).', errors: [] } });
	const { security: _, ...rest } = body as Record<string, unknown>;
	return send(apiSaveDividendSchedule(getDb(), ticker, rest, true));
};
