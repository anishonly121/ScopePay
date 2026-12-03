import { AppError } from "@/lib/scopepay-core";
import {
  clearOwnerCookie,
  consumeOwnerLoginAttempt,
  createOwnerCookie,
  hasOwnerSession,
  ownerTokenConfigured,
  validOwnerToken,
} from "@/lib/scopepay-owner-auth";
import {
  checkOrigin,
  config,
  db,
  jsonBody,
  response,
  routeError,
  secret,
} from "@/lib/scopepay-server";

import { onboardingLink, verifySandbox } from "@/lib/scopepay-setup";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = hasOwnerSession(request, secret("ADMIN_ACCESS_TOKEN"));
    const appConfig = await config();
    return response({
      config: appConfig,
      owner,
      checks: {
        testKey: secret("STRIPE_SECRET_KEY").startsWith("sk_test_"),
        webhook: !!secret("STRIPE_WEBHOOK_SECRET"),
        connectedAccount: !!appConfig.connectedAccountId,
        ownerConfigured: ownerTokenConfigured(secret("ADMIN_ACCESS_TOKEN")),
        contact: !!secret("SITE_ADMIN_EMAIL"),
        ai: appConfig.aiReady,
      },
      onboardingUrl: owner ? "/api/setup/onboarding" : undefined,
    });
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const body = await jsonBody(request);
    if (body.action === "login") {
      const key = secret("ADMIN_ACCESS_TOKEN");
      if (!ownerTokenConfigured(key)) {
        throw new AppError(503, "Owner access is not configured for this deployment.");
      }
      await consumeOwnerLoginAttempt(request, db(), key);
      if (!validOwnerToken(body.accessToken, key)) {
        throw new AppError(401, "Owner access denied. Check the token and try again.");
      }
      return response({ owner: true }, 200, {
        "Set-Cookie": createOwnerCookie(request, key),
      });
    }
    if (body.action === "logout") {
      return response({ owner: false }, 200, {
        "Set-Cookie": clearOwnerCookie(request),
      });
    }
    if (body.action === "verify")
      return response(await verifySandbox(request));
    if (body.action !== "onboard")
      throw new AppError(400, "Choose a supported setup action.");
    return response(await onboardingLink(request, { createAccount: true }));
  } catch (error) {
    if (error instanceof AppError && error.status === 429) {
      return response({ error: error.message }, 429, { "Retry-After": "900" });
    }
    return routeError(error);
  }
}
