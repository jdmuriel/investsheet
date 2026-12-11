import { apiDeleteDividendChange, apiPatchDividendChange } from '#lib/server/api.ts';
import { operationId, readBody, send } from '#lib/server/api-http.ts';
import { getDb } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

const notFound = { status: 404, body: { error: 'Ese cambio de dividendo no existe.' } };

export const PATCH: RequestHandler = async ({ params, request }) => {
	const id = operationId(params.id);
	return send(id == null ? notFound : apiPatchDividendChange(getDb(), id, await readBody(request)));
};

export const DELETE: RequestHandler = ({ params, url }) => {
	const id = operationId(params.id);
	return send(id == null ? notFound : apiDeleteDividendChange(getDb(), id, url.searchParams.get('confirm') === '1'));
};
