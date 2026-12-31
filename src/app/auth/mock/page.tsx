import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { isProvider, OAUTH_PROVIDERS, providerMode } from "@/lib/oauth";
import { mockOAuthAction } from "@/server/actions/oauth";

export const metadata = { title: "Test sign-in", robots: { index: false } };

export default async function MockOAuth({ searchParams }: { searchParams: Promise<{ provider?: string; next?: string; error?: string }> }) {
  const sp = await searchParams;
  if (!config.mockProviders || !sp.provider || !isProvider(sp.provider) || providerMode(sp.provider) !== "mock") notFound();
  const label = OAUTH_PROVIDERS.find((p) => p.id === sp.provider)!.label;
  return (
    <div className="mx-auto max-w-sm">
      <p className="notice-warn mb-4">Test mode: this screen stands in for {label} until its developer keys are added. Use any email.</p>
      <form action={mockOAuthAction} className="card space-y-3 p-5">
        <h1 className="text-2xl font-bold">Continue with {label}</h1>
        {sp.error && <p className="field-error">{sp.error}</p>}
        <input type="hidden" name="provider" value={sp.provider} />
        <input type="hidden" name="next" value={sp.next ?? "/verify"} />
        <label className="label" htmlFor="email">Test account email</label>
        <input id="email" name="email" type="email" required className="input" placeholder="tester@example.com" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="shareEmail" defaultChecked /> {label} shares my confirmed email
        </label>
        <p className="hint">Untick to test an X account that gives no email (you'll be asked to confirm one).</p>
        <button className="btn-primary w-full">Continue</button>
      </form>
    </div>
  );
}
