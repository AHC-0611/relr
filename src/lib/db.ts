import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Three connection roles (PRD §9, §14; roles defined in prisma/sql/roles.sql):
 *  - db         : app role — writes public.*, limited private_identity access (no SELECT on pseudonym_links)
 *  - publicDb   : public-read role — SELECT on public.* only. Every public page and public API uses this.
 *  - legalDb    : legal_admin role — may read pseudonym_links. Only lib/legal.ts uses it, after logging.
 * In local dev all three may point at the same database URL.
 */

type Clients = { db?: PrismaClient; publicDb?: PrismaClient; legalDb?: PrismaClient };
const g = globalThis as unknown as { __prisma?: Clients };
const clients: Clients = (g.__prisma ??= {});

function make(url: string | undefined) {
  if (!url) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

export function getDb(): PrismaClient {
  return (clients.db ??= make(process.env.DATABASE_URL));
}
export function getPublicDb(): PrismaClient {
  return (clients.publicDb ??= process.env.DATABASE_URL_PUBLIC_READ ? make(process.env.DATABASE_URL_PUBLIC_READ) : getDb());
}
export function getLegalDb(): PrismaClient {
  return (clients.legalDb ??= process.env.DATABASE_URL_LEGAL ? make(process.env.DATABASE_URL_LEGAL) : getDb());
}

export type { PrismaClient };
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
