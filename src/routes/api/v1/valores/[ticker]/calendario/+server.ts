import { apiSaveDividendSchedule } from '#lib/server/api.ts';
import { readBody, send } from '#lib/server/api-http.ts';
import { getDb } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ params, request }) => send(apiSaveDividendSchedule(getDb(), params.ticker, await readBody(request), false));
