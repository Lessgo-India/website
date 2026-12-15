/**
 * Partner venues ("Partner page") and Lessgo-hosted venue bookings — the
 * portal's API contracts (camelCase JSON), re-exported from types.ts.
 *
 * Mirrors the portal, admin-console and public-page shapes of
 * backend-offers-service src/common/types.venues.ts (the app-only directory
 * shapes stay there and in lessgo-react-native types/venues.ts) — keep the
 * names and fields in sync.
 *
 * A venue is a partner OUTLET; the Partner page is the brand-level profile.
 * Venues are in India: days are IST calendar days ("YYYY-MM-DD"), times of day
 * are IST "HH:MM" (24 h), instants are ISO strings, money is integer paise
 * (`…Minor`) and percentages basis points (`…Bp`).
 *
 * Unlike `api_booking` (bookings through the partner's OWN booking API), these
 * bookings are run by Lessgo: the partner configures what can be booked and
 * Lessgo holds capacity, confirms and tracks payment.
 */
import type { PartnerOutlet } from './types';

// ── Partner page ────────────────────────────────────────────────────────────

export type VenueType =
  | 'cafe'
  | 'restaurant'
  | 'bar_pub'
  | 'club_lounge'
  | 'rooftop'
  | 'gaming_arcade'
  | 'sports_turf'
  | 'sports_court'
  | 'banquet_hall'
  | 'party_hall'
  | 'farmhouse_villa'
  | 'coworking'
  | 'studio'
  | 'comedy_theatre'
  | 'cinema'
  | 'adventure_park'
  | 'escape_room'
  | 'spa_wellness'
  | 'other';

export type VenueAmenity =
  | 'parking'
  | 'valet'
  | 'wheelchair'
  | 'wifi'
  | 'air_conditioned'
  | 'outdoor_seating'
  | 'live_music'
  | 'dj'
  | 'alcohol'
  | 'veg_only'
  | 'pet_friendly'
  | 'smoking_area'
  | 'projector'
  | 'sound_system'
  | 'kids_friendly'
  | 'changing_rooms'
  | 'floodlights'
  | 'catering'
  | 'power_backup';

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/**
 * One opening interval, IST "HH:MM". `close` at or before `open` means the
 * venue closes after midnight (e.g. 18:00–02:00); "24:00" is midnight.
 */
export interface OpeningInterval {
  open: string;
  close: string;
}

/** Every weekday; an empty list = closed that day. At most 3 intervals a day. */
export type WorkingHours = Record<WeekdayKey, OpeningInterval[]>;

/** Public contact details shown on the Partner page (not the account contact). */
export interface VenueContacts {
  /** Indian phone number, digits only (10 digits, e.g. "8041234567"). */
  phone?: string;
  /** 10-digit Indian mobile on WhatsApp. */
  whatsapp?: string;
  email?: string;
  /** https URL. */
  website?: string;
  /** Instagram handle without "@". */
  instagram?: string;
}

export type VenueBrochureKind = 'pdf' | 'image';

export interface VenueBrochure {
  /** "bro_…". */
  id: string;
  /** e.g. "Party packages 2026". */
  title: string;
  /** https URL of the uploaded file. */
  url: string;
  kind: VenueBrochureKind;
  uploadedAt: string;
}

/** ₹ … ₹₹₹₹. */
export type VenuePriceLevel = 1 | 2 | 3 | 4;

