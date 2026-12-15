/**
 * Pure helpers for the public Partner pages (lessgo.in/venues/:handle):
 * contact links, the meta description and the JSON-LD. Unit-tested in
 * venuePages.test.mjs (type-only imports, so Node can load this file).
 */
import type { PublicVenuePage, VenueType, WeekdayKey } from './partner/venueTypes';

/** A partner handle as the offers service issues it (HANDLE_PATTERN). */
export const VENUE_HANDLE = /^[a-z][a-z0-9]{2,15}$/;

export function isVenueHandle(value: string): boolean {
  return VENUE_HANDLE.test(value);
}

/** A 10-digit Indian number (or 0 + STD code) → "tel:+918041234567". */
export function telHref(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return `tel:+${digits.length === 10 ? `91${digits}` : digits}`;
}

/** A 10-digit WhatsApp number → https://wa.me/919845012345. */
export function whatsappHref(number: string): string {
  const digits = number.replace(/\D/g, '');
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

/** "brewbros.cafe" (or "@brewbros.cafe") → the profile URL; null for anything else. */
export function instagramHref(handle: string): string | null {
  const name = handle.trim().replace(/^@/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(name) ? `https://www.instagram.com/${name}/` : null;
}

/** An http(s) website, as given; null for anything else (javascript:, data:, …). */
export function websiteHref(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Google Maps at the outlet's pin. */
export function mapsHref([latitude, longitude]: readonly [number, number]): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

/** "example.com" from a website URL, for link text. */
export function websiteLabel(href: string): string {
  return new URL(href).host.replace(/^www\./, '');
}

/** The meta description: the tagline, else the start of "about" (≤ 160 characters). */
export function venueDescription(page: Pick<PublicVenuePage, 'brandName' | 'venueTypeLabel' | 'tagline' | 'about'>): string {
  const text = (page.tagline.trim() || page.about.replace(/\s+/g, ' ').trim() || `${page.venueTypeLabel} on Lessgo`).trim();
  const description = `${page.brandName} — ${text}`;
  return description.length > 160 ? `${description.slice(0, 159).trimEnd()}…` : description;
}

const SCHEMA_TYPE: Partial<Record<VenueType, string>> = {
  cafe: 'CafeOrCoffeeShop',
  restaurant: 'Restaurant',
  bar_pub: 'BarOrPub',
  club_lounge: 'NightClub',
  gaming_arcade: 'EntertainmentBusiness',
  sports_turf: 'SportsActivityLocation',
  sports_court: 'SportsActivityLocation',
  banquet_hall: 'EventVenue',
  party_hall: 'EventVenue',
  comedy_theatre: 'EntertainmentBusiness',
  cinema: 'MovieTheater',
  adventure_park: 'AmusementPark',
  escape_room: 'EntertainmentBusiness',
  spa_wellness: 'DaySpa',
};

const SCHEMA_DAYS: Record<WeekdayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

/**
 * schema.org data for the page: a LocalBusiness per outlet (address, pin,
 * opening hours, phone), or the brand as an Organization when it has no
 * outlets.
 */
export function venueJsonLd(page: PublicVenuePage, url: string): Record<string, unknown> {
  const image = page.coverUrl ?? page.logoUrl;
  const telephone = page.contacts.phone ? telHref(page.contacts.phone).slice('tel:'.length) : undefined;
  const sameAs = [
    page.contacts.website ? websiteHref(page.contacts.website) : null,
    page.contacts.instagram ? instagramHref(page.contacts.instagram) : null,
  ].filter((link): link is string => !!link);
  const shared = {
    url,
    ...(image ? { image } : {}),
    ...(telephone ? { telephone } : {}),
    ...(page.contacts.email ? { email: page.contacts.email } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
  if (page.outlets.length === 0) {
    return {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: page.brandName,
      ...(page.logoUrl ? { logo: page.logoUrl } : {}),
      ...(page.tagline ? { description: page.tagline } : {}),
      ...shared,
    };
  }
  const openingHoursSpecification = (Object.keys(SCHEMA_DAYS) as WeekdayKey[]).flatMap((day) =>
    (page.workingHours[day] ?? []).map((interval) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: `https://schema.org/${SCHEMA_DAYS[day]}`,
      opens: interval.open,
      closes: interval.close === '24:00' ? '23:59' : interval.close,
    })),
  );
  return {
    '@context': 'https://schema.org',
    '@graph': page.outlets.map((outlet) => {
      const region = page.regions.find((candidate) => candidate.districtId === outlet.districtId);
      return {
        '@type': SCHEMA_TYPE[page.venueType] ?? 'LocalBusiness',
        name: outlet.name,
        brand: { '@type': 'Brand', name: page.brandName },
        ...(page.tagline ? { description: page.tagline } : {}),
        address: {
          '@type': 'PostalAddress',
          streetAddress: outlet.address,
          ...(region ? { addressLocality: region.name, addressRegion: region.stateCode } : {}),
          addressCountry: 'IN',
        },
        geo: { '@type': 'GeoCoordinates', latitude: outlet.coordinates[0], longitude: outlet.coordinates[1] },
        ...(page.priceLevel ? { priceRange: '₹'.repeat(page.priceLevel) } : {}),
        ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
        ...shared,
      };
    }),
  };
}
