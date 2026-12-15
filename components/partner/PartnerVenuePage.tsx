'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  EyeOff,
  FileText,
  ImageIcon,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react';
import { PARTNER_PAGES_EMAIL, publicVenueUrl } from '@web/lib/partner/config';
import { formatDate, formatRelative } from '@web/lib/partner/format';
import {
  conflictingBookingRefs,
  getVenueProfile,
  saveVenueProfile,
  setVenuePublished,
  uploadPartnerMedia,
} from '@web/lib/partner/partnerApi';
import {
  PARTNER_MEDIA_ACCEPT,
  partnerMediaError,
  partnerMediaHint,
  type PartnerMediaKind,
} from '@web/lib/partner/partnerMedia';
import { can, hasFeature, minorToRupeesInput, rupeesToMinor } from '@web/lib/partner/rules';
import type {
  OpeningInterval,
  VenueAmenity,
  VenueBrochureKind,
  VenuePriceLevel,
  VenueProfile,
  VenueProfileInput,
  VenueProfileView,
  VenueType,
  WeekdayKey,
  WorkingHours,
} from '@web/lib/partner/types';
import {
  AMENITY_LABELS,
  priceLevelLabel,
  VENUE_AMENITIES,
  VENUE_TYPE_DETAILS,
  VENUE_TYPES,
  WEEKDAY_LABELS,
  WEEKDAYS,
} from '@web/lib/partner/venueCatalog';
import {
  dayHoursProblem,
  isOvernight,
  MAX_INTERVALS_PER_DAY,
  openStatus,
  PAGE_SUGGESTION_LABELS,
  phoneDigits,
  PUBLISH_REQUIREMENT_LABELS,
  VENUE_PAGE_LIMITS,
  venueProfileProblems,
} from '@web/lib/partner/venueRules';
import { usePartnerSession, useSignedInPartner } from './PartnerSessionProvider';
import {
  AffectedBookingRefs,
  BrandAvatar,
  Card,
  ConfirmDialog,
  ErrorNote,
  ghostButtonClass,
  hintClass,
  inputClass,
  inputClassWithWidth,
  labelClass,
  LoadingBlock,
  PageHeader,
  primaryButtonClass,
  secondaryButtonClass,
  SegmentedControl,
  SuccessNote,
  Switch,
  ToggleChip,
} from './ui';
import { usePartnerQuery } from './usePartnerQuery';

interface BrochureDraft {
  /** Stable React key (the brochure id once saved). */
  key: string;
  id?: string;
  title: string;
  url: string;
  kind: VenueBrochureKind;
}

/** The page as the form edits it: text inputs stay strings until saving. */
interface PageDraft {
  venueType: VenueType | '';
  tagline: string;
  about: string;
  coverUrl: string;
  logoUrl: string;
  galleryUrls: string[];
  brochures: BrochureDraft[];
  workingHours: WorkingHours;
  hoursNote: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  instagram: string;
  amenities: VenueAmenity[];
  priceLevel: VenuePriceLevel | 0;
  costForTwo: string;
  extraDistrictIds: string[];
}

function toDraft(profile: VenueProfile): PageDraft {
  return {
    venueType: profile.venueType ?? '',
    tagline: profile.tagline,
    about: profile.about,
    coverUrl: profile.coverUrl ?? '',
    logoUrl: profile.logoUrl ?? '',
    galleryUrls: [...profile.galleryUrls],
    brochures: profile.brochures.map((brochure) => ({ key: brochure.id, ...brochure })),
    workingHours: structuredClone(profile.workingHours),
    hoursNote: profile.hoursNote,
    phone: profile.contacts.phone ?? '',
    whatsapp: profile.contacts.whatsapp ?? '',
    email: profile.contacts.email ?? '',
    website: profile.contacts.website ?? '',
    instagram: profile.contacts.instagram ?? '',
    amenities: [...profile.amenities],
    priceLevel: profile.priceLevel ?? 0,
    costForTwo: minorToRupeesInput(profile.costForTwoMinor),
    extraDistrictIds: [...profile.extraDistrictIds],
  };
}

