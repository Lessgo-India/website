import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import VenueBookingSetup from '@ui/partner/VenueBookingSetup';

export const metadata: Metadata = { title: 'Booking setup' };

export default function PartnerBookingSetupPage() {
  return (
    <RequirePermission permission="bookings.setup" feature="bookings">
      <VenueBookingSetup />
    </RequirePermission>
  );
}
