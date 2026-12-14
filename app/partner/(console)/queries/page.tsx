import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import PartnerQueries from '@ui/partner/PartnerQueries';

export const metadata: Metadata = { title: 'Queries' };

export default function PartnerQueriesPage() {
  return (
    <RequirePermission permission="queries" feature="queries">
      <PartnerQueries />
    </RequirePermission>
  );
}
