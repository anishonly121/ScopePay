import { AppError, hashToken } from "./scopepay-core";
import { requireOwnerSession } from "./scopepay-owner-auth";
import { connectedAccount, db, secret, stripeRequest } from "./scopepay-server";

export function requireSetupOwner(request: Request): void {
  requireOwnerSession(request, secret("ADMIN_ACCESS_TOKEN"));
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function countryCode(value: unknown): string | null {
  return typeof value === "string" && /^[a-z]{2}$/i.test(value)
    ? value.toUpperCase()
    : null;
}

function capabilityStatus(value: unknown): string {
  return typeof value === "string" && ["active", "inactive", "pending", "restricted", "unrequested"].includes(value)
    ? value
    : "unknown";
}

/** Owner-only, GET-only Stripe probe. Never returns raw Stripe or financial data. */
export async function verifySandbox(request: Request) {
  requireSetupOwner(request);
  if (!secret("STRIPE_SECRET_KEY").startsWith("sk_test_"))
    throw new AppError(503, "A Stripe test key is required. Live payments are disabled in this prototype.");
  const retrieve = async (path: string, v2 = false) => {
    try { return await stripeRequest(path, { v2 }); }
    catch { throw new AppError(502, "Stripe sandbox readiness could not be verified. Check the test configuration privately."); }
  };
  const platform = await retrieve("/v1/account");
  if (typeof platform.id !== "string" || !/^acct_[A-Za-z0-9]+$/.test(platform.id) || platform.livemode === true)
    throw new AppError(502, "Stripe did not return a valid sandbox platform reference.");
  // The v1 Account object can omit livemode. Test mode is established by the
  // enforced platform key prefix, not inferred from account display details.
  const result: {
    platform: { id: string; country: string | null; testMode: true };
    seller: null | {
      id: string; country: string | null; testMode: true;
      transferCapability: string; payoutCapability: string;
    };
  } = {
    platform: { id: platform.id, country: countryCode(platform.country), testMode: true },
    seller: null,
  };
  const sellerId = await connectedAccount();
  if (!sellerId) return result;
  if (!/^acct_[A-Za-z0-9]+$/.test(sellerId))
    throw new AppError(409, "The configured seller reference is invalid. Check the test configuration privately.");
  const seller = await retrieve(`/v2/core/accounts/${encodeURIComponent(sellerId)}?include[0]=configuration.recipient&include[1]=identity`, true);
  if (seller.id !== sellerId || seller.livemode !== false)
    throw new AppError(502, "Stripe did not return the configured sandbox seller.");
  const balance = record(seller.configuration?.recipient?.capabilities?.stripe_balance);
  result.seller = {
    id: sellerId,
    country: countryCode(record(seller.identity).country),
    testMode: true,
    transferCapability: capabilityStatus(record(balance.stripe_transfers).status),
    payoutCapability: capabilityStatus(record(balance.payouts).status),
  };
  return result;
}

export async function onboardingLink(
  request: Request,
  options: { createAccount?: boolean } = {},
): Promise<{ url: string; accountId: string }> {
  requireSetupOwner(request);
  const email = secret("SITE_ADMIN_EMAIL").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new AppError(503, "Set SITE_ADMIN_EMAIL to a valid onboarding contact email.");
  }
  const origin = new URL(request.url).origin;
  if (!origin.startsWith("https://"))
    throw new AppError(400, "Stripe onboarding needs the deployed HTTPS site.");
  let accountId = await connectedAccount();
  if (!accountId) {
    if (!options.createAccount) throw new AppError(409, "Start seller onboarding from the setup page first.");
    const account = await stripeRequest("/v2/core/accounts", {
      method: "POST",
      v2: true,
      idempotencyKey: `scopepay-account:${await hashToken(email)}`,
      body: {
        contact_email: email,
        display_name: "ScopePay demo provider",
        defaults: {
          responsibilities: {
            fees_collector: "application",
            losses_collector: "application",
          },
        },
        dashboard: "express",
        identity: { country: "sg" },
        configuration: {
          recipient: {
            capabilities: {
              stripe_balance: { stripe_transfers: { requested: true } },
            },
          },
        },
        include: ["configuration.recipient", "identity", "requirements"],
      },
    });
    if (typeof account.id !== "string" || !account.id.startsWith("acct_"))
      throw new AppError(502, "Stripe did not create a valid test account.");
    accountId = account.id;
    await db()
      .prepare(
        "INSERT INTO scopepay_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .bind("connected_account", accountId)
      .run();
  }
  const link = await stripeRequest("/v2/core/account_links", {
    method: "POST",
    v2: true,
    body: {
      account: accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          refresh_url: `${origin}/api/setup/onboarding`,
          return_url: `${origin}/setup?onboarding=returned`,
        },
      },
    },
  });
  if (typeof link.url !== "string" || !link.url.startsWith("https://"))
    throw new AppError(502, "Stripe did not return an onboarding link.");
  return { url: link.url, accountId };
}

