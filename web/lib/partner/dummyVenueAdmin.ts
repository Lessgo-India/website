/**
 * DUMMY stand-in for the offers service's admin views of Partner pages and
 * venue bookings (src/venues/venue-admin.service.ts): one partner's page,
 * outlets and stats, and booking stats across partners, from the demo store.
 *
 * TODO(backend): delete with demoStore.ts, dummyData.ts and dummyVenues.ts.
 */
import { demoCompleteness, demoSetupProblems, type DemoVenueBooking, type DemoVenueRecord } from './dummyVenues';
import type {
  AdminVenueOverview,
  AdminVenueStats,
  PartnerAccount,
  PartnerOutlet,
  VenueBookingCounts,
  VenueBookingStatus,
  VenueQueryStatus,
} from './types';
import { VENUE_TYPE_DETAILS } from './venueCatalog';

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUSES: readonly VenueBookingStatus[] = ['pending', 'confirmed', 'declined', 'cancelled', 'expired', 'completed', 'no_show'];
const TOP_PARTNERS = 5;

/** The partner saved a Partner page (a blank one is only the demo's starting point). */
export function demoPageExists(record: DemoVenueRecord): boolean {
  return record.profile.published || !!record.profile.venueType || !!record.profile.updatedAt;
}

/** Bookings by status, with the auto-declined ones and the people in them. */
function bookingCounts(bookings: readonly DemoVenueBooking[]): VenueBookingCounts {
  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<VenueBookingStatus, number>;
  let guests = 0;
  for (const booking of bookings) {
    byStatus[booking.status] += 1;
    guests += booking.partySize;
  }
  return { total: bookings.length, byStatus, autoDeclined: bookings.filter((booking) => booking.autoDeclined).length, guests };
}

const receivedSince = (bookings: readonly DemoVenueBooking[], from: string) => bookings.filter((booking) => booking.createdAt >= from);

/** GET /admin/partners/:id/venue?days, from the partner's demo record. */
export function demoAdminVenueOverview(input: {
  account: PartnerAccount;
  outlets: readonly PartnerOutlet[];
  record: DemoVenueRecord;
  days: number;
  now: number;
}): AdminVenueOverview {
  const { account, record, days, now } = input;
  const { profile } = record;
  const from = new Date(now - days * DAY_MS).toISOString();
  const recent = receivedSince(record.bookings, from);
  const takesBookings = account.status === 'active' && account.channels.includes('in_store');
  const advances = (status: 'verified' | 'refund_due') =>
    recent.filter((booking) => booking.payment.status === status).reduce((sum, booking) => sum + booking.payment.advanceMinor, 0);
  const queries: Record<VenueQueryStatus, number> = { open: 0, answered: 0, closed: 0 };
  for (const query of record.queries) queries[query.status] += 1;

  return {
    partnerId: account.id,
    brandName: account.brandName,
    page: {
      exists: demoPageExists(record),
      published: profile.published,
      ...(record.hidden ? { hidden: { ...record.hidden } } : {}),
      ...(profile.venueType ? { venueType: profile.venueType, venueTypeLabel: VENUE_TYPE_DETAILS[profile.venueType].label } : {}),
      completeness: demoCompleteness(profile, account, input.outlets.filter((outlet) => outlet.status === 'active').length),
      ...(profile.updatedAt ? { updatedAt: profile.updatedAt } : {}),
    },
    outlets: input.outlets.map((outlet) => {
      const setup = record.setups[outlet.id] ?? null;
      const problems = demoSetupProblems(outlet, setup, profile, record.payout, !!record.hidden, record.onlinePayments?.status === 'active');
      if (setup && !takesBookings) problems.unshift('This partner isn’t taking bookings.');
      return {
        outletId: outlet.id,
        name: outlet.name,
        districtId: outlet.districtId,
        active: outlet.status === 'active',
        booking: {
          configured: !!setup,
          ...(setup ? { type: setup.type, approval: setup.rules.approval } : {}),
          enabled: setup?.enabled ?? false,
          problems,
        },
        bookings: recent.filter((booking) => booking.outletId === outlet.id).length,
      };
    }),
    stats: {
      days,
      from,
      bookings: bookingCounts(recent),
      upcoming: record.bookings.filter(
        (booking) => (booking.status === 'pending' || booking.status === 'confirmed') && Date.parse(booking.startsAt) > now,
      ).length,
      advanceVerifiedMinor: advances('verified'),
      refundDueMinor: advances('refund_due'),
      queries,
    },
  };
}

/** GET /admin/venues/stats?days, across every demo partner's record. */
export function demoAdminVenueStats(input: {
  partners: readonly { account: PartnerAccount; record: DemoVenueRecord }[];
  days: number;
  now: number;
}): AdminVenueStats {
  const from = new Date(input.now - input.days * DAY_MS).toISOString();
  const pages = { published: 0, hidden: 0, drafts: 0 };
  let bookingsOn = 0;
  let openQueries = 0;
  const recent: DemoVenueBooking[] = [];
  const perPartner: { partnerId: string; brandName: string; bookings: number }[] = [];
  for (const { account, record } of input.partners) {
    if (record.hidden) pages.hidden += 1;
    else if (record.profile.published) pages.published += 1;
    else if (demoPageExists(record)) pages.drafts += 1;
    bookingsOn += Object.values(record.setups).filter((setup) => setup.enabled).length;
    openQueries += record.queries.filter((query) => query.status === 'open').length;
    const received = receivedSince(record.bookings, from);
    recent.push(...received);
    if (received.length > 0) perPartner.push({ partnerId: account.id, brandName: account.brandName, bookings: received.length });
  }
  return {
    days: input.days,
    from,
    pages,
    outlets: { bookingsOn },
    bookings: bookingCounts(recent),
    queries: { open: openQueries },
    topPartners: perPartner
      .sort((a, b) => b.bookings - a.bookings || (a.partnerId < b.partnerId ? -1 : 1))
      .slice(0, TOP_PARTNERS),
  };
}
