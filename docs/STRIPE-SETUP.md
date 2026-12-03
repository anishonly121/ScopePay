# Stripe test-mode setup on Vercel

App: [ScopePay](https://scopepay-lac.vercel.app/) · [Owner setup](https://scopepay-lac.vercel.app/setup)

The deployed preview works with real Neon PostgreSQL persistence and simulated payments. The platform's Singapore sandbox and platform-collects Connect model are configured. Its canonical webhook uses `checkout.session.completed`, snapshot payloads and API version `2026-11-18.endive`. A connected test seller exists but still has restricted capabilities; hosted onboarding must be completed. End-to-end payment, fee, transfer and webhook verification is not complete. Optional OpenAI access remains unconfigured. Live funds are outside the prototype.

## 1. Protect owner setup

`ADMIN_ACCESS_TOKEN` is a private generated credential, separate from Stripe keys. The deployment's owner token is handed over privately; it is not included in this source archive. Enter it only at the canonical `/setup` page. Do not put it in a URL, client project or chat.

Successful login establishes a signed, HTTP-only owner cookie, valid for up to eight hours. Use **Lock owner access** when finished. Rotating the token in Vercel and redeploying invalidates previous sessions. The app does not rely on a ChatGPT account or externally supplied identity headers. `SITE_ADMIN_EMAIL` is only the contact email passed to Stripe; it does not authenticate the owner.

Owner login is rate-limited. If it is locked after repeated failures, wait for the 15-minute window; do not disable authentication to continue onboarding.

## 2. Configure the database and test secrets

In the Vercel **scopepay** project's environment settings, set the values for **Production**, then redeploy to apply changes. Use separate sandbox credentials for any Preview deployment. A local `.env.local` is not uploaded as deployment configuration.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Required Neon PostgreSQL connection string; already configured on the deployed app. |
| `ADMIN_ACCESS_TOKEN` | Owner-only setup credential, already configured privately. Generate 32 random bytes for a fresh installation. |
| `STRIPE_SECRET_KEY` | Platform test secret beginning `sk_test_`; live keys are rejected. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for this specific hosted endpoint or local CLI listener. |
| `STRIPE_CONNECTED_ACCOUNT_ID` | Existing test seller's `acct_...` ID in the same sandbox. Optional if owner onboarding saves one in PostgreSQL. |
| `STRIPE_API_VERSION` | Optional version override; defaults to `2026-11-18.endive` for both Accounts v2 and Checkout. |
| `SITE_ADMIN_EMAIL` | Valid contact email for creating the test seller; not owner authentication. |
| `OPENAI_API_KEY` | Optional model credential; absent/unavailable access uses labelled rules. |
| `OPENAI_MODEL` | Optional model identifier; default `gpt-4.1-mini`. |
| `PUBLIC_VOTE_URL` | Leave unset until the authorised organiser entry is published and its actual voting page is verified. |

For local Next.js development with Node.js 24:

```powershell
Copy-Item .env.example .env.local
npm ci
npm run db:migrate
npm run dev
```

Fill local values privately before migrating. Migrations apply the schema in `db/schema.sql` to the configured database. The local app normally runs at `http://127.0.0.1:3000`. Keep populated environment files out of source control; `.env.example` contains empty secret placeholders.

## 3. Prepare a connected test seller

Platform key, seller and webhook must use the same Stripe sandbox. This prototype's Singapore seller flow expects a Singapore platform; confirm the platform country before creating the seller. A pre-onboarded test seller needs an active receiving capability; its ID alone does not prove readiness.

Alternatively, unlock `/setup` and choose hosted test onboarding. It requires the deployed HTTPS app. The Accounts v2 configuration gives the seller Express dashboard access and requests transfer capability. A new account ID is saved in PostgreSQL; explicit `STRIPE_CONNECTED_ACCOUNT_ID` takes precedence. Returning from onboarding does not prove the capability is active. [Account configuration](https://docs.stripe.com/connect/accounts-v2/connected-account-configuration), [hosted onboarding](https://docs.stripe.com/connect/marketplace/tasks/onboard).

The app pins Accounts v2 and v1 Checkout calls to stable API version `2026-11-18.endive` unless explicitly overridden. Match the hosted webhook's API version. Create a new seller through the app's v2 onboarding flow: a newly v1-created account can take up to ten minutes to become available through v2. Changing to a live key is not a launch procedure: the backend rejects it. [API versioning](https://docs.stripe.com/api/versioning), [v1/v2 interoperability](https://docs.stripe.com/connect/accounts-v2/migrate-integration).

## 4. Register the webhook

Hosted endpoint:

```text
https://scopepay-lac.vercel.app/api/stripe/webhook
```

Register this URL in the platform's Stripe sandbox for `checkout.session.completed`, with **Your account** event scope and **snapshot** payloads. The Checkout Session belongs to the platform; the handler expects the full Session object, not a thin notification. Match API version `2026-11-18.endive` unless deliberately overridden. The implementation is card-only and does not process delayed-payment success events. Set this endpoint's signing secret as `STRIPE_WEBHOOK_SECRET` in Vercel and redeploy.

For local development instead:

```powershell
stripe listen --events checkout.session.completed --forward-to http://127.0.0.1:3000/api/stripe/webhook
```

Use that listener's secret in local `.env.local` and restart. A CLI signing secret is different from the hosted endpoint secret. If migrating from the original demo, point the intended Stripe endpoint to this Vercel URL; do not assume old-domain configuration carries over.

## 5. Verify the real test flow

1. Create a new project with **Stripe sandbox** selected. Preview remains available after setup and its records stay simulated.
2. Share its client link. Approve and pay for the base package with a Stripe test card.
3. Propose and approve an extra-work quote, then pay its separate Checkout Session.
4. In Stripe's test Dashboard, inspect each Session, PaymentIntent, destination transfer and application fee.
5. Confirm the app records payment only after server verification of paid status, amount, SGD currency and matching project/change-order metadata.
6. Revisit a return URL and resend the webhook: neither may duplicate earnings. Cancel or decline a separate test Checkout: it must stay unpaid.

A success redirect is not proof of payment. Signature validation uses the raw request body. Do not disable it to bypass errors. [Checkout fulfilment](https://docs.stripe.com/checkout/fulfillment).

The existing automated and deployed preview checks do not prove a payment was made against the owner's Stripe account. Record that real test separately.

## Limits and money terminology

Each browser workspace supports 25 projects; each project supports 10 request reviews, 20 change orders and 10 delivery updates. Optional model requests have an atomic site-wide cap of 100 attempts per hour; after exhaustion or a provider failure the app displays **Rules review**.

The 5% application fee is platform revenue before processing and Connect costs. For S$50, the seller allocation is S$47.50 and the platform fee S$2.50 before those costs. Destination charges allocate money to a connected Stripe balance, possibly still pending; a later bank payout is separate. ScopePay does not provide escrow, delivery-conditioned release or guaranteed dispute protection. [Destination charges](https://docs.stripe.com/connect/destination-charges), [payout schedules](https://docs.stripe.com/connect/manage-payout-schedule).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Payment remains simulated | It is a preview project. Create a new Stripe sandbox project after configuration. |
| Seller cannot receive transfers | Same sandbox, correct account ID, completed onboarding and active capability. |
| Stripe succeeded but project is unpaid | New-domain webhook, its secret, delivery logs and matching metadata. Refresh; do not manually mark paid. |
| Invalid signature | Correct endpoint secret and unmodified raw body. |
| Owner setup is locked | Private `ADMIN_ACCESS_TOKEN`, current deployment and rate-limit window. Email/identity headers do not grant access. |
| Analysis says rules | Model absent, unavailable or budget exhausted. This is a labelled fallback. |