/** The partner's page as the portal edits it (GET /api/partner/venue-profile). */
export interface VenueProfile {
  partnerId: string;
  published: boolean;
  publishedAt?: string;
  venueType?: VenueType;
  /** ≤ 80 characters, e.g. "Craft beer & wood-fired pizza". */
  tagline: string;
  /** ≤ 1500 characters. */
  about: string;
  /** 16:9 cover image (https). */
  coverUrl?: string;
  /** The partner's brand logo (PartnerAccount.logoUrl) — the page's DP. */
  logoUrl?: string;
  /** Up to 12 images (https). */
  galleryUrls: string[];
  /** Up to 6 PDFs / images. */
  brochures: VenueBrochure[];
  workingHours: WorkingHours;
  /** ≤ 160 characters, e.g. "Kitchen closes 30 minutes before closing". */
  hoursNote: string;
  contacts: VenueContacts;
  amenities: VenueAmenity[];
  priceLevel?: VenuePriceLevel;
  /** Average cost for two in paise. */
  costForTwoMinor?: number;
  /** Districts served beyond the outlets' own (indiaGeo ids), e.g. caterers. */
  extraDistrictIds: string[];
  updatedAt?: string;
  /** Partner user ID of the last editor. */
  updatedBy?: string;
}

/** PUT /api/partner/venue-profile — everything except publication. */
export interface VenueProfileInput {
  venueType?: VenueType;
  tagline: string;
  about: string;
  coverUrl?: string;
  logoUrl?: string;
  galleryUrls: string[];
  /** Existing brochures keep their `id`; new ones omit it. */
  brochures: { id?: string; title: string; url: string; kind: VenueBrochureKind }[];
  workingHours: WorkingHours;
  hoursNote: string;
  contacts: VenueContacts;
  amenities: VenueAmenity[];
  priceLevel?: VenuePriceLevel;
  costForTwoMinor?: number;
  extraDistrictIds: string[];
}

/** A district the partner operates in ("Regions" on the page). */
export interface VenueRegion {
  districtId: string;
  /** "Bengaluru Urban". */
  name: string;
  stateCode: string;
  /** Active outlets in the district (0 for extra districts). */
  outlets: number;
}

/**
 * What blocks publishing (`missing`) and what would improve the page
 * (`suggestions`). Outlets and hours are required for in-store partners only.
 */
export type VenuePublishRequirement = 'venue_type' | 'cover' | 'about' | 'contact' | 'hours' | 'outlet';

export type VenuePageSuggestion = 'logo' | 'gallery' | 'brochure' | 'tagline';

export interface VenueCompleteness {
  ready: boolean;
  missing: VenuePublishRequirement[];
  suggestions: VenuePageSuggestion[];
}

/** GET/PUT /api/partner/venue-profile and POST …/publish. */
export interface VenueProfileView {
  profile: VenueProfile;
  regions: VenueRegion[];
  completeness: VenueCompleteness;
  /** Lessgo hid the page from the app (it stays editable). */
  hiddenByLessgo?: { at: string; reason: string };
}

// ── Booking setup (per outlet) ──────────────────────────────────────────────

/**
 * slot  — time slots on a grid of `slotMinutes` inside working hours
 *         (turfs, courts, bowling lanes, studios, escape rooms)
 * table — table reservations on the same grid; one table per booking, the
 *         smallest free table that seats the party (cafés, restaurants, bars)
 * day   — the whole day (banquet / party halls, farmhouses, villas)
 * seat  — seats in weekly sessions (comedy shows, screenings, workshops)
 */
export type VenueBookingType = 'slot' | 'table' | 'day' | 'seat';

export type VenuePriceBasis = 'per_unit' | 'per_person';

/** What can be booked: courts / table sizes / halls / seat tiers. */
export interface VenueBookingUnit {
  /** "unt_…". */
  id: string;
  /** "Turf A", "4-seater", "Main hall", "Front row". */
  name: string;
  /** Identical units per slot: courts, tables of this size, halls, seats. */
  count: number;
  /** Most people one unit takes (always 1 for seats). */
  capacity: number;
  /** Fewest people one unit is given to (tables: e.g. 3 for a 6-seater). */
  minParty: number;
  /** 0 = free. */
  priceMinor: number;
  /** Per unit (slot / table / hall / seat) or per guest. Seats are per unit. */
  priceBasis: VenuePriceBasis;
}

/** seat: a weekly session, e.g. Fri & Sat at 20:00. */
export interface VenueSession {
  days: WeekdayKey[];
  /** IST "HH:MM". */
  start: string;
}

