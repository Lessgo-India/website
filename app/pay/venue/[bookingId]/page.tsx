import type { Metadata } from 'next';
import VenueCheckout from '@ui/pay/VenueCheckout';

export const metadata: Metadata = { title: 'Pay your advance' };

// The payment session is in the URL fragment, which only the browser sees (VenueCheckout reads it).
type PageProps = { params: Promise<{ bookingId: string }> };

export default async function VenueCheckoutPage({ params }: PageProps) {
  const { bookingId } = await params;
  return <VenueCheckout bookingId={bookingId} />;
}
