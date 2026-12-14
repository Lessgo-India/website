import type { Metadata } from 'next';
import { RequirePermission } from '@ui/partner/PartnerGate';
import PartnerQueries from '@ui/partner/PartnerQueries';
import { deepLinkId } from '@web/lib/partner/notifications';

export const metadata: Metadata = { title: 'Queries' };

// ?query=<id> (a notification's link) opens that thread.
type PageProps = { searchParams: Promise<{ query?: string | string[] }> };

export default async function PartnerQueriesPage({ searchParams }: PageProps) {
  const { query } = await searchParams;
  return (
    <RequirePermission permission="queries" feature="queries">
      <PartnerQueries linkedQueryId={deepLinkId(query)} />
    </RequirePermission>
  );
}
