// Puts homes that have no map location yet on the map (runs during each Vercel build; safe to repeat).
import "dotenv/config";
import { getDb } from "../src/lib/db";
import { locateProperty } from "../src/lib/reviews";

async function main() {
  const db = getDb();
  const todo = await db.property.findMany({ where: { latitude: null }, select: { id: true }, take: 100 });
  for (const p of todo) {
    await locateProperty(p.id, { retry: true });
    await new Promise((r) => setTimeout(r, 1100)); // stay within the free lookup services' rate limits
  }
  const placed = await db.property.count({ where: { latitude: { not: null } } });
  console.log(`Map locations: looked up ${todo.length}, ${placed} homes on the map.`);
  await db.$disconnect();
}
main().catch((e) => {
  // Never fail a deploy over map pins
  console.warn("Map location lookup skipped:", e instanceof Error ? e.message : e);
});