/**
 * How new bookings are handled — a standing setting per outlet that a date
 * override can change for one day:
 * instant — accepted automatically (pending only while an advance is due)
 * manual  — wait for the partner to accept or decline
 * decline — declined automatically on arrival; the partner can still
 *           "accept" one anyway while its slot is free
 */
export type VenueApproval = 'instant' | 'manual' | 'decline';

export interface VenueBookingRules {
  minPartySize: number;
  maxPartySize: number;
  /** Bookings must start at least this long after they're made. */
  minLeadMinutes: number;
  /** How far ahead guests can book (days after today). */
  maxAdvanceDays: number;
  /** Courts per slot booking / seats per seat booking. */
  maxUnitsPerBooking: number;
  /** The outlet's standing setting; date overrides can change it for a day. */
  approval: VenueApproval;
  /** Free cancellation until this many hours before the start; null = no free cancellation. */
  freeCancellationHours: number | null;
  /** ≤ 300 characters. */
  cancellationNote: string;
  /** Up to 10 lines of ≤ 200 characters. */
  houseRules: string[];
  /** Shown before the guest confirms, ≤ 300 characters. */
  bookingNote: string;
}

/**
 * free          — nothing to pay for the booking itself
 * pay_at_venue  — the price is paid at the venue
 * upi_prepay    — an advance paid straight to the partner's UPI ID before the
 *                 visit; the guest shares the UPI reference and the partner
 *                 verifies it
 * online_prepay — an advance paid online through Lessgo's payment gateway
 *                 into the partner's own Cashfree account; confirmed and
 *                 refunded automatically
 */
export type VenuePaymentMode = 'free' | 'pay_at_venue' | 'upi_prepay' | 'online_prepay';

/** Advances: full price, a fixed amount, an amount per guest, or a percentage. */
export type VenueAdvanceType = 'full' | 'fixed' | 'per_person' | 'percent';

export interface VenuePaymentSetup {
  mode: VenuePaymentMode;
  /** upi_prepay / online_prepay only. */
  advanceType?: VenueAdvanceType;
  /** fixed / per_person (paise). */
  advanceMinor?: number;
  /** percent (basis points, 100 = 1%). */
  advancePercentBp?: number;
}

/** A date the partner switched bookings off, or handles differently. */
export interface VenueDateOverride {
  /** IST "YYYY-MM-DD". */
  date: string;
  /** true = no bookings that day. */
  closed: boolean;
  /** ≤ 120 characters, e.g. "Private event". */
  note: string;
  /** Replaces the outlet's approval setting on this date. */
  approval?: VenueApproval;
}

export interface VenueBookingSetup {
  outletId: string;
  /** Master switch: guests can book only while true. */
  enabled: boolean;
  type: VenueBookingType;
  units: VenueBookingUnit[];
  /** slot/table: slot length; seat: session length; day: unused (1440). */
  slotMinutes: number;
  /** seat only. */
  sessions: VenueSession[];
  /** day only: "HH:MM" or "" (check-in / check-out shown to guests). */
  dayCheckIn: string;
  dayCheckOut: string;
  rules: VenueBookingRules;
  payment: VenuePaymentSetup;
  /** Today and later, sorted by date. */
  dateOverrides: VenueDateOverride[];
  updatedAt: string;
}

/** PUT /api/partner/booking-setup/:outletId. New units omit `id`. */
export interface VenueBookingSetupInput {
  enabled: boolean;
  type: VenueBookingType;
  units: (Omit<VenueBookingUnit, 'id'> & { id?: string })[];
  slotMinutes: number;
  sessions: VenueSession[];
  dayCheckIn: string;
  dayCheckOut: string;
  rules: VenueBookingRules;
  payment: VenuePaymentSetup;
}

/** PUT /api/partner/booking-setup/:outletId/dates (closed and/or approval). */
export interface VenueDateOverrideInput {
  date: string;
  closed: boolean;
  note?: string;
  approval?: VenueApproval;
}

