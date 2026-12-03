"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  Check,
  Copy,
  CreditCard,
  FileText,
  Link2,
  RefreshCw,
  ShieldCheck,
  LockKeyhole,
  LogOut,
} from "lucide-react";
import { requestJson } from "@/hooks/use-workspace";
import type { AppConfig } from "@/lib/scopepay-types";
import { Badge, Button, ErrorBanner, Logo } from "@/components/scopepay/ui";

type SetupStatus = {
  config: AppConfig;
  owner: boolean;
  checks: {
    testKey: boolean;
    webhook: boolean;
    connectedAccount: boolean;
    ownerConfigured: boolean;
    contact: boolean;
    ai: boolean;
  };
};
const checks: Array<{
  key: keyof SetupStatus["checks"];
  title: string;
  variable: string;
  description: string;
  optional?: boolean;
}> = [
  {
    key: "testKey",
    title: "Stripe test key",
    variable: "STRIPE_SECRET_KEY",
    description:
      "Use a sk_test_ secret key from your Stripe sandbox. Live keys are rejected.",
  },
  {
    key: "webhook",
    title: "Payment confirmation",
    variable: "STRIPE_WEBHOOK_SECRET",
    description:
      "Register the webhook below for checkout.session.completed and checkout.session.async_payment_succeeded.",
  },
  {
    key: "ownerConfigured",
    title: "Owner access",
    variable: "ADMIN_ACCESS_TOKEN",
    description:
      "A private, generated token protects seller onboarding. Unlock access on this page; never add this token to a client project.",
  },
  {
    key: "contact",
    title: "Onboarding contact",
    variable: "SITE_ADMIN_EMAIL",
    description:
      "The contact email passed to Stripe when creating a test seller. This email does not grant owner access.",
  },
  {
    key: "connectedAccount",
    title: "Connected seller",
    variable: "STRIPE_CONNECTED_ACCOUNT_ID",
    description:
      "Set a test account ID or complete hosted onboarding below. The seller must be enabled to receive transfers.",
  },
  {
    key: "ai",
    title: "AI scope review",
    variable: "OPENAI_API_KEY",
    description:
      "Optional model assistance. Rules-based review remains available without it.",
    optional: true,
  },
];

const subscribeOrigin = () => () => {};
const clientOrigin = () => window.location.origin;
const serverOrigin = () => "";

