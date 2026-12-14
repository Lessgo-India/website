import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import VenueBookings from '@ui/partner/VenueBookings';

export const metadata: Metadata = { title: 'Venue bookings' };

export default function PartnerVenueBookingsPage() {
  return (
    <RequirePermission permission="bookings" feature="bookings">
      <VenueBookings />
    </RequirePermission>
  );
}
