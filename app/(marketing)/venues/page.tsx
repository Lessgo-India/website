import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { venues as copy } from '@content/site';
import { breadcrumbSchema, JsonLd } from '@ui/JsonLd';
import { PageHeader } from '@ui/PageHeader';
import { Container } from '@ui/Section';
import { listPublicVenues } from '@web/lib/api';
import { SITE_URL } from '@web/lib/config';
import type { PublicVenueListItem } from '@web/lib/partner/venueTypes';

const base = SITE_URL || 'https://www.lessgo.in';

// The list changes whenever a partner publishes, so it's read per request.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Venues for groups',
  description: copy.index.body,
  alternates: { canonical: '/venues' },
};

/** Every live Partner page, or null when the backend can't be reached. */
async function loadVenues(): Promise<PublicVenueListItem[] | null> {
  try {
    return await listPublicVenues();
  } catch {
    return null;
  }
}

/** A–Z by brand name; names starting with anything else go under "#". */
function byInitial(venues: readonly PublicVenueListItem[]): [string, PublicVenueListItem[]][] {
  const groups = new Map<string, PublicVenueListItem[]>();
  for (const venue of [...venues].sort((a, b) => a.brandName.localeCompare(b.brandName, 'en-IN', { sensitivity: 'base' }))) {
    const first = venue.brandName.trim().charAt(0).toUpperCase();
    const initial = /[A-Z]/.test(first) ? first : '#';
    groups.set(initial, [...(groups.get(initial) ?? []), venue]);
  }
  return [...groups.entries()].sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
}

export default async function VenuesPage() {
  const venues = await loadVenues();
  const groups = venues ? byInitial(venues) : [];

  return (
    <>
      <JsonLd
        data={breadcrumbSchema(base, [
          { name: 'Home', path: '/' },
          { name: 'Venues', path: '/venues' },
        ])}
      />
      <PageHeader eyebrow={copy.index.eyebrow} title={copy.index.title} body={copy.index.body} />
      <Container className="pb-24">
        {venues === null ? (
          <p role="status" className="rounded-xl border border-line bg-surface px-6 py-10 text-center text-ink-muted">
            {copy.index.unavailable}
          </p>
        ) : groups.length === 0 ? (
          <p className="rounded-xl border border-line bg-surface px-6 py-10 text-center text-ink-muted">{copy.index.empty}</p>
        ) : (
          <div className="space-y-10">
            {groups.map(([initial, items]) => (
              <section key={initial} aria-labelledby={`venues-${initial}`}>
                <h2 id={`venues-${initial}`} className="font-mono text-sm uppercase tracking-[0.18em] text-ink-faint">
                  {initial}
                </h2>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((venue) => (
                    <li key={venue.handle}>
                      <Link
                        href={`/venues/${venue.handle}`}
                        className="group flex min-h-[4.5rem] items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4 transition-colors hover:border-line-strong hover:bg-surface-2"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-ink">{venue.brandName}</span>
                          <span className="block text-sm text-ink-muted">{venue.venueTypeLabel}</span>
                        </span>
                        <ChevronRight className="h-5 w-5 flex-none text-ink-faint transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Container>
    </>
  );
}