/** The save request, or what to fix first. */
function toInput(draft: PageDraft): { input: VenueProfileInput } | { problems: string[] } {
  const costForTwo = draft.costForTwo.trim();
  const costForTwoMinor = costForTwo ? rupeesToMinor(costForTwo) : undefined;
  if (costForTwoMinor === null) return { problems: ['Enter the cost for two in rupees, e.g. 900.'] };
  const text = (value: string) => value.trim() || undefined;
  const website = text(draft.website);
  const workingHours = Object.fromEntries(
    WEEKDAYS.map((day) => [
      day,
      draft.workingHours[day].map((interval) =>
        // A time input can't show 24:00: 00:00 – 00:00 means open all day.
        interval.open === '00:00' && interval.close === '00:00' ? { open: '00:00', close: '24:00' } : { ...interval },
      ),
    ]),
  ) as WorkingHours;
  const input: VenueProfileInput = {
    ...(draft.venueType ? { venueType: draft.venueType } : {}),
    tagline: draft.tagline.trim(),
    about: draft.about.trim(),
    ...(draft.coverUrl ? { coverUrl: draft.coverUrl } : {}),
    ...(draft.logoUrl ? { logoUrl: draft.logoUrl } : {}),
    galleryUrls: draft.galleryUrls,
    brochures: draft.brochures.map(({ id, title, url, kind }) => ({ ...(id ? { id } : {}), title: title.trim(), url, kind })),
    workingHours,
    hoursNote: draft.hoursNote.trim(),
    contacts: {
      ...(text(draft.phone) ? { phone: phoneDigits(draft.phone) } : {}),
      ...(text(draft.whatsapp) ? { whatsapp: phoneDigits(draft.whatsapp) } : {}),
      ...(text(draft.email) ? { email: draft.email.trim() } : {}),
      ...(website ? { website: /^[a-z][a-z0-9+.-]*:/i.test(website) ? website : `https://${website}` } : {}),
      ...(text(draft.instagram) ? { instagram: draft.instagram.trim().replace(/^@/, '') } : {}),
    },
    amenities: VENUE_AMENITIES.filter((amenity) => draft.amenities.includes(amenity)),
    ...(draft.priceLevel ? { priceLevel: draft.priceLevel } : {}),
    ...(costForTwoMinor ? { costForTwoMinor } : {}),
    extraDistrictIds: draft.extraDistrictIds,
  };
  const problems = venueProfileProblems(input);
  return problems.length > 0 ? { problems } : { input };
}

/** Two time inputs and a remove button share one row, even on phones. */
const TIME_INPUT_CLASS = inputClassWithWidth('min-w-0 flex-1').replace('px-3.5', 'px-2');

const PRICE_LEVEL_OPTIONS = [
  { value: '0', label: 'Not set' },
  ...([1, 2, 3, 4] as const).map((level) => ({ value: String(level), label: priceLevelLabel(level) })),
] as const;

export default function PartnerVenuePage() {
  const session = useSignedInPartner();
  const query = usePartnerQuery(() => getVenueProfile(session), `${session.partner.id}:venue-profile`);

  return (
    <>
      <PageHeader
        title="Partner page"
        description="Your page in the Lessgo app: what groups see when they open your brand, find your outlets or ask you a question."
      />
      {query.error ? (
        <div className="mb-4">
          <ErrorNote message={query.error} onRetry={query.reload} />
        </div>
      ) : null}
      {!query.data && query.loading ? <LoadingBlock /> : null}
      {query.data?.hiddenByLessgo ? <HiddenByLessgo hidden={query.data.hiddenByLessgo} /> : null}
      {query.data ? (
        <VenuePageEditor key={session.partner.id} view={query.data} onView={(view) => query.setData(() => view)} />
      ) : null}
    </>
  );
}

/** Lessgo's moderation: the page is out of the app until Lessgo shows it again. */
function HiddenByLessgo({ hidden }: { hidden: NonNullable<VenueProfileView['hiddenByLessgo']> }) {
  const reason = hidden.reason.trim();
  return (
    <div className="mb-6 flex items-start gap-3 rounded-lg border border-down bg-down-tint px-4 py-3 text-sm text-ink">
      <EyeOff className="mt-0.5 h-4 w-4 flex-none text-down" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">
          Lessgo has hidden your page from the app{reason ? `: ${reason}` : '.'}
        </p>
        <p className="mt-1 text-ink-muted">
          Hidden {formatRelative(hidden.at)}. Groups can’t find it, book or ask questions until Lessgo shows it again. You can
          keep editing it — contact{' '}
          <a href={`mailto:${PARTNER_PAGES_EMAIL}`} className="font-semibold text-ink underline-offset-2 hover:underline">
            {PARTNER_PAGES_EMAIL}
          </a>
          .
        </p>
      </div>
    </div>
  );
}

