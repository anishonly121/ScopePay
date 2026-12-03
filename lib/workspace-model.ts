import type { ChangeOrder, Payment, Project } from "./scopepay-types";

export type WorkspaceView =
  "overview" | "projects" | "requests" | "payments" | "settings" | "project";
export type StatusTone = "neutral" | "success" | "warning" | "purple";

const moneyFormatter = new Intl.NumberFormat("en-SG", {
  style: "currency",
  currency: "SGD",
});
const shortDateFormatter = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
});
const fullDateFormatter = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Singapore",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const formatMoney = (cents: number) =>
  moneyFormatter.format(cents / 100).replace("$", "S$");
export const formatDate = (value: string, full = false) =>
  (full ? fullDateFormatter : shortDateFormatter).format(new Date(value));
export const projectPayments = (project: Project): Payment[] =>
  [
    project.basePayment,
    ...project.changes.map((change) => change.payment),
  ].filter((payment): payment is Payment => Boolean(payment));
export const unpaidChange = (project: Project): ChangeOrder | undefined =>
  project.changes.find((change) => change.status !== "paid");

export function projectStatus(project: Project): {
  label: string;
  tone: StatusTone;
  key: string;
} {
  if (!project.scopeApprovedAt)
    return { label: "Needs approval", tone: "warning", key: "approval" };
  if (!project.basePayment)
    return { label: "Awaiting payment", tone: "warning", key: "payment" };
  const change = unpaidChange(project);
  if (change?.status === "proposed")
    return { label: "Change pending", tone: "purple", key: "approval" };
  if (change?.status === "approved")
    return { label: "Payment due", tone: "warning", key: "payment" };
  if (project.deliveryUrl)
    return { label: "Delivered", tone: "success", key: "delivered" };
  return { label: "In progress", tone: "success", key: "active" };
}

export function paymentRows(projects: Project[]) {
  return projects
    .flatMap((project) =>
      projectPayments(project).map((payment) => ({
        project,
        payment,
        description:
          payment.id === project.basePayment?.id
            ? "Original agreement"
            : (project.changes.find(
                (change) => change.payment?.id === payment.id,
              )?.title ?? "Additional work"),
      })),
    )
    .sort((a, b) => b.payment.paidAt.localeCompare(a.payment.paidAt));
}

export function summarize(projects: Project[]) {
  const rows = paymentRows(projects);
  return {
    volume: rows.reduce((sum, row) => sum + row.payment.amount, 0),
    extra: projects
      .flatMap((project) => project.changes)
      .reduce((sum, change) => sum + (change.payment?.amount ?? 0), 0),
    fees: rows.reduce((sum, row) => sum + row.payment.fee, 0),
    allocated: rows.reduce((sum, row) => sum + row.payment.sellerAmount, 0),
    count: rows.length,
    pending: projects.reduce(
      (sum, project) =>
        sum +
        (!project.scopeApprovedAt ? 1 : 0) +
        project.changes.filter((change) => change.status === "proposed").length,
      0,
    ),
  };
}

export function matchesProject(project: Project, search: string): boolean {
  const query = search.trim().toLowerCase();
  return (
    !query ||
    `${project.title} ${project.clientName} ${project.id}`
      .toLowerCase()
      .includes(query)
  );
}

export function paidSeries(projects: Project[], now = new Date()) {
  const daily = new Map<string, number>();
  for (const { payment } of paymentRows(projects)) {
    const key = dayFormatter.format(new Date(payment.paidAt));
    daily.set(key, (daily.get(key) ?? 0) + payment.amount);
  }
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now.getTime() - (6 - index) * 86400000);
    const key = dayFormatter.format(day);
    return {
      key,
      label: formatDate(day.toISOString()),
      amount: daily.get(key) ?? 0,
    };
  });
}

