'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Loader2, Lock } from 'lucide-react';
import { buttonClassName } from '@ui/Button';
import {
  appBookingUrl,
  autoStartKey,
  CASHFREE_SDK_URL,
  formatAdvance,
  isVenueBookingId,
  parseCheckoutFragment,
  type CheckoutFragment,
  type CheckoutMode,
} from '@web/lib/venueCheckout';

/** The slice of Cashfree's JS SDK v3 the checkout uses. */
type CashfreeCheckout = (options: { paymentSessionId: string; redirectTarget: '_self' }) => Promise<
  { error?: { message?: string }; redirect?: boolean } | undefined
>;
type CashfreeFactory = (options: { mode: CheckoutMode }) => { checkout: CashfreeCheckout };

declare global {
  interface Window {
    Cashfree?: CashfreeFactory;
  }
}

let sdk: Promise<CashfreeFactory> | null = null;

/** Cashfree normally leaves for its payment page within seconds; after this the Pay button comes back. */
const OPEN_TIMEOUT_MS = 15_000;

/** Cashfree's SDK, loaded once (the /pay CSP allows https://sdk.cashfree.com). */
function loadCashfree(): Promise<CashfreeFactory> {
  if (window.Cashfree) return Promise.resolve(window.Cashfree);
  sdk ??= new Promise<CashfreeFactory>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.onload = () => (window.Cashfree ? resolve(window.Cashfree) : reject(new Error('Cashfree’s checkout didn’t load.')));
    script.onerror = () => {
      script.remove();
      reject(new Error('Cashfree’s checkout didn’t load.'));
    };
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    // Let the next tap try again.
    sdk = null;
    throw error;
  });
  return sdk;
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

type Phase = 'ready' | 'opening' | 'failed';

/**
 * Hands the guest to Cashfree's checkout for the booking's advance. The
 * payment session comes from the URL fragment, which never reaches a server;
 * the checkout opens by itself once per order (Back from Cashfree shows the
 * Pay button instead of bouncing straight back).
 */
export default function VenueCheckout({ bookingId }: { bookingId: string }) {
  // null while rendering on the server, where there's no fragment.
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => null);
  const checkout = useMemo(() => (hash === null ? undefined : parseCheckoutFragment(hash, bookingId)), [bookingId, hash]);
  const [phase, setPhase] = useState<Phase>('ready');
  const [problem, setProblem] = useState<{ message: string; detail?: string } | null>(null);
  /** The current try; answers from an older one (e.g. before Back from Cashfree) are ignored. */
  const attempt = useRef(0);

  const pay = useCallback(async (fragment: CheckoutFragment) => {
    const id = (attempt.current += 1);
    const fail = (message: string, detail?: string) => {
      if (attempt.current !== id) return;
      setPhase('failed');
      setProblem({ message, ...(detail ? { detail } : {}) });
    };
    setPhase('opening');
    setProblem(null);
    try {
      const cashfree = (await loadCashfree())({ mode: fragment.mode });
      // An expired or used session can leave Cashfree's checkout silent instead of failing.
      const result = await Promise.race([
        cashfree.checkout({ paymentSessionId: fragment.sessionId, redirectTarget: '_self' }),
        new Promise<'timeout'>((resolve) => window.setTimeout(() => resolve('timeout'), OPEN_TIMEOUT_MS)),
      ]);
      if (result === 'timeout') {
        fail('Cashfree hasn’t opened. The payment may have expired — go back to Lessgo and tap Pay again, or try once more.');
      } else if (result?.error) {
        fail('Cashfree couldn’t open this payment. It may have expired — go back to Lessgo and tap Pay again.', result.error.message);
      }
      // Otherwise the browser is on its way to Cashfree.
    } catch {
      fail('Couldn’t reach Cashfree. Check your connection and try again.');
    }
  }, []);

  useEffect(() => {
    if (!checkout) return;
    // Deferred, and marked as started only when it starts (development mounts effects twice).
    const timer = window.setTimeout(() => {
      try {
        const key = autoStartKey(checkout.orderId);
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, String(Date.now()));
      } catch {
        // No session storage: start on every visit instead.
      }
      void pay(checkout);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [checkout, pay]);

  useEffect(() => {
    // Back from Cashfree out of the back-forward cache: offer the button again.
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      attempt.current += 1;
      setPhase('ready');
      setProblem(null);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  if (checkout === undefined) {
    return (
      <div aria-busy="true" className="rounded-2xl border border-line bg-surface p-6 shadow-soft">
        <p role="status" className="flex items-center gap-2 text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Getting your payment ready…
        </p>
        <noscript>
          <p className="mt-3 text-sm text-ink">Turn on JavaScript in your browser to pay, or go back to Lessgo.</p>
        </noscript>
      </div>
    );
  }

  if (checkout === null) {
    return (
      <section aria-labelledby="pay-title" className="rounded-2xl border border-line bg-surface p-6 shadow-soft">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-warn-tint text-warn">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 id="pay-title" className="mt-4 font-display text-2xl font-bold leading-tight text-ink">
          This payment link is incomplete.
        </h1>
        <p className="mt-2 text-ink-muted">Go back to Lessgo and tap Pay again.</p>
        {isVenueBookingId(bookingId) ? (
          <a href={appBookingUrl(bookingId)} className={buttonClassName('primary', 'lg', 'mt-6 w-full')}>
            Open Lessgo
          </a>
        ) : null}
      </section>
    );
  }

  const amount = formatAdvance(checkout.amountMinor);
  return (
    <section aria-labelledby="pay-title" className="rounded-2xl border border-line bg-surface p-6 shadow-soft">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Booking advance</p>
      <h1 id="pay-title" className="mt-2 font-display text-[1.7rem] font-bold leading-tight text-ink">
        Pay {amount} advance{checkout.venueName ? ` to ${checkout.venueName}` : ''}
      </h1>
      <p className="mt-3 leading-relaxed text-ink-muted">
        You’ll finish on Cashfree’s secure page — UPI, cards or netbanking. Then head back to Lessgo: your booking updates by itself.
      </p>
      {checkout.mode === 'sandbox' ? (
        <p className="mt-4 inline-flex rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-semibold text-ink-muted">
          Sandbox — no real money moves
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void pay(checkout)}
        disabled={phase === 'opening'}
        className={buttonClassName('primary', 'lg', 'mt-6 w-full')}
      >
        {phase === 'opening' ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Opening Cashfree…
          </>
        ) : (
          `Pay ${amount}`
        )}
      </button>
      <div aria-live="polite">
        {phase === 'failed' && problem ? (
          <div role="alert" className="mt-4 rounded-md border border-down bg-down-tint px-4 py-3 text-sm text-ink">
            {problem.message}
            {problem.detail ? <span className="mt-1 block text-xs text-ink-muted">Cashfree: {problem.detail}</span> : null}
          </div>
        ) : null}
      </div>
      <p className="mt-5 flex gap-2 text-sm text-ink-muted">
        <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        Paid securely through Cashfree, Lessgo’s payment partner. The advance goes straight to the venue.
      </p>
      <p className="mt-3 font-mono text-xs text-ink-muted">Order {checkout.orderId}</p>
    </section>
  );
}
