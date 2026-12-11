import { describe, expect, it } from 'vitest';
import pkg from '../../../package.json' with { type: 'json' };
import { appVersion } from './version.ts';

describe('versión desplegada', () => {
	it('lee el commit y la hora de construcción del entorno, y descarta valores raros', () => {
		expect(appVersion({ APP_COMMIT: '0123456789abcdef0123456789abcdef01234567', APP_BUILT_AT: '2030-01-02T03:04:05Z' })).toEqual({ version: pkg.version, commit: '0123456789abcdef0123456789abcdef01234567', builtAt: '2030-01-02T03:04:05Z' });
		expect(appVersion({})).toEqual({ version: pkg.version, commit: null, builtAt: null });
		expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
		expect(appVersion({ APP_COMMIT: '<script>', APP_BUILT_AT: 'ayer' })).toMatchObject({ commit: null, builtAt: null });
	});
});
