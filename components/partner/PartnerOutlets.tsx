'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { getGeoDistrict, getGeoState, INDIA_GEO, normalisePincode, statesForPincode } from '@web/lib/partner/indiaGeo';
import { blockerLinks, removalConsequences, removalResultSummary } from '@web/lib/partner/outletRemoval';
import {
  conflictingBookingRefs,
  createPartnerOutlet,
  getOutletRemovalCheck,
  listPartnerCampaigns,
  listPartnerOutlets,
  outletPinWarning,
  outletProblem,
  PartnerApiError,
  removePartnerOutlet,
  setOutletStatus,
  updatePartnerOutlet,
  type OutletInput,
} from '@web/lib/partner/partnerApi';
import { can } from '@web/lib/partner/rules';
import { geoName } from '@web/lib/partner/targetingText';
import type { OutletRemovalBlocker, OutletRemovalResult, PartnerCampaign, PartnerOutlet } from '@web/lib/partner/types';
import { useSignedInPartner } from './PartnerSessionProvider';
import {
  AffectedBookingRefs,
  Card,
  Dialog,
  EmptyState,
  ErrorNote,
  hintClass,
  inputClass,
  labelClass,
  LoadingBlock,
  PageHeader,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui';
import { usePartnerQuery } from './usePartnerQuery';

const smallButtonClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong px-3 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-50';
const destructiveButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-down px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-55';

export default function PartnerOutlets() {
  const session = useSignedInPartner();
  const canWrite = can(session.user.role, 'outlets.write');
  const query = usePartnerQuery(async () => {
    const [outlets, campaigns] = await Promise.all([listPartnerOutlets(session), listPartnerCampaigns(session)]);
    return { outlets, campaigns };
  }, session.partner.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<PartnerOutlet | null>(null);
  const [removing, setRemoving] = useState<PartnerOutlet | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const outlets = useMemo(() => query.data?.outlets ?? [], [query.data]);
  const selected = outlets.find((outlet) => outlet.id === selectedId) ?? outlets[0];
  const liveUse = (outletId: string) =>
    (query.data?.campaigns ?? []).filter(
      (campaign) => ['live', 'scheduled', 'paused'].includes(campaign.status) && campaign.outletIds.includes(outletId),
    ).length;

  useEffect(() => {
    if (adding || editing) formRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [adding, editing]);

  function replaceOutlet(updated: PartnerOutlet) {
    query.setData((current) =>
      current ? { ...current, outlets: current.outlets.map((item) => (item.id === updated.id ? { ...updated } : item)) } : current,
    );
  }

  async function toggle(outlet: PartnerOutlet) {
    setBusyId(outlet.id);
    setActionError(null);
    setNotice(null);
    try {
      replaceOutlet(await setOutletStatus(session, outlet.id, outlet.status === 'active' ? 'paused' : 'active'));
    } catch (caught) {
      setActionError((caught as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Outlets"
        description="Venues where groups can redeem. When a campaign is limited to outlets, the app’s location picker shows only these, with map pins."
        actions={
          canWrite && !adding && !editing ? (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setNotice(null);
              }}
              className={primaryButtonClass}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add outlet
            </button>
          ) : null
        }
      />
      {query.error ? <ErrorNote message={query.error} onRetry={query.reload} /> : null}
      {actionError ? (
        <div className="mb-4">
          <ErrorNote message={actionError} />
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-md border border-ok bg-ok-tint px-4 py-3 text-sm text-ink">
          <CheckCircle2 className="h-4 w-4 flex-none text-ok" aria-hidden="true" />
          {notice}
        </p>
      ) : null}
      {!query.data && query.loading ? <LoadingBlock /> : null}

      {adding || editing ? (
        <div ref={formRef} className="mb-6 scroll-mt-24">
          <OutletForm
            key={editing?.id ?? 'new'}
            outlet={editing}
            onCancel={() => {
              setAdding(false);
              setEditing(null);
            }}
            onSaved={(outlet) => {
              if (editing) {
                replaceOutlet(outlet);
                setNotice(`Saved “${outlet.name}”.`);
              } else {
                query.setData((current) => (current ? { ...current, outlets: [...current.outlets, outlet] } : current));
              }
              setSelectedId(outlet.id);
              setAdding(false);
              setEditing(null);
            }}
          />
        </div>
      ) : null}

      {removing ? (
        <RemoveOutletDialog
          outlet={removing}
          campaigns={query.data?.campaigns ?? []}
          onClose={() => setRemoving(null)}
          onRemoved={(result) => {
            query.setData((current) =>
              current ? { ...current, outlets: current.outlets.filter((item) => item.id !== result.outlet.id) } : current,
            );
            if (selectedId === result.outlet.id) setSelectedId(null);
          }}
        />
      ) : null}

      {query.data ? (
        outlets.length === 0 ? (
          <EmptyState icon={Store} title="No outlets yet" body="Add the places where your staff will redeem Lessgo vouchers." />
        ) : (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <ul className="space-y-3">
              {outlets.map((outlet) => {
                const active = outlet.id === selected?.id;
                const uses = liveUse(outlet.id);
                return (
                  <li key={outlet.id}>
                    <div
                      className={`rounded-lg border bg-surface p-4 shadow-soft transition-colors ${active ? 'border-profile' : 'border-line'}`}
                    >
                      <button type="button" onClick={() => setSelectedId(outlet.id)} className="flex w-full items-start gap-3 text-left">
                        <MapPin className={`mt-0.5 h-5 w-5 flex-none ${outlet.status === 'active' ? 'text-events' : 'text-ink-faint'}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink">{outlet.name}</span>
                            {outlet.status === 'paused' ? (
                              <span className="rounded-full bg-warn-tint px-2 py-0.5 text-[11px] font-semibold text-warn">Paused</span>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block text-sm text-ink-muted">
                            {outlet.address} – {outlet.pincode}
                          </span>
                          <span className="mt-0.5 block text-xs text-ink-muted">
                            {geoName(outlet.districtId)} · {outlet.coordinates[0].toFixed(4)}, {outlet.coordinates[1].toFixed(4)}
                          </span>
                          <span className="mt-1 block text-xs text-ink-muted">
                            {uses ? `Venue for ${uses} campaign${uses > 1 ? 's' : ''}` : 'Not used by a running campaign'}
                          </span>
                        </span>
                      </button>
                      {canWrite ? (
                        <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-line pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(outlet);
                              setAdding(false);
                              setNotice(null);
                            }}
                            disabled={busyId === outlet.id}
                            aria-label={`Edit ${outlet.name}`}
                            className={smallButtonClass}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggle(outlet)}
                            disabled={busyId === outlet.id}
                            className={smallButtonClass}
                          >
                            {busyId === outlet.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : outlet.status === 'active' ? (
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {outlet.status === 'active' ? 'Pause outlet' : 'Reactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRemoving(outlet);
                              setNotice(null);
                            }}
                            disabled={busyId === outlet.id}
                            aria-label={`Remove ${outlet.name}`}
                            className={`${smallButtonClass} hover:border-down hover:text-down`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {selected ? (
              <div className="xl:sticky xl:top-8 xl:self-start">
                <Card title={selected.name}>
                  <OutletMap coordinates={selected.coordinates} label={selected.name} />
                </Card>
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </>
  );
}

export function OutletMap({ coordinates, label }: { coordinates: readonly [number, number]; label: string }) {
  const [lat, lng] = coordinates;
  const span = 0.012;
  // TODO: swap for the maps provider the app uses once a web key exists; OSM's embed needs none.
  const src =
    'https://www.openstreetmap.org/export/embed.html?' +
    `bbox=${lng - span}%2C${lat - span * 0.6}%2C${lng + span}%2C${lat + span * 0.6}&layer=mapnik&marker=${lat}%2C${lng}`;
  return (
    <div>
      <iframe
        key={`${lat},${lng}`}
        title={`Map of ${label}`}
        src={src}
        loading="lazy"
        referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-same-origin allow-popups"
        className="h-80 w-full rounded-md border border-line bg-surface-2"
      />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-profile hover:underline"
      >
        Open in Google Maps <ExternalLink className="h-3 w-3" aria-hidden="true" />
      </a>
    </div>
  );
}

/** Add an outlet, or (`outlet`) edit one — every field, with the same checks. */
function OutletForm({
  outlet,
  onCancel,
  onSaved,
}: {
  outlet: PartnerOutlet | null;
  onCancel: () => void;
  onSaved: (outlet: PartnerOutlet) => void;
}) {
  const session = useSignedInPartner();
  const [name, setName] = useState(outlet?.name ?? `${session.partner.brandName} – `);
  const [address, setAddress] = useState(outlet?.address ?? '');
  const [pincode, setPincode] = useState(outlet?.pincode ?? '');
  const [stateCode, setStateCode] = useState(outlet?.stateCode ?? '');
  const [districtId, setDistrictId] = useState(outlet?.districtId ?? '');
  const [lat, setLat] = useState(outlet ? String(outlet.coordinates[0]) : '');
  const [lng, setLng] = useState(outlet ? String(outlet.coordinates[1]) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Upcoming bookings a 409 bookings_exist says keep the outlet where it is. */
  const [conflictRefs, setConflictRefs] = useState<string[]>([]);

  const pinStates = pincode.length === 6 ? statesForPincode(pincode) : [];
  const state = stateCode ? getGeoState(stateCode) : undefined;
  const coordinates: [number, number] | null = lat && lng && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng)) ? [Number(lat), Number(lng)] : null;
  const pinWarning = coordinates && districtId ? outletPinWarning({ districtId, coordinates }) : null;

  function changePincode(value: string) {
    const pin = normalisePincode(value);
    setPincode(pin);
    const candidates = pin.length === 6 ? statesForPincode(pin) : [];
    if (candidates.length === 1 && candidates[0].code !== stateCode) {
      setStateCode(candidates[0].code);
      setDistrictId('');
    }
  }

  function changeDistrict(id: string) {
    setDistrictId(id);
    const district = getGeoDistrict(id);
    if (district) {
      setLat(district.centroid[0].toFixed(4));
      setLng(district.centroid[1].toFixed(4));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setConflictRefs([]);
    if (!coordinates) {
      setError('Drop the pin: pick a district or enter latitude and longitude.');
      return;
    }
    const input: OutletInput = { name, address, pincode, stateCode, districtId, coordinates };
    const problem = outletProblem(input);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      onSaved(outlet ? await updatePartnerOutlet(session, outlet.id, input) : await createPartnerOutlet(session, input));
    } catch (caught) {
      setError((caught as Error).message);
      setConflictRefs(conflictingBookingRefs(caught));
      setBusy(false);
    }
  }

  return (
    <Card
      title={outlet ? `Edit “${outlet.name}”` : 'Add an outlet'}
      action={
        <button type="button" onClick={onCancel} className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2" aria-label="Close">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      }
    >
      <form onSubmit={submit} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <div>
            <label htmlFor="outlet-name" className={labelClass}>
              Outlet name
            </label>
            <input id="outlet-name" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="outlet-address" className={labelClass}>
              Street address
            </label>
            <input id="outlet-address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Building, street, area" className={inputClass} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="outlet-pin" className={labelClass}>
                PIN code
              </label>
              <input id="outlet-pin" inputMode="numeric" value={pincode} onChange={(event) => changePincode(event.target.value)} placeholder="560038" className={`${inputClass} font-mono`} />
              <p className={hintClass}>
                {pincode.length < 6
                  ? 'Six digits; we detect the state.'
                  : pinStates.length === 0
                    ? 'Not a valid Indian PIN code.'
                    : pinStates.length === 1
                      ? `PIN is in ${pinStates[0].name}.`
                      : `Shared by ${pinStates.map((candidate) => candidate.name).join(' and ')} — pick the state.`}
              </p>
            </div>
            <div>
              <label htmlFor="outlet-state" className={labelClass}>
                State / UT
              </label>
              <select
                id="outlet-state"
                value={stateCode}
                onChange={(event) => {
                  setStateCode(event.target.value);
                  setDistrictId('');
                }}
                className={inputClass}
              >
                <option value="">Choose…</option>
                {INDIA_GEO.map((candidate) => (
                  <option key={candidate.code} value={candidate.code}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="outlet-district" className={labelClass}>
              District
            </label>
            <select id="outlet-district" value={districtId} onChange={(event) => changeDistrict(event.target.value)} disabled={!state} className={inputClass}>
              <option value="">{state ? 'Choose…' : 'Pick a state first'}</option>
              {state?.districts.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="outlet-lat" className={labelClass}>
                Latitude
              </label>
              <input id="outlet-lat" inputMode="decimal" value={lat} onChange={(event) => setLat(event.target.value)} className={`${inputClass} font-mono`} />
            </div>
            <div>
              <label htmlFor="outlet-lng" className={labelClass}>
                Longitude
              </label>
              <input id="outlet-lng" inputMode="decimal" value={lng} onChange={(event) => setLng(event.target.value)} className={`${inputClass} font-mono`} />
            </div>
          </div>
          <p className={hintClass}>
            Picking a district drops the pin at its centre — paste the exact coordinates from Google Maps (right-click → copy) so
            groups find the door. TODO(backend): drag-to-place pin + server geocoding.
          </p>
          {pinWarning ? (
            <p role="status" className="flex gap-2 rounded-md border border-warn bg-warn-tint px-3 py-2 text-sm text-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
              {pinWarning}
            </p>
          ) : null}
          {outlet ? (
            <p className={hintClass}>
              A new name also shows on its upcoming bookings. Moving it to another district or pin waits until its upcoming bookings
              are over or cancelled.
            </p>
          ) : null}
          {error ? (
            <ErrorNote message={error} details={conflictRefs.length > 0 ? <AffectedBookingRefs refs={conflictRefs} /> : undefined} />
          ) : null}
          <div className="flex gap-3">
            <button type="submit" disabled={busy} className={primaryButtonClass}>
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : outlet ? (
                <Save className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              {outlet ? 'Save changes' : 'Save outlet'}
            </button>
            <button type="button" onClick={onCancel} disabled={busy} className={secondaryButtonClass}>
              Cancel
            </button>
          </div>
        </div>
        <div>
          {coordinates ? (
            <OutletMap coordinates={coordinates} label={name || (outlet ? outlet.name : 'new outlet')} />
          ) : (
            <div className="flex h-80 items-center justify-center rounded-md border border-dashed border-line-strong text-sm text-ink-muted">
              Pick a district to drop the pin
            </div>
          )}
        </div>
      </form>
    </Card>
  );
}

/**
 * Remove an outlet (owners): what it affects comes from GET …/removal. While
 * counter staff work there or a running campaign has no other open outlet, it
 * explains how to clear that instead of offering the removal.
 */
function RemoveOutletDialog({
  outlet,
  campaigns,
  onClose,
  onRemoved,
}: {
  outlet: PartnerOutlet;
  campaigns: readonly PartnerCampaign[];
  onClose: () => void;
  onRemoved: (result: OutletRemovalResult) => void;
}) {
  const session = useSignedInPartner();
  const check = usePartnerQuery(() => getOutletRemovalCheck(session, outlet.id), `${outlet.id}:removal`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** From a 409 outlet_in_use when something changed after the check. */
  const [lateBlockers, setLateBlockers] = useState<OutletRemovalBlocker[] | null>(null);
  const [result, setResult] = useState<OutletRemovalResult | null>(null);
  const headlines = useMemo(() => Object.fromEntries(campaigns.map((campaign) => [campaign.id, campaign.headline])), [campaigns]);
  const blockers = lateBlockers ?? check.data?.blockers ?? [];

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const removed = await removePartnerOutlet(session, outlet.id);
      setResult(removed);
      onRemoved(removed);
    } catch (caught) {
      const details = caught instanceof PartnerApiError ? (caught.rawDetails as { blockers?: OutletRemovalBlocker[] } | undefined) : undefined;
      if (caught instanceof PartnerApiError && caught.code === 'outlet_in_use' && details?.blockers?.length) {
        setLateBlockers(details.blockers);
      } else {
        setError((caught as Error).message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const summary = removalResultSummary(result);
    return (
      <Dialog
        open
        title="Outlet removed"
        onClose={onClose}
        footer={
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {summary.needsVenueBookings ? (
              <Link href="/partner/venue-bookings" className={secondaryButtonClass}>
                Open Venue bookings
              </Link>
            ) : null}
            <button type="button" onClick={onClose} className={primaryButtonClass}>
              Done
            </button>
          </div>
        }
      >
        <ul className="space-y-2 text-sm text-ink" aria-label="What happened">
          {summary.lines.map((line) => (
            <li key={line} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-ok" aria-hidden="true" />
              {line}
            </li>
          ))}
        </ul>
      </Dialog>
    );
  }

  const blocked = blockers.length > 0;
  return (
    <Dialog
      open
      title={`Remove “${outlet.name}”?`}
      description={blocked ? 'It can’t be removed yet.' : undefined}
      onClose={onClose}
      busy={busy}
      footer={
        <div className="space-y-3">
          {error ? <ErrorNote message={error} /> : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>
              {blocked ? 'Close' : 'Cancel'}
            </button>
            {check.data && !blocked ? (
              <button type="button" onClick={() => void remove()} disabled={busy} className={destructiveButtonClass}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                Remove outlet
              </button>
            ) : null}
          </div>
        </div>
      }
    >
      {check.error && !check.data ? (
        <ErrorNote message={check.error} onRetry={check.reload} />
      ) : !check.data ? (
        <p role="status" className="flex items-center gap-2 py-4 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Checking what it affects…
        </p>
      ) : blocked ? (
        <ul className="space-y-3" aria-label="Why it can’t be removed yet">
          {blockers.map((blocker) => (
            <li key={blocker.code} className="rounded-md border border-warn bg-warn-tint px-3 py-2.5 text-sm text-ink">
              <p className="flex gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-warn" aria-hidden="true" />
                {blocker.message}
              </p>
              <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 pl-6">
                {blockerLinks(blocker, headlines).map((link) => (
                  <Link key={link.href} href={link.href} className="font-semibold text-profile hover:underline">
                    {link.label}
                  </Link>
                ))}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="text-sm text-ink">Removing it:</p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink" aria-label="What happens">
            {removalConsequences(check.data).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-muted">This can’t be undone — add the outlet again if it reopens.</p>
        </>
      )}
    </Dialog>
  );
}
