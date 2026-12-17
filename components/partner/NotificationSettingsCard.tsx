'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, BellRing, Loader2, Save, Send, Smartphone } from 'lucide-react';
import { PARTNER_PORTAL_CONFIG, PARTNER_SUPPORT_EMAIL } from '@web/lib/partner/config';
import { pushDeviceState, type PushDeviceState } from '@web/lib/partner/notifications';
import { getNotificationSettings, listPartnerNotifications, saveNotificationSettings } from '@web/lib/partner/partnerApi';
import {
  currentPushSubscription,
  notificationPermission,
  pushSupported,
  requestNotificationPermission,
  showLocalNotification,
  syncPushSubscription,
  turnOffPush,
  turnOnPush,
} from '@web/lib/partner/pushDevice';
import type { PartnerAlertRecipient, PartnerNotificationSettings, PartnerRole } from '@web/lib/partner/types';
import { usePartnerPwa } from './PartnerPwaProvider';
import { useSignedInPartner } from './PartnerSessionProvider';
import { Card, DemoTag, ErrorNote, hintClass, primaryButtonClass, secondaryButtonClass, SuccessNote } from './ui';
import { usePartnerQuery } from './usePartnerQuery';

const ROLE_LABEL: Record<PartnerRole, string> = { owner: 'Owner', manager: 'Manager', cashier: 'Counter staff' };
const ROLE_ORDER: Record<PartnerRole, number> = { owner: 0, manager: 1, cashier: 2 };

/** Owners first, then managers and counter staff, each by name. */
function byRole(a: PartnerAlertRecipient, b: PartnerAlertRecipient): number {
  return ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name);
}

/**
 * Settings → Notifications: who gets booking and question alerts (owners
 * choose), whether this login does, and Web Push on this device.
 */
