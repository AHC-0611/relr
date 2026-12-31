import { describe, expect, it } from "vitest";
import { decrypt, encrypt, lookupHash } from "@/lib/crypto";
import { MockAddressNormalizer } from "@/lib/providers/address";
import { median } from "@/lib/reviews";

const n = new MockAddressNormalizer();

describe("AddressNormalizer mock (FR-03)", () => {
  it("standardizes variants to one canonical key", async () => {
    const a = await n.normalize({ street: "123 Main Street", city: "massapequa", state: "ny", postalCode: "11758" });
    const b = await n.normalize({ street: "123 main st.", city: "Massapequa", state: "NY", postalCode: "11758-1234" });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.address.canonicalKey).toBe(b.address.canonicalKey);
      expect(a.address.streetAddress).toBe("123 Main St");
      expect(a.address.slug).toBe("123-main-st");
    }
  });
  it("extracts units and directionals", async () => {
    const a = await n.normalize({ street: "45 North Park Avenue Apt 2b", city: "Rockville Centre", state: "NY", postalCode: "11570" });
    expect(a.ok && a.address.streetAddress).toBe("45 N Park Ave");
    expect(a.ok && a.address.unit).toBe("Apt 2B");
    expect(a.ok && a.address.slug).toBe("45-n-park-ave-apt-2b");
  });
  it("accepts any U.S. town; checks ZIPs only for known towns", async () => {
    const boise = await n.normalize({ street: "1 Main St", city: "boise", state: "id", postalCode: "83702" });
    expect(boise.ok && boise.address.city).toBe("Boise");
    expect((await n.normalize({ street: "1 Main St", city: "Massapequa", state: "NY", postalCode: "11510" })).ok).toBe(false);
    expect((await n.normalize({ street: "Main St", city: "Massapequa", state: "NY", postalCode: "11758" })).ok).toBe(false);
    expect((await n.normalize({ street: "1 Main St", city: "Boise", state: "ZZ", postalCode: "83702" })).ok).toBe(false);
  });
  it("LAUNCH_MARKET limits to one county when set", async () => {
    process.env.LAUNCH_MARKET = "Nassau County, NY";
    try {
      expect((await n.normalize({ street: "1 Pike St", city: "Seattle", state: "WA", postalCode: "98101" })).ok).toBe(false);
      expect((await n.normalize({ street: "1 Main St", city: "Massapequa", state: "NY", postalCode: "11758" })).ok).toBe(true);
    } finally {
      process.env.LAUNCH_MARKET = "";
    }
  });
});

describe("crypto & stats", () => {
  it("AES-256-GCM round trip with random IV", () => {
    const a = encrypt("someone@example.com");
    const b = encrypt("someone@example.com");
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(decrypt(a)).toBe("someone@example.com");
    const tampered = Buffer.from(a);
    tampered[tampered.length - 1] ^= 1;
    expect(() => decrypt(tampered)).toThrow();
  });
  it("lookup hashes are keyed and stable", () => {
    expect(lookupHash("x")).toBe(lookupHash("x"));
    expect(lookupHash("x")).not.toBe(lookupHash("y"));
  });
  it("median", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([400_000, 500_000])).toBe(450_000);
  });
});
