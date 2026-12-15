'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CalendarPlus, CheckCircle2, Loader2, Plus, Save, Store, Trash2 } from 'lucide-react';
import { formatDayLabel, formatInr, formatTimeOfDay } from '@web/lib/partner/format';
import {
  conflictingBookingRefs,
  getBookingAvailability,
  getBookingSetup,
  getOnlinePayments,
  removeBookingDateOverride,
  saveBookingSetup,
  setBookingDateOverride,
  setOutletBookingsEnabled,
} from '@web/lib/partner/partnerApi';
import { can, minorToRupeesInput, rupeesToMinor } from '@web/lib/partner/rules';
import type {
  OnlinePaymentsStatus,
  OnlinePaymentsView,
  PartnerBookingSetupOutlet,
  VenueAdvanceType,
  VenueApproval,
  VenueAvailability,
  VenueBookingSetup,
  VenueBookingSetupInput,
  VenueBookingType,
  VenueClosedReason,
  VenueDateOverride,
  VenueDateOverrideInput,
  VenuePaymentMode,
  VenuePayoutDetails,
  VenuePriceBasis,
  WeekdayKey,
  WorkingHours,
} from '@web/lib/partner/types';
import {
  ADVANCE_TYPE_LABELS,
  APPROVAL_DETAILS,
  BOOKING_TYPE_DETAILS,
  PAYMENT_MODE_DETAILS,
  VENUE_APPROVALS,
  VENUE_BOOKING_TYPES,
  WEEKDAY_LABELS,
  WEEKDAYS,
} from '@web/lib/partner/venueCatalog';
import {
  addDays,
  BOOKING_SETUP_LIMITS,
  bookingSetupProblems,
  dateOverrideProblem,
  formatInterval,
  isAdvanceMode,
  istDay,
} from '@web/lib/partner/venueRules';
import OnlinePaymentsCard, { ONLINE_PAYMENTS_ANCHOR } from './OnlinePaymentsCard';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  AffectedBookingRefs,
  Card,
  EmptyState,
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
  SuccessNote,
  Switch,
  ToggleChip,
} from './ui';
import { usePartnerQuery } from './usePartnerQuery';
import VenueBookingsTabs from './VenueBookingsTabs';
import VenuePayoutCard from './VenuePayoutCard';

