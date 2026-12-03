# ScopePay

ScopePay helps small renovation firms get extra work approved and paid for before they start.

[Try the app](https://scopepay-lac.vercel.app/) · [Slides and illustrated two-minute preview](https://scopepay-lac.vercel.app/pitch/index.html)

[![ScopePay — extra work, clearly agreed](public/pitch/slides/slide-1.png)](https://scopepay-lac.vercel.app/pitch/index.html)

[Watch the 28-second animated story](https://scopepay-lac.vercel.app/pitch/index.html#story) · [Download the editable pitch deck](https://scopepay-lac.vercel.app/pitch/scopepay-pitch-final.pptx)

A hackathon prototype for small Singapore residential renovation and interior-design firms. The homeowner reviews extra scope, price and schedule impact before approving a separate payment. Both sides can keep the same downloadable agreement.

## What it does

- Records an original agreement and separate, explicitly approved changes.
- Compares an extra request with original scope and already-paid work using labelled rules, with optional model assistance.
- Keeps the provider's quote, homeowner approval, schedule note and payment references together.
- Downloads a readable, printable agreement HTML file for either side.
- Exports payment allocations and a variation register for review with a bookkeeper. Approved but unpaid changes stay outside payment totals.
- Keeps simulated preview records separate from Stripe sandbox records.

The fictional renovation example starts with a S$1,000 cabinet installation stage and adds a separately approved S$300 LED-lighting variation. The proposed schedule note adds one working day, with the revised date still to be agreed. The S$1,000 is one stage, not a full renovation contract. A design-services example remains available.

## Stripe Connect

The implementation uses Accounts v2 recipient accounts with Express dashboard access, hosted onboarding, Checkout destination charges and a 5% application fee. Prices and destinations come from the server. Payments are recorded only after a verified webhook or a server-retrieved paid Checkout Session. Owner setup uses a private credential and signed HTTP-only session.

Only test keys are accepted. The end-to-end sandbox payment, application fee, transfer and webhook test is still pending verification; preview payments are clearly simulated. Optional OpenAI access is not required, and the rules fallback is labelled.

For S$1,300 of example volume, the implemented 5% allocation is S$65 for the platform and S$1,235 for the provider before processing/Connect costs. Processing fees are unknown and bank payouts are unverified. These figures are not net profit or proof of a bank payout.

## Records and accounting boundary

The agreement is a snapshot of user-entered project facts and recorded approvals. It is not identity verification or a guarantee about legal enforceability, work quality or dispute outcomes.

The CSVs support review and mapping. They do not generate tax invoices, calculate GST, form a balanced ledger, post entries automatically or provide native Xero/QuickBooks import compatibility. Included work, defects and ambiguous requests need human review before an extra charge is proposed.

Demand and pricing remain unvalidated. A proposed S$20 pilot is an alternative pricing experiment, not an implemented billing product or a completed sale.

## Run locally

Use Node.js 24 and a PostgreSQL database, such as Neon.

1. Run npm ci.
2. Copy .env.example to .env.local and fill the values privately.
3. Configure DATABASE_URL, then run npm run db:migrate.
4. Run npm run dev and open http://127.0.0.1:3000.

The app uses Next.js, React, TypeScript, Neon PostgreSQL and the Stripe HTTP APIs. No populated credentials are included in this repository. Keep environment files, owner credentials, private client links and hosting tokens out of source control.

See [Stripe setup](docs/STRIPE-SETUP.md) for sandbox variables and onboarding. ADMIN_ACCESS_TOKEN protects owner setup; SITE_ADMIN_EMAIL supplies an onboarding contact and does not authenticate the owner.

## Checks

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

The current application source passed 68 automated tests, lint, TypeScript and the production build. These checks do not prove an end-to-end transaction against a Stripe account.

Against a running app, set SCOPEPAY_TEST_ORIGIN and run npm run test:smoke. It defaults to design; set SCOPEPAY_TEST_SCENARIO=renovation for the installation-stage journey. This check creates synthetic preview records and never calls Stripe.

## Deploy

The project runs on Vercel with a PostgreSQL DATABASE_URL. Apply db/schema.sql with npm run db:migrate, configure private server-side environment values and deploy. A new environment value requires a new deployment.

Each browser workspace is isolated. Public homeowner links grant access to one project; keep those private. The printable record and accounting exports exclude access capabilities.

## Documentation

- [Demo controls](docs/DEMO-SCRIPT.md)
- [Two-minute pitch](docs/TWO-MINUTE-PITCH.md)
- [Product and business hypothesis](docs/PITCH.md)
- [Accounting exports and shared records](docs/ACCOUNTING-AND-RECORDS.md)
- [Customer validation plan](docs/CUSTOMER-VALIDATION.md)
- [Stripe sandbox setup](docs/STRIPE-SETUP.md)

The public pitch video is an illustrated walkthrough with synthetic narration and simulated payments, rather than a live screen recording.
