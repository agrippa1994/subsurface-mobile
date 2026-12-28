// AI-generated (Claude)
import { decimals } from '@/i18n';
import { equipmentCurrency } from '@/models/equipment';

/** What a field shows for a stored amount, "12," too while its decimals are being typed. */
export function amountText(stored = ''): string {
  // A digit has to follow the point for it to count as a decimal one.
  return decimals(`${stored}0`).slice(0, -1);
}

export function money(amount: number, currency?: string): string;
export function money(amount: string | number | null | undefined, currency?: string): string | undefined;
export function money(amount: string | number | null | undefined, currency?: string) {
  if (amount == null || amount === '') return undefined;
  const value = decimals(typeof amount === 'number' ? amount.toFixed(2) : amount);
  return [value, equipmentCurrency(currency)].filter(Boolean).join(' ');
}
