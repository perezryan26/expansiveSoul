import { expect, it } from 'vitest';
import { formatMoney } from './money';

it('formats cents, dropping .00 on whole amounts', () => {
  expect(formatMoney(4800)).toBe('$48');
  expect(formatMoney(4320)).toBe('$43.20');
  expect(formatMoney(5)).toBe('$0.05');
});
