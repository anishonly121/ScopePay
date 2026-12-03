# Accounting exports and shared records

ScopePay keeps a variation's scope, price, schedule note, approval and recorded payment together. Both homeowner and firm can keep the readable agreement. The firm can give reference CSVs to its bookkeeper for review.

## Downloads

| Download | Where | Contents and purpose |
| --- | --- | --- |
| Agreement HTML | **Download agreement** in provider or restricted homeowner project view | Original deliverables/price, user-entered names, project/change IDs, approval times, schedule notes, payment references and shared timeline. Open in a browser, then print or use the browser's Save as PDF option. |
| Accounting Payments CSV | Provider **Payments** or **Change orders** → **Accounting exports** → **Download payments** | One row per recorded payment: project/change/payment references, approval/payment times, SGD gross, platform fee and provider allocation. Unpaid quotes are excluded. |
| Variation register CSV | Same dialog → **Download variations** | Proposed, approved and paid changes, requested prices and schedule notes. Payment fields stay blank when no payment is recorded, including approved-but-unpaid changes. |
| Existing basic Payments CSV | **Payments** → **Export CSV** | The earlier simple payment report remains available; Accounting exports adds richer references. |

Accounting CSVs contain only the selected **Preview data** or **Stripe test data** mode. HTML files are snapshots; a saved file does not update as the project changes.

## Figures and traceability

The fictional S$1,000 stage plus S$300 addition is S$1,300 simulated volume. At 5%, platform allocation is S$65 and provider allocation S$1,235 before processing/Connect costs. Platform fee is not net profit; allocation is not a bank payout.

Processing fees are **Unknown — not recorded**, not zero. Bank payout status is **Not verified**. Mode labels identify simulated or Stripe-test records. CSV timestamps include UTC and explicit SGT; the readable agreement uses SGT.

Match project/change IDs to ScopePay payment IDs and Checkout Session references, where present. These are record references, not tax-invoice numbers. A requested price, approval and recorded payment are separate facts; unpaid approval is not payment volume.

## Review and mapping, not native import

Review synthetic files with the firm's bookkeeper first. They determine mapping, treatment, missing documents and follow-up. The exports do not automatically create invoices, journals, receipts or bank reconciliations.

No native Xero/QuickBooks integration or import compatibility is claimed. Xero's invoice import uses its own template and column headings, with invoice identifiers and organisation-specific values. ScopePay's payment-allocation CSV is a different record, not that template. [Xero's official import guide](https://central.xero.com/0/article/Import-customer-invoices-GL).

ScopePay does not determine GST, generate tax invoices or implement a balanced double-entry ledger.

## Shared-record boundaries

The HTML escapes entered text and explicitly selects shared fields; it excludes private homeowner access tokens and owner cookies. It has no scripts or external resources. Names/details are user-entered, not identity verified.

Keeping the same context does not guarantee enforceability, quality, payment recovery or a dispute outcome. A schedule note does not automatically agree a revised completion date. The demonstration is simulated; actual Stripe sandbox setup is authorised; authentication and end-to-end verification are still outstanding.

See [the demo](DEMO-SCRIPT.md) and [customer validation](CUSTOMER-VALIDATION.md).
