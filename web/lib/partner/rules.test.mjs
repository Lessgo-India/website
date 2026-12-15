import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoucherCode,
  campaignEndDateProblem,
  can,
  canChangeCampaignEnd,
  canChangeCampaignStatus,
  computeDiscount,
  estimateAudience,
  hasDraftErrors,
  hasFeature,
  isRotatingCode,
  isWellFormedVoucherCode,
  maskVoucherCode,
  newPasswordProblem,
  normaliseTargeting,
  normaliseVoucherCode,
  offerLabel,
  parseRedemptionInput,
  rolesFor,
  roundEstimate,
  rupeesToMinor,
  safeNextPath,
  validateCampaignDraft,
  validateTargeting,
} from './rules.ts';

// Minted by the app's generateVoucherCode (lessgo-react-native/utils/voucherCode.ts).
const APP_CODES = ['BRB-0GQ8-C6ZG-Y', 'SLC-G83T-WE77-T'];

test('accepts codes minted by the app and rejects single-character typos', () => {
  for (const code of APP_CODES) assert.equal(isWellFormedVoucherCode(code), true, code);
  assert.equal(isWellFormedVoucherCode('BRB-0GQ8-C6ZG-X'), false);
  assert.equal(isWellFormedVoucherCode('BRB-0GQ9-C6ZG-Y'), false);
  assert.equal(isWellFormedVoucherCode(buildVoucherCode('CHS', '7KQ4M2XD')), true);
});

test('masks everything after the first block', () => {
  assert.equal(maskVoucherCode('BRB-0GQ8-C6ZG-Y'), 'BRB-0GQ8-••••-•');
});

test('normalises sloppy code entry', () => {
  assert.equal(normaliseVoucherCode(' brb 0gq8 c6zg y '), 'BRB-0GQ8-C6ZG-Y');
  assert.equal(normaliseVoucherCode('BRBOGQ8C6ZGY'), 'BRB-0GQ8-C6ZG-Y');
  assert.equal(normaliseVoucherCode('slc-g83t-we77-t'), 'SLC-G83T-WE77-T');
});

test('parses scanner input, typed codes and junk', () => {
  assert.deepEqual(parseRedemptionInput('LGV1:vch_m1abc_9xz:048213'), {
    kind: 'qr',
    voucherId: 'vch_m1abc_9xz',
    rotatingCode: '048213',
  });
  assert.deepEqual(parseRedemptionInput('brb-0gq8-c6zg-y'), { kind: 'code', code: 'BRB-0GQ8-C6ZG-Y' });
  assert.equal(parseRedemptionInput('LGV0:abc:1').kind, 'invalid');
  assert.match(parseRedemptionInput('BRB-0GQ8-C6ZG-X').reason, /typo/);
  assert.match(parseRedemptionInput('hello').reason, /Codes look like/);
  assert.equal(parseRedemptionInput('   ').kind, 'invalid');
  assert.equal(isRotatingCode('048 213'), true);
  assert.equal(isRotatingCode('04821'), false);
});

test('parses rupee amounts into paise', () => {
  assert.equal(rupeesToMinor('1,250.50'), 125050);
  assert.equal(rupeesToMinor('₹ 999'), 99900);
  assert.equal(rupeesToMinor('0'), null);
  assert.equal(rupeesToMinor('12.345'), null);
  assert.equal(rupeesToMinor('abc'), null);
});

test('labels offers the way the tray shows them', () => {
  assert.equal(offerLabel({ type: 'flat', valueMinor: 20000, minGroupSize: 3 }), '₹200 OFF');
  assert.equal(offerLabel({ type: 'percent', percentBp: 2500, minGroupSize: 3 }), '25% OFF');
  assert.equal(offerLabel({ type: 'bogo', minGroupSize: 2 }), 'BUY 1 GET 1');
  assert.equal(offerLabel({ type: 'freebie', freebieItem: 'Dessert', minGroupSize: 5 }), 'FREE DESSERT');
});

