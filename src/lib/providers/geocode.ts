/**
 * Map locations for property pins. Looks up the typed/parsed street address (never the listing link) with the
 * free U.S. Census Bureau geocoder (no key). GEOCODER=census (default when deployed) | mock | off.
 */

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface Geocoder {
  locate(a: { street: string; city: string; state: string; postalCode?: string | null }): Promise<GeoPoint | null>;
}

export class CensusGeocoder implements Geocoder {
  async locate(a: { street: string; city: string; state: string; postalCode?: string | null }) {
    const line = `${a.street}, ${a.city}, ${a.state}${a.postalCode ? ` ${a.postalCode}` : ""}`;
    const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(line)}`;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(url, { signal: ctrl.signal, cache: "no-store", headers: { Accept: "application/json" } });
      clearTimeout(t);
      if (!res.ok) return null;
      const j = (await res.json()) as { result?: { addressMatches?: { coordinates?: { x: number; y: number } }[] } };
      const c = j.result?.addressMatches?.[0]?.coordinates;
      return c && Number.isFinite(c.x) && Number.isFinite(c.y) ? { latitude: c.y, longitude: c.x } : null;
    } catch {
      return null;
    }
  }
}

/** Deterministic stand-in for tests and offline dev: a point near Nassau County, NY, spread by address. */
export class MockGeocoder implements Geocoder {
  async locate(a: { street: string; city: string; state: string }) {
    let h = 0;
    for (const ch of `${a.street}|${a.city}|${a.state}`.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return { latitude: 40.70 + ((h % 1000) / 1000) * 0.16, longitude: -73.70 + (((h >>> 10) % 1000) / 1000) * -0.30 };
  }
}

export class NoGeocoder implements Geocoder {
  async locate() {
    return null;
  }
}

let g: Geocoder | undefined;
export function geocoder(): Geocoder {
  if (g) return g;
  const choice = process.env.GEOCODER || (process.env.NODE_ENV === "test" ? "mock" : "census");
  g = choice === "mock" ? new MockGeocoder() : choice === "off" ? new NoGeocoder() : new CensusGeocoder();
  return g;
}
