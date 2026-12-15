/**
 * DUMMY Partner pages, booking setups, venue bookings and queries for the
 * demo partners in dummyData.ts (same brands and outlets), plus demo
 * stand-ins for what backend-offers-service works out on every call:
 * regions, page completeness, why an outlet can't be booked, availability
 * and the actions a booking allows.
 *
 * Bookings are made for "today" in IST, so the demo store re-makes them each
 * day (like demo vouchers); pages, setups, payment details and queries keep
 * the partner's edits.
 *
 * TODO(backend): delete together with dummyData.ts and demoStore.ts.
 */
import { publicVenueUrl } from './config';
import type { DemoState } from './demoStore';
import { districtName, stateCodeOfDistrict } from './indiaGeo';
import { addDays, clockMinutes, emptyWorkingHours, hasAnyHours, isAdvanceMode, istDay, istInstant, weekdayOf } from './venueRules';
import type {
  OnlinePaymentsStatus,
  OnlinePaymentsView,
  PartnerAccount,
  PartnerBookingAction,
  PartnerOutlet,
  PartnerVenueBooking,
  PartnerVenueQuery,
  VenueApproval,
  VenueAvailability,
  VenueAvailabilityOption,
  VenueBookingActor,
  VenueBookingRules,
  VenueBookingSetup,
  VenueBookingStatus,
  VenueBookingUnit,
  VenueCompleteness,
  VenueHiddenByLessgo,
  VenueOnlinePayment,
  VenuePaymentSetup,
  VenuePaymentStatus,
  VenuePayoutDetails,
  VenueProfile,
  VenueQueryStatus,
  VenueQueryTopic,
  VenueRegion,
  WeekdayKey,
  WorkingHours,
} from './types';

const HOUR_MS = 60 * 60 * 1000;

const img = (id: string, width = 1280) => `https://images.unsplash.com/${id}?w=${width}&q=80&auto=format&fit=crop`;
const hoursAgo = (now: number, hours: number) => new Date(now - hours * HOUR_MS).toISOString();

/** A venue booking minus `actions`, which depend on its state (demoBookingActions). */
export type DemoVenueBooking = Omit<PartnerVenueBooking, 'actions'>;

/** One partner's Partner page and venue bookings, as the demo store keeps them. */
export interface DemoVenueRecord {
  profile: VenueProfile;
  /** By outlet id; absent until the outlet is set up. */
  setups: Record<string, VenueBookingSetup>;
  payout: VenuePayoutDetails | null;
  bookings: DemoVenueBooking[];
  /** The IST day `bookings` were made for. */
  bookingsDay: string;
  queries: PartnerVenueQuery[];
  /** Lessgo hid the page from the app (Admin → Partners); it stays editable. */
  hidden?: VenueHiddenByLessgo;
  /** The owner's online payments account (absent = not started). */
  onlinePayments?: DemoOnlinePayments;
}

/** A Cashfree sub-merchant as the demo keeps it; the demo's provider is in test mode. */
export interface DemoOnlinePayments {
  status: OnlinePaymentsStatus;
  account: NonNullable<OnlinePaymentsView['account']>;
}

