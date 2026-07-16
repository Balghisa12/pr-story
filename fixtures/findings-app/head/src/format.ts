export function formatAmount(cents: number, currency: string): string {
  return `${currency}${(cents / 100).toFixed(2)}`;
}
