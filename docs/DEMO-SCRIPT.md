# ScopePay demo script

[App](https://scopepay-lac.vercel.app/) · [Two-minute pitch](TWO-MINUTE-PITCH.md) · [Accounting and records](ACCOUNTING-AND-RECORDS.md)

**Pitch:** ScopePay helps small renovation firms get extra work approved and paid for before they start.

## Primary demonstration — residential renovation

Use fictional data in **Preview data**. Allow two to three minutes for the full flow, or pre-complete the original payment for the two-minute pitch.

1. **Create the stage agreement.** Choose **New project** → **Residential renovation** → **Create project**. Use **Kitchen carpentry – installation stage**, Northline Interiors and Jamie Tan. Show the S$1,000 price and cabinet installation, finish and handover deliverables. This is one stage, not an entire renovation contract.
2. **Approve and simulate its payment.** Choose **Client preview**, review the scope/price, acknowledge approval, choose **Approve and continue**, then **Complete preview payment**. Say: “This is simulated; no money moves.”
3. **Review the request.** **Back to workspace** → **Changes**. Use “Could you add under-cabinet LED lighting for the kitchen?” Choose **Review against scope**. **Rules review** compares the original work and paid changes. The firm reviews responsibility and inclusions; rules do not establish that an extra charge is owed.
4. **Create the variation.** Confirm the editable S$300 price and **“Adds 1 working day after approval; revised date to be agreed.”** Choose **Create change order**. Approval/payment have not happened. The note does not calculate a project schedule or agree a new completion date.
5. **Show homeowner control.** Open **Client preview**. Show scope, cost and schedule note together. Acknowledge, choose **Approve and continue**, then complete the separate simulated payment. Budget/date concerns should be resolved first; there is no automatic extra charge.
6. **Keep the shared record.** Choose **Download agreement** on **Agreement**, **Activity** or **Project tools**. Provider and restricted homeowner views can both download the readable HTML. Open it in a browser and print or use Save as PDF. It is a snapshot, not a live-updating file, legal guarantee or tax invoice.
7. **Show accounting references.** Back in the provider workspace, open **Payments** or **Change orders** → **Accounting exports**. Download **Payments CSV** and **Variation register CSV**. Show the selected mode. The first contains recorded payment allocations; the second also includes proposed/approved-unpaid variations. A bookkeeper reviews/maps them; there is no automatic posting or native Xero/QuickBooks import.
8. **Show allocation.** S$1,000 plus S$300 is S$1,300 simulated volume: S$65 platform allocation and S$1,235 provider allocation at 5%, before processing/Connect costs. Processing fees are unknown and bank payouts unverified. Workspace totals may include other projects; use this project's records for the example.

For a separate homeowner demonstration, open **Share homeowner link** in a private window. The homeowner can approve/pay and download the agreement, with provider editing controls unavailable. Keep this private access link out of public slides/team messages.

## 60–90 second cut

Pre-complete the stage payment. Review the LED request, show S$300 and the schedule note, obtain approval and complete the separate preview payment. Finish with **Download agreement** and a brief **Accounting exports** view.

Close: “Both sides know what changed before extra work starts and can keep the agreement. The firm can review the payment and variation references with its bookkeeper.”

## Secondary scenario — design

The original design preset remains: S$200 logo package, one revision and a separately approved S$50 example change. S$250 simulated volume gives S$12.50 platform and S$237.50 provider allocation before costs. Renovation is the primary pitch; keep the two sets of sample amounts separate.

## Verification and limits

The latest local source, including owner-verification changes, passed **68 automated tests**, lint, TypeScript and the production build. Previously deployed checks passed the renovation and design HTTP workflows, restricted buyer access, owner authentication and public-file hash checks. None of this establishes a real Stripe payment.

The working demonstration uses simulated payments and labelled rules. A new Stripe sandbox and platform-collects model are saved, its snapshot webhook is active, and secret Vercel Production settings are saved with deployment in progress. No connected test seller has been created, and end-to-end payment verification remains outstanding. Any later real sandbox demonstration needs a new **Stripe sandbox** project and server-verified Checkout confirmation. Keep preview/test records separate.

Identify recordings as recordings. The existing public pitch video is an illustrated walkthrough with synthetic narration and simulated payments, not a live screen recording. Do not call rules live AI or a failed checkout successful.

## Rehearsal checklist

- Open a fresh renovation sample in a private window and on mobile.
- Show cost and schedule before approval; clarify included work, defects and ambiguous quantities.
- Confirm the separate homeowner view downloads the agreement and cannot edit quotes.
- Open/print the HTML; check project/change/payment references and SGT times.
- Inspect both CSVs: unpaid quotes stay out of payment allocations; processing costs are unknown, not zero.
- Match export mode labels/filenames and totals to the recorded payments.
- Keep simulation labels and the schedule note's date-to-be-agreed wording.

The prototype allows 25 projects per browser workspace, 10 request reviews, 20 changes and 10 delivery updates per project. Optional model attempts have a shared 100/hour cap.

See [customer validation](CUSTOMER-VALIDATION.md) for the proposed firm and bookkeeper review.
