import { appVersion } from '#lib/server/version.ts';
import type { RequestHandler } from './$types';

/**
 * Comprobación de salud para Fly: no toca la base de datos ni devuelve datos, solo la versión y el *commit*
 * desplegados (el repositorio es público), para comprobar un despliegue sin iniciar sesión.
 */
export const GET: RequestHandler = () => {
	const v = appVersion();
	return new Response(`ok ${v.version} ${v.commit?.slice(0, 7) ?? 'desarrollo'}`);
};
