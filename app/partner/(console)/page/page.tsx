import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import PartnerVenuePage from '@ui/partner/PartnerVenuePage';

export const metadata: Metadata = { title: 'Partner page' };

export default function PartnerVenuePageRoute() {
  return (
    <RequirePermission permission="venue" feature="venue_page">
      <PartnerVenuePage />
    </RequirePermission>
  );
}
