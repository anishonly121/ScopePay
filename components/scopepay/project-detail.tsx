"use client";

import { useId, useState } from "react";
import {
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileText,
  Link2,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  CalendarDays,
} from "lucide-react";
import type { WorkspaceController } from "@/hooks/use-workspace";
import type { ChangeOrder, Project } from "@/lib/scopepay-types";
import {
  formatDate,
  formatMoney,
  projectPayments,
  projectStatus,
  unpaidChange,
} from "@/lib/workspace-model";
import { Badge, Button, EmptyState } from "./ui";
import type { DialogState } from "./dialogs";

const sampleRequest =
  "Love the logo! Could you also add an Instagram profile kit and three extra revisions? We can keep the original price, right?";
const renovationRequest = "Could you add under-cabinet LED lighting for the kitchen?";
const renovationSchedule = "Adds 1 working day after approval; revised date to be agreed.";
export type DetailTab = "agreement" | "changes" | "activity";

export function ProjectDetail({
  project,
  workspace,
  openDialog,
  exportRecord,
  startTab = "agreement",
}: {
  project: Project;
  workspace: WorkspaceController;
  openDialog: (dialog: DialogState) => void;
  exportRecord: (project: Project, format?: "json" | "html") => void;
  startTab?: DetailTab;
}) {
  const [tab, setTab] = useState<DetailTab>(startTab);
  const [acknowledgedTarget, setAcknowledgedTarget] = useState<string | null>(
    null,
  );
  const pending = unpaidChange(project);
  const readonly = workspace.clientView;
  const renovation = project.scenario === "renovation";
  const status = projectStatus(project);
  const approvalTarget = `${project.id}:${tab === "agreement" ? "base" : (pending?.id ?? "none")}`;
  const acknowledged = acknowledgedTarget === approvalTarget;
  const setAcknowledged = (checked: boolean) =>
    setAcknowledgedTarget(checked ? approvalTarget : null);
  const openCheckout = (target: "base" | "change", change?: ChangeOrder) =>
    openDialog({
      type: "checkout",
      project,
      target,
      changeId: change?.id,
      title: change?.title ?? project.title,
      amount: change?.amount ?? project.baseAmount,
    });

  async function approveBase() {
    if (!acknowledged && !project.scopeApprovedAt) return;
    if (!project.scopeApprovedAt) {
      const updated = await workspace.mutate(project.id, {
        action: "approve_scope",
      });
      if (!updated) return;
    }
    openCheckout("base");
  }
  async function approveChange(change: ChangeOrder) {
    if (change.status !== "approved") {
      if (!acknowledged) return;
      const updated = await workspace.mutate(project.id, {
        action: "approve_change",
        changeId: change.id,
      });
      if (!updated) return;
    }
    openCheckout("change", change);
  }

  const tabs: Array<{ key: DetailTab; label: string; }> = [
    { key: "agreement", label: "Agreement" },
    { key: "changes", label: "Changes" },
    { key: "activity", label: "Activity" },
  ];
  return (
    <div className="sp-project-layout">
      <section className="sp-panel sp-project-detail">
        <div className="sp-detail-header">
          <div className="sp-detail-project">
            <span className="sp-project-icon">
              <FileText size={20} />
            </span>
            <div>
              <h2>{project.title}</h2>
              <p>
                {project.clientName}
                <span>·</span>
                Created{" "}
                {formatDate(project.createdAt)}
              </p>
            </div>
          </div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <div className="sp-tabs" aria-label="Project section">
          {tabs.map((item) => (
            <button
              key={item.key}
              aria-pressed={tab === item.key}
              className={tab === item.key ? "active" : ""}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              {item.key === "changes" && project.changes.length > 0 && (
                <span>{project.changes.length}</span>
              )}
            </button>
          ))}
        </div>
        <div className="sp-detail-body">
          {tab === "agreement" && (
            <>
              <div className="sp-agreement-top">
                <div>
                  <p className="sp-overline">
                    Original agreement
                  </p>
                  <h3>Scope of work</h3>
                </div>
                <div>
                  <strong>{formatMoney(project.baseAmount)}</strong>
                  <span>{renovation ? "SGD · installation stage" : "SGD · fixed price"}</span>
                </div>
              </div>
              <p className="sp-description">{project.description}</p>
              <h4 className="sp-subheading">Deliverables</h4>
              <ul className="sp-deliverables">
                {project.deliverables.map((item, index) => (
                  <li key={index}>
                    <Check size={16} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="sp-agreement-terms">
                <div>
                  <span>{renovation ? "Scope basis" : "Revision allowance"}</span>
                  <strong>
                    {renovation
                      ? "Agreed installation deliverables"
                      : <>{project.includedRevisions} round{project.includedRevisions === 1 ? "" : "s"}</>}
                  </strong>
                </div>
                <div>
                  <span>{renovation ? "New additions" : "Additional work"}</span>
                  <strong>Quoted and approved separately</strong>
                </div>
              </div>
              <div className="sp-detail-note">
                <ShieldCheck size={17} />
                <p>
                  {renovation
                    ? "New additions to this installation stage require a separate quote. The homeowner reviews the price and any schedule impact before paying. Corrections to agreed work are reviewed against the original scope, not automatically treated as extras."
                    : "Changes to the deliverables or revision allowance require a separate quote. The client approves the new price before any additional payment."}
                </p>
              </div>
              <div className="sp-agreement-download">
                <Button
                  size="small"
                  onClick={() => exportRecord(project, "html")}
                >
                  <Download size={15} />
                  Download agreement
                </Button>
                <p>
                  One shared record of the scope, changes and recorded approvals
                  helps reduce arguments over extras.
                </p>
              </div>
              {project.basePayment ? (
                <div className="sp-payment-confirmation">
                  <CheckCircle2 size={19} />
                  <div>
                    <strong>
                      {project.basePayment.mode === "preview"
                        ? "Preview payment recorded"
                        : "Stripe test payment confirmed"}
                    </strong>
                    <p>
                      {formatMoney(project.basePayment.amount)}{" · "}
                      {formatDate(project.basePayment.paidAt, true)}
                      {" SGT"}
                      {project.basePayment.mode === "preview" &&
                        " · No money moved"}
                    </p>
                  </div>
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => setTab("changes")}
                  >
                    View changes
                  </Button>
                </div>
              ) : readonly ? (
                <div className="sp-approval">
                  <h4>
                    {project.scopeApprovedAt
                      ? "Agreement approved"
                      : "Review and approve"}
                  </h4>
                  {project.scopeApprovedAt ? (
                    <p>
                      Your agreement is saved. Continue to payment to get started.
                    </p>
                  ) : (
                    <label className="sp-checkbox-label">
                      <input
                        type="checkbox"
                        checked={acknowledged}
                        onChange={(event) =>
                          setAcknowledged(event.target.checked)
                        }
                      />
                      {renovation
                        ? "I agree to the listed installation-stage deliverables and "
                        : "I agree to the deliverables, revision allowance and "}
                      {formatMoney(project.baseAmount)} price.
                    </label>
                  )}
                  <Button
                    variant="primary"
                    disabled={
                      Boolean(workspace.busy) ||
                      (!acknowledged && !project.scopeApprovedAt)
                    }
                    loading={workspace.busy === "approve_scope"}
                    onClick={() => void approveBase()}
                  >
                    <CreditCard size={16} />
                    {project.scopeApprovedAt
                      ? "Continue to payment"
                      : "Approve and continue"}
                  </Button>
                </div>
              ) : (
                <div className="sp-project-actions">
                  <div>
                    <strong>
                      {project.scopeApprovedAt
                        ? "Ready for payment"
                        : renovation ? "Ready for homeowner approval" : "Ready for client approval"}
                    </strong>
                    <p>
                      {renovation ? project.scopeApprovedAt
                        ? "The homeowner has approved the installation-stage scope. Share the link to collect payment."
                        : "Send the homeowner a link to review this installation stage and pay." : project.scopeApprovedAt
                        ? "The client has approved the scope. Share the link to collect payment."
                        : "Send the client a link to review the agreement and pay."}
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    onClick={() => openDialog({ type: "share", project })}
                  >
                    <Link2 size={16} />
                    Share agreement
                  </Button>
                </div>
              )}
              {project.deliveryUrl && (
                <div className="sp-delivery-record">
                  <div>
                    <CheckCheck size={18} />
                    <strong>{renovation ? "Handover recorded" : "Delivery recorded"}</strong>
                  </div>
                  <a
                    className="sp-inline-link"
                    href={project.deliveryUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {renovation ? "Open handover record" : "Open delivered work"}
                  </a>
                </div>
              )}
            </>
          )}
          {tab === "changes" && (
            <>
              <div className="sp-section-heading">
                <div>
                  <h3>Change orders</h3>
                  <p>
                    Additional work with an agreed price and a separate payment.
                  </p>
                </div>
                {project.changes.length > 0 && (
                  <Badge>{project.changes.length} total</Badge>
                )}
              </div>
              {project.changes.map((change) => (
                <article className="sp-change-card" key={change.id}>
                  <div className="sp-change-summary">
                    <div>
                      <Badge
                        tone={
                          change.status === "paid"
                            ? "success"
                            : change.status === "approved"
                              ? "purple"
                              : "warning"
                        }
                      >
                        {change.status === "paid"
                          ? change.payment?.mode === "preview"
                            ? "Preview paid"
                            : "Test payment confirmed"
                          : change.status === "approved"
                            ? "Approved · payment due"
                            : "Needs approval"}
                      </Badge>
                      <h4>{change.title}</h4>
                      <p>{change.description}</p>
                    </div>
                    <strong>{formatMoney(change.amount)}</strong>
                  </div>
                  {change.scheduleImpact && <div className="sp-schedule-note">
                    <CalendarDays size={16} />
                    <div>
                      <strong>Schedule impact</strong>
                      <p>{change.scheduleImpact}</p>
                    </div>
                  </div>}
                  {change.status !== "paid" &&
                    (readonly ? (
                      <div className="sp-change-approval">
                        {change.status !== "approved" && (
                          <label className="sp-checkbox-label">
                            <input
                              type="checkbox"
                              checked={acknowledged}
                              onChange={(event) =>
                                setAcknowledged(event.target.checked)
                              }
                            />
                            I approve this additional work, the
                            {" "}
                            {formatMoney(change.amount)} price
                            {change.scheduleImpact ? ", and the schedule note above." : "."}
                          </label>
                        )}
                        <Button
                          variant="primary"
                          disabled={
                            Boolean(workspace.busy) ||
                            (!acknowledged && change.status !== "approved")
                          }
                          loading={workspace.busy === "approve_change"}
                          onClick={() => void approveChange(change)}
                        >
                          <CreditCard size={16} />
                          {change.status === "approved"
                            ? "Continue to payment"
                            : "Approve and continue"}
                        </Button>
                      </div>
                    ) : (
                      <div className="sp-change-footer">
                        <span>
                          {change.status === "approved"
                            ? renovation ? "The homeowner can continue to payment." : "The client can continue to payment."
                            : renovation
                              ? "Waiting for the homeowner to approve. No additional charge has been made."
                              : "Waiting for the client to approve. No additional charge has been made."}
                        </span>
                        <Button
                          size="small"
                          onClick={() => openDialog({ type: "share", project })}
                        >
                          <Link2 size={14} />
                          {renovation ? "Homeowner link" : "Client link"}
                        </Button>
                      </div>
                    ))}
                  {change.payment && (
                    <p className="sp-change-paid-at">
                      <Check size={14} />
                      Recorded{" "}
                      {formatDate(change.payment.paidAt, true)}
                      {" SGT"}
                      {change.payment.mode === "preview"
                        ? " · Simulated payment"
                        : ""}
                    </p>
                  )}
                </article>
              ))}
              {readonly && !project.changes.length && (
                <EmptyState
                  icon={<MessageSquare size={25} />}
                  title="No changes to approve"
                  description="Any extra work and its price will appear here before you are asked to pay."
                />
              )}
              {!readonly && (
                <RequestReview
                  key={`${project.id}:${project.scenario ?? "design"}`}
                  project={project}
                  workspace={workspace}
                  hasPending={Boolean(pending)}
                />
              )}
            </>
          )}
          {tab === "activity" && (
            <>
              <div className="sp-section-heading sp-record-heading">
                <div>
                  <h3>Project activity</h3>
                  <p>
                    A shared record of scope, cost, schedule and approval facts
                    that both sides can keep.
                  </p>
                </div>
                <div className="sp-record-actions">
                  <Button
                    size="small"
                    onClick={() => exportRecord(project, "html")}
                  >
                    <Download size={15} />
                    Download agreement
                  </Button>
                  {!readonly && (
                    <Button size="small" onClick={() => exportRecord(project)}>
                      <Download size={15} />
                      Export JSON
                    </Button>
                  )}
                </div>
              </div>
              <div className="sp-timeline">
                {[...project.timeline].reverse().map((event) => (
                  <div className="sp-timeline-item" key={event.id}>
                    <span
                      className={`sp-timeline-marker ${event.type === "payment" ? "paid" : ""}`}
                    >
                      {event.type === "payment" ? (
                        <CreditCard size={14} />
                      ) : event.type === "proposal" ? (
                        <Plus size={14} />
                      ) : (
                        <Check size={14} />
                      )}
                    </span>
                    <div>
                      <strong>{event.title}</strong>
                      <p>{event.description}</p>
                      <time dateTime={event.createdAt}>
                        {formatDate(event.createdAt, true)} SGT
                      </time>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
      <aside className="sp-project-inspector">
        <PaymentSummary project={project} />
        <section className="sp-panel sp-client-card">
          <h3>{readonly ? renovation ? "Your contractor" : "Your provider" : renovation ? "Homeowner" : "Client"}</h3>
          <div className="sp-contact">
            <span className="sp-avatar">
              {(readonly ? project.freelancerName : project.clientName)
                .split(" ")
                .map((value) => value[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>
                {readonly ? project.freelancerName : project.clientName}
              </strong>
              <span>{readonly ? renovation ? "Contractor" : "Project owner" : renovation ? "Homeowner" : "Project client"}</span>
            </div>
          </div>
          <div className="sp-client-card-footer">
            <span>
              {project.paymentMode === "preview"
                ? "Preview project"
                : "Stripe sandbox project"}
            </span>
            <span>SGD</span>
          </div>
          {!readonly && (
            <Button
              size="small"
              onClick={() => openDialog({ type: "share", project })}
            >
              <Link2 size={14} />
              {renovation ? "Share homeowner link" : "Share client link"}
            </Button>
          )}
        </section>
        <section className="sp-panel sp-project-tools">
          <h3>Project tools</h3>
          <Button
            variant="ghost"
            onClick={() => void workspace.refresh()}
            disabled={workspace.refreshing || Boolean(workspace.busy)}
          >
            <RefreshCw
              size={16}
              className={workspace.refreshing ? "sp-spin" : ""}
            />
            Refresh project
          </Button>
          <Button
            variant="ghost"
            onClick={() => exportRecord(project, "html")}
          >
            <Download size={16} />
            Download agreement
          </Button>
          {!readonly && (
            <>
              <Button variant="ghost" onClick={() => exportRecord(project)}>
                <Download size={16} />
                Export record
              </Button>
              <Button
                variant="ghost"
                disabled={!project.basePayment}
                onClick={() => openDialog({ type: "delivery", project })}
              >
                <Link2 size={16} />
                {renovation ? "Record handover" : "Record delivery"}
              </Button>
            </>
          )}
          {project.deliveryUrl && (
            <a
              className="sp-button ghost"
              href={project.deliveryUrl}
              target="_blank"
              rel="noreferrer"
            >
              {renovation ? "Open handover" : "Open delivery"}
            </a>
          )}
        </section>
        <p className="sp-inspector-note">
          Records update automatically while this page is open. Payments and client links
          remain specific to this project.
        </p>
      </aside>
    </div>
  );
}

function PaymentSummary({ project }: { project: Project; }) {
  const paid = projectPayments(project);
  const total = paid.reduce((sum, payment) => sum + payment.amount, 0);
  const fee = paid.reduce((sum, payment) => sum + payment.fee, 0);
  const pending = unpaidChange(project);
  return (
    <section className="sp-panel sp-money-breakdown">
      <h3>Payment summary</h3>
      <div className="sp-money-total">
        <strong>{formatMoney(total)}</strong>
        <span>
          {project.paymentMode === "preview"
            ? "Simulated payments recorded"
            : "Stripe test payments confirmed"}
        </span>
      </div>
      <div className="sp-money-row">
        <span>Original agreement</span>
        <strong>{formatMoney(project.basePayment?.amount ?? 0)}</strong>
      </div>
      <div className="sp-money-row">
        <span>Paid changes</span>
        <strong>
          {formatMoney(total - (project.basePayment?.amount ?? 0))}
        </strong>
      </div>
      <div className="sp-money-row">
        <span>Platform fee · 5%</span>
        <strong>− {formatMoney(fee)}</strong>
      </div>
      <div className="sp-money-row total">
        <span>{project.scenario === "renovation" ? "Contractor allocation" : "Provider allocation"}</span>
        <strong>{formatMoney(total - fee)}</strong>
      </div>
      {pending && (
        <div className="sp-money-row sp-money-pending">
          <span>Pending change</span>
          <strong>{formatMoney(pending.amount)}</strong>
        </div>
      )}
      <p>
        Allocations are before processing and Connect costs.
        {" "}
        {project.paymentMode === "preview"
          ? "No funds move in preview mode."
          : "Bank payouts follow the connected account’s Stripe payout schedule."}
      </p>
    </section>
  );
}

function RequestReview({
  project,
  workspace,
  hasPending,
}: {
  project: Project;
  workspace: WorkspaceController;
  hasPending: boolean;
}) {
  const renovation = project.scenario === "renovation";
  const [request, setRequest] = useState(
    project.analysis?.request ?? (renovation ? renovationRequest : sampleRequest),
  );
  const [quoteDraft, setQuoteDraft] = useState<{
    projectId: string;
    request: string;
    title?: string;
    price?: string;
    scheduleImpact?: string;
  } | null>(null);
  const [validation, setValidation] = useState("");
  const id = useId();
  const analysis = project.analysis;
  const current = Boolean(
    analysis && analysis.request.trim() === request.trim(),
  );
  const currentDraft =
    quoteDraft?.projectId === project.id && quoteDraft.request === request.trim()
      ? quoteDraft
      : null;
  const title = currentDraft?.title ?? analysis?.suggestedTitle ?? "";
  const price =
    currentDraft?.price ??
    (renovation ? "300" : String((analysis?.suggestedAmount ?? 5000) / 100));
  const scheduleImpact =
    currentDraft?.scheduleImpact ?? (renovation ? renovationSchedule : "");
  const updateQuoteDraft = (patch: {
    title?: string;
    price?: string;
    scheduleImpact?: string;
  }) =>
    setQuoteDraft((previous) => ({
      ...(previous?.projectId === project.id && previous.request === request.trim()
        ? previous
        : {}),
      projectId: project.id,
      request: request.trim(),
      ...patch,
    }));
  const setTitle = (value: string) => updateQuoteDraft({ title: value });
  const setPrice = (value: string) => updateQuoteDraft({ price: value });
  async function review() {
    setValidation("");
    if (request.trim().length < 10) {
      setValidation("Add a request with at least 10 characters.");
      return;
    }
    await workspace.mutate(project.id, {
      action: "analyze",
      request: request.trim(),
    });
  }
  async function quote() {
    setValidation("");
    const cents = Math.round(Number(price) * 100);
    if (!current) {
      setValidation("Review the current request before creating a quote.");
      return;
    }
    if (!title.trim()) {
      setValidation("Give the change order a title.");
      return;
    }
    if (
      !Number.isSafeInteger(cents) ||
      cents < 100 ||
      cents > 1000000 ||
      Math.abs(Number(price) * 100 - cents) > 0.000001
    ) {
      setValidation(
        "Enter a price from S$1 to S$10,000, with no more than two decimal places.",
      );
      return;
    }
    const result = await workspace.mutate(project.id, {
      action: "propose_change",
      title: title.trim(),
      amount: cents,
      description: request.trim(),
      scheduleImpact: scheduleImpact.trim(),
    });
    if (result)
      workspace.notify(
        renovation
          ? "Change order created. Share the homeowner link for approval."
          : "Change order created. Share the client link for approval.",
      );
  }
  return (
    <section className="sp-request-box">
      <div className="sp-section-heading">
        <div>
          <h3>Review a new request</h3>
          <p>
            {renovation
              ? "Compare the homeowner’s request with the agreed installation-stage scope."
              : "Compare the client’s message with the work they have already purchased."}
          </p>
        </div>
        <Badge>
          {workspace.config.aiReady ? "AI available" : "Rules review"}
        </Badge>
      </div>
      {!project.basePayment && (
        <div className="sp-callout">
          <FileText size={18} />
          <p>
            Collect payment for the original agreement before quoting additional work.
          </p>
        </div>
      )}
      {hasPending && (
        <div className="sp-callout">
          <MessageSquare size={18} />
          <p>
            Complete the current change order before proposing another. You can still review a
            new request.
          </p>
        </div>
      )}
      <label className="sp-field" htmlFor={`${id}-request`}>
        {renovation ? "Homeowner message" : "Client message"}
        <span className="sp-field-hint">
          The sample is editable. Paste your own request to try it.
        </span>
      </label>
      <textarea
        id={`${id}-request`}
        className="sp-textarea"
        value={request}
        onChange={(event) => {
          setRequest(event.target.value);
          setValidation("");
        }}
        maxLength={3000}
        rows={4}
      />
      <div className="sp-review-actions">
        <span>{request.length.toLocaleString()} / 3,000</span>
        <Button
          variant="primary"
          disabled={
            !project.basePayment ||
            request.trim().length < 10 ||
            Boolean(workspace.busy)
          }
          loading={workspace.busy === "analyze"}
          onClick={() => void review()}
        >
          Review against scope
        </Button>
      </div>
      {analysis && !current && (
        <p className="sp-field-hint sp-stale-note">
          The message has changed. Review it again before using the previous recommendation.
        </p>
      )}
      {analysis && current && (
        <div className="sp-analysis">
          <div className="sp-analysis-header">
            <span className="sp-analysis-symbol">
              <FileText size={18} />
            </span>
            <div>
              <h4>{analysis.headline}</h4>
              <span>
                {analysis.engine === "ai"
                  ? "AI-assisted review"
                  : "Rules review"}{" "}
                · {renovation ? "Contractor" : "Provider"} review required
              </span>
            </div>
            <Badge
              tone={
                analysis.classification === "extra_work"
                  ? "warning"
                  : analysis.classification === "included"
                    ? "success"
                    : "neutral"
              }
            >
              {analysis.classification === "extra_work"
                ? "Additional work"
                : analysis.classification === "included"
                  ? "Within scope"
                  : "Needs clarification"}
            </Badge>
          </div>
          <p>{analysis.reasoning}</p>
          <div className="sp-response-draft">
            <div>
              <h4>Suggested reply</h4>
              <Button
                size="small"
                variant="ghost"
                onClick={() =>
                  void workspace.copy(
                    analysis.draftResponse,
                    "Reply copied. Review it before sending.",
                  )
                }
              >
                <Copy size={14} />
                Copy
              </Button>
            </div>
            <p>{analysis.draftResponse}</p>
          </div>
          {analysis.classification !== "included" && !hasPending && (
            <div className="sp-quote-form">
              <div className="sp-field-row">
                <label className="sp-field">
                  Change title
                  <input
                    className="sp-input"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={140}
                  />
                </label>
                <label className="sp-field sp-price-field">
                  Price (SGD)
                  <div className="sp-input-with-affix">
                    <span>S$</span>
                    <input
                      aria-label="Change price in SGD"
                      type="number"
                      min="1"
                      max="10000"
                      step="0.01"
                      value={price}
                      onChange={(event) => setPrice(event.target.value)}
                    />
                  </div>
                </label>
              </div>
              <label className="sp-field sp-schedule-field">
                Schedule impact (optional)
                <textarea
                  className="sp-textarea"
                  rows={2}
                  value={scheduleImpact}
                  maxLength={300}
                  onChange={event => updateQuoteDraft({ scheduleImpact: event.target.value })}
                />
                <span className="sp-field-hint">
                  Describe any added working days or date still to be agreed. The client sees this note
                  before approval.
                </span>
              </label>
              <p className="sp-field-hint">
                {renovation
                  ? "The S$300 amount and timing are editable fictional examples, not estimates. You set the quote; the homeowner must approve before payment."
                  : "You set the price. Creating a quote does not charge the client."}
              </p>
              <Button
                variant="primary"
                disabled={Boolean(workspace.busy)}
                loading={workspace.busy === "propose_change"}
                onClick={() => void quote()}
              >
                <Plus size={16} />
                Create change order
              </Button>
            </div>
          )}
        </div>
      )}
      {validation && (
        <p className="sp-field-error" role="alert">
          {validation}
        </p>
      )}
    </section>
  );
}
