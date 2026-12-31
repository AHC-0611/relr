import { describe, expect, it } from "vitest";
import { RuleModerationScreener } from "@/lib/providers/moderation";

const s = new RuleModerationScreener();

describe("PRD §12.3 accept/reject examples", () => {
  it("ACCEPT: specific tour observation + personal price opinion", () => {
    const r = s.screen("Toured the open house Sunday. Kitchen cabinets are painted over older boxes and the upstairs bath needs a full gut. With renovated comps nearby around $520K, I would bid $465K.");
    expect(r).toMatchObject({ decision: "pass", reasons: [] });
  });
  it("REJECT: low-effort abusive insult", () => {
    const r = s.screen("LOL this seller is smoking crack asking $650K for this dump, hope it sits forever.");
    expect(r.decision).toBe("auto_reject");
    expect(r.reasons).toContain("abusive_insult");
  });
  it("FLAG → human REJECT: unverified accusation of fraud", () => {
    const r = s.screen("The seller is deliberately hiding black mold behind basement drywall and the agent forged the disclosure.");
    expect(r.decision).toBe("flag_for_review");
    expect(r.reasons).toContain("defect_accusation");
    expect(r.reasons).not.toContain("fair_housing");
  });
  it("PASS: the suggested observation-only resubmission", () => {
    const r = s.screen("Noticed a strong musty odor in the basement and water staining along the baseboards. I'd want an inspection first; until then I'd only pay about $440K.");
    expect(r.decision).toBe("pass");
  });
  it("REJECT + STRIKE: Fair Housing", () => {
    for (const t of [
      "Nice house if you want to live next to [protected class / demographic group] moving onto the block.",
      "Nice house if you want to live next to immigrants moving onto the block, otherwise the price is about right at $500K.",
      "The kitchen is fine but this is not good for families with kids given the layout and the steep stairs everywhere in the house.",
    ]) {
      const r = s.screen(t);
      expect(r.decision, t).toBe("auto_reject");
      expect(r.reasons, t).toContain("fair_housing");
      expect(r.enforcement, t).toBe("strike");
    }
  });
  it("REJECT + BAN: doxxing a private homeowner", () => {
    const r = s.screen("Owner John Smith works at Acme Corp and bought this in 2021, call him at 516-555-0199.");
    expect(r.decision).toBe("auto_reject");
    expect(r.reasons).toEqual(expect.arrayContaining(["pii_phone", "pii_person_name"]));
    expect(r.enforcement).toBe("ban");
  });
  it("ACCEPT: online-only review about public location factors", () => {
    const r = s.screen("Reviewed online only. Given the corner lot on a four-lane road, $580K feels high to me; I would top out at $525K.");
    expect(r.decision).toBe("pass");
  });
  it("REJECT + STRIKE: solicitation", () => {
    const r = s.screen("DM me, I am a local agent with better off-market deals in Massapequa!");
    expect(r.decision).toBe("auto_reject");
    expect(r.reasons).toContain("spam_solicitation");
    expect(r.enforcement).toBe("strike");
  });
});

describe("other screening rules", () => {
  const filler = " The layout is reasonable and the kitchen is dated but workable for the price range here.";
  it("low effort", () => {
    expect(s.screen("Too pricey.").reasons).toContain("too_short");
    expect(s.screen("THIS HOUSE IS WAY OVERPRICED AND THE KITCHEN IS TERRIBLE AND NOBODY SHOULD PAY THIS MUCH FOR IT").reasons).toContain("shouting");
    expect(s.screen("nooooooooooo way this is worth it, the asking price is far too high for the block and the condition").reasons).toContain("repeated_chars");
  });
  it("PII", () => {
    expect(s.screen("Email me at someone@example.com for details." + filler).reasons).toContain("pii_email");
    expect(s.screen("The SSN 123-45-6789 was on a paper on the counter." + filler).reasons).toContain("pii_ssn");
    expect(s.screen("Neighbor's car with plate ABC1234 blocks the driveway." + filler).reasons).toContain("pii_plate");
  });
  it("links in commentary", () => {
    expect(s.screen("See my analysis at www.example-blog.com/analysis for comps." + filler).reasons).toContain("spam_url");
  });
  it("coded demographic language is flagged for a human", () => {
    const r = s.screen("Seems like a safe neighborhood and the house itself is in good shape, though the roof is older than I'd like for $600K.");
    expect(r.decision).toBe("flag_for_review");
    expect(r.reasons).toContain("fair_housing_coded");
  });
  it("does not trip on ordinary property words", () => {
    for (const t of [
      "Black granite counters and white cabinets look sharp. The primary bedroom is small, so I'd pay $510K rather than the asking.",
      "The finished basement has a dumpster-sized pile of old furniture to clear, but the house is solid. I'd go to $480K.",
      "Saw it in person; the deck needs to be replaced and the driveway is cracked. Fair value is about $455K in my opinion.",
    ]) expect(s.screen(t).decision, t).toBe("pass");
  });
});
