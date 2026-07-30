import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkoutSchema, cartItemSchema } from "@/lib/validations/schemas";
import { generateOrderNumber } from "@/lib/utils/format";
import { FREE_SHIPPING_THRESHOLD_CENTS, STANDARD_SHIPPING_CENTS } from "@/lib/constants";
import { rateLimit } from "@/lib/utils/rate-limit";
import { z } from "zod";

const checkoutRequestSchema = z.object({
  checkout: checkoutSchema,
  lines: z.array(cartItemSchema).min(1, "Your bag is empty."),
});

/**
 * POST /api/checkout
 *
 * Flow:
 *  1. Validate input + rate limit.
 *  2. Look up current prices/stock server-side (never trust client totals).
 *  3. Validate + apply a coupon, if provided.
 *  4. Create a Stripe PaymentIntent for the computed total (left as an
 *     integration point below — plug in STRIPE_SECRET_KEY to activate).
 *  5. Call the `create_order` Postgres function, which atomically
 *     re-validates stock, decrements it, and writes the order.
 */
export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const { success } = await rateLimit(`checkout:${ip}`, { limit: 10, windowSeconds: 60 });
  if (!success) {
    return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });
  }

  const body = await request.json();
  const parsed = checkoutRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid checkout data." }, { status: 400 });
  }
  const { checkout, lines } = parsed.data;

  const supabase = await createClient();
  const admin = createAdminClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // --- Re-price every line server-side ------------------------------------
  const variantIds = lines.map((l) => l.variantId);
  const { data: variants, error: variantsError } = await admin
    .from("product_variants")
    .select("id, stock_quantity, product_id, products(price_cents)")
    .in("id", variantIds);

  if (variantsError || !variants || variants.length !== variantIds.length) {
    return NextResponse.json({ error: "One or more items are no longer available." }, { status: 400 });
  }

  let subtotalCents = 0;
  for (const line of lines) {
    const variant = variants.find((v) => v.id === line.variantId);
    const product = variant?.products as unknown as { price_cents: number } | null;
    if (!variant || !product) {
      return NextResponse.json({ error: "One or more items are no longer available." }, { status: 400 });
    }
    if (variant.stock_quantity < line.quantity) {
      return NextResponse.json(
        { error: `Only ${variant.stock_quantity} left in stock for one of your items.` },
        { status: 409 },
      );
    }
    subtotalCents += product.price_cents * line.quantity;
  }

  // --- Coupon validation ----------------------------------------------------
  let discountCents = 0;
  let shippingCents = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : STANDARD_SHIPPING_CENTS;
  const couponCode = checkout.couponCode?.trim().toUpperCase() || null;

  if (couponCode) {
    const { data: coupon } = await admin
      .from("coupons")
      .select("*")
      .eq("code", couponCode)
      .eq("is_active", true)
      .single();

    const validCoupon =
      coupon &&
      subtotalCents >= coupon.min_subtotal_cents &&
      (!coupon.expires_at || new Date(coupon.expires_at) > new Date()) &&
      (!coupon.max_redemptions || coupon.times_redeemed < coupon.max_redemptions);

    if (!validCoupon) {
      return NextResponse.json({ error: "This coupon code is invalid or has expired." }, { status: 400 });
    }

    if (coupon.type === "percentage" && coupon.percentage) {
      discountCents = Math.round((subtotalCents * coupon.percentage) / 100);
    } else if (coupon.type === "fixed_amount" && coupon.value_cents) {
      discountCents = Math.min(coupon.value_cents, subtotalCents);
    } else if (coupon.type === "free_shipping") {
      shippingCents = 0;
    }
  }

  // Simplified flat-rate tax — replace with a destination-based tax
  // provider (Stripe Tax, TaxJar, Avalara) before going live.
  const taxCents = 0;

  // --- Payment (Stripe integration point) -----------------------------------
  // const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  // const paymentIntent = await stripe.paymentIntents.create({
  //   amount: subtotalCents + shippingCents + taxCents - discountCents,
  //   currency: "usd",
  //   receipt_email: checkout.email,
  //   metadata: { userId: user?.id ?? "guest" },
  // });
  // In production, the client confirms this PaymentIntent (Stripe Elements)
  // BEFORE this route creates the order — or the order is created with
  // status "pending" and flipped to "paid" by the Stripe webhook handler.
  const stripePaymentIntentId: string | null = null;

  const orderNumber = generateOrderNumber();

  const { data: orderId, error: orderError } = await admin.rpc("create_order", {
    p_order_number: orderNumber,
    p_user_id: user?.id ?? null,
    p_email: checkout.email,
    p_shipping_address: checkout.shippingAddress,
    p_billing_address: checkout.billingAddressSameAsShipping
      ? checkout.shippingAddress
      : (checkout.billingAddress ?? checkout.shippingAddress),
    p_lines: lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity })),
    p_shipping_cents: shippingCents,
    p_tax_cents: taxCents,
    p_discount_cents: discountCents,
    p_coupon_code: couponCode,
    p_stripe_payment_intent_id: stripePaymentIntentId,
  });

  if (orderError) {
    console.error("[POST /api/checkout]", orderError);
    return NextResponse.json(
      { error: "We couldn't complete your order. Please review your bag and try again." },
      { status: 409 },
    );
  }

  return NextResponse.json({ orderId, orderNumber }, { status: 201 });
}
