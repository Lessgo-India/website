/**
 * Labels and fixed lists for Partner pages and venue bookings — shared by the
 * portal (this file), backend-offers-service (src/common/venue-catalog.ts)
 * and the app (lessgo-react-native constants/venues.ts). Keep the copies in
 * sync.
 */
import type {
  PartnerBookingAction,
  VenueAdvanceType,
  VenueApproval,
  VenueAmenity,
  VenueBookingStatus,
  VenueBookingType,
  VenuePaymentMode,
  VenuePaymentStatus,
  VenueQueryTopic,
  VenueType,
  WeekdayKey,
} from './venueTypes';

export const VENUE_TYPE_DETAILS: Record<
  VenueType,
  { label: string; emoji: string; defaultBookingType: VenueBookingType }
> = {
  cafe: { label: 'Café', emoji: '☕', defaultBookingType: 'table' },
  restaurant: { label: 'Restaurant', emoji: '🍽️', defaultBookingType: 'table' },
  bar_pub: { label: 'Bar & pub', emoji: '🍺', defaultBookingType: 'table' },
  club_lounge: {
    label: 'Club & lounge',
    emoji: '🪩',
    defaultBookingType: 'table',
  },
  rooftop: { label: 'Rooftop', emoji: '🌆', defaultBookingType: 'table' },
  gaming_arcade: {
    label: 'Gaming & bowling',
    emoji: '🎳',
    defaultBookingType: 'slot',
  },
  sports_turf: { label: 'Sports turf', emoji: '⚽', defaultBookingType: 'slot' },
  sports_court: {
    label: 'Sports courts',
    emoji: '🏸',
    defaultBookingType: 'slot',
  },
  banquet_hall: {
    label: 'Banquet hall',
    emoji: '🎉',
    defaultBookingType: 'day',
  },
  party_hall: { label: 'Party hall', emoji: '🎈', defaultBookingType: 'day' },
  farmhouse_villa: {
    label: 'Farmhouse & villa',
    emoji: '🏡',
    defaultBookingType: 'day',
  },
  coworking: {
    label: 'Co-working & meeting rooms',
    emoji: '💼',
    defaultBookingType: 'slot',
  },
  studio: { label: 'Studio', emoji: '🎙️', defaultBookingType: 'slot' },
  comedy_theatre: {
    label: 'Comedy & theatre',
    emoji: '🎭',
    defaultBookingType: 'seat',
  },
  cinema: { label: 'Cinema', emoji: '🎬', defaultBookingType: 'seat' },
  adventure_park: {
    label: 'Adventure & activities',
    emoji: '🧗',
    defaultBookingType: 'slot',
  },
  escape_room: { label: 'Escape room', emoji: '🗝️', defaultBookingType: 'slot' },
  spa_wellness: {
    label: 'Spa & wellness',
    emoji: '💆',
    defaultBookingType: 'slot',
  },
  other: { label: 'Other', emoji: '📍', defaultBookingType: 'slot' },
};

export const VENUE_TYPES = Object.keys(VENUE_TYPE_DETAILS) as VenueType[];

export const AMENITY_LABELS: Record<VenueAmenity, string> = {
  parking: 'Parking',
  valet: 'Valet',
  wheelchair: 'Wheelchair accessible',
  wifi: 'Wi-Fi',
  air_conditioned: 'Air-conditioned',
  outdoor_seating: 'Outdoor seating',
  live_music: 'Live music',
  dj: 'DJ',
  alcohol: 'Serves alcohol',
  veg_only: 'Pure veg',
  pet_friendly: 'Pet friendly',
  smoking_area: 'Smoking area',
  projector: 'Projector / screen',
  sound_system: 'Sound system',
  kids_friendly: 'Kid friendly',
  changing_rooms: 'Changing rooms',
  floodlights: 'Floodlights',
  catering: 'Catering',
  power_backup: 'Power backup',
};

export const VENUE_AMENITIES = Object.keys(AMENITY_LABELS) as VenueAmenity[];

/** Monday first, like the portal's hours editor. */
export const WEEKDAYS: readonly WeekdayKey[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
];

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

/** JS `getUTCDay()` index (0 = Sunday) → key. */
export const WEEKDAY_BY_INDEX: readonly WeekdayKey[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
];

export const BOOKING_TYPE_DETAILS: Record<
  VenueBookingType,
  {
    label: string;
    emoji: string;
    summary: string;
    /** What one unit is, in the setup form. */
    unitLabel: string;
    /** Placeholder for a unit's name. */
    unitExample: string;
    examples: string;
  }
