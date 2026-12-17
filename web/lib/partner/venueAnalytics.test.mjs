import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsWindow, venueAnalytics } from './venueAnalytics.ts';

/** An instant given as IST wall-clock time. */
const ist = (local) => new Date(`${local}+05:30`).toISOString();
const now = Date.parse(ist('2026-12-18T12:00:00'));

function booking(overrides = {}) {
  return {
    status: 'confirmed',
    approval: 'instant',
    partySize: 4,
    createdAt: ist('2026-12-17T10:00:00'),
    startsAt: ist('2026-12-18T19:30:00'),
    unitName: '4-seater',
    outletId: 'out_inr',
    outletName: 'Brew Bros – Indiranagar',
    payment: { status: 'not_required', advanceMinor: 0 },
    ...overrides,
  };
}

test('the window is the last N IST days up to today', () => {
  assert.deepEqual(analyticsWindow(now, 3), { from: '2026-12-16', to: '2026-12-18' });
  assert.deepEqual(analyticsWindow(now, 1), { from: '2026-12-18', to: '2026-12-18' });
  // 00:10 IST on Jan 1 is already the new year in IST.
  assert.deepEqual(analyticsWindow(Date.parse('2026-12-31T18:40:00Z'), 2), { from: '2026-12-31', to: '2027-01-01' });
});

test('counts what arrived in the window, day by day in IST', () => {
  const result = venueAnalytics({
    days: 3,
    now,
    bookings: [
      booking(),
      booking({
        status: 'declined',
        autoDeclined: true,
        approval: 'decline',
        partySize: 2,
        // 23:30 IST on the 16th is still the 16th.
        createdAt: '2026-12-16T18:00:00.000Z',
      }),
      booking({ createdAt: ist('2026-12-10T10:00:00') }),
    ],
    queries: [],
  });
  assert.equal(result.days, 3);
  assert.equal(result.from, '2026-12-16');
  assert.equal(result.to, '2026-12-18');
  assert.equal(result.outletId, undefined);
  assert.deepEqual(result.bookings, {
    total: 2,
    byStatus: { pending: 0, confirmed: 1, declined: 1, cancelled: 0, expired: 0, completed: 0, no_show: 0 },
    autoDeclined: 1,
    guests: 6,
    averageParty: 3,
  });
  assert.deepEqual(result.daily, [
    { date: '2026-12-16', bookings: 1, guests: 2 },
    { date: '2026-12-17', bookings: 1, guests: 4 },
    { date: '2026-12-18', bookings: 0, guests: 0 },
  ]);
  assert.deepEqual(result.popularTimes, [{ weekday: 'fri', hour: 19, bookings: 2 }]);
  assert.deepEqual(result.requests, { accepted: 0, declined: 0, unanswered: 0 });
  assert.deepEqual(result.queries, { received: 0, answered: 0 });
});

test('measures how requests and questions were answered', () => {
  const created = ist('2026-12-17T10:00:00');
  const result = venueAnalytics({
    days: 30,
    now,
    outletId: 'out_inr',
    bookings: [
      booking({ approval: 'manual', confirmedAt: ist('2026-12-17T10:20:00'), payment: { status: 'verified', advanceMinor: 50_000 } }),
      booking({
        approval: 'manual',
        status: 'declined',
        closedBy: 'partner',
        closedAt: ist('2026-12-17T11:00:00'),
        payment: { status: 'refund_due', advanceMinor: 20_000 },
      }),
      booking({ approval: 'manual', status: 'expired', closedBy: 'system' }),
      // Declined on arrival: not a request the partner answered.
      booking({ approval: 'manual', status: 'declined', autoDeclined: true, closedBy: 'system', closedAt: created }),
      booking({ approval: 'instant', payment: { status: 'refunded', advanceMinor: 30_000 } }),
    ],
    queries: [
      {
        createdAt: created,
        messages: [
          { from: 'guest', at: created },
          { from: 'partner', at: ist('2026-12-17T10:05:00') },
        ],
      },
      { createdAt: created, messages: [{ from: 'guest', at: created }] },
      // Before the window.
      { createdAt: ist('2026-11-01T10:00:00'), messages: [{ from: 'partner', at: ist('2026-11-01T10:01:00') }] },
    ],
  });
  assert.equal(result.outletId, 'out_inr');
  assert.deepEqual(result.requests, { accepted: 1, declined: 1, unanswered: 1, medianMinutesToAnswer: 40 });
  assert.deepEqual(result.advances, { receivedMinor: 50_000, refundDueMinor: 20_000, refundedMinor: 30_000 });
  assert.deepEqual(result.queries, { received: 2, answered: 1, medianMinutesToReply: 5 });
  assert.deepEqual(result.units, [{ unitName: '4-seater', bookings: 5 }]);
});

test('ranks units, outlets and popular times', () => {
  const result = venueAnalytics({
    days: 7,
    now,
    bookings: [
      booking({ unitName: 'Long table', outletId: 'out_hsr', outletName: 'HSR', startsAt: ist('2026-12-19T20:00:00') }),
      booking({ unitName: 'Long table', outletId: 'out_hsr', outletName: 'HSR', startsAt: ist('2026-12-19T20:30:00') }),
      booking({ unitName: '2-seater', startsAt: ist('2026-12-20T09:00:00') }),
      booking({ unitName: 'Booth', startsAt: ist('2026-12-20T09:15:00') }),
    ],
    queries: [],
  });
  assert.deepEqual(result.units, [
    { unitName: 'Long table', bookings: 2 },
    { unitName: '2-seater', bookings: 1 },
    { unitName: 'Booth', bookings: 1 },
  ]);
  assert.deepEqual(result.outlets.map((outlet) => [outlet.outletName, outlet.bookings]), [
    ['HSR', 2],
    ['Brew Bros – Indiranagar', 2],
  ]);
  // Busiest first; ties by the earlier hour.
  assert.deepEqual(result.popularTimes, [
    { weekday: 'sun', hour: 9, bookings: 2 },
    { weekday: 'sat', hour: 20, bookings: 2 },
  ]);
  assert.equal(result.daily.length, 7);
  assert.equal(result.bookings.averageParty, 4);
});

test('an empty window still lists every day', () => {
  const result = venueAnalytics({ days: 5, now, bookings: [], queries: [] });
  assert.equal(result.daily.length, 5);
  assert.ok(result.daily.every((day) => day.bookings === 0 && day.guests === 0));
  assert.equal(result.bookings.averageParty, 0);
  assert.deepEqual(result.popularTimes, []);
  assert.equal('medianMinutesToAnswer' in result.requests, false);
});
