"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  CircleHelp,
  CreditCard,
  Download,
  FileText,
  FolderOpen,
  Home,
  Link2,
  Menu,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useWorkspace, type WorkspaceController } from "@/hooks/use-workspace";
import type { Project } from "@/lib/scopepay-types";
import {
  formatDate,
  formatMoney,
  matchesProject,
  paymentRows,
  paymentsCsv,
  agreementRecordHtml,
  projectPayments,
  projectStatus,
  summarize,
  unpaidChange,
  type WorkspaceView,
} from "@/lib/workspace-model";
import { Badge, Button, EmptyState, ErrorBanner, Logo, Toast } from "./ui";
import { WorkspaceDialogs, type DialogState } from "./dialogs";
import { ProjectDetail, type DetailTab } from "./project-detail";
import { PaymentChart } from "./payment-chart";

const navigation = [
  { key: "overview", title: "Overview", icon: Home },
  { key: "projects", title: "Projects", icon: FolderOpen },
  { key: "requests", title: "Change orders", icon: MessageSquare },
  { key: "payments", title: "Payments", icon: CreditCard },
] as const;
const titles: Record<WorkspaceView, string> = {
  overview: "Overview",
  projects: "Projects",
  requests: "Change orders",
  payments: "Payments",
  settings: "Settings",
  project: "Projects",
};

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Workspace() {
  const workspace = useWorkspace();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("updated");
  const [mobileNav, setMobileNav] = useState(false);
  const [startTab, setStartTab] = useState<DetailTab>("agreement");
  const searchRef = useRef<HTMLInputElement>(null);
  const projects = useMemo(
    () =>
      workspace.projects.filter(
        (project) => project.paymentMode === workspace.mode,
      ),
    [workspace.projects, workspace.mode],
  );
  const stats = useMemo(() => summarize(projects), [projects]);
  const visibleProjects = useMemo(
    () =>
      projects
        .filter(
          (project) =>
            matchesProject(project, search) &&
            (filter === "all" || projectStatus(project).key === filter),
        )
        .sort((a, b) =>
          sort === "name"
            ? a.title.localeCompare(b.title)
            : sort === "amount"
              ? b.baseAmount - a.baseAmount
              : b.updatedAt.localeCompare(a.updatedAt),
        ),
    [projects, search, filter, sort],
  );
  const busy = Boolean(workspace.busy);
  const pendingChanges = projects
    .flatMap((project) => project.changes)
    .filter((change) => change.status !== "paid").length;

  function go(view: WorkspaceView) {
    if (busy) return;
    workspace.navigate(view);
    setSearch("");
    setFilter("all");
    setMobileNav(false);
  }
  function openProject(project: Project, tab: DetailTab = "agreement") {
    if (busy) return;
    setStartTab(tab);
    workspace.navigate("project", project.id);
    setMobileNav(false);
  }
  function openDialog(next: DialogState) {
    if (busy) return;
    workspace.setError("");
    setDialog(next);
  }
  function closeDialog() {
    if (!busy) {
      setDialog(null);
      workspace.setError("");
    }
  }
  function exportRecord(project: Project, format: "json" | "html" = "json") {
    if (format === "html") {
      download(
        `scopepay-${project.id}-agreement.html`,
        agreementRecordHtml(project),
        "text/html;charset=utf-8",
      );
      workspace.notify("Readable agreement record downloaded.");
      return;
    }
    const record = { ...project };
    delete record.buyerToken;
    download(
      `scopepay-${project.id}.json`,
      JSON.stringify(
        {
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          project: record,
          note: "Preview payments are simulations. Fee allocations exclude processing and Connect costs. Records do not guarantee dispute outcomes.",
        },
        null,
        2,
      ),
      "application/json",
    );
    workspace.notify("Project record exported.");
  }
  function exportPayments() {
    download(
      `scopepay-${workspace.mode}-payments.csv`,
      paymentsCsv(projects),
      "text/csv;charset=utf-8",
    );
    workspace.notify("Payment report exported.");
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !workspace.clientView &&
        !dialog
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") setMobileNav(false);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [dialog, workspace.clientView]);

  if (workspace.loading) {
    return (
      <div className="sp-buyer-page">
        <header className="sp-buyer-header">
          <Logo />
        </header>
        <main className="sp-buyer-shell">
          <WorkspaceSkeleton />
        </main>
      </div>
    );
  }

  if (workspace.clientView || workspace.clientOnly)
    return (
      <>
        <ClientWorkspace
          workspace={workspace}
          openDialog={openDialog}
          exportRecord={exportRecord}
        />
        <WorkspaceDialogs
          state={dialog}
          workspace={workspace}
          close={closeDialog}
        />
        {workspace.toast && <Toast message={workspace.toast} />}
      </>
    );

  const projectView = workspace.view === "project";
  return (
    <div className="sp-app">
      {mobileNav && (
        <button
          className="sp-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside className={`sp-sidebar ${mobileNav ? "open" : ""}`}>
        <a
          href={workspace.origin || "/"}
          aria-label="ScopePay home"
          className="sp-brand-link"
        >
          <Logo />
        </a>
        <div className="sp-workspace">
          <span className="sp-workspace-icon">S</span>
          <div>
            <strong>Project workspace</strong>
            <span>Singapore · SGD</span>
          </div>
        </div>
        <div className="sp-nav-group">
          <p className="sp-nav-label">Workspace</p>
          <nav aria-label="Workspace navigation">
            {navigation.map((item) => (
              <button
                key={item.key}
                className={`sp-nav-item ${workspace.view === item.key || (projectView && item.key === "projects") ? "active" : ""}`}
                aria-current={workspace.view === item.key ? "page" : undefined}
                disabled={busy}
                onClick={() => go(item.key)}
              >
                <item.icon size={18} />
                <span>{item.title}</span>
                {item.key === "requests" && pendingChanges > 0 && (
                  <span className="sp-nav-count">{pendingChanges}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="sp-sidebar-footer">
          <button
            className={`sp-nav-item ${workspace.view === "settings" ? "active" : ""}`}
            disabled={busy}
            onClick={() => go("settings")}
          >
            <Settings size={18} />
            <span>Settings</span>
          </button>
          <button
            className="sp-nav-item"
            onClick={() => openDialog({ type: "help" })}
          >
            <CircleHelp size={18} />
            <span>Demo guide</span>
          </button>
          <div className="sp-user">
            <span className="sp-avatar">DW</span>
            <div>
              <strong>Demo workspace</strong>
              <span>Private to this browser</span>
            </div>
          </div>
        </div>
      </aside>
      <div className="sp-main">
        <header className="sp-topbar">
          <div className="sp-breadcrumb">
            <Button
              variant="ghost"
              className="icon-only sp-mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobileNav(true)}
            >
              <Menu size={20} />
            </Button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{titles[workspace.view]}</strong>
            {projectView && workspace.project && (
              <>
                <ChevronRight size={13} />
                <span className="sp-breadcrumb-project">
                  {workspace.project.title}
                </span>
              </>
            )}
          </div>
          <div className="sp-topbar-actions">
            <label className="sp-global-search">
              <Search size={16} />
              <input
                ref={searchRef}
                aria-label="Search projects and clients"
                placeholder="Search projects…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  if (workspace.view !== "projects")
                    workspace.navigate("projects");
                  setFilter("all");
                }}
              />
              <kbd className="sp-search-shortcut">Ctrl K</kbd>
            </label>
            <Button
              variant="ghost"
              className="icon-only"
              aria-label="Open demo guide"
              onClick={() => openDialog({ type: "help" })}
            >
              <CircleHelp size={19} />
            </Button>
          </div>
        </header>
        <div
          className={`sp-mode-banner ${workspace.mode === "stripe" ? "stripe" : ""}`}
        >
          <span>
            {workspace.mode === "preview"
              ? "Preview workspace"
              : "Stripe sandbox"}
          </span>
          <p>
            {workspace.mode === "preview"
              ? "Payments are simulated. No money moves."
              : "Test payments only. No real money moves."}
          </p>
          <label>
            <span className="sp-sr-only">Workspace data mode</span>
            <select
              className="sp-mode-select"
              value={workspace.mode}
              disabled={busy}
              onChange={(event) => {
                workspace.setMode(event.target.value as "preview" | "stripe");
                go("overview");
              }}
            >
              <option value="preview">Preview data</option>
              <option
                value="stripe"
                disabled={
                  !workspace.config.stripeReady &&
                  !workspace.projects.some(
                    (project) => project.paymentMode === "stripe",
                  )
                }
              >
                Stripe test data
              </option>
            </select>
          </label>
        </div>
        <main className="sp-page" id="main-content">
          <div
            className={`sp-page-heading ${
              workspace.view === "payments" || workspace.view === "requests"
                ? "sp-page-heading-exports"
                : ""
            }`}
          >
            <div>
              {projectView && (
                <button className="sp-back-link" onClick={() => go("projects")}>
                  All projects
                </button>
              )}
              <h1>
                {projectView
                  ? (workspace.project?.title ?? "Project")
                  : titles[workspace.view]}
              </h1>
              <p>
                {projectView
                  ? "Manage the agreement, additional work and payment record."
                  : workspace.view === "overview"
                    ? "Get extra work approved and paid before it starts. Keep the price, schedule and shared record together."
                    : workspace.view === "projects"
                      ? "Keep the work, the agreement and the payment together."
                      : workspace.view === "requests"
                        ? "Additional work, with a clear price and client approval."
                        : workspace.view === "payments"
                          ? "Recorded payments and fee allocations, with references for review."
                          : "Manage payments, scope review and workspace preferences."}
              </p>
              {!projectView && workspace.view === "overview" && (
                <a
                  className="sp-button small"
                  href="/pitch/index.html"
                  style={{ marginTop: 12, whiteSpace: "normal" }}
                >
                  <Play size={14} aria-hidden="true" />
                  Watch the 2-minute pitch
                </a>
              )}
            </div>
            <div className="sp-page-heading-actions">
              <Button
                className="sp-refresh-button"
                aria-label="Refresh workspace"
                onClick={() => void workspace.refresh()}
                disabled={workspace.refreshing || busy}
              >
                <RefreshCw
                  size={16}
                  className={workspace.refreshing ? "sp-spin" : ""}
                />
                <span>Refresh</span>
              </Button>
              {(workspace.view === "payments" ||
                workspace.view === "requests") && (
                  <Button onClick={() => openDialog({ type: "accounting" })}>
                    <Download size={16} />
                    Accounting exports
                  </Button>
                )}
              {projectView && workspace.project ? (
                <>
                  <Button
                    onClick={() => {
                      workspace.setClientView(true);
                    }}
                    disabled={busy}
                  >
                    Client preview
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() =>
                      openDialog({ type: "share", project: workspace.project! })
                    }
                  >
                    <Link2 size={16} />
                    Share
                  </Button>
                </>
              ) : workspace.view === "payments" ? (
                <Button onClick={exportPayments} disabled={!stats.count}>
                  <Download size={16} />
                  Export CSV
                </Button>
              ) : (
                workspace.view !== "settings" && (
                  <Button
                    variant="primary"
                    onClick={() => openDialog({ type: "new" })}
                  >
                    <Plus size={16} />
                    New project
                  </Button>
                )
              )}
            </div>
          </div>
          {workspace.error && !dialog && (
            <ErrorBanner
              message={workspace.error}
              dismiss={() => workspace.setError("")}
              retry={() => void workspace.refresh()}
            />
          )}
          {workspace.loading ? (
            <WorkspaceSkeleton />
          ) : (
            <>
              {workspace.view === "overview" && (
                <Overview
                  projects={projects}
                  workspace={workspace}
                  openProject={openProject}
                  create={() => openDialog({ type: "new" })}
                />
              )}
              {workspace.view === "projects" && (
                <section className="sp-panel">
                  <div className="sp-panel-toolbar">
                    <div
                      className="sp-filter-tabs"
                      aria-label="Filter projects"
                    >
                      {[
                        { key: "all", label: "All projects" },
                        { key: "approval", label: "Needs approval" },
                        { key: "payment", label: "Payment due" },
                        { key: "active", label: "In progress" },
                        { key: "delivered", label: "Delivered" },
                      ].map((item) => (
                        <button
                          key={item.key}
                          className={filter === item.key ? "active" : ""}
                          aria-pressed={filter === item.key}
                          onClick={() => setFilter(item.key)}
                        >
                          {item.label}
                          <span>
                            {
                              projects.filter(
                                (project) =>
                                  item.key === "all" ||
                                  projectStatus(project).key === item.key,
                              ).length
                            }
                          </span>
                        </button>
                      ))}
                    </div>
                    <label className="sp-sort-select">
                      <SlidersHorizontal size={14} />
                      <span className="sp-sr-only">Sort projects</span>
                      <select
                        value={sort}
                        onChange={(event) => setSort(event.target.value)}
                      >
                        <option value="updated">Last updated</option>
                        <option value="name">Project name</option>
                        <option value="amount">Package price</option>
                      </select>
                    </label>
                  </div>
                  {search && (
                    <div className="sp-search-results">
                      <span>Results for “{search}”</span>
                      <button onClick={() => setSearch("")}>
                        Clear search
                        <X size={13} />
                      </button>
                    </div>
                  )}
                  <ProjectTable
                    projects={visibleProjects}
                    openProject={openProject}
                    disabled={busy}
                    emptyAction={
                      <Button
                        onClick={() => {
                          setSearch("");
                          setFilter("all");
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                    emptyDescription={
                      search || filter !== "all"
                        ? "Try a different search or filter."
                        : "Create a project to define the work and collect your first payment."
                    }
                  />
                </section>
              )}
              {workspace.view === "requests" && (
                <ChangeOrders projects={projects} openProject={openProject} />
              )}
              {workspace.view === "payments" && (
                <Payments
                  projects={projects}
                  mode={workspace.mode}
                  openProject={openProject}
                />
              )}
              {workspace.view === "settings" && (
                <WorkspaceSettings workspace={workspace} />
              )}
              {projectView &&
                (workspace.project ? (
                  <ProjectDetail
                    key={workspace.project.id}
                    project={workspace.project}
                    workspace={workspace}
                    openDialog={openDialog}
                    exportRecord={exportRecord}
                    startTab={startTab}
                  />
                ) : (
                  <EmptyState
                    icon={<FolderOpen size={26} />}
                    title="Project not available"
                    description="This project may have changed or this browser may not have access."
                    action={
                      <Button onClick={() => void workspace.retry()}>
                        Try again
                      </Button>
                    }
                  />
                ))}
            </>
          )}
          <footer className="sp-footer">
            <span>
              ScopePay<span>·</span>SGD amounts · Singapore time
            </span>
            <span>
              {workspace.checkedAt
                ? `Updated ${new Intl.DateTimeFormat("en-SG", { timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit" }).format(workspace.checkedAt)}`
                : ""}
            </span>
          </footer>
        </main>
      </div>
      <WorkspaceDialogs
        state={dialog}
        workspace={workspace}
        close={closeDialog}
      />
      {workspace.toast && <Toast message={workspace.toast} />}
    </div>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="sp-loading" role="status" aria-label="Loading workspace">
      <div className="sp-skeleton sp-skeleton-metrics" />
      <div className="sp-skeleton sp-skeleton-chart" />
      <div className="sp-skeleton sp-skeleton-table" />
      <span className="sp-sr-only">Loading your workspace…</span>
    </div>
  );
}

function Metrics({ projects }: { projects: Project[] }) {
  const summary = summarize(projects);
  return (
    <section className="sp-metrics" aria-label="Payment totals">
      {[
        {
          label: "Payment volume",
          value: formatMoney(summary.volume),
          note: `${summary.count} recorded payment${summary.count === 1 ? "" : "s"}`,
        },
        {
          label: "Extra work billed",
          value: formatMoney(summary.extra),
          note: "Paid change orders",
        },
        {
          label: "Provider allocation",
          value: formatMoney(summary.allocated),
          note: "After 5% platform fee",
        },
        {
          label: "Awaiting approval",
          value: String(summary.pending),
          note: "Agreements and change orders",
        },
      ].map((metric) => (
        <div className="sp-metric" key={metric.label}>
          <span>{metric.label}</span>
          <strong>{metric.value}</strong>
          <small>{metric.note}</small>
        </div>
      ))}
    </section>
  );
}

function Overview({
  projects,
  workspace,
  openProject,
  create,
}: {
  projects: Project[];
  workspace: WorkspaceController;
  openProject: (project: Project, tab?: DetailTab) => void;
  create: () => void;
}) {
  const summary = summarize(projects);
  const ordered = [...projects].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const nextProject =
    ordered.find((project) => unpaidChange(project) || !project.basePayment) ??
    ordered[0];
  const attention = ordered
    .filter((project) =>
      ["approval", "payment"].includes(projectStatus(project).key),
    )
    .slice(0, 3);
  const recentActivity = projects
    .flatMap((project) => project.timeline.map((event) => ({ project, event })))
    .sort((a, b) => b.event.createdAt.localeCompare(a.event.createdAt))
    .slice(0, 4);
  return (
    <>
      <Metrics projects={projects} />
      <div className="sp-overview-grid">
        <section className="sp-panel sp-chart-panel">
          <div className="sp-section-heading">
            <div>
              <h2>Payment activity</h2>
              <p>
                {workspace.mode === "preview"
                  ? "Simulated payment volume"
                  : "Confirmed Stripe test volume"}
              </p>
            </div>
            <span className="sp-chart-period">Last 7 days · SGD</span>
          </div>
          <PaymentChart projects={projects} />
        </section>
        <section className="sp-panel sp-next-actions">
          <div className="sp-section-heading">
            <h2>{summary.count ? "Next actions" : "Your first project"}</h2>
            <Badge>
              {workspace.mode === "preview" ? "Preview" : "Test mode"}
            </Badge>
          </div>
          <p className="sp-description">
            {summary.count
              ? "Keep approvals and payments moving."
              : "Agree on the scope, then approve and pay for each addition separately."}
          </p>
          {summary.count > 0 ? (
            <div className="sp-next-action-list">
              {attention.length ? (
                attention.map((project) => {
                  const change = unpaidChange(project);
                  const label =
                    change?.status === "proposed"
                      ? "Change order needs approval"
                      : change?.status === "approved"
                        ? "Change payment due"
                        : project.scopeApprovedAt
                          ? "Original payment due"
                          : "Agreement needs approval";
                  return (
                    <button
                      className="sp-next-action"
                      key={project.id}
                      onClick={() =>
                        openProject(project, change ? "changes" : "agreement")
                      }
                    >
                      <span className="sp-next-action-icon">
                        {change ? (
                          <MessageSquare size={16} />
                        ) : (
                          <FileText size={16} />
                        )}
                      </span>
                      <span>
                        <strong>{project.title}</strong>
                        <small>{label}</small>
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="sp-next-action-clear">
                  <Check size={20} />
                  <strong>All approvals are up to date</strong>
                  <p>Open a project to review activity or record delivery.</p>
                </div>
              )}
            </div>
          ) : (
            <div className="sp-progress-list">
              {[
                {
                  complete: projects.length > 0,
                  title: "Create an agreement",
                  note: "Define the deliverables and price.",
                },
                {
                  complete: summary.count > 0,
                  title: "Collect the first payment",
                  note: "Client approval comes first.",
                },
                {
                  complete: summary.extra > 0,
                  title: "Get paid for extra work",
                  note: "Quote, approve and pay separately.",
                },
              ].map((step, index, steps) => (
                <div
                  className={`sp-progress-item ${step.complete ? "complete" : index === steps.findIndex((item) => !item.complete) ? "current" : ""}`}
                  key={step.title}
                >
                  <span>{step.complete ? <Check size={13} /> : <span />}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.note}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          {nextProject ? (
            <Button
              variant="primary"
              onClick={() =>
                openProject(
                  nextProject,
                  unpaidChange(nextProject) ? "changes" : "agreement",
                )
              }
            >
              Open project
            </Button>
          ) : (
            <Button variant="primary" onClick={create}>
              <Plus size={16} />
              Create project
            </Button>
          )}
        </section>
      </div>
      <section className="sp-panel sp-recent-projects">
        <div className="sp-section-heading">
          <div>
            <h2>Recent projects</h2>
            <p>Latest work in this workspace</p>
          </div>
          <Button
            size="small"
            variant="ghost"
            onClick={() => workspace.navigate("projects")}
          >
            View all projects
          </Button>
        </div>
        <ProjectTable
          projects={ordered.slice(0, 5)}
          openProject={openProject}
          disabled={Boolean(workspace.busy)}
          emptyAction={
            <Button variant="primary" onClick={create}>
              Create project
            </Button>
          }
        />
      </section>
      {recentActivity.length > 0 && (
        <section className="sp-panel sp-recent-activity">
          <div className="sp-section-heading">
            <h2>Recent activity</h2>
            <span>Across your projects</span>
          </div>
          <div className="sp-activity-list">
            {recentActivity.map(({ project, event }) => (
              <div className="sp-activity-item" key={event.id}>
                <span
                  className={`sp-activity-icon ${event.type === "payment" ? "paid" : ""}`}
                >
                  {event.type === "payment" ? (
                    <CreditCard size={16} />
                  ) : (
                    <FileText size={16} />
                  )}
                </span>
                <div>
                  <strong>{event.title}</strong>
                  <button onClick={() => openProject(project, "activity")}>
                    {project.title}
                  </button>
                </div>
                <time dateTime={event.createdAt}>
                  {formatDate(event.createdAt, true)}
                </time>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ProjectTable({
  projects,
  openProject,
  disabled = false,
  emptyAction,
  emptyDescription = "Create a project to define the work and collect your first payment.",
}: {
  projects: Project[];
  openProject: (project: Project) => void;
  disabled?: boolean;
  emptyAction?: ReactNode;
  emptyDescription?: string;
}) {
  if (!projects.length)
    return (
      <EmptyState
        icon={<FolderOpen size={26} />}
        title="No projects to show"
        description={emptyDescription}
        action={emptyAction}
      />
    );
  return (
    <div className="sp-table-wrap">
      <table className="sp-table">
        <thead>
          <tr>
            <th>Project</th>
            <th>Client</th>
            <th>Status</th>
            <th className="sp-number">Collected</th>
            <th>Updated</th>
            <th>
              <span className="sp-sr-only">Open project</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {projects.map((project) => {
            const status = projectStatus(project);
            const total = projectPayments(project).reduce(
              (sum, payment) => sum + payment.amount,
              0,
            );
            return (
              <tr key={project.id}>
                <td>
                  <button
                    disabled={disabled}
                    className="sp-project-name"
                    onClick={() => openProject(project)}
                  >
                    <span className="sp-project-icon">
                      <FileText size={17} />
                    </span>
                    <span>
                      <strong>{project.title}</strong>
                      <small>Package {formatMoney(project.baseAmount)}</small>
                    </span>
                  </button>
                </td>
                <td>
                  <span className="sp-client-name">{project.clientName}</span>
                </td>
                <td>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </td>
                <td className="sp-number">
                  <strong>{formatMoney(total)}</strong>
                </td>
                <td>
                  <time dateTime={project.updatedAt}>
                    {formatDate(project.updatedAt)}
                  </time>
                </td>
                <td>
                  <Button
                    size="small"
                    variant="ghost"
                    className="icon-only"
                    aria-label={`Open ${project.title}`}
                    disabled={disabled}
                    onClick={() => openProject(project)}
                  >
                    <FileText size={16} />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ChangeOrders({
  projects,
  openProject,
}: {
  projects: Project[];
  openProject: (project: Project, tab?: DetailTab) => void;
}) {
  const [filter, setFilter] = useState("all");
  const all = projects
    .flatMap((project) =>
      project.changes.map((change) => ({ project, change })),
    )
    .sort((a, b) => b.change.createdAt.localeCompare(a.change.createdAt));
  const rows = all.filter(
    (row) => filter === "all" || row.change.status === filter,
  );
  return (
    <section className="sp-panel">
      <div className="sp-panel-toolbar">
        <div className="sp-filter-tabs" aria-label="Filter change orders">
          {[
            { key: "all", label: "All orders" },
            { key: "proposed", label: "Needs approval" },
            { key: "approved", label: "Payment due" },
            { key: "paid", label: "Paid" },
          ].map((item) => (
            <button
              key={item.key}
              aria-pressed={filter === item.key}
              className={filter === item.key ? "active" : ""}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
              <span>
                {
                  all.filter(
                    (row) =>
                      item.key === "all" || row.change.status === item.key,
                  ).length
                }
              </span>
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div className="sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Change order</th>
                <th>Client</th>
                <th>Status</th>
                <th className="sp-number">Amount</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ project, change }) => (
                <tr key={change.id}>
                  <td>
                    <button
                      className="sp-table-link"
                      onClick={() => openProject(project, "changes")}
                    >
                      <strong>{change.title}</strong>
                      <small>{project.title}</small>
                    </button>
                  </td>
                  <td>{project.clientName}</td>
                  <td>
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
                        ? "Paid"
                        : change.status === "approved"
                          ? "Payment due"
                          : "Needs approval"}
                    </Badge>
                  </td>
                  <td className="sp-number">
                    <strong>{formatMoney(change.amount)}</strong>
                  </td>
                  <td>{formatDate(change.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={<MessageSquare size={26} />}
          title={
            filter === "all"
              ? "No change orders yet"
              : "No matching change orders"
          }
          description="Review an extra-work request from a paid project to create a quote."
          action={
            projects[0] ? (
              <Button onClick={() => openProject(projects[0], "changes")}>
                Open a project
              </Button>
            ) : undefined
          }
        />
      )}
    </section>
  );
}

function Payments({
  projects,
  mode,
  openProject,
}: {
  projects: Project[];
  mode: "preview" | "stripe";
  openProject: (project: Project, tab?: DetailTab) => void;
}) {
  const rows = paymentRows(projects);
  const summary = summarize(projects);
  return (
    <>
      <section className="sp-metrics" aria-label="Payment ledger totals">
        {[
          { label: "Gross volume", value: summary.volume },
          { label: "Platform fees", value: summary.fees },
          { label: "Provider allocation", value: summary.allocated },
        ].map((metric) => (
          <div className="sp-metric" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{formatMoney(metric.value)}</strong>
            <small>Before processing and Connect costs</small>
          </div>
        ))}
      </section>
      <section className="sp-panel">
        <div className="sp-section-heading">
          <div>
            <h2>All payments</h2>
            <p>
              {rows.length} payment{rows.length === 1 ? "" : "s"} ·{" "}
              {mode === "preview"
                ? "Simulated payments only"
                : "Stripe test payments only"}
            </p>
          </div>
          <Badge tone={mode === "preview" ? "warning" : "purple"}>
            {mode === "preview" ? "Preview" : "Sandbox"}
          </Badge>
        </div>
        {rows.length ? (
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Payment</th>
                  <th>Status</th>
                  <th className="sp-number">Amount</th>
                  <th className="sp-number">Fee</th>
                  <th className="sp-number">Allocation</th>
                  <th>Recorded</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ project, payment, description }) => (
                  <tr key={payment.id}>
                    <td>
                      <button
                        className="sp-table-link"
                        onClick={() => openProject(project, "activity")}
                      >
                        <strong>{description}</strong>
                        <small>
                          {project.title} · {project.clientName}
                        </small>
                      </button>
                    </td>
                    <td>
                      <Badge tone="success">
                        {payment.mode === "preview"
                          ? "Simulated"
                          : "Test confirmed"}
                      </Badge>
                    </td>
                    <td className="sp-number">
                      <strong>{formatMoney(payment.amount)}</strong>
                    </td>
                    <td className="sp-number">{formatMoney(payment.fee)}</td>
                    <td className="sp-number">
                      {formatMoney(payment.sellerAmount)}
                    </td>
                    <td>{formatDate(payment.paidAt, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<CreditCard size={26} />}
            title="No payments recorded"
            description="Payments appear here after a client approves and completes checkout."
            action={
              projects[0] ? (
                <Button onClick={() => openProject(projects[0])}>
                  Open agreement
                </Button>
              ) : undefined
            }
          />
        )}
      </section>
      <p className="sp-page-note">
        Allocations represent the split recorded for each payment. They are not
        completed bank payouts or net profit.
      </p>
    </>
  );
}

function WorkspaceSettings({ workspace }: { workspace: WorkspaceController }) {
  return (
    <div className="sp-settings-grid">
      <section className="sp-panel">
        <div className="sp-section-heading">
          <div>
            <h2>Integrations</h2>
            <p>Manage the services used by your workspace.</p>
          </div>
        </div>
        <div className="sp-integration-row">
          <span className="sp-integration-icon">
            <CreditCard size={22} />
          </span>
          <div>
            <h3>Stripe Connect</h3>
            <p>
              Hosted test Checkout, connected seller allocation and platform
              fees.
            </p>
          </div>
          <Badge tone={workspace.config.stripeReady ? "success" : "warning"}>
            {workspace.config.stripeReady ? "Configured" : "Setup required"}
          </Badge>
        </div>
        <div className="sp-integration-row">
          <span className="sp-integration-icon">
            <FileText size={22} />
          </span>
          <div>
            <h3>Scope review</h3>
            <p>
              {workspace.config.aiReady
                ? "An AI provider is configured. Rules remain available if a model review is unavailable."
                : "Rules-based review is available. Connect a provider to enable AI-assisted comparisons."}
            </p>
          </div>
          <Badge tone={workspace.config.aiReady ? "success" : "neutral"}>
            {workspace.config.aiReady ? "AI configured" : "Rules available"}
          </Badge>
        </div>
        <div className="sp-settings-actions">
          <a className="sp-button primary" href="/setup">
            Manage integrations
          </a>
          <p>
            Configuration status does not verify account readiness or external
            API health.
          </p>
        </div>
      </section>
      <section className="sp-panel sp-workspace-settings">
        <div className="sp-section-heading">
          <h2>Workspace</h2>
        </div>
        <dl>
          <div>
            <dt>Currency</dt>
            <dd>Singapore dollar (SGD)</dd>
          </div>
          <div>
            <dt>Timezone</dt>
            <dd>Asia/Singapore</dd>
          </div>
          <div>
            <dt>Platform fee</dt>
            <dd>5% before processing costs</dd>
          </div>
          <div>
            <dt>Access</dt>
            <dd>Browser session + client links</dd>
          </div>
        </dl>
        <div className="sp-detail-note">
          <p>
            This prototype is tied to this browser’s session. Client links grant
            access to a specific project. It is not a production account or team
            system.
          </p>
        </div>
        <Button
          onClick={() =>
            void workspace.copy(workspace.origin, "Demo link copied.")
          }
        >
          <CopyIcon />
          Copy public demo link
        </Button>
        {workspace.config.voteUrl && (
          <a
            className="sp-button primary"
            href={workspace.config.voteUrl}
            target="_blank"
            rel="noreferrer"
          >
            Vote for ScopePay
          </a>
        )}
      </section>
    </div>
  );
}

function CopyIcon() {
  return <Link2 size={16} />;
}

function ClientWorkspace({
  workspace,
  openDialog,
  exportRecord,
}: {
  workspace: WorkspaceController;
  openDialog: (dialog: DialogState) => void;
  exportRecord: (project: Project, format?: "json" | "html") => void;
}) {
  const project = workspace.project;
  return (
    <div className="sp-buyer-page">
      <header className="sp-buyer-header">
        <a href={workspace.origin || "/"} aria-label="ScopePay home">
          <Logo />
        </a>
        <div>
          <Badge tone="neutral">
            {workspace.clientOnly ? "Client approval" : "Client preview"}
          </Badge>
          {!workspace.clientOnly && (
            <Button onClick={() => workspace.setClientView(false)}>
              Back to workspace
            </Button>
          )}
        </div>
      </header>
      <main className="sp-buyer-shell">
        {workspace.loading ? (
          <WorkspaceSkeleton />
        ) : !project ? (
          <section className="sp-panel">
            <EmptyState
              icon={<ShieldCheckIcon />}
              title="This project link isn’t available"
              description="The link may be incomplete or this browser may not have access. Ask your service provider for the full client link."
              action={
                <>
                  <Button onClick={() => void workspace.retry()}>
                    Retry link
                  </Button>
                  <a
                    className="sp-button secondary"
                    href={workspace.origin || "/"}
                  >
                    Explore the demo
                  </a>
                </>
              }
            />
            {workspace.error && <ErrorBanner message={workspace.error} />}
          </section>
        ) : (
          <>
            <div className="sp-buyer-intro">
              <div>
                <p className="sp-overline">Prepared for {project.clientName}</p>
                <h1>{project.title}</h1>
                <p>
                  Review your agreement, approve additional work and keep track
                  of payments.
                </p>
              </div>
              <Button
                onClick={() => void workspace.refresh()}
                disabled={workspace.refreshing || Boolean(workspace.busy)}
              >
                <RefreshCw
                  size={16}
                  className={workspace.refreshing ? "sp-spin" : ""}
                />
                Refresh
              </Button>
            </div>
            <div className="sp-client-mode-note">
              {project.paymentMode === "preview"
                ? "Preview project · Payments are simulated. No money moves."
                : "Stripe sandbox · Test payments only. No real money moves."}
            </div>
            {workspace.error && (
              <ErrorBanner
                message={workspace.error}
                dismiss={() => workspace.setError("")}
              />
            )}
            <ProjectDetail
              key={`${project.id}-client`}
              project={project}
              workspace={workspace}
              openDialog={openDialog}
              exportRecord={exportRecord}
              startTab={unpaidChange(project) ? "changes" : "agreement"}
            />
          </>
        )}
        <footer className="sp-buyer-footer">
          Agreements and payment records powered by ScopePay. All amounts in
          SGD.
        </footer>
      </main>
    </div>
  );
}

function ShieldCheckIcon() {
  return <FileText size={26} />;
}
