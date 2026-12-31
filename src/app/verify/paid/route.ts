import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { completeStripeSession } from "@/lib/payment";

/** Stripe Checkout success page: confirms the session server-side (works even before the webhook is set up). */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("session_id");
  let result = "failed";
  if (id && config.stripeEnabled) {
    try {
      result = (await completeStripeSession(id)).outcome;
    } catch {
      result = "failed";
    }
  }
  if (result === "ignored") result = "verified";
  return NextResponse.redirect(new URL(`/verify?result=${result}`, config.siteUrl));
}
