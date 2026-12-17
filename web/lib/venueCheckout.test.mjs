import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appBookingUrl,
  autoStartKey,
  formatAdvance,
  isVenueBookingId,
  parseCheckoutFragment,
  returnedOrderId,
} from './venueCheckout.ts';

const BOOKING = 'vbk_8KQ2M4X7ZP';

/** The fragment exactly as the offers service builds it (cashfree.gateway.ts checkoutUrl). */
function fragment(overrides = {}) {
  const params = new URLSearchParams({
    session: 'session_a1VXIPJo8kh7-IBigVXX8LgTMupQW_cu4FkLEuSbiW',
    mode: 'production',
    order: `lg_${BOOKING}_2`,
    amount: '60000',
    venue: 'Brew Bros – Whitefield',
    ...overrides,
  });
  for (const [key, value] of Object.entries(overrides)) if (value === undefined) params.delete(key);
  return `#${params.toString()}`;
}

test('reads the checkout the app put in the fragment', () => {
  assert.deepEqual(parseCheckoutFragment(fragment(), BOOKING), {
    sessionId: 'session_a1VXIPJo8kh7-IBigVXX8LgTMupQW_cu4FkLEuSbiW',
    mode: 'production',
    orderId: `lg_${BOOKING}_2`,
    amountMinor: 60_000,
    venueName: 'Brew Bros – Whitefield',
  });
  // Without the leading "#", in sandbox, and with no venue name.
  const sandbox = parseCheckoutFragment(fragment({ mode: 'sandbox', venue: undefined }).slice(1), BOOKING);
  assert.equal(sandbox?.mode, 'sandbox');
  assert.equal(sandbox?.venueName, null);
});

test('calls an incomplete or foreign payment link incomplete', () => {
  for (const [name, hash] of [
    ['empty', ''],
    ['no session', fragment({ session: undefined })],
    ['short session', fragment({ session: 'abc' })],
    ['session with spaces', fragment({ session: 'session abc def ghi' })],
    ['test mode', fragment({ mode: 'test' })],
    ['no mode', fragment({ mode: undefined })],
    ['another booking', fragment({ order: 'lg_vbk_OTHER123_1' })],
    ['bad attempt', fragment({ order: `lg_${BOOKING}_x` })],
    ['zero amount', fragment({ amount: '0' })],
    ['rupees amount', fragment({ amount: '600.00' })],
    ['negative amount', fragment({ amount: '-600' })],
  ]) {
    assert.equal(parseCheckoutFragment(hash, BOOKING), null, name);
  }
  assert.equal(parseCheckoutFragment(fragment(), 'not-a-booking'), null);
  assert.equal(isVenueBookingId('vbk_demo_brew_bros_3'), true);
  assert.equal(isVenueBookingId('vbk_<script>'), false);
});

test('keeps the venue name as plain, bounded text', () => {
  const name = (venue) => parseCheckoutFragment(fragment({ venue }), BOOKING)?.venueName;
  assert.equal(name('  Strike\u0000 Zone\n\tLower   Parel  '), 'Strike Zone Lower Parel');
  assert.equal(name('   '), null);
  assert.equal(name('x'.repeat(500))?.length, 120);
});

test('formats the advance in rupees and links back to the booking in the app', () => {
  assert.equal(formatAdvance(60_000), '₹600');
  assert.equal(formatAdvance(125_050), '₹1,250.50');
  assert.equal(formatAdvance(10_000_000), '₹1,00,000');
  assert.equal(appBookingUrl(BOOKING), `myapp://venues/bookings/${BOOKING}`);
  assert.equal(autoStartKey(`lg_${BOOKING}_2`), `lessgo.pay.started.lg_${BOOKING}_2`);
});

test('shows the returned order only when it belongs to the booking', () => {
  assert.equal(returnedOrderId(`lg_${BOOKING}_2`, BOOKING), `lg_${BOOKING}_2`);
  assert.equal(returnedOrderId([`lg_${BOOKING}_3`, 'x'], BOOKING), `lg_${BOOKING}_3`);
  assert.equal(returnedOrderId('{order_id}', BOOKING), null);
  assert.equal(returnedOrderId('lg_vbk_OTHER123_1', BOOKING), null);
  assert.equal(returnedOrderId(undefined, BOOKING), null);
});