export default function NotificationSettingsCard() {
  const session = useSignedInPartner();
  const settings = usePartnerQuery(() => getNotificationSettings(session), `${session.user.userId}:notification-settings`);
  const { setData } = settings;
  const setDevices = useCallback(
    (devices: number) => setData((current) => (current ? { ...current, push: { ...current.push, devices } } : current)),
    [setData],
  );

  return (
    <div id="notifications" className="scroll-mt-24 xl:col-span-2">
      <Card title="Notifications" action={PARTNER_PORTAL_CONFIG.useDummyData ? <DemoTag /> : undefined}>
        {settings.error && !settings.data ? <ErrorNote message={settings.error} onRetry={settings.reload} /> : null}
        {!settings.data ? (
          settings.error ? null : (
            <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading notification settings…
            </p>
          )
        ) : (
          <>
            <YourAlerts settings={settings.data} />
            <div className="mt-5 grid grid-cols-1 gap-6 border-t border-line pt-5 lg:grid-cols-2">
              <AlertRecipients settings={settings.data} onSaved={(next) => setData(() => next)} />
              <ThisDevice settings={settings.data} onDevices={setDevices} />
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

function YourAlerts({ settings }: { settings: PartnerNotificationSettings }) {
  const { user } = useSignedInPartner();
  const me = settings.recipients.find((recipient) => recipient.userId === user.userId);
  const Icon = settings.receivesAlerts ? BellRing : BellOff;
  return (
    <div className="flex items-start gap-3">
      <span
        className={`inline-flex h-11 w-11 flex-none items-center justify-center rounded-md ${
          settings.receivesAlerts ? 'bg-ok-tint text-ok' : 'bg-surface-2 text-ink-muted'
        }`}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div>
        <p className="text-sm font-semibold text-ink">
          {!settings.receivesAlerts
            ? 'You don’t get booking and question alerts'
            : user.role === 'cashier'
              ? `You get alerts for bookings at ${me?.outletName ?? 'your outlet'}`
              : 'You get booking and question alerts'}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          New bookings, advances reported, guest cancellations and questions from groups go to the bell (top of the portal) of
          everyone on the alert list, and to their devices with notifications on.
          {settings.receivesAlerts
            ? ''
            : settings.canEdit
              ? ' Tick yourself below to get them.'
              : ' Ask the account owner to add you.'}
        </p>
      </div>
    </div>
  );
}

function AlertRecipients({
  settings,
  onSaved,
}: {
  settings: PartnerNotificationSettings;
  onSaved: (settings: PartnerNotificationSettings) => void;
}) {
  const session = useSignedInPartner();
  const recipients = [...settings.recipients].sort(byRole);
  const saved = settings.recipients.filter((recipient) => recipient.selected).map((recipient) => recipient.userId);
  const [chosen, setChosen] = useState<string[]>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const changed = chosen.length !== saved.length || chosen.some((userId) => !saved.includes(userId));
  const owners = recipients.filter((recipient) => recipient.role === 'owner').map((recipient) => recipient.name);

  function toggle(userId: string, selected: boolean) {
    setDone(false);
    setChosen((current) => (selected ? [...current, userId] : current.filter((id) => id !== userId)));
  }

  async function save() {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const next = await saveNotificationSettings(session, { recipientUserIds: chosen });
      setChosen(next.recipients.filter((recipient) => recipient.selected).map((recipient) => recipient.userId));
      onSaved(next);
      setDone(true);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="alert-recipients-title">
      <h3 id="alert-recipients-title" className="text-sm font-semibold text-ink">
        Who gets alerts
      </h3>
      <p className={hintClass}>Counter staff only get bookings at their own outlet, never questions.</p>
      <ul className="mt-3 space-y-1">
        {recipients.map((recipient) => {
          const selected = settings.canEdit ? chosen.includes(recipient.userId) : recipient.selected;
          const details = (
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ink">
                {recipient.name}
                {recipient.userId === session.user.userId ? <span className="ml-1.5 text-xs font-normal text-ink-muted">(you)</span> : null}
              </span>
              <span className="block text-xs text-ink-muted">
                {ROLE_LABEL[recipient.role]}
                {recipient.role === 'cashier' ? ` · bookings at ${recipient.outletName ?? 'their outlet'} only` : ''}
              </span>
            </span>
          );
          return (
            <li key={recipient.userId}>
              {settings.canEdit ? (
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-surface-2">
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={busy}
                    onChange={(event) => toggle(recipient.userId, event.target.checked)}
                    className="mt-1 h-4 w-4 flex-none accent-[var(--profile)]"
                  />
                  {details}
                </label>
              ) : (
                <div className="flex items-start justify-between gap-3 px-2 py-2">
                  {details}
                  <span
                    className={`inline-flex flex-none rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      selected ? 'bg-ok-tint text-ok' : 'bg-surface-2 text-ink-muted'
                    }`}
                  >
                    {selected ? 'Gets alerts' : 'No alerts'}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {settings.canEdit ? (
        <>
          {chosen.length === 0 ? (
            <p className="mt-2 text-xs font-medium text-warn">Nobody will get booking and question alerts.</p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void save()} disabled={busy || !changed} className={secondaryButtonClass}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Save
            </button>
            {done && !changed ? <SuccessNote>Saved — new alerts follow this list.</SuccessNote> : null}
          </div>
          {error ? (
            <div className="mt-3">
              <ErrorNote message={error} />
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-3 text-xs text-ink-muted">
          Only the account owner{owners.length ? ` (${owners.join(', ')})` : ''} can change who gets alerts.
        </p>
      )}
    </section>
  );
}

interface BrowserPush {
  secure: boolean;
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}

const DEVICE_TEXT: Record<Exclude<PushDeviceState, 'on' | 'off'>, string> = {
  insecure: 'Notifications need the portal over HTTPS.',
  ios_install:
    'On iPhone and iPad, notifications only work in the Partner app on your Home Screen: in Safari, tap Share, then Add to Home Screen, open Lessgo Partners from your Home Screen and turn them on there.',
  unsupported:
    'This browser can’t show the portal’s notifications. Use Chrome, Edge, Firefox or Safari (on iPhone and iPad: iOS 16.4 or later, from the Home Screen).',
  not_configured: 'Device notifications aren’t switched on for the portal yet. New alerts still show under the bell.',
  denied: 'Notifications are blocked for this site. Allow them in your browser’s site settings, then reload this page.',
};

function ThisDevice({ settings, onDevices }: { settings: PartnerNotificationSettings; onDevices: (devices: number) => void }) {
  const session = useSignedInPartner();
  const pwa = usePartnerPwa();
  const demo = PARTNER_PORTAL_CONFIG.useDummyData;
  const [browser, setBrowser] = useState<BrowserPush | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const synced = useRef(false);
  const publicKey = settings.push.publicKey;

  useEffect(() => {
    let cancelled = false;
    void currentPushSubscription().then((subscription) => {
      if (cancelled) return;
      setBrowser({
        secure: window.isSecureContext,
        supported: pushSupported(),
        permission: notificationPermission(),
        subscribed: Boolean(subscription),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [pwa.registration]);

  const state = browser
    ? pushDeviceState({
        ...browser,
        ios: pwa.ios,
        standalone: pwa.standalone,
        // The demo can't push; it shows a local notification instead.
        configured: demo || (settings.push.configured && !!publicKey),
        subscribed: !demo && browser.subscribed,
      })
    : null;

  // A browser that's on may have been dropped by the server, or still belong
  // to a login that used it before: register it for this login once.
  useEffect(() => {
    if (demo || state !== 'on' || synced.current) return;
    synced.current = true;
    void syncPushSubscription(session).then(
      (devices) => {
        if (devices !== null) onDevices(devices);
      },
      () => undefined,
    );
  }, [demo, onDevices, session, state]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      setMessage(await action());
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBrowser((current) => (current ? { ...current, permission: notificationPermission() } : current));
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      onDevices(await turnOnPush(session, publicKey ?? ''));
      synced.current = true;
      setBrowser((current) => (current ? { ...current, subscribed: true } : current));
      return settings.receivesAlerts
        ? 'Notifications are on for this device.'
        : 'Notifications are on for this device. You’re not on the alert list yet, so nothing is sent until you are.';
    });

  const turnOff = () =>
    run(async () => {
      const devices = await turnOffPush(session);
      if (devices !== null) onDevices(devices);
      setBrowser((current) => (current ? { ...current, subscribed: false } : current));
      return 'Notifications are off for this device.';
    });

  const sendSample = () =>
    run(async () => {
      // Asked first, while the click still counts as the user's (Safari needs that).
      await requestNotificationPermission();
      const [latest] = (await listPartnerNotifications(session, { limit: 1 })).notifications;
      await showLocalNotification(
        latest
          ? { title: latest.title, body: latest.body, url: latest.link, tag: 'partner-demo-sample' }
          : {
              title: 'Lessgo Partners',
              body: 'This is how booking and question alerts look on this device.',
              url: '/partner/settings#notifications',
              tag: 'partner-demo-sample',
            },
      );
      return 'Sent a sample of your latest alert. Open it to go to its booking or question, like a real one.';
    });

  const devices = settings.push.devices;
  return (
    <section aria-labelledby="this-device-title" aria-busy={!state}>
      <h3 id="this-device-title" className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Smartphone className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        This device
      </h3>
      {!state ? (
        <p role="status" className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Checking this browser…
        </p>
      ) : demo ? (
        <>
          <p className="mt-2 text-sm text-ink-muted">
            The demo can’t send to your devices — on the live portal, you turn notifications on here and alerts reach this
            device even when the portal is closed.
          </p>
          {state === 'on' || state === 'off' ? (
            <button type="button" onClick={() => void sendSample()} disabled={busy} className={`${secondaryButtonClass} mt-3`}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              Send a sample notification
            </button>
          ) : (
            <p className="mt-2 text-sm text-ink">{DEVICE_TEXT[state]}</p>
          )}
        </>
      ) : state === 'on' || state === 'off' ? (
        <>
          <p className="mt-2 flex items-center gap-2 text-sm text-ink">
            {state === 'on' ? (
              <Bell className="h-4 w-4 flex-none text-ok" aria-hidden="true" />
            ) : (
              <BellOff className="h-4 w-4 flex-none text-ink-muted" aria-hidden="true" />
            )}
            {state === 'on' ? 'Notifications are on for this device.' : 'Notifications are off for this device.'}
          </p>
          <p className={hintClass}>
            {state === 'on'
              ? 'Alerts arrive here even when the portal is closed.'
              : 'Turn them on to get alerts here even when the portal is closed. Your browser asks for permission first.'}
          </p>
          <div className="mt-3">
            {state === 'on' ? (
              <button type="button" onClick={() => void turnOff()} disabled={busy} className={secondaryButtonClass}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BellOff className="h-4 w-4" aria-hidden="true" />}
                Turn off
              </button>
            ) : (
              <button type="button" onClick={() => void turnOn()} disabled={busy} className={primaryButtonClass}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BellRing className="h-4 w-4" aria-hidden="true" />}
                Turn on notifications
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink">{DEVICE_TEXT[state]}</p>
      )}
      {!demo && devices > 0 ? (
        <p className="mt-3 text-xs text-ink-muted">
          On for {devices} device{devices === 1 ? '' : 's'} of yours (up to 10). Signing out turns this one off.
        </p>
      ) : null}
      {state === 'denied' || state === 'unsupported' ? (
        <p className="mt-2 text-xs text-ink-muted">Stuck? Email {PARTNER_SUPPORT_EMAIL}.</p>
      ) : null}
      <div aria-live="polite">
        {message ? (
          <div className="mt-3">
            <SuccessNote>{message}</SuccessNote>
          </div>
        ) : null}
        {error ? (
          <div className="mt-3">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
