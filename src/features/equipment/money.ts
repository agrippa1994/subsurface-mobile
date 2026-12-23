// AI-generated (Claude)
import { equipmentCurrency } from '@/models/equipment';

export function money(amount: number, currency?: string): string;
export function money(amount: string | number | null | undefined, currency?: string): string | undefined;
export function money(amount: string | number | null | undefined, currency?: string) {
  if (amount == null || amount === '') return undefined;
  const value = typeof amount === 'number' ? amount.toFixed(2) : amount;
  return [value, equipmentCurrency(currency)].filter(Boolean).join(' ');
}
