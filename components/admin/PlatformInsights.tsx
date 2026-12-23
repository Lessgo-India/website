import { ArrowUpRight, Cloud, Flame, Smartphone, TriangleAlert, type LucideIcon } from "lucide-react";
import { formatAgo, formatCount, formatIstDay, formatIstTime } from "@web/lib/adminFormat";
import {
  INSIGHT_KEYS,
  type AdminInsights,
  type InsightKey,
  type InsightMetric,
  type InsightSource,
} from "@web/lib/adminInsightsApi";
import Sparkline from "./Sparkline";

const SOURCES: Record<InsightKey, {
  name: string;
  topic: string;
  Icon: LucideIcon;
  accent: string;
  tint: string;
}> = {
  sentry: {
    name: "Sentry", topic: "Errors", Icon: TriangleAlert,
    accent: "text-vibes", tint: "bg-vibes-tint",
  },
  cloudflare: {
    name: "Cloudflare", topic: "Traffic & cache", Icon: Cloud,
    accent: "text-groups", tint: "bg-groups-tint",
  },
  googlePlay: {
    name: "Google Play", topic: "Android vitals", Icon: Smartphone,
    accent: "text-split", tint: "bg-split-tint",
  },
  firebase: {
    name: "Firebase", topic: "Analytics · GA4", Icon: Flame,
    accent: "text-profile", tint: "bg-profile-tint",
  },
};

const byteUnits = ["B", "kB", "MB", "GB", "TB", "PB"];
const decimals = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function metricValue(value: number, unit: InsightMetric["unit"]) {
  if (unit === "count") return formatCount(value);
  // Unlike the product ratios, insights already use the 0–100 scale.
  if (unit === "percent") return value > 0 && value < 0.01 ? "<0.01%" : `${decimals.format(value)}%`;
  let scale = 0;
  while (value >= 1000 && scale < byteUnits.length - 1) {
    value /= 1000;
    scale++;
  }
  return `${decimals.format(value)} ${byteUnits[scale]}`;
}

function DailyTrend({ metric, accent, compact = false }: {
  metric: InsightMetric;
  accent: string;
  compact?: boolean;
}) {
  if (!metric.series || metric.series.length < 2) return null;
  const points = [...metric.series].sort((a, b) => a.date.localeCompare(b.date));
  const description = points.map(({ date, value }) =>
    `${formatIstDay(date)}: ${metricValue(value, metric.unit)}`,
  ).join(", ");
  return (
    <div
      role="img"
      aria-label={`Daily ${metric.label}: ${description}`}
      title={description}
      className={compact ? "sr-only shrink-0 sm:not-sr-only sm:w-14" : "w-full max-w-36 shrink-0 sm:w-2/5"}
    >
      <Sparkline points={points} className={`h-auto w-full ${accent}`} />
      {!compact ? (
        <div className="mt-1.5 hidden justify-between text-[11px] text-ink-muted sm:flex">
          <span>{formatIstDay(points[0].date)}</span>
          <span>{formatIstDay(points[points.length - 1].date)}</span>
        </div>
      ) : null}
    </div>
  );
}

