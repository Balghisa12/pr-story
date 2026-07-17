import { formatAmount } from '../src/format';

export function testFormat(): boolean {
  return formatAmount(100, '$') === '$1.00';
}
