import type { Metadata } from "next";
import "./globals.css";
import { config } from "@/lib/config";
import { currentUser } from "@/server/session";
import { LogoMark } from "@/components/Logo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title: { default: `${config.productName} — buyer reviews of homes for sale`, template: `%s · ${config.productName}` },
  description: "Homebuyers review homes for sale and say what they would pay — one page per address, linked to Zillow, Realtor.com, Trulia and more.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const staff = user && user.staffRole !== "none" && config.adminUiEnabled;
  return (
    <html lang="en">
      <body className="min-h-screen">
        {!config.publicLaunchEnabled && (
          <div className="bg-ink px-4 py-1.5 text-center text-xs text-white">Test site — hidden from search engines. Sign-ins and the $1 payment are test versions.</div>
        )}
        <header className="border-b border-paper-line bg-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <a href="/" className="flex items-center gap-2 font-serif text-2xl font-bold tracking-tight text-ink no-underline" aria-label={`${config.productName} home`}>
              <LogoMark size={30} />
              {config.productName}
            </a>
            <nav className="flex items-center gap-1 text-sm">
              <a href="/policies/guidelines" className="btn-quiet hidden sm:inline-flex">Guidelines</a>
              {staff && <a href="/admin" className="btn-quiet">Admin</a>}
              {user ? <a href="/account" className="btn-quiet">Account</a> : <a href="/login" className="btn-quiet">Sign in</a>}
              <a href={user?.reviewerId ? "/submit" : "/verify"} className="btn-primary">Review a listing</a>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
        <footer className="mt-16 border-t border-paper-line bg-white">
          <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 text-sm text-ink-soft sm:grid-cols-3">
            <div>
              <p className="flex items-center gap-1.5 font-serif text-base font-bold text-ink"><LogoMark size={18} />{config.productName}</p>
              <p className="mt-1 text-xs">Independent. Not a brokerage, MLS, appraiser or listing portal. Free for buyers. Reviews can't be bought or paid away.</p>
            </div>
            <ul className="space-y-1">
              <li><a href="/policies/guidelines" className="hover:underline">Review guidelines</a></li>
              <li><a href="/policies/terms" className="hover:underline">Terms of service</a></li>
              <li><a href="/policies/privacy" className="hover:underline">Privacy policy</a></li>
              <li><a href="/policies/dmca" className="hover:underline">DMCA / copyright</a></li>
            </ul>
            <ul className="space-y-1">
              <li><a href="/dispute" className="hover:underline">Owners &amp; agents: dispute or respond</a></li>
              <li><a href="/verify" className="hover:underline">Join or get verified</a></li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}
