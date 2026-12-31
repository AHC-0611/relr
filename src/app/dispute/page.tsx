import type { Metadata } from "next";
import { getPublicDb } from "@/lib/db";
import { REPORT_REASONS } from "@/lib/disputes";
import { addressLine } from "@/lib/format";
import { propertyPath } from "@/lib/reviews";
import { ownerResponseAction, reportAction } from "@/server/actions/disputes";
import { currentUser } from "@/server/session";

export const metadata: Metadata = { title: "Dispute or respond", robots: { index: false, follow: false } };

const DONE: Record<string, string> = {
  legal: "Thanks. This is a high-priority report — a moderator will review it within 12 hours.",
  report: "Thanks. A moderator will review your report within 24 hours.",
  response: "Thanks. Your response will appear after moderation.",
};

export default async function Dispute({ searchParams }: { searchParams: Promise<{ review?: string; property?: string; done?: string; error?: string }> }) {
  const sp = await searchParams;
  const db = getPublicDb();
  const uuid = /^[0-9a-f-]{36}$/i;
  const review = sp.review && uuid.test(sp.review) ? await db.review.findUnique({ where: { id: sp.review }, select: { id: true, commentary: true, status: true, property: { select: { id: true, streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true } } } }) : null;
  const property = review?.property ?? (sp.property && uuid.test(sp.property) ? await db.property.findUnique({ where: { id: sp.property }, select: { id: true, streetAddress: true, unit: true, city: true, state: true, slug: true, citySlug: true } }) : null);
  const user = await currentUser();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-bold">Dispute or respond</h1>
      {sp.done && <p className="notice-ok">{DONE[sp.done]}</p>}
      {sp.error && <p className="notice-error">{sp.error}</p>}
      {!property ? (
        <p className="notice-info">Open this page from the “Report” link on a review, or “Dispute or respond” on a home page. For copyright, see <a href="/policies/dmca" className="underline">DMCA</a>.</p>
      ) : (
        <>
          <p className="text-ink-soft">
            About <a href={propertyPath(property)} className="font-semibold text-ink hover:underline">{addressLine(property)}</a>
            {review && review.status === "published" && <> — a review starting “{review.commentary.slice(0, 80)}…”</>}
          </p>

          <section className="card p-5">
            <h2 className="mb-1 text-lg font-bold">Report a review or the page</h2>
            <p className="mb-3 text-sm text-ink-soft">Policy violations, false statements of fact, personal information, discrimination. Reviews that follow the guidelines are not removed because they are negative.</p>
            <form action={reportAction} className="space-y-3">
              {review && <input type="hidden" name="review" value={review.id} />}
              <input type="hidden" name="property" value={property.id} />
              <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" name="reporterType" value="visitor" defaultChecked /> I'm a visitor</label>
                <label className="flex items-center gap-2"><input type="radio" name="reporterType" value="owner_agent" /> I'm the owner or listing agent</label>
              </div>
              <select name="reasonCode" className="input" required defaultValue="">
                <option value="" disabled>Reason…</option>
                {Object.entries(REPORT_REASONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <div>
                <label className="label text-sm" htmlFor="disputedStatement">Exact statement you dispute (required for defamation)</label>
                <input id="disputedStatement" name="disputedStatement" className="input" maxLength={500} />
              </div>
              <div>
                <label className="label text-sm" htmlFor="details">Details</label>
                <textarea id="details" name="details" rows={4} required minLength={10} maxLength={2000} className="input" placeholder="What's wrong, and why? Don't include anyone's personal information." />
              </div>
              <button className="btn-primary">Send report</button>
            </form>
          </section>

          <section className="card p-5">
            <h2 className="mb-1 text-lg font-bold">Post an owner or agent response</h2>
            <p className="mb-3 text-sm text-ink-soft">One moderated response per home, up to 800 characters, shown as “Owner/Agent Response”. It doesn't remove buyer reviews.</p>
            {!user || user.tier < 1 ? (
              <p className="text-sm">
                You need a verified email and phone first. <a href={user ? "/verify" : `/login?next=${encodeURIComponent(`/dispute?property=${property.id}`)}`} className="font-semibold text-brick underline">{user ? "Verify your phone" : "Sign in"}</a>
              </p>
            ) : (
              <form action={ownerResponseAction} className="space-y-3">
                <input type="hidden" name="property" value={property.id} />
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="radio" name="role" value="owner" defaultChecked /> Owner</label>
                  <label className="flex items-center gap-2"><input type="radio" name="role" value="listing_agent" /> Listing agent</label>
                </div>
                <textarea name="body" rows={5} minLength={20} maxLength={800} required className="input" placeholder="e.g. The roof was replaced in 2024 and permits are on file with the town." />
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="authority" required className="mt-1" /> I am the owner of this home or its listing agent, and I'm authorized to respond.</label>
                <button className="btn-primary">Submit response</button>
              </form>
            )}
          </section>

          <section className="text-sm text-ink-soft">Copyright concern? Use the <a href="/policies/dmca" className="font-semibold text-brick underline">DMCA notice page</a>.</section>
        </>
      )}
    </div>
  );
}
