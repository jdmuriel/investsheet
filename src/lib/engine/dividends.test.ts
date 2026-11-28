import { describe, expect, it } from 'vitest';
import { calendarMismatch, scheduleBefore } from './dividends.ts';

describe('calendario anterior a una fecha', () => {
	const versions = [{ validFrom: '2030-06-01' }, { validFrom: '2030-01-01' }];
	it('es el vigente en esa fecha', () => {
		expect(scheduleBefore(versions, '2030-03-01')).toEqual({ validFrom: '2030-01-01' });
		expect(scheduleBefore(versions, '2030-06-01')).toEqual({ validFrom: '2030-06-01' });
	});
	it('si la fecha es anterior a todos, el primero; sin versiones, ninguno', () => {
		expect(scheduleBefore(versions, '2029-12-01')).toEqual({ validFrom: '2030-01-01' });
		expect(scheduleBefore([], '2030-01-01')).toBeNull();
	});
});

describe('dividendo de un cobro frente al calendario', () => {
	const quarterly = { currency: 'USD', months: [0, 0, 0.5, 0, 0, 0.5, 0, 0, 0.55, 0, 0, 0.55] };
	it('coincide con el del mes', () => {
		expect(calendarMismatch(quarterly, 9, 'USD', 0.55)).toBeNull();
	});
	it('distinto del del mes: devuelve el previsto', () => {
		expect(calendarMismatch(quarterly, 12, 'USD', 0.6)).toEqual([0.55]);
	});
	it('en un mes sin cobro previsto vale cualquiera de los del año', () => {
		expect(calendarMismatch(quarterly, 10, 'USD', 0.55)).toBeNull();
		expect(calendarMismatch(quarterly, 10, 'USD', 0.6)).toEqual([0.5, 0.55]);
	});
	it('con tolerancia para el dividendo calculado de importe y acciones', () => {
		expect(calendarMismatch(quarterly, 12, 'USD', 0.5503, 0.001)).toBeNull();
	});
	it('no compara sin calendario, sin dividendo o en otra moneda', () => {
		expect(calendarMismatch(null, 12, 'USD', 0.6)).toBeNull();
		expect(calendarMismatch(quarterly, 12, 'USD', null)).toBeNull();
		expect(calendarMismatch(quarterly, 12, 'EUR', 0.6)).toBeNull();
		expect(calendarMismatch({ currency: 'USD', months: new Array(12).fill(0) }, 12, 'USD', 0.6)).toBeNull();
	});
});
