import { processPayment } from '../src/services/payment';

export async function chargesOnce() {
  const order = { id: 'a', amount: 10 };
  return processPayment(order);
}
