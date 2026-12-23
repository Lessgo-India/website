"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import AllTimeCard from "@ui/admin/AllTimeCard";
import DomainSection, { type Metric } from "@ui/admin/DomainSection";
import HealthRail from "@ui/admin/HealthRail";
import PlatformInsights from "@ui/admin/PlatformInsights";
import StatCard from "@ui/admin/StatCard";
import TotalsCard from "@ui/admin/TotalsCard";
import TrendGrid, { type Trend } from "@ui/admin/TrendGrid";
import ViewTabs from "@ui/admin/ViewTabs";
import WindowPicker from "@ui/admin/WindowPicker";
import {
  getAdminHealth,
  getAdminStats,
  getAdminTrends,
  type AdminStats,
} from "@web/lib/adminApi";
import {
  formatAgo,
  formatCount,
  formatMoney,
  formatMoneyExact,
  formatPercent,
  formatRatio,
  rollingWindow,
  WINDOW_OPTIONS,
  type WindowDays,
} from "@web/lib/adminFormat";
import { getAdminInsights } from "@web/lib/adminInsightsApi";
import { useAdminResource } from "@web/lib/useAdminPoll";

const TREND_DAYS = 30;
const WINDOW_STORAGE_KEY = "lessgo.admin.window";
const VIEW_STORAGE_KEY = "lessgo.admin.view";

const VIEWS = [
  { id: "overview", label: "Overview" },
  { id: "all-time", label: "All time" },
] as const;

type ViewId = (typeof VIEWS)[number]["id"];

