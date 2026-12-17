/**
 * Online advances (`online_prepay`): the owner's Cashfree account as the
 * portal describes it, and an online advance on a booking as the bookings
 * list and detail show it.
 *
 * Self-contained (type-only imports) so the node test runner can load it —
 * see onlinePayments.test.mjs.
 */
import type { OnlinePaymentsMode, OnlinePaymentsStatus, VenueBookingPayment } from './venueTypes';

/** Where owners take a rejected or suspended account. */
export const CASHFREE_SUPPORT_URL = 'https://www.cashfree.com/contact-us/';

/** The badge for an account outside production: "Test mode" (Lessgo's built-in test provider) or "Sandbox" (Cashfree's). */
export function onlinePaymentsModeLabel(mode: OnlinePaymentsMode | undefined): string | null {
  if (mode === 'test') return 'Test mode';
  if (mode === 'sandbox') return 'Sandbox';
  return null;
}

/** The Online payments card's headline and explanation for each account status. */
export const ONLINE_PAYMENTS_STATUS_COPY: Record<OnlinePaymentsStatus, { title: string; body: string }> = {
  not_started: {
    title: 'Take advances online',
    body: 'Guests pay the advance online — UPI, cards or netbanking — straight into your own Cashfree account. Bookings are confirmed when they pay and refunded automatically when they’re cancelled. Cashfree’s fees apply; Lessgo takes nothing. Cashfree needs your business KYC (PAN and a bank account) before it switches payments on.',
  },
  pending: {
    title: 'Verify your business with Cashfree',
    body: 'Cashfree needs your business KYC — PAN, bank account and business details — before guests can pay online. Open the verification page and finish it; online advances start as soon as Cashfree approves.',
  },
  active: {
    title: 'Online payments are on',
    body: 'Guests can pay advances online at outlets set to “Online advance”. The money settles to your Cashfree account, and refunds go back to guests automatically.',
  },
  rejected: {
    title: 'Cashfree couldn’t approve your account',
    body: 'Online advances can’t be switched on. Contact Cashfree support with your merchant ID to find out why — you can keep taking UPI advances or payment at the venue meanwhile.',
  },
  suspended: {
    title: 'Online payments are suspended',
    body: 'Cashfree has paused your account, so guests can’t pay advances online. Contact Cashfree support with your merchant ID, and switch your outlets to another payment option meanwhile.',
  },
};

/** What a partner returning from Cashfree's verification page (?payments=onboarding) is told after the re-check. */
export function onboardingReturnNote(status: OnlinePaymentsStatus): string {
  switch (status) {
    case 'active':
      return 'Cashfree approved your account — online payments are on.';
    case 'pending':
      return 'Thanks — Cashfree is checking your details. Online advances start once they approve; use “Check status” to see where it stands.';
    case 'not_started':
      return 'Online payments aren’t set up yet.';
    default:
      return ONLINE_PAYMENTS_STATUS_COPY[status].title;
  }
}

// ── Starting online payments ────────────────────────────────────────────────

const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** A 10-digit Indian mobile ("+91 98…" / "098…" accepted), or null — as the offers service reads it. */
export function normaliseMobile(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** Everything that stops the start form from being sent (the offers service checks the same). */
export function onlinePaymentsStartProblems(input: { legalName: string; email: string; phone: string }): string[] {
  const problems: string[] = [];
  const name = input.legalName.trim();
  if (name.length < 2 || name.length > 100) problems.push('Enter your registered business name.');
  const email = input.email.trim();
  if (!EMAIL_PATTERN.test(email) || email.length > 254) problems.push('Enter an email address Cashfree can reach you at.');
  if (!normaliseMobile(input.phone)) problems.push('Enter a 10-digit mobile number.');
  return problems;
}

// ── Online advances on bookings ─────────────────────────────────────────────

/**
 * none           — nothing owed (e.g. declined on arrival)
 * due            — waiting for the guest to pay
 * failed_try     — still due; the guest's last try failed or was abandoned
 * paid           — paid online (verified by the gateway)
 * refund_pending — being refunded automatically
 * refund_failed  — the automatic refund failed: the partner refunds by hand
 * refunded       — back with the guest
 */
export type OnlineAdvanceState = 'none' | 'due' | 'failed_try' | 'paid' | 'refund_pending' | 'refund_failed' | 'refunded';

export function onlineAdvanceState(payment: Pick<VenueBookingPayment, 'status' | 'online'>): OnlineAdvanceState {
  switch (payment.status) {
    case 'due':
    case 'submitted':
      return payment.online?.lastAttempt ? 'failed_try' : 'due';
    case 'verified':
      return 'paid';
    case 'refund_due':
      // Refunds start by themselves; only a failed one needs the partner.
      return payment.online?.refund?.status === 'failed' ? 'refund_failed' : 'refund_pending';
    case 'refunded':
      return 'refunded';
    default:
      return 'none';
  }
}

/**
 * The online advance in words: short for the bookings table, detailed for the
 * booking (`formatTime` renders the payment time, e.g. "Mon 14 Dec, 7:05 pm").
 */
export function onlineAdvanceLabel(
  payment: Pick<VenueBookingPayment, 'status' | 'online'>,
  options: { detailed?: boolean; formatTime?: (iso: string) => string } = {},
): string {
  const { detailed = false, formatTime } = options;
  switch (onlineAdvanceState(payment)) {
    case 'due':
      return detailed ? 'Waiting for the online advance' : 'Online advance due';
    case 'failed_try':
      return detailed ? 'Last try failed — the guest can pay again' : 'Last try failed';
    case 'paid':
      return detailed && payment.online?.paidAt && formatTime ? `Paid online ${formatTime(payment.online.paidAt)}` : 'Paid online';
    case 'refund_pending':
      return 'Refund in progress';
    case 'refund_failed':
      return detailed ? 'Automatic refund failed — refund the guest yourself, then mark it refunded' : 'Refund failed';
    case 'refunded':
      // Marked refunded by the partner after the automatic refund failed.
      return payment.online?.refund?.status === 'failed' ? 'Refunded by you' : 'Refunded';
    case 'none':
      return 'Nothing due';
  }
}