// ── Small builders ──────────────────────────────────────────────────────────

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function hashOf(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/** "LG-7KQ4M2": stable per booking. */
function bookingRef(seed: string): string {
  let hash = hashOf(seed);
  let body = '';
  for (let i = 0; i < 6; i += 1) {
    body += CROCKFORD[hash % 32];
    hash = (Math.floor(hash / 32) ^ hashOf(`${seed}:${i}`)) >>> 0;
  }
  return `LG-${body}`;
}

/** A 12-digit UPI reference (UTR). */
function utr(seed: string): string {
  return String(400_000_000_000 + (hashOf(seed) % 99_999_999_999));
}

function hoursOf(spec: Partial<Record<WeekdayKey, [string, string][]>>): WorkingHours {
  const hours = emptyWorkingHours();
  for (const [day, intervals] of Object.entries(spec) as [WeekdayKey, [string, string][]][]) {
    hours[day] = intervals.map(([open, close]) => ({ open, close }));
  }
  return hours;
}

const everyDay = (open: string, close: string): Partial<Record<WeekdayKey, [string, string][]>> =>
  Object.fromEntries((['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((day) => [day, [[open, close]]]));

const unit = (
  id: string,
  name: string,
  count: number,
  capacity: number,
  minParty: number,
  priceRupees: number,
  priceBasis: VenueBookingUnit['priceBasis'] = 'per_unit',
): VenueBookingUnit => ({ id, name, count, capacity, minParty, priceMinor: priceRupees * 100, priceBasis });

const rules = (overrides: Partial<VenueBookingRules>): VenueBookingRules => ({
  minPartySize: 1,
  maxPartySize: 12,
  minLeadMinutes: 60,
  maxAdvanceDays: 30,
  maxUnitsPerBooking: 1,
  approval: 'instant',
  freeCancellationHours: 2,
  cancellationNote: '',
  houseRules: [],
  bookingNote: '',
  ...overrides,
});

// ── Partner pages ───────────────────────────────────────────────────────────

/** An empty, unpublished page — what every partner starts with. */
export function blankVenueProfile(account: PartnerAccount): VenueProfile {
  return {
    partnerId: account.id,
    published: false,
    tagline: '',
    about: '',
    ...(account.logoUrl ? { logoUrl: account.logoUrl } : {}),
    galleryUrls: [],
    brochures: [],
    workingHours: emptyWorkingHours(),
    hoursNote: '',
    contacts: account.website ? { website: account.website } : {},
    amenities: [],
    extraDistrictIds: [],
  };
}

type ProfileSeed = (now: number) => Partial<VenueProfile>;

const PROFILE_SEEDS: Record<string, ProfileSeed> = {
  ptr_brew_bros: (now) => ({
    published: true,
    publishedAt: hoursAgo(now, 40 * 24),
    venueType: 'cafe',
    tagline: 'Small-batch coffee and big tables for the whole gang',
    about:
      'Brew Bros is a neighbourhood café that roasts its own beans and keeps the long tables free for groups. Come for filter coffee and cold brew, stay for the waffles, pesto sandwiches and board games. Every outlet has fast Wi-Fi, power backup and a pet-friendly patio.',
    coverUrl: img('photo-1554118811-1e0d58224f24'),
    galleryUrls: [
      img('photo-1461023058943-07fcbe16d735', 1080),
      img('photo-1509042239860-f550ce710b93', 1080),
      img('photo-1554118811-1e0d58224f24', 1080),
    ],
    brochures: [
      {
        id: 'bro_brb_platters',
        title: 'Group platters & set menus',
        url: img('photo-1509042239860-f550ce710b93', 1600),
        kind: 'image',
        uploadedAt: hoursAgo(now, 35 * 24),
      },
    ],
    workingHours: hoursOf({
      mon: [['08:00', '23:00']],
      tue: [['08:00', '23:00']],
      wed: [['08:00', '23:00']],
      thu: [['08:00', '23:00']],
      fri: [['08:00', '00:30']],
      sat: [['08:00', '00:30']],
      sun: [['08:00', '23:00']],
    }),
    hoursNote: 'Kitchen closes 30 minutes before closing.',
    contacts: {
      phone: '8041234567',
      whatsapp: '9876500001',
      email: 'hello@brewbros.example',
      website: 'https://brewbros.example',
      instagram: 'brewbroscafe',
    },
    amenities: ['wifi', 'air_conditioned', 'outdoor_seating', 'pet_friendly', 'power_backup', 'parking'],
    priceLevel: 2,
    costForTwoMinor: 90_000,
    updatedAt: hoursAgo(now, 3 * 24),
    updatedBy: 'brewbros.manager',
  }),
  ptr_strike_zone: (now) => ({
    published: true,
    publishedAt: hoursAgo(now, 60 * 24),
    venueType: 'gaming_arcade',
    tagline: 'Glow-in-the-dark bowling, an arcade and a sports bar',
    about:
      'Ten-pin bowling with automatic scoring, a 40-game arcade and a sports bar that screens every big match. Lanes are booked by the hour and shoes are on us. Birthday and team packages include lanes, food and a party host.',
    coverUrl: img('photo-1538511059256-46e76f13f071'),
    galleryUrls: [img('photo-1538511059256-46e76f13f071', 1080), img('photo-1511882150382-421056c89033', 1080)],
    workingHours: hoursOf({
      mon: [['11:00', '23:00']],
      tue: [['11:00', '23:00']],
      wed: [['11:00', '23:00']],
      thu: [['11:00', '23:00']],
      fri: [['11:00', '01:00']],
      sat: [['10:00', '01:00']],
      sun: [['10:00', '23:00']],
    }),
    hoursNote: 'Last lane booking an hour before closing.',
    contacts: {
      phone: '2249712345',
      whatsapp: '9876500004',
      email: 'hello@strikezone.example',
      instagram: 'strikezone.mumbai',
    },
    amenities: ['air_conditioned', 'parking', 'sound_system', 'alcohol', 'kids_friendly', 'wheelchair', 'power_backup'],
    priceLevel: 3,
    costForTwoMinor: 150_000,
    updatedAt: hoursAgo(now, 9 * 24),
    updatedBy: 'strikezone.owner',
  }),
  ptr_rooftop_social: (now) => ({
    venueType: 'rooftop',
    tagline: 'Live music under the open sky',
    about:
      'Rooftop Social hosts live bands six nights a week across Hyderabad, Chennai, Kolkata and Pune — indie, jazz and Bollywood unplugged. Big lounges for groups, a cocktail bar and a private terrace for parties.',
    galleryUrls: [img('photo-1514933651103-005eec06c04b', 1080), img('photo-1540039155733-5bb30b53aa14', 1080)],
    workingHours: hoursOf({
      tue: [['18:00', '01:00']],
      wed: [['18:00', '01:00']],
      thu: [['18:00', '01:00']],
      fri: [['18:00', '01:00']],
      sat: [['18:00', '01:00']],
      sun: [['18:00', '00:00']],
    }),
    hoursNote: 'Closed on Mondays. Entry for 21+ only.',
    contacts: { phone: '4049876543', instagram: 'rooftopsocial' },
    amenities: ['live_music', 'dj', 'alcohol', 'outdoor_seating', 'smoking_area', 'valet'],
    priceLevel: 3,
    costForTwoMinor: 200_000,
    updatedAt: hoursAgo(now, 26),
    updatedBy: 'rooftop.owner',
  }),
  ptr_reel_house: (now) => ({
    published: true,
    publishedAt: hoursAgo(now, 90 * 24),
    venueType: 'cinema',
    tagline: 'Recliners, gourmet popcorn and late-night classics',
    about:
      'Reel House is a boutique cinema chain with Dolby Atmos screens, recliner rows and a kitchen that does more than popcorn. Every Friday and Saturday night we screen a cult classic; Sunday mornings are for family matinees.',
    coverUrl: img('photo-1489599849927-2ee91cede3ba'),
    galleryUrls: [img('photo-1536440136628-849c177e76a1', 1080), img('photo-1517604931442-7e0c8ed2963c', 1080)],
    workingHours: hoursOf(everyDay('09:00', '01:30')),
    hoursNote: 'Box office opens 30 minutes before the first show.',
    contacts: { phone: '2240001234', email: 'care@reelhouse.example', website: 'https://reelhouse.example' },
    amenities: ['air_conditioned', 'wheelchair', 'parking', 'sound_system', 'projector', 'power_backup'],
    priceLevel: 2,
    costForTwoMinor: 80_000,
    updatedAt: hoursAgo(now, 12 * 24),
    updatedBy: 'reelhouse.owner',
  }),
  ptr_slice_republic: () => ({
    venueType: 'restaurant',
    tagline: 'Wood-fired pizza by the slice or by the metre',
    workingHours: hoursOf(everyDay('12:00', '23:30')),
  }),
  ptr_playzone: () => ({ venueType: 'gaming_arcade' }),
  ptr_coastal_curry: () => ({ venueType: 'restaurant', tagline: 'Malabar and Goan seafood feasts' }),
  ptr_trail_tribe: () => ({ venueType: 'adventure_park' }),
};

// ── Booking setups ──────────────────────────────────────────────────────────

/** A date override `day` days from today: bookings off, or handled with another approval. */
type DateSeed = { day: number; note: string } & ({ closed: true } | { approval: VenueApproval });

type SetupFields = Omit<VenueBookingSetup, 'outletId' | 'sessions' | 'dayCheckIn' | 'dayCheckOut' | 'dateOverrides' | 'updatedAt'> &
  Partial<Pick<VenueBookingSetup, 'sessions' | 'dayCheckIn' | 'dayCheckOut'>> & { dates?: DateSeed[] };

const SETUP_SEEDS: Record<string, Record<string, SetupFields>> = {
  ptr_brew_bros: {
    out_brb_indiranagar: {
      enabled: true,
      type: 'table',
      units: [
        unit('unt_brb_ind_2', '2-seater', 6, 2, 1, 0),
        unit('unt_brb_ind_4', '4-seater', 5, 4, 3, 0),
        unit('unt_brb_ind_6', '6-seater', 2, 6, 5, 0),
      ],
      slotMinutes: 90,
      rules: rules({
        maxPartySize: 6,
        cancellationNote: 'Running late? We hold your table for 15 minutes.',
        houseRules: ['Tables are held for 15 minutes after the booking time.', 'Outside food and drinks aren’t allowed.'],
        bookingNote: 'Bigger group? Send us a query and we’ll join tables.',
      }),
      payment: { mode: 'free' },
      dates: [{ day: 5, closed: true, note: 'Private event — café closed' }],
    },
    out_brb_hsr: {
      enabled: true,
      type: 'table',
      units: [unit('unt_brb_hsr_4', '4-seater', 4, 4, 2, 300, 'per_person'), unit('unt_brb_hsr_12', 'Community table', 1, 12, 6, 300, 'per_person')],
      slotMinutes: 120,
      rules: rules({
        minPartySize: 2,
        maxPartySize: 12,
        minLeadMinutes: 180,
        maxAdvanceDays: 45,
        approval: 'manual',
        freeCancellationHours: 24,
        cancellationNote: 'Free cancellation up to 24 hours before; the advance is refunded within 3 working days.',
        houseRules: ['Minimum spend ₹300 per guest, adjusted in the bill.'],
        bookingNote: 'We confirm requests within 2 hours, 9 am – 9 pm.',
      }),
      payment: { mode: 'upi_prepay', advanceType: 'percent', advancePercentBp: 5_000 },
      dates: [
        { day: 2, approval: 'decline', note: 'Staff training — not taking new bookings' },
        { day: 6, approval: 'instant', note: 'Brunch pop-up — confirmed straight away' },
      ],
    },
    // Online advances through Brew Bros' (test mode) Cashfree account: confirmed once paid.
    out_brb_whitefield: {
      enabled: true,
      type: 'table',
      units: [unit('unt_brb_wf_4', '4-seater', 4, 4, 2, 350, 'per_person'), unit('unt_brb_wf_8', 'Long table (8)', 2, 8, 5, 350, 'per_person')],
      slotMinutes: 120,
      rules: rules({
        minPartySize: 2,
        maxPartySize: 8,
        minLeadMinutes: 120,
        freeCancellationHours: 12,
        cancellationNote: 'Free cancellation up to 12 hours before — the advance goes back to you automatically.',
        houseRules: ['Minimum spend ₹350 per guest, adjusted in the bill.'],
      }),
      payment: { mode: 'online_prepay', advanceType: 'per_person', advanceMinor: 20_000 },
    },
  },
  ptr_strike_zone: {
    out_stz_lower_parel: {
      enabled: true,
      type: 'slot',
      units: [unit('unt_stz_lp_lane', 'Lane', 6, 6, 1, 1_800), unit('unt_stz_lp_vip', 'VIP lane', 1, 8, 2, 3_000)],
      slotMinutes: 60,
      rules: rules({
        maxPartySize: 30,
        minLeadMinutes: 120,
        maxAdvanceDays: 21,
        maxUnitsPerBooking: 4,
        freeCancellationHours: 6,
        houseRules: ['Bowling shoes are compulsory (free at the counter).', 'Up to 6 bowlers per lane, 8 on the VIP lane.'],
      }),
      payment: { mode: 'upi_prepay', advanceType: 'fixed', advanceMinor: 50_000 },
      dates: [{ day: 3, approval: 'decline', note: 'League night — walk-ins only' }],
    },
    out_stz_thane: {
      enabled: false,
      type: 'slot',
      units: [unit('unt_stz_th_lane', 'Lane', 4, 6, 1, 1_500)],
      slotMinutes: 60,
      rules: rules({ maxPartySize: 24, maxUnitsPerBooking: 4, freeCancellationHours: 6 }),
      payment: { mode: 'pay_at_venue' },
    },
  },
  ptr_rooftop_social: {
    out_rts_jubilee: {
      enabled: true,
      type: 'table',
      units: [unit('unt_rts_jh_4', '4-seater', 8, 4, 2, 0), unit('unt_rts_jh_8', 'Lounge (8)', 3, 8, 5, 0)],
      slotMinutes: 120,
      rules: rules({
        minPartySize: 2,
        maxPartySize: 8,
        minLeadMinutes: 120,
        freeCancellationHours: 4,
        houseRules: ['Entry for 21+ only — carry a photo ID.'],
      }),
      payment: { mode: 'pay_at_venue' },
    },
    out_rts_koregaon: {
      enabled: true,
      type: 'day',
      units: [unit('unt_rts_kp_terrace', 'Private terrace', 1, 60, 20, 45_000)],
      slotMinutes: 1440,
      dayCheckIn: '17:00',
      dayCheckOut: '01:00',
      rules: rules({
        minPartySize: 20,
        maxPartySize: 60,
        minLeadMinutes: 2 * 24 * 60,
        maxAdvanceDays: 120,
        approval: 'manual',
        freeCancellationHours: 168,
        cancellationNote: 'Free cancellation up to 7 days before; after that the advance is kept.',
        houseRules: ['Music off by 1 am.', 'Décor and outside caterers by prior approval.'],
      }),
      payment: { mode: 'upi_prepay', advanceType: 'percent', advancePercentBp: 2_500 },
    },
  },
  ptr_reel_house: {
    out_rlh_koramangala: {
      enabled: true,
      type: 'seat',
      units: [unit('unt_rlh_kor_recliner', 'Recliner', 24, 1, 1, 450), unit('unt_rlh_kor_classic', 'Classic', 80, 1, 1, 250)],
      slotMinutes: 180,
      sessions: [
        { days: ['fri', 'sat'], start: '22:30' },
        { days: ['sun'], start: '11:00' },
      ],
      rules: rules({
        maxPartySize: 10,
        minLeadMinutes: 30,
        maxAdvanceDays: 14,
        maxUnitsPerBooking: 10,
        freeCancellationHours: 3,
        houseRules: ['Outside food isn’t allowed.', 'A-rated shows need an 18+ photo ID at entry.'],
        bookingNote: 'Late-night classics every Friday and Saturday; a family matinee on Sunday mornings.',
      }),
      payment: { mode: 'upi_prepay', advanceType: 'full' },
    },
  },
};

const PAYOUT_SEEDS: Record<string, Omit<VenuePayoutDetails, 'updatedAt'>> = {
  ptr_brew_bros: {
    upiId: 'brewbros@okicici',
    payeeName: 'Brew Brothers Hospitality',
    bank: { accountHolder: 'Brew Brothers Hospitality Pvt Ltd', accountNumberLast4: '4821', ifsc: 'ICIC0001234', bankName: 'ICICI Bank' },
    updatedBy: 'brewbros.owner',
  },
  ptr_strike_zone: { upiId: 'strikezone@ybl', payeeName: 'Strike Zone Leisure LLP', updatedBy: 'strikezone.owner' },
  ptr_reel_house: {
    upiId: 'reelhouse@hdfcbank',
    payeeName: 'Reel House Entertainment',
    bank: { accountHolder: 'Reel House Entertainment Ltd', accountNumberLast4: '7310', ifsc: 'HDFC0000123', bankName: 'HDFC Bank' },
    updatedBy: 'reelhouse.owner',
  },
};

/** Online payments accounts already made (the demo's test provider activates them at once). */
const ONLINE_PAYMENT_SEEDS: Record<string, { name: string; email: string; phone: string; daysAgo: number }> = {
  ptr_brew_bros: { name: 'Brew Brothers Hospitality Pvt Ltd', email: 'partnerships@brewbros.example', phone: '9876500001', daysAgo: 12 },
};

/**
 * The account POST online-payments/start makes — active straight away, like
 * the offers service's built-in test provider (Cashfree keeps it pending
 * until the owner's KYC is approved).
 */
export function demoOnlineAccount(account: PartnerAccount, details: { name: string; email: string; phone: string }, at: string): DemoOnlinePayments {
  return {
    status: 'active',
    account: {
      merchantId: `lessgo_${account.handle.replace(/[^A-Za-z0-9_-]/g, '-')}`.slice(0, 40),
      name: details.name,
      email: details.email,
      phone: details.phone,
      siteUrl: publicVenueUrl(account.handle),
      createdAt: at,
      updatedAt: at,
    },
  };
}

function seedSetups(partnerId: string, outlets: readonly PartnerOutlet[], now: number): Record<string, VenueBookingSetup> {
  const today = istDay(now);
  const setups: Record<string, VenueBookingSetup> = {};
  for (const [outletId, { dates, ...fields }] of Object.entries(SETUP_SEEDS[partnerId] ?? {})) {
    if (!outlets.some((outlet) => outlet.id === outletId)) continue;
    setups[outletId] = {
      outletId,
      sessions: [],
      dayCheckIn: '',
      dayCheckOut: '',
      ...structuredClone(fields),
      dateOverrides: (dates ?? []).map((seed) => ({
        date: addDays(today, seed.day),
        closed: 'closed' in seed,
        note: seed.note,
        ...('approval' in seed ? { approval: seed.approval } : {}),
      })),
      updatedAt: hoursAgo(now, 6 * 24),
    };
  }
  return setups;
}

// ── Bookings ────────────────────────────────────────────────────────────────

/** Days from today, or the next given weekday (today counts) plus `weeks` weeks. */
type DaySpec = number | { next: WeekdayKey; weeks?: number };

interface BookingSeed {
  outletId: string;
  unitId: string;
  day: DaySpec;
  start: string;
  partySize: number;
  /** Courts / seats; defaults to 1 (seats: the party size). */
  quantity?: number;
  status: VenueBookingStatus;
  /** Declined on arrival because the outlet or the date declines bookings (status "declined"). */
  autoDeclined?: true;
  /** How it was handled when it came in; defaults to the date's / outlet's setting. */
  approval?: VenueApproval;
  holder: string;
  /** Venues always get the guest's mobile for a booking. */
  phone: string;
  notes?: string;
  /** Advances: defaults to what the status implies. */
  paid?: Extract<VenuePaymentStatus, 'due' | 'submitted' | 'verified' | 'refund_due' | 'refunded'>;
  /** online_prepay: a failed try while it's due, or how the automatic refund went. */
  online?: { lastAttempt?: 'failed' | 'dropped'; refund?: 'pending' | 'success' | 'failed' };
  offer?: { campaignId: string; label: string };
  closedBy?: VenueBookingActor;
  reason?: string;
  bookedHoursAgo: number;
}

const BOOKING_SEEDS: Record<string, BookingSeed[]> = {
  ptr_brew_bros: [
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_4', day: 0, start: '18:30', partySize: 4, status: 'confirmed', holder: 'Ananya R.', phone: '9845012345', notes: 'Birthday — could you bring the cake out at 8?', offer: { campaignId: 'cmp_brew_bros_blr', label: '25% OFF' }, bookedHoursAgo: 30 },
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_2', day: 0, start: '20:00', partySize: 2, status: 'confirmed', holder: 'Kabir S.', phone: '9811045678', bookedHoursAgo: 5 },
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_6', day: 1, start: '12:30', partySize: 6, status: 'confirmed', holder: 'Diya M.', phone: '9900112233', notes: 'Two of us are vegan.', offer: { campaignId: 'cmp_brew_bros_blr', label: '25% OFF' }, bookedHoursAgo: 20 },
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_4', day: 3, start: '18:30', partySize: 3, status: 'confirmed', holder: 'Vihaan T.', phone: '9845098765', bookedHoursAgo: 2 },
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_4', day: -1, start: '20:00', partySize: 4, status: 'completed', holder: 'Myra J.', phone: '9880023456', bookedHoursAgo: 52 },
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_2', day: -2, start: '12:30', partySize: 2, status: 'no_show', holder: 'Aarav G.', phone: '9741234560', bookedHoursAgo: 70 },
    { outletId: 'out_brb_indiranagar', unitId: 'unt_brb_ind_6', day: -3, start: '20:00', partySize: 5, status: 'cancelled', holder: 'Saanvi B.', phone: '9632145870', closedBy: 'guest', reason: 'Plans changed — sorry!', bookedHoursAgo: 120 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_12', day: 0, start: '20:00', partySize: 10, status: 'pending', holder: 'Ira K.', phone: '9886011223', notes: 'Team farewell — could we have the table by the window?', paid: 'submitted', bookedHoursAgo: 3 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_4', day: 1, start: '20:00', partySize: 4, status: 'pending', holder: 'Neel P.', phone: '9945067812', paid: 'due', bookedHoursAgo: 1 },
    // The HSR outlet declines new bookings on day 2 (staff training); these can still be accepted anyway.
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_4', day: 2, start: '20:00', partySize: 3, status: 'declined', autoDeclined: true, holder: 'Ishita N.', phone: '9886543210', notes: 'Anniversary dinner for three.', bookedHoursAgo: 4 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_12', day: 2, start: '18:00', partySize: 8, status: 'declined', autoDeclined: true, holder: 'Rohan V.', phone: '9900887766', bookedHoursAgo: 9 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_4', day: 4, start: '20:00', partySize: 3, status: 'confirmed', holder: 'Reyansh C.', phone: '9620034567', bookedHoursAgo: 26 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_12', day: -1, start: '20:00', partySize: 8, status: 'cancelled', holder: 'Kabir S.', phone: '9811045678', paid: 'refund_due', closedBy: 'partner', reason: 'Kitchen maintenance — we’re sorry for the trouble.', bookedHoursAgo: 96 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_4', day: 8, start: '18:00', partySize: 4, status: 'declined', holder: 'Ananya R.', phone: '9845012345', closedBy: 'partner', reason: 'Fully booked for a private event that evening.', bookedHoursAgo: 10 },
    { outletId: 'out_brb_hsr', unitId: 'unt_brb_hsr_4', day: -6, start: '20:00', partySize: 2, status: 'expired', holder: 'Diya M.', phone: '9900112233', bookedHoursAgo: 170 },
    // Whitefield takes online advances: confirmed when paid, refunded automatically.
    { outletId: 'out_brb_whitefield', unitId: 'unt_brb_wf_4', day: 0, start: '20:00', partySize: 4, status: 'confirmed', holder: 'Tanvi S.', phone: '9845011122', bookedHoursAgo: 26 },
    { outletId: 'out_brb_whitefield', unitId: 'unt_brb_wf_8', day: 1, start: '18:00', partySize: 7, status: 'pending', holder: 'Aditya R.', phone: '9880099887', notes: 'Farewell dinner — can we bring a cake?', bookedHoursAgo: 1 },
    { outletId: 'out_brb_whitefield', unitId: 'unt_brb_wf_4', day: 2, start: '12:00', partySize: 3, status: 'pending', holder: 'Meghna P.', phone: '9900776655', online: { lastAttempt: 'failed' }, bookedHoursAgo: 2 },
    { outletId: 'out_brb_whitefield', unitId: 'unt_brb_wf_4', day: 3, start: '20:00', partySize: 4, status: 'cancelled', holder: 'Karan J.', phone: '9845055443', paid: 'refunded', online: { refund: 'success' }, closedBy: 'guest', reason: 'Our trip got postponed.', bookedHoursAgo: 40 },
    { outletId: 'out_brb_whitefield', unitId: 'unt_brb_wf_8', day: 4, start: '20:00', partySize: 6, status: 'cancelled', holder: 'Sneha L.', phone: '9886677889', paid: 'refund_due', online: { refund: 'failed' }, closedBy: 'partner', reason: 'Closed for a private event that evening.', bookedHoursAgo: 30 },
  ],
  ptr_strike_zone: [
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_lane', day: 0, start: '18:00', quantity: 2, partySize: 10, status: 'confirmed', holder: 'Rohit V.', phone: '9820045678', bookedHoursAgo: 28 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_vip', day: 0, start: '21:00', partySize: 6, status: 'pending', holder: 'Meher D.', phone: '9820012345', notes: 'Office team night — can we order food to the lane?', paid: 'submitted', bookedHoursAgo: 2 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_lane', day: 1, start: '16:00', partySize: 4, status: 'pending', holder: 'Arjun K.', phone: '9819023456', paid: 'due', bookedHoursAgo: 1 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_lane', day: 4, start: '19:00', quantity: 3, partySize: 14, status: 'confirmed', holder: 'Kunal M.', phone: '9867012345', offer: { campaignId: 'cmp_strike_zone_mmr', label: '₹400 OFF' }, bookedHoursAgo: 12 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_lane', day: 2, start: '20:00', partySize: 4, status: 'cancelled', holder: 'Tara N.', phone: '9930012345', paid: 'refunded', closedBy: 'guest', reason: 'Can’t make it this week.', bookedHoursAgo: 30 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_lane', day: -1, start: '19:00', partySize: 5, status: 'completed', holder: 'Zoya A.', phone: '9769012345', bookedHoursAgo: 40 },
    // Day 3 declines new bookings (league night). The VIP lane was booked before that,
    // so accepting the declined VIP request fails with slot_unavailable; the lane one works.
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_vip', day: 3, start: '19:00', partySize: 7, status: 'confirmed', approval: 'instant', holder: 'Farhan Q.', phone: '9821098765', bookedHoursAgo: 60 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_vip', day: 3, start: '19:00', partySize: 6, status: 'declined', autoDeclined: true, holder: 'Siddhant R.', phone: '9833012345', bookedHoursAgo: 5 },
    { outletId: 'out_stz_lower_parel', unitId: 'unt_stz_lp_lane', day: 3, start: '18:00', partySize: 5, status: 'declined', autoDeclined: true, holder: 'Nisha K.', phone: '9892012345', notes: 'First time bowling for two of us!', bookedHoursAgo: 3 },
  ],
  ptr_rooftop_social: [
    { outletId: 'out_rts_jubilee', unitId: 'unt_rts_jh_4', day: { next: 'fri' }, start: '20:00', partySize: 4, status: 'confirmed', holder: 'Nikita R.', phone: '9849056789', bookedHoursAgo: 8 },
    { outletId: 'out_rts_jubilee', unitId: 'unt_rts_jh_8', day: { next: 'sat' }, start: '22:00', partySize: 7, status: 'confirmed', holder: 'Sameer H.', phone: '9849012345', bookedHoursAgo: 22 },
    { outletId: 'out_rts_koregaon', unitId: 'unt_rts_kp_terrace', day: { next: 'sat', weeks: 1 }, start: '17:00', partySize: 45, status: 'pending', holder: 'Ishaan M.', phone: '9850012345', notes: 'Engagement party — we’d like a small stage for a band.', paid: 'due', bookedHoursAgo: 6 },
  ],
  ptr_reel_house: [
    { outletId: 'out_rlh_koramangala', unitId: 'unt_rlh_kor_recliner', day: { next: 'fri' }, start: '22:30', partySize: 4, status: 'confirmed', holder: 'Arnav S.', phone: '9845067890', bookedHoursAgo: 20 },
    { outletId: 'out_rlh_koramangala', unitId: 'unt_rlh_kor_classic', day: { next: 'sat' }, start: '22:30', partySize: 6, status: 'pending', holder: 'Pooja L.', phone: '9886076543', paid: 'submitted', bookedHoursAgo: 3 },
    { outletId: 'out_rlh_koramangala', unitId: 'unt_rlh_kor_classic', day: { next: 'sun' }, start: '11:00', partySize: 5, status: 'confirmed', holder: 'Rahul D.', phone: '9812345670', notes: 'One of us uses a wheelchair.', bookedHoursAgo: 30 },
    { outletId: 'out_rlh_koramangala', unitId: 'unt_rlh_kor_recliner', day: { next: 'sun', weeks: 1 }, start: '11:00', partySize: 2, status: 'pending', holder: 'Meera P.', phone: '9900543210', paid: 'due', bookedHoursAgo: 1 },
    { outletId: 'out_rlh_koramangala', unitId: 'unt_rlh_kor_classic', day: { next: 'sat', weeks: -1 }, start: '22:30', partySize: 3, status: 'completed', holder: 'Varun K.', phone: '9740012345', bookedHoursAgo: 200 },
  ],
};

function dayOf(spec: DaySpec, today: string): string {
  if (typeof spec === 'number') return addDays(today, spec);
  const order: readonly WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const ahead = (order.indexOf(spec.next) - order.indexOf(weekdayOf(today)) + 7) % 7;
  return addDays(today, ahead + 7 * (spec.weeks ?? 0));
}

/** Estimated full price: per unit × units, or per guest × guests. */
export function bookingTotalMinor(unitPrice: Pick<VenueBookingUnit, 'priceMinor' | 'priceBasis'>, quantity: number, partySize: number): number {
  return unitPrice.priceMinor * (unitPrice.priceBasis === 'per_person' ? partySize : quantity);
}

/** Advances (UPI or online): what's paid ahead of the visit. */
export function advanceMinorFor(payment: VenuePaymentSetup, totalMinor: number, partySize: number): number {
  if (!isAdvanceMode(payment.mode)) return 0;
  switch (payment.advanceType) {
    case 'fixed':
      return payment.advanceMinor ?? 0;
    case 'per_person':
      return (payment.advanceMinor ?? 0) * partySize;
    case 'percent':
      return Math.round((totalMinor * (payment.advancePercentBp ?? 0)) / 10_000);
    default:
      return totalMinor;
  }
}

/** When a booking on `date` that starts at `startMinutes` ends. */
export function bookingEnd(setup: Pick<VenueBookingSetup, 'type' | 'slotMinutes' | 'dayCheckIn' | 'dayCheckOut'>, date: string, startMinutes: number): string {
  if (setup.type !== 'day') return istInstant(date, startMinutes + setup.slotMinutes);
  const checkOut = clockMinutes(setup.dayCheckOut) ?? 1440;
  return istInstant(date, checkOut > startMinutes ? checkOut : checkOut + 1440);
}

/** The offers service's reasons for bookings it closes itself. */
export const AUTO_DECLINED_REASON = 'The venue isn’t taking bookings right now.';
const EXPIRED_REASON = 'Its time passed before it was confirmed.';

function defaultPaid(status: VenueBookingStatus): VenuePaymentStatus {
  if (status === 'pending') return 'due';
  if (status === 'confirmed' || status === 'completed' || status === 'no_show') return 'verified';
  return 'not_required';
}

function buildBooking(
  partnerId: string,
  index: number,
  seed: BookingSeed,
  setup: VenueBookingSetup,
  outlet: PartnerOutlet,
  today: string,
  now: number,
): DemoVenueBooking | null {
  const bookedUnit = setup.units.find((candidate) => candidate.id === seed.unitId);
  const startMinutes = clockMinutes(seed.start);
  if (!bookedUnit || startMinutes === null) return null;
  const date = dayOf(seed.day, today);
  const startsAt = istInstant(date, startMinutes);
  const start = Date.parse(startsAt);
  const endsAt = bookingEnd(setup, date, startMinutes);
  const approval: VenueApproval =
    seed.approval ?? (seed.autoDeclined ? 'decline' : setup.dateOverrides.find((override) => override.date === date)?.approval ?? setup.rules.approval);
  const quantity = seed.quantity ?? (setup.type === 'seat' ? seed.partySize : 1);
  const totalMinor = bookingTotalMinor(bookedUnit, quantity, seed.partySize);
  const advanceMinor = advanceMinorFor(setup.payment, totalMinor, seed.partySize);
  const online = setup.payment.mode === 'online_prepay';
  // Declined on arrival: nothing is owed unless the partner accepts it anyway.
  const paymentStatus: VenuePaymentStatus =
    isAdvanceMode(setup.payment.mode) && !seed.autoDeclined ? (seed.paid ?? defaultPaid(seed.status)) : 'not_required';
  const created = Math.min(now - seed.bookedHoursAgo * HOUR_MS, start - 2 * HOUR_MS);
  const paidAt = created + 0.3 * HOUR_MS;
  const key = `${partnerId}:${index}`;
  const confirmed = seed.status === 'confirmed' || seed.status === 'completed' || seed.status === 'no_show';
  // An online advance confirms an instant booking the moment it's paid.
  const confirmedAt = confirmed
    ? online && approval !== 'manual'
      ? paidAt
      : created + (approval === 'manual' ? 1.5 : 0.4) * HOUR_MS
    : undefined;
  const closedAt: Partial<Record<VenueBookingStatus, number>> = {
    completed: start + 10 * 60_000,
    no_show: start + 45 * 60_000,
    cancelled: Math.min(now, start - HOUR_MS, created + 20 * HOUR_MS),
    declined: seed.autoDeclined ? created : created + HOUR_MS,
    // Pending bookings close by themselves only once their slot is over.
    expired: Date.parse(endsAt),
  };
  const closed = closedAt[seed.status];
  const closedBy: VenueBookingActor | undefined =
    closed === undefined
      ? undefined
      : seed.status === 'expired' || seed.autoDeclined
        ? 'system'
        : (seed.closedBy ?? 'partner');
  const iso = (at: number) => new Date(at).toISOString();
  const paid = ['submitted', 'verified', 'refund_due', 'refunded'].includes(paymentStatus);
  const verified = ['verified', 'refund_due', 'refunded'].includes(paymentStatus);
  // Online refunds start when the booking ends and settle within minutes.
  const refundSettled = closed !== undefined && online && seed.online?.refund ? closed + 10 * 60_000 : undefined;
  const onlinePayment: VenueOnlinePayment = {
    ...(seed.online?.lastAttempt && !paid ? { lastAttempt: seed.online.lastAttempt } : {}),
    ...(paid ? { paidAt: iso(paidAt) } : {}),
    ...(seed.online?.refund && closed !== undefined && refundSettled !== undefined
      ? { refund: { status: seed.online.refund, amountMinor: advanceMinor, requestedAt: iso(closed), updatedAt: iso(refundSettled) } }
      : {}),
  };
  const latest = Math.max(created, confirmedAt ?? 0, closed ?? 0, paid ? paidAt : 0, refundSettled ?? 0);
  return {
    id: `vbk_demo_${partnerId.replace(/^ptr_/, '')}_${index}`,
    ref: bookingRef(key),
    status: seed.status,
    type: setup.type,
    outletId: outlet.id,
    outletName: outlet.name,
    unitId: bookedUnit.id,
    unitName: bookedUnit.name,
    quantity,
    partySize: seed.partySize,
    date,
    startsAt,
    endsAt,
    approval,
    notes: seed.notes ?? '',
    payment: {
      mode: setup.payment.mode,
      status: paymentStatus,
      totalMinor,
      advanceMinor,
      balanceMinor: Math.max(0, totalMinor - advanceMinor),
      ...(paid && !online ? { upiRef: utr(key), submittedAt: iso(paidAt) } : {}),
      // The gateway verifies an online advance as it's paid; UPI ones wait for the partner.
      ...(verified ? { verifiedAt: iso(online ? paidAt : paidAt + 0.5 * HOUR_MS) } : {}),
      ...(paymentStatus === 'refunded' ? { refundedAt: iso(refundSettled ?? (closed ?? now) + 2 * HOUR_MS) } : {}),
      ...(online && paymentStatus !== 'not_required' && Object.keys(onlinePayment).length > 0 ? { online: onlinePayment } : {}),
    },
    ...(seed.offer ? { offer: { voucherId: `vch_demo_venue_${index}`, ...seed.offer } } : {}),
    ...(seed.status === 'pending' ? { holdExpiresAt: endsAt } : {}),
    ...(seed.autoDeclined ? { autoDeclined: true } : {}),
    createdAt: iso(created),
    updatedAt: iso(latest),
    ...(confirmedAt !== undefined ? { confirmedAt: iso(confirmedAt) } : {}),
    ...(closed !== undefined ? { closedAt: iso(closed), closedBy } : {}),
    ...(seed.reason || closedBy === 'system'
      ? { statusReason: seed.reason ?? (seed.autoDeclined ? AUTO_DECLINED_REASON : EXPIRED_REASON) }
      : {}),
    holderDisplayName: seed.holder,
    holderPhone: seed.phone,
  };
}

/** Today's demo bookings for the partner's current setups (seeds for removed outlets or units are skipped). */
export function seedVenueBookings(
  partnerId: string,
  setups: Record<string, VenueBookingSetup>,
  outlets: readonly PartnerOutlet[],
  now: number,
): DemoVenueBooking[] {
  const today = istDay(now);
  const bookings = (BOOKING_SEEDS[partnerId] ?? [])
    .map((seed, index) => {
      const setup = setups[seed.outletId];
      const outlet = outlets.find((candidate) => candidate.id === seed.outletId);
      return setup && outlet ? buildBooking(partnerId, index, seed, setup, outlet, today, now) : null;
    })
    .filter((booking): booking is DemoVenueBooking => booking !== null)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  expireLapsedBookings(bookings, now);
  return bookings;
}

// ── Queries ─────────────────────────────────────────────────────────────────

interface QuerySeed {
  holder: string;
  topic: VenueQueryTopic;
  subject: string;
  status: VenueQueryStatus;
  unread: boolean;
  outletId?: string;
  /** Days from today. */
  preferredDay?: number;
  partySize?: number;
  /** [from, text, hours ago]. */
  messages: ['guest' | 'partner', string, number][];
}

/** Groups ask from a live Partner page, so only partners with a seeded page have questions. */
const QUERY_SEEDS: Record<string, QuerySeed[]> = {
  ptr_brew_bros: [
    {
      holder: 'Ira K.',
      topic: 'packages',
      subject: 'Birthday brunch for 14',
      status: 'open',
      unread: true,
      outletId: 'out_brb_hsr',
      preferredDay: 9,
      partySize: 14,
      messages: [['guest', 'Hi! I’m planning a surprise birthday brunch for 14 people. Do you have a set menu, and can we decorate the community table a little?', 2]],
    },
    {
      holder: 'Myra J.',
      topic: 'pricing',
      subject: 'Breakfast for a team of 25',
      status: 'open',
      unread: true,
      preferredDay: 14,
      partySize: 25,
      messages: [['guest', 'We’d like to host our team breakfast (25 people) at whichever outlet can fit us. What would it cost per head with coffee?', 5]],
    },
    {
      holder: 'Saanvi B.',
      topic: 'booking',
      subject: 'Moving tonight’s table to 8 pm',
      status: 'open',
      unread: false,
      outletId: 'out_brb_indiranagar',
      preferredDay: 0,
      partySize: 4,
      messages: [['guest', 'Could we move our 7 pm table tonight to 8 pm? Same group of four.', 0.5]],
    },
    {
      holder: 'Neel P.',
      topic: 'availability',
      subject: 'Patio seating on Friday?',
      status: 'answered',
      unread: false,
      outletId: 'out_brb_indiranagar',
      preferredDay: 4,
      partySize: 6,
      messages: [
        ['guest', 'Is the patio open on Friday evening? We’re six and one of us is bringing a dog.', 27],
        ['partner', 'Yes! The patio seats up to 8 and dogs are welcome. Book a 6-seater in the app and add “patio” in the notes — we’ll keep it for you.', 22],
      ],
    },
    {
      holder: 'Aarav G.',
      topic: 'other',
      subject: 'Can we bring our own cake?',
      status: 'closed',
      unread: false,
      outletId: 'out_brb_indiranagar',
      messages: [
        ['guest', 'Can we bring a cake from outside for a birthday?', 100],
        ['partner', 'Of course — we’ll keep it chilled and bring it out with candles. No cutting charge.', 98],
        ['guest', 'Amazing, thank you!', 97],
      ],
    },
  ],
  ptr_strike_zone: [
    {
      holder: 'Kunal M.',
      topic: 'packages',
      subject: 'Team bowling night for 30',
      status: 'open',
      unread: true,
      outletId: 'out_stz_lower_parel',
      preferredDay: 10,
      partySize: 30,
      messages: [['guest', 'Looking at a Friday team night for about 30 people — lanes for two hours plus food. Do you have a package?', 4]],
    },
    {
      holder: 'Tara N.',
      topic: 'pricing',
      subject: 'Student pricing on weekdays?',
      status: 'answered',
      unread: false,
      outletId: 'out_stz_thane',
      messages: [
        ['guest', 'Do you have student pricing on weekday afternoons?', 50],
        ['partner', 'Yes — ₹250 off a lane on weekdays before 5 pm with a valid college ID.', 47],
      ],
    },
  ],
  ptr_rooftop_social: [
    {
      holder: 'Ishaan M.',
      topic: 'packages',
      subject: 'Engagement party on the terrace (45 guests)',
      status: 'open',
      unread: true,
      outletId: 'out_rts_koregaon',
      preferredDay: 12,
      partySize: 45,
      messages: [['guest', 'We’ve requested the private terrace for our engagement party. Can we bring our own band, and is décor allowed?', 6]],
    },
    {
      holder: 'Nikita R.',
      topic: 'availability',
      subject: 'Who’s playing tonight?',
      status: 'answered',
      unread: false,
      outletId: 'out_rts_jubilee',
      messages: [
        ['guest', 'Who’s playing tonight at Jubilee Hills?', 9],
        ['partner', 'The Monsoon Collective — an acoustic set from 8:30 pm. See you there!', 8],
      ],
    },
  ],
  ptr_reel_house: [
    {
      holder: 'Kavya S.',
      topic: 'packages',
      subject: 'Private screening for a birthday',
      status: 'open',
      unread: true,
      outletId: 'out_rlh_koramangala',
      preferredDay: 6,
      partySize: 40,
      messages: [['guest', 'Can we book a whole screen for a private birthday screening (about 40 people) on a weekday evening?', 12]],
    },
    {
      holder: 'Rahul D.',
      topic: 'booking',
      subject: 'Wheelchair seating for the Sunday matinee',
      status: 'answered',
      unread: false,
      outletId: 'out_rlh_koramangala',
      partySize: 5,
      messages: [
        ['guest', 'One of us uses a wheelchair — can we all sit together on Sunday?', 30],
        ['partner', 'Absolutely. Row A has two wheelchair spaces next to the classic seats; we’ll hold them for your booking.', 28],
      ],
    },
  ],
};

function seedQueries(partnerId: string, outlets: readonly PartnerOutlet[], now: number): PartnerVenueQuery[] {
  const today = istDay(now);
  const key = partnerId.replace(/^ptr_/, '');
  return (QUERY_SEEDS[partnerId] ?? [])
    .map((seed, index) => {
      const outlet = seed.outletId ? outlets.find((candidate) => candidate.id === seed.outletId) : undefined;
      const messages = seed.messages.map(([from, text, ago], position) => ({
        id: `vqm_demo_${key}_${index}_${position}`,
        from,
        text,
        at: hoursAgo(now, ago),
      }));
      return {
        id: `vqy_demo_${key}_${index}`,
        partnerId,
        ...(outlet ? { outletId: outlet.id, outletName: outlet.name } : {}),
        topic: seed.topic,
        subject: seed.subject,
        status: seed.status,
        ...(seed.preferredDay !== undefined ? { preferredDate: addDays(today, seed.preferredDay) } : {}),
        ...(seed.partySize !== undefined ? { partySize: seed.partySize } : {}),
        messages,
        unread: seed.unread,
        createdAt: messages[0].at,
        lastMessageAt: messages[messages.length - 1].at,
        holderDisplayName: seed.holder,
      };
    })
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

/**
 * The partner's demo page and bookings, seeded on first use; bookings are
 * re-made each IST day and pending ones close once their slot is over.
 * `changed` says the caller should save the store. Shared by the portal
 * (partnerApi.ts) and Admin → Partners (adminPartnersApi.ts).
 */
export function demoVenueRecordFor(state: DemoState, account: PartnerAccount, now: number): { record: DemoVenueRecord; changed: boolean } {
  // Removed outlets take no bookings, so the day's demo bookings skip them.
  const outlets = state.outlets.filter((outlet) => outlet.partnerId === account.id && outlet.status !== 'removed');
  const venues = (state.venues ??= {});
  let record = venues[account.id];
  let changed = false;
  if (!record) {
    record = seedVenueRecord(account, outlets, now);
    venues[account.id] = record;
    changed = true;
  } else if (record.bookingsDay !== istDay(now)) {
    record.bookings = seedVenueBookings(account.id, record.setups, outlets, now);
    record.bookingsDay = istDay(now);
    changed = true;
  } else {
    const expired = expireLapsedBookings(record.bookings, now);
    changed = settleDemoRefunds(record.bookings, now) || expired;
  }
  // The page's DP is always the account's brand logo.
  if (account.logoUrl) record.profile.logoUrl = account.logoUrl;
  else delete record.profile.logoUrl;
  return { record, changed };
}

/** A partner's demo page, setups, payment details, bookings and queries. */
export function seedVenueRecord(account: PartnerAccount, outlets: readonly PartnerOutlet[], now: number): DemoVenueRecord {
  const profile = { ...blankVenueProfile(account), ...PROFILE_SEEDS[account.id]?.(now) };
  const setups = seedSetups(account.id, outlets, now);
  const payout = PAYOUT_SEEDS[account.id];
  const online = ONLINE_PAYMENT_SEEDS[account.id];
  return {
    profile,
    setups,
    payout: payout ? { ...structuredClone(payout), updatedAt: hoursAgo(now, 30 * 24) } : null,
    bookings: seedVenueBookings(account.id, setups, outlets, now),
    bookingsDay: istDay(now),
    queries: seedQueries(account.id, outlets, now),
    ...(online ? { onlinePayments: demoOnlineAccount(account, online, hoursAgo(now, online.daysAgo * 24)) } : {}),
  };
}

// ── What the offers service works out ───────────────────────────────────────

/** Districts of the active outlets, then the page's extra districts. */
export function demoRegions(outlets: readonly PartnerOutlet[], extraDistrictIds: readonly string[]): VenueRegion[] {
  const counts = new Map<string, number>();
  for (const outlet of outlets) {
    if (outlet.status === 'active') counts.set(outlet.districtId, (counts.get(outlet.districtId) ?? 0) + 1);
  }
  for (const districtId of extraDistrictIds) if (!counts.has(districtId)) counts.set(districtId, 0);
  return [...counts.entries()]
    .map(([districtId, count]) => ({
      districtId,
      name: districtName(districtId),
      stateCode: stateCodeOfDistrict(districtId),
      outlets: count,
    }))
    .sort((a, b) => b.outlets - a.outlets || a.name.localeCompare(b.name));
}

export function demoCompleteness(profile: VenueProfile, account: PartnerAccount, activeOutlets: number): VenueCompleteness {
  const inStore = account.channels.includes('in_store');
  const { phone, whatsapp, email, website, instagram } = profile.contacts;
  const missing: VenueCompleteness['missing'] = [];
  if (!profile.venueType) missing.push('venue_type');
  if (!profile.coverUrl) missing.push('cover');
  if (!profile.about.trim()) missing.push('about');
  if (![phone, whatsapp, email, website, instagram].some(Boolean)) missing.push('contact');
  if (inStore && !hasAnyHours(profile.workingHours)) missing.push('hours');
  if (inStore && activeOutlets === 0) missing.push('outlet');
  const suggestions: VenueCompleteness['suggestions'] = [];
  if (!profile.logoUrl) suggestions.push('logo');
  if (profile.galleryUrls.length === 0) suggestions.push('gallery');
  if (profile.brochures.length === 0) suggestions.push('brochure');
  if (!profile.tagline.trim()) suggestions.push('tagline');
  return { ready: missing.length === 0, missing, suggestions };
}

/** Why guests can't book the outlet right now (empty = bookable). */
export function demoSetupProblems(
  outlet: PartnerOutlet,
  setup: VenueBookingSetup | null,
  profile: VenueProfile,
  payout: VenuePayoutDetails | null,
  hiddenByLessgo = false,
  hasOnlinePayments = false,
): string[] {
  if (!setup) return ['Bookings aren’t set up for this outlet yet.'];
  const problems: string[] = [];
  if (hiddenByLessgo) problems.push('Lessgo has hidden your Partner page from the app.');
  if (!setup.enabled) problems.push('Bookings are switched off.');
  if (outlet.status !== 'active') problems.push('The outlet is paused.');
  if (!profile.published) problems.push('Your Partner page isn’t published.');
  if (setup.units.length === 0) problems.push('Add something guests can book.');
  if ((setup.type === 'slot' || setup.type === 'table') && !hasAnyHours(profile.workingHours)) {
    problems.push('Add working hours to your Partner page — slots are made from them.');
  }
  if (setup.type === 'seat' && setup.sessions.length === 0) problems.push('Add at least one weekly session.');
  if (setup.payment.mode === 'upi_prepay' && !payout?.upiId) {
    problems.push('Advances need a UPI ID — the account owner adds it under Payment details.');
  }
  if (setup.payment.mode === 'online_prepay' && !hasOnlinePayments) {
    problems.push('Finish setting up online payments under Payment details to take online advances.');
  }
  return problems;
}

const LIVE_STATUSES: readonly VenueBookingStatus[] = ['pending', 'confirmed'];

/** Payment status once a booking ends without the visit (money received is owed back). */
export function paymentAfterEnd(status: VenuePaymentStatus): VenuePaymentStatus {
  if (status === 'submitted' || status === 'verified') return 'refund_due';
  if (status === 'due') return 'not_required';
  return status;
}

/** How long the demo's automatic online refunds stay "in progress". */
const DEMO_REFUND_SETTLE_MS = 60_000;

/**
 * An online advance owed back is refunded automatically (the offers service
 * asks Cashfree at once); the demo's refunds settle a minute later.
 */
export function startDemoRefund(booking: DemoVenueBooking, at: string): void {
  const { payment } = booking;
  if (payment.mode !== 'online_prepay' || payment.status !== 'refund_due') return;
  payment.online = {
    ...payment.online,
    refund: { status: 'pending', amountMinor: payment.advanceMinor, requestedAt: at, updatedAt: at },
  };
}

/** Pending demo refunds older than a minute go through. Returns whether any changed. */
export function settleDemoRefunds(bookings: DemoVenueBooking[], now: number): boolean {
  let changed = false;
  for (const booking of bookings) {
    const { payment } = booking;
    const refund = payment.online?.refund;
    if (payment.status !== 'refund_due' || refund?.status !== 'pending') continue;
    const settled = Date.parse(refund.requestedAt) + DEMO_REFUND_SETTLE_MS;
    if (settled > now) continue;
    const at = new Date(settled).toISOString();
    refund.status = 'success';
    refund.updatedAt = at;
    payment.status = 'refunded';
    payment.refundedAt = at;
    booking.updatedAt = at;
    changed = true;
  }
  return changed;
}

/**
 * The partner declines (pending) or cancels (confirmed) a booking: money the
 * guest sent is owed back — an online advance refunds itself.
 */
export function partnerCloseDemoBooking(booking: DemoVenueBooking, status: 'declined' | 'cancelled', reason: string, at: string): void {
  booking.status = status;
  booking.closedAt = at;
  booking.closedBy = 'partner';
  booking.statusReason = reason;
  booking.updatedAt = at;
  delete booking.holdExpiresAt;
  booking.payment.status = paymentAfterEnd(booking.payment.status);
  startDemoRefund(booking, at);
}

/** Active bookings that haven't ended yet (what moving or removing an outlet affects). */
export function upcomingDemoBookings(bookings: readonly DemoVenueBooking[], outletId: string, now: number): DemoVenueBooking[] {
  return bookings.filter(
    (booking) => booking.outletId === outletId && LIVE_STATUSES.includes(booking.status) && Date.parse(booking.endsAt) > now,
  );
}

/**
 * Pending bookings have no time limit; like the offers service's expiry job,
 * close those whose slot is over. Returns whether any changed.
 */
export function expireLapsedBookings(bookings: DemoVenueBooking[], now: number): boolean {
  let changed = false;
  for (const booking of bookings) {
    if (booking.status !== 'pending' || Date.parse(booking.endsAt) > now) continue;
    booking.status = 'expired';
    booking.payment.status = paymentAfterEnd(booking.payment.status);
    startDemoRefund(booking, booking.endsAt);
    booking.closedAt = booking.endsAt;
    booking.closedBy = 'system';
    booking.statusReason = EXPIRED_REASON;
    booking.updatedAt = booking.endsAt;
    delete booking.holdExpiresAt;
    changed = true;
  }
  return changed;
}

/** The booking's unit still has room at its start time, not counting the booking itself. */
export function slotHasRoom(bookings: readonly DemoVenueBooking[], setup: VenueBookingSetup | undefined, booking: DemoVenueBooking): boolean {
  const bookedUnit = setup?.units.find((candidate) => candidate.id === booking.unitId);
  if (!bookedUnit) return false;
  const used = bookings
    .filter(
      (other) =>
        other.id !== booking.id &&
        other.unitId === booking.unitId &&
        other.startsAt === booking.startsAt &&
        LIVE_STATUSES.includes(other.status),
    )
    .reduce((sum, other) => sum + other.quantity, 0);
  return used + booking.quantity <= bookedUnit.count;
}

type GridSetup = Pick<VenueBookingSetup, 'type' | 'units' | 'slotMinutes' | 'sessions' | 'dayCheckIn'>;

/**
 * Minutes after midnight that bookings can start on `date`: slots inside the
 * working hours (slot / table; a late-night interval runs past 1440), session
 * starts (seat) or the check-in (day).
 */
function slotStarts(setup: Omit<GridSetup, 'units'>, hours: WorkingHours, date: string): number[] {
  const weekday = weekdayOf(date);
  const starts: number[] = [];
  if (setup.type === 'seat') {
    for (const session of setup.sessions) {
      const start = clockMinutes(session.start);
      if (session.days.includes(weekday) && start !== null) starts.push(start);
    }
  } else if (setup.type === 'day') {
    // Halls without working hours can be booked any day.
    if (!hasAnyHours(hours) || (hours[weekday] ?? []).length > 0) starts.push(clockMinutes(setup.dayCheckIn) ?? 0);
  } else {
    for (const interval of hours[weekday] ?? []) {
      const open = clockMinutes(interval.open);
      const closeAt = clockMinutes(interval.close);
      if (open === null || closeAt === null) continue;
      const close = closeAt <= open ? closeAt + 1440 : closeAt;
      for (let start = open; start + setup.slotMinutes <= close; start += setup.slotMinutes) starts.push(start);
    }
  }
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** The booking's type, unit and start time still exist in `setup` with `hours`. */
export function fitsGrid(booking: DemoVenueBooking, setup: GridSetup, hours: WorkingHours): boolean {
  if (booking.type !== setup.type || !setup.units.some((bookedUnit) => bookedUnit.id === booking.unitId)) return false;
  const minute = Math.round((Date.parse(booking.startsAt) - Date.parse(istInstant(booking.date, 0))) / 60_000);
  return (
    slotStarts(setup, hours, booking.date).includes(minute) ||
    slotStarts(setup, hours, addDays(booking.date, -1)).includes(minute + 1440)
  );
}

/**
 * Active upcoming bookings at the outlet that fit the grid before a change
 * but not after it (hours, slot length, type, sessions, removed units) — the
 * offers service refuses such a change with 409 bookings_exist. Renamed units
 * keep their id, so they still fit.
 */
export function bookingsMovedOffGrid(
  bookings: readonly DemoVenueBooking[],
  outletId: string,
  before: { setup: GridSetup; hours: WorkingHours },
  after: { setup: GridSetup; hours: WorkingHours },
  now: number,
): DemoVenueBooking[] {
  return bookings.filter(
    (booking) =>
      booking.outletId === outletId &&
      LIVE_STATUSES.includes(booking.status) &&
      Date.parse(booking.startsAt) > now &&
      fitsGrid(booking, before.setup, before.hours) &&
      !fitsGrid(booking, after.setup, after.hours),
  );
}

/** What a partner login can do with the booking now. */
export function demoBookingActions(
  booking: Pick<PartnerVenueBooking, 'status' | 'payment' | 'date' | 'startsAt' | 'endsAt' | 'autoDeclined'>,
  now: number,
): PartnerBookingAction[] {
  const actions: PartnerBookingAction[] = [];
  const { payment } = booking;
  // Online advances are verified by the payment gateway, not by hand.
  const verifiable = payment.mode === 'upi_prepay' && (payment.status === 'due' || payment.status === 'submitted');
  const ended = now >= Date.parse(booking.endsAt);
  if (booking.status === 'pending') {
    actions.push('confirm', 'decline');
    if (verifiable) actions.push('verify_payment');
  } else if (booking.status === 'confirmed') {
    if (verifiable) actions.push('verify_payment');
    if (now >= Date.parse(istInstant(booking.date, 0))) actions.push('check_in');
    if (now >= Date.parse(booking.startsAt)) actions.push('no_show');
    if (!ended) actions.push('cancel');
  } else if (booking.status === 'declined' && booking.autoDeclined && !ended) {
    // Offered while the slot is upcoming; whether it's still free is checked on accept.
    actions.push('accept');
  }
  // Online refunds are automatic; the partner steps in only when one failed.
  if (payment.status === 'refund_due' && (payment.mode !== 'online_prepay' || payment.online?.refund?.status === 'failed')) {
    actions.push('mark_refunded');
  }
  return actions;
}

/** What guests could book at the outlet on `date` (the partner's preview of the app). */
export function demoAvailability(options: {
  outletId: string;
  date: string;
  setup: VenueBookingSetup | null;
  hours: WorkingHours;
  bookings: readonly DemoVenueBooking[];
  now: number;
}): VenueAvailability {
  const { outletId, date, setup, hours, bookings, now } = options;
  const today = istDay(now);
  const override = setup?.dateOverrides.find((candidate) => candidate.date === date);
  // The date's own setting, else the outlet's.
  const approval: VenueApproval = override?.approval ?? setup?.rules.approval ?? 'manual';
  const closed = (
    type: VenueAvailability['type'],
    closedReason: NonNullable<VenueAvailability['closedReason']>,
    note?: string,
  ): VenueAvailability => ({
    outletId,
    date,
    type,
    approval,
    open: false,
    closedReason,
    ...(note ? { note } : {}),
    options: [],
  });
  if (!setup) return closed('table', 'not_configured');
  if (!setup.enabled) return closed(setup.type, 'bookings_off');
  if (date < today) return closed(setup.type, 'past');
  if (date > addDays(today, setup.rules.maxAdvanceDays)) return closed(setup.type, 'too_far');
  if (override?.closed) return closed(setup.type, 'date_closed', override.note);

  const starts = slotStarts(setup, hours, date);
  if (starts.length === 0) return closed(setup.type, 'closed_day', override?.note);

  const earliest = now + setup.rules.minLeadMinutes * 60_000;
  const bookable = starts.filter((start) => Date.parse(istInstant(date, start)) >= earliest);
  if (bookable.length === 0) return closed(setup.type, 'too_soon', override?.note);

  const slots: VenueAvailabilityOption[] = bookable.flatMap((start) => {
    const startsAt = istInstant(date, start);
    return setup.units.map((bookedUnit) => {
      const used = bookings
        .filter((booking) => booking.unitId === bookedUnit.id && booking.startsAt === startsAt && LIVE_STATUSES.includes(booking.status))
        .reduce((sum, booking) => sum + booking.quantity, 0);
      return {
        unitId: bookedUnit.id,
        unitName: bookedUnit.name,
        startsAt,
        endsAt: bookingEnd(setup, date, start),
        available: Math.max(0, bookedUnit.count - used),
        count: bookedUnit.count,
        capacity: bookedUnit.capacity,
        minParty: bookedUnit.minParty,
        priceMinor: bookedUnit.priceMinor,
        priceBasis: bookedUnit.priceBasis,
      };
    });
  });
  const open = slots.some((slot) => slot.available > 0);
  return {
    outletId,
    date,
    type: setup.type,
    approval,
    open,
    ...(open ? {} : { closedReason: 'fully_booked' as const }),
    ...(override?.note ? { note: override.note } : {}),
    options: slots,
  };
}
