'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, CircleSlash, Loader2, X } from 'lucide-react';
import type { HealthSnapshot, ServiceHealth, ServiceStatus } from '@web/lib/adminApi';
import { formatAgo, formatIstTime, formatLatency } from '@web/lib/adminFormat';

/** Status never travels by colour alone — every row carries an icon and a word. */
const PRESENTATION: Record<
  ServiceStatus,
  { label: string; text: string; dot: string; Icon: typeof Check; rank: number }
> = {
  down: { label: 'Down', text: 'text-down', dot: 'bg-down', Icon: X, rank: 0 },
  unconfigured: {
    label: 'Not set',
    text: 'text-ink-muted',
    dot: 'bg-ink-faint',
    Icon: CircleSlash,
    rank: 2,
  },
  degraded: {
    label: 'Slow',
    text: 'text-warn',
    dot: 'bg-warn',
    Icon: AlertTriangle,
    rank: 1,
  },
  ok: { label: 'Healthy', text: 'text-ok', dot: 'bg-ok', Icon: Check, rank: 3 },
};

export default function HealthRail({
  health,
  loading,
  error,
  focusService,
  now,
}: {
  health: HealthSnapshot | null;
  loading: boolean;
  error: string | null;
  focusService?: string | null;
  now: number;
}) {
  const announcement = useStatusChangeAnnouncement(health);
  const [mobileOpen, setMobileOpen] = useState(Boolean(focusService));
  const hasHealth = !!health;

  useEffect(() => {
    if (!hasHealth || !focusService) return;
    const frame = window.requestAnimationFrame(() => {
      const row = document.getElementById(`health-service-${focusService}`);
      row?.scrollIntoView({ block: 'center' });
      row?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusService, hasHealth]);

  const services = health
    ? [...health.services].sort(
        (a, b) =>
          PRESENTATION[a.status].rank - PRESENTATION[b.status].rank ||
          a.name.localeCompare(b.name),
      )
    : [];
  const issues = services.filter((service) => service.status !== 'ok');

  return (
    <section aria-labelledby="health-heading" className="rounded-lg border border-line bg-surface shadow-soft">
      <header className="flex items-center justify-between gap-2 px-4 py-2 xl:pt-4">
        <div className="min-w-0">
          <h2 id="health-heading" className="font-display text-base font-bold text-ink">
            Service health
          </h2>
          {!mobileOpen && issues.length > 0 ? (
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs xl:hidden">
              <span className="break-all font-mono">{issues[0].name}</span>
              <span className={`font-semibold ${PRESENTATION[issues[0].status].text}`}>
                {PRESENTATION[issues[0].status].label}
              </span>
              {issues.length > 1 ? <span>+ {issues.length - 1} more</span> : null}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {loading && !health ? (
            <Loader2 className="h-4 w-4 animate-spin text-ink-faint" aria-hidden="true" />
          ) : (
            <Summary health={health} />
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-expanded={mobileOpen}
            aria-controls="health-list"
            className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-muted xl:hidden"
          >
            <span className="sr-only">
              {mobileOpen ? 'Hide service list' : 'Show service list'}
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${mobileOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      {/* Announces transitions only. A refresh that changed nothing stays silent. */}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {error ? (
        <p role="alert" className="px-4 py-3 text-sm text-down">
          {health ? 'Could not refresh health. Showing the last check. ' : null}{error}
        </p>
      ) : null}

      <div id="health-list" className={mobileOpen ? '' : 'hidden xl:block'}>
        {services.length > 0 ? (
          <div aria-hidden="true" className="flex gap-1 px-4 pb-3 pt-1">
            {services.map((service) => (
              <span key={service.name} className={`h-1.5 flex-1 rounded-full ${PRESENTATION[service.status].dot}`} />
            ))}
          </div>
        ) : null}
        <ul className="divide-y divide-line">
          {services.map((service) => (
            <HealthRow
              key={service.name}
              service={service}
              focused={service.name === focusService}
            />
          ))}
          {!health && !error
            ? Array.from({ length: 5 }).map((_, index) => (
                <li key={index} className="px-4 py-3">
                  <span className="block h-4 w-2/3 rounded bg-surface-2" />
                </li>
              ))
            : null}
        </ul>

        <footer className="border-t border-line px-4 py-3 text-xs text-ink-muted">
          {health ? (
            <>
              Checked {formatAgo(health.checkedAt, now)} ·{' '}
              <span className="font-mono">{formatIstTime(health.checkedAt)}</span>
            </>
          ) : (
            loading ? 'Checking services…' : 'No health check available'
          )}
        </footer>
      </div>
    </section>
  );
}

function Summary({ health }: { health: HealthSnapshot | null }) {
  if (!health) return null;
  const { ok, total, down } = health.summary;
  if (!total) return <span className="text-xs text-ink-muted">No services</span>;
  const allWell = ok === total;

  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
        allWell ? 'bg-ok-tint text-ok' : down ? 'bg-down-tint text-down' : 'bg-warn-tint text-warn'
      }`}
    >
      {allWell ? `All ${total} healthy` : `${ok}/${total} healthy`}
    </span>
  );
}

function HealthRow({
  service,
  focused,
}: {
  service: ServiceHealth;
  focused: boolean;
}) {
  const { label, text, dot, Icon } = PRESENTATION[service.status];

  return (
    <li
      id={`health-service-${service.name}`}
      tabIndex={-1}
      className={`flex items-center gap-2 px-4 py-2.5 ${focused ? 'bg-profile-tint ring-1 ring-inset ring-profile' : ''}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words font-mono text-xs text-ink">
        {service.name}
      </span>
      <span className="shrink-0 font-mono text-[0.7rem] tabular-nums text-ink-muted">
        {formatLatency(service.latencyMs)}
      </span>
      <span title={service.detail ?? undefined} className={`inline-flex shrink-0 items-center gap-1 text-[0.7rem] font-semibold ${text}`}>
        <Icon className="h-3 w-3" aria-hidden="true" />
        {label}
      </span>
    </li>
  );
}

/** Builds a sentence for the live region whenever a service changes state. */
function useStatusChangeAnnouncement(health: HealthSnapshot | null): string {
  const previous = useRef<Map<string, ServiceStatus> | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (!health) return;
    const current = new Map(health.services.map((s) => [s.name, s.status]));

    if (previous.current) {
      const changes = health.services
        .filter((s) => previous.current?.get(s.name) !== s.status)
        .map((s) => `${s.name} is ${PRESENTATION[s.status].label.toLowerCase()}`);
      if (changes.length) setAnnouncement(changes.join(', '));
    }

    previous.current = current;
  }, [health]);

  return announcement;
}
