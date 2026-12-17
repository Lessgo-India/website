import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { breadcrumbSchema, JsonLd } from '@ui/JsonLd';
import PublicVenuePage from '@ui/venues/PublicVenuePage';
import { ApiError, getPublicVenuePage } from '@web/lib/api';
import { SITE_NAME, SITE_URL } from '@web/lib/config';
import type { PublicVenuePage as Venue } from '@web/lib/partner/venueTypes';
import { isVenueHandle, venueDescription, venueJsonLd } from '@web/lib/venuePages';

// Next 15+ passes route params as a promise.
type PageProps = { params: Promise<{ handle: string }> };

const base = SITE_URL || 'https://www.lessgo.in';

/**
 * The live Partner page and when it was read (for "Open now"), or null when
 * there is none (unknown, unpublished, hidden or suspended: 404). Other
 * failures throw, so a backend outage is an error page rather than a "not
 * found" search engines would drop. Deduped between generateMetadata and the
 * page render.
 */
const loadVenue = cache(async (handle: string): Promise<{ venue: Venue; at: number } | null> => {
  if (!isVenueHandle(handle)) return null;
  try {
    return { venue: await getPublicVenuePage(handle), at: Date.now() };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
});

function venueTitle(venue: Venue): string {
  const region = venue.regions[0]?.name;
  return `${venue.brandName} · ${venue.venueTypeLabel}${region ? ` in ${region}` : ''}`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { handle } = await params;
  const venue = (await loadVenue(handle))?.venue;
  if (!venue) return { title: 'Venue not found', robots: { index: false, follow: true } };
  const path = `/venues/${venue.handle}`;
  const description = venueDescription(venue);
  const image = venue.coverUrl ?? venue.logoUrl;
  return {
    title: venueTitle(venue),
    description,
    alternates: { canonical: path },
    // A business's own public page: meant to be found.
    robots: { index: true, follow: true },
    openGraph: {
      title: venue.brandName,
      description,
      url: path,
      siteName: SITE_NAME,
      type: 'website',
      images: image ? [{ url: image, alt: venue.brandName }] : undefined,
    },
    twitter: {
      card: venue.coverUrl ? 'summary_large_image' : 'summary',
      title: venue.brandName,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function VenuePage({ params }: PageProps) {
  const { handle } = await params;
  const loaded = await loadVenue(handle);
  if (!loaded) notFound();
  const { venue, at } = loaded;
  const path = `/venues/${venue.handle}`;
  return (
    <>
      <JsonLd data={venueJsonLd(venue, `${base}${path}`)} />
      <JsonLd
        data={breadcrumbSchema(base, [
          { name: 'Home', path: '/' },
          { name: 'Venues', path: '/venues' },
          { name: venue.brandName, path },
        ])}
      />
      <PublicVenuePage venue={venue} now={at} />
    </>
  );
}