export interface PartnerBookingSetupOutlet {
  outlet: PartnerOutlet;
  /** null until the partner sets bookings up for this outlet. */
  setup: VenueBookingSetup | null;
  /** Why guests can't book this outlet right now (empty = bookable). */
  problems: string[];
}

/** GET /api/partner/booking-setup. */
export interface PartnerBookingSetupView {
  outlets: PartnerBookingSetupOutlet[];
  /** The Partner page's hours (slot / table grids use them). */
  workingHours: WorkingHours;
  /** Owners only (null for other roles or when nothing is saved). */
  payout: VenuePayoutDetails | null;
}

// ── Availability ────────────────────────────────────────────────────────────

export interface VenueAvailabilityOption {
  unitId: string;
  unitName: string;
  startsAt: string;
  endsAt: string;
  /** Units still free in this slot (tables / courts / halls / seats). */
  available: number;
  /** Units in total. */
  count: number;
  /** People per unit. */
  capacity: number;
  minParty: number;
  priceMinor: number;
  priceBasis: VenuePriceBasis;
}

export type VenueClosedReason =
  | 'not_configured'
  | 'bookings_off'
  | 'date_closed'
  | 'closed_day'
  | 'past'
  | 'too_far'
  | 'too_soon'
  | 'fully_booked';

/**
 * GET /api/offers/venues/outlets/:outletId/availability?date&partySize and
 * GET /api/partner/booking-setup/:outletId/availability?date.
 */
export interface VenueAvailability {
  outletId: string;
  date: string;
  type: VenueBookingType;
  /** How bookings on this date are handled (date override, else the outlet's setting). */
  approval: VenueApproval;
  /** Something can still be booked on `date`. */
  open: boolean;
  closedReason?: VenueClosedReason;
  /** The date override's note, when there is one. */
  note?: string;
  /** Slots / sessions / the day, per unit (app: only units that fit the party). */
  options: VenueAvailabilityOption[];
}

// ── Bookings ────────────────────────────────────────────────────────────────

/**
 * pending   — waiting for the partner (manual approval) and/or the advance;
 *             there's no time limit, but it closes once its slot is over
 * confirmed — the partner accepted (or instant + nothing due)
 * declined  — the partner said no, or the outlet declines automatically
 * cancelled — the guest or the partner cancelled
 * expired   — still pending when its slot was over
 * completed — the partner checked the group in
 * no_show   — the partner marked that nobody came
 */
export type VenueBookingStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'completed'
  | 'no_show';

export type VenuePaymentStatus = 'not_required' | 'due' | 'submitted' | 'verified' | 'refund_due' | 'refunded';

export interface VenueBookingPayment {
  mode: VenuePaymentMode;
  status: VenuePaymentStatus;
  /** Estimated full price of the booking. */
  totalMinor: number;
  /** Paid in advance (upi_prepay / online_prepay); 0 otherwise. */
  advanceMinor: number;
  /** Left to pay at the venue (total − advance, never negative). */
  balanceMinor: number;
  /** UPI reference (UTR) the guest submitted. */
  upiRef?: string;
  submittedAt?: string;
  verifiedAt?: string;
  refundedAt?: string;
  /** online_prepay: what happened online. */
  online?: VenueOnlinePayment;
}

/** An advance paid online (online_prepay). */
export interface VenueOnlinePayment {
  /** The guest's last try failed or was abandoned; they can pay again. */
  lastAttempt?: 'failed' | 'dropped';
  paidAt?: string;
  /** The automatic refund of the advance. */
  refund?: {
    /** failed: the gateway couldn't refund it — the partner refunds by hand. */
    status: 'pending' | 'success' | 'failed';
    amountMinor: number;
    requestedAt: string;
    updatedAt: string;
  };
}

/**
 * POST /api/offers/venue-bookings/:id/checkout (the app, for the booking's
 * holder while the advance is due). For Cashfree, `checkoutUrl` is the
 * website's /pay/venue/:bookingId with the payment session in the fragment.
 */