export default function AdminDashboard() {
  const router = useRouter();
  const [days, setDays] = useState<WindowDays>(() => {
    if (typeof window === "undefined") return 7;
    const stored = Number(window.localStorage.getItem(WINDOW_STORAGE_KEY));
    return WINDOW_OPTIONS.find((option) => option.days === stored)?.days ?? 7;
  });
  const [view, setView] = useState<ViewId>(() => {
    if (typeof window === "undefined") return "overview";
    const stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return VIEWS.find((option) => option.id === stored)?.id ?? "overview";
  });
  const [now, setNow] = useState(() => Date.now());
  const params = useSearchParams();
  const requestedService = params.get("service");
  const focusService =
    params.get("focus") === "health" && requestedService && /^[a-z0-9-]{1,80}$/i.test(requestedService)
      ? requestedService
      : null;

  useEffect(() => {
    if (window.localStorage.getItem(VIEW_STORAGE_KEY) === "bugs") {
      window.localStorage.setItem(VIEW_STORAGE_KEY, "overview");
      router.replace("/admin/bugs");
    }
  }, [router]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

  const chooseWindow = useCallback((next: WindowDays) => {
    setDays(next);
    window.localStorage.setItem(WINDOW_STORAGE_KEY, String(next));
  }, []);

  const chooseView = useCallback((next: string) => {
    setView(next as ViewId);
    window.localStorage.setItem(VIEW_STORAGE_KEY, next);
  }, []);

  const health = useAdminResource(
    useCallback(() => getAdminHealth(), []),
    "health",
  );

  // Recomputing the window per fetch keeps a long-open tab's "last 7 days"
  // actually relative to now rather than to whenever the page was opened.
  const stats = useAdminResource(
    useCallback(() => getAdminStats(rollingWindow(days)), [days]),
    `stats-${days}`,
  );

  const insights = useAdminResource(
    useCallback(() => getAdminInsights(days), [days]),
    `insights-${days}`,
  );

  const trends = useAdminResource(
    useCallback(() => getAdminTrends(TREND_DAYS), []),
    "trends",
  );

  const windowLabel = `${days}d`;
  const data = stats.data;
  const countsStatus = data
    ? `Counts updated ${formatAgo(data.generatedAt, now)}`
    : stats.loading ? "Loading counts…" : "Counts unavailable";
  const series = useMemo(() => trends.data?.series ?? [], [trends.data]);

  const ratioCards = useMemo<Trend[]>(() => {
    const r = data?.ratios;
    return [
      {
        label: "Guests per event",
        value: formatRatio(r?.guestsPerEvent),
        definition: "Average size of an event guest list, across every event.",
        accent: "text-events",
      },
      {
        label: "Invite → signup",
        value: formatPercent(r?.signupRate),
        definition:
          "People with a profile, as a share of everyone in the contacts graph.",
        series: series.map((p) => (p.users ? (p.profiles ?? 0) / p.users : 0)),
        accent: "text-profile",
      },
      {
        label: "Events with expenses",
        value: formatPercent(r?.expenseAttachRate),
        definition:
          "Events that have at least one expense recorded against them.",
        accent: "text-split",
      },
      {
        label: "Buzz → confirmed",
        value: formatPercent(r?.buzzConversion),
        definition:
          "Confirmed Buzz as a share of those that resolved (confirmed + expired).",
        accent: "text-groups",
      },
      {
        label: "Members per group",
        value: formatRatio(r?.membersPerGroup),
        definition: "Average member count across every group.",
        accent: "text-groups",
      },
      {
        label: "Average expense",
        value: formatMoney(r?.avgExpenseValue),
        title: formatMoneyExact(r?.avgExpenseValue),
        definition: "Total expense value divided by the number of expenses.",
        accent: "text-split",
      },
    ];
  }, [data, series]);

  const refreshing = stats.loading || health.loading || trends.loading || insights.loading;
  const refreshAll = () => {
    health.refresh();
    stats.refresh();
    trends.refresh();
    insights.refresh();
  };

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pb-6 sm:px-6 lg:px-7 lg:pb-8">
      <header className="flex flex-wrap items-center gap-x-5 sm:border-b sm:border-line xl:gap-x-9">
        <h1 className="sr-only lg:not-sr-only lg:font-display lg:text-3xl lg:font-extrabold">
          Operations
        </h1>
        <ViewTabs tabs={VIEWS} value={view} onChange={chooseView} />
        <div className="ml-auto flex w-full flex-wrap items-center justify-between gap-1 py-3 sm:w-auto sm:justify-end sm:gap-2 sm:py-4">
          {view === "overview" ? (
            <WindowPicker value={days} onChange={chooseWindow} />
          ) : (
            <span className="text-sm text-ink-muted sm:mr-2">{countsStatus}</span>
          )}
          <button
            type="button"
            onClick={refreshAll}
            disabled={refreshing}
            title="Refresh operations"
            aria-label="Refresh operations"
            className="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-line-strong bg-surface text-sm font-semibold text-ink transition-colors hover:bg-surface-2 disabled:cursor-wait disabled:opacity-60 min-[1120px]:px-4"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "motion-safe:animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span className="hidden min-[1120px]:inline">Refresh</span>
          </button>
        </div>
      </header>

      <div className="grid gap-4 sm:mt-6 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_284px] xl:gap-6">
        <div className="contents xl:sticky xl:top-4 xl:col-start-2 xl:row-start-1 xl:block xl:space-y-5 xl:self-start">
          <HealthRail
            key={focusService}
            health={health.data}
            loading={health.loading}
            error={health.error}
            focusService={focusService}
            now={now}
          />
          {data ? (
            <div className={view === "overview" ? "order-last" : undefined}>
              <TotalsCard data={data} />
            </div>
          ) : null}
        </div>

        <div className="min-w-0 space-y-5 xl:col-start-1 xl:row-start-1">
          {stats.error ? (
            <p
              role="alert"
              className="rounded-lg border border-down bg-down-tint px-4 py-3 text-sm text-ink"
            >
              {data ? "Could not refresh counts. Showing the last snapshot." : "Counts unavailable."}{" "}
              {stats.error}
            </p>
          ) : null}

          {/* Both panels stay mounted so switching tabs keeps section state and scroll. */}
          <div
            role="tabpanel"
            id="all-time-panel"
            aria-labelledby="all-time-tab"
            hidden={view !== "all-time"}
            className="space-y-6"
          >
            {trends.error ? (
              <p role="alert" className="text-sm text-warn">Daily trends unavailable. {trends.error}</p>
            ) : null}
            <AllTimeCard data={data} series={series} />

            <TrendGrid
              id="ratios"
              title="Ratios"
              description="How the product behaves, not how much of it exists. All time — not affected by the window filter."
              trends={ratioCards}
            />
          </div>

          <section
            role="tabpanel"
            id="overview-panel"
            aria-labelledby="overview-tab"
            hidden={view !== "overview"}
            className="space-y-6"
          >
            <PlatformInsights
              data={insights.data}
              loading={insights.loading}
              error={insights.error}
              now={now}
            />

            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-display text-lg font-bold text-ink">Product activity</h2>
                <p className="text-xs text-ink-muted">Last {windowLabel} vs previous {windowLabel}</p>
                <p className="text-xs text-ink-muted sm:ml-auto">{countsStatus}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard
                  domain="profile"
                  label="New signups"
                  value={formatCount(data?.users.created)}
                  sub={`${formatCount(data?.users.createdPrev)} in the previous ${windowLabel}`}
                  current={data?.users.created}
                  previous={data?.users.createdPrev}
                  windowLabel={windowLabel}
                  deltaUnit="signups"
                />
                <StatCard
                  domain="events"
                  label="New events"
                  value={formatCount(data?.events.created)}
                  sub={`${formatCount(data?.events.live)} live right now`}
                  current={data?.events.created}
                  previous={data?.events.createdPrev}
                  windowLabel={windowLabel}
                  deltaUnit="events"
                />
                <StatCard
                  domain="groups"
                  label="New groups"
                  value={formatCount(data?.groups.created)}
                  sub={`${formatCount(data?.groups.buzzCreated)} Buzz started · ${formatCount(
                    data?.groups.buzzOpen,
                  )} open`}
                  current={data?.groups.created}
                  previous={data?.groups.createdPrev}
                  windowLabel={windowLabel}
                  deltaUnit="groups"
                />
                <StatCard
                  domain="split"
                  label="Money split"
                  value={formatMoney(data?.money.createdValue)}
                  valueTitle={formatMoneyExact(data?.money.createdValue)}
                  sub={`across ${formatCount(data?.money.created)} expenses`}
                  current={data?.money.created}
                  previous={data?.money.createdPrev}
                  windowLabel={windowLabel}
                  deltaUnit="expenses"
                />
              </div>
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <DomainSection
                id="events"
                title="Events"
                domain="events"
                metrics={eventMetrics(data, windowLabel)}
              />
              <DomainSection
                id="groups"
                title="Groups & Buzz"
                domain="groups"
                metrics={groupMetrics(data, windowLabel)}
              />
              <DomainSection
                id="money"
                title="Expenses & settlements"
                domain="split"
                metrics={moneyMetrics(data, windowLabel)}
              />
              <DomainSection
                id="people"
                title="People & Vibes"
                domain="profile"
                metrics={peopleMetrics(data, windowLabel)}
                note="Aggregate counts only — no individual records are read or returned."
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

type Stats = AdminStats | null;

/**
 * The lower tables carry only what moves with the window picker, plus the few
 * "right now" states that are genuinely current rather than cumulative.
 * Lifetime totals belong to `AllTimeCard`.
 */
function previousHint(
  previous: number | undefined,
  windowLabel: string,
): string {
  return `${formatCount(previous)} in the previous ${windowLabel}`;
}

function eventMetrics(data: Stats, windowLabel: string): Metric[] {
  const e = data?.events;
  return [
    {
      label: `Created in ${windowLabel}`,
      value: formatCount(e?.created),
      hint: previousHint(e?.createdPrev, windowLabel),
    },
    {
      label: "Live now",
      value: formatCount(e?.live),
      hint: "Started, not yet ended",
    },
    {
      label: "Coming up",
      value: formatCount(e?.upcoming),
      hint: "Starts in the future",
    },
    {
      label: "Wrapped",
      value: formatCount(e?.wrapped),
      hint: "Ended within the last 30 days",
    },
  ];
}

function groupMetrics(data: Stats, windowLabel: string): Metric[] {
  const g = data?.groups;
  return [
    {
      label: `Created in ${windowLabel}`,
      value: formatCount(g?.created),
      hint: previousHint(g?.createdPrev, windowLabel),
    },
    {
      label: `Buzz started in ${windowLabel}`,
      value: formatCount(g?.buzzCreated),
      hint: previousHint(g?.buzzCreatedPrev, windowLabel),
    },
    {
      label: "Buzz open now",
      value: formatCount(g?.buzzOpen),
      hint: "Still gathering interest",
    },
  ];
}

function moneyMetrics(data: Stats, windowLabel: string): Metric[] {
  const m = data?.money;
  return [
    {
      label: `Expenses in ${windowLabel}`,
      value: formatCount(m?.created),
      hint: previousHint(m?.createdPrev, windowLabel),
    },
    {
      label: `Value in ${windowLabel}`,
      value: formatMoney(m?.createdValue),
      title: formatMoneyExact(m?.createdValue),
    },
    {
      label: `Transactions in ${windowLabel}`,
      value: formatCount(m?.transactionsCreated),
      hint: previousHint(m?.transactionsCreatedPrev, windowLabel),
    },
  ];
}

function peopleMetrics(data: Stats, windowLabel: string): Metric[] {
  const u = data?.users;
  const v = data?.vibes;
  const f = data?.files;
  return [
    {
      label: `Signups in ${windowLabel}`,
      value: formatCount(u?.created),
      hint: previousHint(u?.createdPrev, windowLabel),
    },
    {
      label: `Vibes in ${windowLabel}`,
      value: formatCount(v?.created),
      hint: previousHint(v?.createdPrev, windowLabel),
    },
    {
      label: "Vibes live now",
      value: formatCount(v?.active),
      hint: "Not yet expired",
    },
    {
      label: `Documents in ${windowLabel}`,
      value: formatCount(f?.documentsCreated),
    },
    {
      label: `Gallery photos in ${windowLabel}`,
      value: formatCount(f?.photosCreated),
    },
  ];
}
