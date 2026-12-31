// Fresh values for the secret env vars.
//   npm run gen:secrets            → print them
//   npm run gen:secrets -- --write → fill the empty ones in .env (works the same on Windows)
import crypto from "node:crypto";
import fs from "node:fs";
const names = ["PII_ENCRYPTION_KEY", "HASH_PEPPER", "OPERATOR_SALT"];
const values = Object.fromEntries(names.map((n) => [n, crypto.randomBytes(32).toString("base64")]));
if (process.argv.includes("--write")) {
  let env = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
  for (const n of names) {
    const re = new RegExp(`^${n}=.*$`, "m");
    const line = `${n}="${values[n]}"`;
    const current = env.match(re)?.[0];
    if (!current) env += `${env.endsWith("\n") || !env ? "" : "\n"}${line}\n`;
    else if (/^[A-Z_]+=("")?\s*(#.*)?$/.test(current)) env = env.replace(re, line);
  }
  fs.writeFileSync(".env", env);
  console.log("Filled empty secrets in .env");
} else {
  for (const n of names) console.log(`${n}="${values[n]}"`);
}
