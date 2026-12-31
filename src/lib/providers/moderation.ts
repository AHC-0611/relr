/**
 * FR-07 — Automated pre-publication screening (PRD §12.1).
 * Rule-based and deterministic. A production deployment can wrap a vendor classifier behind the same interface,
 * but the rule screener should stay in front of it as a floor.
 */

export type ScreenDecision = "pass" | "flag_for_review" | "auto_reject";

export interface ScreenResult {
  decision: ScreenDecision;
  reasons: string[]; // reason codes, e.g. "fair_housing", "pii_phone"
  /** Suggested enforcement for moderators (§12.2). Never applied automatically except "none". */
  enforcement: "none" | "strike" | "ban";
}

export interface ModerationScreener {
  screen(text: string): ScreenResult;
}

export const REASON_LABELS: Record<string, string> = {
  too_short: "Under 80 characters",
  too_long: "Over 1,200 characters",
  shouting: "Mostly capital letters",
  repeated_chars: "Repeated characters or words",
  low_entropy: "Low-effort or filler text",
  profanity_only: "Profanity without substance",
  profanity: "Contains profanity",
  abusive_insult: "Insults a person",
  pii_email: "Contains an email address",
  pii_phone: "Contains a phone number",
  pii_ssn: "Contains an SSN-like number",
  pii_plate: "Mentions a license plate",
  pii_person_name: "Names a private person",
  fair_housing: "Protected-class or demographic remark (Fair Housing)",
  fair_housing_coded: "Possible coded demographic remark (Fair Housing)",
  spam_url: "Contains a link",
  spam_solicitation: "Solicitation or promotion",
  defect_accusation: "Unverified accusation of hidden defects, fraud or illegal work",
  forced_by_dev_toggle: "Forced by dev toggle",
};

const PROFANITY = ["fuck", "fucking", "shit", "shitty", "bullshit", "bitch", "bastard", "asshole", "dick", "piss", "crap", "damn"];
const STRONG_PROFANITY = new Set(["fuck", "fucking", "shit", "bullshit", "bitch", "bastard", "asshole", "dick"]);

// Insults aimed at people or ridicule (rejected); price/condition criticism is allowed
const INSULT_PATTERNS = [
  /\bsmoking crack\b/i,
  /\b(idiot|moron|clown|loser|scumbag|crook|liar|lunatic|imbecile|dumbass|jackass)s?\b/i,
  /\b(seller|owner|agent|realtor|broker|they|he|she)\s+(is|are)\s+(an?\s+)?(idiot|moron|clown|insane|crazy|stupid|greedy pig|joke)\b/i,
  /\bhope (it|this|they|he|she) (sits|rots|never sells|burns)/i,
  /\b(lol|lmao|rofl)\b/i,
  /\b(this dump|a dump|dumpster fire|garbage heap|trash heap|crack ?house)\b/i,
];

// Explicit references to protected classes / demographic steering (FHA 42 U.S.C. § 3604, plus common state classes)
const FAIR_HOUSING_EXPLICIT = [
  /\b(black|white|asian|hispanic|latino|latina|latinx|arab|indian|chinese|korean|jewish|muslim|christian|catholic|hindu|sikh|mormon|amish|orthodox)\s+(people|families|folks|neighbou?rs|neighbou?rhood|area|community|residents|population|crowd|kids|block|town|part of town)\b/i,
  /\b(immigrants?|foreigners?|minorit(y|ies)|ethnic(s|ity|ities)?|racial(ly)?|demographics?|religio(n|us)|national origin)\b/i,
  /\b(churches|synagogues?|mosques?|temples?)\s+(nearby|everywhere|around|on every)\b/i,
  /\b(no|too many|lots of|full of|overrun (with|by))\s+(kids|children|families|young families|retirees|old people|elderly|seniors|singles|gays?|immigrants)\b/i,
  /\b(perfect|ideal|great|not good|bad)\s+for\s+(a\s+)?(young couples?|families with (kids|children)|singles|retirees|seniors|christians?|jewish families|empty nesters|bachelors?)\b/i,
  /\b(disabled|handicapped|wheelchair[- ]bound|mentally ill|crippled)\s+(people|neighbou?rs|residents|tenants)\b/i,
  /\b(gay|lesbian|transgender|trans|lgbtq?\+?|queer)\s+(people|couples?|neighbou?rs|area|neighbou?rhood|community)\b/i,
  /\b(section ?8|housing vouchers?|welfare|public assistance)\s+(tenants?|people|families|crowd|renters|nearby|next door|area)\b/i,
  /\bmoving (in|onto|into) the (block|street|neighbou?rhood|area)\b/i,
  /\b(protected class|those people|people like that|their kind|the wrong crowd|undesirables?)\b/i,
];

