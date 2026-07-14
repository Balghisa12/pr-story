import { processPayment, Order } from '../services/payment';
import { router } from './router';

export async function checkoutHandler(order: Order) {
  return processPayment(order);
}

router.post('/checkout', checkoutHandler);
