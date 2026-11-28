import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

// Subscription price IDs (monthly membership tiers - Live Mode)
// ONLY these may be used with mode: "subscription". One-time must never use these.
const SUBSCRIPTION_PRICE_IDS = [
  "price_1SZzuiDPFz6EvGtXYESbd263", // Patron - $25/mo
  "price_1SZzvNDPFz6EvGtXP9Oj7yiW", // Champion - $50/mo
  "price_1SZzvpDPFz6EvGtXtxEB39Fo", // Producer Circle - $100/mo
];

// One-time price IDs (fixed amounts). Only these + custom donation are allowed for mode: "payment".
const ONE_TIME_PRICE_IDS = [
  "price_1Sa00IDPFz6EvGtXu5s0eTXy", // $25 one-time
  "price_1Sa00vDPFz6EvGtX4rfNTebc", // $50 one-time
  "price_1Sa01HDPFz6EvGtXJdOXyDsY", // $100 one-time
];

// Custom adjustable donation price ID (Live Mode). Used with price_data override for custom amount.
const CUSTOM_DONATION_PRICE_ID = "price_1Sa06yDPFz6EvGtXw9IY9cob";

// Sentinel price id for yearly memberships. Amount and tier are validated below.
// This is not a Stripe price and must never be retrieved from Stripe.
const YEARLY_MEMBERSHIP_PRICE_ID = "yearly_membership";

const YEARLY_MEMBERSHIP_TIERS: Record<
  string,
  { minCents: number; maxCents: number }
> = {
  "Tlön": { minCents: 150000, maxCents: 299900 },
  Uqbar: { minCents: 300000, maxCents: 2500000 },
  "Orbis Tertius": { minCents: 2500100, maxCents: 99999999 },
};

const ENV = process.env.VERCEL_ENV === "production" ? "prod" : "dev";

// Tier labels for metadata (donation_type, tier, source). Used by webhook for emails.
const SUBSCRIPTION_TIERS: Record<string, string> = {
  [SUBSCRIPTION_PRICE_IDS[0]]: "25",
  [SUBSCRIPTION_PRICE_IDS[1]]: "50",
  [SUBSCRIPTION_PRICE_IDS[2]]: "100",
};
const ONE_TIME_TIERS: Record<string, string> = {
  [ONE_TIME_PRICE_IDS[0]]: "25",
  [ONE_TIME_PRICE_IDS[1]]: "50",
  [ONE_TIME_PRICE_IDS[2]]: "100",
};

function getTier(priceId: string, isSubscription: boolean, isCustomDonation: boolean): string {
  if (isCustomDonation) return "custom";
  if (isSubscription) return SUBSCRIPTION_TIERS[priceId] ?? "unknown";
  return ONE_TIME_TIERS[priceId] ?? "custom";
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.STRIPE_SECRET_KEY) {
      console.error("STRIPE_SECRET_KEY is not set");
      return NextResponse.json(
        { error: "Stripe secret key is not configured" },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { priceId, quantity = 1, successUrl, cancelUrl, metadata = {} } = body;

    if (!priceId || !successUrl || !cancelUrl) {
      return NextResponse.json(
        { error: "Missing required fields: priceId, successUrl, cancelUrl" },
        { status: 400 }
      );
    }

    const isSubscription = SUBSCRIPTION_PRICE_IDS.includes(priceId);
    const isCustomDonation = priceId === CUSTOM_DONATION_PRICE_ID;
    const isOneTimePrice = ONE_TIME_PRICE_IDS.includes(priceId);
    const isYearlyMembership = priceId === YEARLY_MEMBERSHIP_PRICE_ID;

    if (isYearlyMembership) {
      const tierName = typeof metadata.tier === "string" ? metadata.tier : "";
      const tierLimits = YEARLY_MEMBERSHIP_TIERS[tierName];
      const amountCents = parseAmountCents(metadata.customAmount);
      if (!tierLimits || amountCents == null) {
        return NextResponse.json(
          { error: "Choose a yearly membership and enter an amount in its range." },
          { status: 400 }
        );
      }
      if (amountCents < tierLimits.minCents || amountCents > tierLimits.maxCents) {
        return NextResponse.json(
          { error: yearlyRangeError(tierName, tierLimits, amountCents) },
          { status: 400 }
        );
      }

      const donationType = "yearly";
      const sessionParams = buildYearlyMembershipSessionParams(
        successUrl,
        cancelUrl,
        tierName,
        amountCents
      );
      const session = await stripe.checkout.sessions.create(sessionParams);
      logChargeCreation("checkout_session", donationType, session.id, null, null, request);
      return NextResponse.json({ url: session.url });
    }

    // Guard: subscription flow may ONLY use allowlisted subscription prices
    if (isSubscription) {
      const donationType = "monthly";
      const tier = getTier(priceId, true, false);
      const sessionParams = buildSubscriptionSessionParams(
        successUrl,
        cancelUrl,
        priceId,
        quantity,
        { ...metadata, tier },
        donationType
      );
      const session = await stripe.checkout.sessions.create(sessionParams);
      logChargeCreation("checkout_session", donationType, session.id, priceId, null, request);
      return NextResponse.json({ url: session.url });
    }

    // One-time flow: only allow known one-time prices or custom donation
    if (!isOneTimePrice && !isCustomDonation) {
      // Unknown price: fetch from Stripe and reject if it's recurring (safety guard)
      try {
        const price = await stripe.prices.retrieve(priceId);
        if (price.recurring) {
          console.error("Checkout guard: recurring price used for one-time flow", {
            priceId,
            path: request.nextUrl?.pathname,
          });
          return NextResponse.json(
            { error: "This price is for subscriptions. Use a one-time donation option." },
            { status: 400 }
          );
        }
      } catch (err) {
        console.error("Checkout: could not retrieve price", priceId, err);
        return NextResponse.json(
          { error: "Invalid price" },
          { status: 400 }
        );
      }
    }

    const donationType = "one_time";
    const tier = isCustomDonation
      ? presetOneTimeTier(metadata.customAmount)
      : getTier(priceId, false, false);
    const sessionParams = buildOneTimeSessionParams(
      successUrl,
      cancelUrl,
      priceId,
      quantity,
      { ...metadata, tier },
      isCustomDonation,
      donationType
    );

    const session = await stripe.checkout.sessions.create(sessionParams);
    logChargeCreation("checkout_session", donationType, session.id, priceId, null, request);
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Error creating checkout session:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: `Failed to create checkout session: ${errorMessage}` },
      { status: 500 }
    );
  }
}

