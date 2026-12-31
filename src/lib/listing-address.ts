/**
 * Reads a street address out of a listing link's own text (its path), so people don't have to type it.
 * Pure string work: it never visits the link (PRD FR-01, no scraping). Runs in the browser and on the server.
 *
 * Supported shapes (others return null and the person types the address):
 *   zillow.com/homedetails/123-Main-St-Massapequa-NY-11758/12345_zpid/
 *   realtor.com/realestateandhomes-detail/40-Hilton-Ave_Garden-City_NY_11530_M12345-67890
 *   trulia.com/home/123-main-st-massapequa-ny-11758-12345
 *   trulia.com/p/ny/massapequa/123-main-st-massapequa-ny-11758--2012345
 *   redfin.com/NY/Massapequa/123-Main-St-11758/home/12345   (also /unit-2B/)
 *   homes.com/property/9-clocks-blvd-seaford-ny/abc123/
 *   …and any link whose path holds "<number>-<street>-<city>-<ST>-<ZIP>"
 */

export interface ParsedAddress {
  street: string;
  unit: string | null;
  city: string;
  state: string;
  postalCode: string | null;
}

const STATES = new Set([
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT",
  "NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY",
]);

const SUFFIXES = new Set([
  "st","street","ave","avenue","av","rd","road","dr","drive","ln","lane","ct","court","pl","place","blvd","boulevard","ter","terrace","cir","circle",
  "pkwy","parkway","hwy","highway","tpke","turnpike","way","trl","trail","sq","square","path","walk","expy","hts","pt","point","loop","row","run",
  "aly","alley","xing","crossing","pike","plz","plaza","cv","cove","holw","hollow","rdg","ridge","grn","green","mnr","manor","bnd","bend","vw","view",
]);
const DIRECTIONS = new Set(["n","s","e","w","ne","nw","se","sw","north","south","east","west"]);
const UNIT_WORDS = new Set(["apt","unit","ste","suite","#","fl","floor","bldg"]);

function title(w: string) {
  if (/^\d/.test(w)) return w.toUpperCase();
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}
const words = (s: string) => s.split(/[-_\s+]+/).map((w) => w.trim()).filter(Boolean);

/** Splits "123 main st massapequa" into street + city at the last street suffix (plus a trailing direction). */
function splitStreetCity(tokens: string[]): { street: string[]; unit: string[]; city: string[] } | null {
  if (!tokens.length || !/^\d+[a-z]?$/i.test(tokens[0])) return null;
  let cut = -1;
  for (let i = tokens.length - 1; i >= 1; i--) {
    if (SUFFIXES.has(tokens[i].toLowerCase())) {
      cut = i;
      break;
    }
  }
  if (cut < 0) return null;
  let end = cut + 1;
  if (end < tokens.length && DIRECTIONS.has(tokens[end].toLowerCase())) end++;
  const street = tokens.slice(0, end);
  const unit: string[] = [];
  if (end < tokens.length && UNIT_WORDS.has(tokens[end].toLowerCase()) && end + 1 < tokens.length) {
    unit.push(tokens[end], tokens[end + 1]);
    end += 2;
  }
  const city = tokens.slice(end);
  if (!city.length) return null;
  return { street, unit, city };
}

function fromTokens(tokens: string[]): ParsedAddress | null {
  // Find "... ST ZIP" or "... ST" from the end
  let i = tokens.length - 1;
  let zip: string | null = null;
  if (/^\d{5}$/.test(tokens[i] ?? "")) {
    zip = tokens[i];
    i--;
  }
  const st = (tokens[i] ?? "").toUpperCase();
  if (!STATES.has(st)) return null;
  const rest = tokens.slice(0, i);
  const parts = splitStreetCity(rest);
  if (!parts) return null;
  return build(parts.street, parts.unit, parts.city, st, zip);
}

function build(street: string[], unit: string[], city: string[], state: string, zip: string | null): ParsedAddress | null {
  if (!street.length || !city.length) return null;
  const u = unit.length ? `${title(unit[0] === "#" ? "Unit" : unit[0])} ${unit.slice(1).join(" ").toUpperCase()}` : null;
  return { street: street.map(title).join(" "), unit: u, city: city.map(title).join(" "), state, postalCode: zip };
}

export function parseAddressFromListingUrl(input: string): ParsedAddress | null {
  let u: URL;
  try {
    u = new URL((input ?? "").trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const segs = u.pathname.split("/").filter(Boolean).map((s) => decodeURIComponent(s));

  // Realtor.com: underscores separate street_city_ST_zip
  if (host.endsWith("realtor.com")) {
    const seg = segs.find((s) => /_[A-Z]{2}_\d{5}/i.test(s));
    if (seg) {
      const [street, city, st, zip] = seg.split("_");
      const sw = words(street);
      const unitIdx = sw.findIndex((w) => UNIT_WORDS.has(w.toLowerCase()));
      const streetW = unitIdx > 0 ? sw.slice(0, unitIdx) : sw;
      const unitW = unitIdx > 0 ? sw.slice(unitIdx) : [];
      if (STATES.has((st ?? "").toUpperCase()) && /^\d+/.test(streetW[0] ?? "")) return build(streetW, unitW, words(city), st.toUpperCase(), /^\d{5}$/.test(zip ?? "") ? zip : null);
    }
  }

  // Redfin: /ST/City/123-Main-St-11758/[unit-2B/]home/123
  if (host.endsWith("redfin.com") && segs.length >= 3 && STATES.has(segs[0].toUpperCase())) {
    const streetSeg = words(segs[2]);
    const zip = /^\d{5}$/.test(streetSeg[streetSeg.length - 1] ?? "") ? streetSeg.pop()! : null;
    const unitSeg = segs[3]?.toLowerCase().startsWith("unit-") ? ["Unit", segs[3].slice(5)] : [];
    if (/^\d+/.test(streetSeg[0] ?? "")) return build(streetSeg, unitSeg, words(segs[1]), segs[0].toUpperCase(), zip);
  }

  // Generic: any path segment shaped like "<number>-<street>-<city>-<ST>[-<ZIP>][-<listing id>]"
  for (const seg of segs) {
    let tokens = words(seg);
    if (tokens.length < 4 || !/^\d+[a-z]?$/i.test(tokens[0])) continue;
    // Drop trailing listing ids (Trulia "-12345", "--2012345", Zillow "_zpid") after a ZIP or state
    while (tokens.length > 4 && /^\d+$/.test(tokens[tokens.length - 1]) && !/^\d{5}$/.test(tokens[tokens.length - 1])) tokens = tokens.slice(0, -1);
    const zipAt = tokens.findIndex((t, i) => i > 2 && /^\d{5}$/.test(t) && STATES.has((tokens[i - 1] ?? "").toUpperCase()));
    if (zipAt > 0) tokens = tokens.slice(0, zipAt + 1);
    const parsed = fromTokens(tokens);
    if (parsed) return parsed;
  }
  return null;
}
