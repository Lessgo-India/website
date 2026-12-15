import type { MetadataRoute } from 'next';
import { listPublicVenues } from '@web/lib/api';
import { SITE_URL } from '@web/lib/config';

const base = SITE_URL || 'https://www.lessgo.in';

// Partner pages come and go, so the sitemap is built per request.
export const dynamic = 'force-dynamic';

/** Live Partner pages, or none when the backend can't be reached (the rest of the sitemap still works). */
async function venuePages(): Promise<MetadataRoute.Sitemap> {
  try {
    const venues = await listPublicVenues(5_000);
    return venues.map((venue) => ({
      url: `${base}/venues/${encodeURIComponent(venue.handle)}`,
      lastModified: Number.isNaN(Date.parse(venue.updatedAt)) ? new Date() : new Date(venue.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const routes: { path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }[] = [
    { path: '/', priority: 1, changeFrequency: 'weekly' },
    { path: '/features', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/download', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/partner', priority: 0.8, changeFrequency: 'monthly' },
    { path: '/venues', priority: 0.7, changeFrequency: 'daily' },
    { path: '/help', priority: 0.7, changeFrequency: 'monthly' },
    { path: '/delete-account', priority: 0.5, changeFrequency: 'monthly' },
    { path: '/whats-new', priority: 0.5, changeFrequency: 'weekly' },
    { path: '/policy', priority: 0.4, changeFrequency: 'monthly' },
    { path: '/terms', priority: 0.4, changeFrequency: 'monthly' },
    { path: '/child-safety', priority: 0.4, changeFrequency: 'monthly' },
  ];

  return [
    ...routes.map((route) => ({
      url: `${base}${route.path}`,
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...(await venuePages()),
  ];
}
