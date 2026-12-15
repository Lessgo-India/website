'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, ExternalLink, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatDateTime, formatTimeOfDay } from '@web/lib/partner/format';
import {
  CASHFREE_SUPPORT_URL,
  onboardingReturnNote,
  ONLINE_PAYMENTS_STATUS_COPY,
  onlinePaymentsModeLabel,
  onlinePaymentsStartProblems,
} from '@web/lib/partner/onlinePayments';
import {
  getOnlinePaymentsOnboardingLink,
  PartnerApiError,
  refreshOnlinePayments,
  startOnlinePayments,
} from '@web/lib/partner/partnerApi';
import type { OnlinePaymentsView } from '@web/lib/partner/types';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  Card,
  ErrorNote,
  hintClass,
  inputClass,
  labelClass,
  LoadingBlock,
  primaryButtonClass,
  secondaryButtonClass,
  SuccessNote,
} from './ui';

/** The card's element id, for "Set up online payments" links in the setup form. */
export const ONLINE_PAYMENTS_ANCHOR = 'online-payments';

type Busy = 'start' | 'link' | 'refresh' | null;

/**
 * Owner-only: the partner's Cashfree account for online advances. Lessgo
 * creates it (Start), the owner verifies the business on Cashfree's page
 * (valid about an hour) and it turns active once Cashfree approves.
 *
 * `returned`: Cashfree just sent the owner back here
 * (?payments=onboarding) — the card re-checks the account once and says
 * where it stands. Hidden where Lessgo doesn't take online payments.
 */
