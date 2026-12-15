/**
 * Admin → Flights without React: a flight card's draft and what saving it
 * sends, the plain-words summary, unsaved edits that survive a reload, and
 * the format checks the page makes before calling the gateway (which owns the
 * rules and answers 422 invalid_input).
 *
 * Self-contained (type-only imports) so node's test runner can load it
 * (adminFlightsView.test.mjs).
 */
import type {
  AdminFlight,
  AdminFlightInput,
  AdminFlightsView,
  FlightEnvironment,
  FlightPlatform,
  FlightRing,
  FlightRingMembers,
  FlightsSource,
  UserFlightsQuery,
} from './adminFlightsApi';
import type { OfferGeoRule } from './partner/types';

export const FLIGHT_RINGS: readonly FlightRing[] = ['devs', 'team', 'beta', 'everyone'];

/** Beta and Everyone take regions; only Everyone takes a percentage. */
export const RING_DETAILS: Record<FlightRing, { label: string; hint: string; regions: boolean; percent: boolean }> = {
  devs: { label: 'Devs', hint: 'Listed under Rings', regions: false, percent: false },
  team: { label: 'Team', hint: 'Listed under Rings', regions: false, percent: false },
  beta: { label: 'Beta', hint: 'Everyone else on staging', regions: true, percent: false },
  everyone: { label: 'Everyone', hint: 'Everyone else on production', regions: true, percent: true },
};

export const ENVIRONMENT_LABELS: Record<FlightEnvironment, string> = {
  local: 'Local',
  staging: 'Staging',
  production: 'Production',
};

export const SOURCE_LABELS: Record<FlightsSource, string> = {
  remote: 'Firebase Remote Config',
  file: 'Template file',
  defaults: 'Built-in defaults',
};

export const PLATFORM_LABELS: Record<FlightPlatform, string> = { ios: 'iOS', android: 'Android', web: 'Web' };

const APP_VERSION = /^\d+\.\d+\.\d+$/;
const USER_ID = /^[A-Za-z0-9_+-]{3,64}$/;

// ── Drafts ──────────────────────────────────────────────────────────────────

export interface FlightRingDraft {
  on: boolean;
  regions: string[];
  /** As typed (only Everyone's can change). */
  percent: string;
}

export interface FlightDraft {
  enabled: boolean;
  /** As typed; empty = any version. */
  minAppVersion: string;
  rings: Record<FlightRing, FlightRingDraft>;
}

function mapRings<T>(map: (ring: FlightRing) => T): Record<FlightRing, T> {
  return Object.fromEntries(FLIGHT_RINGS.map((ring) => [ring, map(ring)])) as Record<FlightRing, T>;
}

export function draftFromFlight(flight: Pick<AdminFlight, 'enabled' | 'minAppVersion' | 'rings'>): FlightDraft {
  return {
    enabled: flight.enabled,
    minAppVersion: flight.minAppVersion ?? '',
    rings: mapRings((ring) => {
      const rule = flight.rings[ring];
      return { on: rule.on, regions: [...rule.regions], percent: String(rule.percent) };
    }),
  };
}

/** "10" → 10; anything but a whole number from 1 to 100 → null. */
export function parsePercent(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const percent = Number(trimmed);
  return percent >= 1 && percent <= 100 ? percent : null;
}

export interface FlightDraftErrors {
  minAppVersion?: string;
  percent?: string;
}

export function flightDraftErrors(draft: FlightDraft): FlightDraftErrors {
  const errors: FlightDraftErrors = {};
  const version = draft.minAppVersion.trim();
  if (version && !APP_VERSION.test(version)) {
    errors.minAppVersion = 'Use x.y.z, e.g. 5.23.0, or leave it empty for any version.';
  }
  // When Everyone is off its share isn't shown, and the published one is kept.
  if (draft.rings.everyone.on && parsePercent(draft.rings.everyone.percent) === null) {
    errors.percent = 'A whole number from 1 to 100.';
  }
  return errors;
}

/**
 * What Save sends, without the etag: Devs and Team everywhere at 100%, Beta
 * at 100%. A console-controlled flight only takes `enabled`, so everything
 * else goes back as published.
 */
