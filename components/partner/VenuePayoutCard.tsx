'use client';

import { useState, type FormEvent } from 'react';
import { Landmark, Loader2, Save, Trash2 } from 'lucide-react';
import { formatRelative } from '@web/lib/partner/format';
import { saveVenuePayout } from '@web/lib/partner/partnerApi';
import type { VenuePayoutDetails, VenuePayoutInput } from '@web/lib/partner/types';
import { payoutProblems } from '@web/lib/partner/venueRules';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  Card,
  ErrorNote,
  ghostButtonClass,
  hintClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  SuccessNote,
} from './ui';

/**
 * Owner-only: the UPI ID guests pay advances to, and an optional bank
 * account. The account number is write-only — only its last 4 digits come
 * back, so the field stays empty unless it's being replaced.
 */
export default function VenuePayoutCard({
  payout,
  onSaved,
}: {
  payout: VenuePayoutDetails | null;
  onSaved: (payout: VenuePayoutDetails) => void;
}) {
  const session = useSignedInPartner();
  const stored = payout?.bank;
  const [upiId, setUpiId] = useState(payout?.upiId ?? '');
  const [payeeName, setPayeeName] = useState(payout?.payeeName ?? session.partner.brandName);
  const [bankOpen, setBankOpen] = useState(!!stored);
  const [accountHolder, setAccountHolder] = useState(stored?.accountHolder ?? session.partner.legalName);
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState(stored?.ifsc ?? '');
  const [bankName, setBankName] = useState(stored?.bankName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    const number = accountNumber.replace(/\s/g, '');
    const input: VenuePayoutInput = {
      ...(upiId.trim() ? { upiId: upiId.trim() } : {}),
      payeeName: payeeName.trim(),
      ...(bankOpen
        ? {
            bank: {
              accountHolder: accountHolder.trim(),
              ...(number ? { accountNumber: number } : {}),
              ifsc: ifsc.trim().toUpperCase(),
              ...(bankName.trim() ? { bankName: bankName.trim() } : {}),
            },
          }
        : stored
          ? { bank: null }
          : {}),
    };
    const problems = payoutProblems(input, { accountOnFile: !!stored });
    if (problems.length > 0) {
      setError(problems.join(' '));
      return;
    }
    setBusy(true);
    try {
      onSaved(await saveVenuePayout(session, input));
      setAccountNumber('');
      setSaved(true);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Payment details" action={<span className="text-xs text-ink-muted">Only you (the owner) can see this</span>}>
      <p className="-mt-2 mb-4 text-sm text-ink-muted">
        Where guests pay advances for bookings that take “Advance via UPI”. Lessgo shows guests your UPI ID and payee name with the
        amount; you confirm each payment on the booking.
      </p>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="payout-upi" className={labelClass}>
              UPI ID
            </label>
            <input
              id="payout-upi"
              value={upiId}
              onChange={(event) => setUpiId(event.target.value)}
              placeholder="yourbrand@okicici"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="payout-payee" className={labelClass}>
              Payee name
            </label>
            <input
              id="payout-payee"
              value={payeeName}
              onChange={(event) => setPayeeName(event.target.value)}
              aria-describedby="payout-payee-hint"
              className={inputClass}
            />
            <p id="payout-payee-hint" className={hintClass}>
              Shown in the guest’s UPI app.
            </p>
          </div>
        </div>

        {bankOpen ? (
          <fieldset className="rounded-md border border-line p-4">
            <legend className="px-1 text-sm font-semibold text-ink">Bank account</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="payout-holder" className={labelClass}>
                  Account holder
                </label>
                <input id="payout-holder" value={accountHolder} onChange={(event) => setAccountHolder(event.target.value)} className={inputClass} />
              </div>
              <div>
                <label htmlFor="payout-number" className={labelClass}>
                  Account number
                </label>
                <input
                  id="payout-number"
                  inputMode="numeric"
                  autoComplete="off"
                  value={accountNumber}
                  onChange={(event) => setAccountNumber(event.target.value)}
                  placeholder={stored ? 'Enter a new number to replace it' : '9–18 digits'}
                  aria-describedby="payout-number-hint"
                  className={`${inputClass} font-mono`}
                />
                <p id="payout-number-hint" className={hintClass}>
                  {stored ? `••••${stored.accountNumberLast4} on file. Leave empty to keep it.` : 'Never shown again after saving — only the last 4 digits.'}
                </p>
              </div>
              <div>
                <label htmlFor="payout-ifsc" className={labelClass}>
                  IFSC
                </label>
                <input
                  id="payout-ifsc"
                  value={ifsc}
                  onChange={(event) => setIfsc(event.target.value.toUpperCase())}
                  placeholder="HDFC0001234"
                  autoComplete="off"
                  spellCheck={false}
                  className={`${inputClass} font-mono uppercase`}
                />
              </div>
              <div>
                <label htmlFor="payout-bank" className={labelClass}>
                  Bank name (optional)
                </label>
                <input id="payout-bank" value={bankName} onChange={(event) => setBankName(event.target.value)} className={inputClass} />
              </div>
            </div>
            <button type="button" onClick={() => setBankOpen(false)} className={`${ghostButtonClass} mt-3 hover:text-down`}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {stored ? 'Remove bank account' : 'Don’t add a bank account'}
            </button>
          </fieldset>
        ) : (
          <button type="button" onClick={() => setBankOpen(true)} className={secondaryButtonClass}>
            <Landmark className="h-4 w-4" aria-hidden="true" />
            Add a bank account
          </button>
        )}
        {!bankOpen && stored ? (
          <p className="text-sm text-warn">The bank account ending {stored.accountNumberLast4} is removed when you save.</p>
        ) : null}

        <div aria-live="polite" className="space-y-3">
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className={primaryButtonClass}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Save payment details
            </button>
            {saved ? (
              <SuccessNote>Payment details saved</SuccessNote>
            ) : payout?.updatedAt ? (
              <span className="text-xs text-ink-muted">Last changed {formatRelative(payout.updatedAt)}</span>
            ) : null}
          </div>
        </div>
      </form>
    </Card>
  );
}
