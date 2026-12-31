import type { Metadata } from "next";
import { getOwnEmail } from "@/lib/auth";
import { BUDGET_BANDS } from "@/lib/budget";
import { LIMITS } from "@/lib/config";
import { getDb } from "@/lib/db";
import { addressLine, date, usd } from "@/lib/format";
import { marketPlaces, US_STATES } from "@/lib/places";
import { REASON_LABELS } from "@/lib/providers/moderation";
import { propertyPath } from "@/lib/reviews";
import { badgeFor } from "@/lib/verification";
import { changeMarketAction, deleteAccountAction } from "@/server/actions/account";
import { appealReviewAction, retractReviewAction } from "@/server/actions/reviews";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false } };

const STATUS: Record<string, { label: string; cls: string }> = {
  published: { label: "Published", cls: "bg-sage-light text-sage" },
  pending_moderation: { label: "Waiting for moderation", cls: "bg-amber-light text-amber" },
  rejected: { label: "Rejected", cls: "bg-brick-light text-brick-dark" },
  removed: { label: "Removed", cls: "bg-brick-light text-brick-dark" },
  retracted: { label: "Retracted", cls: "bg-paper text-ink-faint" },
};

const SUBMITTED: Record<string, string> = {
  published: "Your review is live.",
  pending_moderation: "Thanks! Your review is in the moderation queue (usually within 24 hours). Verified buyers can skip the queue after 3 approved reviews.",
  rejected: "Your review wasn't published because it breaks the review guidelines. See the reason below; you can appeal within 14 days.",
};