test('computes counter discounts', () => {
  const flat = { type: 'flat', valueMinor: 20000, minBillMinor: 99900, minGroupSize: 3, label: '₹200 OFF' };
  assert.equal(computeDiscount(flat, 50000).eligible, false);
  assert.match(computeDiscount(flat, 50000).note, /at least ₹999/);
  assert.deepEqual(computeDiscount(flat, 150000), {
    eligible: true,
    discountMinor: 20000,
    payableMinor: 130000,
    note: undefined,
  });

  const smallFlat = { type: 'flat', valueMinor: 40000, minGroupSize: 4, label: '₹400 OFF' };
  assert.equal(computeDiscount(smallFlat, 25000).discountMinor, 25000);

  const percent = { type: 'percent', percentBp: 2500, maxDiscountMinor: 30000, minGroupSize: 3, label: '25% OFF' };
  assert.equal(computeDiscount(percent, 80000).discountMinor, 20000);
  assert.equal(computeDiscount(percent, 400000).discountMinor, 30000);

  const freebie = { type: 'freebie', freebieItem: 'Dessert platter', minGroupSize: 5, label: 'FREE' };
  const quote = computeDiscount(freebie, 240000);
  assert.equal(quote.discountMinor, 0);
  assert.equal(quote.payableMinor, 240000);
  assert.match(quote.note, /Dessert platter/);

  assert.equal(computeDiscount(flat, 0).eligible, false);
});

test('normalises targeting so "no rule" is undefined', () => {
  assert.deepEqual(normaliseTargeting({ ageBrackets: [], gender: 'all', geo: { include: { states: [] } } }), {});
  assert.deepEqual(
    normaliseTargeting({ ageBrackets: ['18-24', '25-34', '35-44', '45-54', '55+'] }),
    {},
  );
  assert.deepEqual(
    normaliseTargeting({
      ageBrackets: ['25-34', '18-24'],
      gender: 'F',
      geo: { include: { states: ['KA', 'KA'] }, exclude: { districts: ['KA-bengaluru-urban'] } },
    }),
    {
      ageBrackets: ['18-24', '25-34'],
      gender: 'F',
      geo: {
        include: { states: ['KA'], districts: undefined },
        exclude: { states: undefined, districts: ['KA-bengaluru-urban'] },
      },
    },
  );
});

test('flags contradictory and no-op geo rules', () => {
  const levels = (targeting) => validateTargeting(targeting).map((issue) => issue.level);

  assert.deepEqual(levels({ geo: { include: { states: ['KA'] }, exclude: { districts: ['KA-bengaluru-urban'] } } }), []);
  assert.deepEqual(levels({ geo: { exclude: { districts: ['DL-shahdara'] } } }), []);
  assert.deepEqual(
    levels({ geo: { include: { districts: ['KA-mysuru'] }, exclude: { districts: ['KA-mysuru'] } } }),
    ['error'],
  );
  assert.deepEqual(levels({ geo: { include: { states: ['KA'] }, exclude: { states: ['KA'] } } }), ['error']);
  assert.deepEqual(
    levels({ geo: { include: { districts: ['MH-pune'] }, exclude: { states: ['MH'] } } }),
    ['error'],
  );
  assert.deepEqual(
    levels({ geo: { include: { states: ['KA'] }, exclude: { districts: ['TN-chennai'] } } }),
    ['warning'],
  );
  assert.deepEqual(
    levels({ geo: { include: { states: ['KA'], districts: ['KA-mysuru'] } } }),
    ['warning'],
  );
});

test('estimates audience size from a model', () => {
  const model = {
    usersByState: { AA: 1000, BB: 500 },
    districtsByState: { AA: ['AA-x', 'AA-y', 'AA-z'], BB: ['BB-p', 'BB-q'] },
    districtWeight: { 'AA-x': 0.5 },
  };
  assert.equal(estimateAudience({}, model), 1500);
  assert.equal(estimateAudience({ geo: { include: { states: ['AA'] } } }, model), 1000);
  assert.equal(
    estimateAudience({ geo: { include: { states: ['AA'] }, exclude: { districts: ['AA-x'] } } }, model),
    500,
  );
  assert.equal(estimateAudience({ geo: { include: { districts: ['AA-y', 'BB-p'] } } }, model), 500);
  assert.equal(estimateAudience({ geo: { exclude: { states: ['BB'] } } }, model), 1000);
  assert.equal(estimateAudience({ ageBrackets: ['18-24'] }, model), 510);
  assert.equal(estimateAudience({ gender: 'F' }, model), 660);
  assert.equal(estimateAudience({ geo: { include: { districts: ['ZZ-nowhere'] } } }, model), 0);
});

test('rounds estimates to two significant figures', () => {
  assert.equal(roundEstimate(123456), 120000);
  assert.equal(roundEstimate(987), 990);
  assert.equal(roundEstimate(5), 5);
  assert.equal(roundEstimate(0), 0);
});

