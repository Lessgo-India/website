'use client';

import { useMemo, useState } from 'react';
import { BarChart3, CalendarCheck, CalendarX2, IndianRupee, MessagesSquare, UserCheck } from 'lucide-react';
import { PARTNER_PORTAL_CONFIG } from '@web/lib/partner/config';
import { formatCount, formatDayLabel, formatInr } from '@web/lib/partner/format';
import { getVenueAnalytics, listPartnerOutlets } from '@web/lib/partner/partnerApi';
import type { VenueAnalytics, VenueBookingStatus } from '@web/lib/partner/types';
import { BOOKING_STATUS_LABELS, WEEKDAY_LABELS, WEEKDAYS } from '@web/lib/partner/venueCatalog';
import { formatClock } from '@web/lib/partner/venueRules';
import { useSignedInPartner } from './PartnerSessionProvider';
import { Card, DemoTag, EmptyState, ErrorNote, inputClass, LoadingBlock, PageHeader, SegmentedControl, StatTile } from './ui';
import { usePartnerQuery } from './usePartnerQuery';
import VenueBookingsTabs from './VenueBookingsTabs';

type WindowDays = '7' | '30' | '90' | '180';

const WINDOWS: readonly { value: WindowDays; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '180', label: '180 days' },
];

const STATUS_ORDER: readonly VenueBookingStatus[] = ['confirmed', 'completed', 'pending', 'cancelled', 'declined', 'no_show', 'expired'];

/** 18 → "18 min", 125 → "2 h 5 min", 1500 → "1 d 1 h". */
function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const rest = minutes % 60;
    return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
  }
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  return `${Math.floor(minutes / (24 * 60))} d${hours ? ` ${hours} h` : ''}`;
}

const hourLabel = (hour: number) => formatClock(`${String(hour).padStart(2, '0')}:00`);

