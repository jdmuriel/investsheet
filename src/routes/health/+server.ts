import { appVersion } from '#lib/server/version.ts';
import type { RequestHandler } from './$types';

/**
 * Comprobación de salud para Fly: no toca la base de datos ni devuelve datos, solo el *commit* desplegado
 * (el repositorio es público), para comprobar un despliegue sin iniciar sesión.
 */
export const GET: RequestHandler = () => new Response(`ok ${appVersion().commit?.slice(0, 7) ?? 'desarrollo'}`);
