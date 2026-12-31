import crypto from "node:crypto";

/**
 * Application-layer encryption for PII (PRD §14): AES-256-GCM.
 * In production, wrap PII_ENCRYPTION_KEY with a KMS (envelope encryption) — this module is the seam.
 * Layout: [1 byte version][12 byte IV][16 byte tag][ciphertext]
 */

const VERSION = 1;

function key(): Buffer {
  const raw = process.env.PII_ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === "production") throw new Error("PII_ENCRYPTION_KEY is required in production");
    // Deterministic dev key so local data survives restarts. Never used in production.
    return crypto.createHash("sha256").update("dev-only-pii-key").digest();
  }
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error("PII_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return buf;
}

export function encrypt(plaintext: string): Uint8Array<ArrayBuffer> {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const out = Buffer.concat([Buffer.from([VERSION]), iv, tag, ct]);
  return new Uint8Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)) as Uint8Array<ArrayBuffer>;
}

export function decrypt(blob: Uint8Array): string {
  const buf = Buffer.from(blob);
  if (buf[0] !== VERSION) throw new Error("Unknown ciphertext version");
  const iv = buf.subarray(1, 13);
  const tag = buf.subarray(13, 29);
  const ct = buf.subarray(29);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

function secret(name: string, devFallback: string): string {
  const v = process.env[name];
  if (v) return v;
  if (process.env.NODE_ENV === "production") throw new Error(`${name} is required in production`);
  return devFallback;
}

/** Keyed hash for lookups (emails, phones, IPs, user agents) without storing plaintext. */
export function lookupHash(value: string): string {
  return crypto.createHmac("sha256", secret("HASH_PEPPER", "dev-only-pepper")).update(value).digest("hex");
}

/** dedupe_token = HMAC-SHA256(vendorUniquePersonKey, OPERATOR_SALT) (PRD §11.1) */
export function dedupeTokenFor(vendorUniquePersonKey: string): string {
  return crypto.createHmac("sha256", secret("OPERATOR_SALT", "dev-only-operator-salt")).update(vendorUniquePersonKey).digest("hex");
}

export function idvWebhookSecret(): string {
  return secret("IDV_WEBHOOK_SECRET", "dev-only-idv-webhook-secret");
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
