import { formatAmount } from './format';

export function lineItem(cents: number): string {
  return `Total: ${formatAmount(cents)}`;
}
