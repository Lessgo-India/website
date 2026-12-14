import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import VenueBookings from '@ui/partner/VenueBookings';
import { deepLinkId } from '@web/lib/partner/notifications';

export const metadata: Metadata = { title: 'Venue bookings' };

// ?booking=<id> (a notification's link) opens that booking.
type PageProps = { searchParams: Promise<{ booking?: string | string[] }> };

export default async function PartnerVenueBookingsPage({ searchParams }: PageProps) {
  const { booking } = await searchParams;
  return (
    <RequirePermission permission="bookings" feature="bookings">
      <VenueBookings linkedBookingId={deepLinkId(booking)} />
    </RequirePermission>
  );
}
