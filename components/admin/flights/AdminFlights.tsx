'use client';

import { useCallback, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import AdminConfirmDialog from '@ui/admin/AdminConfirmDialog';
import { adminSecondaryButton } from '@ui/admin/partners/partnerAdminUi';
import { usePartnerQuery } from '@ui/partner/usePartnerQuery';
import { ApiError } from '@web/lib/api';
import {
  getAdminFlights,
  saveAdminFlight,
  saveAdminFlightRings,
  type AdminFlight,
  type AdminFlightsView,
  type FlightRingMembers,
} from '@web/lib/adminFlightsApi';
import {
  consoleLink,
  describeRollout,
  ENVIRONMENT_LABELS,
  flightInputFromDraft,
  readOnlyReason,
  resolveFlightEdit,
  resolveRingsEdit,
  SOURCE_LABELS,
  type FlightDraft,
  type FlightEdit,
  type RingsEdit,
} from '@web/lib/adminFlightsView';
import { formatDateTime, formatRelative } from '@web/lib/partner/format';
import FlightCard from './FlightCard';
import FlightCheckCard from './FlightCheckCard';
import FlightRingsCard from './FlightRingsCard';
import { EnvironmentBadge, regionName, type CardFeedback } from './flightsUi';

/** The rings card in `saving`, `confirming` and `feedback` (flight keys have no dash). */
const RINGS = 'flight-rings';

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const rest = { ...record };
  delete rest[key];
  return rest;
}

/**
 * Admin → Flights: the gateway's flights template for this environment —
 * ring members, one card per flight, and what a given user gets. Unsaved
 * edits live here, so a reload (Refresh, or a 409 because someone else
 * published) keeps them wherever nobody else changed the same thing.
 */
