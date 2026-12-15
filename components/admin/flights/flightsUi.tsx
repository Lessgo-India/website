'use client';

import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { FlightEnvironment } from '@web/lib/adminFlightsApi';
import { ENVIRONMENT_LABELS } from '@web/lib/adminFlightsView';
import { getGeoDistrict, stateName } from '@web/lib/partner/indiaGeo';
import { geoName } from '@web/lib/partner/targetingText';
import { userIdFromE164 } from '@web/lib/phoneNumber';

/** A save's result, shown next to a card's buttons. */
export interface CardFeedback {
  tone: 'ok' | 'error';
  text: string;
}

/** "90000 00010" → "9000000010"; an E.164 number → its user id ("+91 90000 00010" → "9000000010"). */
export function toUserId(input: string): string {
  const compact = input.replace(/\s+/g, '');
  return compact.startsWith('+') ? (userIdFromE164(compact) ?? compact) : compact;
}

/** For summaries: "Gautam Buddha Nagar", "Delhi". */
export function regionName(code: string): string {
  return getGeoDistrict(code)?.name ?? stateName(code);
}

export function RegionChips({ regions }: { regions: readonly string[] }) {
  if (regions.length === 0) return <span className="text-sm text-ink-muted">Everywhere</span>;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Regions">
      {regions.map((code) => (
        <li key={code} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink">
          {geoName(code)}
        </li>
      ))}
    </ul>
  );
}

const ENVIRONMENT_STYLES: Record<FlightEnvironment, string> = {
  local: 'border border-line bg-surface-2 text-ink-muted',
  staging: 'bg-warn-tint text-warn',
  production: 'bg-down text-white shadow-soft',
};

export function EnvironmentBadge({ environment }: { environment: FlightEnvironment }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${ENVIRONMENT_STYLES[environment]}`}
    >
      {environment === 'production' ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : null}
      {ENVIRONMENT_LABELS[environment]}
    </span>
  );
}

export function FeedbackText({ feedback }: { feedback: CardFeedback }) {
  return (
    <p
      role={feedback.tone === 'error' ? 'alert' : 'status'}
      className={`text-sm ${feedback.tone === 'error' ? 'text-down' : 'text-ok'}`}
    >
      {feedback.text}
    </p>
  );
}

/** On a card whose unsaved changes were dropped because someone else changed the same thing. */
export function ConflictNote({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  return (
    <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 border-l-2 border-warn bg-warn-tint px-4 py-3 text-sm text-ink">
      <p className="min-w-0 flex-1">{children}</p>
      <button type="button" onClick={onDismiss} className="min-h-9 px-2 text-sm font-semibold text-ink underline-offset-2 hover:underline">
        OK
      </button>
    </div>
  );
}
