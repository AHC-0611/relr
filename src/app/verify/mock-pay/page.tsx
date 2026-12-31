import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { mockPayAction } from "@/server/actions/verify";
import { requireUser } from "@/server/session";

export const metadata = { title: "Test checkout", robots: { index: false } };

export default async function MockPay({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  if (!config.mockProviders || config.stripeEnabled) notFound();
  await requireUser("/verify");
  const { session } = await searchParams;
  return (
    <div className="mx-auto max-w-md">
      <p className="notice-warn mb-4">Test mode: this screen stands in for Stripe Checkout until STRIPE_SECRET_KEY is added. No money moves.</p>
      <div className="card space-y-4 p-5">
        <h1 className="text-2xl font-bold">Pay $1.00</h1>
        <form action={mockPayAction} className="grid gap-2">
          <input type="hidden" name="session" value={session ?? ""} />
          <button name="outcome" value="pay" className="btn-primary">Pay with a new card</button>
          <button name="outcome" value="duplicate" className="btn-secondary">Pay with a card another account already used</button>
          <button name="outcome" value="decline" className="btn-danger">Card declined</button>
        </form>
      </div>
    </div>
  );
}