export default function AdminFlights() {
  const query = usePartnerQuery(getAdminFlights, 'admin-flights');
  const view = query.data;
  const [edits, setEdits] = useState<Record<string, FlightEdit>>({});
  const [ringsEdit, setRingsEdit] = useState<RingsEdit | undefined>(undefined);
  const [saving, setSaving] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Record<string, CardFeedback>>({});
  const cancelConfirm = useCallback(() => setConfirming(null), []);

  const production = view?.environment === 'production';
  const editable = !!view?.writable;
  const locked = saving !== null || query.loading;
  const consoleUrl = consoleLink(view?.consoleUrl ?? null);

  function say(target: string, next: CardFeedback | null) {
    setFeedback((current) => (next ? { ...current, [target]: next } : without(current, target)));
  }

  function changeFlight(flight: AdminFlight, draft: FlightDraft) {
    setEdits((current) => ({ ...current, [flight.key]: { base: flight, draft } }));
    say(flight.key, null);
  }

  function resetFlight(key: string) {
    setEdits((current) => without(current, key));
    say(key, null);
  }

  function changeRings(base: FlightRingMembers, draft: FlightRingMembers) {
    setRingsEdit({ base, draft });
    say(RINGS, null);
  }

  function resetRings() {
    setRingsEdit(undefined);
    say(RINGS, null);
  }

  function requestSave(target: string) {
    if (production) setConfirming(target);
    else void save(target);
  }

  async function save(target: string) {
    if (!view || saving) return;
    setSaving(target);
    say(target, null);
    try {
      let next: AdminFlightsView;
      if (target === RINGS) {
        const { draft } = resolveRingsEdit(ringsEdit, view.rings);
        next = await saveAdminFlightRings({ etag: view.etag, devs: draft.devs, team: draft.team });
        setRingsEdit(undefined);
      } else {
        const flight = view.flights.find((candidate) => candidate.key === target);
        if (!flight) return;
        const { draft } = resolveFlightEdit(edits[target], flight);
        next = await saveAdminFlight(target, { etag: view.etag, ...flightInputFromDraft(flight, draft) });
        setEdits((current) => without(current, target));
      }
      query.setData(() => next);
      say(target, {
        tone: 'ok',
        text: `Published to ${ENVIRONMENT_LABELS[next.environment]}${next.environment === 'production' ? ': users get it within a minute' : ''}.`,
      });
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        query.reload();
        say(target, {
          tone: 'error',
          text: 'Not saved: someone else published flights meanwhile. The latest version is loaded, so check it and save again.',
        });
      } else {
        say(target, { tone: 'error', text: (caught as Error).message });
      }
    } finally {
      setSaving(null);
      setConfirming(null);
    }
  }

  const pendingFlight = confirming && confirming !== RINGS ? view?.flights.find((flight) => flight.key === confirming) : undefined;
  const pendingSummary = pendingFlight
    ? describeRollout(
        {
          ...pendingFlight,
          ...flightInputFromDraft(pendingFlight, resolveFlightEdit(edits[pendingFlight.key], pendingFlight).draft),
        },
        regionName,
      )
    : '';

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-wrap items-end gap-4 border-b border-line pb-5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase text-gold">Releases</p>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-ink sm:text-3xl">Flights</h1>
          <p className="mt-1 text-sm text-ink-muted">Roll features out by ring and region.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {consoleUrl ? (
            <a href={consoleUrl} target="_blank" rel="noopener noreferrer" className={adminSecondaryButton}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Firebase console
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
          <button
            type="button"
            onClick={query.reload}
            disabled={query.loading || saving !== null}
            title="Refresh flights"
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-surface-2 disabled:cursor-wait disabled:opacity-60"
          >
            <span className="sr-only">Refresh flights</span>
            <RefreshCw className={`h-4 w-4 ${query.loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </header>

      {view ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-muted">
          <EnvironmentBadge environment={view.environment} />
          <p className="min-w-0">
            {SOURCE_LABELS[view.source]}
            {view.templateVersion ? ` · version ${view.templateVersion}` : ''}
            {view.updatedAt ? (
              <span title={formatDateTime(view.updatedAt)}>
                {' '}
                · last change {formatRelative(view.updatedAt)}
                {view.updatedBy ? ` by ${view.updatedBy}` : ''}
              </span>
            ) : null}
          </p>
        </div>
      ) : null}

      {production ? (
        <p className="mt-4 border-l-2 border-down bg-down-tint px-4 py-3 text-sm font-semibold text-ink">
          This is production: saves reach real users within a minute, and each one asks you to confirm first.
        </p>
      ) : null}
      {view && !view.writable ? (
        <p role="status" className="mt-4 border-l-2 border-warn bg-warn-tint px-4 py-3 text-sm text-ink">
          Flights can’t be changed here: {readOnlyReason(view)}
        </p>
      ) : null}
      {query.error ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 border-l-2 border-down bg-down-tint px-4 py-3 text-sm text-ink">
          <p className="min-w-0 flex-1">{view ? `Couldn’t refresh: ${query.error}` : query.error}</p>
          <button type="button" onClick={query.reload} className={adminSecondaryButton}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </button>
        </div>
      ) : null}
      {!view && !query.error ? <p className="mt-6 text-sm text-ink-muted">Loading flights…</p> : null}

      {view ? (
        <div className="mt-6 space-y-6">
          <FlightRingsCard
            edit={resolveRingsEdit(ringsEdit, view.rings)}
            editable={editable}
            locked={locked}
            saving={saving === RINGS}
            feedback={feedback[RINGS]}
            onChange={(draft) => changeRings(view.rings, draft)}
            onReset={resetRings}
            onSave={() => requestSave(RINGS)}
          />

          <section aria-labelledby="flight-features-heading" className="space-y-4">
            <h2 id="flight-features-heading" className="font-display text-lg font-bold text-ink">
              Features
            </h2>
            {view.flights.length === 0 ? (
              <p className="text-sm text-ink-muted">The gateway lists no flights.</p>
            ) : (
              view.flights.map((flight) => (
                <FlightCard
                  key={flight.key}
                  flight={flight}
                  edit={resolveFlightEdit(edits[flight.key], flight)}
                  editable={editable}
                  locked={locked}
                  saving={saving === flight.key}
                  consoleUrl={consoleUrl}
                  feedback={feedback[flight.key]}
                  onChange={(draft) => changeFlight(flight, draft)}
                  onReset={() => resetFlight(flight.key)}
                  onSave={() => requestSave(flight.key)}
                />
              ))
            )}
          </section>
        </div>
      ) : null}

      <div className="mt-6">
        <FlightCheckCard flights={view?.flights ?? []} />
      </div>

      <AdminConfirmDialog
        open={confirming !== null}
        title={confirming === RINGS ? 'Publish Devs and Team to production?' : `Publish ${confirming ?? ''} to production?`}
        body={
          confirming === RINGS
            ? 'This changes who gets Devs and Team flights, for real users, within a minute.'
            : `This changes it for real users within a minute: ${pendingSummary}.`
        }
        confirmLabel="Publish"
        busy={saving !== null}
        onCancel={cancelConfirm}
        onConfirm={() => {
          if (confirming) void save(confirming);
        }}
      />
    </div>
  );
}
