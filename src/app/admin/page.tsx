import { config, LIMITS } from "@/lib/config";
import { getDb } from "@/lib/db";
import { successMetrics } from "@/lib/metrics";
import { requireStaff } from "@/server/session";

export default async function AdminHome() {
  await requireStaff();
  const db = getDb();
  const [pending, flagged, brigading, openReports, legalReports, appeals, responses] = await Promise.all([
    db.review.count({ where: { status: "pending_moderation" } }),
    db.review.count({ where: { status: "pending_moderation", autoScreenResult: "flag_for_review" } }),
    db.property.count({ where: { brigadingHold: true } }),
    db.reportOrDispute.count({ where: { status: "open" } }),
    db.reportOrDispute.count({ where: { status: "open", priority: "legal" } }),
    db.appeal.count({ where: { status: "open" } }),
    db.ownerResponse.count({ where: { status: "pending_moderation" } }),
  ]);
  const metrics = await successMetrics();
  const tiles = [
    ["Pending reviews", pending, "/admin/queue"],
    ["Flagged by screener", flagged, "/admin/queue?view=flagged"],
    ["Brigading holds", brigading, "/admin/queue?view=brigading"],
    ["Open reports", openReports, "/admin/disputes"],
    [`Legal/PII (${LIMITS.legalSlaHours}h SLA)`, legalReports, "/admin/disputes"],
    ["Open appeals", appeals, "/admin/queue?view=appeals"],
    ["Owner responses", responses, "/admin/disputes"],
  ] as const;
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold">Moderation overview</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([label, n, href]) => (
          <a key={label} href={href} className="card block p-4 no-underline hover:border-ink">
            <p className="eyebrow">{label}</p>
            <p className="font-serif text-3xl">{n}</p>
          </a>
        ))}
      </div>
      <section>
        <h2 className="mb-2 text-xl font-bold">Success metrics (PRD §16)</h2>
        <table className="table card">
          <thead><tr><th>Metric</th><th>Now</th><th>90-day target</th></tr></thead>
          <tbody>
            {metrics.map((m) => (
              <tr key={m.label}><td>{m.label}</td><td className="font-semibold">{m.value === null ? "—" : `${m.value}${m.unit}`}</td><td className="text-ink-soft">{m.target}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card p-4 text-sm">
        <h2 className="mb-2 font-bold">Flags</h2>
        <ul className="space-y-1 text-ink-soft">
          <li>PUBLIC_LAUNCH_ENABLED: <strong>{String(config.publicLaunchEnabled)}</strong></li>
          <li>ALLOW_USER_REPORTED_ASKING_PRICE: <strong>{String(config.allowUserReportedAskingPrice)}</strong></li>
          <li>Stripe $1 verification: <strong>{config.stripeEnabled ? "live keys set" : "test screen"}</strong></li>
          <li>Social login: <strong>{(["google", "facebook", "x"] as const).map((p) => `${p} ${config.oauth(p) ? "on" : "test"}`).join(" · ")}</strong></li>
          <li>MOCK_PROVIDERS: <strong>{String(config.mockProviders)}</strong></li>
          <li>LAUNCH_MARKET: <strong>{config.launchMarket ? `${config.launchMarket.county} County, ${config.launchMarket.state}` : "(any)"}</strong></li>
        </ul>
      </section>
    </div>
  );
}
