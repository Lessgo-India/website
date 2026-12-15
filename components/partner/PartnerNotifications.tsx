'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import {
  AlertTriangle,
  BadgeIndianRupee,
  Ban,
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarX2,
  CheckCheck,
  CreditCard,
  IndianRupee,
  Loader2,
  MessageCircleQuestion,
  MessageSquareReply,
  Settings2,
} from 'lucide-react';
import { formatDateTime, formatRelative } from '@web/lib/partner/format';
import {
  badgeText,
  bellLabel,
  markedRead,
  mergeNotifications,
  NOTIFICATIONS_PAGE_SIZE,
  portalPath,
  UNREAD_POLL_MS,
} from '@web/lib/partner/notifications';
import { getUnreadNotificationCount, listPartnerNotifications, markNotificationsRead } from '@web/lib/partner/partnerApi';
import type { PartnerNotification, PartnerNotificationKind } from '@web/lib/partner/types';
import { useSignedInPartner } from './PartnerSessionProvider';
import { Dialog, EmptyState, ErrorNote, ghostButtonClass, secondaryButtonClass } from './ui';
import { usePartnerQuery } from './usePartnerQuery';

const KIND_STYLE: Record<PartnerNotificationKind, { icon: ComponentType<{ className?: string }>; tone: string }> = {
  booking_request: { icon: CalendarClock, tone: 'bg-warn-tint text-warn' },
  booking_new: { icon: CalendarCheck, tone: 'bg-ok-tint text-ok' },
  booking_advance_due: { icon: IndianRupee, tone: 'bg-warn-tint text-warn' },
  booking_auto_declined: { icon: CalendarX2, tone: 'bg-surface-2 text-ink-muted' },
  booking_payment_reported: { icon: BadgeIndianRupee, tone: 'bg-profile-tint text-profile' },
  booking_paid: { icon: CreditCard, tone: 'bg-ok-tint text-ok' },
  booking_refund_failed: { icon: AlertTriangle, tone: 'bg-down-tint text-down' },
  booking_cancelled: { icon: Ban, tone: 'bg-down-tint text-down' },
  query_new: { icon: MessageCircleQuestion, tone: 'bg-vibes-tint text-vibes' },
  query_reply: { icon: MessageSquareReply, tone: 'bg-vibes-tint text-vibes' },
};

/** Visibility and focus fire together when a tab comes back; one request is enough. */
const WAKE_GAP_MS = 5_000;

/**
 * The bell's unread count: asked for every minute while the tab is visible,
 * when it becomes visible or focused again, and when the service worker
 * shows a push.
 */
export function useUnreadNotifications(enabled: boolean) {
  const session = useSignedInPartner();
  const [unread, setUnread] = useState(0);
  const lastAsked = useRef(0);

  const refresh = useCallback(async () => {
    lastAsked.current = Date.now();
    try {
      setUnread(await getUnreadNotificationCount(session));
    } catch {
      // Keep the last count; the next poll tries again.
    }
  }, [session]);

  useEffect(() => {
    if (!enabled) return undefined;
    let timer: number | undefined;
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const wake = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastAsked.current > WAKE_GAP_MS) void refresh();
      stop();
      timer = window.setInterval(() => void refresh(), UNREAD_POLL_MS);
    };
    const handleVisibility = () => (document.visibilityState === 'visible' ? wake() : stop());
    const handleWorkerMessage = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type === 'partner:notification') void refresh();
    };
    wake();
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', handleVisibility);
    navigator.serviceWorker?.addEventListener('message', handleWorkerMessage);
    return () => {
      stop();
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', handleVisibility);
      navigator.serviceWorker?.removeEventListener('message', handleWorkerMessage);
    };
  }, [enabled, refresh]);

  return { unread, setUnread };
}

