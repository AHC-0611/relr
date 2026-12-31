import { describe, expect, it } from "vitest";
import { normalizeListingUrl } from "@/lib/url";

const ok = (u: string) => {
  const r = normalizeListingUrl(u);
  if (!r.ok) throw new Error(`expected ok for ${u}: ${r.error}`);
  return r;
};
const bad = (u: string) => expect(normalizeListingUrl(u).ok, u).toBe(false);

describe("FR-02 link normalization", () => {
  it("strips tracking params and fragments, lowercases host, sorts params", () => {
    const r = ok("https://WWW.Zillow.com/homedetails/123-Main-St/1_zpid/?utm_source=x&utm_medium=y&fbclid=a&gclid=b&ref=c&msclkid=d&b=2&a=1#photos");
    expect(r.url).toBe("https://www.zillow.com/homedetails/123-Main-St/1_zpid?a=1&b=2");
    expect(r.sourceDomain).toBe("zillow.com");
  });
  it("treats trailing-slash and tracking variants as the same URL", () => {
    expect(ok("https://www.redfin.com/NY/x/home/1/").url).toBe(ok("https://www.redfin.com/NY/x/home/1?utm_campaign=z").url);
  });
  it("accepts listing pages on any public site", () => {
    for (const u of ["https://www.realtor.com/realestateandhomes-detail/1", "https://homes.com/p/1", "https://my-local-broker.co.uk/listing/9", "https://xn--80ak6aa92e.com/x"]) ok(u);
  });
  it("rejects non-https", () => {
    bad("http://zillow.com/x");
    bad("ftp://zillow.com/x");
    bad("javascript:alert(1)");
    bad("zillow.com/x");
  });
  it("rejects IP literals and private hosts", () => {
    for (const u of [
      "https://127.0.0.1/x", "https://10.0.0.5/x", "https://192.168.1.1/x", "https://169.254.169.254/latest/meta-data",
      "https://[::1]/x", "https://[fd00::1]/x", "https://2130706433/x", "https://0x7f000001/x",
      "https://localhost/x", "https://foo.localhost/x", "https://printer.local/x", "https://db.internal/x", "https://intranet/x",
    ]) bad(u);
  });
  it("rejects shorteners, credentials, odd ports and blocklisted domains", () => {
    bad("https://bit.ly/abc");
    bad("https://t.co/abc");
    bad("https://www.tinyurl.com/abc");
    bad("https://user:pass@zillow.com/x");
    bad("https://zillow.com:8443/x");
    bad("https://grabify.link/x");
  });
  it("accepts :443 explicitly", () => {
    expect(ok("https://zillow.com:443/x").url).toBe("https://zillow.com/x");
  });
});
