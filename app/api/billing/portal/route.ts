import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { subscriptionFor } from "@/lib/billing/store";
import { stripeClient, StripeNotConfigured } from "@/lib/booking/stripe";
import { publicUrl } from "@/lib/public-url";

/**
 * Opens Stripe's hosted Customer Portal so paying workspaces can update their
 * card, download invoices, or switch/cancel their AI FLOW subscription.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.companyId) {
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }

  const subscription = await subscriptionFor(session.companyId);
  if (!subscription?.stripeCustomerId) {
    return NextResponse.json({ error: "No active Stripe billing profile found yet." }, { status: 404 });
  }

  try {
    const origin = publicUrl("/", request).origin;
    const portal = await stripeClient().billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: `${origin}/billing`,
    });
    return NextResponse.json({ portalUrl: portal.url });
  } catch (error) {
    if (error instanceof StripeNotConfigured) {
      return NextResponse.json({ error: "Stripe is not connected yet." }, { status: 503 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not open billing portal." },
      { status: 502 },
    );
  }
}
