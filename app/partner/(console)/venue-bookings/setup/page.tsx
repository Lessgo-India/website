import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import VenueBookingSetup from '@ui/partner/VenueBookingSetup';

export const metadata: Metadata = { title: 'Booking setup' };

// ?payments=onboarding: Cashfree sends the owner back here after verifying the business.
type PageProps = { searchParams: Promise<{ payments?: string | string[] }> };

export default async function PartnerBookingSetupPage({ searchParams }: PageProps) {
  const { payments } = await searchParams;
  return (
    <RequirePermission permission="bookings.setup" feature="bookings">
      <VenueBookingSetup returnedFromCashfree={(Array.isArray(payments) ? payments[0] : payments) === 'onboarding'} />
    </RequirePermission>
  );
}