/** The bell with its unread badge ("9+" past nine). */
export function NotificationBell({
  unread,
  open,
  onOpen,
  className = '',
}: {
  unread: number;
  open: boolean;
  onOpen: () => void;
  className?: string;
}) {
  const badge = badgeText(unread);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={bellLabel(unread)}
      className={`relative inline-flex h-11 w-11 flex-none items-center justify-center rounded-md border border-line text-ink-muted hover:bg-surface-2 hover:text-ink ${className}`}
    >
      <Bell className="h-4 w-4" aria-hidden="true" />
      {badge ? (
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-vibes px-1 text-[10px] font-bold leading-none text-vibes-on ring-2 ring-surface"
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

/**
 * The signed-in login's notifications, newest first: "Mark all read", older
 * pages on demand; opening one marks it read and goes to its booking or thread.
 */
export function NotificationsDialog({ onClose, onUnread }: { onClose: () => void; onUnread: (unread: number) => void }) {
  const session = useSignedInPartner();
  const page = usePartnerQuery(async () => {
    const first = await listPartnerNotifications(session, { limit: NOTIFICATIONS_PAGE_SIZE });
    onUnread(first.unread);
    return first;
  }, `${session.user.userId}:notifications`);
  const [busy, setBusy] = useState<'older' | 'all' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const notifications = page.data?.notifications ?? [];
  const unread = page.data?.unread ?? 0;

  async function loadOlder() {
    const before = page.data?.nextBefore;
    if (!before) return;
    setBusy('older');
    setError(null);
    try {
      const older = await listPartnerNotifications(session, { before, limit: NOTIFICATIONS_PAGE_SIZE });
      page.setData((current) =>
        current
          ? {
              notifications: mergeNotifications(current.notifications, older.notifications),
              unread: older.unread,
              ...(older.nextBefore ? { nextBefore: older.nextBefore } : {}),
            }
          : current,
      );
      onUnread(older.unread);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function markAllRead() {
    setBusy('all');
    setError(null);
    try {
      const left = await markNotificationsRead(session);
      page.setData((current) => (current ? { ...current, notifications: markedRead(current.notifications), unread: left } : current));
      onUnread(left);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /** Marks it read (without holding up the link) and closes the list. */
  function opened(notification: PartnerNotification) {
    if (!notification.read) {
      const left = Math.max(0, unread - 1);
      page.setData((current) =>
        current ? { ...current, notifications: markedRead(current.notifications, [notification.id]), unread: left } : current,
      );
      onUnread(left);
      void markNotificationsRead(session, [notification.id]).then(onUnread, () => undefined);
    }
    onClose();
  }

  return (
    <Dialog
      open
      title="Notifications"
      description={page.data ? (unread ? `${unread} unread` : 'You’re all caught up.') : undefined}
      onClose={onClose}
    >
      <div className="-mt-1 mb-2 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => void markAllRead()}
          disabled={busy !== null || unread === 0}
          className={ghostButtonClass}
        >
          {busy === 'all' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCheck className="h-4 w-4" aria-hidden="true" />}
          Mark all read
        </button>
        <Link href="/partner/settings#notifications" onClick={onClose} className={ghostButtonClass}>
          <Settings2 className="h-4 w-4" aria-hidden="true" />
          Notification settings
        </Link>
      </div>

      {error ? (
        <div className="mb-3">
          <ErrorNote message={error} />
        </div>
      ) : null}

      {page.error && !page.data ? (
        <ErrorNote message={page.error} onRetry={page.reload} />
      ) : !page.data ? (
        <p role="status" className="flex items-center gap-2 py-8 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading notifications…
        </p>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          body="New bookings, advances reported, cancellations and questions from groups show up here."
        />
      ) : (
        <>
          <ul className="-mx-2 divide-y divide-line" aria-label="Notifications">
            {notifications.map((notification) => (
              <li key={notification.id}>
                <NotificationRow notification={notification} onOpen={() => opened(notification)} />
              </li>
            ))}
          </ul>
          {page.data.nextBefore ? (
            <div className="mt-3 flex justify-center">
              <button type="button" onClick={() => void loadOlder()} disabled={busy !== null} className={secondaryButtonClass}>
                {busy === 'older' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                Load older
              </button>
            </div>
          ) : null}
        </>
      )}
    </Dialog>
  );
}

function NotificationRow({ notification, onOpen }: { notification: PartnerNotification; onOpen: () => void }) {
  const { icon: Icon, tone } = KIND_STYLE[notification.kind] ?? KIND_STYLE.booking_new;
  const href = portalPath(notification.link);
  const content = (
    <>
      <span className={`mt-0.5 inline-flex h-9 w-9 flex-none items-center justify-center rounded-full ${tone}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`min-w-0 break-words text-sm text-ink ${notification.read ? 'font-semibold' : 'font-bold'}`}>
            {notification.title}
            {notification.read ? null : <span className="sr-only"> (unread)</span>}
          </span>
          <time dateTime={notification.createdAt} title={formatDateTime(notification.createdAt)} className="flex-none text-xs text-ink-muted">
            {formatRelative(notification.createdAt)}
          </time>
        </span>
        <span className="mt-0.5 line-clamp-2 block text-sm text-ink-muted">{notification.body}</span>
      </span>
      <span
        className={`mt-2 h-2.5 w-2.5 flex-none rounded-full ${notification.read ? 'bg-transparent' : 'bg-vibes'}`}
        aria-hidden="true"
      />
    </>
  );
  const rowClass = 'flex w-full gap-3 rounded-md px-2 py-3 text-left';
  return href ? (
    <Link href={href} onClick={onOpen} className={`${rowClass} transition-colors hover:bg-surface-2`}>
      {content}
    </Link>
  ) : (
    <div className={rowClass}>{content}</div>
  );
}
