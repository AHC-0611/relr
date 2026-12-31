export function usd(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function shortUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, "")}M`;
  return `$${Math.round(n / 1000)}K`;
}

export function date(d: Date | string | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export function addressLine(a: { street?: string; streetAddress?: string; unit?: string | null; city: string; state: string }) {
  const street = a.street ?? a.streetAddress ?? "";
  return `${street}${a.unit ? `, ${a.unit}` : ""}, ${a.city}, ${a.state}`;
}

export function hoursSince(d: Date) {
  return (Date.now() - new Date(d).getTime()) / 3_600_000;
}
