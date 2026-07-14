import { processPayment } from '../src/services/payment';

export async function chargesOnce() {
  const order = { id: 'a', amount: 10 };
  return processPayment(order, 'k');
}

export async function dedupsRepeatedCharges() {
  const order = { id: 'b', amount: 20 };
  await processPayment(order, 'dup');
  return processPayment(order, 'dup');
}
