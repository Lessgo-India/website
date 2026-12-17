/**
 * The website's checkout for online venue advances (/pay/venue/:bookingId).
 *
 * The app opens lessgo.in/pay/venue/<bookingId>#session=…&mode=…&order=…&amount=…&venue=…
 * in the system browser (UPI apps open from there). The payment session stays
 * in the fragment — it never reaches the website's server — and is handed to
 * Cashfree's JS checkout. Cashfree returns the guest to
 * /pay/venue/<bookingId>/done?order_id=…; the offers service learns the result
 * from Cashfree's webhook, never from these pages.
 *
 * Self-contained so node's test runner can load it (venueCheckout.test.mjs).
 */

export const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

/** The Lessgo app's URL scheme; myapp://venues/bookings/<id> opens a booking. */
export const APP_SCHEME = 'myapp';

/** Cashfree's two environments; Lessgo's built-in "test" checkout never sends guests here. */
export type CheckoutMode = 'sandbox' | 'production';

export interface CheckoutFragment {
  /** Cashfree's payment_session_id. */
  sessionId: string;
  mode: CheckoutMode;
  /** "lg_<booking id>_<attempt>". */
  orderId: string;
  /** The advance, in paise. */
  amountMinor: number;
  /** The outlet's name, when the app sent it. */
  venueName: string | null;
}

/** Booking ids are "vbk_…". */
export function isVenueBookingId(value: string): boolean {
  return /^vbk_[A-Za-z0-9_-]{4,64}$/.test(value);
}

/** An order of this booking: "lg_<booking id>_<attempt>". */
export function isBookingOrderId(orderId: string, bookingId: string): boolean {
  const prefix = `lg_${bookingId}_`;
  return orderId.startsWith(prefix) && /^\d{1,4}$/.test(orderId.slice(prefix.length));
}

const SESSION_PATTERN = /^[A-Za-z0-9._~+/=-]{8,2048}$/;
const MAX_VENUE_NAME = 120;

function venueNameOf(value: string | null): string | null {
  if (!value) return null;
  // Display text only (React escapes it): control characters become spaces, spaces are tidied.
  const name = Array.from(value)
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f ? ' ' : character;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return name ? Array.from(name).slice(0, MAX_VENUE_NAME).join('') : null;
}

/**
 * The checkout the app put in the fragment, or null when it's missing,
 * malformed or for another booking ("This payment link is incomplete").
 */
export function parseCheckoutFragment(hash: string, bookingId: string): CheckoutFragment | null {
  if (!isVenueBookingId(bookingId)) return null;
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const sessionId = params.get('session')?.trim() ?? '';
  const mode = params.get('mode');
  const orderId = params.get('order')?.trim() ?? '';
  const amount = params.get('amount')?.trim() ?? '';
  if (!SESSION_PATTERN.test(sessionId)) return null;
  if (mode !== 'sandbox' && mode !== 'production') return null;
  if (!isBookingOrderId(orderId, bookingId)) return null;
  if (!/^\d{1,10}$/.test(amount) || Number(amount) <= 0) return null;
  return { sessionId, mode, orderId, amountMinor: Number(amount), venueName: venueNameOf(params.get('venue')) };
}

/** "₹1,250" or "₹1,250.50" — paise to rupees, Indian grouping. */
export function formatAdvance(amountMinor: number): string {
  const fractional = amountMinor % 100 !== 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: fractional ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}

/** Opens the booking in the Lessgo app. */
export function appBookingUrl(bookingId: string): string {
  return `${APP_SCHEME}://venues/bookings/${encodeURIComponent(bookingId)}`;
}

/** The done page's ?order_id= (Cashfree's return URL), when it's an order of this booking. */
export function returnedOrderId(value: string | string[] | undefined, bookingId: string): string | null {
  const orderId = Array.isArray(value) ? value[0] : value;
  return orderId && isBookingOrderId(orderId, bookingId) ? orderId : null;
}

/** sessionStorage key: the checkout opens by itself once per order, so Back from Cashfree doesn't bounce the guest straight back. */
export function autoStartKey(orderId: string): string {
  return `lessgo.pay.started.${orderId}`;
}
