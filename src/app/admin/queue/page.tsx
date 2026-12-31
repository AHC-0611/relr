import { getDb } from "@/lib/db";
import { addressLine, date, hoursSince, usd } from "@/lib/format";
import { LIMITS } from "@/lib/config";
import { REJECT_REASONS } from "@/lib/moderation-service";
import { REASON_LABELS } from "@/lib/providers/moderation";
import { propertyPath } from "@/lib/reviews";
import { badgeFor } from "@/lib/verification";
import { appealDecisionAction, propertyAdminAction, reviewDecisionAction } from "@/server/actions/admin";
import { requireStaff } from "@/server/session";
import type { Prisma } from "@/generated/prisma/client";

const VIEWS = {
  pending: "All pending",
  flagged: "Flagged",
  brigading: "Brigading holds",
  auto_rejected: "Auto-rejected (enforcement)",
  published: "Recently published",
  appeals: "Appeals",
} as const;

export default async function Queue({ searchParams }: { searchParams: Promise<{ view?: string; notice?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const view = (sp.view && sp.view in VIEWS ? sp.view : "pending") as keyof typeof VIEWS;
  const db = getDb();
  const back = `/admin/queue?view=${view}`;

  const where: Prisma.ReviewWhereInput =
    view === "flagged" ? { status: "pending_moderation", autoScreenResult: "flag_for_review" }
    : view === "brigading" ? { status: "pending_moderation", property: { brigadingHold: true } }
    : view === "auto_rejected" ? { status: "rejected", autoScreenResult: "auto_reject", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }
    : view === "published" ? { status: "published" }
    : { status: "pending_moderation" };

  const reviews = view === "appeals" ? [] : await db.review.findMany({
    where,
    orderBy: { createdAt: view === "published" ? "desc" : "asc" },
    take: 50,
    include: {
      property: { include: { links: true } },
      reviewer: { include: { strikes: true } },
    },
  });
  const appeals = view === "appeals" ? await db.appeal.findMany({ where: { status: "open" }, orderBy: { createdAt: "asc" }, include: { review: { include: { property: true, reviewer: true } } } }) : [];
  const brigaded = view === "brigading" ? await db.property.findMany({ where: { brigadingHold: true } }) : [];

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Review queue</h1>
      {sp.notice && <p className="notice-info">{sp.notice}</p>}
      <div className="flex flex-wrap gap-2 text-sm">
        {Object.entries(VIEWS).map(([k, label]) => (
          <a key={k} href={`/admin/queue?view=${k}`} className={`pill ${k === view ? "border-ink text-ink" : ""}`}>{label}</a>
        ))}
      </div>

      {brigaded.map((p) => (
        <div key={p.id} className="notice-warn flex flex-wrap items-center justify-between gap-2">
          <span>Brigading hold on <a className="underline" href={propertyPath(p)}>{addressLine(p)}</a> since {date(p.brigadingSince)}</span>
          <form action={propertyAdminAction}>
            <input type="hidden" name="kind" value="clear_brigading" /><input type="hidden" name="propertyId" value={p.id} /><input type="hidden" name="back" value={back} />
            <button className="btn-secondary">Clear hold</button>
          </form>
        </div>
      ))}

      {view !== "appeals" && reviews.length === 0 && <p className="notice-info">Nothing here.</p>}

      {reviews.map((r) => {
        const age = hoursSince(r.createdAt);
        const late = r.status === "pending_moderation" && age > LIMITS.queueSlaHours;
        return (
          <article key={r.id} className={`card p-4 ${late ? "border-brick" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-2 text-sm">
              <div>
                <a href={propertyPath(r.property)} className="font-semibold hover:underline">{addressLine(r.property)}</a>
                <p className="text-ink-soft">
                  <a href={`/admin/users?q=${encodeURIComponent(r.reviewer.pseudonymSlug)}`} className="hover:underline">{r.reviewer.pseudonymDisplay}</a>
                  {badgeFor(r.reviewer.disclosureRole) && ` · ${badgeFor(r.reviewer.disclosureRole)}`} · {r.reviewer.approvedReviewCount} approved · {r.reviewer.strikes.length} strikes · {r.reviewer.status}
                </p>
              </div>
              <div className="text-right text-xs text-ink-faint">
                <p className={late ? "font-semibold text-brick" : ""}>{Math.floor(age)}h in queue{late ? " — past SLA" : ""}</p>
                <p>{r.visitType === "in_person" ? "In person" : "Online only"} · {usd(r.priceOpinionUsd)}{r.userReportedAskingPriceUsd ? ` · asking ${usd(r.userReportedAskingPriceUsd)}` : ""}</p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {r.holdReasons.map((h) => <span key={h} className="pill border-amber/30 bg-amber-light text-amber">{h}</span>)}
              {r.autoScreenReasons.map((c) => <span key={c} className="pill border-brick/30 bg-brick-light text-brick-dark">{REASON_LABELS[c] ?? c}</span>)}
              {r.tags.map((t) => <span key={t} className="pill">{t}</span>)}
            </div>
            <p className="mt-3 whitespace-pre-line rounded-md bg-paper p-3 text-[15px] leading-relaxed">{r.commentary}</p>
            <p className="mt-1 text-xs text-ink-faint">Links: {r.property.links.map((l) => `${l.sourceDomain} (${l.status})`).join(", ")}</p>

            <form action={reviewDecisionAction} className="mt-3 grid gap-2 text-sm md:grid-cols-[1fr_auto]">
              <input type="hidden" name="reviewId" value={r.id} />
              <input type="hidden" name="back" value={back} />
              <div className="grid gap-2 sm:grid-cols-3">
                <select name="reason" className="input" defaultValue="">
                  <option value="">Reason (for reject/remove)…</option>
                  {Object.entries(REJECT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <select name="enforcement" className="input" defaultValue="auto">
                  <option value="auto">Enforcement: by reason</option>
                  <option value="none">No strike</option>
                  <option value="strike">Strike</option>
                  <option value="ban">Permanent ban</option>
                </select>
                <input name="notes" className="input" placeholder="Note to author / audit note" />
              </div>
              <div className="flex flex-wrap gap-2">
                {r.status !== "published" && <button name="decision" value="approve" className="btn-primary">Approve</button>}
                {r.status === "pending_moderation" && <button name="decision" value="request_edit" className="btn-secondary">Request edit</button>}
                {r.status === "published" ? <button name="decision" value="remove" className="btn-danger">Remove</button> : r.status !== "rejected" && <button name="decision" value="reject" className="btn-danger">Reject</button>}
                {r.status === "rejected" && <button name="decision" value="reject" className="btn-danger">Apply enforcement</button>}
              </div>
            </form>
          </article>
        );
      })}

      {appeals.map((a) => (
        <article key={a.id} className="card p-4 text-sm">
          <p className="font-semibold">{addressLine(a.review.property)} · {a.review.reviewer.pseudonymDisplay}</p>
          <p className="mt-2 rounded-md bg-paper p-3">{a.review.commentary}</p>
          <p className="mt-2"><span className="eyebrow">Appeal</span> {a.body}</p>
          <p className="text-xs text-ink-faint">Original screen: {a.review.autoScreenReasons.map((c) => REASON_LABELS[c] ?? c).join(", ") || "—"} · Moderator note: {a.review.moderatorNote ?? "—"}</p>
          <form action={appealDecisionAction} className="mt-2 flex flex-wrap gap-2">
            <input type="hidden" name="appealId" value={a.id} />
            <input name="notes" className="input w-64" placeholder="Note" />
            <button name="decision" value="grant" className="btn-primary">Grant & publish</button>
            <button name="decision" value="deny" className="btn-danger">Deny</button>
          </form>
        </article>
      ))}
    </div>
  );
}
