/**
 * DUMMY stand-in for the offers service's partner alerts (venue-alerts.ts and
 * partner-notifications.service.ts): each login's inbox is made from the
 * partner's demo bookings and questions, so every notification opens a real
 * demo booking or thread. Inboxes are re-made with the bookings each IST day.
 * Device push can't reach anyone here, so the settings report it as not set
 * up and the portal offers a local test notification instead.
 *
 * TODO(backend): delete with demoStore.ts, dummyData.ts and dummyVenues.ts.
 */
import type { DemoVenueBooking, DemoVenueRecord } from './dummyVenues';
import type { PartnerNotification, PartnerNotificationKind, PartnerRole, PartnerVenueQuery } from './types';
import { isAdvanceMode } from './venueRules';

/** One partner's alert list and its logins' inboxes, as the demo store keeps them. */
export interface DemoNotificationRecord {
  /** Logins on the alert list; absent = never saved (the owners). */
  recipients?: string[];
  /** By user id, newest first. */
  inbox: Record<string, PartnerNotification[]>;
  /** The IST day the inboxes were made for (they follow the demo bookings). */
  day: string;
}

/** A saved alert list for the demo team with counter staff, so their scoping shows. */
export const DEMO_ALERT_RECIPIENTS: Record<string, string[]> = {
  ptr_brew_bros: ['brewbros.owner', 'brewbros.manager', 'brewbros.hsr'],
};

/** An alert before it lands in an inbox. */
interface DemoAlert {
  key: string;
  kind: PartnerNotificationKind;
  title: string;
  body: string;
  link: string;
  outletId?: string;
  bookingId?: string;
  queryId?: string;
  createdAt: string;
}

interface Login {
  userId: string;
  role: PartnerRole;
  outletId?: string;
}

/**
 * Who gets an alert (the offers service's alertRecipients): the alert list —
 * the owners when none was saved — except counter staff, who only get booking
 * alerts for their own outlet.
 */
export function demoAlertRecipients(
  logins: readonly Login[],
  chosen: readonly string[] | undefined,
  alert: { kind: PartnerNotificationKind; outletId?: string },
): string[] {
  const isBooking = alert.kind.startsWith('booking_');
  return logins
    .filter((login) => (chosen ? chosen.includes(login.userId) : login.role === 'owner'))
    .filter((login) => login.role !== 'cashier' || (isBooking && !!alert.outletId && login.outletId === alert.outletId))
    .map((login) => login.userId);
}

// ── Copy (venue-alerts.ts) ──────────────────────────────────────────────────

const WHEN_FORMAT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "Fri, 18 Dec, 7:00 pm" in IST. */
function formatWhen(iso: string): string {
  return WHEN_FORMAT.format(new Date(iso)).replace(/\s?(am|pm)$/i, (suffix) => suffix.toLowerCase());
}

