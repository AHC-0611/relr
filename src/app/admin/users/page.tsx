import { getDb } from "@/lib/db";
import { date } from "@/lib/format";
import { badgeFor } from "@/lib/verification";
import { reviewerEnforcementAction } from "@/server/actions/admin";
import { requireStaff } from "@/server/session";

/** Pseudonymous only: no emails, phones or real names on this page (PRD §15). */
export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string; notice?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const reviewers = await getDb().reviewer.findMany({
    where: q ? { OR: [{ pseudonymDisplay: { contains: q, mode: "insensitive" } }, { pseudonymSlug: { contains: q } }] } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { strikes: { orderBy: { createdAt: "desc" } }, _count: { select: { reviews: true } } },
  });
  const back = `/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Reviewers</h1>
      {sp.notice && <p className="notice-info">{sp.notice}</p>}
      <form className="flex gap-2"><input name="q" defaultValue={q} className="input max-w-sm" placeholder="Search pseudonym" /><button className="btn-secondary">Search</button></form>
      <table className="table card">
        <thead><tr><th>Pseudonym</th><th>Status</th><th>Approved / total</th><th>Strikes</th><th>Actions</th></tr></thead>
        <tbody>
          {reviewers.map((r) => (
            <tr key={r.id}>
              <td>
                <a href={`/b/${r.pseudonymSlug}`} className="font-semibold hover:underline">{r.pseudonymDisplay}</a>
                <p className="text-xs text-ink-faint">{badgeFor(r.disclosureRole) ?? "Consumer buyer"} · since {date(r.createdAt)}{r.isGraduated ? " · graduated" : ""}</p>
              </td>
              <td>{r.status}{r.cooldownUntil && r.cooldownUntil > new Date() ? ` until ${date(r.cooldownUntil)}` : ""}</td>
              <td>{r.approvedReviewCount} / {r._count.reviews}</td>
              <td className="text-xs">{r.strikes.length ? r.strikes.map((s) => <div key={s.id}>{date(s.createdAt)} · {s.reasonCode}{s.severe ? " (severe)" : ""}</div>) : "—"}</td>
              <td>
                <form action={reviewerEnforcementAction} className="flex flex-wrap gap-1">
                  <input type="hidden" name="reviewerId" value={r.id} />
                  <input type="hidden" name="back" value={back} />
                  <input name="reason" className="input w-28 py-1 text-xs" placeholder="reason" />
                  <button name="kind" value="strike" className="btn-quiet text-xs">Strike</button>
                  <button name="kind" value="suspend" className="btn-quiet text-xs">Suspend</button>
                  <button name="kind" value="ban" className="btn-quiet text-xs text-brick">Ban</button>
                  {["suspended", "cooldown"].includes(r.status) && <button name="kind" value="reinstate" className="btn-quiet text-xs">Reinstate</button>}
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
