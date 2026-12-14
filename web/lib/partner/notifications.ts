/**
 * Pure helpers for the portal's booking & question notifications: the bell's
 * badge, where a notification may take the portal, deep-link ids, the
 * "This device" (Web Push) state and the VAPID key PushManager.subscribe
 * takes. Unit-tested in notifications.test.mjs (type-only imports, so Node
 * can load this file directly).
 */
import type { PartnerNotification, PartnerNotificationKind } from './notificationTypes';

/** How often the bell asks for the unread count while the tab is visible. */
export const UNREAD_POLL_MS = 60_000;
/** Notifications per page in the bell's list (the server allows up to 100). */
export const NOTIFICATIONS_PAGE_SIZE = 20;

/** The bell's badge: "" (nothing unread), "1"–"9" or "9+". */
export function badgeText(unread: number): string {
  if (!Number.isFinite(unread) || unread < 1) return '';
  return unread > 9 ? '9+' : String(Math.floor(unread));
}

/** The bell button's accessible name. */
export function bellLabel(unread: number): string {
  return unread > 0 ? `Notifications, ${unread} unread` : 'Notifications';
}

export function isBookingKind(kind: PartnerNotificationKind): boolean {
  return kind.startsWith('booking_');
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The id a deep link names (`?booking=…`, `?query=…`) from a page's search
 * params, or null when it's missing or not a plain id.
 */
export function deepLinkId(value: string | readonly string[] | null | undefined): string | null {
  const first = typeof value === 'string' ? value : value?.[0];
  return typeof first === 'string' && ID.test(first) ? first : null;
}

const LOCAL = 'https://portal.invalid';

/**
 * Where a notification may take the portal: its `link` as a /partner/… path
 * with its query string, or null for anything else (other sites or areas).
 */
export function portalPath(link: unknown): string | null {
  if (typeof link !== 'string' || !link.startsWith('/')) return null;
  let url: URL;
  try {
    url = new URL(link, LOCAL);
  } catch {
    return null;
  }
  if (url.origin !== LOCAL || !url.pathname.startsWith('/partner/')) return null;
  return `${url.pathname}${url.search}`;
}

const descending = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/**
 * The loaded notifications plus an older page, without repeats, in the
 * server's order: newest first, ties by id. (`nextBefore` itself is an opaque
 * cursor — it's only ever sent back.)
 */
export function mergeNotifications(
  loaded: readonly PartnerNotification[],
  older: readonly PartnerNotification[],
): PartnerNotification[] {
  const seen = new Set(loaded.map((notification) => notification.id));
  return [...loaded, ...older.filter((notification) => !seen.has(notification.id))].sort(
    (a, b) => descending(a.createdAt, b.createdAt) || descending(a.id, b.id),
  );
}

/** `ids` (or every notification) marked read, as POST notifications/read does. */
export function markedRead(list: readonly PartnerNotification[], ids?: readonly string[]): PartnerNotification[] {
  return list.map((notification) =>
    !notification.read && (!ids || ids.includes(notification.id)) ? { ...notification, read: true } : notification,
  );
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/**
 * A base64url VAPID public key as the bytes PushManager.subscribe takes for
 * `applicationServerKey`. Throws when the value isn't base64url.
 */
export function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const unpadded = value.trim().replace(/=+$/, '');
  if (!BASE64URL.test(value.trim()) || unpadded.length % 4 === 1) throw new Error('The push key isn’t valid base64url.');
  const base64 = unpadded.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

/**
 * The server refused a push subscription's endpoint (400 invalid_input on
 * field "endpoint"): it only sends to the big browser push services.
 */
export function isUnsupportedPushService(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { status, code, rawDetails } = error as { status?: unknown; code?: unknown; rawDetails?: unknown };
  return status === 400 && code === 'invalid_input' && (rawDetails as { field?: unknown } | null | undefined)?.field === 'endpoint';
}

/** True when a browser subscription was made with `expected` (else it has to be replaced). */
export function sameServerKey(current: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === expected.length && bytes.every((byte, index) => byte === expected[index]);
}

/**
 * What "This device" can offer:
 *   insecure       — not HTTPS (or localhost): browsers only push to secure pages
 *   ios_install    — an iPhone / iPad Safari tab: Web Push needs the Home Screen app
 *   unsupported    — no service worker, Push API or notifications in this browser
 *   not_configured — the server has no Web Push keys yet (the bell still works)
 *   denied         — notifications are blocked for this site
 *   on / off       — this browser is (not) subscribed for the signed-in login
 */
export type PushDeviceState = 'insecure' | 'ios_install' | 'unsupported' | 'not_configured' | 'denied' | 'on' | 'off';

export interface PushEnvironment {
  /** window.isSecureContext. */
  secure: boolean;
  /** Service worker, PushManager and Notification all exist. */
  supported: boolean;
  ios: boolean;
  /** Opened from the Home Screen / as an installed app. */
  standalone: boolean;
  /** settings.push.configured. */
  configured: boolean;
  permission: 'default' | 'granted' | 'denied' | 'unsupported';
  /** The browser has a push subscription for the portal's service worker. */
  subscribed: boolean;
}

export function pushDeviceState(environment: PushEnvironment): PushDeviceState {
  if (!environment.secure) return 'insecure';
  if (environment.ios && !environment.standalone && !environment.supported) return 'ios_install';
  if (!environment.supported) return 'unsupported';
  if (!environment.configured) return 'not_configured';
  if (environment.permission === 'denied') return 'denied';
  return environment.subscribed && environment.permission === 'granted' ? 'on' : 'off';
}
