import type { Metadata } from "next";
import { SocialButtons } from "@/components/SocialButtons";
import { config } from "@/lib/config";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next ?? "/verify";
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-1 text-3xl font-bold">Sign in</h1>
      <p className="mb-6 text-ink-soft">Free to join. Your name and email are never shown publicly.</p>
      {sp.error && <p className="notice-error mb-4">{sp.error}</p>}
      <div className="card space-y-5 p-5">
        <SocialButtons next={next} />
        {config.emailEnabled && (
          <>
            <div className="flex items-center gap-3 text-xs text-ink-faint"><span className="h-px flex-1 bg-paper-line" />or with email<span className="h-px flex-1 bg-paper-line" /></div>
            <LoginForm next={next} />
          </>
        )}
      </div>
    </div>
  );
}
