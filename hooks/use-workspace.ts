"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppConfig, Project, ProjectResponse } from "@/lib/scopepay-types";
import type { WorkspaceView } from "@/lib/workspace-model";

class RequestError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}
export async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(path, {
      ...options,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new RequestError(
        "The server returned an unexpected response. Please try again.",
        response.status,
      );
    }
    if (!response.ok)
      throw new RequestError(
        typeof (data as { error?: unknown })?.error === "string"
          ? (data as { error: string }).error
          : "The request could not be completed. Please try again.",
        response.status,
      );
    return data as T;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(
      error instanceof Error && error.name === "AbortError"
        ? "This request took too long. Please check your connection and try again."
        : "Could not reach ScopePay. Check your connection and try again.",
    );
  } finally {
    clearTimeout(timer);
  }
}

const initialConfig: AppConfig = {
  stripeReady: false,
  aiReady: false,
  paymentMode: "preview",
  platformFeeBps: 500,
};
const views: WorkspaceView[] = [
  "overview",
  "projects",
  "requests",
  "payments",
  "settings",
  "project",
];

export function useWorkspace() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [config, setConfig] = useState<AppConfig>(initialConfig);
  const [view, setView] = useState<WorkspaceView>("overview");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<"preview" | "stripe">("preview");
  const [clientView, setClientView] = useState(false);
  const [clientOnly, setClientOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [origin, setOrigin] = useState("");
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const busyRef = useRef(false);
  const initialized = useRef(false);
  const generation = useRef(0);
  const buyerToken = useRef("");
  const selectedRef = useRef<string | null>(null);
  const clientLink = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((value: string) => {
    setToast(value);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4500);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );
  const merge = useCallback((project: Project) => {
    setProjects((previous) => {
      const existing = previous.find((item) => item.id === project.id);
      if (existing && existing.version > project.version) return previous;
      return existing
        ? previous.map((item) => (item.id === project.id ? project : item))
        : [...previous, project];
    });
  }, []);
  const projectPath = useCallback(
    (id: string, suffix = "") =>
      `/api/projects/${encodeURIComponent(id)}${suffix}${buyerToken.current ? `?buyer=${encodeURIComponent(buyerToken.current)}` : ""}`,
    [],
  );

  const navigate = useCallback((next: WorkspaceView, id?: string) => {
    if (busyRef.current || clientLink.current) return;
    setClientView(false);
    setView(next);
    setError("");
    if (id) {
      selectedRef.current = id;
      setSelectedId(id);
    }
    const query = new URLSearchParams();
    if (next !== "overview") query.set("view", next);
    if (next === "project" && id) query.set("project", id);
    window.history.pushState({}, "", query.size ? `/?${query}` : "/");
    window.scrollTo({ top: 0 });
  }, []);

  const refresh = useCallback(
    async (quiet = false) => {
      if (busyRef.current) return;
      const requestGeneration = generation.current;
      if (!quiet) {
        setRefreshing(true);
        setError("");
      }
      try {
        if (clientLink.current && selectedRef.current) {
          const result = await requestJson<ProjectResponse>(
            projectPath(selectedRef.current),
          );
          if (requestGeneration !== generation.current) return;
          merge(result.project);
          setConfig(result.config);
        } else {
          const result = await requestJson<{
            projects: Project[];
            config: AppConfig;
          }>("/api/projects");
          if (requestGeneration !== generation.current) return;
          setProjects((previous) => {
            const merged = new Map(
              previous.map((project) => [project.id, project]),
            );
            for (const project of result.projects) {
              const current = merged.get(project.id);
              if (!current || current.version <= project.version)
                merged.set(project.id, project);
            }
            return [...merged.values()];
          });
          setConfig(result.config);
        }
        setCheckedAt(new Date());
      } catch (error) {
        if (!quiet)
          setError(
            error instanceof Error
              ? error.message
              : "Unable to refresh the workspace.",
          );
      } finally {
        if (!quiet) setRefreshing(false);
      }
    },
    [merge, projectPath],
  );

  const initialize = useCallback(async () => {
    const requestGeneration = ++generation.current;
    setLoading(true);
    setError("");
    setOrigin(window.location.origin);
    const params = new URLSearchParams(window.location.search);
    const requestedView = params.get("view") as WorkspaceView | null;
    const id = params.get("project");
    const token = params.get("buyer") || "";
    buyerToken.current = token;
    clientLink.current = Boolean(token);
    setClientOnly(Boolean(token));
    setClientView(Boolean(token));
    setProjects([]);
    selectedRef.current = null;
    setSelectedId(null);
    try {
      if (token && !id)
        throw new RequestError(
          "This client link is incomplete. Ask the freelancer for a new link.",
          404,
        );
      if (id) {
        const query = new URLSearchParams();
        if (token) query.set("buyer", token);
        const session = params.get("checkout_session_id");
        if (session) query.set("checkout_session_id", session);
        const result = await requestJson<ProjectResponse>(
          `/api/projects/${encodeURIComponent(id)}?${query}`,
        );
        if (requestGeneration !== generation.current) return;
        merge(result.project);
        setConfig(result.config);
        selectedRef.current = result.project.id;
        setSelectedId(result.project.id);
        setMode(result.project.paymentMode);
        setView("project");
        if (result.role === "buyer") {
          clientLink.current = true;
          setClientOnly(true);
          setClientView(true);
        }
        if (!token && result.role !== "buyer") {
          const list = await requestJson<{
            projects: Project[];
            config: AppConfig;
          }>("/api/projects");
          if (requestGeneration !== generation.current) return;
          setProjects(
            list.projects.map((project) =>
              project.id === result.project.id &&
              project.version < result.project.version
                ? result.project
                : project,
            ),
          );
        }
        if (params.has("payment_cancelled"))
          notify("Checkout was cancelled. No new payment has been recorded.");
        if (session)
          notify(
            result.project.basePayment?.sessionId === session ||
              result.project.changes.some(
                (change) => change.payment?.sessionId === session,
              )
              ? "Stripe test payment confirmed."
              : "Payment is still processing. Use Refresh to check for confirmation.",
          );
        if (session || params.has("payment_cancelled")) {
          params.delete("checkout_session_id");
          params.delete("payment_cancelled");
          window.history.replaceState({}, "", `/?${params}`);
        }
      } else {
        const result = await requestJson<{
          projects: Project[];
          config: AppConfig;
        }>("/api/projects");
        setConfig(result.config);
        if (requestGeneration !== generation.current) return;
        if (result.projects.length) {
          setProjects(result.projects);
          selectedRef.current = result.projects[0].id;
          setSelectedId(result.projects[0].id);
        } else {
          const created = await requestJson<ProjectResponse>("/api/projects", {
            method: "POST",
            body: JSON.stringify({ scenario: "renovation" }),
          });
          merge(created.project);
          selectedRef.current = created.project.id;
          setSelectedId(created.project.id);
        }
        setView(
          requestedView &&
            views.includes(requestedView) &&
            requestedView !== "project"
            ? requestedView
            : "overview",
        );
      }
      setCheckedAt(new Date());
    } catch (error) {
      if (requestGeneration === generation.current)
        setError(
          error instanceof Error
            ? error.message
            : "Unable to load the workspace.",
        );
    } finally {
      if (requestGeneration === generation.current) setLoading(false);
    }
  }, [merge, notify]);

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true;
      void initialize();
    }
  }, [initialize]);
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh(true);
    };
    const interval = setInterval(onFocus, 15000);
    const onPopState = () => {
      if (!busyRef.current) void initialize();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("popstate", onPopState);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("popstate", onPopState);
    };
  }, [initialize, refresh]);

  const mutate = useCallback(
    async (
      id: string,
      payload: Record<string, unknown>,
    ): Promise<Project | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      setBusy(String(payload.action));
      setError("");
      try {
        const result = await requestJson<ProjectResponse>(projectPath(id), {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        merge(result.project);
        setConfig(result.config);
        setCheckedAt(new Date());
        return result.project;
      } catch (error) {
        if (error instanceof RequestError && error.status === 409) {
          try {
            const latest = await requestJson<ProjectResponse>(projectPath(id));
            merge(latest.project);
          } catch {
            /* Preserve original error. */
          }
        }
        setError(
          error instanceof Error
            ? error.message
            : "Unable to update the project.",
        );
        return null;
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [merge, projectPath],
  );

  const create = useCallback(
    async (payload: Record<string, unknown>): Promise<Project | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      setBusy("create");
      setError("");
      try {
        const result = await requestJson<ProjectResponse>("/api/projects", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        merge(result.project);
        setConfig(result.config);
        selectedRef.current = result.project.id;
        setSelectedId(result.project.id);
        setMode(result.project.paymentMode);
        setView("project");
        setClientView(false);
        window.history.pushState(
          {},
          "",
          `/?view=project&project=${result.project.id}`,
        );
        notify("Project created. Your agreement is ready to share.");
        return result.project;
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Unable to create a project.",
        );
        return null;
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [merge, notify],
  );

  const checkout = useCallback(
    async (id: string, target: "base" | "change", changeId?: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy("checkout");
      setError("");
      try {
        const result = await requestJson<{ url: string }>(
          projectPath(id, "/checkout"),
          { method: "POST", body: JSON.stringify({ target, changeId }) },
        );
        const url = new URL(result.url);
        if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com")
          throw new RequestError(
            "Stripe returned an unexpected checkout link. Please retry.",
          );
        window.location.assign(url.toString());
      } catch (error) {
        setError(
          error instanceof Error ? error.message : "Unable to open checkout.",
        );
        busyRef.current = false;
        setBusy(null);
      }
    },
    [projectPath],
  );

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify(label);
      return true;
    } catch {
      setError(
        "Clipboard access is blocked. Open the share dialog to select and copy the client link manually.",
      );
      return false;
    }
  }

  return {
    projects,
    config,
    view,
    navigate,
    selectedId,
    project: projects.find((project) => project.id === selectedId),
    mode,
    setMode,
    clientView,
    setClientView,
    clientOnly,
    loading,
    refreshing,
    busy,
    error,
    setError,
    toast,
    notify,
    origin,
    checkedAt,
    refresh,
    retry: initialize,
    mutate,
    create,
    checkout,
    copy,
  };
}

export type WorkspaceController = ReturnType<typeof useWorkspace>;