function presetOneTimeTier(raw: unknown): string {
  const amount = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN;
  if (amount === 500) return "500";
  if (amount === 1000) return "1000";
  return "custom";
}

function oneTimeProductName(amount: number): string {
  if (amount === 500) return "One-time Donation - $500";
  if (amount === 1000) return "One-time Donation - $1,000";
  return "Custom Donation";
}

function parseAmountCents(raw: unknown): number | null {
  const amount = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN;
  if (!Number.isFinite(amount)) return null;
  const cents = Math.round(amount * 100);
  if (cents <= 0) return null;
  return cents;
}

function yearlyRangeError(
  tierName: string,
  limits: { minCents: number; maxCents: number },
  amountCents: number
): string {
  const min = (limits.minCents / 100).toLocaleString("en-US");
  if (tierName === "Orbis Tertius") {
    if (amountCents > limits.maxCents) {
      return "Please contact us about yearly memberships above $999,999.";
    }
    return `Enter an amount of $${min} or more for ${tierName}.`;
  }
  const max = (limits.maxCents / 100).toLocaleString("en-US");
  return `Enter an amount from $${min} to $${max} for ${tierName}.`;
}

function buildYearlyMembershipSessionParams(
  successUrl: string,
  cancelUrl: string,
  tierName: string,
  amountCents: number
): Stripe.Checkout.SessionCreateParams {
  const metadata = {
    donation_type: "yearly",
    tier: tierName,
    source: "website",
    environment: ENV,
    customAmount: (amountCents / 100).toString(),
  };

  return {
    mode: "subscription",
    success_url: successUrl,
    cancel_url: cancelUrl,
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: `${tierName} Membership`,
            description: "Yearly membership in The Zahir",
          },
          unit_amount: amountCents,
          recurring: { interval: "year" },
        },
        quantity: 1,
      },
    ],
    subscription_data: { metadata },
    metadata,
    custom_fields: [
      {
        key: "public_name",
        label: { type: "custom", custom: "How shall we list your name(s)?" },
        type: "text",
        text: { maximum_length: 200 },
        optional: true,
      },
    ],
  };
}

function buildSubscriptionSessionParams(
  successUrl: string,
  cancelUrl: string,
  priceId: string,
  quantity: number,
  metadata: Record<string, string>,
  donationType: string
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: "subscription",
    success_url: successUrl,
    cancel_url: cancelUrl,
    line_items: [{ price: priceId, quantity }],
    subscription_data: {
      metadata: {
        donation_type: donationType,
        source: "website",
        environment: ENV,
        ...metadata,
      },
    },
    metadata: {
      donation_type: donationType,
      source: "website",
      environment: ENV,
      ...metadata,
    },
  };
}

function buildOneTimeSessionParams(
  successUrl: string,
  cancelUrl: string,
  priceId: string,
  quantity: number,
  metadata: Record<string, string>,
  isCustomDonation: boolean,
  donationType: string
): Stripe.Checkout.SessionCreateParams {
  const base: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    line_items: [
      {
        price: priceId,
        quantity,
      },
    ],
    metadata: {
      donation_type: donationType,
      source: "website",
      environment: ENV,
      ...metadata,
    },
    payment_intent_data: {
      metadata: {
        donation_type: donationType,
        source: "website",
        environment: ENV,
        ...metadata,
      },
      // Do NOT set setup_future_usage - one-time payments must not save card for off-session reuse
    },
  };

  if (isCustomDonation && metadata.customAmount) {
    const customAmount = parseFloat(metadata.customAmount);
    if (customAmount >= 5) {
      base.line_items = [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: oneTimeProductName(customAmount),
            },
            unit_amount: Math.round(customAmount * 100),
            // no recurring - one-time only
          },
          quantity: 1,
        },
      ];
    }
  }

  if (isCustomDonation) {
    base.custom_fields = [
      {
        key: "public_name",
        label: { type: "custom", custom: "How shall we list your name(s)?" },
        type: "text",
        text: { maximum_length: 200 },
        optional: true,
      },
    ];
  }

  return base;
}

function logChargeCreation(
  kind: string,
  donationType: string,
  sessionId: string,
  priceId: string | null,
  customerId: string | null,
  request: NextRequest
) {
  console.log("[Stripe charge creation]", {
    kind,
    donation_type: donationType,
    session_id: sessionId,
    price_id: priceId,
    customer_id: customerId,
    path: request.nextUrl?.pathname ?? request.url,
    environment: ENV,
  });
}
