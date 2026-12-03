# ScopePay — renovation pitch

**One line:** ScopePay helps small renovation firms get extra work approved and paid for before they start.

**Customer to validate:** small Singapore residential interior-design and renovation firms. The firm gets an organised approval/payment trail; the homeowner sees scope, price and timing before agreeing and can keep the same downloadable record.

## 45–60 second version

“A homeowner asks for under-cabinet lighting after accepting a kitchen quote. Before the firm starts, both sides need to agree what is extra, what it costs and how timing changes.

ScopePay turns the request into a separate change order. In our fictional example, a S$1,000 installation stage is followed by a S$300 lighting addition, with one extra working day proposed and the revised date still to be agreed. The homeowner approves before paying separately.

Both sides can download and print the agreement. The firm can export payment and variation references for review with its bookkeeper. Today's demonstration uses simulated payments and labelled scope rules.

Next, we would contact three firms through public business channels, discuss their last real variation and test whether this is useful enough to pay for.”

Use [the two-minute pitch](TWO-MINUTE-PITCH.md) and [demo script](DEMO-SCRIPT.md).

For the live 60-second cut, finish on **Download agreement**. Open the readable file and show the scope, price, schedule note and recorded approval that both homeowner and firm can keep.

## Questions

**Why either side?** The proposed value is less ambiguity for homeowners and less follow-up for firms. Time savings, willingness to pay and switching costs remain unvalidated.

**Why Stripe Connect?** Implemented sandbox code creates a separate Checkout purchase for an approved variation, allocates the provider share to a connected account and retains an application fee. The Singapore test platform, connected test seller and hosted snapshot webhook are configured. The seller's transfer and payout capabilities remain restricted; hosted onboarding awaits a manual hCaptcha step. End-to-end payment, application-fee, transfer and webhook verification is pending. Preview payments are simulated; an allocation is not a bank payout.

**How does it make money?** The prototype applies 5%. S$1,300 simulated volume gives S$65 platform allocation and S$1,235 provider allocation before processing/Connect costs, not net profit. A hypothetical S$20 two-week pilot covering up to five variations would test an alternative to that 5% fee; five paying firms would be S$100 before costs. Pilot billing is not implemented, and no sales or validated pricing are claimed.

**Accounting integration?** Payment-allocation and variation-register CSVs support review and mapping with a bookkeeper. There is no native Xero/QuickBooks import, automatic posting, tax invoice or balanced ledger. See [accounting and records](ACCOUNTING-AND-RECORDS.md).

**Does every request cost more?** Included work, already-paid additions, defects and ambiguous quantities require human review. The firm sets the quote; the homeowner clarifies cost and dates before approval.

**Boundaries?** One installation-stage payment, separately approved variations, schedule notes and shared records. No escrow, automatic milestone release, project scheduling or guarantee about enforceability, quality or dispute outcomes. Names are user-entered, not identity verified. A schedule note does not automatically agree a completion date.

**Competition?** Existing quoting, invoicing, payment tools and the firm's current process are alternatives. Keeping scope, price, timing, approval, payment and portable records together is a hypothesis to test, not proof of a moat, demand or Stripe endorsement.
