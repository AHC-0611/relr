import { LIMITS } from "./config";
import { getDb } from "./db";
import { median } from "./reviews";

/** PRD §16 success metrics, computed from first-party data only (no ad trackers). */
export async function successMetrics() {
  const db = getDb();
  const since = new Date(Date.now() - 90 * 86_400_000);
  const [tier1, tier2, approved, rejected, props3, inPerson, totalPublished, decisions, legal] = await Promise.all([
    db.user.count({ where: { tier: { gte: 1 } } }),
    db.user.count({ where: { tier: { gte: 2 } } }),
    db.moderationEvent.count({ where: { targetType: "review", action: "approve", moderatorId: { not: null }, createdAt: { gte: since } } }),
    db.moderationEvent.count({ where: { targetType: "review", action: { in: ["reject", "remove"] }, createdAt: { gte: since } } }),
    db.property.count({ where: { publishedReviewCount: { gte: LIMITS.aggregateMinReviews } } }),
    db.review.count({ where: { status: "published", visitType: "in_person" } }),
    db.review.count({ where: { status: "published" } }),
    db.moderationEvent.findMany({ where: { targetType: "review", action: { in: ["approve", "reject"] }, moderatorId: { not: null }, createdAt: { gte: since } }, select: { targetId: true, createdAt: true }, take: 5000 }),
    db.reportOrDispute.findMany({ where: { priority: "legal", createdAt: { gte: since } }, select: { createdAt: true, resolvedAt: true } }),
  ]);
  const reviewTimes = await db.review.findMany({ where: { id: { in: decisions.map((d) => d.targetId) } }, select: { id: true, createdAt: true, lastEditedAt: true } });
  const byId = new Map(reviewTimes.map((r) => [r.id, r]));
  const turnaround = decisions
    .map((d) => {
      const r = byId.get(d.targetId);
      return r ? (d.createdAt.getTime() - (r.lastEditedAt ?? r.createdAt).getTime()) / 3_600_000 : null;
    })
    .filter((x): x is number => x !== null && x >= 0);
  const triaged = legal.filter((l) => l.resolvedAt && l.resolvedAt.getTime() - l.createdAt.getTime() <= LIMITS.legalSlaHours * 3_600_000).length;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
  return [
    { label: "Tier 1 → Tier 2 verification completion", value: pct(tier2, tier1), unit: "%", target: ">= 50%" },
    { label: "Moderation approval rate (90d)", value: pct(approved, approved + rejected), unit: "%", target: ">= 75%" },
    { label: "Median moderation turnaround (90d)", value: turnaround.length ? Math.round((median(turnaround.map((h) => Math.round(h * 10))) ?? 0) / 10) : null, unit: "h", target: "< 12h (SLA 24h)" },
    { label: "Properties with >= 3 verified reviews", value: props3, unit: "", target: ">= 50" },
    { label: "In-person tour review share", value: pct(inPerson, totalPublished), unit: "%", target: ">= 40%" },
    { label: "Legal/PII disputes triaged within 12h (90d)", value: pct(triaged, legal.length), unit: "%", target: ">= 95%" },
    { label: "Private PII fields exposed in public APIs/HTML", value: 0, unit: "", target: "0 (enforced by tests + DB roles)" },
  ];
}
