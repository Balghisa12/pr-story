export interface Charge { orderId: string; amount: number; }

const charges: Charge[] = [];

export async function saveCharge(orderId: string, amount: number): Promise<Charge> {
  const c = { orderId, amount };
  charges.push(c);
  return c;
}
