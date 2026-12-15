'use client';

import { useId } from 'react';
import { ExternalLink, Loader2, RotateCcw, Save } from 'lucide-react';
import GeoRulePicker from '@ui/partner/GeoRulePicker';
import { Switch } from '@ui/partner/ui';
import { adminCard, adminHint, adminInput, adminPrimaryButton, adminSecondaryButton, FieldError } from '@ui/admin/partners/partnerAdminUi';
import type { AdminFlight, FlightRing } from '@web/lib/adminFlightsApi';
import {
  consoleValueLabel,
  describeRollout,
  FLIGHT_RINGS,
  flightDraftErrors,
  flightInputFromDraft,
  regionsFromGeoRule,
  regionsToGeoRule,
  RING_DETAILS,
  type FlightDraft,
  type FlightRingDraft,
  type ResolvedEdit,
} from '@web/lib/adminFlightsView';
import { ConflictNote, FeedbackText, RegionChips, regionName, type CardFeedback } from './flightsUi';

const percentInput = adminInput.replace('w-full', 'w-20');
const versionInput = adminInput.replace('w-full', 'w-full sm:w-44');

/** One flight: kill switch, a row per ring, minimum app version, and Save / Reset. */
export default function FlightCard({
  flight,
  edit,
  editable,
  locked,
  saving,
  consoleUrl,
  feedback,
  onChange,
  onReset,
  onSave,
}: {
  flight: AdminFlight;
  edit: ResolvedEdit<FlightDraft>;
  /** The template can be published to. */
  editable: boolean;
  /** Another save or a reload is under way. */
  locked: boolean;
  saving: boolean;
  consoleUrl: string | null;
  feedback?: CardFeedback;
  onChange: (draft: FlightDraft) => void;
  onReset: () => void;
  onSave: () => void;
}) {
  const id = useId();
  const { draft, changed, conflict } = edit;
  const fromConsole = flight.controlledBy === 'console';
  // A console parameter decides the flight: only the kill switch still applies.
  const settingsEditable = editable && !fromConsole;
  const errors = flightDraftErrors(draft);
  const invalid = Object.keys(errors).length > 0;
  const summary = invalid
    ? null
    : describeRollout({ ...flight, ...flightInputFromDraft(flight, draft) }, regionName);

  function setRing(ring: FlightRing, patch: Partial<FlightRingDraft>) {
    onChange({ ...draft, rings: { ...draft.rings, [ring]: { ...draft.rings[ring], ...patch } } });
  }

  return (
    <article aria-labelledby={`${id}-title`} className={`${adminCard} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`${id}-title`} className="break-all font-mono text-base font-bold text-ink">
            {flight.key}
          </h3>
          {flight.description ? <p className="mt-0.5 text-sm text-ink-muted">{flight.description}</p> : null}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-sm font-semibold ${draft.enabled ? 'text-ink' : 'text-down'}`} aria-hidden="true">
            {draft.enabled ? 'Enabled' : 'Off for everyone'}
          </span>
          <Switch
            checked={draft.enabled}
            onChange={(enabled) => onChange({ ...draft, enabled })}
            label={`${flight.key} enabled (kill switch)`}
            disabled={!editable}
          />
        </div>
      </div>

      <p className="mt-4 rounded-md bg-surface-2 px-3 py-2 text-sm font-medium text-ink" aria-live="polite">
        {summary ?? 'Fix the fields marked below to see what this does.'}
      </p>
      {!draft.enabled ? (
        <p className={adminHint}>The kill switch is off: nobody gets it. The settings below are kept for when it’s back on.</p>
      ) : null}

      {fromConsole ? <ConsoleRules flight={flight} consoleUrl={consoleUrl} /> : null}

      <div className={`mt-4 ${fromConsole ? 'opacity-70' : ''}`}>
        {fromConsole ? (
          <p className="mb-2 text-xs font-semibold text-ink-muted">Saved on this page, used once the console parameter is removed:</p>
        ) : null}
        <div
          aria-hidden="true"
          className="hidden gap-4 border-b border-line pb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted md:grid md:grid-cols-[12rem_minmax(0,1fr)_7rem]"
        >
          <span>Ring</span>
          <span>Where</span>
          <span>Share</span>
        </div>
        <ul aria-label={`Rings for ${flight.key}`}>
          {FLIGHT_RINGS.map((ring) => {
            const details = RING_DETAILS[ring];
            const rule = draft.rings[ring];
            const percentId = `${id}-${ring}-percent`;
            return (
              <li
                key={ring}
                className="grid gap-x-4 gap-y-2 border-b border-line py-3 last:border-b-0 md:grid-cols-[12rem_minmax(0,1fr)_7rem] md:items-start"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{details.label}</p>
                    <p className="text-xs text-ink-muted">{details.hint}</p>
                  </div>
                  <Switch
                    checked={rule.on}
                    onChange={(on) => setRing(ring, { on })}
                    label={`${details.label} (${flight.key})`}
                    disabled={!settingsEditable}
                  />
                </div>

                <div className={`min-w-0 ${rule.on ? '' : 'hidden md:block'}`}>
                  {!rule.on ? (
                    <span className="text-sm text-ink-faint">Off</span>
                  ) : details.regions && settingsEditable ? (
                    <>
                      <span className="mb-1 block text-xs font-semibold text-ink-muted md:hidden">Where</span>
                      {rule.regions.length === 0 ? <p className="mb-2 text-sm text-ink-muted">Everywhere</p> : null}
                      <GeoRulePicker
                        tone="include"
                        rule={regionsToGeoRule(rule.regions)}
                        onChange={(geo) => setRing(ring, { regions: regionsFromGeoRule(geo) })}
                      />
                    </>
                  ) : (
                    <RegionChips regions={rule.regions} />
                  )}
                </div>

                {/* On phones only Everyone's share is worth a line. */}
                <div className={rule.on && details.percent ? '' : 'hidden md:block'}>
                  {rule.on && details.percent ? (
                    <span className="mb-1 block text-xs font-semibold text-ink-muted md:hidden">Share</span>
                  ) : null}
                  {!rule.on ? (
                    <span className="text-sm text-ink-faint">—</span>
                  ) : details.percent && settingsEditable ? (
                    <>
                      <div className="flex items-center gap-2">
                        <input
                          id={percentId}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={100}
                          step={1}
                          value={rule.percent}
                          onChange={(event) => setRing(ring, { percent: event.target.value })}
                          aria-label={`Share of ${details.label} (${flight.key}), percent`}
                          aria-invalid={errors.percent ? true : undefined}
                          aria-describedby={errors.percent ? `${percentId}-error` : undefined}
                          className={percentInput}
                        />
                        <span className="text-sm text-ink-muted">%</span>
                      </div>
                      <FieldError id={`${percentId}-error`} message={errors.percent} />
                    </>
                  ) : (
                    <span className="text-sm text-ink-muted">{details.percent ? `${rule.percent}%` : 'All'}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 border-t border-line pt-4">
          <label htmlFor={`${id}-version`} className="text-sm font-semibold text-ink">
            Minimum app version
          </label>
          <input
            id={`${id}-version`}
            value={draft.minAppVersion}
            onChange={(event) => onChange({ ...draft, minAppVersion: event.target.value })}
            placeholder="Any version"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            disabled={!settingsEditable}
            aria-invalid={errors.minAppVersion ? true : undefined}
            aria-describedby={`${id}-version-hint${errors.minAppVersion ? ` ${id}-version-error` : ''}`}
            className={`${versionInput} mt-1.5 block`}
          />
          <p id={`${id}-version-hint`} className={adminHint}>
            For every ring, e.g. 5.23.0. Leave it empty for any version.
          </p>
          <FieldError id={`${id}-version-error`} message={errors.minAppVersion} />
        </div>
      </div>

      {conflict ? (
        <ConflictNote onDismiss={onReset}>
          Someone else changed {flight.key} while you were editing, so your unsaved changes to it were discarded. This is
          the latest version.
        </ConflictNote>
      ) : null}

      {editable ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button type="button" onClick={onSave} disabled={!changed || invalid || locked} className={adminPrimaryButton}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            Save
          </button>
          <button type="button" onClick={onReset} disabled={!changed || saving} className={adminSecondaryButton}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset
          </button>
          {feedback ? (
            <FeedbackText feedback={feedback} />
          ) : changed ? (
            <p className="text-sm text-ink-muted">Unsaved changes</p>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function ConsoleRules({ flight, consoleUrl }: { flight: AdminFlight; consoleUrl: string | null }) {
  return (
    <div className="mt-4 rounded-md border border-profile bg-profile-tint px-4 py-3 text-sm text-ink">
      <p className="font-semibold">
        Controlled in the Firebase console (parameter <code className="font-mono">{flight.key}</code>). Remove that
        parameter there to manage it here.
      </p>
      <p className="mt-1 text-ink-muted">The kill switch still applies, and it beats the console.</p>
      {flight.customRules.length > 0 ? (
        <>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">Set in the Firebase console</p>
          <ol className="mt-1.5 space-y-1.5">
            {flight.customRules.map((rule, index) => {
              const label = consoleValueLabel(rule.value);
              return (
                <li key={`${index}-${rule.condition}`} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words">{rule.condition}</span>
                  <span aria-hidden="true" className="text-ink-muted">
                    →
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      label === 'On' ? 'bg-ok-tint text-ok' : label === 'Off' ? 'bg-surface text-ink-muted' : 'bg-surface font-mono text-ink'
                    }`}
                  >
                    <span className="sr-only">gives </span>
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
      {consoleUrl ? (
        <a
          href={consoleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-profile hover:underline"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open the Firebase console
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </div>
  );
}
