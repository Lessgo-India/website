import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  Clock,
  FileText,
  Globe,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Sparkles,
  Ticket,
} from 'lucide-react';
import { venues as copy } from '@content/site';
import { ButtonLink } from '@ui/Button';
import { Container } from '@ui/Section';
import { StoreBadges } from '@ui/StoreBadges';
import { formatInr } from '@web/lib/partner/format';
import type { PublicVenuePage as Venue, WeekdayKey } from '@web/lib/partner/venueTypes';
import { AMENITY_LABELS, BOOKING_TYPE_DETAILS, priceLevelLabel, WEEKDAY_LABELS, WEEKDAYS } from '@web/lib/partner/venueCatalog';
import { formatInterval, openStatus } from '@web/lib/partner/venueRules';
import { instagramHref, mapsHref, telHref, websiteHref, websiteLabel, whatsappHref } from '@web/lib/venuePages';

const WEEKDAY_FROM_SUNDAY: readonly WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Today's weekday in IST. */
function istWeekday(now: number): WeekdayKey {
  return WEEKDAY_FROM_SUNDAY[new Date(now + 5.5 * 60 * 60 * 1000).getUTCDay()];
}

function SectionCard({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-line bg-surface p-6">
      <h2 id={id} className="text-lg font-bold text-ink">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** The brand's logo, or its emoji on the brand colour. */
function Logo({ venue, size }: { venue: Venue; size: number }) {
  return (
    <span
      className="relative inline-flex flex-none items-center justify-center overflow-hidden rounded-full border-4 border-surface bg-surface-2 shadow-soft"
      style={{ width: size, height: size, backgroundColor: venue.logoUrl ? undefined : venue.brandColor, fontSize: size * 0.45 }}
      aria-hidden="true"
    >
      {venue.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={venue.logoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        venue.logoEmoji
      )}
    </span>
  );
}

/**
 * The public Partner page (lessgo.in/venues/:handle): what groups see of a
 * venue in the Lessgo app, server-rendered for search and link previews.
 */
export default function PublicVenuePage({ venue, now }: { venue: Venue; now: number }) {
  const status = openStatus(venue.workingHours, now);
  const today = istWeekday(now);
  const bookable = venue.outlets.some((outlet) => outlet.bookable);
  const price = priceLevelLabel(venue.priceLevel);
  const website = venue.contacts.website ? websiteHref(venue.contacts.website) : null;
  const instagram = venue.contacts.instagram ? instagramHref(venue.contacts.instagram) : null;
  const hasContacts = !!(venue.contacts.phone || venue.contacts.whatsapp || venue.contacts.email || website || instagram);
  const facts = [
    venue.venueTypeLabel,
    price,
    venue.costForTwoMinor ? `${formatInr(venue.costForTwoMinor)} ${copy.page.costForTwo}` : '',
  ].filter(Boolean);

  return (
    <article className="pb-20">
      <Container className="pt-6 sm:pt-10">
        <Link href="/venues" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {copy.page.allVenues}
        </Link>

        <header className="mt-2">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface-2">
            {venue.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={venue.coverUrl} alt="" fetchPriority="high" className="aspect-[16/7] w-full object-cover sm:aspect-[16/6]" />
            ) : (
              <div
                className="aspect-[16/7] w-full sm:aspect-[16/6]"
                style={{ background: `linear-gradient(135deg, ${venue.brandColor}, var(--surface-2))` }}
              />
            )}
          </div>
          <div className="flex flex-col gap-3 px-2 sm:flex-row sm:items-start sm:gap-6 sm:px-6">
            <div className="-mt-12 flex sm:-mt-14">
              <Logo venue={venue} size={112} />
            </div>
            <div className="min-w-0 flex-1 sm:pt-3">
              <h1 className="text-[2rem] font-extrabold leading-tight text-ink sm:text-[2.5rem]">{venue.brandName}</h1>
              <p className="mt-1 text-sm font-semibold text-ink-muted">{facts.join(' · ')}</p>
            </div>
          </div>
          <div className="mt-5 max-w-3xl px-2 sm:px-6">
            {venue.tagline ? <p className="text-lg leading-relaxed text-ink">{venue.tagline}</p> : null}
            {status ? (
              <p className={`mt-3 inline-flex items-center gap-2 text-sm font-semibold ${status.open ? 'text-ok' : 'text-ink-muted'}`}>
                <Clock className="h-4 w-4" aria-hidden="true" />
                {status.label}
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink href="#app" size="lg">
                <CalendarCheck className="h-5 w-5" aria-hidden="true" />
                {bookable ? copy.page.bookCta : copy.page.appTitle}
              </ButtonLink>
              {venue.outlets.length > 0 ? (
                <ButtonLink href="#outlets" variant="secondary" size="lg">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                  {copy.page.outletsTitle}
                </ButtonLink>
              ) : null}
            </div>
          </div>
        </header>

        <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-6">
            {venue.offers.length > 0 ? (
              <SectionCard title={copy.page.offersTitle} id="venue-offers">
                <ul className="space-y-3">
                  {venue.offers.map((offer) => (
                    <li key={offer.campaignId} className="flex items-start gap-3">
                      <span className="inline-flex flex-none items-center gap-1.5 rounded-full bg-vibes-tint px-3 py-1 text-sm font-extrabold text-vibes">
                        <Ticket className="h-4 w-4" aria-hidden="true" />
                        {offer.label}
                      </span>
                      <span className="pt-1 text-sm text-ink">{offer.headline}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-ink-muted">{copy.page.offersBody}</p>
              </SectionCard>
            ) : null}

            {venue.about ? (
              <SectionCard title={copy.page.aboutTitle} id="venue-about">
                <p className="whitespace-pre-line leading-relaxed text-ink-muted">{venue.about}</p>
              </SectionCard>
            ) : null}

            {venue.galleryUrls.length > 0 ? (
              <SectionCard title={copy.page.galleryTitle} id="venue-photos">
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {venue.galleryUrls.map((url, index) => (
                    <li key={url} className="overflow-hidden rounded-lg bg-surface-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={`${venue.brandName}, photo ${index + 1}`} loading="lazy" className="aspect-square w-full object-cover" />
                    </li>
                  ))}
                </ul>
              </SectionCard>
            ) : null}

            {venue.outlets.length > 0 ? (
              <section id="outlets" aria-labelledby="venue-outlets" className="scroll-mt-24 rounded-xl border border-line bg-surface p-6">
                <h2 id="venue-outlets" className="text-lg font-bold text-ink">
                  {copy.page.outletsTitle}
                </h2>
                <ul className="mt-4 divide-y divide-line">
                  {venue.outlets.map((outlet) => (
                    <li key={outlet.outletId} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <h3 className="font-bold text-ink">{outlet.name}</h3>
                        <p className="mt-0.5 text-sm text-ink-muted">{outlet.address}</p>
                        {outlet.bookable && outlet.booking ? (
                          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ok-tint px-2.5 py-1 text-xs font-semibold text-ok">
                            <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            {copy.page.bookable} · {BOOKING_TYPE_DETAILS[outlet.booking.type].label}
                          </p>
                        ) : null}
                      </div>
                      <a
                        href={mapsHref(outlet.coordinates)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-profile hover:underline"
                      >
                        <Navigation className="h-4 w-4" aria-hidden="true" />
                        {copy.page.directions}
                        <span className="sr-only"> to {outlet.name} (opens Google Maps)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {venue.brochures.length > 0 ? (
              <SectionCard title={copy.page.brochuresTitle} id="venue-brochures">
                <ul className="space-y-2">
                  {venue.brochures.map((brochure) => (
                    <li key={brochure.id}>
                      <a
                        href={brochure.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-profile hover:underline"
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        {brochure.title}
                        <span className="sr-only"> ({brochure.kind === 'pdf' ? 'PDF' : 'image'}, opens in a new tab)</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            ) : null}
          </div>

          <aside className="space-y-6">
            <SectionCard title={copy.page.hoursTitle} id="venue-hours">
              <dl className="space-y-1.5 text-sm">
                {WEEKDAYS.map((day) => {
                  const intervals = venue.workingHours[day] ?? [];
                  return (
                    <div key={day} className={`flex justify-between gap-4 ${day === today ? 'font-semibold text-ink' : 'text-ink-muted'}`}>
                      <dt>{WEEKDAY_LABELS[day]}</dt>
                      <dd className="text-right">{intervals.length ? intervals.map(formatInterval).join(', ') : copy.page.closed}</dd>
                    </div>
                  );
                })}
              </dl>
              {venue.hoursNote ? <p className="mt-3 text-sm text-ink-muted">{venue.hoursNote}</p> : null}
            </SectionCard>

            {hasContacts ? (
              <SectionCard title={copy.page.contactTitle} id="venue-contact">
                <ul className="space-y-1 text-sm">
                  {venue.contacts.phone ? (
                    <ContactLink href={telHref(venue.contacts.phone)} icon={<Phone className="h-4 w-4" aria-hidden="true" />}>
                      {venue.contacts.phone}
                    </ContactLink>
                  ) : null}
                  {venue.contacts.whatsapp ? (
                    <ContactLink href={whatsappHref(venue.contacts.whatsapp)} external icon={<MessageCircle className="h-4 w-4" aria-hidden="true" />}>
                      WhatsApp
                    </ContactLink>
                  ) : null}
                  {venue.contacts.email ? (
                    <ContactLink href={`mailto:${venue.contacts.email}`} icon={<Mail className="h-4 w-4" aria-hidden="true" />}>
                      {venue.contacts.email}
                    </ContactLink>
                  ) : null}
                  {website ? (
                    <ContactLink href={website} external icon={<Globe className="h-4 w-4" aria-hidden="true" />}>
                      {websiteLabel(website)}
                    </ContactLink>
                  ) : null}
                  {instagram ? (
                    <ContactLink href={instagram} external icon={<Instagram className="h-4 w-4" aria-hidden="true" />}>
                      @{venue.contacts.instagram?.replace(/^@/, '')}
                    </ContactLink>
                  ) : null}
                </ul>
              </SectionCard>
            ) : null}

            {venue.amenities.length > 0 || price ? (
              <SectionCard title={copy.page.amenitiesTitle} id="venue-amenities">
                {venue.amenities.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {venue.amenities.map((amenity) => (
                      <li key={amenity} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-sm text-ink">
                        <Sparkles className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                        {AMENITY_LABELS[amenity]}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {price ? (
                  <p className={`text-sm text-ink-muted ${venue.amenities.length ? 'mt-4' : ''}`}>
                    <span className="font-semibold text-ink">{price}</span>
                    {venue.costForTwoMinor ? ` · about ${formatInr(venue.costForTwoMinor)} ${copy.page.costForTwo}` : ''}
                  </p>
                ) : null}
              </SectionCard>
            ) : null}

            {venue.regions.length > 0 ? (
              <SectionCard title={copy.page.regionsTitle} id="venue-regions">
                <ul className="flex flex-wrap gap-2">
                  {venue.regions.map((region) => (
                    <li key={region.districtId} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-sm text-ink">
                      <MapPin className="h-3.5 w-3.5 text-events" aria-hidden="true" />
                      {region.name}
                    </li>
                  ))}
                </ul>
              </SectionCard>
            ) : null}
          </aside>
        </div>

        <section id="app" aria-labelledby="venue-app" className="mt-12 scroll-mt-24 rounded-2xl border border-line bg-bg-elev p-6 sm:p-10">
          <h2 id="venue-app" className="text-[1.6rem] font-bold text-ink sm:text-[2rem]">
            {bookable ? copy.page.bookCta : copy.page.appTitle}
          </h2>
          <p className="mt-3 max-w-2xl leading-relaxed text-ink-muted">{copy.page.appBody}</p>
          <StoreBadges className="mt-6" />
        </section>
      </Container>
    </article>
  );
}

function ContactLink({ href, icon, external = false, children }: { href: string; icon: ReactNode; external?: boolean; children: ReactNode }) {
  return (
    <li>
      <a
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="inline-flex min-h-11 items-center gap-2.5 break-all font-semibold text-ink hover:text-profile"
      >
        <span className="text-ink-muted">{icon}</span>
        {children}
      </a>
    </li>
  );
}
