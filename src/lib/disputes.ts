import { LIMITS } from "./config";
import { lookupHash } from "./crypto";
import { getDb } from "./db";
import { UserError } from "./errors";
import { screenShortText } from "./providers/moderation";
import { RATE, rateLimiter } from "./ratelimit";
import type { ReportTarget, ReporterType } from "@/generated/prisma/client";

/** PRD Flow D, FR-10 — reports, disputes and the one moderated owner/agent response per property. */

export const REPORT_REASONS: Record<string, { label: string; legal: boolean }> = {
  defamation: { label: "False statement of fact (defamation)", legal: true },
  pii: { label: "Personal information about me or someone else", legal: true },
  harassment: { label: "Harassment or threats", legal: true },
  fair_housing: { label: "Discriminatory content (Fair Housing)", legal: true },
  conflict: { label: "Reviewer seems to have a conflict of interest", legal: false },
  wrong_property: { label: "Wrong address or wrong listing link", legal: false },
  spam: { label: "Spam or advertising", legal: false },
  other: { label: "Something else breaks the guidelines", legal: false },
};

export interface ReportInput {
  targetType: ReportTarget;
  targetId: string;
  reporterType: ReporterType;
  reasonCode: string;
  details: string;
  disputedStatement?: string;
}

export async function createReport(input: ReportInput, ip: string | null) {
  const reason = REPORT_REASONS[input.reasonCode];
  if (!reason) throw new UserError("Choose a reason.");
  const details = (input.details ?? "").trim();
  if (details.length < 10 || details.length > 2000) throw new UserError("Describe the problem in 10 to 2,000 characters.");
  const disputed = (input.disputedStatement ?? "").trim();
  if (reason.legal && input.reasonCode === "defamation" && disputed.length < 5)
    throw new UserError("Quote the exact statement you believe is false.", "invalid_fields", { disputedStatement: "Required" });

  const limits = input.reporterType === "owner_agent" ? RATE.disputesPerIp : RATE.reportsPerIp;
  const rl = await rateLimiter().hit(`report:${lookupHash(`ip:${ip ?? "unknown"}`)}`, limits.limit, limits.window);
  if (!rl.ok) throw new UserError("Too many reports from your network. Try again later.", "rate_limited");

  const db = getDb();
  const exists =
    input.targetType === "review"
      ? await db.review.findUnique({ where: { id: input.targetId }, select: { id: true } })
      : input.targetType === "property"
        ? await db.property.findUnique({ where: { id: input.targetId }, select: { id: true } })
        : input.targetType === "property_link"
          ? await db.propertyLink.findUnique({ where: { id: input.targetId }, select: { id: true } })
          : await db.ownerResponse.findUnique({ where: { id: input.targetId }, select: { id: true } });
  if (!exists) throw new UserError("We couldn't find what you're reporting.", "not_found");

  return db.reportOrDispute.create({
    data: {
      targetType: input.targetType,
      targetId: input.targetId,
      reporterType: input.reporterType,
      reasonCode: input.reasonCode,
      details: disputed ? `Disputed statement: "${disputed}"\n\n${details}` : details,
      priority: reason.legal ? "legal" : "standard",
    },
    select: { id: true, priority: true },
  });
}

/**
 * Owner/agent response: requires a signed-in Tier ≥ 1 account (verified email + phone) and an authority attestation.
 * One published response per property; a new submission replaces the old one only after moderation.
 */
export async function createOwnerResponse(user: { id: string; tier: number }, propertyId: string, role: "owner" | "listing_agent", body: string, attested: boolean) {
  if (user.tier < 1) throw new UserError("Verify your email and phone before posting a response.", "tier_required");
  if (!attested) throw new UserError("Confirm that you are the owner or listing agent.", "attestation");
  const text = (body ?? "").trim();
  if (text.length < 20 || text.length > LIMITS.ownerResponseMax) throw new UserError(`Write 20 to ${LIMITS.ownerResponseMax} characters.`);
  const screen = screenShortText(text);
  if (screen.decision === "auto_reject") throw new UserError("Your response can't include personal information, links, solicitation or discriminatory remarks.", "screen_rejected");
  const db = getDb();
  const property = await db.property.findUnique({ where: { id: propertyId }, select: { id: true } });
  if (!property) throw new UserError("Home not found.", "not_found");
  const pending = await db.ownerResponse.count({ where: { propertyId, status: "pending_moderation" } });
  if (pending >= 3) throw new UserError("Responses for this home are already waiting for review.");
  return db.ownerResponse.create({ data: { propertyId, responderRole: role, body: text }, select: { id: true } });
}