export function flightInputFromDraft(flight: AdminFlight, draft: FlightDraft): Omit<AdminFlightInput, 'etag'> {
  if (flight.controlledBy === 'console') {
    return {
      enabled: draft.enabled,
      minAppVersion: flight.minAppVersion,
      rings: mapRings((ring) => ({ ...flight.rings[ring], regions: [...flight.rings[ring].regions] })),
    };
  }
  return {
    enabled: draft.enabled,
    minAppVersion: draft.minAppVersion.trim() || null,
    rings: mapRings((ring) => {
      const { on, regions, percent } = draft.rings[ring];
      const details = RING_DETAILS[ring];
      return {
        on,
        regions: details.regions ? [...new Set(regions)] : [],
        percent: details.percent ? (parsePercent(percent) ?? flight.rings[ring].percent) : 100,
      };
    }),
  };
}

function canonicalDraft(draft: FlightDraft): string {
  return JSON.stringify([
    draft.enabled,
    draft.minAppVersion.trim(),
    FLIGHT_RINGS.map((ring) => {
      const { on, regions, percent } = draft.rings[ring];
      return [on, [...new Set(regions)].sort(), parsePercent(percent) ?? percent.trim()];
    }),
  ]);
}

/** Whether Save has anything to publish (the order of regions doesn't matter). */
export function isDraftChanged(flight: AdminFlight, draft: FlightDraft): boolean {
  if (flight.controlledBy === 'console') return draft.enabled !== flight.enabled;
  return canonicalDraft(draftFromFlight(flight)) !== canonicalDraft(draft);
}

// ── Unsaved edits across reloads ────────────────────────────────────────────

/** Unsaved changes to one card, and the published version they started from. */
export interface FlightEdit {
  base: AdminFlight;
  draft: FlightDraft;
}

export interface RingsEdit {
  base: FlightRingMembers;
  draft: FlightRingMembers;
}

export interface ResolvedEdit<T> {
  /** What the card shows. */
  draft: T;
  /** The draft differs from what's published now. */
  changed: boolean;
  /** Someone else changed it since the edit began, so the edit was dropped. */
  conflict: boolean;
}

function sameFlight(a: AdminFlight, b: AdminFlight): boolean {
  return a.controlledBy === b.controlledBy && canonicalDraft(draftFromFlight(a)) === canonicalDraft(draftFromFlight(b));
}

/**
 * A card's unsaved changes against the flight as published now (after a
 * save, a refresh or a 409 reload): they're kept while the flight is as they
 * found it. Once someone else changed it they're dropped, with `conflict`
 * unless it now matches them anyway.
 */
export function resolveFlightEdit(edit: FlightEdit | undefined, current: AdminFlight): ResolvedEdit<FlightDraft> {
  const published = { draft: draftFromFlight(current), changed: false, conflict: false };
  if (!edit || !isDraftChanged(edit.base, edit.draft)) return published;
  if (sameFlight(edit.base, current)) return { draft: edit.draft, changed: true, conflict: false };
  const matches = current.controlledBy === edit.base.controlledBy && !isDraftChanged(current, edit.draft);
  return { ...published, conflict: !matches };
}

function sameMembers(a: FlightRingMembers, b: FlightRingMembers): boolean {
  const canonical = (members: FlightRingMembers) => JSON.stringify([[...members.devs].sort(), [...members.team].sort()]);
  return canonical(a) === canonical(b);
}

/** resolveFlightEdit for the Devs and Team lists. */
export function resolveRingsEdit(edit: RingsEdit | undefined, current: FlightRingMembers): ResolvedEdit<FlightRingMembers> {
  const published = { draft: current, changed: false, conflict: false };
  if (!edit || sameMembers(edit.base, edit.draft)) return published;
  if (sameMembers(edit.base, current)) return { draft: edit.draft, changed: true, conflict: false };
  return { ...published, conflict: !sameMembers(current, edit.draft) };
}

// ── Words ───────────────────────────────────────────────────────────────────

/** ["a", "b", "c"] → "a, b, and c". */
function joinWords(items: readonly string[], conjunction: 'and' | 'or'): string {
  if (items.length <= 2) return items.join(` ${conjunction} `);
  return `${items.slice(0, -1).join(', ')}, ${conjunction} ${items[items.length - 1]}`;
}

