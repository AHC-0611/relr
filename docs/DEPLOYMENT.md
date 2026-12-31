# Putting RELR online as a test site

The test site lives on Vercel's free `https://<project>.vercel.app` address, behind a username and password, hidden from search engines. Your real domain (realestatelistingreviews.com) isn't touched until launch.

## 1. GitHub
Push this folder to a GitHub repo (for example `relr`).

## 2. Vercel project
Vercel → **Add New → Project** → import the repo. Framework: Next.js (detected). **Don't deploy yet.**

## 3. Database
In the project: **Storage → Create Database → Neon (Postgres)** → connect it. Vercel adds `DATABASE_URL`.

## 4. Settings (Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://<project>.vercel.app` (shown after the first deploy; update and redeploy) |
| `PUBLIC_LAUNCH_ENABLED` | `false` |
| `STAGING_BASIC_AUTH_USER` / `STAGING_BASIC_AUTH_PASSWORD` | the test-site username and a strong password |
| `MOCK_PROVIDERS` | `true` (test login and $1 screens until real keys are added) |
| `DEV_SHOW_MAGIC_LINKS` | `true` (email links show on screen until Resend is set up) |
| `PII_ENCRYPTION_KEY`, `HASH_PEPPER`, `OPERATOR_SALT` | from `npm run gen:secrets` — save them somewhere safe |

Leave `ADMIN_UI_ENABLED` unset, so `/admin` stays off on Vercel.

## 5. Database tables
Nothing to run: every Vercel build applies the migrations (`scripts/vercel-db.mjs`). Add `SEED_SAMPLE_DATA=true` to load the sample reviews (safe to leave on; it never duplicates them).

## 6. Deploy
Vercel → **Deployments → Redeploy**. Open the `.vercel.app` address and enter the test-site password.

## Turning on the real services (any time, no code changes)

### Google
console.cloud.google.com → APIs & Services → Credentials → **Create OAuth client ID** (Web). Authorized redirect URI: `https://<project>.vercel.app/auth/google/callback`. Copy the ID and secret into `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

### Facebook
developers.facebook.com → **Create app** → add **Facebook Login** → Valid OAuth Redirect URI: `https://<project>.vercel.app/auth/facebook/callback`. App ID / secret → `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET`. The app stays in development mode (only you and testers you add) until Meta reviews it.

### X
developer.x.com → create a project and app → **User authentication settings**: OAuth 2.0, type "Web App", callback `https://<project>.vercel.app/auth/x/callback`, and request email access. Client ID / secret → `X_CLIENT_ID` / `X_CLIENT_SECRET`. If X doesn't share an email, RELR asks the person to confirm one.

### Stripe ($1 verification)
dashboard.stripe.com → stay in **Test mode** → Developers → API keys → copy the secret key (`sk_test_…`) into `STRIPE_SECRET_KEY`. Test card: 4242 4242 4242 4242, any future date, any CVC. Optional webhook: endpoint `https://<project>.vercel.app/api/webhooks/stripe`, event `checkout.session.completed`, signing secret → `STRIPE_WEBHOOK_SECRET`. (The success page confirms payments by itself, so the webhook is a backup.)

### Resend (email links)
`EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM="RELR <signin@yourdomain>"`, then set `DEV_SHOW_MAGIC_LINKS=false`.

### Enzuzo (policies)
Paste your Enzuzo policy URLs into `ENZUZO_PRIVACY_URL`, `ENZUZO_TERMS_URL` and `ENZUZO_DMCA_URL`.

Each change takes effect after a redeploy. When every real service is on, set `MOCK_PROVIDERS=false`.

## Launch day
1. Vercel → Settings → Domains → add `realestatelistingreviews.com` and copy the DNS records into your registrar.
2. Set `NEXT_PUBLIC_SITE_URL=https://realestatelistingreviews.com`.
3. Update the redirect URIs at Google, Facebook and X to the new domain.
4. Switch Stripe to live keys.
5. Set `PUBLIC_LAUNCH_ENABLED=true` and redeploy, then submit `/sitemap.xml` in Google Search Console.

## Optional hardening
`prisma/sql/roles.sql` creates restricted database roles so public pages physically can't read private tables. Run it as the database owner and set `DATABASE_URL_PUBLIC_READ` / `DATABASE_URL_LEGAL`. `tests/role-smoke.ts` checks the setup.
