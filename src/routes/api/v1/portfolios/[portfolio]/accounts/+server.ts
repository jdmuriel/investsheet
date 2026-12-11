import { apiCreateAccount } from '#lib/server/api.ts';
import { readBody, withPortfolio } from '#lib/server/api-http.ts';
import { getDb } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request }) => {
	const body = await readBody(request);
	return withPortfolio(params.portfolio, (id) => apiCreateAccount(getDb(), id, body));
};