/** Insights: how bookings and questions came in over a window (owners and managers). */
export default function VenueInsights() {
  const session = useSignedInPartner();
  const [days, setDays] = useState<WindowDays>('30');
  const [outletId, setOutletId] = useState('all');
  const outlets = usePartnerQuery(() => listPartnerOutlets(session), `${session.partner.id}:outlets`);
  const query = usePartnerQuery(
    () => getVenueAnalytics(session, { days: Number(days), ...(outletId !== 'all' ? { outletId } : {}) }),
    `${session.partner.id}:venue-analytics:${days}:${outletId}`,
  );
  const analytics = query.data;

  return (
    <>
      <PageHeader
        title="Venue bookings"
        description="How groups book you through Lessgo: when they come, what they book and how quickly they hear back."
        actions={PARTNER_PORTAL_CONFIG.useDummyData ? <DemoTag /> : undefined}
      />
      <VenueBookingsTabs />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <SegmentedControl label="Window" options={WINDOWS} value={days} onChange={setDays} />
        {(outlets.data?.length ?? 0) > 1 ? (
          <div>
            <label htmlFor="insights-outlet" className="sr-only">
              Outlet
            </label>
            <select
              id="insights-outlet"
              value={outletId}
              onChange={(event) => setOutletId(event.target.value)}
              className={`${inputClass} min-h-10 w-full py-1.5 sm:w-auto`}
            >
              <option value="all">All outlets</option>
              {(outlets.data ?? []).map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {analytics ? (
          <p className="text-sm text-ink-muted">
            {formatDayLabel(analytics.from)} – {formatDayLabel(analytics.to)} · received in that time
          </p>
        ) : null}
      </div>

      {query.error ? (
        <div className="mb-4">
          <ErrorNote message={query.error} onRetry={query.reload} />
        </div>
      ) : null}
      {!analytics ? query.loading ? <LoadingBlock /> : null : <InsightsBody analytics={analytics} showOutlets={outletId === 'all'} />}
    </>
  );
}

function InsightsBody({ analytics, showOutlets }: { analytics: VenueAnalytics; showOutlets: boolean }) {
  const { bookings, requests, advances, queries } = analytics;
  const answered = requests.accepted + requests.declined;
  if (bookings.total === 0 && queries.received === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Nothing in this window yet"
        body="Bookings and questions from groups show up here once they arrive. Try a longer window."
      />
    );
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatTile
          label="Bookings"
          icon={CalendarCheck}
          value={formatCount(bookings.total)}
          hint={`${formatCount(bookings.guests)} guests · ${bookings.averageParty} per booking on average`}
        />
        <StatTile
          label="Requests answered"
          icon={UserCheck}
          accent="text-ok"
          value={`${formatCount(answered)} of ${formatCount(answered + requests.unanswered)}`}
          hint={
            <>
              {requests.accepted} accepted · {requests.declined} declined · {requests.unanswered} unanswered
              {requests.medianMinutesToAnswer !== undefined ? (
                <span className="block">Median answer {formatMinutes(requests.medianMinutesToAnswer)}</span>
              ) : null}
            </>
          }
        />
        <StatTile
          label="Declined automatically"
          icon={CalendarX2}
          accent="text-warn"
          value={formatCount(bookings.autoDeclined)}
          hint="Arrived while the outlet or date declined bookings"
        />
        <StatTile
          label="Questions answered"
          icon={MessagesSquare}
          accent="text-vibes"
          value={`${formatCount(queries.answered)} of ${formatCount(queries.received)}`}
          hint={
            queries.medianMinutesToReply !== undefined ? `Median first reply ${formatMinutes(queries.medianMinutesToReply)}` : 'No replies yet'
          }
        />
        <StatTile
          label="Advances received"
          icon={IndianRupee}
          accent="text-ok"
          value={formatInr(advances.receivedMinor)}
          hint={`${formatInr(advances.refundDueMinor)} to refund · ${formatInr(advances.refundedMinor)} refunded`}
        />
        <Card title="By status">
          <dl className="-mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            {STATUS_ORDER.map((status) => (
              <div key={status} className="flex justify-between gap-2">
                <dt className="text-ink-muted">{BOOKING_STATUS_LABELS[status]}</dt>
                <dd className="font-semibold text-ink">{formatCount(bookings.byStatus[status] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card title="Bookings received">
        <DailyBookings daily={analytics.daily} />
      </Card>

      <Card title="Popular times">
        <PopularTimes popularTimes={analytics.popularTimes} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Most booked">
          <Ranking rows={analytics.units.map((unit) => ({ key: unit.unitName, label: unit.unitName, value: unit.bookings }))} empty="No bookings yet." />
        </Card>
        {showOutlets && analytics.outlets.length > 0 ? (
          <Card title="Outlets">
            <Ranking
              rows={analytics.outlets.map((outlet) => ({ key: outlet.outletId, label: outlet.outletName, value: outlet.bookings }))}
              empty="No bookings yet."
            />
          </Card>
        ) : null}
      </div>
    </div>
  );
}

/** Bars per day; weeks for windows longer than 45 days. */
function DailyBookings({ daily }: { daily: VenueAnalytics['daily'] }) {
  const buckets = useMemo(() => {
    if (daily.length <= 45) return daily.map((day) => ({ key: day.date, label: formatDayLabel(day.date), bookings: day.bookings, guests: day.guests }));
    const weeks: { key: string; label: string; bookings: number; guests: number }[] = [];
    // Whole weeks counted back from today, so the last bar ends today.
    for (let end = daily.length; end > 0; end -= 7) {
      const week = daily.slice(Math.max(0, end - 7), end);
      weeks.unshift({
        key: week[0].date,
        label: `${formatDayLabel(week[0].date)} – ${formatDayLabel(week[week.length - 1].date)}`,
        bookings: week.reduce((sum, day) => sum + day.bookings, 0),
        guests: week.reduce((sum, day) => sum + day.guests, 0),
      });
    }
    return weeks;
  }, [daily]);
  const max = Math.max(1, ...buckets.map((bucket) => bucket.bookings));
  const total = buckets.reduce((sum, bucket) => sum + bucket.bookings, 0);
  const weekly = daily.length > 45;
  return (
    <div>
      <div
        className={`flex h-44 items-end ${buckets.length > 31 ? 'gap-px' : 'gap-1'}`}
        role="img"
        aria-label={`${formatCount(total)} bookings received, ${weekly ? 'week by week' : 'day by day'}`}
      >
        {buckets.map((bucket) => (
          <div key={bucket.key} className="group relative flex h-full flex-1 flex-col justify-end">
            <div
              className={`w-full rounded-t-sm ${bucket.bookings ? 'bg-profile' : 'bg-surface-2'}`}
              style={{ height: bucket.bookings ? `${Math.max(4, (bucket.bookings / max) * 100)}%` : '2px' }}
            />
            <span className="pointer-events-none absolute -top-8 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-sm bg-ink px-2 py-1 text-[11px] text-bg group-hover:block">
              {bucket.label}: {bucket.bookings} booking{bucket.bookings === 1 ? '' : 's'} · {bucket.guests} guests
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-ink-muted">
        <span>{formatDayLabel(daily[0].date)}</span>
        <span>{weekly ? 'By week · ' : ''}Today</span>
      </div>
      <table className="sr-only">
        <caption>Bookings received per {weekly ? 'week' : 'day'}</caption>
        <thead>
          <tr>
            <th scope="col">{weekly ? 'Week' : 'Day'}</th>
            <th scope="col">Bookings</th>
            <th scope="col">Guests</th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((bucket) => (
            <tr key={bucket.key}>
              <th scope="row">{bucket.label}</th>
              <td>{bucket.bookings}</td>
              <td>{bucket.guests}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Weekday × hour of the visit (IST), shaded by how many bookings start then. */
function PopularTimes({ popularTimes }: { popularTimes: VenueAnalytics['popularTimes'] }) {
  if (popularTimes.length === 0) return <p className="text-sm text-ink-muted">No bookings in this window yet.</p>;
  const hours = popularTimes.map((cell) => cell.hour);
  const first = Math.min(...hours);
  const last = Math.max(...hours);
  const columns = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const counts = new Map(popularTimes.map((cell) => [`${cell.weekday}|${cell.hour}`, cell.bookings]));
  const max = Math.max(...popularTimes.map((cell) => cell.bookings));
  const busiest = popularTimes[0];
  return (
    <div>
      <p className="-mt-2 mb-3 text-sm text-ink-muted">
        Busiest: {WEEKDAY_LABELS[busiest.weekday]}s around {hourLabel(busiest.hour)} ({busiest.bookings} booking
        {busiest.bookings === 1 ? '' : 's'}). By when groups come, in IST.
      </p>
      {/* relative: the cells' sr-only labels are positioned, and must scroll with the table instead of widening the page. */}
      <div className="relative -mx-5 overflow-x-auto px-5">
        <table className="border-separate border-spacing-1 text-[11px]">
          <caption className="sr-only">Bookings by weekday and hour of the visit</caption>
          <thead>
            <tr>
              <td />
              {columns.map((hour) => (
                <th key={hour} scope="col" className="min-w-[2.25rem] px-0.5 text-center font-medium text-ink-muted">
                  {hourLabel(hour)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((weekday) => (
              <tr key={weekday}>
                <th scope="row" className="pr-2 text-left font-semibold text-ink-muted">
                  {WEEKDAY_LABELS[weekday].slice(0, 3)}
                </th>
                {columns.map((hour) => {
                  const count = counts.get(`${weekday}|${hour}`) ?? 0;
                  return (
                    <td
                      key={hour}
                      title={`${WEEKDAY_LABELS[weekday]} ${hourLabel(hour)}: ${count} booking${count === 1 ? '' : 's'}`}
                      className="h-8 rounded-sm text-center align-middle font-semibold"
                      style={{
                        backgroundColor: count ? `color-mix(in srgb, var(--profile) ${Math.round(20 + (count / max) * 80)}%, transparent)` : 'var(--surface-2)',
                        color: count / max > 0.55 ? 'var(--profile-on)' : 'var(--ink)',
                      }}
                    >
                      {count || <span className="sr-only">0</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Ranking({ rows, empty }: { rows: { key: string; label: string; value: number }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-ink-muted">{empty}</p>;
  const top = rows.slice(0, 8);
  const max = Math.max(1, ...top.map((row) => row.value));
  return (
    <ol className="space-y-3">
      {top.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 flex-1 truncate text-ink">{row.label}</span>
            <span className="shrink-0 font-mono text-xs text-ink-muted">
              {formatCount(row.value)} booking{row.value === 1 ? '' : 's'}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface-2" aria-hidden="true">
            <div className="h-2 rounded-full bg-profile" style={{ width: `${(row.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
