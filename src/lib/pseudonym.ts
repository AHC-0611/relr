import { slugify } from "./places";

/** `{Region} {ST} Buyer, ${BudgetBand} #{n}` — e.g. "Massapequa NY Buyer, $500K #1" (PRD §5.4, FR-06) */
export function formatPseudonym(region: string, state: string, bandLabel: string, n: number): string {
  return `${region} ${state.toUpperCase()} Buyer, ${bandLabel} #${n}`;
}

/** "massapequa-ny-buyer-500k-1" (PRD §13) */
export function pseudonymSlug(region: string, state: string, bandSlug: string, n: number): string {
  return slugify(`${region} ${state} buyer ${bandSlug} ${n}`);
}
