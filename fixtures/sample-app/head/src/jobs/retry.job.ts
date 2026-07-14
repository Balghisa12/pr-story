import { processPayment, Order } from '../services/payment';

export async function retryCharge(order: Order) {
  return processPayment(order, order.id);
}