function validDraft(overrides = {}) {
  const now = Date.parse('2026-06-01T10:00:00Z');
  return {
    now,
    draft: {
      headline: '₹150 off weekday coffee',
      description: 'Bring the team.',
      terms: ['Valid Monday to Friday.'],
      storyImageUrl: 'https://images.unsplash.com/photo-1?w=1080',
      coverImageUrl: 'https://images.unsplash.com/photo-1?w=1280',
      offer: { type: 'flat', valueMinor: 15000, minBillMinor: 60000, minGroupSize: 3 },
      voucherPolicy: { codePrefix: 'BRB', validityDays: 14, redemptionLimit: 500, dailyLimit: 50, perUserLimit: 1 },
      targeting: { geo: { include: { districts: ['KA-bengaluru-urban'] } } },
      channel: 'in_store',
      outletIds: [],
      startAt: '2026-06-02T00:00:00.000Z',
      endAt: '2026-07-02T00:00:00.000Z',
      eventType: 'COFFEE',
      eventName: 'Coffee at Brew Bros',
      ...overrides,
    },
  };
}

test('validates campaign drafts step by step', () => {
  const ok = validDraft();
  assert.equal(hasDraftErrors(validateCampaignDraft(ok.draft, { now: ok.now })), false);

  const bad = validDraft({
    headline: 'Hi',
    offer: { type: 'flat', valueMinor: 70000, minBillMinor: 60000, minGroupSize: 1 },
    storyImageUrl: 'http://insecure.example/x.jpg',
    voucherPolicy: { codePrefix: 'brb1', validityDays: 0, redemptionLimit: 10, dailyLimit: 20, perUserLimit: 1 },
    targeting: { geo: { include: { states: ['KA'] }, exclude: { states: ['KA'] } } },
    endAt: '2026-06-01T00:00:00.000Z',
  });
  const errors = validateCampaignDraft(bad.draft, { now: bad.now, nameOf: (id) => `<${id}>` });
  assert.equal(errors.offer.length, 3);
  assert.deepEqual(errors.creative, ['Add a story creative (https image URL).']);
  assert.deepEqual(errors.audience, ['<KA> is both included and excluded.']);
  assert.equal(errors.rules.length, 4);

  const percent = validDraft({ offer: { type: 'percent', percentBp: 2500, minGroupSize: 3 } });
  assert.deepEqual(validateCampaignDraft(percent.draft, { now: percent.now }).offer, [
    'Percentage offers need a maximum discount.',
  ]);

  const blankNumbers = validDraft({
    voucherPolicy: { codePrefix: 'BRB', validityDays: NaN, redemptionLimit: NaN, dailyLimit: null, perUserLimit: NaN },
  });
  assert.equal(validateCampaignDraft(blankNumbers.draft, { now: blankNumbers.now }).rules.length, 3);
});

