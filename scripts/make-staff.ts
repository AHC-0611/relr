// Grant a staff role: npm run make-staff -- someone@example.com moderator|admin|legal_admin|none
import "dotenv/config";
import { encrypt, lookupHash } from "../src/lib/crypto";
import { getDb } from "../src/lib/db";
import { normalizeEmail } from "../src/lib/providers/email";

const [emailArg, role] = process.argv.slice(2);
const email = normalizeEmail(emailArg ?? "");
if (!email || !["moderator", "admin", "legal_admin", "none"].includes(role ?? "")) {
  console.error("Usage: npm run make-staff -- <email> <moderator|admin|legal_admin|none>");
  process.exit(1);
}
const db = getDb();
const emailHash = lookupHash(email);
const u = await db.user.upsert({
  where: { emailHash },
  update: { staffRole: role as "moderator" },
  create: { emailHash, emailEncrypted: encrypt(email), staffRole: role as "moderator" },
});
console.log(`${email} → ${u.staffRole}`);
await db.$disconnect();