/** `returnedFromCashfree`: ?payments=onboarding — Cashfree sent the owner back from verifying the business. */
export default function VenueBookingSetup({ returnedFromCashfree = false }: { returnedFromCashfree?: boolean }) {
  const session = useSignedInPartner();
  const router = useRouter();
  const pathname = usePathname();
  const isOwner = can(session.user.role, 'payouts');
  const query = usePartnerQuery(() => getBookingSetup(session), `${session.partner.id}:booking-setup`);
  // Owners only (payouts): managers can't see the account, so the setup form can't tell whether it's on.
  const online = usePartnerQuery(
    () => (isOwner ? getOnlinePayments(session) : Promise.resolve(null)),
    `${session.partner.id}:online-payments:${isOwner}`,
  );
  const [returned, setReturned] = useState(returnedFromCashfree);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const outlets = query.data?.outlets ?? [];
  const selected = outlets.find((entry) => entry.outlet.id === selectedId) ?? outlets[0];
  const reloadSetup = query.reload;
  const setOnline = online.setData;
  const showOnline = isOwner && online.data?.available !== false;

  const onlineChanged = useCallback(
    (view: OnlinePaymentsView) => {
      setOnline(() => view);
      // Outlets taking online advances become bookable once the account is active.
      reloadSetup();
    },
    [reloadSetup, setOnline],
  );
  const returnHandled = useCallback(() => {
    setReturned(false);
    // Drop ?payments= so a reload doesn't re-check again.
    router.replace(pathname, { scroll: false });
  }, [pathname, router]);

  function replaceOutlet(updated: PartnerBookingSetupOutlet) {
    query.setData((current) =>
      current
        ? { ...current, outlets: current.outlets.map((entry) => (entry.outlet.id === updated.outlet.id ? updated : entry)) }
        : current,
    );
  }

  return (
    <>
      <PageHeader
        title="Venue bookings"
        description="Pick what groups can book at each outlet — time slots, tables, the whole day or seats — when, and how they pay."
      />
      <VenueBookingsTabs />
      {query.error ? (
        <div className="mb-4">
          <ErrorNote message={query.error} onRetry={query.reload} />
        </div>
      ) : null}
      {!query.data && query.loading ? <LoadingBlock /> : null}

      {query.data ? (
        outlets.length === 0 || !selected ? (
          <EmptyState
            icon={Store}
            title="No outlets yet"
            body="Bookings are taken per outlet. Add the places groups visit first."
            action={
              can(session.user.role, 'outlets') ? (
                <Link href="/partner/outlets" className="text-sm font-semibold text-profile hover:underline">
                  Go to Outlets
                </Link>
              ) : null
            }
          />
        ) : (
          <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
            <OutletPicker outlets={outlets} selectedId={selected.outlet.id} onSelect={setSelectedId} />
            <div className="min-w-0 space-y-6">
              <OutletSetup
                key={selected.outlet.id}
                entry={selected}
                workingHours={query.data.workingHours}
                payout={query.data.payout}
                onlinePayments={online.data}
                isOwner={isOwner}
                onChange={replaceOutlet}
              />
            </div>
          </div>
        )
      ) : null}

      {isOwner && query.data ? (
        <div className={`mt-6 grid items-start gap-6 ${showOnline ? 'xl:grid-cols-2' : ''}`}>
          <VenuePayoutCard
            payout={query.data.payout}
            onSaved={(payout) => {
              query.setData((current) => (current ? { ...current, payout } : current));
              // Outlets that take advances may become bookable.
              query.reload();
            }}
          />
          {showOnline ? (
            <OnlinePaymentsCard
              view={online.data}
              error={online.error}
              onRetry={online.reload}
              onChange={onlineChanged}
              returned={returned}
              onReturnHandled={returnHandled}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function outletState(entry: PartnerBookingSetupOutlet): { label: string; tone: string } {
  if (!entry.setup) return { label: 'Not set up', tone: 'bg-surface-2 text-ink-muted' };
  if (!entry.setup.enabled) return { label: 'Switched off', tone: 'bg-surface-2 text-ink-muted' };
  if (entry.problems.length > 0) return { label: 'Not bookable yet', tone: 'bg-warn-tint text-warn' };
  if (entry.setup.rules.approval === 'decline') return { label: 'Declining bookings', tone: 'bg-warn-tint text-warn' };
  return { label: 'Taking bookings', tone: 'bg-ok-tint text-ok' };
}

function OutletPicker({
  outlets,
  selectedId,
  onSelect,
}: {
  outlets: readonly PartnerBookingSetupOutlet[];
  selectedId: string;
  onSelect: (outletId: string) => void;
}) {
  return (
    <nav aria-label="Outlets" className="xl:sticky xl:top-8 xl:self-start">
      <ul className="space-y-2">
        {outlets.map((entry) => {
          const state = outletState(entry);
          const active = entry.outlet.id === selectedId;
          return (
            <li key={entry.outlet.id}>
              <button
                type="button"
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(entry.outlet.id)}
                className={`w-full rounded-lg border bg-surface p-3.5 text-left shadow-soft transition-colors ${
                  active ? 'border-profile' : 'border-line hover:bg-surface-2'
                }`}
              >
                <span className="block font-semibold text-ink">{entry.outlet.name}</span>
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${state.tone}`}>{state.label}</span>
                  {entry.setup ? (
                    <span className="text-xs text-ink-muted">
                      {BOOKING_TYPE_DETAILS[entry.setup.type].emoji} {BOOKING_TYPE_DETAILS[entry.setup.type].label} ·{' '}
                      {APPROVAL_DETAILS[entry.setup.rules.approval].label}
                    </span>
                  ) : null}
                </span>
                {entry.setup && entry.problems.length > 0 ? (
                  <span className="mt-1.5 block text-xs text-ink-muted">{entry.problems[0]}</span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function OutletSetup({
  entry,
  workingHours,
  payout,
  onlinePayments,
  isOwner,
  onChange,
}: {
  entry: PartnerBookingSetupOutlet;
  workingHours: WorkingHours;
  payout: VenuePayoutDetails | null;
  /** Owners' online payments account; null for managers (or while it loads). */
  onlinePayments: OnlinePaymentsView | null;
  isOwner: boolean;
  onChange: (entry: PartnerBookingSetupOutlet) => void;
}) {
  const session = useSignedInPartner();
  const switchLabel = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { outlet, setup, problems } = entry;

  async function toggle(enabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      onChange(await setOutletBookingsEnabled(session, outlet.id, enabled));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-ink">{outlet.name}</h2>
            <p className="text-sm text-ink-muted">{outlet.address}</p>
          </div>
          <div className="flex flex-none items-center gap-3">
            <span id={switchLabel} className="text-sm font-semibold text-ink">
              Accept bookings
            </span>
            <Switch checked={!!setup?.enabled} onChange={(enabled) => void toggle(enabled)} labelledBy={switchLabel} disabled={!setup || busy} />
          </div>
        </div>
        {!setup ? (
          <p className="mt-3 text-sm text-ink-muted">Choose what guests can book below and save; then switch bookings on.</p>
        ) : problems.length === 0 && setup.rules.approval === 'decline' ? (
          <p className="mt-3 flex items-start gap-2 text-sm text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
            Groups can find this outlet in the Lessgo app, but new bookings are declined automatically. You can still accept one
            anyway while its slot is free.
          </p>
        ) : problems.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-ok">
            <CheckCircle2 className="h-4 w-4 flex-none" aria-hidden="true" />
            Guests can book this outlet in the Lessgo app.
          </p>
        ) : (
          <ul className="mt-3 space-y-1.5" aria-label="Why guests can’t book yet">
            {problems.map((problem) => (
              <li key={problem} className="flex items-start gap-2 text-sm text-ink">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
                {problem}
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <div className="mt-3">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </Card>

      <SetupForm
        entry={entry}
        workingHours={workingHours}
        payout={payout}
        onlinePayments={onlinePayments}
        isOwner={isOwner}
        onSaved={onChange}
      />

      {setup ? (
        <>
          <DateOverridesCard outletId={outlet.id} setup={setup} onChange={onChange} />
          <AvailabilityCard outletId={outlet.id} setup={setup} />
        </>
      ) : null}
    </>
  );
}

// ── Setup form ──────────────────────────────────────────────────────────────

interface UnitDraft {
  key: string;
  id?: string;
  name: string;
  count: string;
  capacity: string;
  minParty: string;
  price: string;
  priceBasis: VenuePriceBasis;
}

interface SetupDraft {
  type: VenueBookingType;
  units: UnitDraft[];
  slotMinutes: number;
  sessions: { key: string; days: WeekdayKey[]; start: string }[];
  dayCheckIn: string;
  dayCheckOut: string;
  minPartySize: string;
  maxPartySize: string;
  lead: string;
  leadUnit: 'minutes' | 'hours';
  maxAdvanceDays: string;
  maxUnitsPerBooking: string;
  approval: VenueApproval;
  freeCancellationHours: string;
  cancellationNote: string;
  houseRules: string[];
  bookingNote: string;
  paymentMode: VenuePaymentMode;
  advanceType: VenueAdvanceType;
  advanceAmount: string;
  advancePercent: string;
}

const DEFAULT_SLOT_MINUTES: Record<VenueBookingType, number> = { slot: 60, table: 90, day: 1440, seat: 120 };
const SLOT_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360];
const CANCELLATION_CHOICES = [1, 2, 3, 6, 12, 24, 48, 72, 168];

let draftKeys = 0;
const nextKey = () => `draft-${(draftKeys += 1)}`;

function newUnit(): UnitDraft {
  return { key: nextKey(), name: '', count: '1', capacity: '4', minParty: '1', price: '0', priceBasis: 'per_unit' };
}

function toSetupDraft(setup: VenueBookingSetup | null): SetupDraft {
  const lead = setup?.rules.minLeadMinutes ?? 60;
  const hours = lead % 60 === 0;
  return {
    type: setup?.type ?? 'table',
    units: setup
      ? setup.units.map((unit) => ({
          key: unit.id,
          id: unit.id,
          name: unit.name,
          count: String(unit.count),
          capacity: String(unit.capacity),
          minParty: String(unit.minParty),
          price: minorToRupeesInput(unit.priceMinor) || '0',
          priceBasis: unit.priceBasis,
        }))
      : [newUnit()],
    slotMinutes: setup?.slotMinutes ?? DEFAULT_SLOT_MINUTES.table,
    sessions: (setup?.sessions ?? []).map((session) => ({ key: nextKey(), days: [...session.days], start: session.start })),
    dayCheckIn: setup?.dayCheckIn ?? '',
    dayCheckOut: setup?.dayCheckOut ?? '',
    minPartySize: String(setup?.rules.minPartySize ?? 1),
    maxPartySize: String(setup?.rules.maxPartySize ?? 10),
    lead: String(hours ? lead / 60 : lead),
    leadUnit: hours ? 'hours' : 'minutes',
    maxAdvanceDays: String(setup?.rules.maxAdvanceDays ?? 30),
    maxUnitsPerBooking: String(setup?.rules.maxUnitsPerBooking ?? 1),
    approval: setup?.rules.approval ?? 'instant',
    freeCancellationHours: setup ? (setup.rules.freeCancellationHours === null ? '' : String(setup.rules.freeCancellationHours)) : '2',
    cancellationNote: setup?.rules.cancellationNote ?? '',
    houseRules: [...(setup?.rules.houseRules ?? [])],
    bookingNote: setup?.rules.bookingNote ?? '',
    paymentMode: setup?.payment.mode ?? 'free',
    advanceType: setup?.payment.advanceType ?? 'fixed',
    advanceAmount: minorToRupeesInput(setup?.payment.advanceMinor),
    advancePercent: setup?.payment.advancePercentBp ? String(setup.payment.advancePercentBp / 100) : '',
  };
}

/** Whole number from a text input; NaN when it isn't one (the checks then explain). */
const whole = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN);

/** Rupees → paise where "0" / "" mean free. */
const priceMinor = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed || /^0+(\.0+)?$/.test(trimmed)) return 0;
  return rupeesToMinor(trimmed) ?? Number.NaN;
};

function toSetupInput(draft: SetupDraft, enabled: boolean): VenueBookingSetupInput {
  const seat = draft.type === 'seat';
  const single = draft.type === 'table' || draft.type === 'day';
  const cancellation = draft.freeCancellationHours.trim();
  return {
    enabled,
    type: draft.type,
    units: draft.units.map((unit) => ({
      ...(unit.id ? { id: unit.id } : {}),
      name: unit.name.trim(),
      count: whole(unit.count),
      capacity: seat ? 1 : whole(unit.capacity),
      minParty: seat ? 1 : whole(unit.minParty),
      priceMinor: priceMinor(unit.price),
      priceBasis: seat ? 'per_unit' : unit.priceBasis,
    })),
    slotMinutes: draft.type === 'day' ? 1440 : draft.slotMinutes,
    sessions: seat ? draft.sessions.map(({ days, start }) => ({ days: WEEKDAYS.filter((day) => days.includes(day)), start })) : [],
    dayCheckIn: draft.type === 'day' ? draft.dayCheckIn : '',
    dayCheckOut: draft.type === 'day' ? draft.dayCheckOut : '',
    rules: {
      minPartySize: whole(draft.minPartySize),
      maxPartySize: whole(draft.maxPartySize),
      minLeadMinutes: whole(draft.lead) * (draft.leadUnit === 'hours' ? 60 : 1),
      maxAdvanceDays: whole(draft.maxAdvanceDays),
      maxUnitsPerBooking: single ? 1 : whole(draft.maxUnitsPerBooking),
      approval: draft.approval,
      freeCancellationHours: cancellation ? whole(cancellation) : null,
      cancellationNote: draft.cancellationNote.trim(),
      houseRules: draft.houseRules.map((rule) => rule.trim()).filter(Boolean),
      bookingNote: draft.bookingNote.trim(),
    },
    payment:
      isAdvanceMode(draft.paymentMode)
        ? {
            mode: draft.paymentMode,
            advanceType: draft.advanceType,
            ...(draft.advanceType === 'fixed' || draft.advanceType === 'per_person'
              ? { advanceMinor: rupeesToMinor(draft.advanceAmount) ?? 0 }
              : {}),
            ...(draft.advanceType === 'percent' ? { advancePercentBp: Math.round(Number(draft.advancePercent) * 100) || 0 } : {}),
          }
        : { mode: draft.paymentMode },
  };
}

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const UNIT_WORDS: Record<VenueBookingType, { count: string; capacity: string; perUnit: string }> = {
  slot: { count: 'How many', capacity: 'People per unit', perUnit: 'Per slot' },
  table: { count: 'Tables', capacity: 'Seats', perUnit: 'Per table' },
  day: { count: 'How many', capacity: 'Most guests', perUnit: 'Per day' },
  seat: { count: 'Seats', capacity: '', perUnit: 'Per seat' },
};

function SetupForm({
  entry,
  workingHours,
  payout,
  onlinePayments,
  isOwner,
  onSaved,
}: {
  entry: PartnerBookingSetupOutlet;
  workingHours: WorkingHours;
  payout: VenuePayoutDetails | null;
  onlinePayments: OnlinePaymentsView | null;
  isOwner: boolean;
  onSaved: (entry: PartnerBookingSetupOutlet) => void;
}) {
  const session = useSignedInPartner();
  const [baseline, setBaseline] = useState(() => toSetupDraft(entry.setup));
  const [draft, setDraft] = useState(baseline);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Bookings a 409 bookings_exist says the change would strand. */
  const [conflictRefs, setConflictRefs] = useState<string[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(baseline), [baseline, draft]);
  const details = BOOKING_TYPE_DETAILS[draft.type];
  const words = UNIT_WORDS[draft.type];
  const seat = draft.type === 'seat';
  // "Online advance" only where Lessgo takes online payments (owners know; managers can't see the
  // account, and the offers service refuses it with a 422 where it isn't offered). An outlet
  // already set to it keeps the option.
  const paymentModes = (Object.keys(PAYMENT_MODE_DETAILS) as VenuePaymentMode[]).filter(
    (mode) => mode !== 'online_prepay' || baseline.paymentMode === 'online_prepay' || (isOwner ? !!onlinePayments?.available : true),
  );
  const update = (patch: Partial<SetupDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setSaved(null);
  };
  const updateUnit = (key: string, patch: Partial<UnitDraft>) =>
    update({ units: draft.units.map((unit) => (unit.key === key ? { ...unit, ...patch } : unit)) });

  function chooseType(type: VenueBookingType) {
    if (type === draft.type) return;
    const keepsLength = type !== 'day' && draft.type !== 'day' && draft.slotMinutes !== DEFAULT_SLOT_MINUTES[draft.type];
    update({
      type,
      slotMinutes: keepsLength ? draft.slotMinutes : DEFAULT_SLOT_MINUTES[type],
      sessions: type === 'seat' && draft.sessions.length === 0 ? [{ key: nextKey(), days: ['fri', 'sat'], start: '20:00' }] : draft.sessions,
    });
  }

  function discard() {
    setDraft(baseline);
    setError(null);
    setConflictRefs([]);
  }

  async function save() {
    setError(null);
    setConflictRefs([]);
    setSaved(null);
    if (isAdvanceMode(draft.paymentMode) && (draft.advanceType === 'fixed' || draft.advanceType === 'per_person') && !rupeesToMinor(draft.advanceAmount)) {
      setError('Enter the advance in rupees, e.g. 500.');
      return;
    }
    // A brand-new setup is saved switched off, so nothing is bookable before it's reviewed.
    // Existing units go back with their ids: renaming keeps their bookings, removing one doesn't.
    const input = toSetupInput(draft, entry.setup?.enabled ?? false);
    const problems = bookingSetupProblems(input);
    if (problems.length > 0) {
      setError(problems.join(' '));
      return;
    }
    setBusy(true);
    try {
      const updated = await saveBookingSetup(session, entry.outlet.id, input);
      const next = toSetupDraft(updated.setup);
      setBaseline(next);
      setDraft(next);
      onSaved(updated);
      setSaved(entry.setup ? 'Booking setup saved.' : 'Saved. Switch on “Accept bookings” when you’re ready.');
    } catch (caught) {
      setError((caught as Error).message);
      setConflictRefs(conflictingBookingRefs(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="space-y-6"
    >
      <Card title="What guests book">
        <fieldset>
          <legend className="sr-only">Booking type</legend>
          <p className="-mt-2 mb-3 text-sm text-ink-muted">One booking type per outlet.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {VENUE_BOOKING_TYPES.map((type) => {
              const option = BOOKING_TYPE_DETAILS[type];
              const checked = draft.type === type;
              return (
                <label
                  key={type}
                  className={`flex cursor-pointer gap-3 rounded-md border p-4 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--profile)] ${
                    checked ? 'border-profile bg-profile-tint' : 'border-line hover:bg-surface-2'
                  }`}
                >
                  <input
                    type="radio"
                    name={`booking-type-${entry.outlet.id}`}
                    value={type}
                    checked={checked}
                    onChange={() => chooseType(type)}
                    className="sr-only"
                  />
                  <span className="text-2xl" aria-hidden="true">
                    {option.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{option.summary}</span>
                    <span className="mt-1 block text-[11px] text-ink-faint">{option.examples}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <h3 className="mt-6 font-display text-base font-bold text-ink">{seat ? 'Seat tiers' : `${details.unitLabel}s`}</h3>
        <p className="mb-3 text-sm text-ink-muted">
          {draft.type === 'table'
            ? 'One row per table size. Lessgo gives each group the smallest free table that seats them.'
            : draft.type === 'seat'
              ? 'One row per kind of seat, with how many there are in each session.'
              : 'One row per kind of thing you rent out, with how many identical ones you have.'}
        </p>
        <ul className="space-y-3">
          {draft.units.map((unit, index) => (
            <li key={unit.key} className="rounded-md border border-line p-3">
              <fieldset>
                <legend className="sr-only">
                  {details.unitLabel} {index + 1}
                </legend>
                <div
                  className={`grid grid-cols-2 gap-3 ${
                    seat
                      ? 'sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,0.8fr)]'
                      : 'lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.7fr))_minmax(0,0.9fr)_minmax(0,1fr)]'
                  }`}
                >
                  <UnitInput id={`${unit.key}-name`} label={details.unitLabel} className={seat ? 'col-span-2 sm:col-span-1' : 'col-span-2 lg:col-span-1'}>
                    <input
                      id={`${unit.key}-name`}
                      value={unit.name}
                      maxLength={BOOKING_SETUP_LIMITS.unitName}
                      placeholder={details.unitExample}
                      onChange={(event) => updateUnit(unit.key, { name: event.target.value })}
                      className={inputClass}
                    />
                  </UnitInput>
                  <UnitInput id={`${unit.key}-count`} label={words.count}>
                    <input
                      id={`${unit.key}-count`}
                      inputMode="numeric"
                      value={unit.count}
                      onChange={(event) => updateUnit(unit.key, { count: event.target.value })}
                      className={inputClass}
                    />
                  </UnitInput>
                  {!seat ? (
                    <>
                      <UnitInput id={`${unit.key}-capacity`} label={words.capacity}>
                        <input
                          id={`${unit.key}-capacity`}
                          inputMode="numeric"
                          value={unit.capacity}
                          onChange={(event) => updateUnit(unit.key, { capacity: event.target.value })}
                          className={inputClass}
                        />
                      </UnitInput>
                      <UnitInput id={`${unit.key}-min`} label="Min. party">
                        <input
                          id={`${unit.key}-min`}
                          inputMode="numeric"
                          value={unit.minParty}
                          onChange={(event) => updateUnit(unit.key, { minParty: event.target.value })}
                          className={inputClass}
                        />
                      </UnitInput>
                    </>
                  ) : null}
                  <UnitInput id={`${unit.key}-price`} label="Price (₹)">
                    <input
                      id={`${unit.key}-price`}
                      inputMode="decimal"
                      value={unit.price}
                      onChange={(event) => updateUnit(unit.key, { price: event.target.value })}
                      className={inputClass}
                    />
                  </UnitInput>
                  {!seat ? (
                    <UnitInput id={`${unit.key}-basis`} label="Charged" className="col-span-2 lg:col-span-1">
                      <select
                        id={`${unit.key}-basis`}
                        value={unit.priceBasis}
                        onChange={(event) => updateUnit(unit.key, { priceBasis: event.target.value as VenuePriceBasis })}
                        className={inputClass}
                      >
                        <option value="per_unit">{words.perUnit}</option>
                        <option value="per_person">Per guest</option>
                      </select>
                    </UnitInput>
                  ) : null}
                </div>
                {draft.units.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => update({ units: draft.units.filter((item) => item.key !== unit.key) })}
                    className={`${ghostButtonClass} mt-2 hover:text-down`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Remove<span className="sr-only"> {unit.name || `${details.unitLabel} ${index + 1}`}</span>
                  </button>
                ) : null}
              </fieldset>
            </li>
          ))}
        </ul>
        {draft.units.length < BOOKING_SETUP_LIMITS.units ? (
          <button type="button" onClick={() => update({ units: [...draft.units, newUnit()] })} className={`${secondaryButtonClass} mt-3`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add {seat ? 'seat tier' : details.unitLabel.toLowerCase()}
          </button>
        ) : (
          <p className={hintClass}>That’s the maximum of {BOOKING_SETUP_LIMITS.units}.</p>
        )}
        <p className={hintClass}>Price 0 = free. Seats are priced per seat.</p>
      </Card>

      <Card title={draft.type === 'day' ? 'Check-in & check-out' : seat ? 'Sessions' : 'Slots'}>
        {draft.type === 'slot' || draft.type === 'table' ? (
          <>
            <div className="max-w-xs">
              <label htmlFor={`slot-${entry.outlet.id}`} className={labelClass}>
                {draft.type === 'table' ? 'How long a table is held' : 'Slot length'}
              </label>
              <select
                id={`slot-${entry.outlet.id}`}
                value={draft.slotMinutes}
                onChange={(event) => update({ slotMinutes: Number(event.target.value) })}
                className={inputClass}
              >
                {[...new Set([...SLOT_CHOICES, draft.slotMinutes])]
                  .sort((a, b) => a - b)
                  .map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {formatMinutes(minutes)}
                    </option>
                  ))}
              </select>
            </div>
            <WorkingHoursSummary hours={workingHours} />
          </>
        ) : null}

        {seat ? (
          <>
            <div className="max-w-xs">
              <label htmlFor={`session-length-${entry.outlet.id}`} className={labelClass}>
                Session length
              </label>
              <select
                id={`session-length-${entry.outlet.id}`}
                value={draft.slotMinutes}
                onChange={(event) => update({ slotMinutes: Number(event.target.value) })}
                className={inputClass}
              >
                {[...new Set([...SLOT_CHOICES, draft.slotMinutes])]
                  .sort((a, b) => a - b)
                  .map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {formatMinutes(minutes)}
                    </option>
                  ))}
              </select>
            </div>
            <ul className="mt-4 space-y-3">
              {draft.sessions.map((session, index) => (
                <li key={session.key} className="rounded-md border border-line p-3">
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold text-ink">Session {index + 1}</legend>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Session ${index + 1} days`}>
                      {WEEKDAYS.map((day) => {
                        const pressed = session.days.includes(day);
                        return (
                          <ToggleChip
                            key={day}
                            pressed={pressed}
                            onClick={() =>
                              update({
                                sessions: draft.sessions.map((item) =>
                                  item.key === session.key
                                    ? { ...item, days: pressed ? item.days.filter((value) => value !== day) : [...item.days, day] }
                                    : item,
                                ),
                              })
                            }
                          >
                            <span aria-hidden="true">{WEEKDAY_LABELS[day].slice(0, 3)}</span>
                            <span className="sr-only">{WEEKDAY_LABELS[day]}</span>
                          </ToggleChip>
                        );
                      })}
                    </div>
                    <div className="mt-3 flex flex-wrap items-end gap-3">
                      <div>
                        <label htmlFor={`${session.key}-start`} className={labelClass}>
                          Starts at
                        </label>
                        <input
                          id={`${session.key}-start`}
                          type="time"
                          value={session.start}
                          onChange={(event) =>
                            update({
                              sessions: draft.sessions.map((item) => (item.key === session.key ? { ...item, start: event.target.value } : item)),
                            })
                          }
                          className={inputClassWithWidth('w-36')}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => update({ sessions: draft.sessions.filter((item) => item.key !== session.key) })}
                        className={`${ghostButtonClass} hover:text-down`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Remove<span className="sr-only"> session {index + 1}</span>
                      </button>
                    </div>
                  </fieldset>
                </li>
              ))}
            </ul>
            {draft.sessions.length < BOOKING_SETUP_LIMITS.sessions ? (
              <button
                type="button"
                onClick={() => update({ sessions: [...draft.sessions, { key: nextKey(), days: [], start: '20:00' }] })}
                className={`${secondaryButtonClass} mt-3`}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add session
              </button>
            ) : null}
          </>
        ) : null}

        {draft.type === 'day' ? (
          <div className="grid max-w-md gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`checkin-${entry.outlet.id}`} className={labelClass}>
                Check-in (optional)
              </label>
              <input
                id={`checkin-${entry.outlet.id}`}
                type="time"
                value={draft.dayCheckIn}
                onChange={(event) => update({ dayCheckIn: event.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor={`checkout-${entry.outlet.id}`} className={labelClass}>
                Check-out (optional)
              </label>
              <input
                id={`checkout-${entry.outlet.id}`}
                type="time"
                value={draft.dayCheckOut}
                onChange={(event) => update({ dayCheckOut: event.target.value })}
                className={inputClass}
              />
            </div>
            <p className={`${hintClass} sm:col-span-2`}>A check-out before check-in means the next morning. Leave both empty for the whole day.</p>
          </div>
        ) : null}
      </Card>

      <Card title="Rules">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField id={`min-party-${entry.outlet.id}`} label="Smallest group" value={draft.minPartySize} onChange={(minPartySize) => update({ minPartySize })} suffix="guests" />
          <NumberField id={`max-party-${entry.outlet.id}`} label="Largest group" value={draft.maxPartySize} onChange={(maxPartySize) => update({ maxPartySize })} suffix="guests" />
          <div>
            <label htmlFor={`lead-${entry.outlet.id}`} className={labelClass}>
              Minimum notice
            </label>
            <div className="flex gap-2">
              <input
                id={`lead-${entry.outlet.id}`}
                inputMode="numeric"
                value={draft.lead}
                onChange={(event) => update({ lead: event.target.value })}
                className={inputClassWithWidth('w-24')}
              />
              <select
                aria-label="Notice unit"
                value={draft.leadUnit}
                onChange={(event) => update({ leadUnit: event.target.value as SetupDraft['leadUnit'] })}
                className={inputClass}
              >
                <option value="minutes">minutes</option>
                <option value="hours">hours</option>
              </select>
            </div>
          </div>
          <NumberField
            id={`advance-${entry.outlet.id}`}
            label="Book up to"
            value={draft.maxAdvanceDays}
            onChange={(maxAdvanceDays) => update({ maxAdvanceDays })}
            suffix="days ahead"
          />
          {draft.type === 'slot' || seat ? (
            <NumberField
              id={`units-${entry.outlet.id}`}
              label={seat ? 'Most seats per booking' : `Most ${details.unitLabel.toLowerCase()}s per booking`}
              value={draft.maxUnitsPerBooking}
              onChange={(maxUnitsPerBooking) => update({ maxUnitsPerBooking })}
            />
          ) : null}
          <div>
            <label htmlFor={`cancel-${entry.outlet.id}`} className={labelClass}>
              Free cancellation
            </label>
            <select
              id={`cancel-${entry.outlet.id}`}
              value={draft.freeCancellationHours}
              onChange={(event) => update({ freeCancellationHours: event.target.value })}
              className={inputClass}
            >
              <option value="">No free cancellation</option>
              <option value="0">Until the booking starts</option>
              {[...new Set([...CANCELLATION_CHOICES, ...(whole(draft.freeCancellationHours) > 0 ? [whole(draft.freeCancellationHours)] : [])])]
                .sort((a, b) => a - b)
                .map((hours) => (
                  <option key={hours} value={String(hours)}>
                    Up to {hours % 24 === 0 ? `${hours / 24} day${hours === 24 ? '' : 's'}` : `${hours} hour${hours === 1 ? '' : 's'}`} before
                  </option>
                ))}
            </select>
          </div>
        </div>

        <fieldset className="mt-5" aria-describedby={`approval-hint-${entry.outlet.id}`}>
          <legend className={labelClass}>New bookings</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {VENUE_APPROVALS.map((approval) => (
              <RadioCard
                key={approval}
                name={`approval-${entry.outlet.id}`}
                checked={draft.approval === approval}
                onChange={() => update({ approval })}
                title={APPROVAL_DETAILS[approval].label}
                body={APPROVAL_DETAILS[approval].summary}
              />
            ))}
          </div>
          <p id={`approval-hint-${entry.outlet.id}`} className={hintClass}>
            Bookings waiting for you close automatically once their time has passed. Handle a single day differently under Dates.
          </p>
        </fieldset>

        <LimitedText
          id={`cancel-note-${entry.outlet.id}`}
          label="Cancellation note (optional)"
          value={draft.cancellationNote}
          onChange={(cancellationNote) => update({ cancellationNote })}
          placeholder="Running late? We hold your table for 15 minutes."
        />

        <fieldset className="mt-4">
          <legend className={labelClass}>House rules (optional)</legend>
          <ul className="space-y-2">
            {draft.houseRules.map((rule, index) => (
              <li key={index} className="flex items-center gap-2">
                <label htmlFor={`rule-${entry.outlet.id}-${index}`} className="sr-only">
                  House rule {index + 1}
                </label>
                <input
                  id={`rule-${entry.outlet.id}-${index}`}
                  value={rule}
                  maxLength={BOOKING_SETUP_LIMITS.houseRule}
                  onChange={(event) =>
                    update({ houseRules: draft.houseRules.map((item, position) => (position === index ? event.target.value : item)) })
                  }
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => update({ houseRules: draft.houseRules.filter((_, position) => position !== index) })}
                  aria-label={`Remove house rule ${index + 1}`}
                  className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-down"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {draft.houseRules.length < BOOKING_SETUP_LIMITS.houseRules ? (
            <button type="button" onClick={() => update({ houseRules: [...draft.houseRules, ''] })} className={`${ghostButtonClass} mt-2`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add a rule
            </button>
          ) : null}
        </fieldset>

        <LimitedText
          id={`booking-note-${entry.outlet.id}`}
          label="Note before guests confirm (optional)"
          value={draft.bookingNote}
          onChange={(bookingNote) => update({ bookingNote })}
          placeholder="Bigger group? Send us a query and we’ll join tables."
        />
      </Card>

      <Card title="Payment">
        <fieldset>
          <legend className="sr-only">How guests pay</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {paymentModes.map((mode) => (
              <RadioCard
                key={mode}
                name={`payment-${entry.outlet.id}`}
                checked={draft.paymentMode === mode}
                onChange={() => update({ paymentMode: mode })}
                title={PAYMENT_MODE_DETAILS[mode].label}
                body={PAYMENT_MODE_DETAILS[mode].summary}
              />
            ))}
          </div>
        </fieldset>
        {isAdvanceMode(draft.paymentMode) ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`advance-type-${entry.outlet.id}`} className={labelClass}>
                Advance
              </label>
              <select
                id={`advance-type-${entry.outlet.id}`}
                value={draft.advanceType}
                onChange={(event) => update({ advanceType: event.target.value as VenueAdvanceType })}
                className={inputClass}
              >
                {(Object.keys(ADVANCE_TYPE_LABELS) as VenueAdvanceType[]).map((type) => (
                  <option key={type} value={type}>
                    {ADVANCE_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
            {draft.advanceType === 'fixed' || draft.advanceType === 'per_person' ? (
              <NumberField
                id={`advance-amount-${entry.outlet.id}`}
                label={draft.advanceType === 'fixed' ? 'Amount per booking (₹)' : 'Amount per guest (₹)'}
                value={draft.advanceAmount}
                onChange={(advanceAmount) => update({ advanceAmount })}
                decimal
              />
            ) : null}
            {draft.advanceType === 'percent' ? (
              <NumberField
                id={`advance-percent-${entry.outlet.id}`}
                label="Share of the price"
                value={draft.advancePercent}
                onChange={(advancePercent) => update({ advancePercent })}
                suffix="%"
                decimal
              />
            ) : null}
            {draft.paymentMode === 'online_prepay' ? (
              <OnlineAdvanceNote isOwner={isOwner} status={onlinePayments?.status ?? null} />
            ) : isOwner && !payout?.upiId ? (
              <p role="note" className="flex gap-2 rounded-md border border-warn bg-warn-tint px-3 py-2 text-sm text-ink sm:col-span-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
                Add your UPI ID under Payment details below — guests can’t pay an advance without it.
              </p>
            ) : !isOwner ? (
              <p className={`${hintClass} sm:col-span-2`}>Advances go to the UPI ID the account owner adds under Payment details.</p>
            ) : null}
          </div>
        ) : null}
      </Card>

      <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 rounded-lg border border-line-strong bg-surface/95 p-4 shadow-lift backdrop-blur lg:bottom-4">
        <div aria-live="polite" className="space-y-3">
          {error ? (
            <ErrorNote message={error} details={conflictRefs.length > 0 ? <AffectedBookingRefs refs={conflictRefs} /> : undefined} />
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {saved ? (
              <SuccessNote>{saved}</SuccessNote>
            ) : (
              <p className="text-sm text-ink-muted">{dirty ? 'You have unsaved changes.' : entry.setup ? 'All changes saved.' : 'Not set up yet.'}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {dirty ? (
                <button type="button" onClick={discard} disabled={busy} className={ghostButtonClass}>
                  Discard changes
                </button>
              ) : null}
              <button type="submit" disabled={busy || (!dirty && !!entry.setup)} className={primaryButtonClass}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                Save setup
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}

const ONLINE_ADVANCE_WAITING: Partial<Record<OnlinePaymentsStatus, string>> = {
  not_started: 'Guests can’t pay online until online payments are on.',
  pending: 'Guests can pay online once Cashfree has verified your business.',
  rejected: 'Cashfree didn’t approve your online payments account, so guests can’t pay online.',
  suspended: 'Cashfree has suspended your online payments account, so guests can’t pay online.',
};

/** Under "Online advance": where the money goes, or what's still missing before guests can pay. */
function OnlineAdvanceNote({ isOwner, status }: { isOwner: boolean; status: OnlinePaymentsStatus | null }) {
  if (!isOwner) {
    return (
      <p className={`${hintClass} sm:col-span-2`}>
        Guests pay online into the Cashfree account the account owner sets up under Payment details.
      </p>
    );
  }
  if (status === 'active') {
    return (
      <p className={`${hintClass} sm:col-span-2`}>
        Guests pay online and the advance settles to your Cashfree account. When money has to go back — you decline or cancel, or the
        guest cancels in time — it’s refunded automatically.
      </p>
    );
  }
  return (
    <p role="note" className="flex gap-2 rounded-md border border-warn bg-warn-tint px-3 py-2 text-sm text-ink sm:col-span-2">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
      <span>
        {(status && ONLINE_ADVANCE_WAITING[status]) ?? ONLINE_ADVANCE_WAITING.not_started}{' '}
        <a href={`#${ONLINE_PAYMENTS_ANCHOR}`} className="font-semibold text-profile underline-offset-2 hover:underline">
          {status === 'pending' ? 'Finish setting up online payments' : status === 'rejected' || status === 'suspended' ? 'See Online payments' : 'Set up online payments'}
        </a>
        .
      </span>
    </p>
  );
}

function UnitInput({ id, label, className = '', children }: { id: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-ink-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  suffix,
  decimal = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  decimal?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={suffix ? inputClassWithWidth('w-28') : inputClass}
        />
        {suffix ? <span className="text-sm text-ink-muted">{suffix}</span> : null}
      </div>
    </div>
  );
}

function LimitedText({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const over = value.trim().length > BOOKING_SETUP_LIMITS.note;
  return (
    <div className="mt-4">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <textarea
        id={id}
        rows={2}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={`${id}-count`}
        aria-invalid={over || undefined}
        className={`${inputClass} py-2.5`}
      />
      <p id={`${id}-count`} className={`${hintClass} text-right ${over ? 'font-semibold text-down' : ''}`}>
        {value.trim().length} / {BOOKING_SETUP_LIMITS.note}
      </p>
    </div>
  );
}

function RadioCard({
  name,
  checked,
  onChange,
  title,
  body,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  body: string;
}) {
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-md border px-4 py-3 transition-colors ${
        checked ? 'border-profile bg-profile-tint' : 'border-line hover:bg-surface-2'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 h-4 w-4 flex-none accent-[var(--profile)]" />
      <span>
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{body}</span>
      </span>
    </label>
  );
}

function WorkingHoursSummary({ hours }: { hours: WorkingHours }) {
  const session = useSignedInPartner();
  return (
    <div className="mt-4 rounded-md bg-surface-2 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Slots are made inside your working hours</p>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        {WEEKDAYS.map((day) => (
          <div key={day} className="flex gap-2">
            <dt className="w-10 flex-none text-ink-muted">{WEEKDAY_LABELS[day].slice(0, 3)}</dt>
            <dd className="text-ink">{hours[day].length ? hours[day].map(formatInterval).join(', ') : 'Closed'}</dd>
          </div>
        ))}
      </dl>
      {can(session.user.role, 'venue.write') ? (
        <Link href="/partner/page" className="mt-2 inline-block text-sm font-semibold text-profile hover:underline">
          Edit hours on your Partner page
        </Link>
      ) : null}
    </div>
  );
}

// ── Dates & availability ────────────────────────────────────────────────────

type DateHandling = 'closed' | VenueApproval;

const HANDLING_TONE: Record<DateHandling, string> = {
  closed: 'bg-surface-2 text-ink',
  manual: 'bg-profile-tint text-profile',
  instant: 'bg-ok-tint text-ok',
  decline: 'bg-warn-tint text-warn',
};

/** "No bookings", or how that day's new bookings are handled. */
function handlingLabel(override: VenueDateOverride): { label: string; tone: string } {
  if (override.closed) return { label: 'No bookings', tone: HANDLING_TONE.closed };
  if (override.approval) return { label: APPROVAL_DETAILS[override.approval].label, tone: HANDLING_TONE[override.approval] };
  return { label: 'Usual setting', tone: 'bg-surface-2 text-ink-muted' };
}

function DateOverridesCard({
  outletId,
  setup,
  onChange,
}: {
  outletId: string;
  setup: VenueBookingSetup;
  onChange: (entry: PartnerBookingSetupOutlet) => void;
}) {
  const session = useSignedInPartner();
  const [today] = useState(() => istDay());
  const [date, setDate] = useState('');
  const [handling, setHandling] = useState<DateHandling>('closed');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const usual = setup.rules.approval;

  async function save() {
    const input: VenueDateOverrideInput = {
      date,
      closed: handling === 'closed',
      ...(handling === 'closed' ? {} : { approval: handling }),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    const problem = dateOverrideProblem(input, today);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy('add');
    setError(null);
    try {
      onChange(await setBookingDateOverride(session, outletId, input));
      setDate('');
      setHandling('closed');
      setNote('');
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(day: string) {
    setBusy(day);
    setError(null);
    try {
      onChange(await removeBookingDateOverride(session, outletId, day));
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const upcoming = setup.dateOverrides.filter((override) => override.date >= today);

  return (
    <Card title="Dates">
      <p className="-mt-2 mb-4 text-sm text-ink-muted">
        Treat a particular date differently: switch bookings off for a private event, a holiday or maintenance, or handle that
        day’s new bookings another way. Bookings already made stay as they are; cancel one from the booking if you need to.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`override-date-${outletId}`} className={labelClass}>
            Date
          </label>
          <input
            id={`override-date-${outletId}`}
            type="date"
            min={today}
            max={addDays(today, 365)}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className={inputClassWithWidth('w-44')}
          />
        </div>
        <div>
          <label htmlFor={`override-handling-${outletId}`} className={labelClass}>
            That day
          </label>
          <select
            id={`override-handling-${outletId}`}
            value={handling}
            onChange={(event) => setHandling(event.target.value as DateHandling)}
            aria-describedby={`override-handling-hint-${outletId}`}
            className={inputClassWithWidth('w-60')}
          >
            <option value="closed">No bookings</option>
            {VENUE_APPROVALS.map((approval) => (
              <option key={approval} value={approval}>
                {APPROVAL_DETAILS[approval].label}
                {approval === usual ? ' (usual)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[12rem] flex-1">
          <label htmlFor={`override-note-${outletId}`} className={labelClass}>
            Note (optional)
          </label>
          <input
            id={`override-note-${outletId}`}
            value={note}
            maxLength={BOOKING_SETUP_LIMITS.overrideNote}
            placeholder={handling === 'closed' ? 'Private event' : 'Festival weekend'}
            onChange={(event) => setNote(event.target.value)}
            className={inputClass}
          />
        </div>
        <button type="button" onClick={() => void save()} disabled={busy !== null} className={secondaryButtonClass}>
          {busy === 'add' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CalendarPlus className="h-4 w-4" aria-hidden="true" />}
          Save date
        </button>
      </div>
      <p id={`override-handling-hint-${outletId}`} className={hintClass}>
        {handling === 'closed' ? 'Guests can’t book this date.' : APPROVAL_DETAILS[handling].summary}
      </p>
      {error ? (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      ) : null}
      {upcoming.length > 0 ? (
        <>
          <ul className="mt-4 divide-y divide-line rounded-md border border-line" aria-label="Upcoming dates">
            {upcoming.map((override) => {
              const shown = handlingLabel(override);
              return (
                <li key={override.date} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{formatDayLabel(override.date)}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${shown.tone}`}>{shown.label}</span>
                      {override.note ? <span className="min-w-0 break-words">{override.note}</span> : null}
                    </span>
                  </span>
                  <button type="button" onClick={() => void remove(override.date)} disabled={busy !== null} className={ghostButtonClass}>
                    {busy === override.date ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    Remove<span className="sr-only"> {formatDayLabel(override.date)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className={hintClass}>Removing a date brings back the outlet’s usual setting: {APPROVAL_DETAILS[usual].label.toLowerCase()}.</p>
        </>
      ) : (
        <p className="mt-4 text-sm text-ink-muted">
          No dates set apart — every day follows the usual setting: {APPROVAL_DETAILS[usual].label.toLowerCase()}.
        </p>
      )}
    </Card>
  );
}

const CLOSED_REASON_TEXT: Record<VenueClosedReason, string> = {
  not_configured: 'Bookings aren’t set up for this outlet.',
  bookings_off: 'Bookings are switched off for this outlet.',
  date_closed: 'You switched bookings off on this date.',
  closed_day: 'Nothing to book this day — you’re closed, or no session runs.',
  past: 'This date has passed.',
  too_far: 'Too far ahead — guests can’t book this date yet.',
  too_soon: 'Too late to book this day — your minimum notice has passed.',
  fully_booked: 'Fully booked.',
};

function AvailabilityCard({ outletId, setup }: { outletId: string; setup: VenueBookingSetup }) {
  const session = useSignedInPartner();
  const [today] = useState(() => istDay());
  const [date, setDate] = useState(today);
  const query = usePartnerQuery(
    () => (date ? getBookingAvailability(session, outletId, date) : Promise.resolve(null)),
    `${outletId}:availability:${date}:${setup.updatedAt}:${setup.enabled}`,
  );
  const groups = useMemo(() => groupByStart(query.data), [query.data]);

  return (
    <Card title="Preview what guests see">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={`preview-date-${outletId}`} className={labelClass}>
            Date
          </label>
          <input
            id={`preview-date-${outletId}`}
            type="date"
            value={date}
            min={today}
            onChange={(event) => setDate(event.target.value)}
            className={inputClassWithWidth('w-44')}
          />
        </div>
        {query.loading ? (
          <span role="status" className="mb-3 inline-flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Checking…
          </span>
        ) : null}
      </div>
      <div aria-live="polite" className="mt-4">
        {query.error ? <ErrorNote message={query.error} onRetry={query.reload} /> : null}
        {query.data?.open && APPROVAL_DETAILS[query.data.approval] ? (
          <p className="mb-3 text-sm text-ink-muted">
            <span className="font-semibold text-ink">{APPROVAL_DETAILS[query.data.approval].label}</span> on this date · guests see
            “{APPROVAL_DETAILS[query.data.approval].guestLabel}”
          </p>
        ) : null}
        {query.data && !query.data.open ? (
          <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-ink">
            {query.data.closedReason ? CLOSED_REASON_TEXT[query.data.closedReason] : 'Nothing can be booked.'}
            {query.data.note ? <span className="block text-ink-muted">“{query.data.note}”</span> : null}
          </p>
        ) : null}
        {groups.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {groups.map((group) => (
              <li key={group.startsAt} className="rounded-md border border-line p-3">
                <p className="text-sm font-semibold text-ink">
                  {formatTimeOfDay(group.startsAt)} – {formatTimeOfDay(group.endsAt)}
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-2">
                  {group.options.map((option) => (
                    <li
                      key={option.unitId}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        option.available > 0 ? 'bg-ok-tint text-ink' : 'bg-surface-2 text-ink-muted line-through'
                      }`}
                    >
                      {option.unitName}: {option.available}/{option.count} free
                      {option.priceMinor > 0
                        ? ` · ${formatInr(option.priceMinor)} ${option.priceBasis === 'per_person' ? 'per guest' : 'each'}`
                        : ''}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}

function groupByStart(availability: VenueAvailability | null) {
  const groups = new Map<string, { startsAt: string; endsAt: string; options: VenueAvailability['options'] }>();
  for (const option of availability?.options ?? []) {
    const group = groups.get(option.startsAt) ?? { startsAt: option.startsAt, endsAt: option.endsAt, options: [] };
    group.options.push(option);
    groups.set(option.startsAt, group);
  }
  return [...groups.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
