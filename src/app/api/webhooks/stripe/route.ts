import { NextResponse, type NextRequest } from "next/server";
import { isUserError } from "@/lib/errors";
import { completeStripeSession, stripeWebhookEvent } from "@/lib/payment";

/** Stripe webhook (checkout.session.completed). Point Stripe at /api/webhooks/stripe and set STRIPE_WEBHOOK_SECRET. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  try {
    const event = stripeWebhookEvent(raw, req.headers.get("stripe-signature") ?? "");
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as { id: string };
      const r = await completeStripeSession(session.id);
      return NextResponse.json({ received: true, outcome: r.outcome });
    }
    return NextResponse.json({ received: true });
  } catch (e) {
    const code = isUserError(e) ? e.code : "error";
    return NextResponse.json({ received: false, error: code }, { status: code === "bad_signature" ? 401 : 400 });
  }
}
