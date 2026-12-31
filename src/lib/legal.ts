import { decrypt } from "./crypto";
import { getDb, getLegalDb } from "./db";
import { UserError } from "./errors";
import type { LegalReason } from "@/generated/prisma/client";

/**
 * §5.3, §11.2 — The only path from a public pseudonym to a real person.
 * Requires the legal_admin staff role, a reason code and a ticket reference; every lookup is logged
 * (append-only) BEFORE any identity data is read. Uses the legal DB role in production.
 */
export async function legalIdentityLookup(staff: { id: string; staffRole: string }, pseudonymOrId: string, reasonCode: LegalReason, ticketRef: string) {
  if (staff.staffRole !== "legal_admin") throw new UserError("Only legal admins can do this.", "forbidden");
  if (!["subpoena", "court_order", "fraud_investigation"].includes(reasonCode)) throw new UserError("Choose a legal basis.");
  const ticket = (ticketRef ?? "").trim();
  if (ticket.length < 3) throw new UserError("Enter the ticket or matter reference.");

  const q = pseudonymOrId.trim();
  const reviewer =
    (await getDb().reviewer.findFirst({ where: { OR: [{ pseudonymDisplay: q }, { pseudonymSlug: q }, ...(/^[0-9a-f-]{36}$/i.test(q) ? [{ id: q }] : [])] } })) ??
    (await getDb().pseudonymHistory.findFirst({ where: { OR: [{ pseudonymDisplay: q }, { pseudonymSlug: q }] }, include: { reviewer: true } }))?.reviewer;
  if (!reviewer) throw new UserError("No reviewer matches that pseudonym or ID.", "not_found");

  const legal = getLegalDb();
  await legal.legalAccessLog.create({ data: { adminUserId: staff.id, targetPublicReviewerId: reviewer.id, reasonCode, ticketRef: ticket } });
  const link = await legal.pseudonymLink.findUnique({ where: { publicReviewerId: reviewer.id }, include: { user: { include: { verifications: { where: { status: "verified" }, select: { provider: true, providerRefId: true, verifiedAt: true } } } } } });
  if (!link) return { reviewer: reviewer.pseudonymDisplay, found: false as const };
  const u = link.user;
  return {
    reviewer: reviewer.pseudonymDisplay,
    found: true as const,
    userId: u.id,
    email: u.emailEncrypted ? decrypt(u.emailEncrypted) : "(redacted — account deleted)",
    phone: u.phoneEncrypted ? decrypt(u.phoneEncrypted) : "(redacted)",
    accountStatus: u.accountStatus,
    createdAt: u.createdAt,
    verifications: u.verifications,
    note: "Notify the user of this disclosure unless legally prohibited (Subpoena/Disclosure Policy).",
  };
}

export async function legalAccessLog(staff: { staffRole: string }) {
  if (staff.staffRole !== "legal_admin") throw new UserError("Only legal admins can do this.", "forbidden");
  return getLegalDb().legalAccessLog.findMany({ orderBy: { accessedAt: "desc" }, take: 200 });
}
