import data from "../../data/census-places.json";
import states from "../../data/us-states.json";
import { config, LIMITS } from "./config";

export interface Place {
  city: string;
  state: string;
  county: string;
  population: number;
  zips: string[];
}

export const PLACES: Place[] = (data as { places: Place[] }).places;

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const US_STATES: string[] = states as string[];

/** "  new  hyde PARK " -> "New Hyde Park" */
export function cleanCity(city: string): string {
  return (city ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
}

/**
 * Any U.S. city works. A known place (data/census-places.json) brings its county, population and ZIPs;
 * an unknown one is accepted as typed. Returns null only for an invalid city or state.
 */
export function resolvePlace(city: string, state: string): Place | null {
  const st = (state ?? "").trim().toUpperCase();
  const c = cleanCity(city);
  if (!US_STATES.includes(st) || !/^[A-Za-z][A-Za-z .'-]{1,48}$/.test(c)) return null;
  return findPlace(c, st) ?? { city: c, state: st, county: "", population: Number.POSITIVE_INFINITY, zips: [] };
}

export function findPlace(city: string, state: string): Place | null {
  const c = city.trim().toLowerCase();
  const s = state.trim().toUpperCase();
  return PLACES.find((p) => p.city.toLowerCase() === c && p.state === s) ?? null;
}

export function findPlaceBySlug(state: string, citySlug: string): Place | null {
  const s = state.toUpperCase();
  return PLACES.find((p) => p.state === s && slugify(p.city) === citySlug) ?? null;
}

/** Places a reviewer may pick as their shopping market (launch market only, if configured). */
export function marketPlaces(): Place[] {
  const lm = config.launchMarket;
  const list = lm ? PLACES.filter((p) => p.state === lm.state && p.county.toLowerCase() === lm.county.toLowerCase()) : PLACES;
  return [...list].sort((a, b) => a.city.localeCompare(b.city));
}

export function inLaunchMarket(place: Place): boolean {
  const lm = config.launchMarket;
  if (!lm) return true;
  if (!place.county) return false;
  return place.state === lm.state && place.county.toLowerCase() === lm.county.toLowerCase();
}

/** Small-market rule (PRD §5.4): towns under 15,000 people roll up to "{County} County". */
export function pseudonymRegionFor(place: Place): string {
  return place.county && place.population < LIMITS.smallTownPopulation ? `${place.county} County` : place.city;
}