export function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  const safe = /^(?:\s*[=+@\-]|[\t\r\n])/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
export function paymentsCsv(projects: Project[]): string {
  const header = [
    "Project",
    "Client",
    "Description",
    "Amount SGD",
    "Platform fee SGD",
    "Provider allocation SGD",
    "Mode",
    "Paid at",
  ];
  const rows = paymentRows(projects).map(
    ({ project, payment, description }) => [
      project.title,
      project.clientName,
      description,
      (payment.amount / 100).toFixed(2),
      (payment.fee / 100).toFixed(2),
      (payment.sellerAmount / 100).toFixed(2),
      payment.mode === "preview" ? "Simulated" : "Stripe test",
      payment.paidAt,
    ],
  );
  return (
    "\uFEFF" +
    [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")
  );
}

const recordDateFormatter = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function recordDates(value?: string | null): { utc: string; sgt: string } {
  if (!value) return { utc: "", sgt: "" };
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()))
    return { utc: "", sgt: "Invalid timestamp — review source record" };
  const parts = Object.fromEntries(
    recordDateFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return {
    utc: date.toISOString(),
    sgt: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} SGT (UTC+08:00)`,
  };
}

function recordMode(mode: Project["paymentMode"] | Payment["mode"]): string {
  return mode === "stripe"
    ? "Stripe test (sandbox)"
    : "Preview (simulated; no money moved)";
}

function exportCsv(header: string[], rows: unknown[][]): string {
  return "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function accountingRows(projects: Project[]) {
  const seen = new Set<string>();
  return projects.flatMap((project) => {
    const entries = [
      { project, change: null as ChangeOrder | null, payment: project.basePayment },
      ...project.changes.map((change) => ({ project, change, payment: change.payment })),
    ];
    return entries.flatMap((entry) => {
      if (!entry.payment) return [];
      // Repeated selection or replayed timeline events must not add a second
      // allocation row for the same recorded project/payment pair.
      const key = JSON.stringify([project.id, entry.payment.id]);
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...entry, payment: entry.payment }];
    });
  }).sort((left, right) => right.payment.paidAt.localeCompare(left.payment.paidAt));
}

/** Payment-allocation references, not invoices, tax calculations or a balanced ledger. */
export function accountingPaymentsCsv(projects: Project[]): string {
  const header = [
    "Record type", "Project ID", "Project", "Provider (user-entered)", "Client (user-entered)",
    "Scope type", "Change order ID", "Scope title", "Approved at UTC", "Approved at SGT",
    "ScopePay payment ID", "Stripe Checkout Session reference", "Payment mode", "Currency",
    "Gross amount", "Platform fee", "Provider allocation before processing costs",
    "Processing fees", "Bank payout status", "Paid at UTC", "Paid at SGT", "Record note",
  ];
  const rows = accountingRows(projects).map(({ project, change, payment }) => {
    const approved = recordDates(change ? change.approvedAt : project.scopeApprovedAt);
    const paid = recordDates(payment.paidAt);
    return [
      "Payment allocation reference", project.id, project.title, project.freelancerName, project.clientName,
      change ? "Change order" : "Original agreement", change?.id || "", change?.title || project.title,
      approved.utc, approved.sgt, payment.id, payment.sessionId || "", recordMode(payment.mode),
      project.currency.toUpperCase(), (payment.amount / 100).toFixed(2), (payment.fee / 100).toFixed(2),
      (payment.sellerAmount / 100).toFixed(2), "Unknown — not recorded", "Not verified", paid.utc, paid.sgt,
      "Reference only; not a tax invoice, balanced ledger or proof of bank payout. Names are not identity verified.",
    ];
  });
  return exportCsv(header, rows);
}

/** All requested changes, including approved quotes with no recorded payment. */
export function changeOrdersCsv(projects: Project[]): string {
  const header = [
    "Record type", "Project ID", "Project", "Provider (user-entered)", "Client (user-entered)",
    "Change order ID", "Change title", "Description", "Schedule impact", "Status", "Currency",
    "Requested price", "Created at UTC", "Created at SGT", "Approved at UTC", "Approved at SGT",
    "Paid at UTC", "Paid at SGT", "ScopePay payment ID", "Stripe Checkout Session reference",
    "Payment mode", "Recorded gross paid", "Processing fees", "Bank payout status", "Record note",
  ];
  const seen = new Set<string>();
  const rows = projects.flatMap((project) => project.changes.flatMap((change) => {
    const key = JSON.stringify([project.id, change.id]);
    if (seen.has(key)) return [];
    seen.add(key);
    const created = recordDates(change.createdAt);
    const approved = recordDates(change.approvedAt);
    const paid = recordDates(change.payment?.paidAt);
    return [[
      "Change order reference", project.id, project.title, project.freelancerName, project.clientName,
      change.id, change.title, change.description, change.scheduleImpact || "", change.status,
      project.currency.toUpperCase(), (change.amount / 100).toFixed(2), created.utc, created.sgt,
      approved.utc, approved.sgt, paid.utc, paid.sgt, change.payment?.id || "",
      change.payment?.sessionId || "", recordMode(change.payment?.mode || project.paymentMode),
      change.payment ? (change.payment.amount / 100).toFixed(2) : "", "Unknown — not recorded", "Not verified",
      change.payment
        ? "Reference only; not a tax invoice, balanced ledger or proof of bank payout."
        : "No payment recorded; this quote is not payment volume or evidence of bank payout.",
    ]];
  }));
  return exportCsv(header, rows);
}

function htmlText(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] || character);
}

function recordDateHtml(value?: string | null): string {
  return htmlText(recordDates(value).sgt || "Not recorded");
}

function recordFields(fields: Array<[string, unknown]>): string {
  return `<dl>${fields.map(([label, value]) => `<div><dt>${htmlText(label)}</dt><dd>${htmlText(value)}</dd></div>`).join("")}</dl>`;
}

function recordPaymentHtml(payment: Payment | null, currency: string): string {
  if (!payment) return "<p>No payment recorded.</p>";
  return recordFields([
    ["Payment mode", recordMode(payment.mode)],
    ["ScopePay payment ID", payment.id],
    ["Stripe Checkout Session reference", payment.sessionId || "Not recorded"],
    ["Paid at", recordDates(payment.paidAt).sgt || "Not recorded"],
    ["Gross amount", `${currency} ${(payment.amount / 100).toFixed(2)}`],
    ["Platform fee", `${currency} ${(payment.fee / 100).toFixed(2)}`],
    ["Provider allocation before processing costs", `${currency} ${(payment.sellerAmount / 100).toFixed(2)}`],
    ["Processing fees", "Unknown — not recorded"],
    ["Bank payout", "Not verified"],
  ]);
}

/** Self-contained, escaped snapshot of explicitly shared agreement fields only. */
export function agreementRecordHtml(project: Project): string {
  const currency = project.currency.toUpperCase();
  const changes = project.changes.map((change, index) => `<article id="change-${index + 1}">
    <h3>${index + 1}. ${htmlText(change.title)}</h3>
    ${recordFields([
      ["Project ID", project.id], ["Change order ID", change.id], ["Status", change.status],
      ["Requested price", `${currency} ${(change.amount / 100).toFixed(2)}`],
      ["Created at", recordDates(change.createdAt).sgt || "Not recorded"],
      ["Approved at", recordDates(change.approvedAt).sgt || "Not recorded"],
      ["Schedule impact as quoted", change.scheduleImpact || "Not recorded"],
    ])}
    <p class="multiline">${htmlText(change.description)}</p>
    <h4>Payment for this change order</h4>${recordPaymentHtml(change.payment, currency)}
  </article>`).join("");
  const timeline = project.timeline.map((item) => `<li>
    <h3>${htmlText(item.title)}</h3>
    <p>${recordDateHtml(item.createdAt)} · ${htmlText(item.type)} · Event ID: ${htmlText(item.id)}</p>
    <p class="multiline">${htmlText(item.description)}</p>
  </li>`).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>ScopePay agreement record — ${htmlText(project.title)}</title>
<style>
  *{box-sizing:border-box}body{margin:0 auto;padding:32px;max-width:960px;font:15px/1.5 system-ui,sans-serif;color:#17202a;background:white}
  h1{font-size:28px;line-height:1.2}h2{font-size:21px;border-bottom:1px solid #ccd1d6;padding-bottom:8px}h3{font-size:17px}h4{font-size:15px}
  section{margin-top:28px}article{border:1px solid #ccd1d6;padding:18px;margin:16px 0;break-inside:avoid}.notice{border-left:4px solid #566573;background:#f4f6f7;padding:12px}
  dl{margin:12px 0}dl div{display:grid;grid-template-columns:240px 1fr;gap:16px;margin:6px 0}dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}.multiline{white-space:pre-wrap;overflow-wrap:anywhere}
  li{margin-bottom:14px}footer{margin-top:32px;border-top:1px solid #ccd1d6;padding-top:12px;color:#4d5656}nav a{margin-right:16px;color:inherit}
  @media(max-width:600px){body{padding:18px}dl div{display:block}dd{margin-top:3px}}@media print{body{max-width:none;padding:0;font-size:10pt}.notice{background:white}h2,h3,h4{break-after:avoid}nav{display:none}article{padding:12px}a{color:inherit;text-decoration:none}}
</style></head><body>
<header><p>ScopePay · Shared agreement record</p><h1>${htmlText(project.title)}</h1>
<p class="notice">${project.paymentMode === "stripe" ? "Stripe sandbox record — test payments, not live money." : "Preview record — simulated payments; sample details may be fictional. No money moved."} Names and project details are user-entered and are not identity verified.</p>
${recordFields([
  ["Project ID", project.id], ["Record version", project.version],
  ["Provider name (user-entered)", project.freelancerName], ["Client name (user-entered)", project.clientName],
  ["Scenario", project.scenario === "renovation" ? "Residential renovation" : "Design"],
  ["Project created at", recordDates(project.createdAt).sgt || "Not recorded"],
  ["Record updated at", recordDates(project.updatedAt).sgt || "Not recorded"],
])}
<p class="multiline">${htmlText(project.description)}</p>
<nav><a href="#original-agreement">Original agreement</a><a href="#changes">Change orders</a><a href="#timeline">Shared timeline</a></nav></header>
<main><section id="original-agreement"><h2>Original agreement</h2>
${recordFields([
  ["Agreed price", `${currency} ${(project.baseAmount / 100).toFixed(2)}`],
  ["Approval status", project.scopeApprovedAt ? "Approved" : "Not approved"],
  ["Approved at", recordDates(project.scopeApprovedAt).sgt || "Not recorded"],
  ["Included revisions", project.includedRevisions],
])}
<h3>Recorded deliverables</h3><ul>${project.deliverables.map((item) => `<li class="multiline">${htmlText(item)}</li>`).join("")}</ul>
<h3>Payment for the original agreement</h3>${recordPaymentHtml(project.basePayment, currency)}</section>
<section id="changes"><h2>Change orders</h2>${changes || "<p>No change orders recorded.</p>"}
<p>Requested prices are separate from recorded payments. A schedule note records the quoted impact; it does not automatically establish a new completion date.</p></section>
<section id="timeline"><h2>Shared timeline</h2><ol>${timeline || "<li>No events recorded.</li>"}</ol></section></main>
<footer>This is a shared prototype reference record, not a tax invoice, identity verification, balanced accounting ledger or legal guarantee. ScopePay payment IDs are record references, not tax invoice numbers. Processing costs are unknown; provider allocation is before those costs and does not verify a bank payout.</footer>
</body></html>`;
}
