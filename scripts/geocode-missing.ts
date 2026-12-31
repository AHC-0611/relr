// Puts homes that have no map location yet on the map (runs during each Vercel build; safe to repeat).
import "dotenv/config";
import { getDb } from "../src/lib/db";
import { locateProperty } from "../src/lib/reviews";

async function main() {
  const db = getDb();
  const todo = await db.property.findMany({ where: { geocodedAt: null }, select: { id: true }, take: 200 });
  for (const p of todo) await locateProperty(p.id);
  const placed = await db.property.count({ where: { latitude: { not: null } } });
  console.log(`Map locations: looked up ${todo.length}, ${placed} homes on the map.`);
  await db.$disconnect();
}
main().catch((e) => {
  // Never fail a deploy over map pins
  console.warn("Map location lookup skipped:", e instanceof Error ? e.message : e);
});
