import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { config } from "@/lib/config";

const name = config.productName;

const DRAFT = (
  <p className="notice-warn">
    Placeholder text for the beta. Replace it with your Enzuzo policy by setting its URL (ENZUZO_PRIVACY_URL / ENZUZO_TERMS_URL / ENZUZO_DMCA_URL).
  </p>
);

const PAGES: Record<string, { title: string; description: string; body: React.ReactNode }> = {
  guidelines: {
    title: "Review guidelines",
    description: `How reviews on ${name} are written, screened and moderated.`,
    body: (
      <>
        <p>Reviews here are personal opinions from buyers about homes currently listed for sale. Every review is screened automatically. A person checks every review from free (unverified) accounts, the first three from each Verified buyer, and anything flagged.</p>
        <h2>Write about the property, from your own experience</h2>
        <ul>
          <li>Say how you saw it: toured in person, or reviewed online only.</li>
          <li>Share what you would pay. That's your opinion, not an appraisal or an offer.</li>
          <li>Describe what you observed: layout, condition, updates needed, noise, lot, location factors.</li>
          <li>Describe observations, not accusations. “Noticed a musty odor and water staining on the baseboards” is fine. “The seller is hiding mold” is a factual claim we can't verify, so we won't publish it.</li>
        </ul>
        <h2>Not allowed</h2>
        <ul>
          <li><strong>Discrimination.</strong> No comments about the race, color, religion, national origin, sex, familial status, disability, sexual orientation, source of income or other protected characteristics of people in a home or neighborhood, and no coded remarks about who “belongs” somewhere (Fair Housing Act).</li>
          <li><strong>Personal information.</strong> No names, employers, phone numbers, emails, license plates or other details about owners, agents, tenants or neighbors.</li>
          <li><strong>Insults and harassment.</strong> Criticize the price or the house, not the people.</li>
          <li><strong>Solicitation.</strong> No links, promo codes, or “DM me” offers in reviews.</li>
          <li><strong>Conflicts.</strong> Don't review a home you own, represent, are paid to review, or (for disclosed agents) one that directly competes with your listing.</li>
        </ul>
        <h2>Examples</h2>
        <table className="table">
          <thead><tr><th>Submission</th><th>Decision</th></tr></thead>
          <tbody>
            <tr><td>“Toured the open house Sunday. Kitchen cabinets are painted over older boxes and the upstairs bath needs a full gut. With renovated comps nearby around $520K, I would bid $465K.”</td><td>Accepted</td></tr>
            <tr><td>“Reviewed online only. Given the corner lot on a four-lane road, $580K feels high to me; I would top out at $525K.”</td><td>Accepted</td></tr>
            <tr><td>An insult about the seller with no observations.</td><td>Rejected</td></tr>
            <tr><td>“The seller is deliberately hiding black mold and the agent forged the disclosure.”</td><td>Rejected — resubmit with only what you observed</td></tr>
            <tr><td>Any remark about a protected group moving onto a block.</td><td>Rejected + strike</td></tr>
            <tr><td>An owner's name, employer and phone number.</td><td>Rejected + permanent ban</td></tr>
            <tr><td>“DM me, I'm a local agent with off-market deals!”</td><td>Rejected + strike</td></tr>
          </tbody>
        </table>
        <h2>Strikes</h2>
        <p>First violation: warning and rejection. Second within 90 days: 14-day cooldown and loss of auto-publish. Third, or any severe doxxing, hate speech or fraud: permanent ban. You can appeal a rejected review once, within 14 days, from your account page.</p>
        <h2>Owners and agents</h2>
        <p>Owners and listing agents can report a review for a policy violation, a false statement of fact, or personal information, and can post one moderated response per home. Nobody can pay to remove or hide a review that follows these guidelines.</p>
      </>
    ),
  },
  privacy: {
    title: "Privacy policy",
    description: `How ${name} handles identity verification and personal data.`,
    body: (
      <>
        {DRAFT}
        <h2>What's public</h2>
        <p>Your system-assigned pseudonym (for example “Massapequa NY Buyer, $500K #1”), your shopping town or county and budget band, any disclosure badge, and the reviews you publish. Towns with fewer than 15,000 residents are shown at the county level to reduce re-identification risk.</p>
        <h2>What's private</h2>
        <p>Your email (encrypted), which social login you used, whether you've paid the $1 verification, and a one-way code made from your card that prevents duplicate accounts. These live in a separate, access-restricted database schema and are never shown on public pages or APIs.</p>
        <h2>Payments</h2>
        <p>Stripe processes the $1 verification. We never see or store your card number.</p>
        <h2>Disclosure</h2>
        <p>We only link a pseudonym to a real person in response to valid legal process (such as a subpoena or court order) or a fraud investigation, every access is logged, and we notify you unless the law prohibits it.</p>
        <h2>Your rights</h2>
        <p>From your account page you can download your data or delete your account. Deletion removes your contact details and retracts your reviews; we keep only minimal fraud-prevention records so bans can't be evaded.</p>
        <h2>Analytics</h2>
        <p>No advertising trackers. No analytics on verification or account pages.</p>
      </>
    ),
  },
  terms: {
    title: "Terms of service",
    description: `Terms for using ${name}.`,
    body: (
      <>
        {DRAFT}
        <ul>
          <li>{name} is an independent forum for buyer opinions. It is not a real estate brokerage, MLS participant, appraiser or listing portal, and nothing here is an offer to buy.</li>
          <li>Prices are personal opinions or simple medians of opinions, not appraisals or valuations.</li>
          <li>One account per person. You must pass identity verification to post.</li>
          <li>You're responsible for what you post. Post only your own honest opinions and observations, and follow the review guidelines.</li>
          <li>We may remove content and suspend accounts that break the guidelines.</li>
          <li>We don't accept payment to remove, hide or alter compliant reviews, and we don't pay or reward people for positive or negative reviews.</li>
          <li>Nothing in these terms restricts your right to post honest reviews elsewhere (Consumer Review Fairness Act).</li>
        </ul>
      </>
    ),
  },
  dmca: {
    title: "DMCA and copyright",
    description: `How to send a copyright notice to ${name}.`,
    body: (
      <>
        {DRAFT}
        <p>{name} doesn't host listing photos, floor plans or listing descriptions. Reviews are written by buyers. If you believe content here infringes your copyright, send a notice to our designated agent with the elements required by 17 U.S.C. § 512(c)(3).</p>
        <p className="notice-info">Designated agent: <strong>[to be registered with the U.S. Copyright Office before launch]</strong><br />Address: [ ]<br />Email: [ ]</p>
        <p>Repeat infringers' accounts are terminated. You can also start from the <a href="/dispute" className="text-brick underline">dispute form</a>.</p>
      </>
    ),
  },
};

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const pg = PAGES[(await params).page];
  if (!pg) return {};
  return { title: pg.title, description: pg.description, alternates: { canonical: `/policies/${(await params).page}` } };
}

export default async function Policy({ params }: { params: Promise<{ page: string }> }) {
  const slug = (await params).page;
  const pg = PAGES[slug];
  if (!pg) notFound();
  // Enzuzo-hosted policies take over when their URLs are set (ENZUZO_PRIVACY_URL, ENZUZO_TERMS_URL, ENZUZO_DMCA_URL)
  const hosted = config.policyUrls[slug];
  if (hosted && /^https:\/\//.test(hosted)) redirect(hosted);
  return (
    <article className="prose-policy mx-auto max-w-3xl space-y-4 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_li]:py-0.5 [&_p]:leading-relaxed">
      <h1 className="text-3xl font-bold">{pg.title}</h1>
      {pg.body}
    </article>
  );
}
