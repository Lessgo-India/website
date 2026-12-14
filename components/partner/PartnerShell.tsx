'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
  CalendarCheck,
  Ellipsis,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MessagesSquare,
  PanelsTopLeft,
  PlugZap,
  Plus,
  Receipt,
  RefreshCw,
  ScanLine,
  Settings,
  Store,
  WifiOff,
} from 'lucide-react';
import { ThemeToggle } from '@ui/ThemeToggle';
import { PARTNER_PORTAL_CONFIG } from '@web/lib/partner/config';
import { salesLabel } from '@web/lib/partner/channels';
import { can, hasFeature, type PartnerFeature, type PartnerPermission } from '@web/lib/partner/rules';
import type { PartnerRole } from '@web/lib/partner/types';
import { NotificationBell, NotificationsDialog, useUnreadNotifications } from './PartnerNotifications';
import { usePartnerPwa } from './PartnerPwaProvider';
import { usePartnerSession, useSignedInPartner } from './PartnerSessionProvider';
import { BrandAvatar, DemoTag, PortalMark } from './ui';

interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission: PartnerPermission;
  /** Only for partners whose redemption channels include this area. */
  feature?: PartnerFeature;
  /** Shorter label for the phone tab bar. */
  mobileLabel?: string;
}

// The partner type (redemption channels, set at onboarding) decides which
// areas exist: outlets, the Redeem counter and venue bookings for in-store
// partners, Orders / Bookings and Integrations for online ones. Every partner
// has a Partner page and answers queries from groups.
const NAVIGATION: readonly NavItem[] = [
  { href: '/partner/dashboard', label: 'Overview', icon: LayoutDashboard, permission: 'overview' },
  { href: '/partner/campaigns', label: 'Campaigns', icon: Megaphone, permission: 'campaigns' },
  { href: '/partner/redeem', label: 'Redeem', icon: ScanLine, permission: 'redeem', feature: 'redeem' },
  { href: '/partner/sales', label: 'Orders', icon: Receipt, permission: 'sales', feature: 'sales' },
  { href: '/partner/outlets', label: 'Outlets', icon: Store, permission: 'outlets', feature: 'outlets' },
  { href: '/partner/page', label: 'Partner page', icon: PanelsTopLeft, permission: 'venue', feature: 'venue_page', mobileLabel: 'Page' },
  { href: '/partner/venue-bookings', label: 'Venue bookings', icon: CalendarCheck, permission: 'bookings', feature: 'bookings', mobileLabel: 'Bookings' },
  { href: '/partner/queries', label: 'Queries', icon: MessagesSquare, permission: 'queries', feature: 'queries' },
  { href: '/partner/integrations', label: 'Integrations', icon: PlugZap, permission: 'integrations', feature: 'integrations', mobileLabel: 'Connect' },
  { href: '/partner/settings', label: 'Settings', icon: Settings, permission: 'settings' },
];

const ROLE_LABEL: Record<PartnerRole, string> = { owner: 'Owner', manager: 'Manager', cashier: 'Counter staff' };

