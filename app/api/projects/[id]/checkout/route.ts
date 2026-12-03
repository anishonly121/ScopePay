import { AppError, payable } from "@/lib/scopepay-core";
import {
  checkOrigin,
  config,
  db,
  jsonBody,
  loadProject,
  response,
  routeError,
  stripeRequest,
} from "@/lib/scopepay-server";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    checkOrigin(request);
    const { id } = await context.params;
    const { project } = await loadProject(request, id);
    if (project.paymentMode !== "stripe")
      throw new AppError(
        409,
        "This is a guided preview project. Create a Stripe test project to use Checkout.",
      );
    const body = await jsonBody(request);
    if (body.target !== "base" && body.target !== "change")
      throw new AppError(400, "Choose the original package or change order.");
    const appConfig = await config();
    if (!appConfig.stripeReady || !appConfig.connectedAccountId)
      throw new AppError(
        503,
        "Stripe test Checkout is not connected yet. Use the guided payment preview.",
      );
    const item = payable(project, body.target, body.changeId);
    // Reuse an existing open Checkout session rather than creating a second payable session.
    const previous = await db()
      .prepare(
        "SELECT id FROM scopepay_checkout_sessions WHERE project_id = ? AND target = ? ORDER BY created_at DESC LIMIT 1",
      )
      .bind(id, item.targetId)
      .first<{ id: string }>();
    if (previous) {
      const existing = await stripeRequest(
        `/v1/checkout/sessions/${encodeURIComponent(previous.id)}`,
      );
      if (existing.payment_status === "paid")
        throw new AppError(
          409,
          "This payment has completed. Refresh the project to see it.",
        );
      if (existing.status === "open" && existing.url)
        return response({ url: existing.url });
    }
    // Onboarding return does not imply capability activation. Verify it before creating Checkout.
    const account = await stripeRequest(
      `/v2/core/accounts/${encodeURIComponent(appConfig.connectedAccountId)}?include[0]=configuration.recipient`,
      { v2: true },
    );
    const transfers =
      account.configuration?.recipient?.capabilities?.stripe_balance
        ?.stripe_transfers;
    if (transfers?.status !== "active")
      throw new AppError(
        409,
        "The test seller must finish Stripe onboarding before accepting payments.",
      );
    const url = new URL(request.url);
    // Every checkout returns to the canonical client link, even if the seller
    // opened it first. Caller-controlled query strings must not poison reuse.
    const buyer = project.buyerToken;
    const query = `project=${encodeURIComponent(id)}${buyer ? `&buyer=${encodeURIComponent(buyer)}` : ""}`;
    const fields = new URLSearchParams({
      mode: "payment",
      "payment_method_types[0]": "card",
      "line_items[0][price_data][currency]": "sgd",
      "line_items[0][price_data][product_data][name]": item.title,
      "line_items[0][price_data][unit_amount]": String(item.amount),
      "line_items[0][quantity]": "1",
      "payment_intent_data[application_fee_amount]": String(
        Math.round(item.amount * 0.05),
      ),
      "payment_intent_data[transfer_data][destination]":
        appConfig.connectedAccountId,
      "metadata[scopepay_project]": id,
      "metadata[scopepay_target]": item.targetId,
      "payment_intent_data[metadata][scopepay_project]": id,
      "payment_intent_data[metadata][scopepay_target]": item.targetId,
      client_reference_id: id,
      success_url: `${url.origin}/?${query}&checkout_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${url.origin}/?${query}&payment_cancelled=1`,
    });
    const session = await stripeRequest("/v1/checkout/sessions", {
      method: "POST",
      body: fields,
      idempotencyKey: `scopepay:${id}:${item.targetId}:${previous?.id || "initial"}`,
    });
    if (!session.id || !session.url || session.livemode !== false)
      throw new AppError(
        502,
        "Stripe did not return a valid test Checkout session.",
      );
    await db()
      .prepare(
        "INSERT INTO scopepay_checkout_sessions (id, project_id, target, amount, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
      )
      .bind(
        session.id,
        id,
        item.targetId,
        item.amount,
        new Date().toISOString(),
      )
      .run();
    return response({ url: session.url });
  } catch (error) {
    return routeError(error);
  }
}
