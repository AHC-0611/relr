import { NextResponse } from "next/server";
import { exportAccountData } from "@/lib/account";
import { currentUser } from "@/server/session";

export async function GET() {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const data = await exportAccountData(u.id, u.reviewerId);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="my-data.json"', "Cache-Control": "no-store" },
  });
}
