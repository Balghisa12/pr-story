import { formatAmount } from './format';

export function invoiceTotal(cents: number): string {
  return formatAmount(cents, '$');
}
