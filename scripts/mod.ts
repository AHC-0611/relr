/**
 * Local moderation from the command line — no admin website needed.
 * Point DATABASE_URL (in .env) at the database you want to moderate, then:
 *
 *   npm run mod -- queue                          pending reviews, oldest first
 *   npm run mod -- show <reviewId>
 *   npm run mod -- approve <reviewId>
 *   npm run mod -- reject <reviewId> <reason> [--strike|--no-strike|--ban] [--note "text for the author"]
 *   npm run mod -- edit <reviewId> "what the author should change"
 *   npm run mod -- reports                        open reports and disputes
 *   npm run mod -- close-report <reportId> upheld|removed
 *   npm run mod -- appeals | grant <appealId> | deny <appealId>
 *   npm run mod -- responses | approve-response <id> | reject-response <id>
 *   npm run mod -- clear-brigading <propertyId>
 *
 * Reasons: defamation_risk fair_housing pii_doxxing harassment spam low_effort conflict_of_interest off_topic other
 * Every action is written to the append-only moderation_events log as moderator "local-cli".
 */
import "dotenv/config";
import { getDb } from "../src/lib/db";
import {
  approveReview, clearBrigading, moderateOwnerResponse, REJECT_REASONS, rejectReview, requestEdit, resolveAppeal, resolveReport,
} from "../src/lib/moderation-service";
import { REASON_LABELS } from "../src/lib/providers/moderation";

const STAFF = { id: "00000000-0000-0000-0000-00000000c11e", staffRole: "admin" };
const db = getDb();
const [cmd, ...args] = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};
const short = (id: string) => id.slice(0, 8);
const age = (d: Date) => `${Math.floor((Date.now() - d.getTime()) / 3_600_000)}h`;

/** Accepts a full id or the 8-character prefix printed by the list commands. */
async function resolveId(table: "review" | "appeal" | "ownerResponse" | "reportOrDispute" | "property", idOrPrefix: string) {
  if (!idOrPrefix) throw new Error("Missing id");
  if (idOrPrefix.length === 36) return idOrPrefix;
  const t = { review: "reviews", appeal: "appeals", ownerResponse: "owner_responses", reportOrDispute: "reports_and_disputes", property: "properties" }[table];
  const rows = await db.$queryRawUnsafe<{ id: string }[]>(`SELECT id::text FROM "public"."${t}" WHERE id::text LIKE $1 LIMIT 2`, `${idOrPrefix}%`);
  if (rows.length !== 1) throw new Error(rows.length ? "That prefix matches more than one row" : "No row with that id");
  return rows[0].id;
}

async function main() {
  switch (cmd) {
    case "queue": {
      const rows = await db.review.findMany({ where: { status: "pending_moderation" }, orderBy: { createdAt: "asc" }, take: 50, include: { property: true, reviewer: true } });
      if (!rows.length) return console.log("Queue is empty.");
      for (const r of rows) {
        console.log(`\n${short(r.id)}  ${age(r.createdAt)} old  ${r.property.streetAddress}, ${r.property.city} ${r.property.state}`);
        console.log(`  by ${r.reviewer.pseudonymDisplay}${r.reviewer.isVerified ? " ✓verified" : " (unverified)"} · $${r.priceOpinionUsd.toLocaleString()} · ${r.visitType}`);
        console.log(`  holds: ${r.holdReasons.join(", ") || "-"}  screen: ${r.autoScreenReasons.map((c) => REASON_LABELS[c] ?? c).join(", ") || "clean"}`);
        console.log(`  "${r.commentary}"`);
      }
      return;
    }
    case "show": {
      const r = await db.review.findUniqueOrThrow({ where: { id: await resolveId("review", args[0]) }, include: { property: { include: { links: true } }, reviewer: { include: { strikes: true } } } });
      return console.log(JSON.stringify({ ...r, property: { address: `${r.property.streetAddress}, ${r.property.city} ${r.property.state}`, links: r.property.links.map((l) => l.normalizedUrl) } }, null, 2));
    }
    case "approve":
      await approveReview(STAFF, await resolveId("review", args[0]));
      return console.log("Approved and published.");
    case "reject": {
      const reason = args[1];
      if (!REJECT_REASONS[reason]) throw new Error(`Reason must be one of: ${Object.keys(REJECT_REASONS).join(" ")}`);
      const res = await rejectReview(STAFF, await resolveId("review", args[0]), reason, {
        noteToAuthor: opt("--note"),
        strike: flag("--strike") ? true : flag("--no-strike") ? false : undefined,
        ban: flag("--ban"),
      });
      return console.log(`Rejected.${res.enforcement ? ` Enforcement: ${res.enforcement}.` : ""}`);
    }
    case "edit":
      await requestEdit(STAFF, await resolveId("review", args[0]), args.slice(1).join(" "));
      return console.log("Sent back to the author.");
    case "reports": {
      const rows = await db.reportOrDispute.findMany({ where: { status: "open" }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] });
      if (!rows.length) return console.log("No open reports.");
      for (const r of rows) console.log(`\n${short(r.id)}  ${r.priority.toUpperCase()}  ${age(r.createdAt)} old  ${r.reasonCode} on ${r.targetType} ${short(r.targetId)}\n  ${r.details.replace(/\n+/g, " ")}`);
      return;
    }
    case "close-report":
      await resolveReport(STAFF, await resolveId("reportOrDispute", args[0]), args[1] === "removed" ? "removed" : "upheld");
      return console.log("Report closed.");
    case "appeals": {
      const rows = await db.appeal.findMany({ where: { status: "open" }, include: { review: true } });
      if (!rows.length) return console.log("No open appeals.");
      for (const a of rows) console.log(`\n${short(a.id)}  review ${short(a.reviewId)}\n  review: "${a.review.commentary}"\n  appeal: "${a.body}"`);
      return;
    }
    case "grant":
    case "deny":
      await resolveAppeal(STAFF, await resolveId("appeal", args[0]), cmd === "grant");
      return console.log(cmd === "grant" ? "Appeal granted; review published." : "Appeal denied.");
    case "responses": {
      const rows = await db.ownerResponse.findMany({ where: { status: "pending_moderation" }, include: { property: true } });
      if (!rows.length) return console.log("No owner responses waiting.");
      for (const r of rows) console.log(`\n${short(r.id)}  ${r.responderRole} · ${r.property.streetAddress}, ${r.property.city}\n  "${r.body}"`);
      return;
    }
    case "approve-response":
    case "reject-response":
      await moderateOwnerResponse(STAFF, await resolveId("ownerResponse", args[0]), cmd === "approve-response");
      return console.log("Done.");
    case "clear-brigading":
      await clearBrigading(STAFF, await resolveId("property", args[0]));
      return console.log("Hold cleared.");
    default:
      console.log("Commands: queue | show | approve | reject | edit | reports | close-report | appeals | grant | deny | responses | approve-response | reject-response | clear-brigading\nSee scripts/mod.ts for details.");
  }
}

main()
  .catch((e) => {
    console.error("Error:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
