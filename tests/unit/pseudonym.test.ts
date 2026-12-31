import { describe, expect, it } from "vitest";
import { BUDGET_BANDS, bandBySlug, bandForAmount } from "@/lib/budget";
import { findPlace, pseudonymRegionFor } from "@/lib/places";
import { formatPseudonym, pseudonymSlug } from "@/lib/pseudonym";

describe("budget bands (§5.4)", () => {
  it("has the fixed band list", () => {
    expect(BUDGET_BANDS.map((b) => b.label)).toEqual([
      "$250K", "$300K", "$350K", "$400K", "$450K", "$500K", "$550K", "$600K", "$650K", "$700K", "$750K", "$800K", "$850K", "$900K", "$950K", "$1M",
      "$1.25M", "$1.5M", "$1.75M", "$2M", "$2M+",
    ]);
  });
  it("maps amounts and slugs", () => {
    expect(bandForAmount(280_000).label).toBe("$250K");
    expect(bandForAmount(529_000).label).toBe("$500K");
    expect(bandForAmount(1_100_000).label).toBe("$1M");
    expect(bandForAmount(1_300_000).label).toBe("$1.25M");
    expect(bandForAmount(5_000_000).label).toBe("$2M+");
    expect(bandBySlug("1-25m")?.label).toBe("$1.25M");
    expect(bandBySlug("2m-plus")?.label).toBe("$2M+");
  });
});

describe("pseudonyms (FR-06)", () => {
  it("formats like the PRD example", () => {
    expect(formatPseudonym("Massapequa", "ny", "$500K", 1)).toBe("Massapequa NY Buyer, $500K #1");
    expect(pseudonymSlug("Massapequa", "NY", "500k", 1)).toBe("massapequa-ny-buyer-500k-1");
  });
  it("rolls towns under 15,000 up to the county", () => {
    expect(pseudonymRegionFor(findPlace("Sea Cliff", "NY")!)).toBe("Nassau County");
    expect(pseudonymRegionFor(findPlace("Massapequa", "NY")!)).toBe("Massapequa");
    expect(pseudonymSlug("Nassau County", "NY", "750k", 3)).toBe("nassau-county-ny-buyer-750k-3");
  });
});
