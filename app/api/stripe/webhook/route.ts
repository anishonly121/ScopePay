import { AppError, verifyStripeSignature } from "@/lib/scopepay-core";
import { db, reconcileSession, response, secret, type StripeApiObject } from "@/lib/scopepay-server";

export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function POST(request: Request) {
  const webhookSecret = secret("STRIPE_WEBHOOK_SECRET");
  if (!webhookSecret)
    return response({ error: "Stripe webhooks are not configured." }, 503);
  const raw = await request.text();
  if (raw.length > 100000)
    return response({ error: "Webhook payload is too large." }, 413);
  if (
    !(await verifyStripeSignature(
      raw,
      request.headers.get("stripe-signature"),
      webhookSecret,
    ))
  )
    return response({ error: "Invalid webhook signature." }, 400);
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return response({ error: "Invalid webhook payload." }, 400);
  }
  if (!isRecord(payload))
    return response({ error: "Invalid webhook payload." }, 400);
  const event = payload;
  if (event.livemode !== false || typeof event.id !== "string")
    return response({ received: true, ignored: true });
  if (event.type !== "checkout.session.completed")
    return response({ received: true, ignored: true });
  try {
    const seen = await db()
      .prepare("SELECT id FROM scopepay_stripe_events WHERE id = ?")
      .bind(event.id)
      .first();
    if (seen) return response({ received: true, duplicate: true });
    const object = isRecord(event.data) ? event.data.object : undefined;
    if (!isRecord(object) || typeof object.id !== "string")
      return response({ error: "Missing Checkout session." }, 400);
    const session = object as StripeApiObject;
    // Ignore other applications' events on a shared test Stripe account.
    if (!session.metadata?.scopepay_project)
      return response({ received: true, ignored: true });
    const project = await reconcileSession(session);
    if (!project) return response({ received: true, ignored: true });
    await db()
      .prepare(
        "INSERT INTO scopepay_stripe_events (id, project_id, processed_at) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING",
      )
      .bind(event.id, project.id, new Date().toISOString())
      .run();
    return response({ received: true });
  } catch (error) {
    // Return a retryable status if storage/session creation races with delivery.
    if (error instanceof AppError && error.status === 400)
      return response({ error: error.message }, 400);
    console.error("Stripe webhook could not be recorded");
    return response(
      {
        error:
          "Payment recording is temporarily unavailable. Please retry this event.",
      },
      500,
    );
  }
}