export default function OnlinePaymentsCard({
  view,
  error: loadError,
  onRetry,
  onChange,
  returned,
  onReturnHandled,
}: {
  view: OnlinePaymentsView | null;
  error: string | null;
  onRetry: () => void;
  onChange: (view: OnlinePaymentsView) => void;
  returned: boolean;
  onReturnHandled: () => void;
}) {
  const session = useSignedInPartner();
  const anchor = useRef<HTMLDivElement>(null);
  // Back from Cashfree, the card starts out re-checking the account.
  const [busy, setBusy] = useState<Busy>(returned ? 'refresh' : null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; expiresAt?: string } | null>(null);
  const [legalName, setLegalName] = useState(session.partner.legalName);
  const [email, setEmail] = useState(session.user.email);
  const [phone, setPhone] = useState(session.user.phone ?? '');
  const checkedReturn = useRef(false);

  // Back from Cashfree's verification page: re-check the account once.
  useEffect(() => {
    if (!returned || checkedReturn.current) return;
    checkedReturn.current = true;
    anchor.current?.scrollIntoView({ block: 'start' });
    void (async () => {
      try {
        const next = await refreshOnlinePayments(session);
        onChange(next);
        setNote(onboardingReturnNote(next.status));
      } catch (caught) {
        setError((caught as Error).message);
      } finally {
        setBusy(null);
        onReturnHandled();
      }
    })();
  }, [onChange, onReturnHandled, returned, session]);

  if (view && !view.available) return null;

  async function start(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNote(null);
    const problems = onlinePaymentsStartProblems({ legalName, email, phone });
    if (problems.length > 0) {
      setError(problems.join(' '));
      return;
    }
    setBusy('start');
    try {
      const next = await startOnlinePayments(session, { legalName: legalName.trim(), email: email.trim(), phone: phone.trim() });
      onChange(next);
      if (next.status === 'active') setNote(onboardingReturnNote('active'));
    } catch (caught) {
      const message = (caught as Error).message;
      setError(
        caught instanceof PartnerApiError && caught.code === 'merchant_email_taken'
          ? `${message} Try another email address.`
          : message,
      );
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    setError(null);
    setNote(null);
    setBusy('link');
    try {
      const result = await getOnlinePaymentsOnboardingLink(session);
      onChange(result.onlinePayments);
      if (result.link) {
        setLink(result.link);
        // Also shown as a link below, in case the browser blocks the new tab.
        window.open(result.link.url, '_blank', 'noopener,noreferrer');
      } else if (result.onlinePayments.status === 'active') {
        setNote(onboardingReturnNote('active'));
      }
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function check() {
    setError(null);
    setNote(null);
    setBusy('refresh');
    try {
      const next = await refreshOnlinePayments(session);
      onChange(next);
      setNote(
        next.status === 'pending'
          ? 'Still waiting for Cashfree to approve your account.'
          : next.status === 'active'
            ? onboardingReturnNote('active')
            : ONLINE_PAYMENTS_STATUS_COPY[next.status].title,
      );
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const mode = onlinePaymentsModeLabel(view?.mode);
  const copy = view ? ONLINE_PAYMENTS_STATUS_COPY[view.status] : null;
  const account = view?.account;
  const checkButton = (
    <button type="button" onClick={() => void check()} disabled={busy !== null} className={secondaryButtonClass}>
      {busy === 'refresh' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
      Check status
    </button>
  );

  return (
    <div id={ONLINE_PAYMENTS_ANCHOR} ref={anchor} className="scroll-mt-24">
      <Card
        title="Online payments"
        action={
          mode ? (
            <span className="inline-flex items-center whitespace-nowrap rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              {mode}
            </span>
          ) : (
            <span className="text-xs text-ink-muted">Only you (the owner) can see this</span>
          )
        }
      >
        {!view ? (
          loadError ? (
            <ErrorNote message={loadError} onRetry={onRetry} />
          ) : (
            <LoadingBlock />
          )
        ) : (
          <div className="space-y-4">
            {copy ? <StatusHeading status={view.status} title={copy.title} body={copy.body} /> : null}

            {view.status === 'not_started' ? (
              <form onSubmit={start} className="space-y-4" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="online-legal-name" className={labelClass}>
                      Registered business name
                    </label>
                    <input
                      id="online-legal-name"
                      value={legalName}
                      maxLength={100}
                      onChange={(event) => setLegalName(event.target.value)}
                      autoComplete="organization"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="online-email" className={labelClass}>
                      Email for Cashfree
                    </label>
                    <input
                      id="online-email"
                      type="email"
                      value={email}
                      maxLength={254}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      spellCheck={false}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="online-phone" className={labelClass}>
                      Mobile number
                    </label>
                    <input
                      id="online-phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      autoComplete="tel-national"
                      placeholder="10-digit mobile"
                      aria-describedby="online-phone-hint"
                      className={`${inputClass} font-mono`}
                    />
                    <p id="online-phone-hint" className={hintClass}>
                      Cashfree calls or messages here about your verification.
                    </p>
                  </div>
                </div>
                <p className={hintClass}>
                  Cashfree reviews your public Partner page as your business website, so keep it published.
                </p>
                <button type="submit" disabled={busy !== null} className={primaryButtonClass}>
                  {busy === 'start' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CreditCard className="h-4 w-4" aria-hidden="true" />}
                  Start online payments
                </button>
              </form>
            ) : null}

            {view.status === 'pending' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void verify()} disabled={busy !== null} className={primaryButtonClass}>
                    {busy === 'link' ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    )}
                    Verify with Cashfree
                  </button>
                  {checkButton}
                </div>
                {link ? (
                  <p className="text-sm text-ink">
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-profile hover:underline"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      Open Cashfree’s verification page
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                    <span className="block text-xs text-ink-muted">
                      {link.expiresAt ? `The link works until ${formatTimeOfDay(link.expiresAt)}.` : 'The link works for about an hour.'} Cashfree
                      brings you back here when you’re done.
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}

            {view.status === 'rejected' || view.status === 'suspended' ? (
              <div className="flex flex-wrap items-center gap-2">
                <a href={CASHFREE_SUPPORT_URL} target="_blank" rel="noopener noreferrer" className={secondaryButtonClass}>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Contact Cashfree support
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {checkButton}
              </div>
            ) : null}

            {account ? (
              <dl className="grid gap-x-6 gap-y-2 rounded-md bg-surface-2 px-4 py-3 text-sm sm:grid-cols-2">
                <AccountRow label="Merchant ID">
                  <span className="font-mono">{account.merchantId}</span>
                </AccountRow>
                <AccountRow label="Business">{account.name}</AccountRow>
                <AccountRow label="Email">{account.email}</AccountRow>
                <AccountRow label="Mobile">{account.phone}</AccountRow>
                <AccountRow label={view.status === 'active' ? 'Active since' : 'Updated'}>{formatDateTime(account.updatedAt)}</AccountRow>
              </dl>
            ) : null}

            <div aria-live="polite" className="space-y-3">
              {error ? <ErrorNote message={error} /> : null}
              {note ? <SuccessNote>{note}</SuccessNote> : null}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function StatusHeading({ status, title, body }: { status: OnlinePaymentsView['status']; title: string; body: string }) {
  const Icon = status === 'active' ? CheckCircle2 : status === 'rejected' || status === 'suspended' ? AlertTriangle : CreditCard;
  const tone = status === 'active' ? 'text-ok' : status === 'rejected' || status === 'suspended' ? 'text-down' : 'text-profile';
  return (
    <div className="-mt-2 flex gap-3">
      <Icon className={`mt-0.5 h-5 w-5 flex-none ${tone}`} aria-hidden="true" />
      <div>
        <h3 className="font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-sm text-ink-muted">{body}</p>
      </div>
    </div>
  );
}

function AccountRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="truncate text-ink">{children}</dd>
    </div>
  );
}
