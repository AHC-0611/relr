import type { Metadata } from "next";
import { SocialButtons } from "@/components/SocialButtons";
import { BUDGET_BANDS } from "@/lib/budget";
import { getDb } from "@/lib/db";
import { marketPlaces, US_STATES } from "@/lib/places";
import { DISCLOSURE_ROLES, verificationState } from "@/lib/verification";
import { currentUser } from "@/server/session";
import { ConfirmEmailStep, OnboardingStep, PayButton } from "./forms";

export const metadata: Metadata = { title: "Join", robots: { index: false, follow: false } };

const ATTESTATION =
  "I am one real person with one account. I will only review homes I don't own, don't represent, and haven't been paid or rewarded to review. If I'm an agent, investor or neighbor I've said so above, and I won't review my own or directly competing listings.";

const RESULT: Record<string, { cls: string; text: string }> = {
  ready: { cls: "notice-ok", text: "You're in. You can start reviewing now — your reviews show as Unverified until you verify." },
  verified: { cls: "notice-ok", text: "Payment received. You're a Verified buyer." },
  failed: { cls: "notice-error", text: "The payment didn't go through. You can try again." },
  cancelled: { cls: "notice-info", text: "Checkout cancelled. You can verify any time." },
  duplicate: { cls: "notice-error", text: "That card has already verified another account. Each card can verify one account." },
  banned: { cls: "notice-error", text: "This card can't be used to verify an account." },
};

const PERKS = [
  "A green “Verified buyer” badge on your profile and every review",
  "Auto-publish: after 3 approved reviews, new ones go live right away",
  "Post up to 5 reviews a day and 20 a month (free accounts: 2 and 6)",
];

function Step({ n, title, done, active, children }: { n: number; title: string; done: boolean; active: boolean; children?: React.ReactNode }) {
  return (
    <li className={`card p-5 ${active ? "ring-1 ring-brick" : ""}`}>
      <div className="flex items-center gap-3">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${done ? "bg-sage text-white" : active ? "bg-brick text-white" : "bg-paper text-ink-faint"}`}>{done ? "✓" : n}</span>
        <h2 className="text-lg font-bold">{title}</h2>
      </div>
      {active && children && <div className="mt-4 pl-10">{children}</div>}
    </li>
  );
}

export default async function Verify({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { result } = await searchParams;
  const user = await currentUser();
  const st = user ? await verificationState(user.id) : null;
  const reviewer = user?.reviewerId ? await getDb().reviewer.findUnique({ where: { id: user.reviewerId }, select: { pseudonymDisplay: true, pseudonymSlug: true, isVerified: true } }) : null;
  const signedIn = !!user;
  const emailDone = !!st?.emailDone;
  const onboarded = !!st?.onboardingDone;
  const paid = !!st?.paid;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-3xl font-bold">Join and start reviewing</h1>
      <p className="mb-6 text-ink-soft">Free to join. Publicly you appear under a system-assigned pseudonym; your name and email stay private.</p>
      {result && RESULT[result] && <p className={`${RESULT[result].cls} mb-4`}>{RESULT[result].text}</p>}

      <ol className="space-y-3">
        <Step n={1} title="Sign in" done={signedIn} active={!signedIn}>
          <div className="max-w-xs"><SocialButtons next="/verify" /></div>
          <p className="hint mt-3">Or <a href="/login?next=/verify" className="underline">other sign-in options</a>.</p>
        </Step>
        {signedIn && !emailDone && (
          <Step n={2} title="Confirm your email" done={false} active>
            <ConfirmEmailStep />
          </Step>
        )}
        <Step n={signedIn && !emailDone ? 3 : 2} title="Your market and budget" done={onboarded} active={emailDone && !onboarded}>
          <OnboardingStep
            states={US_STATES}
            cities={marketPlaces().map((p) => p.city)}
            bands={BUDGET_BANDS.map((b) => b.label)}
            roles={DISCLOSURE_ROLES.map(({ value, label }) => ({ value, label }))}
            attestationText={ATTESTATION}
          />
        </Step>
        <Step n={signedIn && !emailDone ? 4 : 3} title="Get verified — $1 (optional)" done={paid} active={onboarded && !paid}>
          <div className="space-y-3 text-sm">
            <ul className="space-y-1">
              {PERKS.map((p) => (
                <li key={p} className="flex gap-2"><span className="text-sage" aria-hidden>✓</span>{p}</li>
              ))}
            </ul>
            <p className="text-ink-soft">One-time $1 card payment through Stripe. Each card can verify one account.</p>
            {st?.lastPaymentStatus === "failed" && <p className="field-error">Your last payment didn't go through.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <PayButton />
              <a href="/submit" className="btn-quiet">Skip for now</a>
            </div>
          </div>
        </Step>
      </ol>

      {reviewer && (
        <div className="card mt-6 p-5">
          <p className="eyebrow">Your public pseudonym</p>
          <p className="font-serif text-2xl">
            {reviewer.pseudonymDisplay}{" "}
            {reviewer.isVerified ? <span className="pill border-sage/30 bg-sage-light align-middle text-sage">✓ Verified buyer</span> : <span className="pill align-middle">Unverified</span>}
          </p>
          <p className="hint">Assigned by the system. You can change your market or budget once every 90 days from your account page.</p>
          <div className="mt-4 flex gap-2">
            <a href="/submit" className="btn-primary">Review a listing</a>
            <a href="/account" className="btn-secondary">Your account</a>
          </div>
        </div>
      )}
    </div>
  );
}
