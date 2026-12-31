# Before public launch

Not needed for the password-protected test site.

- [ ] Enzuzo privacy policy, terms and DMCA page live and their URLs set (`ENZUZO_*`).
- [ ] Real Google, Facebook and X logins on; Facebook app approved by Meta for public use.
- [ ] Stripe live keys; webhook pointed at `/api/webhooks/stripe`.
- [ ] Resend sending sign-in emails (`EMAIL_PROVIDER=resend`), then `DEV_SHOW_MAGIC_LINKS=false`.
- [ ] `MOCK_PROVIDERS=false`.
- [ ] Domain realestatelistingreviews.com connected; `NEXT_PUBLIC_SITE_URL` updated; OAuth redirect URIs updated.
- [ ] A DMCA designated agent registered with the U.S. Copyright Office (dmca.copyright.gov) if you want the safe harbor.
- [ ] Decide on `ALLOW_USER_REPORTED_ASKING_PRICE` (shows "asking price when I viewed").
- [ ] `PUBLIC_LAUNCH_ENABLED=true`; submit `/sitemap.xml` to Google Search Console.

Optional: a lawyer's read of the review guidelines and Fair Housing filters before scaling past the beta.