function ConsoleLink({ id, url }: { id: InsightKey; url: string | null }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open ${SOURCES[id].name} console in a new tab`}
      title={`Open ${SOURCES[id].name} console`}
      className="-my-2 -mr-3 ml-auto inline-flex h-11 w-11 shrink-0 scroll-mb-32 scroll-mt-20 items-center justify-center rounded-full text-ink-muted hover:bg-surface-2 hover:text-ink sm:-mr-2"
    >
      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
    </a>
  );
}

function Coverage({ source, now }: { source: InsightSource; now: number }) {
  const { period, checkedAt } = source;
  return (
    <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[11px] leading-4 text-ink-muted sm:text-xs">
      <span className="text-balance">
        {period.split(/(\d{4}-\d{2}-\d{2})/).map((part, index) =>
          index % 2 ? <time key={index} className="whitespace-nowrap" dateTime={part}>{part}</time> : part,
        )}
      </span>
      {checkedAt ? (
        <time dateTime={checkedAt} title={`${formatIstDay(checkedAt)}, ${formatIstTime(checkedAt)}`}>
          Checked {formatAgo(checkedAt, now)}
        </time>
      ) : null}
    </div>
  );
}

function SourceCard({ id, source, now }: {
  id: InsightKey;
  source: InsightSource;
  now: number;
}) {
  const { name, topic, Icon, accent, tint } = SOURCES[id];
  const [primary, ...supporting] = source.metrics;
  return (
    <article
      aria-labelledby={`insight-${id}`}
      className="flex min-w-0 flex-col rounded-md border border-line bg-surface p-2.5 shadow-soft [overflow-wrap:anywhere] min-[390px]:p-3 sm:rounded-lg sm:p-4"
    >
      <header className="flex items-center gap-1 sm:gap-2">
        <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm sm:h-8 sm:w-8 ${tint} ${accent}`}>
          <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
        </span>
        <h3 id={`insight-${id}`} className="font-display text-sm font-bold sm:text-base">{name}</h3>
        <span className="sr-only text-xs text-ink-muted sm:not-sr-only">{topic}</span>
        <ConsoleLink id={id} url={source.consoleUrl} />
      </header>
      <div className="my-2 flex flex-wrap items-center justify-between gap-2 sm:my-3 sm:flex-nowrap sm:gap-3">
        <div>
          <p className="font-display text-2xl font-extrabold leading-7 tabular-nums tracking-tight sm:text-3xl">
            {metricValue(primary.value, primary.unit)}
          </p>
          <p className="min-h-8 text-xs text-ink-muted sm:min-h-0 sm:text-sm">{primary.label}</p>
        </div>
        <DailyTrend metric={primary} accent={accent} />
      </div>
      {supporting.length ? (
        <dl className="mb-2 space-y-1 text-xs sm:mb-3 sm:space-y-1.5 sm:text-sm">
          {supporting.map((metric) => (
            <div className="flex items-center justify-between gap-x-1 sm:gap-x-2" key={metric.label}>
              <dt className="min-w-0 text-balance text-ink-muted">{metric.label}</dt>
              <dd className="flex max-w-24 shrink-0 items-center gap-2 text-right font-semibold tabular-nums sm:max-w-none sm:gap-3">
                <DailyTrend metric={metric} accent={accent} compact />
                <span className="sm:min-w-14" title={metric.unit === "bytes" ? `${formatCount(metric.value)} bytes` : undefined}>
                  {metricValue(metric.value, metric.unit)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {source.message ? <p className="mb-3 text-xs text-ink-muted">{source.message}</p> : null}
      <footer className="mt-auto border-t border-line pt-2 sm:pt-2.5">
        <Coverage source={source} now={now} />
      </footer>
    </article>
  );
}

function SourceNotice({ id, source, now }: {
  id: InsightKey;
  source?: InsightSource;
  now: number;
}) {
  const status = !source ? "Not reported" :
    source.status === "unconfigured" ? "Not configured" :
    source.status === "empty" ? "No data" : "Unavailable";
  return (
    <li className="flex items-center gap-3 px-4 py-3 text-sm [overflow-wrap:anywhere]">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{SOURCES[id].name}</span>
          <span className={source?.status === "unavailable" ? "text-warn" : "text-ink-muted"}>
            {status}
          </span>
        </div>
        {source?.message ? <p className="text-xs text-ink-muted">{source.message}</p> : null}
        {source ? <Coverage source={source} now={now} /> : null}
      </div>
      {source?.consoleUrl ? <ConsoleLink id={id} url={source.consoleUrl} /> : null}
    </li>
  );
}

export default function PlatformInsights({ data, loading, error, now }: {
  data: AdminInsights | null;
  loading: boolean;
  error: string | null;
  now: number;
}) {
  const reports = INSIGHT_KEYS.flatMap((id) => {
    const source = data?.sources[id];
    return source?.status === "ok" ? [{ id, source }] : [];
  });
  const remaining = INSIGHT_KEYS.filter((id) => data?.sources[id]?.status !== "ok");
  const allUnconfigured = data && INSIGHT_KEYS.every((id) => data.sources[id]?.status === "unconfigured");
  const notices = data && remaining.length ? (
    <ul className={`col-span-full divide-y divide-line rounded-lg border border-line bg-surface ${
      reports.length % 2 === 1 ? "sm:col-span-1" : ""
    }`}>
      {remaining.map((id) => (
        <SourceNotice key={id} id={id} source={data.sources[id]} now={now} />
      ))}
    </ul>
  ) : null;

  return (
    <section aria-labelledby="insights-heading" aria-busy={loading} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h2 id="insights-heading" className="text-lg font-bold">Platform insights</h2>
        <div className="flex items-center gap-3 text-xs text-ink-muted">
          {reports.length ? (
            <span className="sr-only sm:not-sr-only sm:border-r sm:border-line-strong sm:pr-3">
              Readings cached up to 5 min
            </span>
          ) : null}
          <span role="status">
            {loading ? (data ? "Refreshing insights…" : "Loading insights…") :
              data && !error ? `${reports.length} of ${INSIGHT_KEYS.length} reporting` : null}
          </span>
        </div>
      </div>
      {error ? (
        <p role="alert" className="rounded-md border border-line bg-warn-tint px-4 py-3 text-sm">
          {data
            ? `Could not refresh insights. Showing the snapshot from ${formatAgo(data.generatedAt, now)}.`
            : "Platform insights are unavailable. Refresh to try again."}
        </p>
      ) : null}
      {allUnconfigured ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 text-ink-muted">
            Not configured: {INSIGHT_KEYS.map((id) => SOURCES[id].name).join(", ")}
          </summary>
          {notices}
        </details>
      ) : data ? (
        <div className={`grid gap-2.5 sm:grid-cols-2 sm:gap-3 ${
          reports.length > 1 ? "min-[360px]:grid-cols-2" : ""
        }`}>
          {reports.map(({ id, source }) => (
            <SourceCard key={id} id={id} source={source} now={now} />
          ))}
          {notices}
        </div>
      ) : null}
    </section>
  );
}
