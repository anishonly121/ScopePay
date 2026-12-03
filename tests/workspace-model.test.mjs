import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

// Exercise the authored model without a Worker or browser runtime.
const source = await readFile(
  new URL("../lib/workspace-model.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const model = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const timestamp = "2026-11-30T10:00:00.000Z";
const payment = (id, amount, paidAt = timestamp, mode = "preview") => ({
  id,
  amount,
  paidAt,
  mode,
  fee: Math.round(amount * 0.05),
  sellerAmount: amount - Math.round(amount * 0.05),
});
const project = (overrides = {}) => ({
  id: "project-1",
  title: "Brand identity for Sunday Studio",
  clientName: "Jamie Tan",
  freelancerName: "Alex Chen",
  description: "A small brand identity package.",
  deliverables: ["Two initial logo concepts", "Final logo in SVG and PNG"],
  includedRevisions: 1,
  baseAmount: 20000,
  currency: "sgd",
  paymentMode: "preview",
  scopeApprovedAt: timestamp,
  basePayment: null,
  changes: [],
  analysis: null,
  deliveryUrl: null,
  timeline: [],
  createdAt: timestamp,
  updatedAt: timestamp,
  version: 1,
  ...overrides,
});
const change = (overrides = {}) => ({
  id: "change-1",
  title: "Instagram asset kit",
  description: "Additional social assets.",
  amount: 5000,
  status: "proposed",
  createdAt: timestamp,
  approvedAt: null,
  payment: null,
  ...overrides,
});
const mixedProjects = () => [
  project({
    basePayment: payment("preview-base", 20000, "2026-11-29T10:00:00.000Z"),
    changes: [
      change({
        status: "paid",
        approvedAt: timestamp,
        payment: payment("preview-change", 5000),
      }),
      change({ id: "unpaid-change", amount: 7000 }),
    ],
  }),
  project({
    id: "project-2",
    paymentMode: "stripe",
    baseAmount: 30000,
    basePayment: payment(
      "stripe-base",
      30000,
      "2026-11-30T11:00:00.000Z",
      "stripe",
    ),
  }),
  project({ id: "project-3", scopeApprovedAt: null }),
];

function parseCsv(value) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false;
  for (
    let index = value.startsWith("\uFEFF") ? 1 : 0;
    index < value.length;
    index++
  ) {
    const character = value[index];
    if (character === '"') {
      if (quoted && value[index + 1] === '"') {
        field += '"';
        index++;
      } else quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((character === "\r" || character === "\n") && !quoted) {
      if (character === "\r" && value[index + 1] === "\n") index++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += character;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function csvObjects(value) {
  const [header, ...rows] = parseCsv(value);
  return rows.map((row) => Object.fromEntries(header.map((field, index) => [field, row[index]])));
}

const renovationRecord = () => project({
  id: "renovation-project-ref",
  scenario: "renovation",
  title: "Kitchen installation stage",
  freelancerName: "Northline Interiors",
  baseAmount: 100000,
  includedRevisions: 0,
  scopeApprovedAt: "2026-12-02T16:05:00.000Z",
  deliverables: ["Install agreed cabinets", "Laminate finish and handover"],
  basePayment: payment("payment-original-ref", 100000, "2026-12-02T16:10:00.000Z"),
  changes: [
    change({ id: "proposed-ref", title: "Backsplash quote", amount: 25000 }),
    change({ id: "approved-unpaid-ref", title: "Approved handles", status: "approved", amount: 15000, approvedAt: timestamp }),
    change({
      id: "paid-change-ref", title: "Under-cabinet LED lighting", description: "Supply the agreed kitchen lighting.",
      amount: 30000, status: "paid", approvedAt: "2026-12-02T16:20:00.000Z",
      scheduleImpact: "Adds one working day; revised date to be agreed.",
      payment: payment("payment-change-ref", 30000, "2026-12-02T16:25:00.000Z"),
    }),
  ],
  timeline: [
    { id: "event-payment-ref", type: "payment", title: "Payment previewed", description: "Simulated LED payment.", createdAt: "2026-12-02T16:25:00.000Z" },
    { id: "event-replayed-ref", type: "payment", title: "Replay fixture", description: "Repeated timeline record is not another allocation.", createdAt: "2026-12-02T16:26:00.000Z" },
  ],
});

test("summary includes paid changes, fee allocations and approval work without counting unpaid quotes", () => {
  assert.deepEqual(model.summarize(mixedProjects()), {
    volume: 55000,
    extra: 5000,
    fees: 2750,
    allocated: 52250,
    count: 3,
    pending: 2,
  });
  assert.deepEqual(model.summarize([]), {
    volume: 0,
    extra: 0,
    fees: 0,
    allocated: 0,
    count: 0,
    pending: 0,
  });
});

test("mode selection belongs to the caller; explicit filtering keeps preview and Stripe totals separate", () => {
  const projects = mixedProjects();
  assert.equal(model.summarize(projects).volume, 55000);
  assert.equal(
    model.summarize(projects.filter((item) => item.paymentMode === "preview"))
      .volume,
    25000,
  );
  assert.equal(
    model.summarize(projects.filter((item) => item.paymentMode === "stripe"))
      .volume,
    30000,
  );
});

test("payment rows sort newest first and retain the paid change description", () => {
  const projects = mixedProjects();
  const rows = model.paymentRows(projects);
  assert.deepEqual(
    rows.map((row) => row.payment.id),
    ["stripe-base", "preview-change", "preview-base"],
  );
  assert.deepEqual(
    rows.map((row) => row.description),
    ["Original agreement", "Instagram asset kit", "Original agreement"],
  );
  assert.equal(rows[1].project, projects[0]);
  assert.equal(rows.length, 3);
});

test("seven-day series respects Singapore midnight, includes zero days and excludes dates outside its window", () => {
  const inputs = [
    ["old", 90000, "2026-11-24T15:59:59.000Z"],
    ["first-day", 10000, "2026-11-24T16:00:00.000Z"],
    ["previous-day", 20000, "2026-11-30T15:59:59.000Z"],
    ["today", 5000, "2026-11-30T16:00:00.000Z"],
    ["next-day", 80000, "2026-12-01T16:00:00.000Z"],
  ].map(([id, amount, paidAt]) =>
    project({ id, basePayment: payment(id, amount, paidAt) }),
  );
  const series = model.paidSeries(inputs, new Date("2026-11-30T16:05:00.000Z"));
  assert.deepEqual(
    series.map((day) => day.key),
    [
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
    ],
  );
  assert.deepEqual(
    series.map((day) => day.amount),
    [10000, 0, 0, 0, 0, 20000, 5000],
  );
  assert.equal(series[0].label, "25 Nov");
  assert.equal(series.at(-1).label, "1 Dec");
});

test("series aggregates base and change payments on the same day and emits an honest empty baseline", () => {
  const inputs = [
    project({
      basePayment: payment("base", 20000),
      changes: [
        change({
          status: "paid",
          approvedAt: timestamp,
          payment: payment("extra", 5000),
        }),
        change({ id: "not-paid", amount: 9000 }),
      ],
    }),
  ];
  const now = new Date("2026-11-30T12:00:00.000Z");
  assert.equal(model.paidSeries(inputs, now).at(-1).amount, 25000);
  const empty = model.paidSeries([], now);
  assert.equal(empty.length, 7);
  assert.ok(empty.every((day) => day.amount === 0));
});

test("formatters use SGD and Singapore calendar dates", () => {
  assert.equal(model.formatMoney(12345), "S$123.45");
  assert.equal(model.formatMoney(0), "S$0.00");
  assert.equal(model.formatDate("2026-11-30T16:30:00.000Z"), "1 Dec");
  assert.match(model.formatDate("2026-11-30T16:30:00.000Z", true), /1 Dec/);
});

test("project search accepts blank queries and matches trimmed, case-insensitive client, title and ID", () => {
  const item = project();
  for (const query of ["", "   ", " JAMIE ", "SUNDAY studio", "PROJECT-1"]) {
    assert.equal(model.matchesProject(item, query), true, query);
  }
  assert.equal(model.matchesProject(item, "unrelated client"), false);
});

test("project status distinguishes approval, payment, active work and delivery", () => {
  const item = project({ scopeApprovedAt: null });
  assert.equal(model.projectStatus(item).label, "Needs approval");
  item.scopeApprovedAt = timestamp;
  assert.equal(model.projectStatus(item).label, "Awaiting payment");
  item.basePayment = payment("base", 20000);
  assert.equal(model.projectStatus(item).label, "In progress");
  item.deliveryUrl = "https://example.com/delivery";
  assert.equal(model.projectStatus(item).label, "Delivered");
  item.changes = [change()];
  assert.equal(model.projectStatus(item).label, "Change pending");
  item.changes[0].status = "approved";
  item.changes[0].approvedAt = timestamp;
  assert.equal(model.projectStatus(item).label, "Payment due");
  item.changes[0].status = "paid";
  item.changes[0].payment = payment("extra", 5000);
  assert.equal(model.projectStatus(item).label, "Delivered");
});

test("CSV preserves commas, double quotes and embedded newlines in a complete payment export", () => {
  const item = project({
    title: 'Studio, "Sunday"\nBrand',
    clientName: "Jamie, Tan",
    basePayment: payment("base", 20000),
    changes: [
      change({
        status: "paid",
        approvedAt: timestamp,
        title: 'Social kit, "version 2"',
        payment: payment("extra", 5000, "2026-11-30T11:00:00.000Z"),
      }),
    ],
  });
  const csv = model.paymentsCsv([item]);
  assert.ok(csv.startsWith("\uFEFF"));
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], [
    "Project",
    "Client",
    "Description",
    "Amount SGD",
    "Platform fee SGD",
    "Provider allocation SGD",
    "Mode",
    "Paid at",
  ]);
  assert.deepEqual(rows[1], [
    'Studio, "Sunday"\nBrand',
    "Jamie, Tan",
    'Social kit, "version 2"',
    "50.00",
    "2.50",
    "47.50",
    "Simulated",
    "2026-11-30T11:00:00.000Z",
  ]);
  assert.deepEqual(rows[2], [
    'Studio, "Sunday"\nBrand',
    "Jamie, Tan",
    "Original agreement",
    "200.00",
    "10.00",
    "190.00",
    "Simulated",
    timestamp,
  ]);
  assert.equal(parseCsv(model.paymentsCsv([])).length, 1);
});

test("CSV neutralises spreadsheet formulas in untrusted names and change titles", () => {
  for (const value of [
    "=1+1",
    "+SUM(A1:A2)",
    "-1+2",
    "@SUM(A1:A2)",
    ' \t=HYPERLINK("https://example.com")',
    "\n+1",
  ]) {
    const row = parseCsv(model.csvCell(value));
    assert.equal(row[0][0], `'${value}`, value);
  }
  const item = project({
    title: "=1+1",
    clientName: "@SUM(A1:A2)",
    basePayment: payment("base", 20000, timestamp, "stripe"),
    paymentMode: "stripe",
    changes: [
      change({
        status: "paid",
        title: "+1",
        approvedAt: timestamp,
        payment: payment("change", 5000, "2026-11-30T11:00:00.000Z", "stripe"),
      }),
    ],
  });
  const rows = parseCsv(model.paymentsCsv([item]));
  assert.deepEqual(rows[1].slice(0, 3), ["'=1+1", "'@SUM(A1:A2)", "'+1"]);
  assert.equal(rows[1][6], "Stripe test");
});

test("workspace reporting leaves source projects and payment order unchanged", () => {
  const projects = mixedProjects();
  const before = structuredClone(projects);
  model.summarize(projects);
  model.paymentRows(projects);
  model.paidSeries(projects, new Date(timestamp));
  model.paymentsCsv(projects);
  model.accountingPaymentsCsv(projects);
  model.changeOrdersCsv(projects);
  projects.forEach((item) => model.agreementRecordHtml(item));
  assert.deepEqual(projects, before);
});

test("accounting allocation export counts recorded payments once and never promotes an unpaid approval to payment volume", () => {
  const item = renovationRecord();
  const rows = csvObjects(model.accountingPaymentsCsv([item, structuredClone(item)]));
  assert.equal(rows.length, 2, "Repeated selection and replayed timeline events cannot add allocation rows.");
  assert.equal(rows.reduce((sum, row) => sum + Number(row["Gross amount"]), 0), 1300);
  assert.equal(rows.reduce((sum, row) => sum + Number(row["Platform fee"]), 0), 65);
  assert.equal(rows.reduce((sum, row) => sum + Number(row["Provider allocation before processing costs"]), 0), 1235);
  assert.deepEqual(new Set(rows.map((row) => row["ScopePay payment ID"])), new Set(["payment-original-ref", "payment-change-ref"]));
  assert.equal(rows.find((row) => row["Scope type"] === "Original agreement")["Change order ID"], "");
  const extra = rows.find((row) => row["Change order ID"] === "paid-change-ref");
  assert.equal(extra["Project ID"], item.id);
  assert.equal(extra["Scope title"], item.changes[2].title);
  assert.equal(extra["ScopePay payment ID"], item.changes[2].payment.id);
  assert.equal(extra["Approved at UTC"], item.changes[2].approvedAt);
  assert.equal(extra["Approved at SGT"], "2026-12-03 00:20:00 SGT (UTC+08:00)");
  assert.equal(extra["Paid at SGT"], "2026-12-03 00:25:00 SGT (UTC+08:00)");
  for (const row of rows) {
    assert.equal(row.Currency, "SGD");
    assert.match(row["Payment mode"], /Preview.*simulated/);
    assert.equal(row["Processing fees"], "Unknown — not recorded");
    assert.equal(row["Bank payout status"], "Not verified");
    assert.match(row["Record note"], /not a tax invoice, balanced ledger/);
  }
  assert.equal(csvObjects(model.accountingPaymentsCsv([project()])).length, 0);
});

test("change register reconciles proposed, approved-unpaid and paid changes against the same payment references", () => {
  const item = renovationRecord();
  item.paymentMode = "stripe";
  item.changes[2].payment.mode = "stripe";
  item.changes[2].payment.sessionId = "cs_test_led_reference";
  const changes = csvObjects(model.changeOrdersCsv([item, structuredClone(item)]));
  assert.equal(changes.length, 3);
  assert.deepEqual(changes.map((row) => row.Status), ["proposed", "approved", "paid"]);
  const approved = changes.find((row) => row["Change order ID"] === "approved-unpaid-ref");
  assert.equal(approved["Approved at UTC"], timestamp);
  assert.equal(approved["Requested price"], "150.00");
  for (const field of ["Paid at UTC", "Paid at SGT", "ScopePay payment ID", "Recorded gross paid"]) assert.equal(approved[field], "");
  assert.match(approved["Record note"], /No payment recorded/);
  const paid = changes.find((row) => row.Status === "paid");
  const allocation = csvObjects(model.accountingPaymentsCsv([item])).find((row) => row["Change order ID"] === paid["Change order ID"]);
  for (const field of ["Project ID", "Change order ID", "ScopePay payment ID", "Stripe Checkout Session reference", "Approved at UTC", "Paid at UTC", "Currency", "Payment mode"]) {
    assert.equal(paid[field], allocation[field], field);
  }
  assert.equal(paid["Stripe Checkout Session reference"], "cs_test_led_reference");
  assert.equal(paid["Payment mode"], "Stripe test (sandbox)");
  assert.equal(paid["Schedule impact"], item.changes[2].scheduleImpact);
  assert.equal(paid["Recorded gross paid"], "300.00");
  assert.equal(paid["Processing fees"], "Unknown — not recorded");
});

test("new CSV exports neutralise formula payloads throughout names, IDs, descriptions and schedule notes", () => {
  const item = project({
    id: "=project", title: '+Project, "quoted"', clientName: "@client", freelancerName: "-provider",
    paymentMode: "stripe", basePayment: null,
    changes: [change({
      id: "@change", title: "=change-title", description: ' \t=HYPERLINK("https://example.com")',
      scheduleImpact: "\n+schedule", status: "paid", approvedAt: timestamp,
      payment: { ...payment("+payment", 5000, timestamp, "stripe"), sessionId: "=session" },
    })],
  });
  const allocation = csvObjects(model.accountingPaymentsCsv([item]))[0];
  const quote = csvObjects(model.changeOrdersCsv([item]))[0];
  for (const row of [allocation, quote]) {
    for (const [field, value] of [["Project ID", item.id], ["Project", item.title], ["Provider (user-entered)", item.freelancerName], ["Client (user-entered)", item.clientName], ["Change order ID", item.changes[0].id], ["ScopePay payment ID", "+payment"], ["Stripe Checkout Session reference", "=session"]]) {
      assert.equal(row[field], `'${value}`, field);
    }
  }
  assert.equal(allocation["Scope title"], "'=change-title");
  assert.equal(quote["Description"], `'${item.changes[0].description}`);
  assert.equal(quote["Schedule impact"], `'${item.changes[0].scheduleImpact}`);
});

test("agreement HTML is a self-contained shared record with exact approval, change and payment relationships", () => {
  const item = renovationRecord();
  const html = model.agreementRecordHtml(item);
  assert.match(html, /^<!doctype html>/);
  for (const text of [item.id, item.clientName, item.freelancerName, ...item.deliverables, ...item.changes.map((entry) => entry.id), "2026-12-03 00:05:00 SGT (UTC+08:00)", "SGD 1000.00", "SGD 300.00", "Unknown — not recorded", "Names and project details are user-entered and are not identity verified."]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /Preview record — simulated payments/);
  assert.match(html, /ScopePay payment IDs are record references, not tax invoice numbers/);
  const articles = [...html.matchAll(/<article id="change-\d+">([\s\S]*?)<\/article>/g)].map((match) => match[1]);
  assert.equal(articles.length, 3);
  assert.ok(articles[2].includes("paid-change-ref") && articles[2].includes("payment-change-ref"));
  assert.ok(!articles[2].includes("payment-original-ref"));
  assert.ok(articles[2].includes(item.changes[2].scheduleImpact));
  assert.ok(articles[1].includes("approved-unpaid-ref") && articles[1].includes("No payment recorded."));
  assert.ok(html.includes("event-payment-ref") && html.includes("event-replayed-ref"));
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /<(?:script|iframe|img|object|embed|link|form)\b/i);
  const resourceAttributes = [...html.matchAll(/(?:src|href)="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(resourceAttributes, ["#original-agreement", "#changes", "#timeline"]);
});

test("agreement HTML escapes hostile shared text and never serializes access capabilities or private extra fields", () => {
  const attack = '</style><script>alert("x")</script><img src="https://evil.invalid" onerror="alert(1)">&';
  const item = project({
    title: attack, id: attack, freelancerName: attack, clientName: attack, description: attack,
    deliverables: [attack], buyerToken: "buyer_capability_secret", ownerCookie: "owner_cookie_secret",
    privateData: "unapproved_extra_field", analysis: { draftResponse: "private_analysis_not_whitelisted" },
    basePayment: { ...payment(attack, 20000), sessionId: attack },
    changes: [change({ title: attack, id: attack, description: attack, scheduleImpact: attack })],
    timeline: [{ id: attack, type: "request", title: attack, description: attack, createdAt: timestamp }],
  });
  const html = model.agreementRecordHtml(item);
  assert.ok(html.includes("&lt;/style&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  assert.doesNotMatch(html, /<(?:script|img|iframe|object|embed)\b/i);
  for (const forbidden of ["buyer_capability_secret", "owner_cookie_secret", "unapproved_extra_field", "private_analysis_not_whitelisted"]) assert.ok(!html.includes(forbidden));
  assert.equal([...html.matchAll(/<style>/g)].length, 1);
  assert.equal([...html.matchAll(/<\/style>/g)].length, 1);
});

test("legacy records without scenario, schedule or session references export safely without inventing missing facts", () => {
  const item = project({
    scopeApprovedAt: null,
    changes: [change({ status: "approved", approvedAt: timestamp })],
    createdAt: "invalid-date",
  });
  const html = model.agreementRecordHtml(item);
  assert.ok(html.includes("Design") && html.includes("Not approved"));
  assert.ok(html.includes("Invalid timestamp — review source record"));
  assert.ok(html.includes("Schedule impact as quoted</dt><dd>Not recorded"));
  const rows = csvObjects(model.changeOrdersCsv([item]));
  assert.equal(rows[0]["Schedule impact"], "");
  assert.equal(rows[0]["Stripe Checkout Session reference"], "");
  assert.equal(rows[0]["Recorded gross paid"], "");
  assert.equal(csvObjects(model.accountingPaymentsCsv([item])).length, 0);
  assert.equal(parseCsv(model.accountingPaymentsCsv([])).length, 1);
  assert.equal(parseCsv(model.changeOrdersCsv([])).length, 1);
  assert.equal(model.agreementRecordHtml(item), html, "Exports are deterministic snapshots, not newly invented approval facts.");
});
