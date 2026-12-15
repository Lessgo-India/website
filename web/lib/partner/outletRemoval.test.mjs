import assert from 'node:assert/strict';
import test from 'node:test';
import { blockerLinks, removalConsequences, removalResultSummary } from './outletRemoval.ts';

const outlet = {
  id: 'out_stz_lower_parel',
  partnerId: 'ptr_strike_zone',
  name: 'Strike Zone – Lower Parel',
  address: 'Kamala Mills, Lower Parel, Mumbai',
  pincode: '400013',
  stateCode: 'MH',
  districtId: 'MH-mumbai-city',
  coordinates: [18.9953, 72.8255],
  status: 'removed',
  removedAt: '2026-12-15T09:00:00.000Z',
};

test('says what removing an outlet will do', () => {
  assert.deepEqual(
    removalConsequences({
      blockers: [],
      upcomingBookings: 3,
      upiAdvancesToRefund: 2,
      campaigns: [
        { id: 'cmp_a', headline: '25% off coffee catch-ups' },
        { id: 'cmp_b', headline: 'Brunch for the gang' },
      ],
    }),
    [
      '3 upcoming bookings will be cancelled and the guests told. Online advances are refunded automatically.',
      'You’ll need to refund 2 UPI advances yourself — they show as “Refund due” under Venue bookings.',
      'It’s taken off “25% off coffee catch-ups” and “Brunch for the gang”, which keep running at your other outlets.',
      'Groups can’t pick or book it any more. Past bookings and redemptions stay in your reports.',
    ],
  );
  assert.deepEqual(
    removalConsequences({
      blockers: [],
      upcomingBookings: 1,
      upiAdvancesToRefund: 1,
      campaigns: [{ id: 'cmp_a', headline: 'A' }],
    }).slice(0, 3),
    [
      '1 upcoming booking will be cancelled and the guest told. Online advances are refunded automatically.',
      'You’ll need to refund 1 UPI advance yourself — it shows as “Refund due” under Venue bookings.',
      'It’s taken off “A”, which keeps running at your other outlets.',
    ],
  );
  assert.deepEqual(removalConsequences({ blockers: [], upcomingBookings: 0, upiAdvancesToRefund: 0, campaigns: [] }), [
    'No upcoming bookings are affected.',
    'Groups can’t pick or book it any more. Past bookings and redemptions stay in your reports.',
  ]);
});

test('points each blocker at where it is cleared', () => {
  assert.deepEqual(
    blockerLinks({ code: 'staff_assigned', message: 'Counter staff work here.', userIds: ['strikezone.lowerparel'] }),
    [{ href: '/partner/settings#team', label: 'Go to Team' }],
  );
  assert.deepEqual(
    blockerLinks(
      { code: 'only_campaign_outlet', message: '“Lane night” runs only at this outlet — end it first.', campaignIds: ['cmp_1', 'cmp_2'] },
      { cmp_1: 'Lane night' },
    ),
    [
      { href: '/partner/campaigns/cmp_1', label: 'Open “Lane night”' },
      { href: '/partner/campaigns/cmp_2', label: 'Open the campaign' },
    ],
  );
});

test('sums up a removal and sends the partner to Venue bookings when something is left to do', () => {
  assert.deepEqual(removalResultSummary({ outlet, cancelledBookings: 0, upiAdvancesToRefund: 0, needsAttention: [] }), {
    lines: ['“Strike Zone – Lower Parel” is removed.'],
    needsVenueBookings: false,
  });
  assert.deepEqual(
    removalResultSummary({ outlet, cancelledBookings: 4, upiAdvancesToRefund: 1, needsAttention: ['LG-7KQ4M2'] }),
    {
      lines: [
        '“Strike Zone – Lower Parel” is removed.',
        '4 upcoming bookings were cancelled and the guests told.',
        'Refund 1 UPI advance yourself — it shows as “Refund due” under Venue bookings.',
        'We couldn’t cancel LG-7KQ4M2 — cancel it under Venue bookings.',
      ],
      needsVenueBookings: true,
    },
  );
  assert.equal(
    removalResultSummary({ outlet, cancelledBookings: 1, upiAdvancesToRefund: 0, needsAttention: [] }).lines[1],
    '1 upcoming booking was cancelled and the guest told.',
  );
});
