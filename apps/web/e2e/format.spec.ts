import { expect, test } from '@playwright/test';
import { formatDateTime } from '../src/lib/format';

test('decision date and time are shown in Brasília time, even when it is already the next day in UTC', () => {
  expect(formatDateTime('2026-12-18T01:30:00.000Z')).toBe('17/12/2026 às 22:30');
  expect(formatDateTime('2026-06-10T15:05:00.000Z')).toBe('10/06/2026 às 12:05');
  expect(formatDateTime(null)).toBe('—');
});