export interface VenueCheckout {
  /** Open it in the system browser (UPI apps open from there). */
  checkoutUrl: string;
  orderId: string;
  /** Pay before this; ask for a new checkout afterwards. */
  expiresAt: string;
  /** "test" = Lessgo's built-in test checkout (no real money). */
  mode: OnlinePaymentsMode;
}

export type OnlinePaymentsMode = 'test' | 'sandbox' | 'production';

/**
 * A partner's online payments account (Cashfree sub-merchant onboarded by
 * Lessgo): pending until Cashfree activates it after KYC.
 */
export type OnlinePaymentsStatus = 'not_started' | 'pending' | 'active' | 'rejected' | 'suspended';

/** GET /api/partner/online-payments (owners). */
export interface OnlinePaymentsView {
  /** Lessgo takes online payments in this environment. */
  available: boolean;
  mode?: OnlinePaymentsMode;
  status: OnlinePaymentsStatus;
  account?: {
    merchantId: string;
    name: string;
    email: string;
    phone: string;
    /** The page Cashfree reviews: the public Partner page. */
    siteUrl: string;
    createdAt: string;
    updatedAt: string;
    /** The provider's own status, e.g. "CREATED". */
    providerStatus?: string;
  };
}

/** POST /api/partner/online-payments/start — create the Cashfree account. */
export interface OnlinePaymentsStartInput {
  /** Registered business name (defaults to the legal name on file). */
  legalName?: string;
  /** Defaults to the owner's login email. */
  email?: string;
  /** 10-digit mobile for Cashfree's KYC contact. */
  phone: string;
}

/** The coupon on the booking's event (same partner) — redeemed at the venue. */
export interface VenueBookingOffer {
  voucherId: string;
  campaignId: string;
  /** "₹200 OFF". */
  label: string;
}

export type VenueBookingActor = 'guest' | 'partner' | 'system';

/**
 * Partner actions on a booking (POST /api/partner/bookings/:id/actions).
 * accept: take an automatically declined booking anyway (slot still free).
 */
export type PartnerBookingAction =
  | 'accept'
  | 'confirm'
  | 'decline'
  | 'verify_payment'
  | 'check_in'
  | 'no_show'
  | 'cancel'
  | 'mark_refunded';

interface VenueBookingBase {
  /** "vbk_…". */
  id: string;
  /** Human reference, e.g. "LG-7KQ4M2". */
  ref: string;
  status: VenueBookingStatus;
  type: VenueBookingType;
  outletId: string;
  outletName: string;
  unitId: string;
  unitName: string;
  /** Tables / courts / halls: units; seats: seats. */
  quantity: number;
  partySize: number;
  /** IST day of the start. */
  date: string;
  startsAt: string;
  endsAt: string;
  approval: VenueApproval;
  /** ≤ 300 characters from the guest. */
  notes: string;
  payment: VenueBookingPayment;
  offer?: VenueBookingOffer;
  /** Pending bookings close at this instant (the end of the slot) unless someone acts. */
  holdExpiresAt?: string;
  /** Declined automatically on arrival (the outlet or date declines bookings). */
  autoDeclined?: boolean;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string;
  closedAt?: string;
  closedBy?: VenueBookingActor;
  /** Decline / cancellation reason. */
  statusReason?: string;
}

/** The partner's view (GET /api/partner/bookings…). */
export interface PartnerVenueBooking extends VenueBookingBase {
  /** "Ananya R.". */
  holderDisplayName: string;
  /** The guest's 10-digit mobile — venues always get it for bookings. */
  holderPhone: string;
  /** What the signed-in login can do now. */
  actions: PartnerBookingAction[];
}

/** POST /api/partner/bookings/:id/actions. */
export interface PartnerBookingActionInput {
  action: PartnerBookingAction;
  /** Required for decline and cancel (≤ 200 characters). */
  reason?: string;
}

// ── Payout (payment details) ────────────────────────────────────────────────

export interface VenuePayoutBank {
  accountHolder: string;
  /** "••••1234" — the full number is never returned. */
  accountNumberLast4: string;
  ifsc: string;
  bankName?: string;
}

