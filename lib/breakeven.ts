export type CostRange = { low: number; high: number };

export function requiredReduction(price: number, cost: CostRange) {
  if (!(price > 0) || !(cost.low > 0) || !(cost.high >= cost.low)) return null;
  return { best: price / cost.high, worst: price / cost.low };
}

export function highestPrice(reduction: number, cost: CostRange) {
  return { low: cost.low * reduction, high: cost.high * reduction };
}

export const percent = (n: number) => {
  const p = n * 100;
  return p > 0 && p < 1 ? "under 1%" : `${Math.round(p)}%`;
};

export const dollars = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export const span = (low: number, high: number, show: (n: number) => string) =>
  show(low) === show(high) ? show(low) : `${show(low)} to ${show(high)}`;
