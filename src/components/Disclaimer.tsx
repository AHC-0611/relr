export function PriceDisclaimer({ compact = false }: { compact?: boolean }) {
  return (
    <p className={compact ? "text-xs text-ink-faint" : "notice-info"}>
      <strong className="font-semibold text-ink">Buyer opinions, not appraisals.</strong> Prices here are what individual buyers say they
      would personally pay, and simple medians of those opinions. They are not appraisals, automated valuations, or offers, and this site is not a
      brokerage or MLS. Listing details come only from the linked listing sites.
    </p>
  );
}