/** GET/PUT /api/partner/payout (owner). */
export interface VenuePayoutDetails {
  /** UPI ID advances are paid to, e.g. "brewbros@okicici". */
  upiId?: string;
  /** Name shown in the guest's UPI app. */
  payeeName: string;
  bank?: VenuePayoutBank;
  updatedAt?: string;
  updatedBy?: string;
}

export interface VenuePayoutInput {
  upiId?: string;
  payeeName: string;
  /** null removes the bank account. */
  bank?: {
    accountHolder: string;
    /** Write-only; omit to keep the stored number. */
    accountNumber?: string;
    ifsc: string;
    bankName?: string;
  } | null;
}

// ── Queries ─────────────────────────────────────────────────────────────────

export type VenueQueryTopic = 'booking' | 'availability' | 'pricing' | 'packages' | 'other';

/** open — waiting for the partner; answered — the partner replied; closed. */
export type VenueQueryStatus = 'open' | 'answered' | 'closed';

export interface VenueQueryMessage {
  id: string;
  from: 'guest' | 'partner';
  text: string;
  at: string;
}

interface VenueQueryBase {
  /** "vqy_…". */
  id: string;
  partnerId: string;
  outletId?: string;
  outletName?: string;
  topic: VenueQueryTopic;
  subject: string;
  status: VenueQueryStatus;
  /** IST "YYYY-MM-DD". */
  preferredDate?: string;
  partySize?: number;
  messages: VenueQueryMessage[];
  /** New messages from the other side. */
  unread: boolean;
  createdAt: string;
  lastMessageAt: string;
}

/** The partner's view (GET /api/partner/queries…). */
export interface PartnerVenueQuery extends VenueQueryBase {
  holderDisplayName: string;
}

// ── Public Partner page (lessgo.in/venues/:handle) ──────────────────────────

/** What guests see of an outlet's booking setup. */
export interface VenuePublicBookingSetup {
  type: VenueBookingType;
  units: Omit<VenueBookingUnit, 'count'>[];
  slotMinutes: number;
  sessions: VenueSession[];
  dayCheckIn: string;
  dayCheckOut: string;
  rules: VenueBookingRules;
  payment: VenuePaymentSetup;
}

export interface VenueOutletCard {
  outletId: string;
  name: string;
  address: string;
  districtId: string;
  /** [latitude, longitude]. */
  coordinates: [number, number];
  bookable: boolean;
  booking?: VenuePublicBookingSetup;
}

/** A live offer of the partner the caller can open in the offer viewer. */
export interface VenuePageOffer {
  campaignId: string;
  headline: string;
  /** "₹200 OFF". */
  label: string;
  channel: 'in_store' | 'online_code' | 'api_booking';
}

/** GET /api/offers/venues/partners/:partnerId (the app's Partner page). */
export interface VenuePage {
  partnerId: string;
  /** The partner's handle: the public page is lessgo.in/venues/:handle. */
  handle: string;
  brandName: string;
  logoUrl?: string;
  logoEmoji: string;
  brandColor: string;
  venueType: VenueType;
  venueTypeLabel: string;
  tagline: string;
  about: string;
  coverUrl?: string;
  galleryUrls: string[];
  brochures: VenueBrochure[];
  workingHours: WorkingHours;
  hoursNote: string;
  /** Absent when the page has no working hours. */
  openNow?: boolean;
  regions: VenueRegion[];
  contacts: VenueContacts;
  amenities: VenueAmenity[];
  priceLevel?: VenuePriceLevel;
  costForTwoMinor?: number;
  outlets: VenueOutletCard[];
  offers: VenuePageOffer[];
}

/**
 * GET /api/public/venues/:handle (gateway /public/venues/:handle, no
 * sign-in) — the public web page at lessgo.in/venues/:handle. Offers are the
 * partner's live offers anyone can claim in the app.
 */
export type PublicVenuePage = VenuePage;

