import { adminRequest } from "./adminApi";
import type { WindowDays } from "./adminFormat";

export const INSIGHT_KEYS = ["sentry", "cloudflare", "googlePlay", "firebase"] as const;
export type InsightKey = (typeof INSIGHT_KEYS)[number];

export interface InsightMetric {
  label: string;
  value: number;
  unit: "count" | "percent" | "bytes";
  series?: { date: string; value: number }[];
}

export interface InsightSource {
  status: "ok" | "unconfigured" | "empty" | "unavailable";
  checkedAt: string | null;
  period: string;
  message: string | null;
  consoleUrl: string | null;
  metrics: InsightMetric[];
}

export interface AdminInsights {
  generatedAt: string;
  days: WindowDays;
  sources: Partial<Record<InsightKey, InsightSource>>;
}

function consoleLink(key: InsightKey, value: string | null): string | null {
  if (typeof value !== "string" || !value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname;
  switch (key) {
    case "sentry":
      return /^(?:[a-z0-9-]+\.)?sentry\.io$/.test(host) ? url.href : null;
    case "cloudflare":
      return host === "dash.cloudflare.com" ? url.href : null;
    case "googlePlay":
      return host === "play.google.com" && /^\/console(?:\/|$)/.test(url.pathname)
        ? url.href : null;
    case "firebase":
      return host === "console.firebase.google.com" || host === "analytics.google.com"
        ? url.href : null;
  }
}

function validMetric(metric: InsightMetric): boolean {
  if (
    !metric || typeof metric.label !== "string" || !metric.label.trim() ||
    !["count", "percent", "bytes"].includes(metric.unit)
  ) return false;
  const validValue = (value: number) =>
    Number.isFinite(value) && value >= 0 && (metric.unit !== "percent" || value <= 100);
  if (!validValue(metric.value)) return false;
  if (metric.series === undefined) return true;
  return Array.isArray(metric.series) && metric.series.every((point) =>
    point && typeof point.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(point.date) &&
    Number.isFinite(Date.parse(point.date)) && validValue(point.value),
  );
}

function validTimestamp(value: string): boolean {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export async function getAdminInsights(days: WindowDays): Promise<AdminInsights> {
  const data = await adminRequest<AdminInsights>(`/gateway/insights?days=${days}`);
  if (
    data?.days !== days || !validTimestamp(data.generatedAt) ||
    !data.sources || typeof data.sources !== "object" || Array.isArray(data.sources)
  ) {
    throw new Error("The gateway returned an invalid insights snapshot.");
  }

  // A missing or malformed provider must not hide the other three.
  const sources: AdminInsights["sources"] = {};
  for (const key of INSIGHT_KEYS) {
    const source = data.sources[key];
    if (!source) continue;
    if (
      !["ok", "unconfigured", "empty", "unavailable"].includes(source.status) ||
      typeof source.period !== "string" ||
      (source.checkedAt !== null && !validTimestamp(source.checkedAt)) ||
      (source.message !== null && typeof source.message !== "string") ||
      !Array.isArray(source.metrics) || !source.metrics.every(validMetric)
    ) {
      sources[key] = {
        status: "unavailable", checkedAt: null, period: "", consoleUrl: null,
        message: "The gateway returned invalid data for this source.", metrics: [],
      };
      continue;
    }
    sources[key] = {
      ...source,
      status: source.status === "ok" && !source.metrics.length ? "empty" : source.status,
      consoleUrl: consoleLink(key, source.consoleUrl),
    };
  }
  return { generatedAt: data.generatedAt, days, sources };
}