const MOBILE_COLUMNS = ['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5', 'grid-cols-6'];
/** Phone tab bar slots; beyond this the last slot becomes "More". */
const MAX_TABS = 6;

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function PartnerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const session = useSignedInPartner();
  const { signOut } = usePartnerSession();
  const pwa = usePartnerPwa();
  const [signingOut, setSigningOut] = useState(false);
  const alerts = can(session.user.role, 'notifications');
  const { unread, setUnread } = useUnreadNotifications(alerts);
  const [inboxOpen, setInboxOpen] = useState(false);
  const channels = session.partner.channels;
  const items = NAVIGATION.filter(
    (item) => can(session.user.role, item.permission) && (!item.feature || hasFeature(channels, item.feature)),
  ).map((item) => (item.href === '/partner/sales' ? { ...item, label: salesLabel(channels) ?? item.label } : item));
  // Phones: Settings lives in the header, and past six tabs the rest move under "More".
  const tabItems = items.filter((item) => item.href !== '/partner/settings');
  const overflowing = tabItems.length > MAX_TABS;
  const visibleTabs = overflowing ? tabItems.slice(0, MAX_TABS - 1) : tabItems;
  const moreItems = overflowing ? tabItems.slice(MAX_TABS - 1) : [];
  const moreActive = moreItems.some((item) => isActive(pathname, item.href));
  const tabColumns = visibleTabs.length + (overflowing ? 1 : 0);
  const tabLabel = (item: NavItem) =>
    item.mobileLabel && !tabItems.some((other) => other !== item && (other.mobileLabel ?? other.label) === item.mobileLabel)
      ? item.mobileLabel
      : item.label;
  const settingsActive = isActive(pathname, '/partner/settings');
  const current = items.find((item) => isActive(pathname, item.href)) ?? items[0];

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    await signOut();
  }

  return (
    <div className="min-h-screen min-h-dvh bg-bg text-ink lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen h-dvh flex-col border-r border-line bg-surface lg:flex">
        <div className="border-b border-line px-5 py-5">
          <PortalMark />
        </div>
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <BrandAvatar partner={session.partner} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold text-ink">{session.partner.brandName}</p>
            <p className="truncate text-xs text-ink-muted">
              {session.user.name} · {ROLE_LABEL[session.user.role]}
            </p>
          </div>
          {alerts ? <NotificationBell unread={unread} open={inboxOpen} onOpen={() => setInboxOpen(true)} /> : null}
        </div>
        {can(session.user.role, 'campaigns.write') ? (
          <div className="px-3 pt-4">
            <Link
              href="/partner/campaigns/new"
              className="gradient-brand flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition-transform duration-200 ease-spring hover:-translate-y-px"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New campaign
            </Link>
          </div>
        ) : null}
        <nav aria-label="Partner portal" className="space-y-1 px-3 py-4">
          {items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors ${
                  active ? 'bg-ink text-bg' : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
                }`}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line p-3">
          <p className="flex items-center gap-2 px-2 text-xs text-ink-muted">
            <span
              className={`h-2 w-2 rounded-full ${pwa.online ? 'bg-ok' : 'bg-down'}`}
              aria-hidden="true"
            />
            {pwa.online ? 'Connected' : 'Offline'}
          </p>
          {PARTNER_PORTAL_CONFIG.useDummyData ? (
            <p className="flex items-center gap-2 px-2 text-xs text-ink-muted">
              <DemoTag /> Nothing reaches real users.
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <ThemeToggle className="rounded-md" />
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-line text-sm font-semibold text-ink-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="partner-safe-top sticky top-0 z-40 flex items-center gap-3 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
          <BrandAvatar partner={session.partner} size={34} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-extrabold">{current?.label ?? 'Partners'}</p>
            <p className="truncate text-xs text-ink-muted">
              {session.partner.brandName}
              {!pwa.online ? ' · Offline' : ''}
            </p>
          </div>
          {alerts ? <NotificationBell unread={unread} open={inboxOpen} onOpen={() => setInboxOpen(true)} /> : null}
          <ThemeToggle className="rounded-md" />
          <Link
            href="/partner/settings"
            aria-current={settingsActive ? 'page' : undefined}
            className={`inline-flex h-11 w-11 flex-none items-center justify-center rounded-md border border-line hover:bg-surface-2 hover:text-ink ${
              settingsActive ? 'bg-surface-2 text-ink' : 'text-ink-muted'
            }`}
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Settings</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-md border border-line text-ink-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">Sign out</span>
          </button>
        </header>

        <div aria-live="polite" aria-atomic="true">
          {!pwa.online ? (
            <div className="flex items-center justify-center gap-2 border-b border-warn bg-warn-tint px-4 py-3 text-sm font-semibold text-ink">
              <WifiOff className="h-4 w-4 text-warn" aria-hidden="true" />
              Offline. Reconnect to refresh data or complete actions.
            </div>
          ) : null}
          {pwa.updateAvailable ? (
            <div className="flex flex-wrap items-center justify-center gap-3 border-b border-profile bg-profile-tint px-4 py-3 text-sm text-ink">
              <span>A new Partner Portal version is ready.</span>
              <button
                type="button"
                onClick={pwa.activateUpdate}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-ink px-4 font-semibold text-bg"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Reload
              </button>
            </div>
          ) : null}
        </div>

        <main className="partner-content mx-auto w-full max-w-container">{children}</main>
      </div>

      <nav
        aria-label="Partner portal"
        className={`partner-bottom-nav fixed inset-x-0 bottom-0 z-50 grid border-t border-line bg-surface/95 backdrop-blur lg:hidden ${MOBILE_COLUMNS[tabColumns]}`}
      >
        {visibleTabs.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-md font-semibold ${
                tabColumns > 5 ? 'text-[10px]' : 'text-[11px]'
              } ${active ? 'text-ink' : 'text-ink-muted'}`}
            >
              <item.icon className={`h-5 w-5 ${active ? 'text-profile' : ''}`} aria-hidden="true" />
              <span className="max-w-full truncate px-0.5">{tabLabel(item)}</span>
            </Link>
          );
        })}
        {overflowing ? <MoreTabs items={moreItems} active={moreActive} pathname={pathname} /> : null}
      </nav>

      {inboxOpen ? <NotificationsDialog onClose={() => setInboxOpen(false)} onUnread={setUnread} /> : null}
    </div>
  );
}

/** The phone tab bar's last slot when there are more areas than fit. */
function MoreTabs({ items, active, pathname }: { items: readonly NavItem[]; active: boolean; pathname: string }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="partner-more-tabs"
        onClick={() => setOpen((value) => !value)}
        className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-md text-[10px] font-semibold ${
          active || open ? 'text-ink' : 'text-ink-muted'
        }`}
      >
        <Ellipsis className={`h-5 w-5 ${active ? 'text-profile' : ''}`} aria-hidden="true" />
        More
      </button>
      {open ? (
        <div
          ref={panelRef}
          id="partner-more-tabs"
          className="absolute bottom-full right-2 mb-2 w-60 rounded-lg border border-line-strong bg-surface p-1.5 shadow-pop"
        >
          <ul>
            {items.map((item) => {
              const current = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className={`flex min-h-12 items-center gap-3 rounded-md px-3 text-sm font-semibold ${
                      current ? 'bg-ink text-bg' : 'text-ink hover:bg-surface-2'
                    }`}
                  >
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </>
  );
}
