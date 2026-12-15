'use client';

import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, X } from 'lucide-react';
import { site } from '@content/site';
import { CHANNEL_DETAILS, INTEGRATION_STATUS_DETAILS } from '@web/lib/partner/channels';
import type { CampaignStatus, IntegrationStatus, PartnerAccount, RedemptionChannel } from '@web/lib/partner/types';

export const inputClass =
  'w-full min-h-11 rounded-md border border-line-strong bg-bg-elev px-3.5 text-sm text-ink ' +
  'placeholder:text-ink-faint focus:border-transparent focus:outline-none focus:ring-2 focus:ring-profile ' +
  'disabled:opacity-60';

export const labelClass = 'mb-1.5 block text-sm font-semibold text-ink';

/** inputClass at another width (a second width utility wouldn't reliably beat w-full). */
export function inputClassWithWidth(width: string): string {
  return inputClass.replace('w-full', width);
}

export const hintClass = 'mt-1 text-xs text-ink-muted';

export const primaryButtonClass =
  'gradient-brand inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold ' +
  'text-white transition-transform duration-200 ease-spring hover:-translate-y-px active:scale-[0.97] ' +
  'disabled:pointer-events-none disabled:opacity-55';

export const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line-strong px-5 text-sm ' +
  'font-semibold text-ink transition-colors hover:bg-surface-2 disabled:pointer-events-none disabled:opacity-55';

export const ghostButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-semibold text-ink-muted ' +
  'transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-55';

export function PortalMark({ subtitle = 'Partners' }: { subtitle?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={site.logo} alt="" width={32} height={32} className="h-8 w-8 object-contain" />
      <span className="leading-tight">
        <span className="block font-display text-base font-extrabold tracking-tight text-ink">
          Less<span className="text-gradient">go</span>
        </span>
        <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
          {subtitle}
        </span>
      </span>
    </span>
  );
}

export function BrandAvatar({
  partner,
  size = 40,
}: {
  partner: Pick<PartnerAccount, 'logoUrl' | 'logoEmoji' | 'brandColor' | 'brandName'>;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex flex-none items-center justify-center overflow-hidden rounded-full bg-surface-2"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.48,
        boxShadow: `0 0 0 2px var(--surface), 0 0 0 4px ${partner.brandColor}`,
      }}
    >
      {partner.logoEmoji}
      {partner.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={partner.logoUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1 text-sm text-ink-muted">{eyebrow}</div> : null}
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {description ? <p className="mt-1 max-w-prose text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div> : null}
    </header>
  );
}

export function Card({
  children,
  className = '',
  title,
  action,
}: {
  children: ReactNode;
  className?: string;
  title?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className={`rounded-lg border border-line bg-surface p-5 shadow-soft ${className}`}>
      {title || action ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title ? <h2 className="font-display text-base font-bold text-ink">{title}</h2> : <span />}
          {action ? <div className="max-w-full">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  accent = 'text-profile',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
        {Icon ? <Icon className={`h-4 w-4 ${accent}`} aria-hidden="true" /> : null}
      </div>
      <p className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

const STATUS_STYLE: Record<CampaignStatus, { label: string; className: string }> = {
  live: { label: 'Live', className: 'bg-ok-tint text-ok' },
  paused: { label: 'Paused', className: 'bg-warn-tint text-warn' },
  scheduled: { label: 'Scheduled', className: 'bg-groups-tint text-groups' },
  in_review: { label: 'In review', className: 'bg-profile-tint text-profile' },
  rejected: { label: 'Changes needed', className: 'bg-down-tint text-down' },
  // Partners only get drafts by withdrawing a campaign from review.
  draft: { label: 'Withdrawn', className: 'bg-surface-2 text-ink-muted' },
  ended: { label: 'Ended', className: 'bg-surface-2 text-ink-muted' },
};

export function StatusPill({ status }: { status: CampaignStatus }) {
  const style = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style.className}`}>
      {status === 'live' ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {style.label}
    </span>
  );
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-ink-muted" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorNote({ message, onRetry, details }: { message: string; onRetry?: () => void; details?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-down bg-down-tint px-4 py-3 text-sm text-ink">
      <AlertTriangle className="h-4 w-4 flex-none text-down" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {message}
        {details ? <div className="mt-1">{details}</div> : null}
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={ghostButtonClass}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

/** ErrorNote details for 409 bookings_exist: the bookings a change would move off the slots. */
export function AffectedBookingRefs({ refs }: { refs: readonly string[] }) {
  return (
    <>
      <span className="text-ink-muted">Affected bookings: </span>
      {refs.map((ref, index) => (
        <span key={ref}>
          {index > 0 ? ', ' : ''}
          <span className="font-mono text-xs font-semibold">{ref}</span>
        </span>
      ))}{' '}
      ·{' '}
      <Link href="/partner/venue-bookings" className="font-semibold text-profile hover:underline">
        See bookings
      </Link>
    </>
  );
}

/** Modal confirmation for actions that can't be undone; Escape and "Cancel" back out. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy = false,
  destructive = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const latest = useRef({ busy, onCancel });

  useEffect(() => {
    latest.current = { busy, onCancel };
  });

  // Keyed on `open` only, so re-renders while open don't move focus around.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !latest.current.busy) {
        event.preventDefault();
        latest.current.onCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 p-3 sm:items-center sm:p-6">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="partner-confirm-title"
        aria-describedby="partner-confirm-body"
        className="w-full max-w-md rounded-lg border border-line-strong bg-surface p-5 shadow-pop sm:p-6"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-md bg-warn-tint text-warn">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 id="partner-confirm-title" className="mt-4 font-display text-xl font-bold text-ink">
          {title}
        </h2>
        <div id="partner-confirm-body" className="mt-2 text-sm leading-6 text-ink-muted">
          {body}
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className={secondaryButtonClass}>
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={
              destructive
                ? 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-down px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-55'
                : primaryButtonClass
            }
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-line-strong px-6 py-12 text-center">
      <Icon className="h-8 w-8 text-ink-faint" aria-hidden="true" />
      <p className="mt-3 font-display text-lg font-bold text-ink">{title}</p>
      {body ? <p className="mt-1 max-w-sm text-sm text-ink-muted">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function DemoTag({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border border-gold-line bg-gold-tint px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-gold ${className}`}
    >
      Demo data
    </span>
  );
}

// Ink text on the tint: the accent colours themselves are too light for 11px text.
const CHANNEL_STYLE: Record<RedemptionChannel, string> = {
  in_store: 'bg-groups-tint text-ink',
  online_code: 'bg-vibes-tint text-ink',
  api_booking: 'bg-events-tint text-ink',
};

/** "📍 In-store", "🛒 Online checkout", "🎟️ Bookings via API". */
export function ChannelBadge({ channel, className = '' }: { channel: RedemptionChannel; className?: string }) {
  const detail = CHANNEL_DETAILS[channel];
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${CHANNEL_STYLE[channel]} ${className}`}
    >
      <span aria-hidden="true">{detail.emoji}</span>
      {detail.label}
    </span>
  );
}

const INTEGRATION_TONE: Record<'neutral' | 'warn' | 'info' | 'ok', string> = {
  neutral: 'bg-surface-2 text-ink-muted',
  warn: 'bg-warn-tint text-warn',
  info: 'bg-profile-tint text-profile',
  ok: 'bg-ok-tint text-ok',
};

export function IntegrationStatusBadge({ status }: { status: IntegrationStatus }) {
  const detail = INTEGRATION_STATUS_DETAILS[status];
  return (
    <span
      title={detail.summary}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${INTEGRATION_TONE[detail.tone]}`}
    >
      {status === 'live' ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {detail.label}
    </span>
  );
}

