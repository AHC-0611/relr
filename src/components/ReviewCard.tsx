import { date, usd } from "@/lib/format";
import type { PublicReview } from "@/lib/public-data";

export function ReviewCard({ review, showReport = true, property }: { review: PublicReview; showReport?: boolean; property?: { path: string; label: string } }) {
  return (
    <article className="card p-5" id={`review-${review.id}`}>
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <a href={`/b/${review.buyerSlug}`} className="font-semibold text-ink hover:underline">
            {review.pseudonym}
          </a>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {review.verified ? <span className="pill border-sage/30 bg-sage-light text-sage">✓ Verified buyer</span> : <span className="pill">Unverified</span>}
            {review.disclosureBadge && <span className="pill border-amber/30 bg-amber-light text-amber">{review.disclosureBadge}</span>}
          </div>
          {review.previouslyReviewedAs && <p className="text-xs text-ink-faint">Previously reviewed as {review.previouslyReviewedAs}</p>}
          {property && (
            <p className="mt-1 text-sm">
              <a href={property.path} className="text-ink-soft hover:underline">{property.label}</a>
            </p>
          )}
        </div>
        <div className="shrink-0 text-right text-xs text-ink-faint">
          <p>{review.visitType === "in_person" ? "Toured in person" : "Reviewed online only"}</p>
          <p>{date(review.publishedAt)}</p>
        </div>
      </header>
      <dl className="mb-3 grid grid-cols-2 gap-3 sm:max-w-md">
        <div>
          <dt className="eyebrow">What I would pay</dt>
          <dd className="font-serif text-2xl">{usd(review.priceOpinionUsd)}</dd>
        </div>
        {review.userReportedAskingPriceUsd && (
          <div>
            <dt className="eyebrow">Asking when I viewed</dt>
            <dd className="text-lg">{usd(review.userReportedAskingPriceUsd)}</dd>
            <dd className="text-[11px] leading-tight text-ink-faint">User-reported on {date(review.askingPriceReportedOn)}; unverified, check linked listing.</dd>
          </div>
        )}
      </dl>
      <ul className="mb-3 flex flex-wrap gap-1.5">
        {review.tags.map((t) => (
          <li key={t} className="pill">{t}</li>
        ))}
      </ul>
      <p className="whitespace-pre-line text-[15px] leading-relaxed">{review.commentary}</p>
      {showReport && (
        <footer className="mt-4 flex gap-4 text-xs">
          <a href={`/dispute?review=${review.id}`} className="text-ink-faint hover:text-brick hover:underline">Report</a>
        </footer>
      )}
    </article>
  );
}