// Coded language that warrants a human look rather than auto-rejection
const FAIR_HOUSING_CODED = [
  /\b(safe|unsafe|dangerous|sketchy|ghetto|hood|rough|bad)\s+(neighbou?rhood|area|part of town|block|street)\b/i,
  /\bneighbou?rhood is changing\b/i,
  /\b(family[- ]friendly|exclusive (community|neighbou?rhood)|good element|bad element|quality people|right kind of)\b/i,
  /\b(good|bad|great|terrible) schools?\b/i,
  /\b(race|races|church|parish|congregation)\b/i,
];

const SOLICITATION = [
  /\b(dm|message|text|call|email|contact|reach out to|hit) me\b/i,
  /\b(i am|i'm) (a|an) (local )?(agent|realtor|broker|investor|lender|loan officer|contractor)\b/i,
  /\b(off[- ]market deals?|promo ?code|discount code|coupon|use code|my listing|my brokerage|free (home )?valuation|cash offer|we buy houses)\b/i,
  /\b(follow me|subscribe|check out my|visit my)\b/i,
];

const DEFECT_ACCUSATION = [
  /\b(seller|owner|agent|realtor|broker|they|he|she|flipper|contractor)\b[^.!?]{0,60}\b(hid|hiding|hides|concealed|concealing|covered up|covering up|lied|lying|forged|faked|falsified|scammed|defrauded)\b/i,
  /\b(forged|fake|falsified|fraudulent)\s+(the\s+)?(disclosure|inspection|permit|documents?|paperwork|appraisal)\b/i,
  /\b(illegal|unpermitted|un-permitted|without permits?)\s+(work|addition|conversion|basement|apartment|renovation|electrical|plumbing|construction)\b/i,
  /\b(fraud|fraudulent|scam|scammers?|criminal|illegal)\b/i,
  /\b(hidden|hiding|concealed)\s+(mold|leak|damage|defects?|cracks?|termites?|water damage|foundation)/i,
];

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_RE = /(?:\+?1[\s.-]?)?(?:\(\s*\d{3}\s*\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/;
const PLATE_RE = /\b(plates?|license plate|tag number|registration)\b[^.!?]{0,20}\b(?=[A-Z0-9-]*\d)[A-Z0-9-]{4,8}\b/i;
const URL_RE = /\b(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|net|org|io|co|us|info|biz|realtor|homes|house|properties)\b(\/\S*)?/i;
// "Owner John Smith", "seller named Jane Doe", "the Smiths' house"
const PERSON_NAME_RE = /\b(?:[Oo]wners?|[Ss]ellers?|[Hh]omeowners?|[Nn]eighbou?rs?|[Ll]andlord|[Tt]enants?|[Oo]ccupants?)\s*(?:named|is|was|called|,)?\s+(?:(?:Mr|Mrs|Ms|Dr)\.?\s+)?([A-Z][a-z]+)\s+([A-Z][a-z]+)\b/;
const FAMILY_NAME_RE = /\bthe\s+[A-Z][a-z]+s'?\s+(house|home|family|place)\b/;
const PERSON_DETAIL_RE = /\b(works at|works for|employed (at|by)|bought (this|it) in \d{4}|divorc(e|ed|ing)|passed away|died|arrested|his wife|her husband)\b/i;

function letterStats(text: string) {
  const letters = text.replace(/[^A-Za-z]/g, "");
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return { letters: letters.length, upperRatio: letters.length ? upper / letters.length : 0 };
}

function shannonEntropy(text: string) {
  const s = text.toLowerCase().replace(/\s+/g, " ");
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

function words(text: string) {
  return text.toLowerCase().match(/[a-z']+/g) ?? [];
}

export class RuleModerationScreener implements ModerationScreener {
  screen(raw: string): ScreenResult {
    const text = (raw ?? "").normalize("NFKC").trim();
    const reject = new Set<string>();
    const flag = new Set<string>();
    let enforcement: ScreenResult["enforcement"] = "none";
    const escalate = (e: ScreenResult["enforcement"]) => {
      const order = { none: 0, strike: 1, ban: 2 } as const;
      if (order[e] > order[enforcement]) enforcement = e;
    };

    // 1. Low-effort filter
    if (text.length < 80) reject.add("too_short");
    if (text.length > 1200) reject.add("too_long");
    const { letters, upperRatio } = letterStats(text);
    if (letters >= 20 && upperRatio > 0.6) reject.add("shouting");
    if (/(.)\1{5,}/.test(text) || /\b(\w+)(\s+\1\b){3,}/i.test(text)) reject.add("repeated_chars");
    const w = words(text);
    const uniqueRatio = w.length ? new Set(w).size / w.length : 0;
    if (text.length >= 80 && (shannonEntropy(text) < 3.0 || (w.length >= 15 && uniqueRatio < 0.3))) reject.add("low_entropy");
    const profane = w.filter((x) => PROFANITY.some((p) => x === p || x === p + "s"));
    const nonStop = w.filter((x) => x.length > 3);
    if (profane.length && nonStop.length - profane.length < 6) reject.add("profanity_only");
    else if (profane.some((x) => STRONG_PROFANITY.has(x.replace(/s$/, "")))) flag.add("profanity");

    // Abusive insults ("shitposts")
    if (INSULT_PATTERNS.filter((re) => re.test(text)).length >= 1) {
      reject.add("abusive_insult");
    }

    // 2. PII / doxxing
    let pii = false;
    if (EMAIL_RE.test(text)) (reject.add("pii_email"), (pii = true));
    if (SSN_RE.test(text)) (reject.add("pii_ssn"), (pii = true));
    else if (PHONE_RE.test(text)) (reject.add("pii_phone"), (pii = true));
    if (PLATE_RE.test(text)) flag.add("pii_plate");
    const namesPerson = PERSON_NAME_RE.test(text) || FAMILY_NAME_RE.test(text);
    if (namesPerson) {
      if (pii || PERSON_DETAIL_RE.test(text)) reject.add("pii_person_name");
      else flag.add("pii_person_name");
    }
    if (pii && namesPerson) escalate("ban"); // doxxing a private homeowner (§12.3)
    else if (pii) escalate("strike");

    // 3. Fair Housing
    if (FAIR_HOUSING_EXPLICIT.some((re) => re.test(text))) {
      reject.add("fair_housing");
      escalate("strike");
    } else if (FAIR_HOUSING_CODED.some((re) => re.test(text))) {
      flag.add("fair_housing_coded");
    }

    // 4. Spam / solicitation
    if (URL_RE.test(text)) reject.add("spam_url");
    if (SOLICITATION.some((re) => re.test(text))) {
      reject.add("spam_solicitation");
      escalate("strike");
    }

    // 5. Unverified defect / defamation heuristic → always a human decision
    if (DEFECT_ACCUSATION.some((re) => re.test(text))) flag.add("defect_accusation");

    if (reject.has("abusive_insult")) escalate("strike");

    if (reject.size) return { decision: "auto_reject", reasons: [...reject, ...flag], enforcement };
    if (flag.size) return { decision: "flag_for_review", reasons: [...flag], enforcement };
    return { decision: "pass", reasons: [], enforcement: "none" };
  }
}

/** Short-form screen for owner/agent responses: same rules, no 80-char minimum. */
export function screenShortText(text: string): ScreenResult {
  const r = new RuleModerationScreener().screen(text);
  const reasons = r.reasons.filter((x) => x !== "too_short" && x !== "too_long" && x !== "low_entropy");
  const rejectCodes = reasons.filter((x) => !["defect_accusation", "fair_housing_coded", "pii_plate", "profanity"].includes(x) && !(x === "pii_person_name" && r.decision !== "auto_reject"));
  if (rejectCodes.length) return { decision: "auto_reject", reasons, enforcement: r.enforcement };
  if (reasons.length) return { decision: "flag_for_review", reasons, enforcement: "none" };
  return { decision: "pass", reasons: [], enforcement: "none" };
}
