'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Check, ChevronDown, Copy, Loader2 } from 'lucide-react';
import { track } from '@ui/analytics';
import { useAuth } from '@web/lib/auth';
import { COUNTRY_OPTIONS } from '@web/lib/countries';
import { resetRecaptcha, type ConfirmationResult } from '@web/lib/firebase';
import {
  DEFAULT_COUNTRY,
  formatPhoneForDisplay,
  phoneInputToE164,
  phonePlaceholder,
  splitInternationalInput,
  type CountryCode,
} from '@web/lib/phoneNumber';
import { detectPlatform, isInAppBrowser, type Platform } from '@web/lib/platform';
import { OtpArt, PhoneArt } from '@web/components/AuthArt';

const RECAPTCHA_ID = 'lessgo-recaptcha';
const RESEND_SECONDS = 30;
const MAX_PHONE_DIGITS = 15;

/** Digits typed for the chosen country, or "+…" while an international number is typed by hand. */
function readPhoneInput(raw: string): { phone: string; country?: CountryCode } {
  if (/^\s*(\+|00)/.test(raw)) {
    const international = splitInternationalInput(raw);
    if (international) return { phone: international.national, country: international.country };
    return { phone: `+${raw.replace(/\D/g, '').replace(/^00/, '')}`.slice(0, MAX_PHONE_DIGITS + 1) };
  }
  return { phone: raw.replace(/\D/g, '').slice(0, MAX_PHONE_DIGITS) };
}

// Firebase's raw messages ("FirebaseError: auth/…") are not for guests.
function readableAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code.includes('invalid-phone-number')) return 'That phone number doesn’t look right.';
  // Phone sign-in is enabled; Firebase rejects numbers outside the SMS regions.
  if (code.includes('operation-not-allowed'))
    return 'Lessgo isn’t available for phone numbers from this country yet.';
  if (code.includes('too-many-requests'))
    return 'Too many attempts. Please wait a few minutes and try again.';
  if (code.includes('quota-exceeded')) return 'We can’t send codes right now. Please try later.';
  if (code.includes('captcha')) return 'Verification failed. Please reload the page and retry.';
  if (code.includes('network')) return 'Network error. Check your connection and try again.';
  return 'We couldn’t send the code. Please try again.';
}

const inputClass =
  'w-full min-h-[52px] rounded-lg border border-line-strong bg-bg-elev px-4 text-base text-ink ' +
  'placeholder:text-ink-faint focus:border-transparent focus:outline-none focus:ring-2 focus:ring-profile';

const primaryClass =
  'gradient-brand inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full ' +
  'px-7 text-base font-semibold text-white shadow-[0_10px_30px_-12px_rgba(142,84,233,0.85)] ' +
  'transition-transform duration-200 ease-spring hover:-translate-y-px active:scale-[0.97] ' +
  'disabled:pointer-events-none disabled:opacity-55';

type OtpAuthProps = {
  heading?: string;
  headingLevel?: 'h1' | 'h2';
  headingRef?: Ref<HTMLHeadingElement>;
  phoneHelperText?: ReactNode;
  trackMilestones?: boolean;
};

