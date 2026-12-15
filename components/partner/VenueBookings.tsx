'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarCheck, Clock, Loader2, Phone, Ticket, Users } from 'lucide-react';
import { PARTNER_PORTAL_CONFIG } from '@web/lib/partner/config';
import { formatDateTime, formatDayLabel, formatInr, formatRelative, formatTimeOfDay } from '@web/lib/partner/format';
import {
  actOnVenueBooking,
  getVenueBooking,
  listPartnerOutlets,
  listVenueBookings,
} from '@web/lib/partner/partnerApi';
import { onlineAdvanceLabel, onlineAdvanceState, type OnlineAdvanceState } from '@web/lib/partner/onlinePayments';
import { can } from '@web/lib/partner/rules';
import type {
  PartnerBookingAction,
  PartnerVenueBooking,
  VenueBookingActor,
  VenueBookingPayment,
  VenueBookingStatus,
} from '@web/lib/partner/types';
import {
  APPROVAL_DETAILS,
  BOOKING_STATUS_LABELS,
  BOOKING_TYPE_DETAILS,
  PARTNER_BOOKING_ACTION_LABELS,
  PAYMENT_MODE_DETAILS,
  PAYMENT_STATUS_LABELS,
} from '@web/lib/partner/venueCatalog';
import { addDays, BOOKING_SETUP_LIMITS, isAdvanceMode, istDay } from '@web/lib/partner/venueRules';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  Card,
  DemoTag,
  Dialog,
  EmptyState,
  ErrorNote,
  hintClass,
  inputClass,
  labelClass,
  LoadingBlock,
  PageHeader,
  primaryButtonClass,
  secondaryButtonClass,
  SegmentedControl,
  ToggleChip,
} from './ui';
import { usePartnerQuery } from './usePartnerQuery';
import VenueBookingsTabs from './VenueBookingsTabs';

type RangePreset = 'today' | 'next7' | 'next30' | 'past30';

const RANGE_OPTIONS: readonly { value: RangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'next7', label: 'Next 7 days' },
  { value: 'next30', label: 'Next 30 days' },
  { value: 'past30', label: 'Past 30 days' },
];

function rangeOf(preset: RangePreset, today: string): { from: string; to: string } {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'next7':
      return { from: today, to: addDays(today, 6) };
    case 'next30':
      return { from: today, to: addDays(today, 30) };
    case 'past30':
      return { from: addDays(today, -30), to: today };
  }
}

const STATUS_FILTERS: readonly VenueBookingStatus[] = ['pending', 'confirmed', 'completed', 'no_show', 'cancelled', 'declined', 'expired'];

const STATUS_TONE: Record<VenueBookingStatus, string> = {
  pending: 'bg-warn-tint text-warn',
  confirmed: 'bg-ok-tint text-ok',
  completed: 'bg-profile-tint text-profile',
  no_show: 'bg-down-tint text-down',
  cancelled: 'bg-surface-2 text-ink-muted',
  declined: 'bg-surface-2 text-ink-muted',
  expired: 'bg-surface-2 text-ink-muted',
};

