/** Fixed budget bands (PRD §5.4). */

export interface BudgetBand {
  label: string; // "$500K"
  slug: string; // "500k"
  min: number; // inclusive lower bound of the band (USD)
}

function k(n: number) {
  return n >= 1_000_000 ? `$${trim(n / 1_000_000)}M` : `$${n / 1000}K`;
}
function trim(x: number) {
  return Number.isInteger(x) ? String(x) : String(x).replace(/0+$/, "");
}
function slugOf(label: string) {
  return label.replace("$", "").replace("+", "-plus").replace(".", "-").toLowerCase();
}

function buildBands(): BudgetBand[] {
  const out: BudgetBand[] = [{ label: "$250K", slug: "250k", min: 0 }];
  for (let v = 300_000; v <= 1_000_000; v += 50_000) out.push({ label: k(v), slug: slugOf(k(v)), min: v });
  for (let v = 1_250_000; v <= 2_000_000; v += 250_000) out.push({ label: k(v), slug: slugOf(k(v)), min: v });
  out.push({ label: "$2M+", slug: "2m-plus", min: 2_000_001 });
  return out;
}

export const BUDGET_BANDS: BudgetBand[] = buildBands();

export function bandByLabel(label: string) {
  return BUDGET_BANDS.find((b) => b.label === label) ?? null;
}
export function bandBySlug(slug: string) {
  return BUDGET_BANDS.find((b) => b.slug === slug.toLowerCase()) ?? null;
}
/** Band for a budget amount: the highest band whose lower bound is <= amount. */
export function bandForAmount(usd: number): BudgetBand {
  let found = BUDGET_BANDS[0];
  for (const b of BUDGET_BANDS) if (usd >= b.min) found = b;
  return found;
}
