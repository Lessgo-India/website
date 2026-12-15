/**
 * Partner analytics for venue bookings — the offers service's rules
 * (src/venues/venue-analytics.ts), for the portal's demo mode and its tests.
 * The window is the last `days` IST days up to today; bookings and questions
 * count on the day they arrived. Pure, with type-only imports, so Node can
 * load it directly (venueAnalytics.test.mjs).
 */
import type {
  VenueAnalytics,
  VenueApproval,
  VenueBookingActor,
  VenueBookingStatus,
  VenuePaymentStatus,
  WeekdayKey,
} from './types';

/** The offers service accepts 1–180 days (default 30). */
export const MAX_ANALYTICS_DAYS = 180;
export const DEFAULT_ANALYTICS_DAYS = 30;

/** The fields a booking contributes (a PartnerVenueBooking has them all). */
export interface AnalyticsBooking {
  status: VenueBookingStatus;
  approval: VenueApproval;
  autoDeclined?: boolean;
  partySize: number;
  createdAt: string;
  confirmedAt?: string;
  closedAt?: string;
  closedBy?: VenueBookingActor;
  startsAt: string;
  unitName: string;
  outletId: string;
  outletName: string;
  payment: { status: VenuePaymentStatus; advanceMinor: number };
}

/** The fields a question contributes (a PartnerVenueQuery has them all). */
export interface AnalyticsQuery {
  createdAt: string;
  messages: readonly { from: 'guest' | 'partner'; at: string }[];
}

const STATUSES: readonly VenueBookingStatus[] = ['pending', 'confirmed', 'declined', 'cancelled', 'expired', 'completed', 'no_show'];
const WEEKDAYS_FROM_SUNDAY: readonly WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const istDay = (at: number) => new Date(at + IST_OFFSET_MS).toISOString().slice(0, 10);
const istDayStart = (day: string) => Date.parse(`${day}T00:00:00.000Z`) - IST_OFFSET_MS;
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (day: string) => WEEKDAYS_FROM_SUNDAY[new Date(`${day}T00:00:00.000Z`).getUTCDay()];

/** The window's first and last IST day. */
export function analyticsWindow(now: number, days: number): { from: string; to: string } {
  const to = istDay(now);
  return { from: addDays(to, -(days - 1)), to };
}

function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

const minutesBetween = (from: string, to: string) => Math.max(0, (Date.parse(to) - Date.parse(from)) / 60_000);

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = key(item);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

export function venueAnalytics(input: {
  days: number;
  now: number;
  outletId?: string;
  bookings: readonly AnalyticsBooking[];
  queries: readonly AnalyticsQuery[];
}): VenueAnalytics {
  const { from, to } = analyticsWindow(input.now, input.days);
  const bookings = input.bookings.filter((booking) => istDay(Date.parse(booking.createdAt)) >= from);

  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<VenueBookingStatus, number>;
  let guests = 0;
  for (const booking of bookings) {
    byStatus[booking.status] += 1;
    guests += booking.partySize;
  }

  const requests = bookings.filter((booking) => booking.approval === 'manual' && !booking.autoDeclined);
  const accepted = requests.filter((booking) => booking.confirmedAt);
  const declined = requests.filter((booking) => booking.status === 'declined' && booking.closedBy === 'partner');
  const answerMinutes = [
    ...accepted.map((booking) => minutesBetween(booking.createdAt, booking.confirmedAt as string)),
    ...declined.filter((booking) => booking.closedAt).map((booking) => minutesBetween(booking.createdAt, booking.closedAt as string)),
  ];

  const perDay = new Map<string, { bookings: number; guests: number }>();
  for (const booking of bookings) {
    const day = istDay(Date.parse(booking.createdAt));
    const entry = perDay.get(day) ?? { bookings: 0, guests: 0 };
    entry.bookings += 1;
    entry.guests += booking.partySize;
    perDay.set(day, entry);
  }
  const daily: VenueAnalytics['daily'] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    daily.push({ date: day, ...(perDay.get(day) ?? { bookings: 0, guests: 0 }) });
  }

  const times = countBy(bookings, (booking) => {
    const startsAt = Date.parse(booking.startsAt);
    const day = istDay(startsAt);
    return `${weekdayOf(day)}|${Math.floor((startsAt - istDayStart(day)) / (60 * 60_000))}`;
  });
  const popularTimes = [...times.entries()]
    .map(([key, count]) => {
      const [weekday, hour] = key.split('|');
      return { weekday: weekday as WeekdayKey, hour: Number(hour), bookings: count };
    })
    .sort((a, b) => b.bookings - a.bookings || a.hour - b.hour);

  const units = [...countBy(bookings, (booking) => booking.unitName)]
    .map(([unitName, count]) => ({ unitName, bookings: count }))
    .sort((a, b) => b.bookings - a.bookings || a.unitName.localeCompare(b.unitName));
  const outletNames = new Map(bookings.map((booking) => [booking.outletId, booking.outletName]));
  const outlets = [...countBy(bookings, (booking) => booking.outletId)]
    .map(([outletId, count]) => ({ outletId, outletName: outletNames.get(outletId) ?? outletId, bookings: count }))
    .sort((a, b) => b.bookings - a.bookings);

  const advance = (status: VenuePaymentStatus) =>
    bookings.filter((booking) => booking.payment.status === status).reduce((sum, booking) => sum + booking.payment.advanceMinor, 0);

  const queries = input.queries.filter((query) => istDay(Date.parse(query.createdAt)) >= from);
  const replyMinutes = queries.flatMap((query) => {
    const reply = query.messages.find((message) => message.from === 'partner');
    return reply ? [minutesBetween(query.createdAt, reply.at)] : [];
  });

  const medianAnswer = median(answerMinutes);
  const medianReply = median(replyMinutes);
  return {
    days: input.days,
    from,
    to,
    ...(input.outletId ? { outletId: input.outletId } : {}),
    bookings: {
      total: bookings.length,
      byStatus,
      autoDeclined: bookings.filter((booking) => booking.autoDeclined).length,
      guests,
      averageParty: bookings.length ? Math.round((guests / bookings.length) * 10) / 10 : 0,
    },
    requests: {
      accepted: accepted.length,
      declined: declined.length,
      unanswered: requests.filter((booking) => booking.status === 'expired').length,
      ...(medianAnswer !== undefined ? { medianMinutesToAnswer: medianAnswer } : {}),
    },
    daily,
    popularTimes,
    units,
    outlets,
    advances: {
      receivedMinor: advance('verified'),
      refundDueMinor: advance('refund_due'),
      refundedMinor: advance('refunded'),
    },
    queries: {
      received: queries.length,
      answered: replyMinutes.length,
      ...(medianReply !== undefined ? { medianMinutesToReply: medianReply } : {}),
    },
  };
}
