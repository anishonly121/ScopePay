"use client";

import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { Check, LoaderCircle, X } from "lucide-react";

export function Logo() {
  return (
    <span className="sp-logo">
      <span className="sp-logo-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M17 6H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="square"
          />
        </svg>
      </span>
      <span>scopepay</span>
    </span>
  );
}

export function Button({
  variant = "secondary",
  loading = false,
  size,
  className = "",
  children,
  disabled,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  loading?: boolean;
  size?: "small";
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`sp-button ${variant} ${size ?? ""} ${className}`}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && (
        <LoaderCircle size={16} className="sp-spin" aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "warning" | "purple";
}) {
  return <span className={`sp-badge ${tone}`}>{children}</span>;
}

export function Modal({
  title,
  description,
  children,
  footer,
  close,
  busy = false,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    ref.current
      ?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        "input:not([readonly]), textarea:not([readonly])",
      )
      ?.focus();
    return () => {
      trigger?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      className={`sp-dialog ${wide ? "wide" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (!busy && event.target === ref.current) {
          const bounds = ref.current.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            close();
        }
      }}
    >
      <div className="sp-dialog-header">
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          {description && <p id={`${id}-description`}>{description}</p>}
        </div>
        <Button
          variant="ghost"
          className="icon-only"
          aria-label="Close dialog"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </Button>
      </div>
      <div className="sp-dialog-body">{children}</div>
      {footer && <div className="sp-dialog-footer">{footer}</div>}
    </dialog>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="sp-empty">
      {icon && <div className="sp-empty-icon">{icon}</div>}
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorBanner({
  message,
  dismiss,
  retry,
}: {
  message: string;
  dismiss?: () => void;
  retry?: () => void;
}) {
  return (
    <div className="sp-error" role="alert">
      <p>{message}</p>
      <div>
        {retry && <button onClick={retry}>Try again</button>}
        {dismiss && (
          <button aria-label="Dismiss error" onClick={dismiss}>
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div className="sp-toast" role="status">
      <span>
        <Check size={16} />
      </span>
      {message}
    </div>
  );
}
