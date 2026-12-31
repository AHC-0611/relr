"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authenticator } from "otplib";
import { config } from "@/lib/config";
import { decrypt, encrypt } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { isUserError } from "@/lib/errors";
import { legalIdentityLookup } from "@/lib/legal";
import {
  approveReview, clearBrigading, moderateOwnerResponse, reinstateReviewer, rejectReview, requestEdit,
  resolveAppeal, resolveReport, setLinkOrMarketStatus, strikeOrBan,
} from "@/lib/moderation-service";
import { requireStaff, requireUser } from "../session";
import type { LegalReason } from "@/generated/prisma/client";

async function run(back: string, fn: () => Promise<unknown>, ok: string) {
  let msg = ok;
  try {
    await fn();
  } catch (e) {
    msg = isUserError(e) ? e.message : "Action failed.";
    if (!isUserError(e)) console.error(e);
  }
  const sep = back.includes("?") ? "&" : "?";
  redirect(`${back}${sep}notice=${encodeURIComponent(msg)}`);
}

export async function reviewDecisionAction(fd: FormData) {
  const staff = await requireStaff();
  const id = String(fd.get("reviewId"));
  const back = String(fd.get("back") ?? "/admin/queue");
  const decision = String(fd.get("decision"));
  const notes = String(fd.get("notes") ?? "");
  if (decision === "approve") return run(back, () => approveReview(staff, id, notes), "Approved and published.");
  if (decision === "request_edit") return run(back, () => requestEdit(staff, id, notes), "Sent back to the author for edits.");
  const reason = String(fd.get("reason") ?? "");
  const enforcement = String(fd.get("enforcement") ?? "auto");
  return run(
    back,
    () => rejectReview(staff, id, reason, { notes, noteToAuthor: notes || undefined, strike: enforcement === "auto" ? undefined : enforcement === "strike", ban: enforcement === "ban", remove: decision === "remove" }),
    decision === "remove" ? "Removed." : "Rejected.",
  );
}

export async function reviewerEnforcementAction(fd: FormData) {
  const staff = await requireStaff();
  const id = String(fd.get("reviewerId"));
  const kind = String(fd.get("kind"));
  const back = String(fd.get("back") ?? "/admin/users");
  if (kind === "reinstate") return run(back, () => reinstateReviewer(staff, id), "Reinstated.");
  return run(back, () => strikeOrBan(staff, id, kind as "strike" | "ban" | "suspend", String(fd.get("reason") || "moderator_action")), "Done.");
}

export async function propertyAdminAction(fd: FormData) {
  const staff = await requireStaff();
  const back = String(fd.get("back") ?? "/admin/queue");
  const kind = String(fd.get("kind"));
  if (kind === "clear_brigading") return run(back, () => clearBrigading(staff, String(fd.get("propertyId"))), "Brigading hold cleared.");
  if (kind === "link_status") return run(back, () => setLinkOrMarketStatus(staff, { linkId: String(fd.get("linkId")) }, String(fd.get("status")) as "inactive"), "Link updated.");
  return run(back, () => setLinkOrMarketStatus(staff, { propertyId: String(fd.get("propertyId")) }, String(fd.get("status")) as "off_market"), "Market status updated.");
}

export async function reportResolveAction(fd: FormData) {
  const staff = await requireStaff();
  return run("/admin/disputes", () => resolveReport(staff, String(fd.get("reportId")), fd.get("outcome") === "removed" ? "removed" : "upheld", String(fd.get("notes") ?? "")), "Report resolved.");
}

export async function ownerResponseDecisionAction(fd: FormData) {
  const staff = await requireStaff();
  return run("/admin/disputes", () => moderateOwnerResponse(staff, String(fd.get("responseId")), fd.get("decision") === "approve", String(fd.get("notes") ?? "")), "Response moderated.");
}

export async function appealDecisionAction(fd: FormData) {
  const staff = await requireStaff();
  return run("/admin/queue?view=appeals", () => resolveAppeal(staff, String(fd.get("appealId")), fd.get("decision") === "grant", String(fd.get("notes") ?? "")), "Appeal resolved.");
}

export async function legalLookupAction(fd: FormData) {
  const staff = await requireStaff(["legal_admin"]);
  let result: unknown;
  try {
    result = await legalIdentityLookup(staff, String(fd.get("target") ?? ""), String(fd.get("reason")) as LegalReason, String(fd.get("ticket") ?? ""));
  } catch (e) {
    redirect(`/admin/audit?legal=1&notice=${encodeURIComponent(isUserError(e) ? e.message : "Lookup failed.")}`);
  }
  // Show once via a short-lived, HttpOnly cookie scoped to the audit page (never in the URL)
  (await cookies()).set("legal_result", JSON.stringify(result), { httpOnly: true, sameSite: "strict", path: "/admin/audit", maxAge: 60 });
  redirect("/admin/audit?legal=1");
}

export async function devToggleAction(fd: FormData) {
  await requireStaff(["admin", "legal_admin"]);
  if (!config.mockProviders) redirect("/admin");
  const v = String(fd.get("screener") ?? "none");
  const jar = await cookies();
  if (v === "none") jar.delete("dev_screener");
  else jar.set("dev_screener", v, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect(`/admin/dev?notice=${encodeURIComponent("Saved.")}`);
}

// ── Staff MFA (TOTP) ─────────────────────────────────────

export async function enrollTotpAction(fd: FormData) {
  const u = await requireUser("/admin");
  if (u.staffRole === "none") redirect("/");
  const secret = String(fd.get("secret") ?? "");
  const code = String(fd.get("code") ?? "");
  if (!authenticator.check(code, secret)) redirect(`/admin/mfa?notice=${encodeURIComponent("That code didn't match. Try again.")}`);
  const db = getDb();
  await db.user.update({ where: { id: u.id }, data: { totpSecretEncrypted: encrypt(secret) } });
  await db.session.update({ where: { id: u.sessionId }, data: { mfaPassed: true } });
  redirect("/admin");
}

export async function verifyTotpAction(fd: FormData) {
  const u = await requireUser("/admin");
  const db = getDb();
  const row = await db.user.findUnique({ where: { id: u.id }, select: { totpSecretEncrypted: true } });
  if (!row?.totpSecretEncrypted) redirect("/admin/mfa");
  if (!authenticator.check(String(fd.get("code") ?? ""), decrypt(row.totpSecretEncrypted))) redirect(`/admin/mfa?notice=${encodeURIComponent("Wrong code.")}`);
  await db.session.update({ where: { id: u.sessionId }, data: { mfaPassed: true } });
  redirect("/admin");
}
