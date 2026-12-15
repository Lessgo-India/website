/**
 * Pure rules for the Partner page and venue bookings: IST calendar days,
 * "HH:MM" clock times, opening hours, and the checks the portal runs before
 * saving a page, a booking setup or payment details.
 *
 * Self-contained on purpose (type-only imports) so the node test runner can
 * load it directly — see venueRules.test.mjs. The offers service re-validates
 * everything; these checks exist to give partners instant feedback.
 */
import type {
  OpeningInterval,
  VenueApproval,
  VenueBookingSetupInput,
  VenueDateOverrideInput,
  VenuePageSuggestion,
  VenuePaymentMode,
  VenuePayoutInput,
  VenueProfileInput,
  VenuePublishRequirement,
  WeekdayKey,
  WorkingHours,
} from './venueTypes';

const DAY_MS = 24 * 60 * 60 * 1000;
/** IST is a fixed UTC+05:30 (no DST). */
const IST_OFFSET_MS = 330 * 60 * 1000;

/** getUTCDay() order; venueCatalog.ts WEEKDAY_BY_INDEX (kept local so tests can load this file). */
const WEEKDAY_INDEX: readonly WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEK: readonly WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_NAME: Record<WeekdayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

// ── IST calendar days ───────────────────────────────────────────────────────

