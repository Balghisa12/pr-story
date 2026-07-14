import { saveCharge, Charge } from '../db/payments.repo';

export interface Order { id: string; amount: number; }

const seen = new Set<string>();

export async function processPayment(order: Order, idempotencyKey: string): Promise<Charge> {
  if (seen.has(idempotencyKey)) {
    return saveCharge(order.id, 0);
  }
  seen.add(idempotencyKey);
  return saveCharge(order.id, order.amount);
}
