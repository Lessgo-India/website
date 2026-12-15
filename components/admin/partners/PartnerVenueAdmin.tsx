'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, ExternalLink, Eye, EyeOff, Loader2, MapPin, RefreshCw } from 'lucide-react';
import AdminConfirmDialog from '@ui/admin/AdminConfirmDialog';
import WindowPicker, { type WindowOption } from '@ui/admin/WindowPicker';
import { usePartnerQuery } from '@ui/partner/usePartnerQuery';
import { getAdminVenueOverview, getAdminVenueStats, setAdminVenueVisibility } from '@web/lib/adminPartnersApi';
import { publicVenueUrl } from '@web/lib/partner/config';
import { formatCount, formatDateTime, formatInr, formatRelative } from '@web/lib/partner/format';
import { describeDistrict } from '@web/lib/partner/indiaGeo';
import type { AdminVenueOutlet, AdminVenueOverview, VenueBookingCounts, VenueBookingStatus } from '@web/lib/partner/types';
import { APPROVAL_DETAILS, BOOKING_STATUS_LABELS, BOOKING_TYPE_DETAILS } from '@web/lib/partner/venueCatalog';
import { PUBLISH_REQUIREMENT_LABELS } from '@web/lib/partner/venueRules';
import { adminCard, adminDangerButton, adminHint, adminInput, adminLabel, adminSecondaryButton, SectionHeading } from './partnerAdminUi';

type VenueWindow = 7 | 30 | 90;

const VENUE_WINDOWS: readonly WindowOption<VenueWindow>[] = [
  { days: 7, label: '7d', description: 'Last 7 days' },
  { days: 30, label: '30d', description: 'Last 30 days' },
  { days: 90, label: '90d', description: 'Last 90 days' },
];

const STATUS_ORDER: readonly VenueBookingStatus[] = ['confirmed', 'completed', 'pending', 'cancelled', 'declined', 'no_show', 'expired'];

function StatusCounts({ counts }: { counts: VenueBookingCounts }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Bookings by status">
      {STATUS_ORDER.map((status) => (
        <li key={status} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-ink-muted">
          {BOOKING_STATUS_LABELS[status]} <span className="font-semibold text-ink">{formatCount(counts.byStatus[status] ?? 0)}</span>
        </li>
      ))}
    </ul>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md border border-line p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 font-display text-xl font-extrabold text-ink">{value}</p>
      {hint ? <p className="text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function ErrorRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <p role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-down bg-down-tint px-4 py-3 text-sm text-ink">
      {message}
      <button type="button" onClick={onRetry} className={adminSecondaryButton}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
      </button>
    </p>
  );
}

// ── One partner ─────────────────────────────────────────────────────────────

function pageState(page: AdminVenueOverview['page']): { label: string; className: string } {
  if (page.hidden) return { label: 'Hidden by Lessgo', className: 'bg-down-tint text-down' };
  if (!page.exists) return { label: 'No page yet', className: 'bg-surface-2 text-ink-muted' };
  if (page.published) return { label: 'Live', className: 'bg-ok-tint text-ok' };
  return { label: 'Draft', className: 'bg-warn-tint text-warn' };
}

/**
 * Admin → Partners → partner: their Partner page (live, draft or hidden by
 * Lessgo), hiding it from the app with a reason, each outlet's booking setup
 * and booking stats for a window.
 */
export function PartnerVenueCard({
  partnerId,
  handle,
  brandName,
  actor,
  onChanged,
}: {
  partnerId: string;
  handle: string;
  brandName: string;
  actor: string;
  onChanged: (message: string) => void;
}) {
  const [days, setDays] = useState<VenueWindow>(30);
  const query = usePartnerQuery(() => getAdminVenueOverview(partnerId, days), `${partnerId}:venue:${days}`);
  const overview = query.data;

  return (
    <section aria-labelledby="partner-venue-heading" className={`${adminCard} p-5`}>
      <SectionHeading action={<WindowPicker value={days} onChange={setDays} options={VENUE_WINDOWS} disabled={query.loading && !overview} />}>
        <span id="partner-venue-heading">Partner page &amp; bookings</span>
      </SectionHeading>
      {query.error && !overview ? <ErrorRow message={query.error} onRetry={query.reload} /> : null}
      {!overview ? (
        query.error ? null : <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <div className="space-y-6">
          <PageStatus
            overview={overview}
            handle={handle}
            brandName={brandName}
            actor={actor}
            onChanged={(next, message) => {
              query.setData(() => (next.stats.days === days ? next : { ...next, stats: overview.stats }));
              query.reload();
              onChanged(message);
            }}
          />
          <OutletList outlets={overview.outlets} days={days} />
          <VenueStats stats={overview.stats} />
        </div>
      )}
    </section>
  );
}

