/**
 * This browser's Web Push for the partner portal: the /partner service
 * worker's push subscription, kept in step with the offers service (a
 * browser belongs to the login that turned notifications on last).
 * Browser-only; the pure parts live in notifications.ts.
 */
import { base64UrlToUint8Array, isUnsupportedPushService, sameServerKey } from './notifications';
import { removePushSubscription, savePushSubscription } from './partnerApi';
import type { PartnerPushSubscriptionInput, PartnerSession } from './types';

const PORTAL_SCOPE = '/partner/';

/** Asking for permission ended without "granted" (blocked, or the prompt was dismissed). */
export class PushPermissionError extends Error {
  readonly permission: NotificationPermission;

  constructor(permission: NotificationPermission) {
    super(
      permission === 'denied'
        ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.'
        : 'Allow notifications when your browser asks, to get alerts on this device.',
    );
    this.name = 'PushPermissionError';
    this.permission = permission;
  }
}

/** Service worker, Push API and notifications all exist (iPhone/iPad: only in the Home Screen app). */
export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';
}

/** The portal service worker's registration, without waiting for it (null when there's none). */
async function portalRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return (await navigator.serviceWorker.getRegistration(PORTAL_SCOPE)) ?? null;
  } catch {
    return null;
  }
}

/** A registration with an active worker (subscribing and showing notifications need one). */
async function activeRegistration(timeoutMs = 10_000): Promise<ServiceWorkerRegistration> {
  const registration = await portalRegistration();
  if (registration?.active) return registration;
  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), timeoutMs)),
  ]);
  if (!ready) throw new Error('The partner app isn’t ready on this device yet. Reload the page and try again.');
  return ready;
}

/** This browser's push subscription for the portal, or null. */
export async function currentPushSubscription(): Promise<PushSubscription | null> {
  const registration = await portalRegistration();
  if (!registration) return null;
  try {
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

/** PushSubscription.toJSON() as POST notifications/push-subscriptions takes it. */
function subscriptionInput(subscription: PushSubscription): PartnerPushSubscriptionInput {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) throw new Error('The browser returned an incomplete push subscription. Try again.');
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

/** Asks for permission to show notifications (call it straight from a click); throws unless granted. */
export async function requestNotificationPermission(): Promise<void> {
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new PushPermissionError(permission);
}

/**
 * Registers this browser's existing subscription for the signed-in login
 * again — the server may have dropped it, or it may still belong to a login
 * that used this browser before. Returns the device count, or null when the
 * browser isn't subscribed.
 */
export async function syncPushSubscription(session: PartnerSession): Promise<number | null> {
  const subscription = await currentPushSubscription();
  if (!subscription) return null;
  return savePushSubscription(session, subscriptionInput(subscription));
}

/**
 * Turns notifications on for this browser and the signed-in login: asks for
 * permission (call it straight from a click), subscribes the portal's service
 * worker with the server's key — replacing a subscription made with another
 * key — and registers it. Returns the login's device count.
 */
export async function turnOnPush(session: PartnerSession, publicKey: string): Promise<number> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new PushPermissionError(permission);
  const key = base64UrlToUint8Array(publicKey);
  const registration = await activeRegistration();
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameServerKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe().catch(() => false);
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    // Sent as the browser made it: the server only accepts the big browser push services.
    return await savePushSubscription(session, subscriptionInput(subscription));
  } catch (error) {
    // Not registered for this login: don't leave the browser subscribed to nothing.
    await subscription.unsubscribe().catch(() => false);
    if (isUnsupportedPushService(error)) {
      throw new Error('This browser’s push service isn’t supported. Try Chrome, Edge, Firefox or Safari.');
    }
    throw error;
  }
}

/**
 * Turns notifications off for this browser: forgets it on the server and
 * unsubscribes it here (either alone stops the alerts; the server drops
 * endpoints the push service no longer accepts). Returns the login's device
 * count when the server answered.
 */
export async function turnOffPush(session: PartnerSession): Promise<number | null> {
  const subscription = await currentPushSubscription();
  if (!subscription) return null;
  let devices: number | null = null;
  let serverError: unknown = null;
  try {
    devices = await removePushSubscription(session, subscription.endpoint);
  } catch (error) {
    serverError = error;
  }
  const unsubscribed = await subscription.unsubscribe().catch(() => false);
  if (!unsubscribed && serverError) throw serverError;
  return devices;
}

/**
 * Signing out: forgets this browser on the server while the session still
 * exists, then unsubscribes it, so the next login here starts with
 * notifications off. Best effort and bounded — it never holds up signing out.
 */
export async function forgetPushDevice(session: PartnerSession, timeoutMs = 4_000): Promise<void> {
  const work = (async () => {
    const subscription = await currentPushSubscription();
    if (!subscription) return;
    await removePushSubscription(session, subscription.endpoint).catch(() => undefined);
    await subscription.unsubscribe().catch(() => false);
  })().catch(() => undefined);
  await Promise.race([work, new Promise((resolve) => window.setTimeout(resolve, timeoutMs))]);
}

/**
 * Shows a notification on this device through the portal's service worker
 * (the demo's stand-in for a push; clicking it opens `url` like a real one).
 */
export async function showLocalNotification(notification: { title: string; body: string; url: string; tag: string }): Promise<void> {
  await requestNotificationPermission();
  const registration = await activeRegistration();
  await registration.showNotification(notification.title, {
    body: notification.body,
    tag: notification.tag,
    icon: '/partner/icon-192.png',
    badge: '/partner/notification-badge.png',
    data: { url: notification.url },
  });
}
