import { inLaunchMarket, resolvePlace, slugify } from "../places";

/** Address standardization seam (PRD Builder Instruction 2). Swap the mock for USPS / Smarty / Google in prod. */

export interface AddressInput {
  street: string;
  unit?: string | null;
  city: string;
  state: string;
  postalCode: string;
}

export interface NormalizedAddress {
  streetAddress: string; // "123 Main St"
  unit: string | null; // "Apt 2B"
  city: string;
  county: string | null;
  state: string;
  postalCode: string;
  canonicalKey: string; // "123 main st|apt 2b|massapequa|ny"
  slug: string; // "123-main-st-apt-2b"
}

export type AddressResult = { ok: true; address: NormalizedAddress } | { ok: false; error: string };

export interface AddressNormalizer {
  normalize(input: AddressInput): Promise<AddressResult>;
}

const SUFFIX: Record<string, string> = {
  street: "St", st: "St", str: "St", avenue: "Ave", ave: "Ave", av: "Ave", road: "Rd", rd: "Rd",
  drive: "Dr", dr: "Dr", lane: "Ln", ln: "Ln", court: "Ct", ct: "Ct", place: "Pl", pl: "Pl",
  boulevard: "Blvd", blvd: "Blvd", terrace: "Ter", ter: "Ter", circle: "Cir", cir: "Cir",
  parkway: "Pkwy", pkwy: "Pkwy", highway: "Hwy", hwy: "Hwy", turnpike: "Tpke", tpke: "Tpke",
  way: "Way", trail: "Trl", trl: "Trl", square: "Sq", sq: "Sq", path: "Path", walk: "Walk",
  expressway: "Expy", expy: "Expy", heights: "Hts", hts: "Hts", point: "Pt", pt: "Pt",
};
const DIRECTIONAL: Record<string, string> = {
  north: "N", n: "N", south: "S", s: "S", east: "E", e: "E", west: "W", w: "W",
  northeast: "NE", ne: "NE", northwest: "NW", nw: "NW", southeast: "SE", se: "SE", southwest: "SW", sw: "SW",
};
const UNIT_WORDS: Record<string, string> = { apt: "Apt", apartment: "Apt", unit: "Unit", ste: "Ste", suite: "Ste", fl: "Fl", floor: "Fl", "#": "Unit" };

function titleWord(w: string) {
  if (/^\d/.test(w)) return w.toUpperCase(); // 12B, 3rd -> 3RD handled below
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function standardizeStreet(street: string): { street: string; unitFromStreet: string | null } {
  let s = street.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  let unitFromStreet: string | null = null;
  const um = s.match(/\s(?:(apt|apartment|unit|ste|suite|fl|floor)\s*|#\s*)([a-z0-9-]+)$/i);
  if (um) {
    const word = um[1] ? UNIT_WORDS[um[1].toLowerCase()] : "Unit";
    unitFromStreet = `${word} ${um[2].toUpperCase()}`;
    s = s.slice(0, um.index).trim();
  }
  const words = s.split(" ");
  const out = words.map((w, i) => {
    const lw = w.toLowerCase();
    if (i > 0 && i === words.length - 1 && SUFFIX[lw]) return SUFFIX[lw];
    if (i > 0 && i < words.length - 1 && SUFFIX[lw] && DIRECTIONAL[words[words.length - 1].toLowerCase()]) return SUFFIX[lw];
    if ((i === 1 || i === words.length - 1) && DIRECTIONAL[lw]) return DIRECTIONAL[lw];
    if (/^\d+(st|nd|rd|th)$/i.test(w)) return w.toLowerCase();
    return titleWord(w);
  });
  return { street: out.join(" "), unitFromStreet };
}

function standardizeUnit(unit: string): string {
  const u = unit.replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  const m = u.match(/^(?:(apt|apartment|unit|ste|suite|fl|floor)\s*|#\s*)?([a-z0-9-]+)$/i);
  if (!m) return u;
  const word = m[1] ? UNIT_WORDS[m[1].toLowerCase()] : "Unit";
  return `${word} ${m[2].toUpperCase()}`;
}

/** Deterministic mock: any U.S. city; ZIPs are cross-checked only for places in the static list. No network calls. */
export class MockAddressNormalizer implements AddressNormalizer {
  async normalize(input: AddressInput): Promise<AddressResult> {
    const rawStreet = (input.street ?? "").trim();
    if (!/^\d+[a-z]?(-\d+)?\s+\S+/i.test(rawStreet)) {
      return { ok: false, error: "Enter a street address that starts with a house number, like “123 Main St”." };
    }
    if (rawStreet.length > 120) return { ok: false, error: "That street address is too long." };
    const state = (input.state ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(state)) return { ok: false, error: "Use the two-letter state code, like NY." };
    let zip = (input.postalCode ?? "").trim().slice(0, 5);
    if (zip && !/^\d{5}$/.test(zip)) return { ok: false, error: "Enter a 5-digit ZIP code, or leave it blank." };

    const place = resolvePlace(input.city ?? "", state);
    if (!place) return { ok: false, error: "Check the city and state." };
    if (!inLaunchMarket(place)) return { ok: false, error: "We're only open in our launch market right now." };
    if (!zip && place.zips.length === 1) zip = place.zips[0];
    if (zip && place.zips.length && !place.zips.includes(zip)) {
      return { ok: false, error: `That ZIP code doesn't match ${place.city}, ${place.state}.` };
    }

    const { street, unitFromStreet } = standardizeStreet(rawStreet);
    const unitRaw = (input.unit ?? "").trim();
    const unit = unitRaw ? standardizeUnit(unitRaw) : unitFromStreet;

    // ZIP is left out of the key: some listing links don't include it, and street + unit + city + state is unique enough
    const canonicalKey = [street, unit ?? "", place.city, place.state].map((p) => p.toLowerCase()).join("|");
    const slug = slugify(unit ? `${street} ${unit}` : street);
    return {
      ok: true,
      address: { streetAddress: street, unit, city: place.city, county: place.county || null, state: place.state, postalCode: zip, canonicalKey, slug },
    };
  }
}