/** The IST calendar day ("YYYY-MM-DD") containing `at`. */
export function istDay(at: number = Date.now()): string {
  return new Date(at + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** A real calendar day written as "YYYY-MM-DD". */
export function isDayString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/** "2026-12-31" + 1 → "2027-01-01". */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function weekdayOf(day: string): WeekdayKey {
  return WEEKDAY_INDEX[new Date(`${day}T00:00:00Z`).getUTCDay()];
}

/** The instant `minutes` after IST midnight at the start of `day` (may run into the next day). */
export function istInstant(day: string, minutes: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS + minutes * 60_000).toISOString();
}

/** Minutes since IST midnight for `at`. */
export function istMinuteOfDay(at: number): number {
  const sinceMidnight = (((at + IST_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS;
  return Math.floor(sinceMidnight / 60_000);
}

// ── Clock times ─────────────────────────────────────────────────────────────

const CLOCK = /^(?:([01]\d|2[0-3]):([0-5]\d)|24:00)$/;

/** "18:30" → 1110 and "24:00" → 1440; null when it isn't an "HH:MM" time. */
export function clockMinutes(value: string): number | null {
  const match = CLOCK.exec(value);
  if (!match) return null;
  return match[1] === undefined ? 1440 : Number(match[1]) * 60 + Number(match[2]);
}

/** 1110 → "18:30"; wraps past midnight (1560 → "02:00"). */
export function minutesToClock(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

/** "18:30" → "6:30 pm", "09:00" → "9 am", "00:00" and "24:00" → "12 am". */
export function formatClock(value: string): string {
  const minutes = clockMinutes(value);
  if (minutes === null) return value;
  const hours24 = Math.floor(minutes / 60) % 24;
  const mins = minutes % 60;
  const hours12 = hours24 % 12 || 12;
  return `${hours12}${mins ? `:${String(mins).padStart(2, '0')}` : ''} ${hours24 < 12 ? 'am' : 'pm'}`;
}

/** "6 pm – 2 am". */
export function formatInterval(interval: OpeningInterval): string {
  return `${formatClock(interval.open)} – ${formatClock(interval.close)}`;
}

// ── Opening hours ───────────────────────────────────────────────────────────

export const MAX_INTERVALS_PER_DAY = 3;

export function emptyWorkingHours(): WorkingHours {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
}

export function hasAnyHours(hours: WorkingHours): boolean {
  return WEEK.some((day) => (hours[day] ?? []).length > 0);
}

/** [open, close] in minutes after the day's midnight; close runs past 1440 overnight. */
function span(interval: OpeningInterval): [number, number] | null {
  const open = clockMinutes(interval.open);
  const close = clockMinutes(interval.close);
  if (open === null || close === null || open === 1440) return null;
  return [open, close <= open ? close + 1440 : close];
}

/** Closes after midnight, e.g. 18:00–02:00 (closing at 00:00 is still the same night). */
export function isOvernight(interval: OpeningInterval): boolean {
  const open = clockMinutes(interval.open);
  const close = clockMinutes(interval.close);
  return open !== null && close !== null && close !== 0 && close < open;
}

/** What's wrong with one day's opening times, or null. */
export function dayHoursProblem(intervals: readonly OpeningInterval[]): string | null {
  if (intervals.length > MAX_INTERVALS_PER_DAY) return `add at most ${MAX_INTERVALS_PER_DAY} opening times.`;
  const spans: [number, number][] = [];
  for (const interval of intervals) {
    const value = span(interval);
    if (!value) return 'use times like 09:00 or 18:30.';
    if (interval.open === interval.close) return 'opening and closing times can’t be the same.';
    spans.push(value);
  }
  spans.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i += 1) {
    if (spans[i][0] < spans[i - 1][1]) return 'opening times overlap.';
  }
  return null;
}

/** "Tuesday: opening times overlap." for every day that has a problem. */
export function workingHoursProblems(hours: WorkingHours): string[] {
  return WEEK.flatMap((day) => {
    const problem = dayHoursProblem(hours[day] ?? []);
    return problem ? [`${DAY_NAME[day]}: ${problem}`] : [];
  });
}

export interface OpenStatus {
  open: boolean;
  /** "Open now · Closes 11 pm", "Closed · Opens 9 am tomorrow". */
  label: string;
}

/** Open / closed in IST right now and the next change; null when no hours are set. */
export function openStatus(hours: WorkingHours, now: number = Date.now()): OpenStatus | null {
  if (!hasAnyHours(hours)) return null;
  const day = istDay(now);
  const minute = istMinuteOfDay(now);
  const closes = (interval: OpeningInterval): OpenStatus => ({
    open: true,
    label: interval.open === '00:00' && interval.close === '24:00' ? 'Open 24 hours today' : `Open now · Closes ${formatClock(interval.close)}`,
  });

  for (const interval of hours[weekdayOf(addDays(day, -1))] ?? []) {
    const value = span(interval);
    if (value && value[1] > 1440 && minute < value[1] - 1440) return closes(interval);
  }
  for (const interval of hours[weekdayOf(day)] ?? []) {
    const value = span(interval);
    if (value && minute >= value[0] && minute < value[1]) return closes(interval);
  }
  for (let offset = 0; offset <= 7; offset += 1) {
    const key = weekdayOf(addDays(day, offset));
    const starts = (hours[key] ?? [])
      .map(span)
      .filter((value): value is [number, number] => value !== null && (offset > 0 || value[0] > minute))
      .map((value) => value[0])
      .sort((a, b) => a - b);
    if (starts.length === 0) continue;
    const at = formatClock(minutesToClock(starts[0]));
    const when = offset === 0 ? `Opens ${at}` : offset === 1 ? `Opens ${at} tomorrow` : `Opens ${DAY_NAME[key].slice(0, 3)} ${at}`;
    return { open: false, label: `Closed · ${when}` };
  }
  return { open: false, label: 'Closed' };
}

// ── Partner page ────────────────────────────────────────────────────────────

/** The publishing checklist: what still blocks publishing… */
export const PUBLISH_REQUIREMENT_LABELS: Record<VenuePublishRequirement, string> = {
  venue_type: 'Pick a venue type',
  cover: 'Add a cover image',
  about: 'Write the About section',
  contact: 'Add a way to reach you (phone, WhatsApp, email, website or Instagram)',
  hours: 'Add your working hours',
  outlet: 'Have at least one active outlet',
};

/** …the same mid-sentence ("Before publishing, add a cover image")… */
export const PUBLISH_REQUIREMENT_NOUNS: Record<VenuePublishRequirement, string> = {
  venue_type: 'a venue type',
  cover: 'a cover image',
  about: 'an About section',
  contact: 'a contact',
  hours: 'working hours',
  outlet: 'an active outlet',
};

/** …and what would make the page better. */
export const PAGE_SUGGESTION_LABELS: Record<VenuePageSuggestion, string> = {
  logo: 'Upload your logo',
  gallery: 'Add photos to the gallery',
  brochure: 'Add a menu or brochure',
  tagline: 'Write a tagline',
};

/** "a, b and c". */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export const VENUE_PAGE_LIMITS = {
  tagline: 80,
  about: 1500,
  hoursNote: 160,
  gallery: 12,
  brochures: 6,
  brochureTitle: 80,
  /** ₹1,00,000 in paise. */
  costForTwoMaxMinor: 10_000_000,
} as const;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Digits of an Indian number without +91 / 0 prefixes: "+91 80 4123 4567" → "8041234567". */
export function phoneDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

/** Everything that stops the page from saving (empty = fine). */
export function venueProfileProblems(input: VenueProfileInput): string[] {
  const problems: string[] = [];
  const limits = VENUE_PAGE_LIMITS;
  if (input.tagline.trim().length > limits.tagline) problems.push(`Keep the tagline to ${limits.tagline} characters.`);
  if (input.about.trim().length > limits.about) problems.push('Keep About to 1,500 characters.');
  if (input.hoursNote.trim().length > limits.hoursNote) problems.push(`Keep the hours note to ${limits.hoursNote} characters.`);
  if (input.galleryUrls.length > limits.gallery) problems.push(`Add up to ${limits.gallery} gallery images.`);
  if (input.brochures.length > limits.brochures) problems.push(`Add up to ${limits.brochures} brochures.`);
  if (input.brochures.some((brochure) => !brochure.title.trim() || brochure.title.trim().length > limits.brochureTitle)) {
    problems.push(`Give every brochure a title (up to ${limits.brochureTitle} characters).`);
  }
  problems.push(...workingHoursProblems(input.workingHours));

  const { phone, whatsapp, email, website, instagram } = input.contacts;
  if (phone !== undefined && !/^\d{10}$/.test(phone)) problems.push('Enter the phone number as 10 digits, e.g. 8041234567.');
  if (whatsapp !== undefined && !/^[6-9]\d{9}$/.test(whatsapp)) problems.push('Enter a 10-digit mobile number for WhatsApp.');
  if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push('Enter a valid email address.');
  if (website !== undefined && !isHttpsUrl(website)) problems.push('The website must be an https:// link.');
  if (instagram !== undefined && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) {
    problems.push('Enter the Instagram handle without @ (letters, numbers, dots and underscores).');
  }
  if (input.priceLevel !== undefined && ![1, 2, 3, 4].includes(input.priceLevel)) problems.push('Pick a price level from ₹ to ₹₹₹₹.');
  if (
    input.costForTwoMinor !== undefined &&
    (!Number.isInteger(input.costForTwoMinor) || input.costForTwoMinor < 100 || input.costForTwoMinor > limits.costForTwoMaxMinor)
  ) {
    problems.push('Cost for two must be between ₹1 and ₹1,00,000.');
  }
  return problems;
}

// ── Booking setup ───────────────────────────────────────────────────────────

export const BOOKING_SETUP_LIMITS = {
  units: 20,
  unitName: 40,
  /** Tables / courts / halls of one kind (seats: seatCount). */
  unitCount: 500,
  seatCount: 5000,
  unitCapacity: 1000,
  /** ₹10,00,000 in paise. */
  priceMaxMinor: 100_000_000,
  sessions: 30,
  /** The smallest group; the largest may be up to partySize. */
  minPartySize: 1000,
  partySize: 5000,
  /** 7 days. */
  leadMinutes: 7 * 24 * 60,
  advanceDays: 365,
  unitsPerBooking: 50,
  cancellationHours: 720,
  note: 300,
  houseRules: 10,
  houseRule: 200,
  overrideNote: 120,
  reason: 200,
} as const;

/** Slot and session lengths: 15 minutes to 12 hours, in steps of 15. */
export function isSlotLength(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= 15 && minutes <= 720 && minutes % 15 === 0;
}

const isWholeBetween = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

/** venueCatalog.ts VENUE_APPROVALS (kept local so tests can load this file). */
const APPROVALS: readonly VenueApproval[] = ['manual', 'instant', 'decline'];

/**
 * What stops a date override from saving, or null — the offers service's
 * rule: bookings off that day (`closed`), its own `approval`, or at least a
 * note. `today` is the IST day; dates run up to a year ahead.
 */
export function dateOverrideProblem(input: VenueDateOverrideInput, today: string): string | null {
  const note = (input.note ?? '').trim();
  if (!isDayString(input.date)) return 'Pick a date.';
  if (input.date < today) return 'That date has passed.';
  if (input.date > addDays(today, 365)) return 'Pick a date within the next year.';
  if (input.approval !== undefined && !APPROVALS.includes(input.approval)) return 'Pick how to handle bookings on that date.';
  if (note.length > BOOKING_SETUP_LIMITS.overrideNote) return 'Keep the note to 120 characters.';
  if (!input.closed && !input.approval && !note) return 'Turn bookings off or choose how to handle bookings on that date.';
  return null;
}

/** Everything that stops a booking setup from saving (empty = fine). */
export function bookingSetupProblems(input: VenueBookingSetupInput): string[] {
  const problems: string[] = [];
  const limits = BOOKING_SETUP_LIMITS;
  const seat = input.type === 'seat';

  if (input.units.length === 0) problems.push('Add at least one thing guests can book.');
  if (input.units.length > limits.units) problems.push(`Add up to ${limits.units} bookable units.`);
  const names = new Set<string>();
  for (const unit of input.units) {
    const name = unit.name.trim();
    if (!name || name.length > limits.unitName) {
      problems.push(`Name every unit (up to ${limits.unitName} characters).`);
    } else if (names.has(name.toLowerCase())) {
      problems.push(`“${name}” is listed twice — give every unit a different name.`);
    }
    names.add(name.toLowerCase());
    const countMax = seat ? limits.seatCount : limits.unitCount;
    if (!isWholeBetween(unit.count, 1, countMax)) problems.push(`${name || 'Each unit'}: the count must be 1–${countMax}.`);
    if (seat ? unit.capacity !== 1 : !isWholeBetween(unit.capacity, 1, limits.unitCapacity)) {
      problems.push(`${name || 'Each unit'}: ${seat ? 'a seat takes one guest' : `people per unit must be 1–${limits.unitCapacity}`}.`);
    } else if (!isWholeBetween(unit.minParty, 1, unit.capacity)) {
      problems.push(`${name || 'Each unit'}: the minimum party must be between 1 and ${unit.capacity}.`);
    }
    if (!isWholeBetween(unit.priceMinor, 0, limits.priceMaxMinor)) problems.push(`${name || 'Each unit'}: enter a price up to ₹10,00,000 (0 = free).`);
    if (unit.priceBasis !== 'per_unit' && unit.priceBasis !== 'per_person') problems.push(`${name || 'Each unit'}: pick how the price is charged.`);
    else if (seat && unit.priceBasis !== 'per_unit') problems.push(`${name || 'Each unit'}: seats are priced per seat.`);
  }

  if (input.type !== 'day' && !isSlotLength(input.slotMinutes)) {
    problems.push(`${seat ? 'Session' : 'Slot'} length must be 15 minutes to 12 hours, in steps of 15.`);
  }
  if (seat) {
    if (input.sessions.length === 0) problems.push('Add at least one weekly session.');
    if (input.sessions.length > limits.sessions) problems.push(`Add up to ${limits.sessions} sessions.`);
    if (input.sessions.some((session) => session.days.length === 0)) problems.push('Pick the days for every session.');
    if (input.sessions.some((session) => clockMinutes(session.start) === null || session.start === '24:00')) {
      problems.push('Give every session a start time like 20:00.');
    }
  }
  if (input.type === 'day') {
    for (const [label, value] of [
      ['check-in', input.dayCheckIn],
      ['check-out', input.dayCheckOut],
    ] as const) {
      if (value && (clockMinutes(value) === null || value === '24:00')) problems.push(`Enter the ${label} time like 11:00, or leave it empty.`);
    }
  }

  const { rules, payment } = input;
  if (!isWholeBetween(rules.minPartySize, 1, limits.minPartySize)) problems.push(`The smallest group must be 1–${limits.minPartySize} guests.`);
  else if (!isWholeBetween(rules.maxPartySize, rules.minPartySize, limits.partySize)) {
    problems.push(`The largest group must be between ${rules.minPartySize} and ${limits.partySize} guests.`);
  }
  if (!isWholeBetween(rules.minLeadMinutes, 0, limits.leadMinutes)) problems.push('Minimum notice can be at most 7 days.');
  if (!isWholeBetween(rules.maxAdvanceDays, 1, limits.advanceDays)) problems.push('Guests can book 1–365 days ahead.');
  if (!isWholeBetween(rules.maxUnitsPerBooking, 1, limits.unitsPerBooking)) {
    problems.push(`One booking can take 1–${limits.unitsPerBooking} ${seat ? 'seats' : 'units'}.`);
  }
  if (!APPROVALS.includes(rules.approval)) problems.push('Pick how new bookings are handled.');
  if (rules.freeCancellationHours !== null && !isWholeBetween(rules.freeCancellationHours, 0, limits.cancellationHours)) {
    problems.push('Free cancellation must end 0–720 hours before the start, or pick “No free cancellation”.');
  }
  if (rules.cancellationNote.trim().length > limits.note) problems.push('Keep the cancellation note to 300 characters.');
  if (rules.bookingNote.trim().length > limits.note) problems.push('Keep the booking note to 300 characters.');
  if (rules.houseRules.length > limits.houseRules) problems.push(`Add up to ${limits.houseRules} house rules.`);
  if (rules.houseRules.some((rule) => !rule.trim() || rule.trim().length > limits.houseRule)) {
    problems.push(`Keep every house rule to 1–${limits.houseRule} characters.`);
  }

  if (isAdvanceMode(payment.mode)) {
    if (payment.advanceType === 'fixed' || payment.advanceType === 'per_person') {
      if (!isWholeBetween(payment.advanceMinor ?? 0, 100, limits.priceMaxMinor)) problems.push('Enter the advance amount.');
    } else if (payment.advanceType === 'percent') {
      if (!isWholeBetween(payment.advancePercentBp ?? 0, 100, 10_000)) problems.push('The advance must be 1–100% of the price.');
    } else if (payment.advanceType !== 'full') {
      problems.push('Pick how much guests pay in advance.');
    }
  } else if (payment.mode !== 'free' && payment.mode !== 'pay_at_venue') {
    problems.push('Pick how guests pay.');
  }
  return problems;
}

/** Modes that collect an advance before the visit: to the partner's UPI ID, or online through Cashfree. */
export function isAdvanceMode(mode: VenuePaymentMode): boolean {
  return mode === 'upi_prepay' || mode === 'online_prepay';
}

// ── Payment details ─────────────────────────────────────────────────────────

export const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Everything that stops payment details from saving; `accountOnFile`: a bank number is already stored. */
export function payoutProblems(input: VenuePayoutInput, options: { accountOnFile: boolean }): string[] {
  const problems: string[] = [];
  const upiId = input.upiId?.trim();
  if (upiId && !UPI_ID_PATTERN.test(upiId)) problems.push('Enter a UPI ID like brewbros@okicici.');
  const payee = input.payeeName.trim();
  if (payee.length < 2 || payee.length > 80) problems.push('Add the payee name guests see in their UPI app.');
  if (!upiId && !input.bank) problems.push('Add a UPI ID or a bank account.');
  if (input.bank) {
    const holder = input.bank.accountHolder.trim();
    if (holder.length < 2 || holder.length > 80) problems.push('Add the account holder’s name.');
    const number = input.bank.accountNumber?.trim();
    if (number ? !/^\d{9,18}$/.test(number) : !options.accountOnFile) problems.push('Enter the account number (9–18 digits).');
    if (!IFSC_PATTERN.test(input.bank.ifsc.trim().toUpperCase())) problems.push('Enter the 11-character IFSC, like HDFC0001234.');
    if ((input.bank.bankName?.trim().length ?? 0) > 80) problems.push('Keep the bank name to 80 characters.');
  }
  return problems;
}
