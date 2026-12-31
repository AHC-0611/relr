import { getDb } from "@/lib/db";
import { REPORT_REASONS } from "@/lib/disputes";
import { addressLine, date, hoursSince } from "@/lib/format";
import { slaHours } from "@/lib/moderation-service";
import { propertyPath } from "@/lib/reviews";
import { ownerResponseDecisionAction, reportResolveAction, reviewDecisionAction } from "@/server/actions/admin";
import { requireStaff } from "@/server/session";

export default async function Disputes({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const db = getDb();
  const reports = await db.reportOrDispute.findMany({ where: { status: "open" }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }], take: 100 });
  const reviewIds = reports.filter((r) => r.targetType === "review").map((r) => r.targetId);
  const reviews = await db.review.findMany({ where: { id: { in: reviewIds } }, include: { property: true, reviewer: true } });
  const propIds = reports.filter((r) => r.targetType === "property").map((r) => r.targetId);
  const props = await db.property.findMany({ where: { id: { in: propIds } } });
  const responses = await db.ownerResponse.findMany({ where: { status: "pending_moderation" }, include: { property: true }, orderBy: { createdAt: "asc" } });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Disputes, reports & owner responses</h1>
      {sp.notice && <p className="notice-info">{sp.notice}</p>}
      <p className="text-sm text-ink-soft">DMCA notices arrive via the designated agent channel listed at /policies/dmca and are logged here manually as reports with reason “other”.</p>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Open reports ({reports.length})</h2>
        {reports.length === 0 && <p className="notice-info">No open reports.</p>}
        {reports.map((rep) => {
          const review = reviews.find((r) => r.id === rep.targetId);
          const prop = review?.property ?? props.find((p) => p.id === rep.targetId);
          const sla = slaHours(rep.priority);
          const age = hoursSince(rep.createdAt);
          return (
            <article key={rep.id} className={`card p-4 text-sm ${age > sla ? "border-brick" : ""}`}>
              <div className="flex flex-wrap justify-between gap-2">
                <p>
                  <span className={`pill mr-2 ${rep.priority === "legal" ? "border-brick/30 bg-brick-light text-brick-dark" : ""}`}>{rep.priority === "legal" ? `Legal · ${sla}h SLA` : `Standard · ${sla}h SLA`}</span>
                  <strong>{REPORT_REASONS[rep.reasonCode]?.label ?? rep.reasonCode}</strong> · from {rep.reporterType.replace("_", "/")}
                </p>
                <p className={`text-xs ${age > sla ? "font-semibold text-brick" : "text-ink-faint"}`}>{Math.floor(age)}h old · {date(rep.createdAt)}</p>
              </div>
              {prop && <p className="mt-1"><a className="hover:underline" href={propertyPath(prop)}>{addressLine(prop)}</a></p>}
              <p className="mt-2 whitespace-pre-line rounded-md bg-paper p-3">{rep.details}</p>
              {review && (
                <div className="mt-2 rounded-md border border-paper-line p-3">
                  <p className="eyebrow">Reported review · {review.reviewer.pseudonymDisplay} · {review.status}</p>
                  <p className="mt-1 whitespace-pre-line">{review.commentary}</p>
                  {review.status === "published" && (
                    <form action={reviewDecisionAction} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="reviewId" value={review.id} />
                      <input type="hidden" name="back" value="/admin/disputes" />
                      <select name="reason" className="input w-auto" required defaultValue="">
                        <option value="" disabled>Removal reason…</option>
                        <option value="defamation_risk">Defamation risk</option>
                        <option value="pii_doxxing">PII / doxxing</option>
                        <option value="fair_housing">Fair Housing</option>
                        <option value="harassment">Harassment</option>
                        <option value="conflict_of_interest">Conflict of interest</option>
                        <option value="other">Other</option>
                      </select>
                      <select name="enforcement" className="input w-auto" defaultValue="auto">
                        <option value="auto">Enforcement: by reason</option><option value="none">No strike</option><option value="strike">Strike</option><option value="ban">Ban</option>
                      </select>
                      <button name="decision" value="remove" className="btn-danger">Remove review</button>
                    </form>
                  )}
                </div>
              )}
              <form action={reportResolveAction} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="reportId" value={rep.id} />
                <input name="notes" className="input w-64" placeholder="Resolution note" />
                <button name="outcome" value="upheld" className="btn-secondary">Close — content stays</button>
                <button name="outcome" value="removed" className="btn-secondary">Close — content removed</button>
              </form>
            </article>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Owner / agent responses ({responses.length})</h2>
        {responses.map((r) => (
          <article key={r.id} className="card p-4 text-sm">
            <p><a className="font-semibold hover:underline" href={propertyPath(r.property)}>{addressLine(r.property)}</a> · {r.responderRole.replace("_", " ")} · {date(r.createdAt)}</p>
            <p className="mt-2 whitespace-pre-line rounded-md bg-paper p-3">{r.body}</p>
            <form action={ownerResponseDecisionAction} className="mt-2 flex gap-2">
              <input type="hidden" name="responseId" value={r.id} />
              <button name="decision" value="approve" className="btn-primary">Approve</button>
              <button name="decision" value="reject" className="btn-danger">Reject</button>
            </form>
          </article>
        ))}
      </section>
    </div>
  );
}
