/**
 * Partner notifications (portal) — the contract of backend-offers-service
 * src/common/types.notifications.ts, re-exported from types.ts. JSON is
 * camelCase like the rest of /api/partner; keep the names and fields in sync.
 *
 * New bookings, payments (reported, or paid online), failed online refunds,
 * guest cancellations and guest questions land in the inbox of each login on
 * the partner's alert list (default: the owners; counter staff only get their
 * own outlet's), and are pushed (Web Push / PWA) to the devices those logins
 * turned notifications on for.
 */

/**
 * booking_request         — a booking waits for your answer ("Ask me")
 * booking_new             — a booking was confirmed automatically
 * booking_advance_due     — a booking waits for the guest's advance
 * booking_auto_declined   — declined automatically; you can still accept it
 * booking_payment_reported — the guest reported paying the advance: check it
 * booking_paid            — the guest paid the advance online
 * booking_refund_failed   — an online advance couldn't be refunded: refund it by hand
 * booking_cancelled       — the guest cancelled (or withdrew a request)
 * query_new               — a guest asked a question
 * query_reply             — a guest replied in a question thread
 */
export type PartnerNotificationKind =
  | 'booking_request'
  | 'booking_new'
  | 'booking_advance_due'
  | 'booking_auto_declined'
  | 'booking_payment_reported'
  | 'booking_paid'
  | 'booking_refund_failed'
  | 'booking_cancelled'
  | 'query_new'
  | 'query_reply';

export interface PartnerNotification {
  id: string;
  kind: PartnerNotificationKind;
  /** "New booking request". */
  title: string;
  /** "Ananya R. · 2-seater for 2 · Fri 18 Dec, 7:00 pm · Indiranagar". */
  body: string;
  /** Portal path to open, e.g. "/partner/venue-bookings?booking=vbk_…". */
  link: string;
  outletId?: string;
  bookingId?: string;
  queryId?: string;
  createdAt: string;
  read: boolean;
}

/** GET /api/partner/notifications?before&limit. */
export interface PartnerNotificationsPage {
  notifications: PartnerNotification[];
  /** The caller's unread count (all pages). */
  unread: number;
  /** Opaque cursor: pass it as `before` for older ones; absent on the last page. */
  nextBefore?: string;
}

/** POST /api/partner/notifications/read { ids? } — no ids = all. */
export interface PartnerNotificationsReadInput {
  ids?: string[];
}

export interface PartnerAlertRecipient {
  userId: string;
  name: string;
  role: 'owner' | 'manager' | 'cashier';
  /** Counter staff: the outlet they get alerts for. */
  outletName?: string;
  /** On the alert list. */
  selected: boolean;
}

/** GET /api/partner/notifications/settings. */
export interface PartnerNotificationSettings {
  /** Active logins; `selected` = gets alerts (default: the owners). */
  recipients: PartnerAlertRecipient[];
  /** The caller is on the alert list. */
  receivesAlerts: boolean;
  /** Owners choose who gets alerts. */
  canEdit: boolean;
  push: {
    /** Web Push is set up on the server. */
    configured: boolean;
    /** VAPID public key for PushManager.subscribe (when configured). */
    publicKey?: string;
    /** The caller's devices with notifications on. */
    devices: number;
  };
}

/** PUT /api/partner/notifications/settings (owners). */
export interface PartnerNotificationSettingsInput {
  recipientUserIds: string[];
}

/**
 * POST /api/partner/notifications/push-subscriptions (a browser's
 * PushSubscription.toJSON()); DELETE takes { endpoint }.
 */
export interface PartnerPushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** The Web Push payload the partner service worker shows. */
export interface PartnerPushPayload {
  title: string;
  body: string;
  /** Portal path to open on click. */
  url: string;
  /** Replaces an earlier notification with the same tag. */
  tag: string;
  kind: PartnerNotificationKind;
}
