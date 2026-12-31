import { authenticator } from "otplib";
import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { config } from "@/lib/config";
import { getOwnEmail } from "@/lib/auth";
import { enrollTotpAction, verifyTotpAction } from "@/server/actions/admin";
import { requireUser } from "@/server/session";

export default async function Mfa({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const u = await requireUser("/admin");
  if (u.staffRole === "none") redirect("/");
  const sp = await searchParams;
  if (u.hasTotp) {
    return (
      <form action={verifyTotpAction} className="card mx-auto max-w-sm space-y-3 p-5">
        <h1 className="text-xl font-bold">Staff sign-in: authenticator code</h1>
        {sp.notice && <p className="field-error">{sp.notice}</p>}
        <input name="code" inputMode="numeric" maxLength={6} className="input" required autoFocus />
        <button className="btn-primary">Verify</button>
      </form>
    );
  }
  const secret = authenticator.generateSecret();
  const uri = authenticator.keyuri((await getOwnEmail(u.id)) ?? "staff", config.productName, secret);
  const qr = await QRCode.toDataURL(uri);
  return (
    <form action={enrollTotpAction} className="card mx-auto max-w-sm space-y-3 p-5">
      <h1 className="text-xl font-bold">Set up staff MFA</h1>
      <p className="text-sm text-ink-soft">Scan with an authenticator app, then enter the 6-digit code.</p>
      {sp.notice && <p className="field-error">{sp.notice}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="Authenticator QR code" className="mx-auto h-48 w-48" />
      <p className="break-all text-center font-mono text-xs">{secret}</p>
      <input type="hidden" name="secret" value={secret} />
      <input name="code" inputMode="numeric" maxLength={6} className="input" required />
      <button className="btn-primary">Enable</button>
    </form>
  );
}
