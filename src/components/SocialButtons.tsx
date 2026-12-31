import { OAUTH_PROVIDERS, providerMode } from "@/lib/oauth";

const ICONS: Record<string, React.ReactNode> = {
  google: (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
  ),
  facebook: (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v2.9h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>
  ),
  x: (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="#000" d="M18.2 2h3.4l-7.4 8.5L23 22h-6.8l-5.3-7-6.1 7H1.4l7.9-9L1 2h7l4.8 6.4L18.2 2zm-1.2 18h1.9L7.1 3.9H5.1L17 20z"/></svg>
  ),
};

export function SocialButtons({ next = "/verify" }: { next?: string }) {
  const shown = OAUTH_PROVIDERS.filter((p) => providerMode(p.id) !== "off");
  if (!shown.length) return null;
  return (
    <div className="space-y-2">
      {shown.map((p) => (
        <a key={p.id} href={`/auth/${p.id}/start?next=${encodeURIComponent(next)}`} className="btn-secondary w-full no-underline">
          {ICONS[p.id]} Continue with {p.label}
          {providerMode(p.id) === "mock" && <span className="ml-1 text-[11px] font-normal text-ink-faint">(test)</span>}
        </a>
      ))}
    </div>
  );
}