export default function OtpAuth({
  heading = 'Sign in with your phone',
  headingLevel = 'h1',
  headingRef,
  phoneHelperText = "We'll text you a 6-digit code. Use the number your invite was sent to.",
  trackMilestones = true,
}: OtpAuthProps) {
  const Heading = headingLevel;
  const { sendOtp, configured } = useAuth();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [country, setCountry] = useState<CountryCode>(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState('');
  const e164 = useMemo(
    () => (phone.startsWith('+') ? null : phoneInputToE164(phone, country)),
    [country, phone],
  );
  const callingCode =
    COUNTRY_OPTIONS.find((option) => option.code === country)?.callingCode ?? '';
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [inApp, setInApp] = useState(false);
  const [platform, setPlatform] = useState<Platform>('other');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    setInApp(isInAppBrowser());
    setPlatform(detectPlatform());
  }, []);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked — the instructions still tell them how to open it */
    }
  }, []);

  const send = useCallback(
    async (isResend = false) => {
      setError(null);
      if (!e164) {
        setError('Enter a valid phone number for the selected country.');
        return;
      }
      setBusy(true);
      try {
        const result = await sendOtp(e164, RECAPTCHA_ID);
        setConfirmation(result);
        setStep('otp');
        setCooldown(RESEND_SECONDS);
        if (trackMilestones) track(isResend ? 'web_otp_resent' : 'web_otp_requested');
      } catch (e) {
        // A failed reCAPTCHA leaves a stale verifier; clear it so the next
        // attempt renders a fresh one instead of erroring again.
        const code = (e as { code?: string })?.code ?? '';
        if (code.includes('captcha') || code.includes('internal')) resetRecaptcha();
        setError(readableAuthError(e));
      } finally {
        setBusy(false);
      }
    },
    [e164, sendOtp, trackMilestones],
  );

  const verify = useCallback(async () => {
    setError(null);
    if (!confirmation) return;
    if (code.trim().length < 6) {
      setError('Enter the 6-digit code.');
      return;
    }
    setBusy(true);
    try {
      await confirmation.confirm(code.trim());
      if (trackMilestones) track('web_otp_verified');
      // The auth listener takes over from here and advances the flow.
    } catch {
      setError('That code didn’t work. Check it and try again.');
      setBusy(false);
    }
  }, [code, confirmation, trackMilestones]);

  if (!configured) {
    return (
      <p className="text-sm text-ink-muted">
        Phone sign-in isn&apos;t configured on this site yet. Please ask the host to resend the
        invite.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {step === 'phone' ? <PhoneArt /> : <OtpArt />}
      <Heading ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-ink outline-none">
        {heading}
      </Heading>

      {inApp ? (
        <div className="rounded-lg border border-line-strong bg-bg-elev p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-profile" aria-hidden="true" />
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-ink">Open this page in your browser</p>
              <p className="text-ink-muted">
                You&apos;re in an in-app browser, which blocks the security check needed to text your
                code.{' '}
                {platform === 'ios'
                  ? 'Tap the ••• (or Aa) menu, then “Open in Safari”.'
                  : platform === 'android'
                    ? 'Tap the ⋮ menu, then “Open in Chrome”.'
                    : 'Open this link in Chrome or Safari.'}
              </p>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-ink transition-transform duration-200 ease-spring active:scale-[0.97]"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-profile" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                {copied ? 'Link copied' : 'Copy link'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {step === 'phone' ? (
        <>
          <p className="text-sm text-ink-muted">{phoneHelperText}</p>
          <div className="space-y-2">
            <label className="block text-sm font-medium text-ink-muted" htmlFor="lessgo-phone">
              Phone number
            </label>
            <div className="flex min-h-[52px] overflow-hidden rounded-lg border border-line-strong bg-bg-elev text-base text-ink focus-within:border-transparent focus-within:ring-2 focus-within:ring-profile">
              <div className="relative flex shrink-0 items-center gap-1 border-r border-line px-3 font-semibold text-ink-muted">
                <span id="lessgo-phone-prefix" aria-hidden="true">
                  <span className="mr-1 text-xs font-medium text-ink-faint">{country}</span>
                  {callingCode}
                </span>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <select
                  aria-label="Country"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  value={country}
                  onChange={(e) => setCountry(e.target.value as CountryCode)}
                >
                  {COUNTRY_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.name} ({option.callingCode})
                    </option>
                  ))}
                </select>
              </div>
              <input
                id="lessgo-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                aria-describedby="lessgo-phone-prefix"
                className="min-w-0 flex-1 bg-transparent px-4 text-base text-ink placeholder:text-ink-faint focus:outline-none"
                placeholder={phonePlaceholder(country)}
                value={phone}
                onChange={(e) => {
                  const next = readPhoneInput(e.target.value);
                  if (next.country) setCountry(next.country);
                  setPhone(next.phone);
                }}
                onKeyDown={(e) => e.key === 'Enter' && void send()}
              />
            </div>
          </div>
          <button className={primaryClass} disabled={busy} onClick={() => void send()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? 'Sending…' : 'Send code'}
          </button>
          <p className="text-xs leading-relaxed text-ink-faint">
            By continuing you agree to our{' '}
            <Link href="/terms" className="underline hover:text-ink-muted">
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/policy" className="underline hover:text-ink-muted">
              Privacy Policy
            </Link>
            . Standard SMS rates may apply.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-muted">
            Enter the 6-digit code sent to{' '}
            <span className="font-semibold text-ink">{e164 ? formatPhoneForDisplay(e164) : phone}</span>
            .
          </p>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="6-digit verification code"
            maxLength={6}
            className={`${inputClass} text-center text-xl tracking-[0.5em]`}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && void verify()}
          />
          <button className={primaryClass} disabled={busy} onClick={() => void verify()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? 'Verifying…' : 'Verify & continue'}
          </button>
          <div className="flex items-center justify-between gap-3 text-sm">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink"
              disabled={busy}
              onClick={() => {
                setStep('phone');
                setCode('');
                setConfirmation(null);
                setError(null);
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Change number
            </button>
            <button
              type="button"
              className="text-ink-muted hover:text-ink disabled:opacity-55"
              disabled={busy || cooldown > 0}
              onClick={() => void send(true)}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </>
      )}

      {error ? (
        <p role="alert" className="text-sm text-vibes">
          {error}
        </p>
      ) : null}

      {/* Invisible reCAPTCHA renders here (required by Firebase phone auth). */}
      <div id={RECAPTCHA_ID} />
    </div>
  );
}
