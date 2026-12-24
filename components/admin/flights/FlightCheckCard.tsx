'use client';

import { useId, useState, type FormEvent } from 'react';
import { Loader2, Search } from 'lucide-react';
import {
  adminCard,
  adminInput,
  adminLabel,
  adminPrimaryButton,
  FieldError,
  SectionHeading,
} from '@ui/admin/partners/partnerAdminUi';
import { checkAdminUserFlights, type AdminFlight, type FlightPlatform, type UserFlights } from '@web/lib/adminFlightsApi';
import {
  ENVIRONMENT_LABELS,
  PLATFORM_LABELS,
  RING_DETAILS,
  SOURCE_LABELS,
  userCheckErrors,
  userCheckQuery,
  type UserCheckForm,
} from '@web/lib/adminFlightsView';
import { describeDistrict, stateName } from '@web/lib/partner/indiaGeo';
import { toUserId } from './flightsUi';

const PLATFORMS: readonly FlightPlatform[] = ['ios', 'android', 'web'];

interface CheckResult {
  form: UserCheckForm;
  answer: UserFlights;
}

/** "Check a user": what one user gets right now (GET /admin/flights/check). */
export default function FlightCheckCard({ flights }: { flights: readonly AdminFlight[] }) {
  const id = useId();
  const [form, setForm] = useState<UserCheckForm>({ userId: '', appVersion: '', platform: '' });
  const [errors, setErrors] = useState<{ userId?: string; appVersion?: string }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const request = { ...form, userId: toUserId(form.userId) };
    const problems = userCheckErrors(request);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await checkAdminUserFlights(userCheckQuery(request));
      setResult({ form: request, answer });
    } catch (caught) {
      setResult(null);
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="flight-check-heading" className={`${adminCard} p-5`}>
      <SectionHeading>
        <span id="flight-check-heading">Check a user</span>
      </SectionHeading>
      <p className="-mt-2 text-sm text-ink-muted">What one user gets right now: their ring, home region and flights.</p>

      <form onSubmit={check} noValidate className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_9rem_9rem_auto] lg:items-start">
        <div>
          <label htmlFor={`${id}-user`} className={adminLabel}>
            Phone or user id
          </label>
          <input
            id={`${id}-user`}
            value={form.userId}
            onChange={(event) => setForm({ ...form, userId: event.target.value })}
            placeholder="e.g. 9000000010"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.userId ? true : undefined}
            aria-describedby={errors.userId ? `${id}-user-error` : undefined}
            className={adminInput}
          />
          <FieldError id={`${id}-user-error`} message={errors.userId} />
        </div>
        <div>
          <label htmlFor={`${id}-version`} className={adminLabel}>
            App version
          </label>
          <input
            id={`${id}-version`}
            value={form.appVersion}
            onChange={(event) => setForm({ ...form, appVersion: event.target.value })}
            placeholder="Optional"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.appVersion ? true : undefined}
            aria-describedby={errors.appVersion ? `${id}-version-error` : undefined}
            className={adminInput}
          />
          <FieldError id={`${id}-version-error`} message={errors.appVersion} />
        </div>
        <div>
          <label htmlFor={`${id}-platform`} className={adminLabel}>
            Platform
          </label>
          <select
            id={`${id}-platform`}
            value={form.platform}
            onChange={(event) => setForm({ ...form, platform: event.target.value as UserCheckForm['platform'] })}
            className={adminInput}
          >
            <option value="">Any</option>
            {PLATFORMS.map((platform) => (
              <option key={platform} value={platform}>
                {PLATFORM_LABELS[platform]}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-1 lg:pt-7">
          <button type="submit" disabled={busy || !form.userId.trim()} className={`${adminPrimaryButton} w-full lg:w-auto`}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            Check
          </button>
        </div>
      </form>
      <p className="mt-2 text-xs text-ink-muted">Add their app version to check flights that need a minimum version.</p>

      {error ? (
        <p role="alert" className="mt-4 border-l-2 border-down bg-down-tint px-4 py-3 text-sm text-ink">
          {error}
        </p>
      ) : null}

      <div aria-live="polite">{result ? <CheckAnswer result={result} flights={flights} /> : null}</div>
    </section>
  );
}

function CheckAnswer({ result, flights }: { result: CheckResult; flights: readonly AdminFlight[] }) {
  const { form, answer } = result;
  const region = answer.region;
  const place = region ? (region.district ? describeDistrict(region.district) : stateName(region.state)) : null;
  const context = [
    ENVIRONMENT_LABELS[answer.environment],
    SOURCE_LABELS[answer.source],
    answer.templateVersion ? `version ${answer.templateVersion}` : null,
    form.appVersion.trim() ? `app ${form.appVersion.trim()}` : 'no app version',
    form.platform ? PLATFORM_LABELS[form.platform] : null,
  ].filter(Boolean);

  return (
    <div className="mt-4 rounded-md border border-line p-4">
      <p className="text-sm text-ink">
        <span className="font-mono font-semibold">{form.userId}</span> is in{' '}
        <span className="font-semibold">{RING_DETAILS[answer.ring]?.label ?? answer.ring}</span>
        {place ? `, home ${place}` : ', no home location'}.
      </p>
      <p className="mt-0.5 text-xs text-ink-muted">{context.join(' · ')}</p>
      {answer.theme && (
        <p className="mt-2 break-words text-sm text-ink">
          Theme: {answer.theme.active ? `${answer.theme.active.id} · revision ${answer.theme.active.revision}` : 'Standard Lessgo'}
        </p>
      )}
      <ul className="mt-3 divide-y divide-line border-t border-line" aria-label={`Flights for ${form.userId}`}>
        {Object.entries(answer.flights).map(([key, on]) => {
          const description = flights.find((flight) => flight.key === key)?.description;
          return (
            <li key={key} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="break-all font-mono text-sm font-semibold text-ink">{key}</p>
                {description ? <p className="text-xs text-ink-muted">{description}</p> : null}
              </div>
              <span
                className={`flex-none rounded-full px-2.5 py-1 text-xs font-semibold ${on ? 'bg-ok-tint text-ok' : 'bg-surface-2 text-ink-muted'}`}
              >
                {on ? 'On' : 'Off'}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
