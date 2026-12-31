import { LIMITS } from "./config";
import { getDb } from "./db";
import { UserError } from "./errors";
import { applyStrike, banReviewer, recomputePropertyStats, refreshGraduation } from "./reviews";

/** FR-08/10 — moderator actions. Every action writes an immutable moderation_events row. */

export interface Staff {
  id: string;
  staffRole: string;
}

function assertStaff(s: Staff) {
  if (!["moderator", "admin", "legal_admin"].includes(s.staffRole)) throw new UserError("Not authorized", "forbidden");
}

export const REJECT_REASONS: Record<string, string> = {
  defamation_risk: "Unverified factual accusation (defamation risk)",
  fair_housing: "Fair Housing: protected-class or demographic remark",
  pii_doxxing: "Personal information about a private person",
  harassment: "Abusive, insulting or harassing",
  spam: "Spam or solicitation",
  low_effort: "Low effort / not about the property",
  conflict_of_interest: "Undisclosed conflict of interest",
  off_topic: "Not about this property",
  other: "Other policy violation",
};

/** Reasons that count as a violation (strike) when a moderator rejects for them. */
const STRIKE_REASONS = new Set(["fair_housing", "pii_doxxing", "harassment", "spam", "conflict_of_interest"]);
const SEVERE_REASONS = new Set(["pii_doxxing"]);

export async function approveReview(staff: Staff, reviewId: string, notes?: string) {
  assertStaff(staff);
  const db = getDb();
  await db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id: reviewId } });
    if (!r) throw new UserError("Review not found", "not_found");
    if (r.status !== "pending_moderation" && r.status !== "rejected") throw new UserError("Only pending or rejected reviews can be approved.");
    const active = await tx.review.findFirst({ where: { propertyId: r.propertyId, reviewerId: r.reviewerId, status: { in: ["pending_moderation", "published"] }, NOT: { id: r.id } } });
    if (active) throw new UserError("This reviewer already has an active review on this home.");
    await tx.review.update({ where: { id: r.id }, data: { status: "published", publishedAt: r.publishedAt ?? new Date(), holdReasons: [], moderatorNote: null } });
    await tx.moderationEvent.create({ data: { targetType: "review", targetId: r.id, moderatorId: staff.id, action: "approve", notes: notes || null } });
    // Edits of an already-approved review don't count twice toward graduation
    if (!r.lastEditedAt || !r.publishedAt) await tx.reviewer.update({ where: { id: r.reviewerId }, data: { approvedReviewCount: { increment: 1 } } });
    await refreshGraduation(tx, r.reviewerId);
    await recomputePropertyStats(tx, r.propertyId);
  });
}

export async function rejectReview(staff: Staff, reviewId: string, reasonCode: string, opts: { notes?: string; noteToAuthor?: string; strike?: boolean; ban?: boolean; remove?: boolean } = {}) {
  assertStaff(staff);
  if (!REJECT_REASONS[reasonCode]) throw new UserError("Choose a reason.");
  const db = getDb();
  return db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id: reviewId } });
    if (!r) throw new UserError("Review not found", "not_found");
    const wasPublished = r.status === "published";
    const action = opts.remove || wasPublished ? "remove" : "reject";
    await tx.review.update({
      where: { id: r.id },
      data: { status: action === "remove" ? "removed" : "rejected", holdReasons: [], moderatorNote: opts.noteToAuthor || REJECT_REASONS[reasonCode] },
    });
    await tx.moderationEvent.create({ data: { targetType: "review", targetId: r.id, moderatorId: staff.id, action, reasonCode, notes: opts.notes || null } });
    let enforcement: string | null = null;
    if (opts.ban) {
      await banReviewer(tx, r.reviewerId, reasonCode, staff.id);
      enforcement = "banned";
    } else if (opts.strike ?? STRIKE_REASONS.has(reasonCode)) {
      enforcement = await applyStrike(tx, r.reviewerId, r.id, reasonCode, SEVERE_REASONS.has(reasonCode), staff.id);
    }
    if (wasPublished) await recomputePropertyStats(tx, r.propertyId);
    return { enforcement };
  });
}

export async function requestEdit(staff: Staff, reviewId: string, noteToAuthor: string) {
  assertStaff(staff);
  const text = (noteToAuthor ?? "").trim();
  if (text.length < 10) throw new UserError("Tell the author what to change.");
  const db = getDb();
  await db.$transaction(async (tx) => {
    const r = await tx.review.findUnique({ where: { id: reviewId } });
    if (!r || r.status !== "pending_moderation") throw new UserError("Only pending reviews can be sent back for edits.");
    // Clear lastEditedAt so the author can edit immediately
    await tx.review.update({ where: { id: r.id }, data: { moderatorNote: text, lastEditedAt: null, holdReasons: [...new Set([...r.holdReasons, "edit_requested"])] } });
    await tx.moderationEvent.create({ data: { targetType: "review", targetId: r.id, moderatorId: staff.id, action: "request_edit", notes: text } });
  });
}

export async function strikeOrBan(staff: Staff, reviewerId: string, kind: "strike" | "ban" | "suspend", reasonCode: string) {
  assertStaff(staff);
  const db = getDb();
  return db.$transaction(async (tx) => {
    if (kind === "ban") {
      await banReviewer(tx, reviewerId, reasonCode, staff.id);
      return "banned";
    }
    if (kind === "suspend") {
      await tx.reviewer.update({ where: { id: reviewerId }, data: { status: "suspended", isGraduated: false } });
      await tx.moderationEvent.create({ data: { targetType: "reviewer", targetId: reviewerId, moderatorId: staff.id, action: "suspend_user", reasonCode } });
      return "suspended";
    }
    return applyStrike(tx, reviewerId, null, reasonCode, false, staff.id);
  });
}