function formatRupees(minor: number): string {
  const rupees = minor / 100;
  return `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function preview(text: string, max = 120): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

type BookingKind = Extract<PartnerNotificationKind, `booking_${string}`>;

const BOOKING_TITLES: Record<BookingKind, string> = {
  booking_request: 'New booking request',
  booking_new: 'New booking',
  booking_advance_due: 'New booking — advance due',
  booking_auto_declined: 'Request declined automatically',
  booking_payment_reported: 'Advance reported — check it',
  booking_paid: 'Advance paid online',
  booking_refund_failed: 'Refund failed — refund it yourself',
  booking_cancelled: 'Booking cancelled',
};

function bookingAlert(kind: BookingKind, booking: DemoVenueBooking, createdAt: string): DemoAlert {
  const summary = [booking.holderDisplayName, `${booking.unitName} for ${booking.partySize}`, formatWhen(booking.startsAt), booking.outletName].join(
    ' · ',
  );
  const advance = formatRupees(booking.payment.advanceMinor);
  const tail: Partial<Record<BookingKind, string>> = {
    booking_request: 'Accept or decline it.',
    booking_advance_due: `Waiting for the ${advance} advance.`,
    booking_auto_declined: 'You can still accept it while the slot is free.',
    booking_payment_reported: `${advance} paid${booking.payment.upiRef ? ` (UTR ${booking.payment.upiRef})` : ''} — mark it received once it’s in your account.`,
    booking_paid: `${advance} paid online — ${booking.status === 'pending' ? 'accept or decline it' : 'it’s confirmed'}.`,
    booking_refund_failed: `The ${advance} online refund didn’t go through — refund the guest yourself, then mark it refunded.`,
  };
  return {
    key: `${kind}:${booking.id}`,
    kind,
    title: BOOKING_TITLES[kind],
    body: [summary, tail[kind]].filter(Boolean).join('. '),
    link: `/partner/venue-bookings?booking=${encodeURIComponent(booking.id)}`,
    outletId: booking.outletId,
    bookingId: booking.id,
    createdAt,
  };
}

function queryAlert(kind: 'query_new' | 'query_reply', query: PartnerVenueQuery, text: string, createdAt: string): DemoAlert {
  return {
    key: `${kind}:${query.id}:${createdAt}`,
    kind,
    title: `${kind === 'query_new' ? 'New question' : 'New reply'}: ${preview(query.subject, 60)}`,
    body: `${query.holderDisplayName}: ${preview(text)}`,
    link: `/partner/queries?query=${encodeURIComponent(query.id)}`,
    ...(query.outletId ? { outletId: query.outletId } : {}),
    queryId: query.id,
    createdAt,
  };
}

/** Which alert a new booking raised (venue-bookings.service.ts newBookingAlert). */
function newBookingKind(booking: DemoVenueBooking): BookingKind {
  if (booking.autoDeclined) return 'booking_auto_declined';
  if (booking.approval === 'manual') return 'booking_request';
  return isAdvanceMode(booking.payment.mode) && booking.payment.advanceMinor > 0 ? 'booking_advance_due' : 'booking_new';
}

/** Everything the demo bookings and questions would have alerted about by `now`, newest first. */
function demoAlerts(record: DemoVenueRecord, now: number): DemoAlert[] {
  const alerts: DemoAlert[] = [];
  for (const booking of record.bookings) {
    alerts.push(bookingAlert(newBookingKind(booking), booking, booking.createdAt));
    if (booking.payment.submittedAt) alerts.push(bookingAlert('booking_payment_reported', booking, booking.payment.submittedAt));
    const online = booking.payment.online;
    if (online?.paidAt) alerts.push(bookingAlert('booking_paid', booking, online.paidAt));
    if (online?.refund?.status === 'failed') alerts.push(bookingAlert('booking_refund_failed', booking, online.refund.updatedAt));
    if (booking.status === 'cancelled' && booking.closedBy === 'guest' && booking.closedAt) {
      alerts.push(bookingAlert('booking_cancelled', booking, booking.closedAt));
    }
  }
  for (const query of record.queries) {
    query.messages
      .filter((message) => message.from === 'guest')
      .forEach((message, index) => alerts.push(queryAlert(index === 0 ? 'query_new' : 'query_reply', query, message.text, message.at)));
  }
  return alerts
    .filter((alert) => Date.parse(alert.createdAt) <= now)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.key.localeCompare(b.key));
}

/** Alerts from the last 12 hours start unread. */
const UNREAD_WINDOW_MS = 12 * 60 * 60 * 1000;

/** The inbox `login` would have from the demo bookings and questions. */
export function seedDemoInbox(
  record: DemoVenueRecord,
  logins: readonly Login[],
  chosen: readonly string[] | undefined,
  login: Login,
  now: number,
): PartnerNotification[] {
  return demoAlerts(record, now)
    .filter((alert) => demoAlertRecipients(logins, chosen, alert).includes(login.userId))
    .map((alert, index) => ({
      id: `pnt_demo_${login.userId.replace(/[^A-Za-z0-9]/g, '_')}_${index}`,
      kind: alert.kind,
      title: alert.title,
      body: alert.body,
      link: alert.link,
      ...(alert.outletId ? { outletId: alert.outletId } : {}),
      ...(alert.bookingId ? { bookingId: alert.bookingId } : {}),
      ...(alert.queryId ? { queryId: alert.queryId } : {}),
      createdAt: alert.createdAt,
      read: now - Date.parse(alert.createdAt) > UNREAD_WINDOW_MS,
    }));
}
