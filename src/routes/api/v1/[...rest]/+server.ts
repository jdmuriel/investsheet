import { send } from '#lib/server/api-http.ts';
import type { RequestHandler } from './$types';

/** Ruta desconocida (por ejemplo, una de las antiguas en español): 404 en JSON que remite a la guía. */
export const fallback: RequestHandler = ({ url }) => send({ status: 404, body: { error: `No existe la ruta ${url.pathname}. Las rutas están en GET /api/v1.` } });
