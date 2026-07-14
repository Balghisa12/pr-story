import { saveCharge, Charge } from '../db/payments.repo';

export interface Order { id: string; amount: number; }

export async function processPayment(order: Order): Promise<Charge> {
  return saveCharge(order.id, order.amount);
}