/** The booking's status; "Auto-declined" when the outlet or date declined it on arrival. */
export function BookingStatusBadge({ status, autoDeclined = false }: { status: VenueBookingStatus; autoDeclined?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_TONE[status]}`}>
      {status === 'confirmed' ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {status === 'declined' && autoDeclined ? 'Auto-declined' : BOOKING_STATUS_LABELS[status]}
    </span>
  );
}

const PAYMENT_TONE: Record<VenueBookingPayment['status'], string> = {
  not_required: 'bg-surface-2 text-ink-muted',
  due: 'bg-warn-tint text-warn',
  submitted: 'bg-profile-tint text-profile',
  verified: 'bg-ok-tint text-ok',
  refund_due: 'bg-down-tint text-down',
  refunded: 'bg-surface-2 text-ink-muted',
};

/** Shorter than PAYMENT_STATUS_LABELS, for the table. */
const PAYMENT_STATUS_SHORT: Record<VenueBookingPayment['status'], string> = {
  not_required: 'Nothing due',
  due: 'Advance due',
  submitted: 'Paid · to verify',
  verified: 'Advance received',
  refund_due: 'Refund due',
  refunded: 'Refunded',
};

const ONLINE_TONE: Record<OnlineAdvanceState, string> = {
  none: 'bg-surface-2 text-ink-muted',
  due: 'bg-warn-tint text-warn',
  failed_try: 'bg-warn-tint text-warn',
  paid: 'bg-ok-tint text-ok',
  refund_pending: 'bg-profile-tint text-profile',
  refund_failed: 'bg-down-tint text-down',
  refunded: 'bg-surface-2 text-ink-muted',
};

/** "Advance due · ₹600", "Paid online · ₹800", "Pay at venue · ₹1,200", "Free". */
function paymentSummary(payment: VenueBookingPayment, short: boolean): { label: string; amount?: string; tone: string } {
  if (payment.mode === 'free') return { label: 'Free', tone: PAYMENT_TONE.not_required };
  if (payment.mode === 'online_prepay') {
    const state = onlineAdvanceState(payment);
    return {
      // A failed refund's instructions get their own note in the booking.
      label: onlineAdvanceLabel(payment, { detailed: !short && state !== 'refund_failed', formatTime: formatDateTime }),
      ...(payment.advanceMinor > 0 && state !== 'none' ? { amount: formatInr(payment.advanceMinor) } : {}),
      tone: ONLINE_TONE[state],
    };
  }
  if (payment.mode === 'pay_at_venue') {
    return {
      label: 'Pay at venue',
      ...(payment.totalMinor > 0 ? { amount: formatInr(payment.totalMinor) } : {}),
      tone: PAYMENT_TONE.not_required,
    };
  }
  return {
    label: (short ? PAYMENT_STATUS_SHORT : PAYMENT_STATUS_LABELS)[payment.status],
    // An auto-declined booking owes nothing, whatever its advance would be.
    ...(payment.advanceMinor > 0 && payment.status !== 'not_required' ? { amount: formatInr(payment.advanceMinor) } : {}),
    tone: PAYMENT_TONE[payment.status],
  };
}

/** The table's compact badge (with the amount), or the full status for the booking details. */
function PaymentBadge({ payment, detailed = false }: { payment: VenueBookingPayment; detailed?: boolean }) {
  const summary = paymentSummary(payment, !detailed);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${detailed ? '' : 'whitespace-nowrap'} ${summary.tone}`}
    >
      {summary.label}
      {summary.amount && !detailed ? <span className="font-bold">· {summary.amount}</span> : null}
    </span>
  );
}

function dayName(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  if (date === addDays(today, -1)) return 'Yesterday';
  return formatDayLabel(date);
}

function timeRange(booking: Pick<PartnerVenueBooking, 'type' | 'startsAt' | 'endsAt'>): string {
  const range = `${formatTimeOfDay(booking.startsAt)} – ${formatTimeOfDay(booking.endsAt)}`;
  return booking.type === 'day' ? `Full day · ${range}` : range;
}

function unitLine(booking: Pick<PartnerVenueBooking, 'type' | 'unitName' | 'quantity'>): string {
  if (booking.type === 'seat') return `${booking.quantity} × ${booking.unitName} seat${booking.quantity === 1 ? '' : 's'}`;
  return booking.quantity > 1 ? `${booking.quantity} × ${booking.unitName}` : booking.unitName;
}