function VenuePageEditor({ view, onView }: { view: VenueProfileView; onView: (view: VenueProfileView) => void }) {
  const session = useSignedInPartner();
  const { signedIn } = usePartnerSession();
  const canEdit = can(session.user.role, 'venue.write');
  const [baseline, setBaseline] = useState(() => toDraft(view.profile));
  const [draft, setDraft] = useState(baseline);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Bookings a 409 bookings_exist says the new hours would strand. */
  const [conflictRefs, setConflictRefs] = useState<string[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [baseline, draft]);
  const update = (patch: Partial<PageDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setSavedAt(null);
  };

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function discard() {
    setDraft(baseline);
    setError(null);
    setConflictRefs([]);
  }

  async function save() {
    setError(null);
    setConflictRefs([]);
    setSavedAt(null);
    const built = toInput(draft);
    if ('problems' in built) {
      setError(built.problems.join(' '));
      return;
    }
    setSaving(true);
    try {
      const saved = await saveVenueProfile(session, built.input);
      const next = toDraft(saved.profile);
      setBaseline(next);
      setDraft(next);
      onView(saved);
      setSavedAt(new Date().toISOString());
      // The page's DP is the brand logo, shown around the portal too.
      if ((saved.profile.logoUrl ?? '') !== (session.partner.logoUrl ?? '')) {
        const partner = { ...session.partner };
        if (saved.profile.logoUrl) partner.logoUrl = saved.profile.logoUrl;
        else delete partner.logoUrl;
        signedIn({ ...session, partner });
      }
    } catch (caught) {
      setError((caught as Error).message);
      setConflictRefs(conflictingBookingRefs(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <aside className="space-y-6 xl:sticky xl:top-8 xl:col-start-2 xl:row-start-1 xl:self-start">
        <PublishCard view={view} dirty={dirty} canEdit={canEdit} onView={onView} />
        <PagePreview draft={draft} />
      </aside>

      <form
        className="min-w-0 space-y-6 xl:col-start-1 xl:row-start-1"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
          <legend className="sr-only">Partner page details</legend>
          <BrandCard draft={draft} update={update} />
          <HoursCard draft={draft} update={update} />
          <ContactsCard draft={draft} update={update} />
          <BrochuresCard draft={draft} update={update} />
          <GalleryCard draft={draft} update={update} />
        </fieldset>
        <RegionsCard view={view} />

        {canEdit ? (
          <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 rounded-lg border border-line-strong bg-surface/95 p-4 shadow-lift backdrop-blur lg:bottom-4">
            <div aria-live="polite" className="space-y-3">
              {error ? (
                <ErrorNote message={error} details={conflictRefs.length > 0 ? <AffectedBookingRefs refs={conflictRefs} /> : undefined} />
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {savedAt ? (
                  <SuccessNote>Saved {view.profile.published ? '— live in the app now' : ''}</SuccessNote>
                ) : (
                  <p className="text-sm text-ink-muted">
                    {dirty
                      ? 'You have unsaved changes.'
                      : view.profile.updatedAt
                        ? `Last saved ${formatRelative(view.profile.updatedAt)}${view.profile.updatedBy ? ` by ${view.profile.updatedBy}` : ''}.`
                        : 'Nothing saved yet.'}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {dirty ? (
                    <button type="button" onClick={discard} disabled={saving} className={ghostButtonClass}>
                      Discard changes
                    </button>
                  ) : null}
                  <button type="submit" disabled={saving || !dirty} className={primaryButtonClass}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                    Save changes
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">Only owners and managers can edit the Partner page.</p>
        )}
      </form>
    </div>
  );
}

// ── Sections ────────────────────────────────────────────────────────────────

type SectionProps = { draft: PageDraft; update: (patch: Partial<PageDraft>) => void };

function BrandCard({ draft, update }: SectionProps) {
  return (
    <Card title="Brand">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <ImageField
          kind="logo"
          label="Logo"
          description="Your brand mark — the round picture on your page and offers. Square works best."
          url={draft.logoUrl}
          onChange={(logoUrl) => update({ logoUrl })}
          round
        />
        <ImageField
          kind="cover"
          label="Cover image"
          description="The wide photo at the top of your page (16:9)."
          url={draft.coverUrl}
          onChange={(coverUrl) => update({ coverUrl })}
        />
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="venue-type" className={labelClass}>
            Venue type
          </label>
          <select
            id="venue-type"
            value={draft.venueType}
            onChange={(event) => update({ venueType: event.target.value as VenueType | '' })}
            className={inputClass}
          >
            <option value="">Choose…</option>
            {VENUE_TYPES.map((type) => (
              <option key={type} value={type}>
                {VENUE_TYPE_DETAILS[type].emoji} {VENUE_TYPE_DETAILS[type].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="venue-cost" className={labelClass}>
            Cost for two (₹, optional)
          </label>
          <input
            id="venue-cost"
            inputMode="decimal"
            value={draft.costForTwo}
            onChange={(event) => update({ costForTwo: event.target.value })}
            placeholder="900"
            className={inputClass}
          />
        </div>
      </div>

      <div className="mt-4">
        <span id="venue-price-level" className={labelClass}>
          Price level
        </span>
        <SegmentedControl
          label="Price level"
          options={PRICE_LEVEL_OPTIONS}
          value={String(draft.priceLevel)}
          onChange={(value) => update({ priceLevel: Number(value) as VenuePriceLevel | 0 })}
        />
      </div>

      <TextField
        id="venue-tagline"
        label="Tagline"
        value={draft.tagline}
        max={VENUE_PAGE_LIMITS.tagline}
        placeholder="Craft beer & wood-fired pizza"
        onChange={(tagline) => update({ tagline })}
      />
      <TextField
        id="venue-about"
        label="About"
        value={draft.about}
        max={VENUE_PAGE_LIMITS.about}
        placeholder="What makes your place great for groups — food, music, games, space…"
        onChange={(about) => update({ about })}
        multiline
      />

      <fieldset className="mt-4">
        <legend className={labelClass}>Amenities</legend>
        <div className="flex flex-wrap gap-2">
          {VENUE_AMENITIES.map((amenity) => {
            const pressed = draft.amenities.includes(amenity);
            return (
              <ToggleChip
                key={amenity}
                pressed={pressed}
                onClick={() =>
                  update({
                    amenities: pressed ? draft.amenities.filter((item) => item !== amenity) : [...draft.amenities, amenity],
                  })
                }
              >
                {AMENITY_LABELS[amenity]}
              </ToggleChip>
            );
          })}
        </div>
      </fieldset>
    </Card>
  );
}

function TextField({
  id,
  label,
  value,
  max,
  placeholder,
  onChange,
  multiline = false,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
  placeholder?: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  const over = value.trim().length > max;
  return (
    <div className="mt-4">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          rows={6}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={`${id}-count`}
          aria-invalid={over || undefined}
          className={`${inputClass} py-2.5`}
        />
      ) : (
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={`${id}-count`}
          aria-invalid={over || undefined}
          className={inputClass}
        />
      )}
      <p id={`${id}-count`} className={`${hintClass} text-right ${over ? 'font-semibold text-down' : ''}`}>
        {value.trim().length.toLocaleString('en-IN')} / {max.toLocaleString('en-IN')}
      </p>
    </div>
  );
}

/** Upload, replace or remove one image (logo or cover). */
function ImageField({
  kind,
  label,
  description,
  url,
  onChange,
  round = false,
}: {
  kind: PartnerMediaKind;
  label: string;
  description: string;
  url: string;
  onChange: (url: string) => void;
  round?: boolean;
}) {
  const session = useSignedInPartner();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    const problem = partnerMediaError(file, kind);
    if (problem) {
      setError(problem);
    } else {
      setBusy(true);
      try {
        onChange((await uploadPartnerMedia(session, file, kind)).url);
      } catch (caught) {
        setError((caught as Error).message);
      } finally {
        setBusy(false);
      }
    }
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div>
      <p id={`${id}-label`} className={labelClass}>
        {label}
      </p>
      <div className="rounded-md border border-line bg-bg-elev p-3">
        <div className="flex items-center gap-3">
          <span
            className={`relative flex flex-none items-center justify-center overflow-hidden bg-surface-2 text-ink-faint ${
              round ? 'h-16 w-16 rounded-full' : 'aspect-video w-32 rounded-md'
            }`}
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={`${label} preview`} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <ImageIcon className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-ink-muted">{description}</p>
            <p className="mt-0.5 text-xs text-ink-faint">{partnerMediaHint(kind)}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <input
            ref={inputRef}
            id={`${id}-file`}
            type="file"
            accept={PARTNER_MEDIA_ACCEPT[kind]}
            onChange={(event) => void choose(event.target.files?.[0])}
            disabled={busy}
            className="peer sr-only"
            aria-labelledby={`${id}-label ${id}-action`}
          />
          <label
            htmlFor={`${id}-file`}
            id={`${id}-action`}
            className={`${secondaryButtonClass} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--profile)] peer-disabled:cursor-not-allowed peer-disabled:opacity-55`}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Uploading…' : url ? 'Replace' : 'Upload'}
          </label>
          {url ? (
            <button
              type="button"
              onClick={() => onChange('')}
              disabled={busy}
              aria-label={`Remove ${label.toLowerCase()}`}
              className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line text-ink-muted hover:bg-surface hover:text-down disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-down">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function HoursCard({ draft, update }: SectionProps) {
  const setDay = (day: WeekdayKey, intervals: OpeningInterval[]) =>
    update({ workingHours: { ...draft.workingHours, [day]: intervals } });
  const copyToAll = (day: WeekdayKey) =>
    update({
      workingHours: Object.fromEntries(
        WEEKDAYS.map((key) => [key, draft.workingHours[day].map((interval) => ({ ...interval }))]),
      ) as WorkingHours,
    });

  return (
    <Card title="Working hours">
      <p className="-mt-2 mb-2 text-sm text-ink-muted">
        In IST. Up to {MAX_INTERVALS_PER_DAY} opening times a day; a closing time before the opening time means you close after
        midnight. Time-slot and table bookings are made inside these hours.
      </p>
      <div className="divide-y divide-line">
        {WEEKDAYS.map((day) => {
          const intervals = draft.workingHours[day];
          const closed = intervals.length === 0;
          const problem = dayHoursProblem(intervals);
          const dayLabel = WEEKDAY_LABELS[day];
          return (
            <div key={day} role="group" aria-labelledby={`hours-${day}`} className="grid gap-2 py-3 sm:grid-cols-[132px_minmax(0,1fr)]">
              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-start sm:justify-start">
                <p id={`hours-${day}`} className="text-sm font-semibold text-ink">
                  {dayLabel}
                </p>
                <label className="inline-flex min-h-9 items-center gap-2 text-sm text-ink-muted">
                  <input
                    type="checkbox"
                    checked={closed}
                    onChange={(event) => setDay(day, event.target.checked ? [] : [{ open: '09:00', close: '21:00' }])}
                    className="h-4 w-4 accent-[var(--profile)]"
                  />
                  Closed
                </label>
              </div>
              <div className="min-w-0 space-y-2">
                {intervals.map((interval, index) => (
                  <div key={index}>
                    <div className="flex items-center gap-1.5 sm:max-w-md sm:gap-2">
                      <label htmlFor={`hours-${day}-${index}-open`} className="sr-only">
                        {dayLabel}, opening time {index + 1}
                      </label>
                      <input
                        id={`hours-${day}-${index}-open`}
                        type="time"
                        value={interval.open}
                        onChange={(event) =>
                          setDay(day, intervals.map((item, position) => (position === index ? { ...item, open: event.target.value } : item)))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                      <span aria-hidden="true" className="text-sm text-ink-muted">
                        –
                      </span>
                      <label htmlFor={`hours-${day}-${index}-close`} className="sr-only">
                        {dayLabel}, closing time {index + 1}
                      </label>
                      <input
                        id={`hours-${day}-${index}-close`}
                        type="time"
                        value={interval.close === '24:00' ? '00:00' : interval.close}
                        onChange={(event) =>
                          setDay(day, intervals.map((item, position) => (position === index ? { ...item, close: event.target.value } : item)))
                        }
                        className={TIME_INPUT_CLASS}
                      />
                      <button
                        type="button"
                        onClick={() => setDay(day, intervals.filter((_, position) => position !== index))}
                        aria-label={`Remove ${dayLabel} opening time ${index + 1}`}
                        className="inline-flex h-11 w-9 flex-none items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-down sm:w-11"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {isOvernight(interval) ? <p className="mt-1 text-xs text-ink-muted">Closes after midnight, the next day.</p> : null}
                  </div>
                ))}
                {closed ? <p className="py-2 text-sm text-ink-muted">Closed all day</p> : null}
                {problem ? (
                  <p className="text-xs font-medium text-down">
                    {dayLabel}: {problem}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-1">
                  {!closed && intervals.length < MAX_INTERVALS_PER_DAY ? (
                    <button
                      type="button"
                      onClick={() => setDay(day, [...intervals, { open: '18:00', close: '22:00' }])}
                      className={ghostButtonClass}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add hours<span className="sr-only"> on {dayLabel}</span>
                    </button>
                  ) : null}
                  {!closed ? (
                    <button type="button" onClick={() => copyToAll(day)} className={ghostButtonClass}>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copy to all days<span className="sr-only"> from {dayLabel}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <TextField
        id="venue-hours-note"
        label="Note about hours (optional)"
        value={draft.hoursNote}
        max={VENUE_PAGE_LIMITS.hoursNote}
        placeholder="Kitchen closes 30 minutes before closing"
        onChange={(hoursNote) => update({ hoursNote })}
      />
    </Card>
  );
}

function ContactsCard({ draft, update }: SectionProps) {
  const fields = [
    { key: 'phone', label: 'Phone', type: 'tel', inputMode: 'tel', placeholder: '080 4123 4567', hint: 'Indian number; we keep the 10 digits.' },
    { key: 'whatsapp', label: 'WhatsApp', type: 'tel', inputMode: 'tel', placeholder: '98765 43210', hint: '10-digit mobile on WhatsApp.' },
    { key: 'email', label: 'Email', type: 'email', inputMode: 'email', placeholder: 'hello@yourbrand.in' },
    { key: 'website', label: 'Website', type: 'url', inputMode: 'url', placeholder: 'https://yourbrand.in' },
  ] as const;
  return (
    <Card title="Contacts">
      <p className="-mt-2 mb-4 text-sm text-ink-muted">Shown on your page so groups can reach you. Add at least one.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.key}>
            <label htmlFor={`venue-contact-${field.key}`} className={labelClass}>
              {field.label}
            </label>
            <input
              id={`venue-contact-${field.key}`}
              type={field.type}
              inputMode={field.inputMode}
              autoComplete="off"
              value={draft[field.key]}
              placeholder={field.placeholder}
              onChange={(event) => update({ [field.key]: event.target.value })}
              aria-describedby={'hint' in field ? `venue-contact-${field.key}-hint` : undefined}
              className={inputClass}
            />
            {'hint' in field ? (
              <p id={`venue-contact-${field.key}-hint`} className={hintClass}>
                {field.hint}
              </p>
            ) : null}
          </div>
        ))}
        <div>
          <label htmlFor="venue-contact-instagram" className={labelClass}>
            Instagram
          </label>
          <div className="flex items-center rounded-md border border-line-strong bg-bg-elev focus-within:ring-2 focus-within:ring-profile">
            <span className="pl-3.5 text-sm text-ink-muted" aria-hidden="true">
              @
            </span>
            <input
              id="venue-contact-instagram"
              autoComplete="off"
              value={draft.instagram}
              placeholder="yourbrand"
              onChange={(event) => update({ instagram: event.target.value })}
              className="min-h-11 w-full rounded-md bg-transparent px-1.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none"
            />
          </div>
        </div>
      </div>
    </Card>
  );
}

function BrochuresCard({ draft, update }: SectionProps) {
  const session = useSignedInPartner();
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = draft.brochures.length >= VENUE_PAGE_LIMITS.brochures;

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    const problem = partnerMediaError(file, 'brochure');
    if (problem) {
      setError(problem);
    } else {
      setBusy(true);
      try {
        const uploaded = await uploadPartnerMedia(session, file, 'brochure');
        const name = title.trim() || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        update({
          brochures: [
            ...draft.brochures,
            {
              key: `new-${Date.now()}`,
              title: name.slice(0, VENUE_PAGE_LIMITS.brochureTitle),
              url: uploaded.url,
              kind: uploaded.contentType === 'application/pdf' ? 'pdf' : 'image',
            },
          ],
        });
        setTitle('');
      } catch (caught) {
        setError((caught as Error).message);
      } finally {
        setBusy(false);
      }
    }
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <Card title="Menus & brochures" action={<span className="text-xs text-ink-muted">{draft.brochures.length} / {VENUE_PAGE_LIMITS.brochures}</span>}>
      <p className="-mt-2 mb-4 text-sm text-ink-muted">Menus, party packages or price lists groups can open from your page.</p>
      {draft.brochures.length > 0 ? (
        <ul className="mb-4 divide-y divide-line rounded-md border border-line">
          {draft.brochures.map((brochure, index) => {
            const local = /^(blob|data):/.test(brochure.url);
            return (
              <li key={brochure.key} className="flex flex-wrap items-center gap-3 p-3">
                <FileText className="h-5 w-5 flex-none text-ink-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <label htmlFor={`brochure-${brochure.key}`} className="sr-only">
                    Brochure {index + 1} title
                  </label>
                  <input
                    id={`brochure-${brochure.key}`}
                    value={brochure.title}
                    maxLength={VENUE_PAGE_LIMITS.brochureTitle}
                    onChange={(event) =>
                      update({
                        brochures: draft.brochures.map((item) => (item.key === brochure.key ? { ...item, title: event.target.value } : item)),
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold uppercase text-ink-muted">{brochure.kind}</span>
                <a
                  href={brochure.url}
                  target="_blank"
                  rel="noreferrer"
                  {...(local ? { download: brochure.title || 'brochure' } : {})}
                  className="text-sm font-semibold text-profile hover:underline"
                >
                  Open<span className="sr-only"> {brochure.title}</span>
                </a>
                <button
                  type="button"
                  onClick={() => update({ brochures: draft.brochures.filter((item) => item.key !== brochure.key) })}
                  aria-label={`Remove ${brochure.title || `brochure ${index + 1}`}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-down"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {full ? (
        <p className="text-sm text-ink-muted">That’s the maximum of {VENUE_PAGE_LIMITS.brochures}. Remove one to add another.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor="brochure-title" className={labelClass}>
              Title for the next upload
            </label>
            <input
              id="brochure-title"
              value={title}
              maxLength={VENUE_PAGE_LIMITS.brochureTitle}
              placeholder="Party packages 2026"
              onChange={(event) => setTitle(event.target.value)}
              className={inputClass}
            />
          </div>
          <input
            ref={inputRef}
            id="brochure-file"
            type="file"
            accept={PARTNER_MEDIA_ACCEPT.brochure}
            onChange={(event) => void choose(event.target.files?.[0])}
            disabled={busy}
            className="peer sr-only"
          />
          <label
            htmlFor="brochure-file"
            className={`${secondaryButtonClass} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--profile)] peer-disabled:cursor-not-allowed peer-disabled:opacity-55`}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Uploading…' : 'Upload brochure'}
          </label>
        </div>
      )}
      <p className={hintClass}>{partnerMediaHint('brochure')}. Untitled uploads use the file name.</p>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-down">
          {error}
        </p>
      ) : null}
    </Card>
  );
}

function GalleryCard({ draft, update }: SectionProps) {
  const session = useSignedInPartner();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = VENUE_PAGE_LIMITS.gallery - draft.galleryUrls.length;

  async function choose(files: FileList | null) {
    const chosen = [...(files ?? [])];
    if (chosen.length === 0) return;
    setError(null);
    setBusy(true);
    const added: string[] = [];
    const problems: string[] = [];
    for (const file of chosen.slice(0, room)) {
      const problem = partnerMediaError(file, 'gallery');
      if (problem) {
        problems.push(`${file.name}: ${problem}`);
        continue;
      }
      try {
        added.push((await uploadPartnerMedia(session, file, 'gallery')).url);
      } catch (caught) {
        problems.push(`${file.name}: ${(caught as Error).message}`);
      }
    }
    if (chosen.length > room) problems.push(`Only ${VENUE_PAGE_LIMITS.gallery} photos fit — the rest weren’t added.`);
    if (added.length > 0) update({ galleryUrls: [...draft.galleryUrls, ...added] });
    setError(problems.length > 0 ? problems.join(' ') : null);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <Card title="Gallery" action={<span className="text-xs text-ink-muted">{draft.galleryUrls.length} / {VENUE_PAGE_LIMITS.gallery}</span>}>
      {draft.galleryUrls.length > 0 ? (
        <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {draft.galleryUrls.map((url, index) => (
            <li key={`${index}-${url.slice(-24)}`} className="group relative overflow-hidden rounded-md border border-line bg-surface-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Gallery photo ${index + 1}`} className="aspect-[4/3] w-full object-cover" />
              <button
                type="button"
                onClick={() => update({ galleryUrls: draft.galleryUrls.filter((_, position) => position !== index) })}
                aria-label={`Remove gallery photo ${index + 1}`}
                className="absolute right-1.5 top-1.5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-down"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-4 text-sm text-ink-muted">Photos of your space, food and events. Pages with photos get more bookings.</p>
      )}
      {room > 0 ? (
        <>
          <input
            ref={inputRef}
            id="gallery-files"
            type="file"
            multiple
            accept={PARTNER_MEDIA_ACCEPT.gallery}
            onChange={(event) => void choose(event.target.files)}
            disabled={busy}
            className="peer sr-only"
          />
          <label
            htmlFor="gallery-files"
            className={`${secondaryButtonClass} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--profile)] peer-disabled:cursor-not-allowed peer-disabled:opacity-55`}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Uploading…' : 'Add photos'}
          </label>
          <p className={hintClass}>
            {partnerMediaHint('gallery')} each · {room} more can be added.
          </p>
        </>
      ) : (
        <p className="text-sm text-ink-muted">That’s the maximum of {VENUE_PAGE_LIMITS.gallery}. Remove a photo to add another.</p>
      )}
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-down">
          {error}
        </p>
      ) : null}
    </Card>
  );
}

function RegionsCard({ view }: { view: VenueProfileView }) {
  const session = useSignedInPartner();
  const outletsLink = can(session.user.role, 'outlets') && hasFeature(session.partner.channels, 'outlets');
  return (
    <Card title="Regions">
      <p className="-mt-2 mb-4 text-sm text-ink-muted">
        Groups find you in the app where you operate. Regions come from your active outlets
        {outletsLink ? (
          <>
            {' '}
            — add or pause them under{' '}
            <Link href="/partner/outlets" className="font-semibold text-profile hover:underline">
              Outlets
            </Link>
          </>
        ) : null}
        .
      </p>
      {view.regions.length === 0 ? (
        <p className="text-sm text-ink-muted">No regions yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {view.regions.map((region) => (
            <li key={region.districtId} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm text-ink">
              <MapPin className="h-3.5 w-3.5 text-events" aria-hidden="true" />
              {region.name}, {region.stateCode}
              <span className="text-xs text-ink-muted">
                · {region.outlets === 0 ? 'also served' : `${region.outlets} outlet${region.outlets === 1 ? '' : 's'}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PublishCard({
  view,
  dirty,
  canEdit,
  onView,
}: {
  view: VenueProfileView;
  dirty: boolean;
  canEdit: boolean;
  onView: (view: VenueProfileView) => void;
}) {
  const session = useSignedInPartner();
  const labelId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingUnpublish, setConfirmingUnpublish] = useState(false);
  const { profile, completeness } = view;

  async function publish(published: boolean) {
    setBusy(true);
    setError(null);
    try {
      onView(await setVenuePublished(session, published));
      setConfirmingUnpublish(false);
    } catch (caught) {
      setError((caught as Error).message);
      setConfirmingUnpublish(false);
      // The checklist may have changed on the server.
      onView(await getVenueProfile(session).catch(() => view));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Publishing">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p id={labelId} className="text-sm font-semibold text-ink">
            Show in the Lessgo app
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {!profile.published
              ? 'Not published — only your team can see this page.'
              : view.hiddenByLessgo
                ? 'Published, but Lessgo has hidden it from the app.'
                : `Published${profile.publishedAt ? ` since ${formatDate(profile.publishedAt)}` : ''}.`}
          </p>
          {profile.published && !view.hiddenByLessgo ? (
            <a
              href={publicVenueUrl(session.partner.handle)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-profile hover:underline"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              View public page
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </div>
        <Switch
          checked={profile.published}
          labelledBy={labelId}
          disabled={!canEdit || busy || (!profile.published && !completeness.ready)}
          onChange={(published) => (published ? void publish(true) : setConfirmingUnpublish(true))}
        />
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Needed to publish</p>
        {completeness.missing.length === 0 ? (
          <p className="mt-2 flex items-center gap-2 text-sm text-ok">
            <CheckCircle2 className="h-4 w-4 flex-none" aria-hidden="true" />
            Everything needed is in place.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {completeness.missing.map((requirement) => (
              <li key={requirement} className="flex items-start gap-2 text-sm text-ink">
                <XCircle className="mt-0.5 h-4 w-4 flex-none text-down" aria-hidden="true" />
                <span>
                  <span className="sr-only">Missing: </span>
                  {PUBLISH_REQUIREMENT_LABELS[requirement]}
                </span>
              </li>
            ))}
          </ul>
        )}
        {completeness.suggestions.length > 0 ? (
          <>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-muted">Make it better</p>
            <ul className="mt-2 space-y-1.5">
              {completeness.suggestions.map((suggestion) => (
                <li key={suggestion} className="flex items-start gap-2 text-sm text-ink-muted">
                  <Circle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
                  {PAGE_SUGGESTION_LABELS[suggestion]}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {dirty ? <p className="mt-3 text-xs text-ink-muted">Save your changes to update this checklist.</p> : null}
      </div>
      {error ? (
        <div className="mt-4">
          <ErrorNote message={error} />
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmingUnpublish}
        title="Unpublish your Partner page?"
        body="Groups won’t find your page in the app and can’t book through Lessgo until you publish it again. Bookings already made stay."
        confirmLabel="Unpublish"
        destructive
        busy={busy}
        onCancel={() => setConfirmingUnpublish(false)}
        onConfirm={() => void publish(false)}
      />
    </Card>
  );
}

/** What the page looks like in the app, from the unsaved draft. */
function PagePreview({ draft }: { draft: PageDraft }) {
  const session = useSignedInPartner();
  const { partner } = session;
  const status = openStatus(draft.workingHours);
  const type = draft.venueType ? VENUE_TYPE_DETAILS[draft.venueType] : null;
  const cost = draft.costForTwo.trim() ? rupeesToMinor(draft.costForTwo) : null;
  const facts = [
    type ? `${type.emoji} ${type.label}` : null,
    draft.priceLevel ? priceLevelLabel(draft.priceLevel) : null,
    cost ? `₹${(cost / 100).toLocaleString('en-IN')} for two` : null,
  ].filter(Boolean);

  return (
    <section aria-labelledby="venue-preview-title" className="mx-auto w-full max-w-[340px]">
      <h2 id="venue-preview-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Preview in the app
      </h2>
      <div className="overflow-hidden rounded-[2rem] border-[6px] border-brand-night bg-bg shadow-phone">
        <div className="relative aspect-video bg-surface-2" style={draft.coverUrl ? undefined : { backgroundColor: partner.brandColor }}>
          {draft.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={draft.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold text-white/85">Cover image</span>
          )}
        </div>
        <div className="px-4 pb-5">
          <div className="-mt-8">
            <BrandAvatar
              partner={{ logoUrl: draft.logoUrl || undefined, logoEmoji: partner.logoEmoji, brandColor: partner.brandColor, brandName: partner.brandName }}
              size={64}
            />
          </div>
          <p className="mt-2 font-display text-lg font-extrabold leading-tight text-ink">{partner.brandName}</p>
          {facts.length > 0 ? <p className="mt-0.5 text-xs text-ink-muted">{facts.join(' · ')}</p> : null}
          {draft.tagline.trim() ? <p className="mt-2 text-sm text-ink">{draft.tagline.trim()}</p> : null}
          <p className={`mt-2 text-xs font-semibold ${status ? (status.open ? 'text-ok' : 'text-down') : 'text-ink-faint'}`}>
            {status ? status.label : 'Add working hours to show when you’re open'}
          </p>
          {draft.amenities.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Amenities">
              {VENUE_AMENITIES.filter((amenity) => draft.amenities.includes(amenity))
                .slice(0, 4)
                .map((amenity) => (
                  <li key={amenity} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                    {AMENITY_LABELS[amenity]}
                  </li>
                ))}
              {draft.amenities.length > 4 ? (
                <li className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">+{draft.amenities.length - 4}</li>
              ) : null}
            </ul>
          ) : null}
          <div aria-hidden="true" className="mt-4 grid grid-cols-2 gap-2">
            <span className="gradient-brand rounded-full py-2 text-center text-xs font-semibold text-white">Book</span>
            <span className="rounded-full border border-line-strong py-2 text-center text-xs font-semibold text-ink">Ask a question</span>
          </div>
        </div>
      </div>
    </section>
  );
}
