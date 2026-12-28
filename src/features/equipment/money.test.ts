// AI-generated (Claude)
import { expect, it } from 'vitest';

import { inGerman } from '../../../tests/harness/german';
import { amountText, money } from './money';

it('writes an amount with its currency, and nothing for none', () => {
  // Typed by the diver, it keeps the digits it has; worked out, it gets cents.
  expect(money('125.5', 'eur')).toBe('125.5 EUR');
  expect(money(41.666, 'EUR')).toBe('41.67 EUR');
  expect(money(3)).toBe('3.00');
  expect(money('', 'EUR')).toBeUndefined();
  expect(money(null)).toBeUndefined();
});

it('has the comma in German', () => {
  expect(inGerman(() => money('125.5', 'EUR'))).toBe('125,5 EUR');
  expect(inGerman(() => money(41.666, 'EUR'))).toBe('41,67 EUR');
});

it('fills a field with the amount as it is typed, digit by digit', () => {
  const typed = ['', '12', '12.', '12.5', '12.50'];
  expect(typed.map(amountText)).toEqual(typed);
  expect(inGerman(() => typed.map(amountText))).toEqual(['', '12', '12,', '12,5', '12,50']);
});
