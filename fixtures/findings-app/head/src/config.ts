let cache: number | null = null;

export function getRate(): number {
  if (cache !== null) return cache;
  cache = Number(process.env.RATE ?? '1.0');
  return cache;
}

export function computeTax(cents: number): number {
  return Math.round(cents * getRate());
}
