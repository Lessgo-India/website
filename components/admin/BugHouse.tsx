"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bug,
  Check,
  CheckCircle2,
  Circle,
  Clipboard,
  Copy,
  Lightbulb,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  deleteAdminDoneBugs,
  getAdminBug,
  getAdminBugs,
  setAdminBugDone,
  type AdminBugPage,
  type AdminBugStatus,
  type AdminBugSummary,
} from "@web/lib/adminApi";
import {
  createLatestRequestGate,
  formatBugDetailsForClipboard,
  selectBugHouseReloadTarget,
} from "@web/lib/bugHouseView";
import AdminConfirmDialog from "@ui/admin/AdminConfirmDialog";

type BugFilter = AdminBugStatus;

const FILTERS: { id: BugFilter; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "resolved", label: "Resolved" },
  { id: "all", label: "All" },
];

function formatFiledAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function BugReportCard({
  bug,
  busy,
  focused,
  onToggleDone,
  onLoadLogs,
}: {
  bug: AdminBugSummary;
  busy: boolean;
  focused: boolean;
  onToggleDone: (bug: AdminBugSummary) => void;
  onLoadLogs: (id: string) => Promise<string>;
}) {
  const isFeedback = bug.kind === "feedback";
  const ReportIcon = isFeedback ? Lightbulb : Bug;
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState<string | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [detailsCopied, setDetailsCopied] = useState(false);
  const [detailsCopyError, setDetailsCopyError] = useState<string | null>(null);
  const [logsCopied, setLogsCopied] = useState(false);

  const copyDetails = async () => {
    setDetailsCopyError(null);
    try {
      await navigator.clipboard.writeText(
        formatBugDetailsForClipboard(bug, formatFiledAt(bug.createdAt)),
      );
      setDetailsCopied(true);
      window.setTimeout(() => setDetailsCopied(false), 1_800);
    } catch {
      setDetailsCopyError("Could not copy the report details.");
    }
  };

  const ensureLogs = async (): Promise<string | null> => {
    if (logs !== null) return logs;
    if (!bug.hasLogs) return "";

    setLogsLoading(true);
    setLogsError(null);
    try {
      const value = await onLoadLogs(bug.id);
      setLogs(value);
      return value;
    } catch (requestError) {
      setLogsError(
        (requestError as Error)?.message ?? "Could not load the local log.",
      );
      return null;
    } finally {
      setLogsLoading(false);
    }
  };

  const toggleLogs = async () => {
    if (logsOpen) {
      setLogsOpen(false);
      return;
    }
    setLogsOpen(true);
    await ensureLogs();
  };

  const copyLogs = async () => {
    const value = await ensureLogs();
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setLogsCopied(true);
      window.setTimeout(() => setLogsCopied(false), 1_800);
    } catch {
      setLogsError("Could not copy the local log.");
    }
  };

  return (
    <article
      id={`bug-${bug.id}`}
      tabIndex={-1}
      className={`rounded-lg border bg-surface p-4 shadow-soft sm:p-5 ${
        focused ? "border-profile ring-2 ring-profile" : "border-line"
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-10 w-10 flex-none items-center justify-center rounded-sm ${
            bug.done ? "bg-ok-tint text-ok" : "bg-warn-tint text-warn"
          }`}
          aria-hidden="true"
        >
          <ReportIcon className="h-5 w-5" />
        </div>

        <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
            <div className="min-w-0 flex-1">
              <h3 className="break-words font-display text-base font-bold text-ink [overflow-wrap:anywhere] sm:text-lg">
                {bug.title}
              </h3>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                {isFeedback ? (
                  <span className="rounded-full bg-profile-tint px-2 py-1 font-semibold text-profile">
                    Feedback
                  </span>
                ) : null}
                Filed {formatFiledAt(bug.createdAt)}
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <button
                type="button"
                onClick={() => void copyDetails()}
                title={isFeedback ? "Copy feedback details" : "Copy bug details without the local log"}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line px-3 text-sm font-semibold text-ink transition-colors hover:bg-surface-2 sm:w-auto"
              >
                {detailsCopied ? (
                  <Check className="h-4 w-4 text-ok" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {detailsCopied ? "Details copied" : "Copy details"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onToggleDone(bug)}
                aria-label={
                  bug.done ? `Reopen ${bug.title}` : `Mark ${bug.title} resolved`
                }
                className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors disabled:cursor-wait disabled:opacity-60 sm:w-auto ${
                  bug.done
                    ? "border-ok bg-ok-tint text-ok hover:bg-surface-2"
                    : "border-line-strong text-ink hover:bg-surface-2"
                }`}
              >
                {bug.done ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Circle className="h-4 w-4" aria-hidden="true" />
                )}
                {bug.done ? "Reopen" : "Mark resolved"}
              </button>
            </div>
          </div>

          {detailsCopyError ? (
            <p role="alert" className="mt-3 text-sm text-down">
              {detailsCopyError}
            </p>
          ) : null}

          <dl className={`mt-4 grid gap-x-6 gap-y-3 border-y border-line py-4 text-sm ${
            isFeedback ? "sm:grid-cols-2" : "sm:grid-cols-3"
          }`}>
            {!isFeedback ? (
              <div>
                <dt className="text-xs font-semibold uppercase text-ink-faint">
                  Screen
                </dt>
                <dd className="mt-1 break-words text-ink [overflow-wrap:anywhere]">
                  {bug.screen || "Not provided"}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs font-semibold uppercase text-ink-faint">
                Reporter
              </dt>
              <dd className="mt-1 break-words text-ink [overflow-wrap:anywhere]">
                {bug.userName || "Unknown"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase text-ink-faint">
                User ID
              </dt>
              <dd className="mt-1 break-all font-mono text-xs text-ink [overflow-wrap:anywhere]">
                {bug.userId || "Unavailable"}
              </dd>
            </div>
          </dl>

          <div className="mt-4">
            <h4 className="text-xs font-semibold uppercase text-ink-faint">
              Description
            </h4>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-ink [overflow-wrap:anywhere]">
              {bug.description || "No description provided."}
            </p>
          </div>

          <div hidden={isFeedback} className="mt-4 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleLogs()}
                aria-expanded={logsOpen}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink transition-colors hover:text-profile"
              >
                <span>{logsOpen ? "Hide local log" : "Show local log"}</span>
                <span className="font-mono text-xs font-normal text-ink-faint">
                  {bug.hasLogs
                    ? `${bug.logCharacters.toLocaleString("en-IN")} chars`
                    : "none"}
                </span>
              </button>
              {bug.hasLogs ? (
                <button
                  type="button"
                  onClick={() => void copyLogs()}
                  title="Copy local log"
                  className="ml-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-line text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <span className="sr-only">
                    Copy local log for {bug.title}
                  </span>
                  {logsCopied ? (
                    <Check className="h-4 w-4 text-ok" aria-hidden="true" />
                  ) : (
                    <Clipboard className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              ) : null}
            </div>

            {logsOpen ? (
              logsLoading ? (
                <p className="mt-2 text-sm text-ink-muted">
                  Loading local log…
                </p>
              ) : logsError ? (
                <p role="alert" className="mt-2 text-sm text-down">
                  {logsError}
                </p>
              ) : logs ? (
                <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words border-l-2 border-profile bg-bg-elev px-4 py-3 font-mono text-[11px] leading-5 text-ink">
                  {logs}
                </pre>
              ) : (
                <p className="mt-2 text-sm text-ink-muted">
                  No local log was attached.
                </p>
              )
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function BugHouse() {
  const [filter, setFilter] = useState<BugFilter>("open");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<AdminBugPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const requestGate = useRef(createLatestRequestGate());
  const filterRef = useRef<BugFilter>(filter);
  const pageRef = useRef(page);

  const load = useCallback(
    async (
      requestedFilter = filter,
      requestedPage = page,
    ): Promise<AdminBugPage | null> => {
      const requestId = requestGate.current.begin();
      setLoading(true);
      setError(null);
      try {
        const response = await getAdminBugs(requestedFilter, requestedPage);
        if (!requestGate.current.isCurrent(requestId)) return null;
        setResult(response);
        return response;
      } catch (requestError) {
        if (requestGate.current.isCurrent(requestId)) {
          setError(
            (requestError as Error)?.message ?? "Could not load reports.",
          );
        }
        return null;
      } finally {
        if (requestGate.current.isCurrent(requestId)) setLoading(false);
      }
    },
    [filter, page],
  );

  useEffect(() => {
    const gate = requestGate.current;
    const timer = window.setTimeout(() => void load(), 0);
    return () => {
      window.clearTimeout(timer);
      gate.invalidate();
    };
  }, [load]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("bug");
    if (requested && /^[a-f0-9]{24}$/i.test(requested)) setFocusedId(requested);
  }, []);

  useEffect(() => {
    if (!focusedId || !result?.items.some((bug) => bug.id === focusedId)) return;
    window.requestAnimationFrame(() => {
      const card = document.getElementById(`bug-${focusedId}`);
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
      card?.focus({ preventScroll: true });
    });
  }, [focusedId, result]);

  const toggleDone = async (bug: AdminBugSummary) => {
    setBusyId(bug.id);
    setError(null);
    try {
      await setAdminBugDone(bug.id, !bug.done);
      const target = selectBugHouseReloadTarget(
        filterRef.current,
        pageRef.current,
      );
      const refreshed = await load(target.filter, target.page);
      if (refreshed?.items.length === 0) {
        const previous = selectBugHouseReloadTarget(
          filterRef.current,
          pageRef.current,
          true,
        );
        if (previous.page !== pageRef.current) {
          pageRef.current = previous.page;
          setPage(previous.page);
        }
      }
    } catch (requestError) {
      setError(
        (requestError as Error)?.message ?? "Could not update the report.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const deleteResolved = async () => {
    const resolvedCount = result?.counts.resolved ?? 0;
    if (resolvedCount === 0) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const deleted = await deleteAdminDoneBugs();
      pageRef.current = 1;
      setPage(1);
      await load(filterRef.current, 1);
      setNotice(
        `${deleted.deleted} resolved report${deleted.deleted === 1 ? "" : "s"} deleted.`,
      );
      setConfirmDeleteOpen(false);
    } catch (requestError) {
      setError(
        (requestError as Error)?.message ??
          "Could not delete resolved reports.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const chooseFilter = (nextFilter: BugFilter) => {
    requestGate.current.invalidate();
    setNotice(null);
    setResult(null);
    filterRef.current = nextFilter;
    pageRef.current = 1;
    setFilter(nextFilter);
    setPage(1);
  };

  const choosePage = (nextPage: number) => {
    pageRef.current = nextPage;
    setPage(nextPage);
  };

  const bugs = result?.items ?? [];
  const counts = result?.counts ?? { all: 0, open: 0, resolved: 0 };

  return (
    <section
      aria-labelledby="bug-reports-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end gap-3 border-b border-line pb-4">
        <div className="min-w-0 flex-1">
          <h2 id="bug-reports-heading" className="font-display text-lg font-bold text-ink">Reports</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Bug reports, feedback and feature requests from the mobile app.
          </p>
        </div>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            title="Refresh reports"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-wait disabled:opacity-60"
          >
            <span className="sr-only">Refresh reports</span>
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            disabled={deleting || counts.resolved === 0}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-down px-4 text-sm font-semibold text-down transition-colors hover:bg-down-tint disabled:cursor-not-allowed disabled:border-line disabled:text-ink-faint"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete resolved
          </button>
        </div>
      </div>

      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Report filter"
      >
        {FILTERS.map((option) => {
          const count =
            option.id === "open"
              ? counts.open
              : option.id === "resolved"
                ? counts.resolved
                : counts.all;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={filter === option.id}
              onClick={() => chooseFilter(option.id)}
              className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
                filter === option.id
                  ? "border-profile bg-profile-tint text-ink"
                  : "border-line text-ink-muted hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {option.label} · {count}
            </button>
          );
        })}
      </div>

      {error ? (
        <p
          role="alert"
          className="border-l-2 border-down bg-down-tint px-4 py-3 text-sm text-ink"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="border-l-2 border-ok bg-ok-tint px-4 py-3 text-sm text-ink"
        >
          {notice}
        </p>
      ) : null}

      {loading && !result ? (
        <div className="flex min-h-48 items-center justify-center text-sm text-ink-muted">
          Loading reports…
        </div>
      ) : bugs.length === 0 ? (
        <div className="flex min-h-48 flex-col items-center justify-center border-y border-line px-6 text-center">
          <Bug className="h-7 w-7 text-ink-faint" aria-hidden="true" />
          <p className="mt-3 font-display text-base font-bold text-ink">
            No {filter} reports
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            Bug reports and feedback will appear here after they are sent.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {bugs.map((bug) => (
            <BugReportCard
              key={bug.id}
              bug={bug}
              busy={busyId === bug.id}
              focused={focusedId === bug.id}
              onToggleDone={toggleDone}
              onLoadLogs={async (id) => (await getAdminBug(id)).logs}
            />
          ))}
        </div>
      )}

      {result && result.total > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-ink-muted">
            Showing {(result.page - 1) * result.pageSize + 1}–
            {Math.min(result.page * result.pageSize, result.total)} of{" "}
            {result.total}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => choosePage(Math.max(1, pageRef.current - 1))}
              className="min-h-11 rounded-full border border-line px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:text-ink-faint"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || !result.hasNextPage}
              onClick={() => choosePage(pageRef.current + 1)}
              className="min-h-11 rounded-full border border-line px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:text-ink-faint"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}

      <AdminConfirmDialog
        open={confirmDeleteOpen}
        title="Delete resolved reports?"
        body={`This permanently removes ${counts.resolved} resolved report${counts.resolved === 1 ? "" : "s"}. Open reports are not affected.`}
        confirmLabel="Delete resolved"
        destructive
        busy={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void deleteResolved()}
      />
    </section>
  );
}
