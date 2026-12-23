'use client';

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { toDelta } from '@web/lib/adminFormat';

type Domain = 'events' | 'groups' | 'split' | 'vibes' | 'profile';

const ACCENT: Record<Domain, string> = {
  events: 'bg-events',
  groups: 'bg-groups',
  split: 'bg-split',
  vibes: 'bg-vibes',
  profile: 'bg-profile',
};

/**
 * A headline number with the one thing that makes it actionable: how it moved
 * against the previous window of the same length.
 */
export default function StatCard({
  label,
  value,
  valueTitle,
  sub,
  current,
  previous,
  windowLabel,
  domain,
  deltaUnit,
}: {
  label: string;
  value: string;
  /** Exact figure behind an abbreviated `value`, shown on hover. */
  valueTitle?: string;
  sub: string;
  current?: number;
  previous?: number;
  windowLabel: string;
  domain: Domain;
  deltaUnit?: string;
}) {
  const delta = current != null && previous != null ? toDelta(current, previous) : null;
  const Icon =
    delta?.direction === 'up' ? ArrowUpRight : delta?.direction === 'down' ? ArrowDownRight : Minus;
  const tone =
    delta?.direction === 'up'
      ? 'text-ok'
      : delta?.direction === 'down'
        ? 'text-down'
        : 'text-ink-muted';

  const unit = deltaUnit ? ` ${deltaUnit}` : '';

  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-3.5 [overflow-wrap:anywhere]">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span className={`h-2 w-2 shrink-0 rounded-full ${ACCENT[domain]}`} aria-hidden="true" />
        {label}
      </p>
      <p
        className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink"
        title={valueTitle}
      >
        <span aria-hidden={!!valueTitle}>{value}</span>
        {valueTitle ? <span className="sr-only">{valueTitle}</span> : null}
      </p>
      {delta ? (
        <p className={`mt-1 flex flex-wrap items-center gap-x-1 text-xs font-semibold ${tone}`}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          <span aria-hidden="true">{delta.label}{unit}</span>
          <span className="sr-only">{delta.spoken}{unit} vs previous {windowLabel}</span>
        </p>
      ) : null}
      {current != null ? <p className="mt-2 text-xs text-ink-muted">{sub}</p> : null}
    </div>
  );
}
