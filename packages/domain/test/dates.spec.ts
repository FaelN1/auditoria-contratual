import { InvalidDateError, isWithin, parseBrDate } from '../src/dates';

describe('parseBrDate', () => {
  it('converts DD/MM/YYYY without shifting the day in the São Paulo timezone', () => {
    expect(process.env.TZ).toBe('America/Sao_Paulo');
    expect(parseBrDate('31/05/2026')).toBe('2026-05-31');
  });

  it('ignores surrounding whitespace', () => {
    expect(parseBrDate(' 01/01/2026 ')).toBe('2026-01-01');
  });

  it('accepts 29/02 in a leap year', () => {
    expect(parseBrDate('29/02/2028')).toBe('2028-02-29');
  });

  it.each(['31/02/2026', '29/02/2026', '2026-01-01', '', '1/1/2026', '00/01/2026', '15/13/2026'])(
    'rejects %p',
    (input) => {
      expect(() => parseBrDate(input)).toThrow(InvalidDateError);
    },
  );
});

describe('isWithin', () => {
  it('is inclusive at the end', () => {
    expect(isWithin('2026-03-31', '2026-03-01', '2026-03-31')).toBe(true);
  });
  it('a null end is open', () => {
    expect(isWithin('2026-04-01', '2026-03-01', null)).toBe(true);
  });
  it('before the start is false', () => {
    expect(isWithin('2026-02-28', '2026-03-01', null)).toBe(false);
  });
});
