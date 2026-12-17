'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { can } from '@web/lib/partner/rules';
import { useSignedInPartner } from './PartnerSessionProvider';

const TABS = [
  { href: '/partner/venue-bookings', label: 'Bookings' },
  { href: '/partner/venue-bookings/insights', label: 'Insights' },
  { href: '/partner/venue-bookings/setup', label: 'Setup' },
] as const;

/** "Bookings | Insights | Setup" above the venue-booking pages; counter staff only get the list. */
export default function VenueBookingsTabs() {
  const pathname = usePathname();
  const session = useSignedInPartner();
  if (!can(session.user.role, 'bookings.setup')) return null;
  return (
    <nav aria-label="Venue bookings" className="mb-6 inline-flex gap-1 rounded-full border border-line bg-bg-elev p-1">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold transition-colors ${
              active ? 'bg-ink text-bg' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