/** `linkedBookingId`: ?booking=<id> from a notification — opened even when it's outside the filters. */
export default function VenueBookings({ linkedBookingId = null }: { linkedBookingId?: string | null }) {
  const session = useSignedInPartner();
  const router = useRouter();
  const pathname = usePathname();
  const cashier = session.user.role === 'cashier';
  const [today] = useState(() => istDay());
  const [preset, setPreset] = useState<RangePreset>('next7');
  const [outletId, setOutletId] = useState('all');
  const [statuses, setStatuses] = useState<VenueBookingStatus[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [linkedOpen, setLinkedOpen] = useState<string | null>(linkedBookingId);
  const [linked, setLinked] = useState(linkedBookingId);
  if (linkedBookingId !== linked) {
    // Another notification for this page: open its booking.
    setLinked(linkedBookingId);
    if (linkedBookingId) {
      setOpenId(null);
      setLinkedOpen(linkedBookingId);
    }
  }

  const outlets = usePartnerQuery(
    () => (cashier || !can(session.user.role, 'outlets') ? Promise.resolve([]) : listPartnerOutlets(session)),
    `${session.partner.id}:outlets:${cashier}`,
  );
  const range = rangeOf(preset, today);
  const query = usePartnerQuery(
    () =>
      listVenueBookings(session, {
        ...(outletId !== 'all' ? { outletId } : {}),
        ...(statuses.length ? { statuses } : {}),
        ...range,
      }),
    `${session.partner.id}:venue-bookings:${outletId}:${preset}:${statuses.join(',')}:${today}`,
  );

  const bookings = useMemo(() => {
    const rows = [...(query.data ?? [])];
    return preset === 'past30' ? rows.sort((a, b) => b.startsAt.localeCompare(a.startsAt)) : rows;
  }, [preset, query.data]);
  const pending = bookings.filter((booking) => booking.status === 'pending').length;
  const toVerify = bookings.filter((booking) => booking.actions.includes('verify_payment') && booking.payment.status === 'submitted').length;
  const acceptable = bookings.filter((booking) => booking.actions.includes('accept')).length;
  const refundsByHand = bookings.filter((booking) => onlineRefundFailed(booking.payment) && booking.actions.includes('mark_refunded')).length;
  const showOutlet = !cashier && outletId === 'all' && new Set(bookings.map((booking) => booking.outletId)).size > 1;
  const opened = bookings.find((booking) => booking.id === openId) ?? null;

  function replace(updated: PartnerVenueBooking) {
    query.setData((current) => (current ? current.map((booking) => (booking.id === updated.id ? updated : booking)) : current));
  }

  function closeBooking() {
    setOpenId(null);
    setLinkedOpen(null);
    // Drop ?booking= so a reload doesn't reopen it and the same notification opens it again.
    if (linkedBookingId) router.replace(pathname, { scroll: false });
  }

  return (
    <>
      <PageHeader
        title="Venue bookings"
        description={
          cashier
            ? 'Bookings groups made through Lessgo at your outlet. Check guests in as they arrive.'
            : 'Tables, slots, halls and seats groups booked through Lessgo at your outlets.'
        }
        actions={PARTNER_PORTAL_CONFIG.useDummyData ? <DemoTag /> : undefined}
      />
      <VenueBookingsTabs />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl label="Dates" options={RANGE_OPTIONS} value={preset} onChange={setPreset} />
        {!cashier && (outlets.data?.length ?? 0) > 1 ? (
          <div>
            <label htmlFor="venue-bookings-outlet" className="sr-only">
              Outlet
            </label>
            <select
              id="venue-bookings-outlet"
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
      </div>
      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Show statuses">
        {STATUS_FILTERS.map((status) => {
          const pressed = statuses.includes(status);
          return (
            <ToggleChip
              key={status}
              pressed={pressed}
              onClick={() => setStatuses((current) => (pressed ? current.filter((item) => item !== status) : [...current, status]))}
            >
              {BOOKING_STATUS_LABELS[status]}
            </ToggleChip>
          );
        })}
        {statuses.length > 0 ? (
          <button type="button" onClick={() => setStatuses([])} className="min-h-9 px-2 text-sm font-semibold text-profile hover:underline">
            Show all
          </button>
        ) : null}
      </div>

      {query.error ? (
        <div className="mb-4">
          <ErrorNote message={query.error} onRetry={query.reload} />
        </div>
      ) : null}

      <Card
        title={`${RANGE_OPTIONS.find((option) => option.value === preset)?.label ?? 'Bookings'} · ${bookings.length} booking${bookings.length === 1 ? '' : 's'}`}
        action={
          pending || toVerify || acceptable || refundsByHand ? (
            <p className="text-sm text-ink-muted">
              {[
                pending ? `${pending} pending` : null,
                toVerify ? `${toVerify} advance${toVerify === 1 ? '' : 's'} to verify` : null,
                acceptable ? `${acceptable} auto-declined you can still accept` : null,
                refundsByHand ? `${refundsByHand} refund${refundsByHand === 1 ? '' : 's'} to make yourself` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : undefined
        }
      >
        {query.loading && !query.data ? (
          <LoadingBlock />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon={CalendarCheck}
            title="No bookings here"
            body={
              statuses.length
                ? 'Nothing matches these statuses in this date range.'
                : 'When a group books through Lessgo, it shows up here with what to do next.'
            }
            action={
              can(session.user.role, 'bookings.setup') ? (
                <Link href="/partner/venue-bookings/setup" className="text-sm font-semibold text-profile hover:underline">
                  Check your booking setup
                </Link>
              ) : null
            }
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <caption className="sr-only">Venue bookings — select a reference to see details and actions</caption>
              <thead>
                <tr className="border-y border-line text-xs uppercase tracking-wide text-ink-muted">
                  <th scope="col" className="px-5 py-2.5 font-semibold">
                    Ref
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    When
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Guest
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Party
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Booked
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">
                    Payment
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {bookings.map((booking) => (
                  <tr key={booking.id} onClick={() => setOpenId(booking.id)} className="cursor-pointer transition-colors hover:bg-surface-2">
                    <td className="whitespace-nowrap px-5 py-3">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setOpenId(booking.id);
                        }}
                        className="font-mono text-xs font-semibold text-ink underline-offset-2 hover:underline"
                      >
                        {booking.ref}
                        <span className="sr-only">, open booking</span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span className="block font-semibold text-ink">{dayName(booking.date, today)}</span>
                      <span className="block text-xs text-ink-muted">{timeRange(booking)}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span className="block text-ink">{booking.holderDisplayName}</span>
                      <a
                        href={`tel:+91${booking.holderPhone}`}
                        onClick={(event) => event.stopPropagation()}
                        className="text-xs font-semibold text-profile hover:underline"
                      >
                        <span className="sr-only">Call {booking.holderDisplayName} on </span>
                        {booking.holderPhone}
                      </a>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{booking.partySize}</td>
                    <td className="max-w-[16rem] px-3 py-3">
                      <span className="block truncate text-ink">{unitLine(booking)}</span>
                      {showOutlet ? <span className="block truncate text-xs text-ink-muted">{booking.outletName}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <BookingStatusBadge status={booking.status} autoDeclined={booking.autoDeclined} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <PaymentBadge payment={booking.payment} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {opened ? (
        <BookingDialog key={opened.id} booking={opened} today={today} onClose={closeBooking} onUpdated={replace} />
      ) : linkedOpen ? (
        <LinkedBookingDialog key={linkedOpen} bookingId={linkedOpen} today={today} onClose={closeBooking} onUpdated={replace} />
      ) : null}
    </>
  );
}

/** A booking opened from a notification: fetched by id, since it may be outside the list's dates or filters. */
function LinkedBookingDialog({
  bookingId,
  today,
  onClose,
  onUpdated,
}: {
  bookingId: string;
  today: string;
  onClose: () => void;
  onUpdated: (booking: PartnerVenueBooking) => void;
}) {
  const session = useSignedInPartner();
  const linked = usePartnerQuery(() => getVenueBooking(session, bookingId), `${bookingId}:linked`);
  if (linked.data) return <BookingDialog booking={linked.data} today={today} onClose={onClose} onUpdated={onUpdated} />;
  return (
    <Dialog open title="Booking" onClose={onClose}>
      {linked.error ? (
        <ErrorNote message={linked.error} onRetry={linked.reload} />
      ) : (
        <p role="status" className="flex items-center gap-2 py-6 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Opening the booking…
        </p>
      )}
    </Dialog>
  );
}

/** Actions that ask for a reason or a second look before they're sent. */
const CONFIRMED_ACTIONS: readonly PartnerBookingAction[] = ['decline', 'cancel', 'verify_payment', 'no_show', 'mark_refunded'];
const DESTRUCTIVE_ACTIONS: readonly PartnerBookingAction[] = ['decline', 'cancel', 'no_show'];
/** Sent straight away (accept: no reason needed; a 409 slot_unavailable shows the server's message). */
const PRIMARY_ACTIONS: readonly PartnerBookingAction[] = ['confirm', 'accept', 'check_in'];

function BookingDialog({
  booking: initial,
  today,
  onClose,
  onUpdated,
}: {
  booking: PartnerVenueBooking;
  today: string;
  onClose: () => void;
  onUpdated: (booking: PartnerVenueBooking) => void;
}) {
  const session = useSignedInPartner();
  // The latest copy (fresh actions), falling back to the row while it loads.
  const fresh = usePartnerQuery(() => getVenueBooking(session, initial.id), `${initial.id}:detail`);
  const [acted, setActed] = useState<PartnerVenueBooking | null>(null);
  const booking = acted ?? fresh.data ?? initial;
  const [pendingAction, setPendingAction] = useState<PartnerBookingAction | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { payment } = booking;
  const needsReason = pendingAction === 'decline' || pendingAction === 'cancel';

  async function run(action: PartnerBookingAction) {
    if (needsReason && !reason.trim()) {
      setError('Tell the guest why — they see this reason.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await actOnVenueBooking(session, booking.id, {
        action,
        ...(action === 'decline' || action === 'cancel' ? { reason: reason.trim() } : {}),
      });
      setActed(updated);
      onUpdated(updated);
      setPendingAction(null);
      setReason('');
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function choose(action: PartnerBookingAction) {
    setError(null);
    if (CONFIRMED_ACTIONS.includes(action)) setPendingAction(action);
    else void run(action);
  }

  const amount = formatInr(payment.advanceMinor);
  const confirmText: Partial<Record<PartnerBookingAction, string>> = {
    decline: 'Decline this request? The guest gets your reason in the app.',
    cancel: 'Cancel this booking? The guest gets your reason in the app.',
    verify_payment: payment.upiRef
      ? `Check your bank or UPI app for ${amount} with UPI reference ${payment.upiRef} before marking it received.`
      : `The guest hasn’t shared a UPI reference yet. Only mark ${amount} as received if it reached your account.`,
    no_show: 'Mark that nobody from this group came? This can’t be undone.',
    mark_refunded:
      payment.mode === 'online_prepay'
        ? `The automatic refund didn’t go through. Mark the ${amount} advance as refunded only once you’ve paid the guest back yourself.`
        : `Mark the ${amount} advance as refunded to the guest?`,
  };
  if ((pendingAction === 'decline' || pendingAction === 'cancel') && (payment.status === 'submitted' || payment.status === 'verified')) {
    confirmText[pendingAction] = `${confirmText[pendingAction]} ${
      payment.mode === 'online_prepay'
        ? `The ${amount} online advance is refunded to the guest automatically.`
        : `The ${amount} advance then shows as a refund due.`
    }`;
  }

  const footer = pendingAction ? (
    <div className="space-y-3">
      <p className="text-sm text-ink">{confirmText[pendingAction]}</p>
      {needsReason ? (
        <div>
          <label htmlFor="booking-reason" className={labelClass}>
            Reason for the guest
          </label>
          <textarea
            id="booking-reason"
            rows={3}
            value={reason}
            maxLength={BOOKING_SETUP_LIMITS.reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={pendingAction === 'decline' ? 'Fully booked for a private event that evening.' : 'Kitchen maintenance — sorry for the trouble.'}
            className={`${inputClass} py-2.5`}
            aria-describedby="booking-reason-count"
          />
          <p id="booking-reason-count" className={`${hintClass} text-right`}>
            {reason.length} / {BOOKING_SETUP_LIMITS.reason}
          </p>
        </div>
      ) : null}
      {error ? <ErrorNote message={error} /> : null}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          onClick={() => {
            setPendingAction(null);
            setError(null);
          }}
          disabled={busy}
          className={secondaryButtonClass}
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => void run(pendingAction)}
          disabled={busy}
          className={
            DESTRUCTIVE_ACTIONS.includes(pendingAction)
              ? 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-down px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-55'
              : primaryButtonClass
          }
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {PARTNER_BOOKING_ACTION_LABELS[pendingAction]}
        </button>
      </div>
    </div>
  ) : booking.actions.length > 0 ? (
    <div className="space-y-3">
      {error ? <ErrorNote message={error} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {booking.actions.map((action) => (
          <button
            key={action}
            type="button"
            onClick={() => choose(action)}
            disabled={busy}
            className={PRIMARY_ACTIONS.includes(action) ? primaryButtonClass : secondaryButtonClass}
          >
            {busy && !CONFIRMED_ACTIONS.includes(action) ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {PARTNER_BOOKING_ACTION_LABELS[action]}
          </button>
        ))}
      </div>
    </div>
  ) : (
    <p className="text-sm text-ink-muted">Nothing to do on this booking.</p>
  );

  return (
    <Dialog
      open
      wide
      title={`Booking ${booking.ref}`}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <BookingStatusBadge status={booking.status} autoDeclined={booking.autoDeclined} />
          <span>Booked {formatRelative(booking.createdAt)}</span>
        </span>
      }
      onClose={onClose}
      busy={busy}
      footer={footer}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <section aria-labelledby="booking-visit">
          <h3 id="booking-visit" className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Visit
          </h3>
          <dl className="mt-2 space-y-2 text-sm">
            <DetailRow label="When">
              {dayName(booking.date, today) === formatDayLabel(booking.date)
                ? formatDayLabel(booking.date)
                : `${dayName(booking.date, today)} · ${formatDayLabel(booking.date)}`}
              <span className="block text-ink-muted">{timeRange(booking)}</span>
            </DetailRow>
            <DetailRow label="Outlet">{booking.outletName}</DetailRow>
            <DetailRow label="Booked">
              {unitLine(booking)}
              <span className="block text-ink-muted">{BOOKING_TYPE_DETAILS[booking.type].label}</span>
            </DetailRow>
            <DetailRow label="Party">
              {booking.partySize} guest{booking.partySize === 1 ? '' : 's'}
            </DetailRow>
            <DetailRow label="Handled as">{APPROVAL_DETAILS[booking.approval].label}</DetailRow>
            {booking.offer ? (
              <DetailRow label="Coupon">
                <span className="inline-flex items-center gap-1.5">
                  <Ticket className="h-3.5 w-3.5 text-vibes" aria-hidden="true" />
                  {booking.offer.label}
                </span>
                <span className="block text-xs text-ink-muted">Redeem it at the venue as usual.</span>
              </DetailRow>
            ) : null}
            {booking.status === 'pending' ? (
              <DetailRow label="Waiting">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-warn" aria-hidden="true" />
                  {awaitsOnlineAdvance(booking) ? 'Waits for the guest’s online advance' : 'Waits for you'}
                </span>
                <span className="block text-xs text-ink-muted">
                  {awaitsOnlineAdvance(booking)
                    ? 'It’s confirmed as soon as they pay, and closes once its time has passed'
                    : 'It closes automatically once its time has passed'}
                  {booking.holdExpiresAt ? ` (${formatRelative(booking.holdExpiresAt)})` : ''}.
                </span>
              </DetailRow>
            ) : null}
          </dl>
        </section>

        <section aria-labelledby="booking-guest">
          <h3 id="booking-guest" className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Guest
          </h3>
          <dl className="mt-2 space-y-2 text-sm">
            <DetailRow label="Name">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                {booking.holderDisplayName}
              </span>
            </DetailRow>
            <DetailRow label="Phone">
              <a href={`tel:+91${booking.holderPhone}`} className="inline-flex items-center gap-1.5 font-semibold text-profile hover:underline">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {booking.holderPhone}
              </a>
            </DetailRow>
            <DetailRow label="Notes">
              {booking.notes ? <span className="whitespace-pre-line">{booking.notes}</span> : <span className="text-ink-muted">None</span>}
            </DetailRow>
          </dl>

          <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-ink-muted">Payment</h3>
          <dl className="mt-2 space-y-2 text-sm">
            <DetailRow label="How">{PAYMENT_MODE_DETAILS[payment.mode].label}</DetailRow>
            {isAdvanceMode(payment.mode) ? (
              <DetailRow label="Status">
                <PaymentBadge payment={payment} detailed />
              </DetailRow>
            ) : null}
            {payment.totalMinor > 0 ? <DetailRow label="Estimated total">{formatInr(payment.totalMinor)}</DetailRow> : null}
            {payment.advanceMinor > 0 ? <DetailRow label="Advance">{formatInr(payment.advanceMinor)}</DetailRow> : null}
            {payment.mode !== 'free' && payment.balanceMinor > 0 ? <DetailRow label="At the venue">{formatInr(payment.balanceMinor)}</DetailRow> : null}
            {payment.upiRef ? (
              <DetailRow label="UPI reference">
                <span className="font-mono font-semibold">{payment.upiRef}</span>
                {payment.submittedAt ? <span className="block text-xs text-ink-muted">Shared {formatDateTime(payment.submittedAt)}</span> : null}
              </DetailRow>
            ) : null}
            {payment.verifiedAt && payment.mode !== 'online_prepay' ? (
              <DetailRow label="Received">{formatDateTime(payment.verifiedAt)}</DetailRow>
            ) : null}
            {payment.online?.refund ? (
              <DetailRow label="Refund">
                {formatInr(payment.online.refund.amountMinor)} to the guest
                <span className="block text-xs text-ink-muted">Started {formatDateTime(payment.online.refund.requestedAt)}</span>
              </DetailRow>
            ) : null}
            {payment.refundedAt ? <DetailRow label="Refunded">{formatDateTime(payment.refundedAt)}</DetailRow> : null}
          </dl>
          {onlineRefundFailed(payment) ? (
            <p role="note" className="mt-3 flex gap-2 rounded-md border border-down bg-down-tint px-3 py-2 text-sm text-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-down" aria-hidden="true" />
              {onlineAdvanceLabel(payment, { detailed: true })}.
            </p>
          ) : null}
        </section>
      </div>

      {booking.closedAt || booking.statusReason ? (
        <p className="mt-5 rounded-md bg-surface-2 px-3 py-2 text-sm text-ink">
          {closingLine(booking)}
          {booking.closedAt ? ` · ${formatDateTime(booking.closedAt)}` : ''}
          {booking.statusReason ? <span className="mt-1 block text-ink-muted">“{booking.statusReason}”</span> : null}
          {booking.actions.includes('accept') ? (
            <span className="mt-1 block text-ink-muted">You can still accept it while the slot is free.</span>
          ) : null}
        </p>
      ) : null}
      {fresh.error && !fresh.data ? <p className="mt-3 text-xs text-ink-muted">Couldn’t refresh this booking: {fresh.error}</p> : null}
    </Dialog>
  );
}

/** Online advances only: the automatic refund failed and the advance is still owed back. */
function onlineRefundFailed(payment: VenueBookingPayment): boolean {
  return payment.mode === 'online_prepay' && onlineAdvanceState(payment) === 'refund_failed';
}

/** A pending booking that's confirmed by itself once the guest pays online (instant approval). */
function awaitsOnlineAdvance(booking: Pick<PartnerVenueBooking, 'approval' | 'payment'>): boolean {
  return booking.payment.mode === 'online_prepay' && booking.payment.status === 'due' && booking.approval === 'instant';
}

/** How the booking ended up where it is, for the dialog's closing note. */
function closingLine(booking: PartnerVenueBooking): string {
  if (booking.status === 'declined' && booking.autoDeclined) return 'Declined automatically when it came in';
  return `${BOOKING_STATUS_LABELS[booking.status]}${booking.closedBy ? CLOSED_BY_TEXT[booking.closedBy] : ''}`;
}

const CLOSED_BY_TEXT: Record<VenueBookingActor, string> = { partner: ' by you', guest: ' by the guest', system: ' automatically' };

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  );
}
