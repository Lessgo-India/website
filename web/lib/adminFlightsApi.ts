/**
 * Admin console → Flights: roll features out by ring (Devs, Team, Beta,
 * Everyone) and region.
 *
 * The gateway evaluates flights from a Firebase Remote Config server template
 * per environment (local: a JSON file) and publishes the changes made here to
 * it. Every call goes through the admin BFF — adminRequest('/gateway/…') →
 * app/api/admin/gateway/[...path] → gateway `/admin/…`; the BFF adds
 * x-admin-user, which the gateway records with each change. The BFF
 * allowlists exactly these (web/lib/adminGatewayPolicy.js, with shape checks
 * on both bodies):
 *   GET flights                                   → AdminFlightsView
 *   PUT flights/:key  { etag, enabled, minAppVersion, rings } → AdminFlightsView
 *   PUT flight-rings  { etag, devs, team }        → AdminFlightsView
 *   GET flights/check?userId&appVersion&platform  → UserFlights
 *
 * Failures arrive as ApiError with the gateway's message and `code`:
 * 409 flights_changed (someone published meanwhile: reload), 422
 * invalid_input, 503 flights_unavailable (nowhere to publish, or Firebase is
 * unreachable).
 */
import { adminRequest } from './adminApi';

export type FlightRing = 'devs' | 'team' | 'beta' | 'everyone';
export type FlightEnvironment = 'local' | 'staging' | 'production';
export type FlightsSource = 'remote' | 'file' | 'defaults';
export type FlightPlatform = 'ios' | 'android' | 'web';

export interface FlightRingRule {
  on: boolean;
  /** State codes ("UP") and/or district ids ("UP-gautam-buddha-nagar"); [] = everywhere. */
  regions: string[];
  /** Everyone only: 1–100 (sticky per user). Always 100 for the other rings. */
  percent: number;
}

/** A condition set by hand in the Firebase console, in priority order; "Default" comes last. */
export interface FlightConsoleRule {
  condition: string;
  /** "true" | "false" for the flights' boolean parameters. */
  value: string;
}

export interface AdminFlight {
  key: string;
  description: string;
  /** Kill switch: false = off for everyone (ring settings are kept). */
  enabled: boolean;
  /** "5.23.0", or null for any version. */
  minAppVersion: string | null;
  rings: Record<FlightRing, FlightRingRule>;
  /**
   * "page": the rings above decide the flight. "console": a `<key>` parameter
   * made in the Firebase console decides it instead (its rules are
   * `customRules`); only the kill switch still applies, and it beats the console.
   */
  controlledBy: 'page' | 'console';
  /** The console parameter's rules when controlledBy is "console"; otherwise empty. */
  customRules: FlightConsoleRule[];
}

export interface FlightRingMembers {
  devs: string[];
  team: string[];
}

export interface AdminFlightsView {
  environment: FlightEnvironment;
  source: FlightsSource;
  /** false: nowhere to publish (show a notice, disable editing). */
  writable: boolean;
  /** Sent back unchanged with every PUT (optimistic concurrency). */
  etag: string;
  templateVersion: string | null;
  updatedAt: string | null;
  /** e.g. "Admin console (9000000010): venue_bookings". */
  updatedBy: string | null;
  /** The server template in the Firebase console, or null (local). */
  consoleUrl: string | null;
  /** Ring members by Lessgo user id. */
  rings: FlightRingMembers;
  flights: AdminFlight[];
}

export interface AdminFlightInput {
  etag: string;
  enabled: boolean;
  minAppVersion: string | null;
  rings: Record<FlightRing, FlightRingRule>;
}

export interface AdminFlightRingsInput extends FlightRingMembers {
  etag: string;
}

export interface UserFlightsQuery {
  userId: string;
  appVersion?: string;
  platform?: FlightPlatform;
}

/** What one user gets right now. */
export interface UserFlights {
  flights: Record<string, boolean>;
  theme?: { active: { id: string; revision: number } | null; validUntil: number };
  ring: FlightRing;
  /** The profile's home location, or null when it has none. */
  region: { state: string; district: string } | null;
  environment: FlightEnvironment;
  source: FlightsSource;
  templateVersion: string | null;
}

export function getAdminFlights(): Promise<AdminFlightsView> {
  return adminRequest<AdminFlightsView>('/gateway/flights');
}

/** Publishes one flight. On a console-controlled flight only `enabled` takes effect. */
export function saveAdminFlight(key: string, input: AdminFlightInput): Promise<AdminFlightsView> {
  return adminRequest<AdminFlightsView>(`/gateway/flights/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: input,
  });
}

export function saveAdminFlightRings(input: AdminFlightRingsInput): Promise<AdminFlightsView> {
  return adminRequest<AdminFlightsView>('/gateway/flight-rings', { method: 'PUT', body: input });
}

export function checkAdminUserFlights(query: UserFlightsQuery): Promise<UserFlights> {
  // URLSearchParams encodes "+" in user ids as %2B (a bare "+" reads as a space).
  const params = new URLSearchParams({ userId: query.userId });
  if (query.appVersion) params.set('appVersion', query.appVersion);
  if (query.platform) params.set('platform', query.platform);
  return adminRequest<UserFlights>(`/gateway/flights/check?${params}`);
}