/** GET /api/public/venues — every live Partner page (sitemap, venue index). */
export interface PublicVenueListItem {
  handle: string;
  brandName: string;
  venueTypeLabel: string;
  updatedAt: string;
}

// ── Partner analytics (portal) ──────────────────────────────────────────────

/**
 * GET /api/partner/venue-analytics?days&outletId (owners and managers) — the
 * bookings and questions received in the window, in IST.
 */
export interface VenueAnalytics {
  days: number;
  /** IST "YYYY-MM-DD", first and last day of the window. */
  from: string;
  to: string;
  outletId?: string;
  bookings: VenueBookingCounts & {
    /** Average people per booking (0 without bookings). */
    averageParty: number;
  };
  /** Bookings that waited for your answer ("Ask me"). */
  requests: {
    accepted: number;
    declined: number;
    /** Expired before you answered. */
    unanswered: number;
    /** Median minutes from the request to your answer (absent without any). */
    medianMinutesToAnswer?: number;
  };
  /** Every day of the window, oldest first. */
  daily: { date: string; bookings: number; guests: number }[];
  /** When groups want to come: bookings by IST weekday (mon…sun) and hour. */
  popularTimes: { weekday: WeekdayKey; hour: number; bookings: number }[];
  units: { unitName: string; bookings: number }[];
  outlets: { outletId: string; outletName: string; bookings: number }[];
  /** Advances on these bookings, paid straight to you. */
  advances: {
    receivedMinor: number;
    refundDueMinor: number;
    refundedMinor: number;
  };
  queries: {
    received: number;
    answered: number;
    /** Median minutes to your first reply (absent without any). */
    medianMinutesToReply?: number;
  };
}

// ── Admin console (/api/admin, gateway AdminGuard routes) ───────────────────

/** Lessgo hid a Partner page (moderation): not listed or bookable in the app. */
export interface VenueHiddenByLessgo {
  at: string;
  /** The admin who hid it. */
  by: string;
  reason: string;
}

export interface VenueBookingCounts {
  total: number;
  byStatus: Record<VenueBookingStatus, number>;
  /** Declined automatically on arrival (also counted as declined). */
  autoDeclined: number;
  /** People in the bookings. */
  guests: number;
}

export interface AdminVenueOutlet {
  outletId: string;
  name: string;
  districtId: string;
  active: boolean;
  booking: {
    configured: boolean;
    type?: VenueBookingType;
    enabled: boolean;
    approval?: VenueApproval;
    /** Why guests can't book it now (empty = bookable). */
    problems: string[];
  };
  /** Bookings received in the stats window. */
  bookings: number;
}

/** GET /api/admin/partners/:partnerId/venue. */
export interface AdminVenueOverview {
  partnerId: string;
  brandName: string;
  page: {
    /** The partner saved a Partner page. */
    exists: boolean;
    published: boolean;
    hidden?: VenueHiddenByLessgo;
    venueType?: VenueType;
    venueTypeLabel?: string;
    completeness: VenueCompleteness;
    updatedAt?: string;
  };
  outlets: AdminVenueOutlet[];
  stats: {
    days: number;
    /** Bookings received since (ISO). */
    from: string;
    bookings: VenueBookingCounts;
    /** Pending or confirmed bookings still ahead. */
    upcoming: number;
    /** Advances marked received (paid to the partner directly). */
    advanceVerifiedMinor: number;
    /** Advances the partner still has to refund. */
    refundDueMinor: number;
    queries: Record<VenueQueryStatus, number>;
  };
}

/** PUT /api/admin/partners/:partnerId/venue/visibility. */
export interface AdminVenueVisibilityInput {
  hidden: boolean;
  /** Required when hiding (shown to the partner). */
  reason?: string;
}

/** GET /api/admin/venues/stats?days. */
export interface AdminVenueStats {
  days: number;
  from: string;
  pages: { published: number; hidden: number; drafts: number };
  outlets: { bookingsOn: number };
  bookings: VenueBookingCounts;
  queries: { open: number };
  topPartners: { partnerId: string; brandName: string; bookings: number }[];
}
