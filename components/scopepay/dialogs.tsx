"use client";

import { useId, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  CreditCard,
  Download,
  FileText,
  Link2,
  Play,
  Plus,
  ShieldCheck,
} from "lucide-react";
import type { WorkspaceController } from "@/hooks/use-workspace";
import type { Project } from "@/lib/scopepay-types";
import {
  accountingPaymentsCsv,
  changeOrdersCsv,
  formatMoney,
  paymentRows,
} from "@/lib/workspace-model";
import { Badge, Button, ErrorBanner, Modal } from "./ui";

export type DialogState =
  | { type: "new"; }
  | { type: "share"; project: Project; }
  | {
    type: "checkout";
    project: Project;
    target: "base" | "change";
    changeId?: string;
    amount: number;
    title: string;
  }
  | { type: "delivery"; project: Project; }
  | { type: "accounting"; }
  | { type: "help"; }
  | null;

export function WorkspaceDialogs({
  state,
  workspace,
  close,
}: {
  state: DialogState;
  workspace: WorkspaceController;
  close: () => void;
}) {
  if (!state) return null;
  if (state.type === "new")
    return <NewProject workspace={workspace} close={close} />;
  if (state.type === "share")
    return (
      <ShareProject
        workspace={workspace}
        project={state.project}
        close={close}
      />
    );
  if (state.type === "checkout")
    return <CheckoutDialog workspace={workspace} state={state} close={close} />;
  if (state.type === "delivery")
    return (
      <DeliveryDialog
        workspace={workspace}
        project={state.project}
        close={close}
      />
    );
  if (state.type === "accounting")
    return <AccountingExports workspace={workspace} close={close} />;
  return (
    <Modal
      title="Try a complete project"
      description="A short walkthrough using sample project data. No real money moves."
      close={close}
    >
      <div className="sp-help-steps">
        {[
          {
            icon: FileText,
            title: "Agree on the work",
            body: "Open a project, then choose Client preview. Review the deliverables and approve the agreement.",
          },
          {
            icon: CreditCard,
            title: "Complete the first payment",
            body: "Record a preview payment for the agreed package or installation stage. Its payment and allocation appear in the project.",
          },
          {
            icon: Plus,
            title: "Review an extra request",
            body: "Back in the provider workspace, open Changes. Review the sample message, set the price and describe any schedule impact.",
          },
          {
            icon: Check,
            title: "Approve and pay for the change",
            body: "Preview the client view again. Review the extra work, price and schedule note, approve the quote and complete the preview payment.",
          },
        ].map((step) => (
          <div className="sp-help-step" key={step.title}>
            <span>
              <step.icon size={20} />
            </span>
            <div>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="sp-callout">
        <ShieldCheck size={18} />
        <p>
          Preview payments are simulations. Stripe sandbox projects use actual Stripe test
          Checkout when configured. Scope reviews are labelled as AI-assisted or rules-based.
        </p>
      </div>
      <div className="sp-dialog-inline-actions">
        <Button variant="primary" onClick={close}>
          Got it
        </Button>
      </div>
    </Modal>
  );
}

function AccountingExports({
  workspace,
  close,
}: {
  workspace: WorkspaceController;
  close: () => void;
}) {
  const projects = workspace.projects.filter(
    (project) => project.paymentMode === workspace.mode,
  );
  const paymentCount = paymentRows(projects).length;
  const changeCount = projects.reduce(
    (count, project) => count + project.changes.length,
    0,
  );
  const modeLabel =
    workspace.mode === "preview" ? "Preview data" : "Stripe test data";
  const projectSummary = `${projects.length} project${projects.length === 1 ? "" : "s"} in the selected workspace mode only.`;
  const paymentSummary = `${paymentCount} recorded payment${paymentCount === 1 ? "" : "s"}, with project references and recorded fee allocations.`;
  const changeSummary = `${changeCount} change order${changeCount === 1 ? "" : "s"}, including scope, schedule notes and approval or payment status. Unpaid quotes are identified separately.`;

  function downloadCsv(kind: "payments" | "changes") {
    const content =
      kind === "payments"
        ? accountingPaymentsCsv(projects)
        : changeOrdersCsv(projects);
    const filename =
      kind === "payments" ? "accounting-payments" : "variation-register";
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `scopepay-${workspace.mode}-${filename}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    workspace.notify(
      `${kind === "payments" ? "Payments" : "Variation register"} CSV downloaded for ${modeLabel.toLowerCase()}.`,
    );
  }

  return (
    <Modal
      title="Accounting exports"
      description="Download records for review and mapping into your bookkeeping tool."
      close={close}
    >
      <div className="sp-export-scope">
        <Badge tone={workspace.mode === "preview" ? "warning" : "purple"}>
          {modeLabel}
        </Badge>
        <p>{projectSummary}</p>
      </div>
      <section
        className="sp-export-option"
        aria-labelledby="accounting-payments-title"
      >
        <div>
          <h3 id="accounting-payments-title">Payments CSV</h3>
          <p>{paymentSummary}</p>
        </div>
        <Button
          disabled={!paymentCount}
          onClick={() => downloadCsv("payments")}
          aria-label="Download accounting payments CSV"
        >
          <Download size={15} />
          Download payments
        </Button>
      </section>
      <section
        className="sp-export-option"
        aria-labelledby="accounting-changes-title"
      >
        <div>
          <h3 id="accounting-changes-title">Variation register CSV</h3>
          <p>{changeSummary}</p>
        </div>
        <Button
          disabled={!changeCount}
          onClick={() => downloadCsv("changes")}
          aria-label="Download variation register CSV"
        >
          <Download size={15} />
          Download variations
        </Button>
      </section>
      <div className="sp-callout">
        <FileText size={17} />
        <p>
          Preview/test records for review. Processing fees and bank payouts are
          not verified. Map columns to your bookkeeping tool; these files do not
          post entries automatically or provide a tax invoice.
        </p>
      </div>
      <div className="sp-dialog-inline-actions">
        <Button onClick={close}>Done</Button>
      </div>
    </Modal>
  );
}

type ProjectScenario = "design" | "renovation";
type ProjectDraft = {
  title: string;
  clientName: string;
  freelancerName: string;
  description: string;
  deliverables: string;
  amount: string;
  revisions: string;
};
const projectPresets: Record<ProjectScenario, ProjectDraft> = {
  design: {
    title: "Brand identity package",
    clientName: "Jamie Tan",
    freelancerName: "Alex Chen",
    description:
      "A visual identity package with two logo concepts, final files and one round of refinements.",
    deliverables:
      "Two original logo concepts\nFinal logo in SVG and PNG\nColour palette and typography guide",
    amount: "200",
    revisions: "1",
  },
  renovation: {
    title: "Kitchen carpentry – installation stage",
    clientName: "Jamie Tan",
    freelancerName: "Northline Interiors",
    description:
      "Fictional sample for a bounded kitchen carpentry installation stage. Covers only the cabinet installation, finish and handover listed below, not a full renovation contract.",
    deliverables:
      "Install measured wall and base cabinets for the agreed kitchen run\nApply the agreed laminate finish to installed cabinet fronts\nComplete final alignment checks and installation-stage handover",
    amount: "1000",
    revisions: "0",
  },
};

function NewProject({
  workspace,
  close,
}: {
  workspace: WorkspaceController;
  close: () => void;
}) {
  const id = useId();
  const [validation, setValidation] = useState("");
  const [scenario, setScenario] = useState<ProjectScenario>("renovation");
  const [drafts, setDrafts] = useState<Record<ProjectScenario, ProjectDraft>>(() => ({
    design: { ...projectPresets.design },
    renovation: { ...projectPresets.renovation },
  }));
  const draft = drafts[scenario];
  const renovation = scenario === "renovation";
  function updateDraft(field: keyof ProjectDraft, value: string) {
    setDrafts((previous) => ({
      ...previous,
      [scenario]: { ...previous[scenario], [field]: value },
    }));
    setValidation("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidation("");
    const fields = new FormData(event.currentTarget);
    const title = draft.title.trim();
    const clientName = draft.clientName.trim();
    const freelancerName = draft.freelancerName.trim();
    const baseAmount = Math.round(Number(draft.amount) * 100);
    const deliverables = draft.deliverables
      .split("\n")
      .map((value) => value.trim())
      .filter(Boolean);
    if (!title || !clientName || !freelancerName) {
      setValidation("Enter a project name, provider name and client name.");
      return;
    }
    if (
      !Number.isSafeInteger(baseAmount) ||
      baseAmount < 100 ||
      baseAmount > 1000000 ||
      Math.abs(Number(draft.amount) * 100 - baseAmount) > 0.000001
    ) {
      setValidation(
        "Enter a price from S$1 to S$10,000, with no more than two decimal places.",
      );
      return;
    }
    if (
      !deliverables.length ||
      deliverables.length > 12 ||
      deliverables.some((value) => value.length > 300)
    ) {
      setValidation(
        "Add 1–12 deliverables, with no more than 300 characters per line.",
      );
      return;
    }
    const result = await workspace.create({
      scenario,
      title,
      clientName,
      freelancerName,
      baseAmount,
      description: draft.description.trim(),
      deliverables,
      includedRevisions: Number(draft.revisions),
      paymentMode: fields.get("paymentMode"),
    });
    if (result) close();
  }
  return (
    <Modal
      title="Create project"
      description="Define the work and price before asking your client to approve."
      close={close}
      busy={Boolean(workspace.busy)}
      wide
    >
      <form className="sp-form" id={id} onSubmit={(event) => void submit(event)}>
        <label className="sp-field">
          Project preset
          <select
            className="sp-select"
            value={scenario}
            onChange={(event) => {
              setScenario(event.target.value as ProjectScenario);
              setValidation("");
            }}
            disabled={Boolean(workspace.busy)}
          >
            <option value="design">Design services</option>
            <option value="renovation">Residential renovation</option>
          </select>
          <span className="sp-field-hint">
            Editable fictional examples. Switching presets preserves each draft’s edits until you
            close this dialog.
          </span>
        </label>
        {renovation && (
          <div className="sp-detail-note">
            <ShieldCheck size={17} />
            <p>
              This sample covers one installation stage only. The S$1,000 stage price, example
              S$300 change and schedule note are fictional values to edit, not market estimates.
            </p>
          </div>
        )}
        <label className="sp-field">
          Project name
          <input
            className="sp-input"
            name="title"
            required
            maxLength={120}
            value={draft.title}
            onChange={(event) => updateDraft("title", event.target.value)}
          />
        </label>
        <div className="sp-field-row">
          <label className="sp-field">
            {renovation ? "Contractor / business name" : "Provider name"}
            <input
              className="sp-input"
              name="freelancerName"
              required
              maxLength={100}
              value={draft.freelancerName}
              onChange={(event) => updateDraft("freelancerName", event.target.value)}
            />
          </label>
          <label className="sp-field">
            {renovation ? "Homeowner name" : "Client name"}
            <input
              className="sp-input"
              name="clientName"
              required
              maxLength={100}
              value={draft.clientName}
              onChange={(event) => updateDraft("clientName", event.target.value)}
            />
          </label>
        </div>
        <label className="sp-field">
          Description
          <textarea
            className="sp-textarea"
            name="description"
            rows={3}
            maxLength={1500}
            value={draft.description}
            onChange={(event) => updateDraft("description", event.target.value)}
          />
        </label>
        <label className="sp-field">
          Deliverables
          <span className="sp-field-hint">One item per line. Be specific about the agreed work and what is included.</span>
          <textarea
            className="sp-textarea"
            name="deliverables"
            required
            rows={4}
            value={draft.deliverables}
            onChange={(event) => updateDraft("deliverables", event.target.value)}
          />
        </label>
        <div className="sp-field-row">
          <label className="sp-field">
            {renovation ? "Installation-stage price (SGD)" : "Price (SGD)"}
            <div className="sp-input-with-affix">
              <span>S$</span>
              <input
                name="amount"
                type="number"
                min="1"
                max="10000"
                step="0.01"
                required
                value={draft.amount}
                onChange={(event) => updateDraft("amount", event.target.value)}
              />
            </div>
          </label>
          {renovation ? (
            <label className="sp-field">
              Scope basis
              <input
                className="sp-input"
                readOnly
                value="Agreed installation deliverables"
              />
              <span className="sp-field-hint">
                Requests to correct defects should be reviewed against the original agreement, not
                assumed to be new work.
              </span>
            </label>
          ) : (
            <label className="sp-field">
              Included revision rounds
              <input
                className="sp-input"
                name="revisions"
                type="number"
                required
                min="0"
                max="20"
                value={draft.revisions}
                onChange={(event) => updateDraft("revisions", event.target.value)}
              />
            </label>
          )}
        </div>
        <label className="sp-field">
          Payment mode
          <select
            className="sp-select"
            name="paymentMode"
            defaultValue="preview"
          >
            <option value="preview">Preview — simulated payments</option>
            <option value="stripe" disabled={!workspace.config.stripeReady}>Stripe sandbox{workspace.config.stripeReady ? "" : " — setup required"}</option>
          </select>
          <span className="sp-field-hint">Payment modes stay separate. Live payments are disabled.</span>
        </label>
        {(validation || workspace.error) && (
          <ErrorBanner message={validation || workspace.error} />
        )}
        <div className="sp-dialog-inline-actions">
          <Button disabled={Boolean(workspace.busy)} onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            type="submit"
            loading={workspace.busy === "create"}
          >Create project</Button>
        </div>
      </form>
    </Modal>
  );
}

function ShareProject({
  workspace,
  project,
  close,
}: {
  workspace: WorkspaceController;
  project: Project;
  close: () => void;
}) {
  const url = `${workspace.origin}/?project=${project.id}&buyer=${project.buyerToken || ""}`;
  const renovation = project.scenario === "renovation";
  return (
    <Modal
      title={renovation ? "Share with your homeowner" : "Share with your client"}
      description="Anyone with this link can view this project, approve agreements and continue to payment."
      close={close}
    >
      <div className="sp-share-project">
        <FileText size={20} />
        <div>
          <strong>{project.title}</strong>
          <span>{project.clientName}</span>
        </div>
        <Badge>
          {project.paymentMode === "preview" ? "Preview" : "Stripe sandbox"}
        </Badge>
      </div>
      <label className="sp-field">
        {renovation ? "Homeowner approval link" : "Client approval link"}
        <input
          className="sp-input sp-share-input"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <p className="sp-field-hint">
        The link does not allow the client to edit prices or create quotes. Share it only
        with the intended recipient.
      </p>
      <div className="sp-dialog-inline-actions">
        <Button
          variant="primary"
          onClick={() => void workspace.copy(url, "Client link copied.")}
        >
          <Copy size={16} />
          Copy link
        </Button>
        <a
          className="sp-button secondary"
          href={url}
          target="_blank"
          rel="noreferrer"
        >
          Open client view
        </a>
      </div>
      {workspace.error && <ErrorBanner message={workspace.error} />}
    </Modal>
  );
}

function CheckoutDialog({
  workspace,
  state,
  close,
}: {
  workspace: WorkspaceController;
  state: Extract<DialogState, { type: "checkout"; }>;
  close: () => void;
}) {
  const preview = state.project.paymentMode === "preview";
  const renovation = state.project.scenario === "renovation";
  const change = state.target === "change"
    ? state.project.changes.find(item => item.id === state.changeId)
    : undefined;
  async function pay() {
    if (preview) {
      const result = await workspace.mutate(state.project.id, {
        action: "pay_preview",
        target: state.target,
        changeId: state.changeId,
      });
      if (result) {
        workspace.notify("Preview payment recorded. No money moved.");
        close();
      }
    } else
      await workspace.checkout(state.project.id, state.target, state.changeId);
  }
  return (
    <Modal
      title={preview ? "Preview payment" : "Continue to Stripe Checkout"}
      description={
        preview
          ? "This simulates a payment so you can explore the complete workflow."
          : "Use a Stripe test card. No real money moves."
      }
      close={close}
      busy={Boolean(workspace.busy)}
    >
      <div className="sp-checkout-total">
        <div>
          <span>
            {state.target === "base"
              ? renovation ? "Installation stage" : "Original agreement"
              : "Approved change order"}
          </span>
          <h3>{state.title}</h3>
        </div>
        <strong>{formatMoney(state.amount)}</strong>
        <span>SGD · one-time payment</span>
      </div>
      {renovation && state.target === "base" && <div className="sp-detail-note">
        <p>
          This payment covers the listed installation stage only, not a full renovation
          contract.
        </p>
      </div>}
      {change?.scheduleImpact && <div className="sp-schedule-note">
        <div>
          <strong>Schedule impact</strong>
          <p>{change.scheduleImpact}</p>
        </div>
      </div>}
      <div className="sp-payment-method">
        <span>
          <CreditCard size={21} />
        </span>
        <div>
          <strong>{preview ? "Simulated payment" : "Stripe sandbox"}</strong>
          <p>
            {preview
              ? "No card details required. Recorded separately from Stripe payments."
              : "Payment is recorded only after confirmation from Stripe."}
          </p>
        </div>
        <Badge tone={preview ? "warning" : "purple"}>
          {preview ? "Preview" : "Test mode"}
        </Badge>
      </div>
      {!preview && (
        <div className="sp-detail-note">
          <p>
            Test card:{" "}
            <code>4242 4242 4242 4242</code>
            . Use a future expiry date and any three-digit CVC.
          </p>
        </div>
      )}
      {workspace.error && <ErrorBanner message={workspace.error} />}
      <div className="sp-dialog-inline-actions">
        <Button onClick={close} disabled={Boolean(workspace.busy)}>
          Cancel
        </Button>
        <Button
          variant="primary"
          loading={Boolean(workspace.busy)}
          onClick={() => void pay()}
        >
          {preview ? <Play size={15} /> : <CreditCard size={16} />}
          {preview ? "Complete preview payment" : "Open Stripe Checkout"}
        </Button>
      </div>
    </Modal>
  );
}

function DeliveryDialog({
  workspace,
  project,
  close,
}: {
  workspace: WorkspaceController;
  project: Project;
  close: () => void;
}) {
  const renovation = project.scenario === "renovation";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const result = await workspace.mutate(project.id, {
      action: "deliver",
      deliveryUrl: fields.get("url"),
    });
    if (result) {
      workspace.notify("Delivery link added to the shared record.");
      close();
    }
  }
  return (
    <Modal
      title={renovation ? "Record handover" : "Record delivery"}
      description={renovation
        ? "Attach a link to the installation-stage handover record. The homeowner can access it from this project."
        : "Attach a link to the work you delivered. The client can access it from their project."}
      close={close}
      busy={Boolean(workspace.busy)}
    >
      <form className="sp-form" onSubmit={(event) => void submit(event)}>
        <label className="sp-field">
          {renovation ? "Handover record URL" : "Delivery URL"}
          <input
            className="sp-input"
            type="url"
            name="url"
            required
            maxLength={1000}
            placeholder="https://…"
            defaultValue={project.deliveryUrl ?? ""}
            autoFocus
          />
        </label>
        <p className="sp-field-hint">
          Use a complete HTTPS link the client can open. ScopePay records the link but does not
          verify the contents.
        </p>
        {workspace.error && <ErrorBanner message={workspace.error} />}
        <div className="sp-dialog-inline-actions">
          <Button disabled={Boolean(workspace.busy)} onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            loading={workspace.busy === "deliver"}
          >
            <Link2 size={16} />
            {renovation ? "Save handover" : "Save delivery"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