export async function reinstateReviewer(staff: Staff, reviewerId: string) {
  assertStaff(staff);
  const db = getDb();
  const r = await db.reviewer.findUnique({ where: { id: reviewerId } });
  if (!r || r.status === "banned" || r.status === "deleted") throw new UserError("Banned or deleted reviewers can't be reinstated here.");
  await db.$transaction([
    db.reviewer.update({ where: { id: reviewerId }, data: { status: "active", cooldownUntil: null } }),
    db.moderationEvent.create({ data: { targetType: "reviewer", targetId: reviewerId, moderatorId: staff.id, action: "approve", reasonCode: "reinstate" } }),
  ]);
}

export async function clearBrigading(staff: Staff, propertyId: string) {
  assertStaff(staff);
  const db = getDb();
  await db.$transaction([
    db.property.update({ where: { id: propertyId }, data: { brigadingHold: false } }),
    db.moderationEvent.create({ data: { targetType: "property", targetId: propertyId, moderatorId: staff.id, action: "clear_brigading" } }),
  ]);
}

export async function setLinkOrMarketStatus(staff: Staff, target: { linkId?: string; propertyId?: string }, status: "inactive" | "active" | "blocked" | "off_market" | "on_market") {
  assertStaff(staff);
  const db = getDb();
  if (target.linkId) {
    const s = status === "blocked" ? "blocked" : status === "active" ? "active" : "inactive";
    await db.$transaction([
      db.propertyLink.update({ where: { id: target.linkId }, data: { status: s } }),
      db.moderationEvent.create({ data: { targetType: "property_link", targetId: target.linkId, moderatorId: staff.id, action: "mark_inactive", reasonCode: s } }),
    ]);
  } else if (target.propertyId) {
    await db.$transaction([
      db.property.update({ where: { id: target.propertyId }, data: { marketStatus: status === "on_market" ? "active" : "off_market" } }),
      db.moderationEvent.create({ data: { targetType: "property", targetId: target.propertyId, moderatorId: staff.id, action: "mark_off_market", reasonCode: status } }),
    ]);
  }
}

export async function resolveReport(staff: Staff, reportId: string, outcome: "upheld" | "removed", notes?: string) {
  assertStaff(staff);
  const db = getDb();
  await db.$transaction(async (tx) => {
    const rep = await tx.reportOrDispute.findUnique({ where: { id: reportId } });
    if (!rep || rep.status !== "open") throw new UserError("Report not found or already resolved.");
    await tx.reportOrDispute.update({ where: { id: reportId }, data: { status: outcome === "upheld" ? "resolved_upheld" : "resolved_removed", resolvedAt: new Date() } });
    await tx.moderationEvent.create({ data: { targetType: "report", targetId: reportId, moderatorId: staff.id, action: "dismiss_report", reasonCode: outcome, notes: notes || null } });
  });
}

export async function moderateOwnerResponse(staff: Staff, responseId: string, approve: boolean, notes?: string) {
  assertStaff(staff);
  const db = getDb();
  await db.$transaction(async (tx) => {
    const r = await tx.ownerResponse.findUnique({ where: { id: responseId } });
    if (!r) throw new UserError("Response not found", "not_found");
    if (approve) {
      // One published response per property: retire any previous one
      await tx.ownerResponse.updateMany({ where: { propertyId: r.propertyId, status: "published", NOT: { id: r.id } }, data: { status: "rejected" } });
    }
    await tx.ownerResponse.update({ where: { id: r.id }, data: { status: approve ? "published" : "rejected", publishedAt: approve ? new Date() : null } });
    await tx.moderationEvent.create({ data: { targetType: "owner_response", targetId: r.id, moderatorId: staff.id, action: approve ? "approve_response" : "reject_response", notes: notes || null } });
  });
}

export async function resolveAppeal(staff: Staff, appealId: string, grant: boolean, notes?: string) {
  assertStaff(staff);
  const db = getDb();
  await db.$transaction(async (tx) => {
    const a = await tx.appeal.findUnique({ where: { id: appealId }, include: { review: true } });
    if (!a || a.status !== "open") throw new UserError("Appeal not found or already resolved.");
    await tx.appeal.update({ where: { id: appealId }, data: { status: grant ? "granted" : "denied", resolvedAt: new Date() } });
    await tx.moderationEvent.create({ data: { targetType: "appeal", targetId: appealId, moderatorId: staff.id, action: grant ? "grant_appeal" : "deny_appeal", notes: notes || null } });
    if (grant) {
      const active = await tx.review.findFirst({ where: { propertyId: a.review.propertyId, reviewerId: a.review.reviewerId, status: { in: ["pending_moderation", "published"] } } });
      if (active) throw new UserError("The reviewer already has an active review on this home.");
      await tx.review.update({ where: { id: a.reviewId }, data: { status: "published", publishedAt: new Date(), moderatorNote: null } });
      await tx.reviewer.update({ where: { id: a.review.reviewerId }, data: { approvedReviewCount: { increment: 1 } } });
      // Granting an appeal removes the strike tied to that review
      await tx.reviewerStrike.deleteMany({ where: { reviewId: a.reviewId } });
      await refreshGraduation(tx, a.review.reviewerId);
      await recomputePropertyStats(tx, a.review.propertyId);
    }
  });
}

export function slaHours(priority: string) {
  return priority === "legal" ? LIMITS.legalSlaHours : LIMITS.queueSlaHours;
}