export default function SetupPage() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const origin = useSyncExternalStore(
    subscribeOrigin,
    clientOrigin,
    serverOrigin,
  );
  const [copied, setCopied] = useState(false);
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      setStatus(await requestJson<SetupStatus>("/api/setup"));
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to check configuration.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    requestJson<SetupStatus>("/api/setup")
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch((error) => {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : "Unable to check configuration.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function onboard() {
    setBusy(true);
    setError("");
    try {
      const result = await requestJson<{ url: string }>("/api/setup", {
        method: "POST",
        body: JSON.stringify({ action: "onboard" }),
      });
      const url = new URL(result.url);
      if (url.protocol !== "https:")
        throw new Error("The onboarding link is invalid. Please retry.");
      window.location.assign(url.toString());
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to start onboarding.",
      );
      setBusy(false);
    }
  }
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await requestJson<{ owner: boolean }>("/api/setup", {
        method: "POST",
        body: JSON.stringify({ action: "login", accessToken: fields.get("accessToken") }),
      });
      setStatus((previous) => previous ? { ...previous, owner: true } : previous);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to unlock owner access.");
    } finally {
      form.reset();
      setBusy(false);
    }
  }
  async function lock() {
    setBusy(true);
    setError("");
    try {
      await requestJson<{ owner: boolean }>("/api/setup", {
        method: "POST",
        body: JSON.stringify({ action: "logout" }),
      });
      setStatus((previous) => previous ? { ...previous, owner: false } : previous);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to lock owner access.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sp-buyer-page">
      <header className="sp-buyer-header">
        <a href={origin || "/"} aria-label="ScopePay home">
          <Logo />
        </a>
        <a
          className="sp-button secondary"
          href={origin ? `${origin}/?view=settings` : "/?view=settings"}
        >
          Workspace settings
        </a>
      </header>
      <main className="sp-setup-shell">
        <div className="sp-page-heading">
          <div>
            <p className="sp-overline">Owner setup</p>
            <h1>Integrations</h1>
            <p>
              Configure Stripe sandbox payments and optional AI-assisted scope
              review.
            </p>
          </div>
          <Button onClick={() => void refresh()} disabled={busy}>
            <RefreshCw size={16} className={busy ? "sp-spin" : ""} />
            Refresh status
          </Button>
        </div>
        {error && <ErrorBanner message={error} />}
        <section className="sp-panel sp-setup-section" aria-labelledby="owner-access-heading" style={{ marginBottom: 24 }}>
          <div className="sp-section-heading">
            <div>
              <h2 id="owner-access-heading">Owner access</h2>
              <p>Only an unlocked owner session can manage Stripe onboarding.</p>
            </div>
            <Badge tone={status?.owner ? "success" : "neutral"}>
              {status?.owner ? "Unlocked" : "Locked"}
            </Badge>
          </div>
          {status?.owner ? <>
            <p className="sp-description">This browser has owner access for up to 8 hours. Lock it when you finish using a shared device.</p>
            <Button onClick={() => void lock()} disabled={busy}><LogOut size={16} />Lock owner access</Button>
          </> : <form className="sp-form" onSubmit={(event) => void unlock(event)}>
            <label className="sp-field">Owner access token
              <input className="sp-input" type="password" name="accessToken" autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={43} maxLength={256} required disabled={busy || !status?.checks.ownerConfigured} placeholder="Enter the private token for this deployment" />
              <span className="sp-field-hint">Use the ADMIN_ACCESS_TOKEN configured by the deployment owner. This is separate from your Stripe API key. It is never saved in browser storage or added to a URL.</span>
            </label>
            {!status?.checks.ownerConfigured && !busy && <div className="sp-callout"><LockKeyhole size={17} /><p>Configure a generated ADMIN_ACCESS_TOKEN in the server’s environment settings before unlocking owner access.</p></div>}
            <div className="sp-setup-actions"><Button type="submit" variant="primary" disabled={busy || !status?.checks.ownerConfigured}><LockKeyhole size={16} />Unlock owner access</Button></div>
          </form>}
        </section>
        <section className="sp-panel">
          <div className="sp-section-heading">
            <div>
              <h2>Configuration</h2>
              <p>
                Set these values in deployment secrets. Credentials are never
                entered into a client project.
              </p>
            </div>
            <Badge tone={status?.config.stripeReady ? "success" : "neutral"}>
              {status?.config.stripeReady
                ? "Stripe configured"
                : "Preview available"}
            </Badge>
          </div>
          <div className="sp-setup-checks">
            {checks.map((check) => {
              const configured = Boolean(status?.checks[check.key]);
              return (
                <div className="sp-setup-check" key={check.key}>
                  <span
                    className={`sp-check-icon ${configured ? "complete" : ""}`}
                  >
                    {configured ? (
                      <Check size={16} />
                    ) : check.key === "ai" ? (
                      <FileText size={17} />
                    ) : (
                      <CreditCard size={17} />
                    )}
                  </span>
                  <div>
                    <h3>{check.title}</h3>
                    <code>{check.variable}</code>
                    <p>{check.description}</p>
                  </div>
                  <Badge
                    tone={
                      configured
                        ? "success"
                        : !status || check.optional
                          ? "neutral"
                          : "warning"
                    }
                  >
                    {!status
                      ? error
                        ? "Unknown"
                        : "Checking…"
                      : configured
                        ? "Configured"
                        : check.optional
                          ? "Optional"
                          : "Not configured"}
                  </Badge>
                </div>
              );
            })}
          </div>
          <div className="sp-settings-actions">
            <p>
              Configuration checks confirm that values exist. Seller readiness
              and external service responses are checked when the service is
              used.
            </p>
          </div>
        </section>
        <section className="sp-panel sp-setup-section">
          <div className="sp-section-heading">
            <div>
              <h2>Webhook endpoint</h2>
              <p>Stripe sends payment confirmation to this endpoint.</p>
            </div>
          </div>
          <div className="sp-endpoint-row">
            <code>
              {origin ? `${origin}/api/stripe/webhook` : "Loading endpoint…"}
            </code>
            <Button
              disabled={!origin}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `${origin}/api/stripe/webhook`,
                  );
                  setCopied(true);
                } catch {
                  setError(
                    "Clipboard access is blocked. Select and copy the endpoint URL manually.",
                  );
                }
              }}
            >
              <Copy size={15} />
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="sp-description">
            Create a webhook destination in Stripe’s sandbox, store its signing
            secret in deployment settings, and redeploy to apply it.
          </p>
          <a
            className="sp-inline-link"
            target="_blank"
            rel="noreferrer"
            href="https://dashboard.stripe.com/test/workbench/webhooks"
          >
            Open Stripe webhooks
          </a>
        </section>
        <section className="sp-panel sp-setup-section">
          <div className="sp-section-heading">
            <div>
              <h2>Seller onboarding</h2>
              <p>Use Stripe-hosted onboarding with Express dashboard access.</p>
            </div>
          </div>
          <div className="sp-setup-actions">
            {status?.owner ? (
              <Button
                variant="primary"
                disabled={busy || !status.checks.testKey}
                onClick={() => void onboard()}
              >
                <Link2 size={16} />
                Onboard test seller
              </Button>
            ) : (
              <Button disabled>Unlock owner access above</Button>
            )}
            <a
              className="sp-button secondary"
              href="https://dashboard.stripe.com/test/connect/accounts/overview"
              target="_blank"
              rel="noreferrer"
            >
              View connected test accounts
            </a>
          </div>
          <div className="sp-detail-note">
            <ShieldCheck size={18} />
            <p>
              After configuration, create a project in Stripe sandbox mode.
              Preview projects remain simulations. Returning from onboarding
              does not by itself confirm that the seller can receive transfers.
            </p>
          </div>
        </section>
        <p className="sp-page-note">
          Test payments only. ScopePay does not provide escrow, guarantee
          dispute outcomes or verify delivered work.
        </p>
      </main>
    </div>
  );
}