export function SuccessNote({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-ok">
      <CheckCircle2 className="h-4 w-4 flex-none" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Copies `value`; says "Copied" for a moment (falls back to execCommand outside secure contexts). */
export function CopyButton({
  value,
  label = 'Copy',
  srLabel,
  className = 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-2',
}: {
  value: string;
  label?: string;
  /** What's copied, for screen readers, e.g. "the temporary password". */
  srLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button type="button" onClick={() => void copy()} className={className}>
      {copied ? <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
      {srLabel && !copied ? <span className="sr-only"> {srLabel}</span> : null}
    </button>
  );
}

/** On/off control; name it with `label` or point `labelledBy` at visible text. */
export function Switch({
  checked,
  onChange,
  label,
  labelledBy,
  describedBy,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 flex-none rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'border-profile bg-profile' : 'border-line-strong bg-surface-2'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`}
      />
    </button>
  );
}

/** Multi-select pill (amenities, weekdays, status filters). */
export function ToggleChip({
  pressed,
  onClick,
  disabled = false,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
        pressed ? 'border-profile bg-profile-tint text-ink' : 'border-line-strong text-ink-muted hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

/** Single choice from a few options; arrow keys move between them (ARIA radio group). */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap gap-1 rounded-full border border-line bg-bg-elev p-1">
      {options.map((option, index) => {
        const checked = index === selected;
        return (
          <button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`min-h-9 rounded-full px-3.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${
              checked ? 'bg-ink text-bg' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal for details and short forms: a bottom sheet on phones, centred from
 * `sm`. Escape, the close button and the backdrop dismiss it unless `busy`;
 * focus stays inside and returns to the opener on close.
 */
export function Dialog({
  open,
  title,
  description,
  onClose,
  busy = false,
  wide = false,
  footer,
  children,
}: {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ busy, onClose });

  useEffect(() => {
    latest.current = { busy, onClose };
  });

  // Keyed on `open` only, so re-renders while open don't move focus around.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !latest.current.busy) {
        event.preventDefault();
        latest.current.onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-lg border border-line-strong bg-surface shadow-pop focus:outline-none sm:rounded-lg ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-bold text-ink">
              {title}
            </h2>
            {description ? (
              <div id={descriptionId} className="mt-0.5 text-sm text-ink-muted">
                {description}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-line px-5 pt-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
