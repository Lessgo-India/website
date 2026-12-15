import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import VenueInsights from '@ui/partner/VenueInsights';

export const metadata: Metadata = { title: 'Booking insights' };

export default function PartnerVenueInsightsPage() {
  return (
    <RequirePermission permission="bookings.setup" feature="bookings">
      <VenueInsights />
    </RequirePermission>
  );
}
