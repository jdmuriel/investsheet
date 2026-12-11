/**
 * Versión de la aplicación: la versión semántica de `package.json`, que se sube con cada cambio que se
 * despliega (CLAUDE.md), y el *commit* y la hora de construcción, que el despliegue pasa a la imagen
 * (`--build-arg` en `desplegar-fly.yml`, `ENV` en el `Dockerfile`). En local no hay *commit* ni hora.
 */
import pkg from '../../../package.json' with { type: 'json' };

export interface AppVersion {
	/** Versión semántica («1.2.3»). */
	version: string;
	/** *Commit* completo, o `null` fuera de una imagen desplegada. */
	commit: string | null;
	/** Instante ISO de la construcción de la imagen. */
	builtAt: string | null;
}

export function appVersion(env: Record<string, string | undefined> = process.env): AppVersion {
	const commit = env.APP_COMMIT?.trim();
	const builtAt = env.APP_BUILT_AT?.trim();
	return { version: pkg.version, commit: commit && /^[0-9a-f]{7,40}$/.test(commit) ? commit : null, builtAt: builtAt && !Number.isNaN(Date.parse(builtAt)) ? builtAt : null };
}
