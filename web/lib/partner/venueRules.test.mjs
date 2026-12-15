import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  bookingSetupProblems,
  clockMinutes,
  dateOverrideProblem,
  dayHoursProblem,
  emptyWorkingHours,
  formatClock,
  isAdvanceMode,
  istDay,
  isOvernight,
  openStatus,
  payoutProblems,
  venueProfileProblems,
  weekdayOf,
} from './venueRules.ts';

/** An instant given as IST wall-clock time. */
const ist = (day, time) => Date.parse(`${day}T${time}:00+05:30`);

test('reads and words IST clock times', () => {
  assert.equal(clockMinutes('18:30'), 1110);
  assert.equal(clockMinutes('24:00'), 1440);
  for (const bad of ['24:30', '7:00', '18:60', '', 'noon']) assert.equal(clockMinutes(bad), null, bad);
  assert.equal(formatClock('18:30'), '6:30 pm');
  assert.equal(formatClock('09:00'), '9 am');
  assert.equal(formatClock('12:00'), '12 pm');
  assert.equal(formatClock('00:00'), '12 am');
  assert.equal(formatClock('24:00'), '12 am');
});

test('works in IST calendar days across month and year ends', () => {
  assert.equal(istDay(Date.parse('2026-12-31T19:00:00Z')), '2027-01-01');
  assert.equal(istDay(Date.parse('2026-12-31T18:29:00Z')), '2026-12-31');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(weekdayOf('2026-12-18'), 'fri');
  assert.equal(weekdayOf('2026-12-21'), 'mon');
});

test('checks a day’s opening times, allowing late nights', () => {
  assert.equal(dayHoursProblem([{ open: '18:00', close: '02:00' }]), null);
  assert.equal(dayHoursProblem([{ open: '09:00', close: '15:00' }, { open: '18:00', close: '00:00' }]), null);
  assert.equal(isOvernight({ open: '18:00', close: '02:00' }), true);
  assert.equal(isOvernight({ open: '18:00', close: '00:00' }), false);
  assert.match(dayHoursProblem([{ open: '09:00', close: '15:00' }, { open: '14:00', close: '20:00' }]), /overlap/);
  assert.match(dayHoursProblem([{ open: '20:00', close: '03:00' }, { open: '22:00', close: '23:00' }]), /overlap/);
  assert.match(dayHoursProblem([{ open: '10:00', close: '10:00' }]), /same/);
  assert.match(dayHoursProblem([{ open: '24:00', close: '02:00' }]), /09:00/);
  const four = ['08:00', '11:00', '14:00', '17:00'].map((open) => ({ open, close: `${Number(open.slice(0, 2)) + 2}:00` }));
  assert.match(dayHoursProblem(four), /at most 3/);
  assert.deepEqual(
    venueProfileProblems({
      tagline: '',
      about: '',
      galleryUrls: [],
      brochures: [],
      workingHours: { ...emptyWorkingHours(), tue: [{ open: '09:00', close: '15:00' }, { open: '14:00', close: '20:00' }] },
      hoursNote: '',
      contacts: { phone: '12345', instagram: '@brand' },
      amenities: [],
      extraDistrictIds: [],
    }),
    [
      'Tuesday: opening times overlap.',
      'Enter the phone number as 10 digits, e.g. 8041234567.',
      'Enter the Instagram handle without @ (letters, numbers, dots and underscores).',
    ],
  );
});

