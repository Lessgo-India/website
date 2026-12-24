'use client';

import { Sparkles } from 'lucide-react';
import type { AdminStats } from '@web/lib/adminApi';
import { formatCount } from '@web/lib/adminFormat';

/**
 * The five numbers that answer "how big is Lessgo right now".
 *
 * Shared across views, separate from the rolling window and source periods.
 */
export default function TotalsCard({ data }: { data: AdminStats | null }) {
  const totals = [
    {
      label: 'Users in graph',
      value: formatCount(data?.users.inGraph),
      hint: 'Everyone in the contacts graph',
    },
    { label: 'Events', value: formatCount(data?.events.total), hint: 'Ever created' },
    { label: 'Profiles', value: formatCount(data?.users.total), hint: 'Completed signups' },
    { label: 'Groups', value: formatCount(data?.groups.total), hint: 'Ever created' },
    { label: 'Vibes', value: formatCount(data?.vibes.total), hint: 'Ever posted' },
  ];

  return (
    <section
      aria-labelledby="totals-heading"
      className="gold-surface relative isolate overflow-hidden rounded-lg bg-surface p-4"
    >
      <span
        aria-hidden="true"
        className="gold-ring pointer-events-none absolute inset-0 rounded-lg"
      />

      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-gold" aria-hidden="true" />
        <h2 id="totals-heading" className="font-display text-base font-bold text-gold">
          All time, at a glance
        </h2>
      </div>

      <dl className="mt-2 divide-y divide-line text-sm">
        {totals.map((total) => (
          <div key={total.label} className="flex items-baseline justify-between gap-3 py-1.5 last:pb-0">
            <dt className="text-ink-muted" title={total.hint}>
              {total.label}<span className="sr-only">: {total.hint}</span>
            </dt>
            <dd className="font-semibold tabular-nums text-ink">{total.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
