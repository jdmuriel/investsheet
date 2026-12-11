import { describe, expect, it } from 'vitest';
import { appVersion } from './version.ts';

describe('versión desplegada', () => {
	it('lee el commit y la hora de construcción del entorno, y descarta valores raros', () => {
		expect(appVersion({ APP_COMMIT: '0123456789abcdef0123456789abcdef01234567', APP_BUILT_AT: '2030-01-02T03:04:05Z' })).toEqual({ commit: '0123456789abcdef0123456789abcdef01234567', builtAt: '2030-01-02T03:04:05Z' });
		expect(appVersion({})).toEqual({ commit: null, builtAt: null });
		expect(appVersion({ APP_COMMIT: '<script>', APP_BUILT_AT: 'ayer' })).toEqual({ commit: null, builtAt: null });
	});
});