test('validates online checkout and booking campaigns against the partner', () => {
  const partner = {
    channels: ['online_code', 'api_booking'],
    bookingProducts: ['movie_tickets'],
    isAllowedUrl: (url) => new URL(url).protocol === 'https:' && new URL(url).hostname.endsWith('stylecart.example'),
  };
  const online = (config) =>
    validDraft({
      channel: 'online_code',
      online: {
        landingUrl: 'https://stylecart.example/lessgo',
        applyUrlTemplate: 'https://stylecart.example/cart?coupon={code}',
        platforms: ['web', 'android'],
        appliesTo: 'Fashion & footwear',
        codeSource: 'lessgo',
        ...config,
      },
    });
  const ok = online({});
  assert.equal(hasDraftErrors(validateCampaignDraft(ok.draft, { now: ok.now, partner })), false);

  const bad = online({
    landingUrl: 'https://evil.example/stylecart',
    applyUrlTemplate: 'https://stylecart.example/cart',
    platforms: [],
    appliesTo: 'x',
  });
  assert.deepEqual(validateCampaignDraft(bad.draft, { now: bad.now, partner }).rules, [
    'The shop link must be on your website’s domain.',
    'The apply-code link must contain {code}.',
    'Pick where the code works: website or apps.',
    'Say what the code applies to (3–80 characters).',
  ]);
  const insecure = online({ applyUrlTemplate: 'http://stylecart.example/cart?coupon={code}' });
  assert.deepEqual(validateCampaignDraft(insecure.draft, { now: insecure.now, partner }).rules, [
    'The apply-code link must be an https URL.',
  ]);

  const booking = (config) =>
    validDraft({
      channel: 'api_booking',
      offer: { type: 'flat', valueMinor: 30000, minBillMinor: 100000, minGroupSize: 4 },
      booking: { product: 'movie_tickets', minUnits: 4, maxUnits: 10, scope: 'All 2D & 3D shows', ...config },
    });
  const fine = booking({});
  assert.equal(hasDraftErrors(validateCampaignDraft(fine.draft, { now: fine.now, partner })), false);
  const tooSmall = booking({ product: 'hotels', minUnits: 0, maxUnits: 3, scope: '' });
  assert.deepEqual(validateCampaignDraft(tooSmall.draft, { now: tooSmall.now, partner }).rules, [
    'Pick a product your booking connection supports.',
    'Minimum per booking must be 1–20.',
    'Describe what can be booked (3–80 characters).',
  ]);
  const groupDoesntFit = booking({ maxUnits: 3, minUnits: 2 });
  assert.deepEqual(validateCampaignDraft(groupDoesntFit.draft, { now: groupDoesntFit.now, partner }).rules, [
    'Allow at least 4 per booking so the whole group fits.',
  ]);

  const inStore = validDraft();
  assert.deepEqual(validateCampaignDraft(inStore.draft, { now: inStore.now, partner }).offer, [
    'Pick one of your redemption channels.',
  ]);
  const missing = validDraft({ channel: 'api_booking' });
  assert.deepEqual(validateCampaignDraft(missing.draft, { now: missing.now }).rules, ['Add what can be booked.']);
});

test('gates portal areas by channel and issues counter staff only in store', () => {
  assert.equal(hasFeature(['in_store'], 'redeem'), true);
  assert.equal(hasFeature(['in_store'], 'sales'), false);
  assert.equal(hasFeature(['online_code'], 'outlets'), false);
  assert.equal(hasFeature(['api_booking'], 'integrations'), true);
  assert.equal(hasFeature(['in_store', 'api_booking'], 'sales'), true);
  assert.deepEqual(rolesFor(['online_code']), ['owner', 'manager']);
  assert.deepEqual(rolesFor(['in_store', 'api_booking']), ['owner', 'manager', 'cashier']);
  assert.equal(can('manager', 'sales'), true);
  assert.equal(can('cashier', 'sales'), false);
});

test('gates the Partner page, venue bookings and queries like the offers service', () => {
  for (const channels of [['in_store'], ['online_code'], ['api_booking']]) {
    assert.equal(hasFeature(channels, 'venue_page'), true, channels.join());
    assert.equal(hasFeature(channels, 'queries'), true, channels.join());
  }
  assert.equal(hasFeature(['in_store'], 'bookings'), true);
  assert.equal(hasFeature(['online_code', 'api_booking'], 'bookings'), false);

  for (const permission of ['venue', 'venue.write', 'bookings', 'bookings.setup', 'payouts', 'queries']) {
    assert.equal(can('owner', permission), true, permission);
  }
  for (const permission of ['venue', 'venue.write', 'bookings', 'bookings.setup', 'queries']) {
    assert.equal(can('manager', permission), true, permission);
  }
  assert.equal(can('manager', 'payouts'), false);
  assert.equal(can('cashier', 'bookings'), true);
  for (const permission of ['venue', 'venue.write', 'bookings.setup', 'payouts', 'queries']) {
    assert.equal(can('cashier', permission), false, permission);
  }
});

test('every login sees its own notifications; only owners choose who gets alerts', () => {
  for (const role of ['owner', 'manager', 'cashier']) assert.equal(can(role, 'notifications'), true, role);
  assert.equal(can('owner', 'notifications.settings'), true);
  assert.equal(can('manager', 'notifications.settings'), false);
  assert.equal(can('cashier', 'notifications.settings'), false);
});

test('only owners manage the team’s logins', () => {
  assert.equal(can('owner', 'team.write'), true);
  assert.equal(can('manager', 'team.write'), false);
  assert.equal(can('cashier', 'team.write'), false);
});