> = {
  slot: {
    label: 'Time slots',
    emoji: '⏱️',
    summary:
      'Guests book a court, lane or room for a time slot inside your working hours.',
    unitLabel: 'Court / lane / room',
    unitExample: 'Turf A',
    examples: 'Turfs, courts, bowling lanes, studios, escape rooms',
  },
  table: {
    label: 'Tables',
    emoji: '🍽️',
    summary:
      'Guests reserve a table for a time; Lessgo gives them the smallest free table that seats the group.',
    unitLabel: 'Table size',
    unitExample: '4-seater',
    examples: 'Cafés, restaurants, bars, lounges',
  },
  day: {
    label: 'Full day',
    emoji: '📅',
    summary: 'Guests book a hall or the whole venue for the day.',
    unitLabel: 'Hall / space',
    unitExample: 'Main hall',
    examples: 'Banquet & party halls, farmhouses, villas',
  },
  seat: {
    label: 'Seats',
    emoji: '💺',
    summary: 'Guests book seats in your weekly sessions or shows.',
    unitLabel: 'Seat tier',
    unitExample: 'General',
    examples: 'Comedy shows, screenings, workshops',
  },
};

export const VENUE_BOOKING_TYPES = Object.keys(
  BOOKING_TYPE_DETAILS,
) as VenueBookingType[];

export const PAYMENT_MODE_DETAILS: Record<
  VenuePaymentMode,
  { label: string; summary: string }
> = {
  free: { label: 'Free', summary: 'Nothing to pay for the booking itself.' },
  pay_at_venue: {
    label: 'Pay at the venue',
    summary: 'Guests pay the price at the venue.',
  },
  upi_prepay: {
    label: 'Advance via UPI',
    summary:
      'Guests pay an advance to your UPI ID and share the reference; you verify it.',
  },
  online_prepay: {
    label: 'Online advance',
    summary:
      "Guests pay an advance online (UPI, cards, netbanking) into your own Cashfree account. It's confirmed and refunded automatically.",
  },
};

export const ADVANCE_TYPE_LABELS: Record<VenueAdvanceType, string> = {
  full: 'Full price',
  fixed: 'Fixed amount',
  per_person: 'Amount per guest',
  percent: 'Percentage',
};

export const BOOKING_STATUS_LABELS: Record<VenueBookingStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  expired: 'Expired',
  completed: 'Checked in',
  no_show: 'No-show',
};

export const PAYMENT_STATUS_LABELS: Record<VenuePaymentStatus, string> = {
  not_required: 'Nothing due',
  due: 'Advance due',
  submitted: 'Paid — awaiting verification',
  verified: 'Advance received',
  refund_due: 'Refund due',
  refunded: 'Refunded',
};

export const APPROVAL_DETAILS: Record<
  VenueApproval,
  { label: string; summary: string; guestLabel: string }
> = {
  manual: {
    label: 'Ask me',
    summary: 'Each booking waits for you to accept or decline it.',
    guestLabel: 'The venue confirms your request',
  },
  instant: {
    label: 'Accept automatically',
    summary:
      'Bookings are confirmed as they come in (after the advance, if one is due).',
    guestLabel: 'Instant confirmation',
  },
  decline: {
    label: 'Decline automatically',
    summary:
      'Bookings are declined as they come in; you can still accept one anyway while its slot is free.',
    guestLabel: 'Not taking bookings right now',
  },
};

export const VENUE_APPROVALS = Object.keys(APPROVAL_DETAILS) as VenueApproval[];

export const PARTNER_BOOKING_ACTION_LABELS: Record<
  PartnerBookingAction,
  string
> = {
  accept: 'Accept anyway',
  confirm: 'Confirm',
  decline: 'Decline',
  verify_payment: 'Mark advance received',
  check_in: 'Check in',
  no_show: 'Mark no-show',
  cancel: 'Cancel booking',
  mark_refunded: 'Mark refunded',
};

export const QUERY_TOPIC_LABELS: Record<VenueQueryTopic, string> = {
  booking: 'Booking',
  availability: 'Availability',
  pricing: 'Pricing',
  packages: 'Packages & events',
  other: 'Something else',
};

export const VENUE_QUERY_TOPICS = Object.keys(
  QUERY_TOPIC_LABELS,
) as VenueQueryTopic[];

/** "₹", "₹₹", … for price levels 1–4. */
export function priceLevelLabel(level: number | undefined): string {
  return level && level >= 1 && level <= 4 ? '₹'.repeat(level) : '';
}
