/** Transactional email seam (magic links). Swap ConsoleEmailProvider for Postmark/SES/Resend in prod. */

export interface EmailProvider {
  send(to: string, subject: string, text: string): Promise<void>;
}

export class ConsoleEmailProvider implements EmailProvider {
  async send(to: string, subject: string, text: string) {
    if (process.env.NODE_ENV === "test") return;
    const masked = to.replace(/^(.).*(@.*)$/, "$1•••$2");
    console.info(`[mock-email] to=${masked} subject="${subject}"\n${text}`);
  }
}

/** Resend (resend.com). Set EMAIL_PROVIDER=resend, RESEND_API_KEY and EMAIL_FROM ("RELR <signin@yourdomain>"). */
export class ResendEmailProvider implements EmailProvider {
  async send(to: string, subject: string, text: string) {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from) throw new Error("RESEND_API_KEY and EMAIL_FROM are required for EMAIL_PROVIDER=resend");
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Resend error ${res.status}`);
  }
}

// A small sample; swap for a maintained list (e.g. disposable-email-domains) before launch.
export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com",
  "fakeinbox.com", "mintemail.com", "emailondeck.com", "tempinbox.com", "mohmal.com", "burnermail.io",
]);

export function normalizeEmail(input: string): string | null {
  const e = (input ?? "").trim().toLowerCase();
  if (e.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) return null;
  return e;
}

export function isDisposableEmail(email: string): boolean {
  const domain = email.split("@")[1] ?? "";
  return [...DISPOSABLE_EMAIL_DOMAINS].some((d) => domain === d || domain.endsWith("." + d));
}