test('pauses, resumes, ends running campaigns and withdraws ones in review', () => {
  assert.equal(canChangeCampaignStatus('live', 'paused'), true);
  assert.equal(canChangeCampaignStatus('paused', 'live'), true);
  assert.equal(canChangeCampaignStatus('live', 'ended'), true);
  assert.equal(canChangeCampaignStatus('paused', 'ended'), true);
  assert.equal(canChangeCampaignStatus('in_review', 'draft'), true);
  // Not started yet, over, or never approved: nothing to end.
  assert.equal(canChangeCampaignStatus('scheduled', 'ended'), false);
  assert.equal(canChangeCampaignStatus('ended', 'ended'), false);
  assert.equal(canChangeCampaignStatus('rejected', 'draft'), false);
  assert.equal(canChangeCampaignStatus('live', 'draft'), false);
  assert.deepEqual(
    ['draft', 'in_review', 'scheduled', 'live', 'paused', 'ended', 'rejected'].filter(canChangeCampaignEnd),
    ['live', 'paused'],
  );
});

test('moves a running campaign’s end within the rules', () => {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const now = Date.parse('2026-12-15T06:00:00.000Z');
  const schedule = { startMs: now - 10 * day, endMs: now + 5 * day };
  assert.equal(campaignEndDateProblem(schedule, now + 20 * day, now), null);
  assert.equal(campaignEndDateProblem(schedule, now + 2 * hour, now), null);
  assert.equal(
    campaignEndDateProblem(schedule, now + 30 * 60_000, now),
    'Pick an end at least an hour from now — to stop it sooner, end the campaign now.',
  );
  assert.equal(campaignEndDateProblem(schedule, now + 171 * day, now), 'Campaigns can run for at most 180 days.');
  assert.equal(campaignEndDateProblem(schedule, schedule.endMs, now), 'That’s already the end date.');
  assert.equal(campaignEndDateProblem(schedule, Number.NaN, now), 'Pick a new end date and time.');
  // Never before the start.
  assert.equal(
    campaignEndDateProblem({ startMs: now + 3 * day, endMs: now + 9 * day }, now + 2 * day, now),
    'End date must be after the start date.',
  );
});

test('scopes roles and only honours same-portal redirects', () => {
  assert.equal(can('owner', 'integrations'), true);
  assert.equal(can('manager', 'integrations'), false);
  assert.equal(can('cashier', 'campaigns'), false);
  assert.equal(can('cashier', 'redeem'), true);

  assert.equal(safeNextPath('/partner/campaigns/cmp_1', 'owner'), '/partner/campaigns/cmp_1');
  assert.equal(safeNextPath('https://evil.example', 'owner'), '/partner/dashboard');
  assert.equal(safeNextPath('//evil.example', 'owner'), '/partner/dashboard');
  assert.equal(safeNextPath('/partner', 'owner'), '/partner/dashboard');
  assert.equal(safeNextPath('/partner/login', 'owner'), '/partner/dashboard');
  assert.equal(safeNextPath('/partner/signup', 'owner'), '/partner/dashboard');
  assert.equal(safeNextPath('/partnerx', 'owner'), '/partner/dashboard');
  assert.equal(safeNextPath(null, 'cashier'), '/partner/redeem');
  // Notification deep links keep their plain query string.
  assert.equal(safeNextPath('/partner/venue-bookings?booking=vbk_9f2k', 'owner'), '/partner/venue-bookings?booking=vbk_9f2k');
  assert.equal(safeNextPath('/partner/queries?query=vqy_1&view=all', 'manager'), '/partner/queries?query=vqy_1&view=all');
  for (const next of ['/partner/queries?next=https://evil.example', '/partner/queries?query=a%2F..', '/partner/queries?', '/partner/queries?query']) {
    assert.equal(safeNextPath(next, 'owner'), '/partner/dashboard', next);
  }
});

test('enforces the partner password policy', () => {
  assert.equal(newPasswordProblem('short1', { userId: 'slice.owner' }), 'Use at least 10 characters.');
  assert.equal(newPasswordProblem('onlyletters', { userId: 'slice.owner' }), 'Mix letters and numbers.');
  assert.equal(newPasswordProblem('Chaatstreet2026', { userId: 'chaatstreet.owner' }), 'Don’t include your user ID.');
  assert.match(newPasswordProblem('Welcome#4821x', { userId: 'chaatstreet.owner', previous: 'Welcome#4821x' }), /haven’t used/);
  assert.equal(newPasswordProblem('Monsoon-Chai-42', { userId: 'chaatstreet.owner', previous: 'Welcome#4821' }), null);
});