test('says whether the venue is open now, including after midnight', () => {
  const hours = {
    ...emptyWorkingHours(),
    fri: [{ open: '08:00', close: '00:30' }],
    sat: [{ open: '09:00', close: '23:00' }],
    sun: [{ open: '00:00', close: '24:00' }],
  };
  assert.deepEqual(openStatus(hours, ist('2026-12-18', '23:30')), { open: true, label: 'Open now · Closes 12:30 am' });
  assert.deepEqual(openStatus(hours, ist('2026-12-19', '00:15')), { open: true, label: 'Open now · Closes 12:30 am' });
  assert.deepEqual(openStatus(hours, ist('2026-12-19', '00:45')), { open: false, label: 'Closed · Opens 9 am' });
  assert.deepEqual(openStatus(hours, ist('2026-12-19', '23:10')), { open: false, label: 'Closed · Opens 12 am tomorrow' });
  assert.deepEqual(openStatus(hours, ist('2026-12-20', '13:00')), { open: true, label: 'Open 24 hours today' });
  assert.deepEqual(openStatus(hours, ist('2026-12-21', '10:00')), { open: false, label: 'Closed · Opens Fri 8 am' });
  assert.deepEqual(openStatus(hours, ist('2026-12-17', '22:00')), { open: false, label: 'Closed · Opens 8 am tomorrow' });
  assert.equal(openStatus(emptyWorkingHours(), ist('2026-12-18', '12:00')), null);
});

function setup(overrides = {}) {
  return {
    enabled: true,
    type: 'slot',
    units: [{ name: 'Lane', count: 6, capacity: 6, minParty: 1, priceMinor: 180_000, priceBasis: 'per_unit' }],
    slotMinutes: 60,
    sessions: [],
    dayCheckIn: '',
    dayCheckOut: '',
    rules: {
      minPartySize: 1,
      maxPartySize: 30,
      minLeadMinutes: 120,
      maxAdvanceDays: 21,
      maxUnitsPerBooking: 4,
      approval: 'instant',
      freeCancellationHours: 6,
      cancellationNote: '',
      houseRules: [],
      bookingNote: '',
    },
    payment: { mode: 'upi_prepay', advanceType: 'fixed', advanceMinor: 50_000 },
    ...overrides,
  };
}

test('checks a booking setup before it is saved', () => {
  assert.deepEqual(bookingSetupProblems(setup()), []);
  assert.deepEqual(bookingSetupProblems(setup({ slotMinutes: 50 })), ['Slot length must be 15 minutes to 12 hours, in steps of 15.']);
  assert.deepEqual(
    bookingSetupProblems(
      setup({
        type: 'seat',
        units: [{ name: 'Recliner', count: 24, capacity: 2, minParty: 1, priceMinor: 45_000, priceBasis: 'per_person' }],
        slotMinutes: 180,
        sessions: [{ days: [], start: '22:30' }],
      }),
    ),
    ['Recliner: a seat takes one guest.', 'Recliner: seats are priced per seat.', 'Pick the days for every session.'],
  );
  assert.deepEqual(
    bookingSetupProblems(
      setup({
        units: [
          { name: 'Lane', count: 6, capacity: 6, minParty: 8, priceMinor: 0, priceBasis: 'per_unit' },
          { name: 'lane', count: 1, capacity: 8, minParty: 2, priceMinor: 0, priceBasis: 'per_unit' },
        ],
        payment: { mode: 'upi_prepay', advanceType: 'percent', advancePercentBp: 12_000 },
      }),
    ),
    [
      'Lane: the minimum party must be between 1 and 6.',
      '“lane” is listed twice — give every unit a different name.',
      'The advance must be 1–100% of the price.',
    ],
  );
  assert.deepEqual(bookingSetupProblems(setup({ type: 'day', slotMinutes: 1440, dayCheckIn: '25:00' })), [
    'Enter the check-in time like 11:00, or leave it empty.',
  ]);
});

test('checks online advances like UPI ones', () => {
  assert.deepEqual([isAdvanceMode('upi_prepay'), isAdvanceMode('online_prepay'), isAdvanceMode('pay_at_venue'), isAdvanceMode('free')], [true, true, false, false]);
  assert.deepEqual(bookingSetupProblems(setup({ payment: { mode: 'online_prepay', advanceType: 'per_person', advanceMinor: 20_000 } })), []);
  assert.deepEqual(bookingSetupProblems(setup({ payment: { mode: 'online_prepay', advanceType: 'fixed' } })), ['Enter the advance amount.']);
  assert.deepEqual(bookingSetupProblems(setup({ payment: { mode: 'online_prepay', advanceType: 'percent', advancePercentBp: 0 } })), [
    'The advance must be 1–100% of the price.',
  ]);
  assert.deepEqual(bookingSetupProblems(setup({ payment: { mode: 'online_prepay' } })), ['Pick how much guests pay in advance.']);
});

