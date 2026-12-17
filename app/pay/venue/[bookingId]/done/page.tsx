import type { Metadata } from 'next';
import { Clock } from 'lucide-react';
import { buttonClassName } from '@ui/Button';
import { appBookingUrl, isVenueBookingId, returnedOrderId } from '@web/lib/venueCheckout';

export const metadata: Metadata = { title: 'Payment submitted' };

type PageProps = {
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<{ order_id?: string | string[] }>;
};

/**
 * Cashfree's return URL. It doesn't say how the payment went: the offers
 * service hears that from Cashfree's webhook and updates the booking in the
 * app, so this page never claims success.
 */
export default async function VenueCheckoutDonePage({ params, searchParams }: PageProps) {
  const [{ bookingId }, { order_id: orderParam }] = await Promise.all([params, searchParams]);
  const booking = isVenueBookingId(bookingId) ? bookingId : null;
  const orderId = booking ? returnedOrderId(orderParam, booking) : null;

  return (
    <section aria-labelledby="pay-done-title" className="rounded-2xl border border-line bg-surface p-6 shadow-soft">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-profile-tint text-profile">
        <Clock className="h-6 w-6" aria-hidden="true" />
      </span>
      <h1 id="pay-done-title" className="mt-4 font-display text-2xl font-bold leading-tight text-ink">
        Payment submitted — we’re confirming it.
      </h1>
      <p className="mt-2 text-ink-muted">Go back to Lessgo to see your booking.</p>
      {booking ? (
        <a href={appBookingUrl(booking)} className={buttonClassName('primary', 'lg', 'mt-6 w-full')}>
          Open Lessgo
        </a>
      ) : null}
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">
        If Lessgo doesn’t open, switch back to the app — your booking updates there in a moment. Didn’t finish paying? Try again from
        the booking in Lessgo.
      </p>
      {orderId ? <p className="mt-4 font-mono text-xs text-ink-muted">Order {orderId}</p> : null}
    </section>
  );
}
