// Profit the app suggests on top of cost when it recommends a selling price.
export const DEFAULT_MARGIN = 0.2;

// A selling price with the default profit, rounded up to a figure a shop
// would actually charge: whole rupees, then 5s above 100 and 10s above 1,000.
export function suggestPrice(cost: number, margin = DEFAULT_MARGIN): number | null {
  if (!(cost > 0)) return null;
  const raw = cost * (1 + margin);
  const step = raw >= 1000 ? 10 : raw >= 100 ? 5 : 1;
  return Math.ceil(raw / step - 1e-9) * step;
}

// Profit on one sale at this price, as rupees and percent of cost.
export function profitOf(price: number, cost: number): { amount: number; percent: number } | null {
  if (!(cost > 0) || !(price >= 0)) return null;
  const amount = Math.round((price - cost) * 100) / 100;
  return { amount, percent: Math.round((amount / cost) * 100) };
}
