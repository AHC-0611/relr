import { cookies } from "next/headers";
import { config } from "@/lib/config";
import { devToggleAction } from "@/server/actions/admin";
import { requireStaff } from "@/server/session";

export default async function Dev({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  if (!config.mockProviders) return <p className="notice-info">Dev toggles are off (MOCK_PROVIDERS=false).</p>;
  const current = (await cookies()).get("dev_screener")?.value ?? "none";
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">Dev toggles (mock providers)</h1>
      {sp.notice && <p className="notice-ok">{sp.notice}</p>}
      <form action={devToggleAction} className="card space-y-3 p-5">
        <h2 className="font-bold">Moderation screener</h2>
        <p className="text-sm text-ink-soft">Forces the screener result for reviews you submit in this browser.</p>
        {["none", "pass", "flag", "reject"].map((v) => (
          <label key={v} className="flex items-center gap-2 text-sm">
            <input type="radio" name="screener" value={v} defaultChecked={current === v} /> {v === "none" ? "Real rule-based screener" : `Always ${v}`}
          </label>
        ))}
        <button className="btn-primary">Save</button>
      </form>
      <div className="card space-y-2 p-5 text-sm">
        <h2 className="font-bold">Other mocks</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Social login:</strong> Google, Facebook and X without keys open a test sign-in screen (any email).</li>
          <li><strong>$1 verification:</strong> without STRIPE_SECRET_KEY, a test checkout lets you pay, reuse a card or decline.</li>
          <li><strong>Address:</strong> any U.S. city; for towns in data/census-places.json the ZIP must match.</li>
          <li><strong>Email:</strong> magic links print to the server log, and on screen when DEV_SHOW_MAGIC_LINKS=true.</li>
        </ul>
      </div>
    </div>
  );
}
