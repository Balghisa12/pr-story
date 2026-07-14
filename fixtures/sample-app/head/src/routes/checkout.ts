import { processPayment, Order } from '../services/payment';
import { router } from './router';

export async function checkoutHandler(order: Order) {
  return processPayment(order, 'idem-' + order.id);
}

router.post('/checkout', checkoutHandler);
