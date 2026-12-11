import { describe, expect, it } from 'vitest';
import { buildHistory, type Payment } from './history.ts';
import { expectedPayments, sameDayNextYear, upcomingDividends, type ExpectedPayment } from './upcoming.ts';

// Datos inventados.
const IDS: Record<string, number> = { AAA: 1, BBB: 2, CCC: 3, DDD: 4, EEE: 5, FFF: 6 };
const pay = (date: string, ticker: string, shares: number, dps: number, gross: number): Payment => ({ date, securityId: IDS[ticker], ticker, account: 'A', shares, dps, currency: 'EUR', gross, net: Math.round(gross * 0.81) });
const expect_ = (month: string, ticker: string, shares: number, dps: number): ExpectedPayment => ({ month, securityId: IDS[ticker], ticker, shares, dps, currency: 'EUR', gross: Math.round(shares * dps * 100), net: Math.round(shares * dps * 81) });

describe('fecha estimada de cobro', () => {
	it('el mismo día un año después, pasando al lunes si cae en fin de semana', () => {
		expect(sameDayNextYear('2030-12-02')).toBe('2031-12-02');
		expect(sameDayNextYear('2030-12-06')).toBe('2031-12-08'); // sábado
		expect(sameDayNextYear('2030-12-07')).toBe('2031-12-08'); // domingo
		expect(sameDayNextYear('2032-02-29')).toBe('2033-02-28');
	});
});

describe('cobros previstos', () => {
	it('salen del calendario de los meses pedidos, con el neto tras las retenciones', () => {
		const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.25];
		const monthly = months.map((d) => Math.round(d * 100 * 100));
		const rows = [{ id: 1, ticker: 'AAA', shares: 100, months, monthly, dpaCurrency: 'USD', whtSourcePct: 0.15, whtDestPct: 0.04 }];
		expect(expectedPayments(rows, ['2031-12', '2032-01'])).toEqual([{ month: '2031-12', securityId: 1, ticker: 'AAA', shares: 100, dps: 0.25, currency: 'USD', gross: 2500, net: Math.round(2500 * 0.85 * 0.96) }]);
		expect(expectedPayments([{ ...rows[0], months: null }], ['2031-12'])).toEqual([]);
	});
});

describe('próximos dividendos', () => {
	const h = buildHistory([
		pay('2030-12-02', 'AAA', 100, 0.5, 5000),
		pay('2031-12-03', 'AAA', 120, 0.55, 6600),
		pay('2030-12-06', 'BBB', 50, 1, 5000),
		pay('2030-12-20', 'CCC', 10, 2, 2000),
		pay('2030-12-10', 'EEE', 30, 1, 3000),
		pay('2031-01-12', 'FFF', 40, 0.25, 1000)
	]);
	const expected = [expect_('2031-12', 'AAA', 120, 0.55), expect_('2031-12', 'BBB', 50, 1.1), expect_('2031-12', 'CCC', 10, 2), expect_('2031-12', 'DDD', 5, 1), expect_('2032-01', 'FFF', 40, 0.25)];
	const [dec, jan] = upcomingDividends(h, expected, ['2031-12', '2032-01'], 'bruto', { today: '2031-12-10', heldAt: () => (id) => (id === IDS.EEE ? 0 : 1) });
	const row = (t: string) => dec.rows.find((r) => r.ticker === t)!;

	it('lo ya cobrado lleva la fecha y el importe reales, aunque el calendario también lo prevea', () => {
		expect(row('AAA')).toMatchObject({ date: '2031-12-03', estimated: false, late: false, baseDate: '2030-12-02', cause: 'cambio', dividend: 1, shares: 1 });
		expect(row('AAA').current!.gross).toBe(6600);
	});

	it('lo previsto lleva la fecha estimada con el cobro de hace un año y avisa si ya ha pasado', () => {
		expect(row('BBB')).toMatchObject({ date: '2031-12-08', estimated: true, late: true, cause: 'cambio', dividend: 1, shares: 0 });
		expect(row('BBB').current!.gross).toBe(5500);
		expect(row('CCC')).toMatchObject({ date: '2031-12-22', estimated: true, late: false });
	});

	it('sin cobro hace un año no hay fecha; lo que ya no se cobra sale sin importe actual', () => {
		expect(row('DDD')).toMatchObject({ date: null, estimated: true, late: false, cause: 'nuevo' });
		expect(row('EEE')).toMatchObject({ date: null, current: null, cause: 'vendido' });
	});

	it('ordena por fecha, con lo que no tiene fecha al final, y separa lo cobrado de lo pendiente', () => {
		expect(dec.rows.map((r) => r.ticker)).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'EEE']);
		expect(dec).toMatchObject({ month: '2031-12', base: '2030-12', total: 6600 + 5500 + 2000 + 500, baseTotal: 15000, received: 6600, pending: 8000 });
		expect(jan.rows).toMatchObject([{ ticker: 'FFF', date: '2032-01-12', estimated: true, late: false }]);
	});
});