export default async function Account({ searchParams }: { searchParams: Promise<{ notice?: string; submitted?: string; property?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser("/account");
  const db = getDb();
  const email = await getOwnEmail(u.id);
  const reviewer = u.reviewerId
    ? await db.reviewer.findUnique({
        where: { id: u.reviewerId },
        include: {
          reviews: { orderBy: { createdAt: "desc" }, include: { property: true, appeal: true } },
          strikes: { orderBy: { createdAt: "desc" } },
        },
      })
    : null;
  const places = marketPlaces();
  const nextMarketChange = reviewer ? new Date((reviewer.marketChangedAt ?? reviewer.createdAt).getTime() + LIMITS.marketChangeCooldownDays * 86_400_000) : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Your account</h1>
          <p className="text-sm text-ink-soft">Private dashboard. Only you can see this page.</p>
        </div>
        <a href="/logout" className="btn-secondary">Sign out</a>
      </div>
      {sp.notice && <p className="notice-info">{sp.notice}</p>}
      {sp.submitted && SUBMITTED[sp.submitted] && (
        <p className={sp.submitted === "rejected" ? "notice-error" : "notice-ok"}>
          {SUBMITTED[sp.submitted]} {sp.property && sp.submitted === "published" && <a href={sp.property} className="font-semibold underline">View the home page</a>}
        </p>
      )}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="card p-5 text-sm">
          <h2 className="mb-3 text-lg font-bold">Identity (private)</h2>
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-ink-soft">Email</dt><dd>{email}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Email confirmed</dt><dd>{u.emailVerified ? "Yes" : "No"}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">$1 verification</dt><dd>{u.tier >= 2 ? "Verified" : "Not yet"}</dd></div>
          </dl>
          {u.tier < 2 && <a href="/verify" className="btn-primary mt-4">{u.reviewerId ? "Get verified for $1" : "Finish joining"}</a>}
        </div>
        {reviewer && (
          <div className="card p-5 text-sm">
            <h2 className="mb-3 text-lg font-bold">Public pseudonym</h2>
            <p className="font-serif text-xl">
              <a href={`/b/${reviewer.pseudonymSlug}`} className="hover:underline">{reviewer.pseudonymDisplay}</a>
            </p>
            {badgeFor(reviewer.disclosureRole) && <p className="pill mt-1">{badgeFor(reviewer.disclosureRole)}</p>}
            <dl className="mt-3 space-y-1">
              <div className="flex justify-between"><dt className="text-ink-soft">Approved reviews</dt><dd>{reviewer.approvedReviewCount}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-soft">Badge</dt><dd>{reviewer.isVerified ? "✓ Verified buyer" : "Unverified"}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-soft">Auto-publish</dt><dd>{!reviewer.isVerified ? "Verified accounts only" : reviewer.isGraduated ? "Yes" : `After ${LIMITS.graduationApprovedCount} approved reviews with no violations`}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-soft">Status</dt><dd>{reviewer.status}{reviewer.cooldownUntil && reviewer.cooldownUntil > new Date() ? ` until ${date(reviewer.cooldownUntil)}` : ""}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-soft">Strikes</dt><dd>{reviewer.strikes.length}</dd></div>
            </dl>
          </div>
        )}
      </section>

      {reviewer && (
        <section>
          <div className="mb-3 flex items-end justify-between">
            <h2 className="text-2xl font-bold">Your reviews</h2>
            <a href="/submit" className="btn-primary">Review a listing</a>
          </div>
          {reviewer.reviews.length === 0 && <p className="notice-info">You haven't written any reviews yet.</p>}
          <ul className="space-y-3">
            {reviewer.reviews.map((r) => {
              const st = STATUS[r.status];
              const canEdit = ["published", "pending_moderation"].includes(r.status) && (!r.lastEditedAt || Date.now() - r.lastEditedAt.getTime() > LIMITS.editCooldownDays * 86_400_000);
              const canAppeal = ["rejected", "removed"].includes(r.status) && !r.appeal && Date.now() - r.updatedAt.getTime() < LIMITS.appealWindowDays * 86_400_000;
              return (
                <li key={r.id} className="card p-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <a href={propertyPath(r.property)} className="font-semibold hover:underline">{addressLine(r.property)}</a>
                      <p className="text-ink-soft">
                        {usd(r.priceOpinionUsd)} · {r.visitType === "in_person" ? "In person" : "Online only"} · submitted {date(r.createdAt)}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-ink-soft">{r.commentary}</p>
                  {r.moderatorNote && <p className="notice-warn mt-2 text-xs">Moderator: {r.moderatorNote}</p>}
                  {r.status === "rejected" && r.autoScreenReasons.length > 0 && !r.moderatorNote && (
                    <p className="notice-error mt-2 text-xs">Automatic screening: {r.autoScreenReasons.map((c) => REASON_LABELS[c] ?? c).join(" · ")}</p>
                  )}
                  {r.appeal && <p className="mt-2 text-xs text-ink-soft">Appeal: {r.appeal.status}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canEdit && <a href={`/submit?edit=${r.id}`} className="btn-secondary">Edit</a>}
                    {["published", "pending_moderation"].includes(r.status) && (
                      <form action={retractReviewAction}>
                        <input type="hidden" name="reviewId" value={r.id} />
                        <button className="btn-quiet">Retract</button>
                      </form>
                    )}
                  </div>
                  {canAppeal && (
                    <form action={appealReviewAction} className="mt-3 space-y-2">
                      <input type="hidden" name="reviewId" value={r.id} />
                      <label className="label text-xs" htmlFor={`appeal-${r.id}`}>Appeal this decision (once, within 14 days)</label>
                      <textarea id={`appeal-${r.id}`} name="body" rows={2} minLength={20} maxLength={1000} required className="input" />
                      <button className="btn-secondary">Submit appeal</button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {reviewer && (
        <section className="card p-5">
          <h2 className="mb-1 text-lg font-bold">Change market or budget</h2>
          <p className="mb-3 text-sm text-ink-soft">
            Once every {LIMITS.marketChangeCooldownDays} days. You'll get a new pseudonym; past reviews stay linked to you with a “Previously reviewed as…” note.
            {nextMarketChange && nextMarketChange > new Date() && ` Next change available ${date(nextMarketChange)}.`}
          </p>
          <form action={changeMarketAction} className="flex flex-wrap items-end gap-2">
            <input name="city" className="input w-48" defaultValue={reviewer.marketCity} list="acct-cities" aria-label="Town" />
            <datalist id="acct-cities">{places.map((p) => <option key={p.city} value={p.city} />)}</datalist>
            <select name="state" className="input w-auto" defaultValue={reviewer.marketState} aria-label="State">
              {US_STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <select name="budgetBand" className="input w-auto" defaultValue={reviewer.budgetBand}>
              {BUDGET_BANDS.map((b) => <option key={b.label}>{b.label}</option>)}
            </select>
            <button className="btn-secondary">Change</button>
          </form>
        </section>
      )}

      <section className="card space-y-3 p-5 text-sm">
        <h2 className="text-lg font-bold">Your data</h2>
        <a href="/account/export" className="btn-secondary">Download my data (JSON)</a>
        <form action={deleteAccountAction} className="space-y-2 border-t border-paper-line pt-3">
          <p>Delete your account: removes your email, unlinks your social logins, signs you out everywhere and retracts your reviews. If you verified, we keep a one-way code for your card so bans can't be evaded.</p>
          <div className="flex gap-2">
            <input name="confirm" className="input w-40" placeholder="Type DELETE" />
            <button className="btn-danger">Delete account</button>
          </div>
        </form>
      </section>
    </div>
  );
}
