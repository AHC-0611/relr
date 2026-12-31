# RELR — buyer reviews of homes for sale

People paste a link to any listing (Zillow, Realtor.com, Trulia, Redfin, Homes.com…), confirm the address, and review the home: what they'd pay, how they saw it, a few tags and their opinion. Every address gets one SEO-friendly page, like `/p/ny/massapequa/123-main-st`, that collects the reviews and links out to every listing site. Built from [`docs/PRD.md`](docs/PRD.md), adjusted for the beta (see "Beta changes" below).

**Domain for launch:** realestatelistingreviews.com. The test site runs on its free `*.vercel.app` address, password-protected and hidden from search engines.

## Accounts

| Level | How | What they get |
| --- | --- | --- |
| Free | Sign in with Google, Facebook or X (or an email link) | A pseudonym like "Massapequa NY Buyer, $500K #1"; can post reviews (shown as **Unverified**, always checked by a moderator); 2 reviews/day, 6/month |
| Verified | One-time **$1** Stripe payment | **✓ Verified buyer** badge; after 3 approved reviews, new ones auto-publish; 5/day, 20/month. One card verifies one account, and a ban also blocks the card. |

Until you add real keys, every login and the $1 payment open **test screens** (any email, no money moves), so the test site works on day one.

## Run it on your laptop

You need Node.js 20.19+ and PostgreSQL (or a free Neon database).

```bash
npm install
cp .env.example .env               # Windows PowerShell: copy .env.example .env
npm run gen:secrets -- --write     # fills in the encryption keys
# edit .env → DATABASE_URL
npm run db:migrate
npm run db:seed                    # optional sample reviews (no admin accounts)
npm run dev                        # http://localhost:3000  (user staging / pass change-me)
```

## Admin: only on your computer

The deployed site has **no admin pages**: `/admin` returns 404 there. Moderation happens locally, two ways:

1. **Command line** (point `DATABASE_URL` in `.env` at the database you want to moderate):
   ```bash
   npm run mod -- queue                 # see pending reviews
   npm run mod -- approve c20532e8      # the 8-character id from the queue
   npm run mod -- reject c20532e8 harassment --note "Please describe the house, not the seller"
   npm run mod -- reports               # open reports and disputes
   ```
   All commands are listed at the top of `scripts/mod.ts`.
2. **Admin pages on localhost:** `npm run make-staff -- you@email.com admin`, then `npm run dev` and open http://localhost:3000/admin.

## Put the test site online

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md): GitHub → Vercel → Neon database → settings → migrate. About 15 minutes.

## Tests

```bash
npm run test:unit
TEST_DATABASE_URL="postgresql://…/app_test" npm test     # PowerShell: $env:TEST_DATABASE_URL="…"; npm test
```

62 tests cover link cleanup, one page per address, zero outbound requests when a link is pasted, social sign-in and account linking, the $1 verification and one-card-one-account, moderation and strikes, aggregates, sitemaps and no personal data on public pages.

## Beta changes from the PRD

- Document ID checks and phone codes are replaced by social login + email + an optional $1 card verification.
- Any U.S. address works. `LAUNCH_MARKET` can still limit it to one county.
- Admin pages run only locally; the CLI covers the same moderation actions.
- Policies come from Enzuzo: set `ENZUZO_PRIVACY_URL`, `ENZUZO_TERMS_URL`, `ENZUZO_DMCA_URL` and those pages redirect there.
- The product is called **RELR** (set by `NEXT_PUBLIC_PRODUCT_NAME`).
