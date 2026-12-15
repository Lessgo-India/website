'use client';

import { useId, useState, type FormEvent } from 'react';
import { Loader2, Plus, RotateCcw, Save, X } from 'lucide-react';
import {
  adminCard,
  adminInput,
  adminPrimaryButton,
  adminSecondaryButton,
  FieldError,
  SectionHeading,
} from '@ui/admin/partners/partnerAdminUi';
import type { FlightRingMembers } from '@web/lib/adminFlightsApi';
import { RING_DETAILS, ringMemberError, type ResolvedEdit } from '@web/lib/adminFlightsView';
import { ConflictNote, FeedbackText, toUserId, type CardFeedback } from './flightsUi';

type MemberRing = 'devs' | 'team';

/** Devs and Team members by Lessgo user id (PUT /admin/flight-rings). */
export default function FlightRingsCard({
  edit,
  editable,
  locked,
  saving,
  feedback,
  onChange,
  onReset,
  onSave,
}: {
  edit: ResolvedEdit<FlightRingMembers>;
  editable: boolean;
  locked: boolean;
  saving: boolean;
  feedback?: CardFeedback;
  onChange: (members: FlightRingMembers) => void;
  onReset: () => void;
  onSave: () => void;
}) {
  const { draft, changed, conflict } = edit;

  return (
    <section aria-labelledby="flight-rings-heading" className={`${adminCard} p-5`}>
      <SectionHeading>
        <span id="flight-rings-heading">Rings</span>
      </SectionHeading>
      <p className="-mt-2 text-sm text-ink-muted">
        Devs and Team are the Lessgo user ids listed here, in every environment. Everyone else is Beta on staging and
        Everyone on production (and a Dev on local).
      </p>

      <div className="mt-4 grid gap-6 md:grid-cols-2">
        {(['devs', 'team'] as const).map((ring) => (
          <MemberList key={ring} ring={ring} members={draft} editable={editable} onChange={onChange} />
        ))}
      </div>

      {conflict ? (
        <ConflictNote onDismiss={onReset}>
          Someone else changed Devs or Team while you were editing, so your unsaved changes to them were discarded. These
          are the latest lists.
        </ConflictNote>
      ) : null}

      {editable ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button type="button" onClick={onSave} disabled={!changed || locked} className={adminPrimaryButton}>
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
    </section>
  );
}

function MemberList({
  ring,
  members,
  editable,
  onChange,
}: {
  ring: MemberRing;
  members: FlightRingMembers;
  editable: boolean;
  onChange: (members: FlightRingMembers) => void;
}) {
  const id = useId();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { label } = RING_DETAILS[ring];
  const list = members[ring];

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const userId = toUserId(input);
    const problem = ringMemberError(members, ring, userId);
    if (problem) {
      setError(problem);
      return;
    }
    onChange({ ...members, [ring]: [...list, userId] });
    setInput('');
    setError(null);
  }

  return (
    <div>
      <h3 className="text-sm font-semibold text-ink">
        {label} <span className="font-normal text-ink-muted">· {list.length}</span>
      </h3>
      {list.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`${label} members`}>
          {list.map((userId) => (
            <li
              key={userId}
              className={`inline-flex items-center gap-1 rounded-full bg-surface-2 py-1 text-xs font-semibold text-ink ${editable ? 'pl-3 pr-1' : 'px-3'}`}
            >
              <span className="font-mono">{userId}</span>
              {editable ? (
                <button
                  type="button"
                  onClick={() => onChange({ ...members, [ring]: list.filter((member) => member !== userId) })}
                  aria-label={`Remove ${userId} from ${label}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-muted">Nobody yet.</p>
      )}
      {editable ? (
        <form onSubmit={add} className="mt-3 flex gap-2">
          <label htmlFor={`${id}-add`} className="sr-only">
            Add a phone number or user id to {label}
          </label>
          <input
            id={`${id}-add`}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setError(null);
            }}
            placeholder="Phone or user id"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className={adminInput}
          />
          <button type="submit" disabled={!input.trim()} className={adminSecondaryButton}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </button>
        </form>
      ) : null}
      <FieldError id={`${id}-error`} message={error ?? undefined} />
    </div>
  );
}
