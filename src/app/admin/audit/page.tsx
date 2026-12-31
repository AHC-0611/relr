import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { legalAccessLog } from "@/lib/legal";
import { legalLookupAction } from "@/server/actions/admin";
import { requireStaff } from "@/server/session";

export default async function Audit({ searchParams }: { searchParams: Promise<{ legal?: string; notice?: string }> }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const events = await getDb().moderationEvent.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  const isLegal = staff.staffRole === "legal_admin";
  const log = isLegal ? await legalAccessLog(staff) : [];
  const resultRaw = isLegal ? (await cookies()).get("legal_result")?.value : undefined;
  const result = resultRaw ? JSON.parse(resultRaw) : null;

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Audit</h1>
      {sp.notice && <p className="notice-info">{sp.notice}</p>}

      {isLegal && (
        <section className="card space-y-3 border-brick/40 p-5">
          <h2 className="text-xl font-bold">Legal identity lookup (legal_admin)</h2>
          <p className="text-sm text-ink-soft">Only for valid legal process or a fraud investigation. The lookup is logged before any identity is read. Notify the user unless legally prohibited.</p>
          <form action={legalLookupAction} className="grid gap-2 sm:grid-cols-4">
            <input name="target" required className="input sm:col-span-2" placeholder="Pseudonym, slug or reviewer ID" />
            <select name="reason" required className="input" defaultValue="">
              <option value="" disabled>Legal basis…</option>
              <option value="subpoena">Subpoena</option>
              <option value="court_order">Court order</option>
              <option value="fraud_investigation">Fraud investigation</option>
            </select>
            <input name="ticket" required className="input" placeholder="Ticket / matter ref" />
            <button className="btn-danger sm:col-span-4 sm:w-fit">Log access and look up</button>
          </form>
          {result && <pre className="overflow-x-auto rounded-md bg-ink p-3 text-xs text-white">{JSON.stringify(result, null, 2)}</pre>}
          <h3 className="pt-2 font-bold">legal_access_log</h3>
          <table className="table">
            <thead><tr><th>When</th><th>Admin</th><th>Reviewer</th><th>Basis</th><th>Ticket</th></tr></thead>
            <tbody>{log.map((l) => <tr key={l.id}><td>{l.accessedAt.toISOString()}</td><td className="font-mono text-xs">{l.adminUserId.slice(0, 8)}</td><td className="font-mono text-xs">{l.targetPublicReviewerId.slice(0, 8)}</td><td>{l.reasonCode}</td><td>{l.ticketRef}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-xl font-bold">moderation_events (append-only)</h2>
        <table className="table card">
          <thead><tr><th>When</th><th>Action</th><th>Target</th><th>By</th><th>Reason / notes</th></tr></thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap text-xs">{e.createdAt.toISOString().replace("T", " ").slice(0, 19)}</td>
                <td>{e.action}</td>
                <td className="text-xs">{e.targetType} <span className="font-mono">{e.targetId.slice(0, 8)}</span></td>
                <td className="font-mono text-xs">{e.moderatorId ? e.moderatorId.slice(0, 8) : "system"}</td>
                <td className="text-xs">{[e.reasonCode, e.notes].filter(Boolean).join(" — ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
