import { describe, expect, it } from "vitest";
import { parseAddressFromListingUrl as p } from "@/lib/listing-address";

describe("reading the address from a listing link", () => {
  it("Zillow", () => {
    expect(p("https://www.zillow.com/homedetails/123-Main-St-Massapequa-NY-11758/31234567_zpid/")).toEqual({ street: "123 Main St", unit: null, city: "Massapequa", state: "NY", postalCode: "11758" });
    expect(p("https://www.zillow.com/homedetails/45-N-Park-Ave-APT-2B-Rockville-Centre-NY-11570/2077_zpid/?utm_source=share")).toEqual({ street: "45 N Park Ave", unit: "Apt 2B", city: "Rockville Centre", state: "NY", postalCode: "11570" });
  });
  it("Realtor.com", () => {
    expect(p("https://www.realtor.com/realestateandhomes-detail/40-Hilton-Ave_Garden-City_NY_11530_M30821-55555")).toEqual({ street: "40 Hilton Ave", unit: null, city: "Garden City", state: "NY", postalCode: "11530" });
  });
  it("Trulia (both link styles)", () => {
    expect(p("https://www.trulia.com/home/9-clocks-blvd-seaford-ny-11783-30012345")).toMatchObject({ street: "9 Clocks Blvd", city: "Seaford", state: "NY", postalCode: "11783" });
    expect(p("https://www.trulia.com/p/ny/massapequa/123-main-st-massapequa-ny-11758--2012345")).toMatchObject({ street: "123 Main St", city: "Massapequa", state: "NY", postalCode: "11758" });
  });
  it("Redfin, with and without a unit", () => {
    expect(p("https://www.redfin.com/NY/Massapequa/123-Main-St-11758/home/20981234")).toEqual({ street: "123 Main St", unit: null, city: "Massapequa", state: "NY", postalCode: "11758" });
    expect(p("https://www.redfin.com/NY/Long-Beach/200-W-Broadway-11561/unit-4C/home/123")).toMatchObject({ street: "200 W Broadway", unit: "Unit 4C", city: "Long Beach" });
  });
  it("Homes.com (no ZIP in the link)", () => {
    expect(p("https://www.homes.com/property/9-clocks-blvd-seaford-ny/abc123def/")).toEqual({ street: "9 Clocks Blvd", unit: null, city: "Seaford", state: "NY", postalCode: null });
  });
  it("other cities and states", () => {
    expect(p("https://www.zillow.com/homedetails/1600-S-Lamar-Blvd-Austin-TX-78704/1_zpid/")).toMatchObject({ street: "1600 S Lamar Blvd", city: "Austin", state: "TX", postalCode: "78704" });
    expect(p("https://www.zillow.com/homedetails/77-Ocean-Pkwy-E-Brooklyn-NY-11218/9_zpid/")).toMatchObject({ street: "77 Ocean Pkwy E", city: "Brooklyn", state: "NY" });
  });
  it("returns null when the link has no address", () => {
    expect(p("https://www.zillow.com/b/12345/")).toBeNull();
    expect(p("https://www.compass.com/listing/abcdef/")).toBeNull();
    expect(p("not a url")).toBeNull();
  });
});