test('handles new bookings by asking, accepting or declining automatically', () => {
  const withApproval = (approval) => setup({ rules: { ...setup().rules, approval } });
  for (const approval of ['manual', 'instant', 'decline']) {
    assert.deepEqual(bookingSetupProblems(withApproval(approval)), [], approval);
  }
  assert.deepEqual(bookingSetupProblems(withApproval('sometimes')), ['Pick how new bookings are handled.']);
});

test('a date is switched off, handled with its own approval or just noted', () => {
  const today = '2026-12-14';
  assert.equal(dateOverrideProblem({ date: '2026-12-19', closed: true, note: 'Private event' }, today), null);
  assert.equal(dateOverrideProblem({ date: '2026-12-19', closed: false, approval: 'decline' }, today), null);
  assert.equal(dateOverrideProblem({ date: today, closed: false, approval: 'instant', note: '' }, today), null);
  assert.equal(dateOverrideProblem({ date: '2027-12-14', closed: true }, today), null);
  // Just a note is allowed (the server keeps it as an annotation); nothing at all isn't.
  assert.equal(dateOverrideProblem({ date: '2026-12-19', closed: false, note: 'Diwali' }, today), null);
  for (const note of [undefined, '', '   ']) {
    assert.match(dateOverrideProblem({ date: '2026-12-19', closed: false, note }, today), /Turn bookings off or choose how/);
  }
  assert.match(dateOverrideProblem({ date: '2026-12-19', closed: false, approval: 'sometimes' }, today), /how to handle bookings/);
  assert.equal(dateOverrideProblem({ date: '2026-12-13', closed: true }, today), 'That date has passed.');
  assert.equal(dateOverrideProblem({ date: '2027-12-15', closed: true }, today), 'Pick a date within the next year.');
  for (const date of ['2026-02-30', '19-12-2026', '']) {
    assert.equal(dateOverrideProblem({ date, closed: true }, today), 'Pick a date.', date);
  }
  assert.match(dateOverrideProblem({ date: '2026-12-19', closed: true, note: 'x'.repeat(121) }, today), /120 characters/);
});

test('needs a UPI ID or bank account, and never re-asks for a stored account number', () => {
  assert.deepEqual(payoutProblems({ payeeName: 'Brew Bros' }, { accountOnFile: false }), ['Add a UPI ID or a bank account.']);
  assert.deepEqual(payoutProblems({ upiId: 'brewbros@okicici', payeeName: 'Brew Bros' }, { accountOnFile: false }), []);
  assert.deepEqual(payoutProblems({ upiId: 'brew bros', payeeName: 'B' }, { accountOnFile: false }), [
    'Enter a UPI ID like brewbros@okicici.',
    'Add the payee name guests see in their UPI app.',
  ]);
  const bank = { accountHolder: 'Brew Brothers Hospitality', ifsc: 'ICIC0001234' };
  assert.deepEqual(payoutProblems({ payeeName: 'Brew Bros', bank }, { accountOnFile: true }), []);
  assert.deepEqual(payoutProblems({ payeeName: 'Brew Bros', bank }, { accountOnFile: false }), ['Enter the account number (9–18 digits).']);
  assert.deepEqual(payoutProblems({ payeeName: 'Brew Bros', bank: { ...bank, accountNumber: '123456789012', ifsc: 'ICIC1001234' } }, { accountOnFile: false }), [
    'Enter the 11-character IFSC, like HDFC0001234.',
  ]);
});
