// Runs during `npm run build`. On Vercel (or when RUN_MIGRATIONS=true) it applies database
// migrations, and seeds the sample reviews once if SEED_SAMPLE_DATA=true. Locally it does nothing.
import { execSync } from "node:child_process";

const onVercel = !!process.env.VERCEL || process.env.RUN_MIGRATIONS === "true";
if (!onVercel) process.exit(0);
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. In Vercel: Storage → Create Database → Neon, then redeploy.");
  process.exit(1);
}
const run = (cmd) => execSync(cmd, { stdio: "inherit" });
run("npx prisma migrate deploy");
if (process.env.SEED_SAMPLE_DATA === "true") run("npx tsx prisma/seed.ts");
run("npx tsx scripts/geocode-missing.ts");