function PageStatus({
  overview,
  handle,
  brandName,
  actor,
  onChanged,
}: {
  overview: AdminVenueOverview;
  handle: string;
  brandName: string;
  actor: string;
  onChanged: (overview: AdminVenueOverview, message: string) => void;
}) {
  const { page } = overview;
  const state = pageState(page);
  const [hiding, setHiding] = useState(false);
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState<'hide' | 'show' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = page.published && !page.hidden;

  async function apply(hidden: boolean) {
    setBusy(true);
    setError(null);
    try {
      const next = await setAdminVenueVisibility(overview.partnerId, hidden ? { hidden, reason: reason.trim() } : { hidden }, { actor });
      setConfirming(null);
      setHiding(false);
      setReason('');
      onChanged(next, hidden ? `${brandName}’s Partner page is hidden from the app.` : `${brandName}’s Partner page is back in the app.`);
    } catch (caught) {
      setConfirming(null);
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${state.className}`}>{state.label}</span>
            {page.venueTypeLabel ? <span className="text-sm font-semibold text-ink">{page.venueTypeLabel}</span> : null}
            {page.updatedAt ? (
              <span className="text-xs text-ink-muted" title={formatDateTime(page.updatedAt)}>
                edited {formatRelative(page.updatedAt)}
              </span>
            ) : null}
          </p>
          {page.hidden ? (
            <p className="mt-2 text-sm text-ink">
              Hidden by {page.hidden.by} {formatRelative(page.hidden.at)}
              {page.hidden.reason ? <span className="block text-ink-muted">“{page.hidden.reason}”</span> : null}
            </p>
          ) : null}
          {!page.exists ? (
            <p className="mt-2 text-sm text-ink-muted">The partner hasn’t made a Partner page yet; they build it in their portal.</p>
          ) : null}
          {page.exists && page.completeness.missing.length > 0 ? (
            <p className="mt-2 text-sm text-ink-muted">
              Missing to publish: {page.completeness.missing.map((requirement) => PUBLISH_REQUIREMENT_LABELS[requirement]).join(' · ')}
            </p>
          ) : null}
          {live ? (
            <a
              href={publicVenueUrl(handle)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-profile hover:underline"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              View public page
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </div>
        {page.hidden ? (
          <button type="button" onClick={() => setConfirming('show')} className={adminSecondaryButton}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            Show in the app again
          </button>
        ) : page.exists && !hiding ? (
          <button type="button" onClick={() => setHiding(true)} className={adminDangerButton}>
            <EyeOff className="h-4 w-4" aria-hidden="true" />
            Hide from the app
          </button>
        ) : null}
      </div>

      {hiding ? (
        <div className={`${adminCard} mt-4 p-4`}>
          <label htmlFor="venue-hide-reason" className={adminLabel}>
            Why hide {brandName}’s page?
          </label>
          <textarea
            id="venue-hide-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. The cover photo shows another business — replace it and write to us."
            aria-describedby="venue-hide-hint"
            className={`${adminInput} py-2`}
          />
          <p id="venue-hide-hint" className={adminHint}>
            The partner sees this in their portal. Groups can’t find the page, book or ask questions until you show it again.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setConfirming('hide')}
              disabled={busy || reason.trim().length < 5}
              className={adminDangerButton}
            >
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              Hide page
            </button>
            <button
              type="button"
              onClick={() => {
                setHiding(false);
                setReason('');
                setError(null);
              }}
              disabled={busy}
              className={adminSecondaryButton}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-down">
          {error}
        </p>
      ) : null}

      <AdminConfirmDialog
        open={confirming === 'hide'}
        title={`Hide ${brandName}’s Partner page?`}
        body={`It leaves the app straight away: no listing, bookings, questions or event venues. The partner sees: “${reason.trim()}”`}
        confirmLabel="Hide page"
        destructive
        busy={busy}
        onCancel={() => setConfirming(null)}
        onConfirm={() => void apply(true)}
      />
      <AdminConfirmDialog
        open={confirming === 'show'}
        title={`Show ${brandName}’s Partner page again?`}
        body={
          page.published
            ? 'It’s back in the app straight away, and outlets that are set up take bookings again.'
            : 'The page is unpublished, so it stays out of the app until the partner publishes it.'
        }
        confirmLabel="Show again"
        busy={busy}
        onCancel={() => setConfirming(null)}
        onConfirm={() => void apply(false)}
      />
    </div>
  );
}

function outletState(outlet: AdminVenueOutlet): { label: string; className: string } {
  if (!outlet.booking.configured) return { label: 'Bookings not set up', className: 'bg-surface-2 text-ink-muted' };
  if (!outlet.booking.enabled) return { label: 'Bookings off', className: 'bg-surface-2 text-ink-muted' };
  if (outlet.booking.problems.length > 0) return { label: 'Not bookable', className: 'bg-warn-tint text-warn' };
  return { label: 'Taking bookings', className: 'bg-ok-tint text-ok' };
}

function OutletList({ outlets, days }: { outlets: readonly AdminVenueOutlet[]; days: number }) {
  if (outlets.length === 0) {
    return <p className="text-sm text-ink-muted">No outlets — venue bookings are for partners whose groups visit in person.</p>;
  }
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-ink">Outlets</h3>
      <ul className="divide-y divide-line rounded-md border border-line">
        {outlets.map((outlet) => {
          const state = outletState(outlet);
          const type = outlet.booking.type ? BOOKING_TYPE_DETAILS[outlet.booking.type] : null;
          return (
            <li key={outlet.outletId} className="flex flex-wrap items-start gap-3 px-3 py-3 text-sm">
              <MapPin className={`mt-0.5 h-4 w-4 flex-none ${outlet.active ? 'text-events' : 'text-ink-faint'}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">
                  {outlet.name}
                  {!outlet.active ? <span className="ml-2 text-xs font-normal text-warn">paused</span> : null}
                </p>
                <p className="text-xs text-ink-muted">
                  {describeDistrict(outlet.districtId)}
                  {type ? ` · ${type.emoji} ${type.label}` : ''}
                  {outlet.booking.approval ? ` · ${APPROVAL_DETAILS[outlet.booking.approval].label}` : ''}
                </p>
                {outlet.booking.problems.length > 0 && outlet.booking.configured ? (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
                    {outlet.booking.problems.map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <div className="flex flex-none flex-col items-end gap-1">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${state.className}`}>{state.label}</span>
                <span className="text-xs text-ink-muted">
                  {formatCount(outlet.bookings)} booking{outlet.bookings === 1 ? '' : 's'} in {days} days
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function VenueStats({ stats }: { stats: AdminVenueOverview['stats'] }) {
  const { bookings, queries } = stats;
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-ink">
        Received in the last {stats.days} days
        <span className="ml-1 font-normal text-ink-muted">(since {formatDateTime(stats.from)})</span>
      </h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Figure label="Bookings" value={formatCount(bookings.total)} hint={`${formatCount(bookings.guests)} guests`} />
        <Figure label="Auto-declined" value={formatCount(bookings.autoDeclined)} />
        <Figure label="Upcoming" value={formatCount(stats.upcoming)} hint="Pending or confirmed, still ahead" />
        <Figure label="Advances received" value={formatInr(stats.advanceVerifiedMinor)} hint="Paid to the partner directly" />
        <Figure label="To refund" value={formatInr(stats.refundDueMinor)} hint="Owed back to guests" />
        <Figure
          label="Questions"
          value={formatCount(queries.open + queries.answered + queries.closed)}
          hint={`${queries.open} open · ${queries.answered} answered · ${queries.closed} closed`}
        />
      </div>
      <div className="mt-3">
        <StatusCounts counts={bookings} />
      </div>
    </div>
  );
}

// ── Across partners ─────────────────────────────────────────────────────────

/** Admin → Partners: Partner pages and venue bookings across Lessgo. */
export function VenueStatsCard() {
  const [days, setDays] = useState<VenueWindow>(30);
  const query = usePartnerQuery(() => getAdminVenueStats(days), `admin-venue-stats:${days}`);
  const stats = query.data;

  return (
    <section aria-labelledby="venue-stats-heading">
      <SectionHeading action={<WindowPicker value={days} onChange={setDays} options={VENUE_WINDOWS} disabled={query.loading && !stats} />}>
        <span id="venue-stats-heading">Partner pages &amp; venue bookings</span>
      </SectionHeading>
      {query.error && !stats ? <ErrorRow message={query.error} onRetry={query.reload} /> : null}
      {!stats ? (
        query.error ? null : <p className="text-sm text-ink-muted">Loading…</p>
      ) : (
        <div className={`${adminCard} grid gap-6 p-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]`}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Figure label="Pages live" value={formatCount(stats.pages.published)} />
              <Figure label="Drafts" value={formatCount(stats.pages.drafts)} />
              <Figure label="Hidden" value={formatCount(stats.pages.hidden)} hint="By Lessgo" />
              <Figure label="Outlets on" value={formatCount(stats.outlets.bookingsOn)} hint="Taking bookings" />
              <Figure label="Bookings" value={formatCount(stats.bookings.total)} hint={`${formatCount(stats.bookings.guests)} guests`} />
              <Figure label="Auto-declined" value={formatCount(stats.bookings.autoDeclined)} />
              <Figure label="Open questions" value={formatCount(stats.queries.open)} />
            </div>
            <StatusCounts counts={stats.bookings} />
            <p className={adminHint}>Bookings received in the last {stats.days} days; pages and outlets as they are now.</p>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">Most booked</h3>
            {stats.topPartners.length === 0 ? (
              <p className="text-sm text-ink-muted">No bookings in this window.</p>
            ) : (
              <ol className="divide-y divide-line rounded-md border border-line">
                {stats.topPartners.map((partner) => (
                  <li key={partner.partnerId}>
                    <Link
                      href={`/admin/partners/${encodeURIComponent(partner.partnerId)}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-surface-2"
                    >
                      <span className="min-w-0 truncate font-semibold text-ink">{partner.brandName}</span>
                      <span className="flex flex-none items-center gap-1 text-xs text-ink-muted">
                        {formatCount(partner.bookings)} booking{partner.bookings === 1 ? '' : 's'}
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
      {query.loading && stats ? (
        <p role="status" className="mt-2 inline-flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Updating…
        </p>
      ) : null}
    </section>
  );
}