/** A state code or district id → its name ("UP-gautam-buddha-nagar" → "Gautam Buddha Nagar"). */
export type RegionName = (code: string) => string;

/**
 * The flight in plain words, e.g. "On for Devs, Team, Beta in Noida, and 10%
 * of Everyone in Noida on 5.23.0+".
 */
export function describeRollout(
  rollout: Pick<AdminFlight, 'key' | 'controlledBy' | 'enabled' | 'minAppVersion' | 'rings'>,
  regionName: RegionName,
): string {
  if (!rollout.enabled) return 'Off for everyone (kill switch)';
  if (rollout.controlledBy === 'console') return `Decided in the Firebase console (parameter ${rollout.key})`;
  const groups = FLIGHT_RINGS.filter((ring) => rollout.rings[ring].on).map((ring) => {
    const { regions, percent } = rollout.rings[ring];
    const { label } = RING_DETAILS[ring];
    const who = percent < 100 ? `${percent}% of ${label}` : label;
    if (regions.length === 0) return who;
    return `${who} in ${regions.length > 3 ? `${regions.length} regions` : joinWords(regions.map(regionName), 'or')}`;
  });
  if (groups.length === 0) return 'Off for everyone (no ring is on)';
  return `On for ${joinWords(groups, 'and')}${rollout.minAppVersion ? ` on ${rollout.minAppVersion}+` : ''}`;
}

/** A console rule's value: "true" → On, "false" → Off, anything else as it is. */
export function consoleValueLabel(value: string): string {
  if (value === 'true') return 'On';
  if (value === 'false') return 'Off';
  return value;
}

/** Why nothing can be published from here (view.writable is false). */
export function readOnlyReason(view: Pick<AdminFlightsView, 'source'>): string {
  if (view.source === 'defaults') {
    return 'the gateway has no template to publish to (no Firebase project or template file), so it uses the built-in defaults.';
  }
  if (view.source === 'file') return 'the gateway can’t write its template file.';
  return 'the gateway can’t publish to Firebase Remote Config.';
}

/** The Firebase console link, when it's an https URL. */
export function consoleLink(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

// ── Regions, ring members and checking a user ───────────────────────────────

/** Regions as GeoRulePicker's rule: state codes and district ids ("UP-…"). */
export function regionsToGeoRule(regions: readonly string[]): OfferGeoRule {
  const states = regions.filter((code) => !code.includes('-'));
  const districts = regions.filter((code) => code.includes('-'));
  return { ...(states.length ? { states } : {}), ...(districts.length ? { districts } : {}) };
}

export function regionsFromGeoRule(rule: OfferGeoRule): string[] {
  return [...(rule.states ?? []), ...(rule.districts ?? [])];
}

/** Why `userId` can't join `ring`, or null. Someone is in one ring at most. */
export function ringMemberError(members: FlightRingMembers, ring: 'devs' | 'team', userId: string): string | null {
  if (!USER_ID.test(userId)) return 'Enter a Lessgo user id, e.g. 9000000010.';
  if (members[ring].includes(userId)) return `Already in ${RING_DETAILS[ring].label}.`;
  const other = ring === 'devs' ? 'team' : 'devs';
  if (members[other].includes(userId)) return `Already in ${RING_DETAILS[other].label}: remove it there first.`;
  return null;
}

export interface UserCheckForm {
  /** A Lessgo user id, already normalised (see the page's toUserId). */
  userId: string;
  appVersion: string;
  platform: FlightPlatform | '';
}

export function userCheckErrors(form: UserCheckForm): { userId?: string; appVersion?: string } {
  const errors: { userId?: string; appVersion?: string } = {};
  if (!USER_ID.test(form.userId)) errors.userId = 'Enter a phone number or Lessgo user id, e.g. 9000000010.';
  const version = form.appVersion.trim();
  if (version && !APP_VERSION.test(version)) errors.appVersion = 'Use x.y.z, e.g. 5.23.0.';
  return errors;
}

export function userCheckQuery(form: UserCheckForm): UserFlightsQuery {
  const appVersion = form.appVersion.trim();
  return {
    userId: form.userId,
    ...(appVersion ? { appVersion } : {}),
    ...(form.platform ? { platform: form.platform } : {}),
  };
}
