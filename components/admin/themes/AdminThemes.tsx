'use client';

import Image from 'next/image';
import { Copy, Pencil, Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import AdminConfirmDialog from '@ui/admin/AdminConfirmDialog';
import { EnvironmentBadge, FeedbackText, regionName, type CardFeedback } from '@ui/admin/flights/flightsUi';
import {
  adminCard,
  adminHint,
  adminInput,
  adminLabel,
  adminPrimaryButton,
  adminSecondaryButton,
  adminSmallButton,
} from '@ui/admin/partners/partnerAdminUi';
import { usePartnerQuery } from '@ui/partner/usePartnerQuery';
import { ApiError } from '@web/lib/api';
import { describeRollout } from '@web/lib/adminFlightsView';
import {
  getAdminThemes,
  publishAdminThemes,
  uploadThemeAsset,
  type Accent,
  type Campaign,
  type Colors,
  type Domain,
  type LauncherIcon,
  type Mode,
  type Motif,
  type Pack,
  type Slot,
} from '@web/lib/adminThemesApi';
import {
  BASE,
  campaignError,
  DOMAINS,
  eventError,
  MODES,
  MOTIFS,
  newCampaign,
  readablePack,
  screenShades,
  SLOT_NAMES,
  SLOTS,
  tabContrast,
  trimmedEvent,
} from '@web/lib/adminThemesView';
import { COUNTRY_OPTIONS } from '@web/lib/countries';
import { newIdempotencyKey } from '@web/lib/partner/idempotency';
import { CampaignEventEditor, EventBannerPreview } from './CampaignEventEditor';
import { ColorFiles, ShadeEditor } from './ThemeColorControls';
import { LauncherIconPicker } from './LauncherIconPicker';
import { SplashPreview } from './SplashPreview';

const APPEARANCE = { light: 'Day', dark: 'Night' };
const ACCENT_LABELS = { accent: 'Fill', accent2: 'Secondary', accentText: 'Text', onAccent: 'On fill' };
type LocalArt = Partial<Record<Slot, { file: File; url: string }>>;

function utc(time: number) {
  return time ? new Date(time).toISOString().slice(0, 16) : '';
}

function campaignStatus(item: Campaign, now: number) {
  if (!item.enabled) return 'Disabled';
  if (now < item.startsAt) return 'Scheduled';
  return now < item.endsAt ? 'Active' : 'Expired';
}

export default function AdminThemes() {
  const query = usePartnerQuery(getAdminThemes, 'admin-themes');
  const view = query.data;
  const [draft, setDraft] = useState<Campaign | null>(null);
  const [art, setArt] = useState<LocalArt>({});
  const [cover, setCover] = useState<{ file: File; url: string } | null>(null);
  const [domain, setDomain] = useState<Domain>('home');
  const [readingFile, setReadingFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [confirm, setConfirm] = useState<'publish' | 'remove' | null>(null);
  const [feedback, setFeedback] = useState<CardFeedback | null>(null);
  const [now, setNow] = useState(Date.now);
  const [platform, setPlatform] = useState<'iOS' | 'Android'>('iOS');
  const [preview, setPreview] = useState<'Screens' | 'Splash'>('Screens');
  const urls = useRef(new Set<string>());
  const cancelConfirmation = useCallback(() => setConfirm(null), []);
  useEffect(() => {
    const previews = urls.current;
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => {
      clearInterval(timer);
      previews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const campaigns = view?.catalog.campaigns ?? [];
  const current = campaigns.find((item) => item.id === draft?.id);
  const prepared = draft && { ...draft, pack: readablePack(draft.pack) };
  const icons = view?.launcherIcons ?? [];
  const launcher = icons.find((icon) => icon.key === draft?.pack.launcherIcon);
  const problem = draft?.pack.launcherIcon && !launcher
    ? 'This launcher icon is no longer available. Choose another icon or select No seasonal icon.'
    : prepared &&
      (campaignError(prepared, campaigns) ??
        eventError(prepared.pack.event, !!(cover || prepared.pack.event?.cover)));
  const savedCover = draft?.pack.event?.cover;
  const coverUrl =
    cover?.url ?? (savedCover && view?.assetBaseUrl ? view.assetBaseUrl + savedCover.key : undefined);
  const locked = busy || readingFile || query.loading || !view?.writable;

  function previewSource(slot: Slot) {
    const assets = draft?.pack.assets;
    if (platform === 'Android') {
      if (slot === 'homeArt') return undefined;
      const primary = art.aboutMark || assets?.aboutMark ? 'aboutMark' : 'headerLogo';
      const mark = assets?.[primary];
      return !art[primary] && mark && view?.bundledLogoDigests?.includes(mark.sha256) && view.assetBaseUrl
        ? view.assetBaseUrl + mark.key
        : undefined;
    }
    const source = (key: Slot) => {
      const asset = assets?.[key];
      return art[key]?.url ?? (asset && view?.assetBaseUrl ? view.assetBaseUrl + asset.key : undefined);
    };
    return source(slot) ?? (slot === 'homeArt' ? undefined : source(slot === 'headerLogo' ? 'aboutMark' : 'headerLogo'));
  }

  function edit(item: Campaign | null) {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
    setDraft(item);
    setPreview('Screens');
    setDomain('home');
    setArt({});
    setCover(null);
    setFeedback(null);
    setConflict(false);
  }

  function changeCover(file: File | null) {
    if (cover) {
      URL.revokeObjectURL(cover.url);
      urls.current.delete(cover.url);
    }
    const url = file && URL.createObjectURL(file);
    if (url) urls.current.add(url);
    setCover(file && url ? { file, url } : null);
  }

  function changeArt(slot: Slot, file: File | null) {
    if (!draft) return;
    if (file && (file.type !== 'image/png' || !file.size || file.size > 512 * 1024)) {
      setFeedback({ tone: 'error', text: 'Choose a PNG up to 512 KiB.' });
      return;
    }
    const next = { ...art };
    const prior = next[slot];
    if (prior) {
      URL.revokeObjectURL(prior.url);
      urls.current.delete(prior.url);
      delete next[slot];
    }
    if (file) {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      next[slot] = { file, url };
    } else {
      const assets = { ...draft.pack.assets };
      delete assets[slot];
      setDraft({ ...draft, pack: { ...draft.pack, assets } });
    }
    setArt(next);
    setFeedback(null);
  }

  async function save(remove: boolean) {
    if (!prepared || !view || locked || conflict || (!remove && problem)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = campaigns.filter((item) => item.id !== prepared.id);
      if (!remove) {
        const assets = { ...prepared.pack.assets };
        for (const slot of SLOTS) {
          const local = art[slot];
          if (local) assets[slot] = await uploadThemeAsset(local.file);
        }
        const pack = { ...prepared.pack, assets };
        if (pack.event) {
          pack.event = trimmedEvent({
            ...pack.event,
            ...(cover && { cover: await uploadThemeAsset(cover.file) }),
          });
        }
        next.push({ ...prepared, name: prepared.name.trim(), pack });
      }
      const saved = await publishAdminThemes(view.etag, next);
      query.setData(() => saved);
      edit(null);
      setNow(Date.now());
      setFeedback({
        tone: 'ok',
        text: `${remove ? 'Removed' : 'Published'} ${prepared.name} on ${saved.environment}. The flight is unchanged.`,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(true);
        query.reload();
      } else {
        setFeedback({ tone: 'error', text: error instanceof Error ? error.message : 'Could not publish themes.' });
      }
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-gold">Releases</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-ink sm:text-3xl">Themes</h1>
          <p className="mt-1 text-sm text-ink-muted">Schedule seasonal colors and artwork. Worldwide logos can also appear before sign-in.</p>
        </div>
        {draft ? (
          <a className={`${adminSmallButton} md:hidden`} href="#theme-preview">
            Jump to preview
          </a>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              className={adminSecondaryButton}
              onClick={query.reload}
              disabled={query.loading}
              aria-label="Refresh themes"
            >
              <RefreshCw size={16} />
            </button>
            <button
              className={adminPrimaryButton}
              disabled={locked}
              onClick={() => edit(newCampaign(newIdempotencyKey(), Date.now()))}
            >
              <Plus size={16} />
              New campaign
            </button>
          </div>
        )}
      </header>
      {query.error && (
        <p role="alert" className="text-sm text-down">
          {query.error}{' '}
          <button className="underline" onClick={query.reload}>
            Retry
          </button>
        </p>
      )}
      {query.loading && (
        <p role="status" className="text-sm text-ink-muted">
          Loading schedule...
        </p>
      )}
      {view && (
        <>
          <div className={`${adminCard} flex flex-wrap items-center gap-3 p-4 text-sm`}>
            <EnvironmentBadge environment={view.environment} />
            <div className="min-w-0 flex-1">
              <a href="/admin/flights" className="font-semibold text-profile underline">
                custom_theme in Flights
              </a>
              <p className="mt-1 text-ink-muted">{describeRollout(view.flight, regionName)}</p>
            </div>
            <span className="break-all text-xs text-ink-muted">
              {view.writable ? `Version ${view.templateVersion ?? 'not published'}` : 'Read-only: no template store'}
            </span>
          </div>
          {!draft && !campaigns.length && (
            <p className={`${adminCard} p-6 text-sm text-ink-muted`}>
              No campaigns yet. The app uses standard Lessgo branding.
            </p>
          )}
          {!draft &&
            campaigns
              .slice()
              .sort((a, b) => a.startsAt - b.startsAt)
              .map((item) => (
                <article className={`${adminCard} flex flex-wrap items-center gap-4 p-4`} key={item.id}>
                  <span
                    className="grid h-12 w-12 place-items-center rounded-md text-2xl text-white"
                    style={{ background: `linear-gradient(135deg,${item.pack.light.brand.join(',')})` }}
                    aria-hidden
                  >
                    {MOTIFS[item.pack.motif] || 'L'}
                  </span>
                  <div className="min-w-0 flex-1 basis-52 break-words">
                    <h2 className="font-bold text-ink">
                      {item.name} <span className="text-xs font-normal text-ink-muted">v{item.revision}</span>
                    </h2>
                    <p className="text-sm text-ink-muted">
                      {campaignStatus(item, now)} ·{' '}
                      {item.countries === 'worldwide' ? 'Worldwide' : item.countries.join(', ')}
                    </p>
                    <p className={adminHint}>
                      {utc(item.startsAt).replace('T', ' ')} to {utc(item.endsAt).replace('T', ' ')} UTC
                    </p>
                    {item.pack.event && (
                      <p className={adminHint}>
                        Event banner: {item.pack.event.emoji} {item.pack.event.type}
                      </p>
                    )}
                    {item.pack.launcherIcon && (
                      <p className={adminHint}>
                        Launcher icon: {icons.find((icon) => icon.key === item.pack.launcherIcon)?.label ?? 'Unavailable'}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      className={adminSmallButton}
                      disabled={locked}
                      aria-label={`Edit ${item.name}`}
                      onClick={() => edit(item)}
                    >
                      <Pencil size={14} />
                      Edit
                    </button>
                    <button
                      className={adminSmallButton}
                      disabled={locked}
                      aria-label={`Copy ${item.name}`}
                      onClick={() =>
                        edit({
                          ...item,
                          name: `${item.name.slice(0, 73)} (copy)`,
                          id: newIdempotencyKey(),
                          revision: 1,
                        })
                      }
                    >
                      <Copy size={14} />
                      Copy
                    </button>
                  </div>
                </article>
              ))}
          {draft && prepared && (
            <form
              className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
              onSubmit={(event) => {
                event.preventDefault();
                if (view.environment === 'production') setConfirm('publish');
                else void save(false);
              }}
            >
              <fieldset disabled={locked} className="min-w-0 space-y-5">
                <section className={`${adminCard} space-y-4 p-4`}>
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-ink">{current ? 'Edit campaign' : 'New campaign'}</h2>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
                      />
                      Enabled
                    </label>
                  </div>
                  <label className={adminLabel}>
                    Campaign name
                    <input
                      className={adminInput}
                      maxLength={80}
                      value={draft.name}
                      placeholder="e.g. Diwali"
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.countries === 'worldwide'}
                      onChange={(event) => setDraft({ ...draft, countries: event.target.checked ? 'worldwide' : [] })}
                    />
                    Worldwide
                  </label>
                  {draft.countries !== 'worldwide' && (
                    <div className="space-y-2">
                      <select
                        className={adminInput}
                        aria-label="Add country"
                        value=""
                        onChange={(event) =>
                          setDraft({ ...draft, countries: [...draft.countries, event.target.value] })
                        }
                      >
                        <option value="" disabled>
                          Add country
                        </option>
                        {COUNTRY_OPTIONS.map(({ code, name }) => (
                          <option key={code} value={code} disabled={draft.countries.includes(code)}>
                            {name} ({code})
                          </option>
                        ))}
                      </select>
                      <div className="flex flex-wrap gap-2">
                        {draft.countries.map((code) => (
                          <button
                            key={code}
                            type="button"
                            className={adminSmallButton}
                            aria-label={`Remove ${code}`}
                            onClick={() =>
                              setDraft({ ...draft, countries: [...draft.countries].filter((c) => c !== code) })
                            }
                          >
                            {code} ×
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className={adminHint}>
                    Account country takes precedence over Worldwide. Unknown countries see Worldwide only.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(['startsAt', 'endsAt'] as const).map((field) => (
                      <label key={field} className={`${adminLabel} min-w-0`}>
                        {field === 'startsAt' ? 'Starts' : 'Ends'} (UTC)
                        <input
                          className={`${adminInput} min-w-0`}
                          type="datetime-local"
                          value={utc(draft[field])}
                          onChange={(event) => setDraft({ ...draft, [field]: event.target.valueAsNumber || 0 })}
                        />
                        <span className={`${adminHint} block font-normal`}>
                          {draft[field]
                            ? new Date(draft[field]).toLocaleString(undefined, {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              }) + ' local'
                            : 'Required'}
                        </span>
                      </label>
                    ))}
                  </div>
                </section>
                <LauncherIconPicker
                  icons={icons}
                  value={draft.pack.launcherIcon}
                  onChange={(key) => {
                    const pack = { ...draft.pack };
                    if (key) pack.launcherIcon = key;
                    else delete pack.launcherIcon;
                    setDraft({ ...draft, pack });
                  }}
                />
                <CampaignEventEditor
                  pack={draft.pack}
                  name={draft.name}
                  coverUrl={coverUrl}
                  canUpload={!!view.assetBaseUrl}
                  onPreparing={setReadingFile}
                  onCover={changeCover}
                  onChange={(event) => {
                    const pack = { ...draft.pack };
                    if (event) pack.event = event;
                    else {
                      delete pack.event;
                      changeCover(null);
                    }
                    setDraft({ ...draft, pack });
                  }}
                />
                <PaletteEditor
                  pack={draft.pack}
                  prepared={prepared.pack}
                  domain={domain}
                  onDomain={setDomain}
                  onReading={setReadingFile}
                  onChange={(pack) => setDraft({ ...draft, pack })}
                />
                <section className={`${adminCard} space-y-3 p-4`}>
                  <h2 className="font-bold text-ink">In-app art</h2>
                  <label className={adminLabel}>
                    Bundled motif
                    <select
                      className={adminInput}
                      value={draft.pack.motif}
                      onChange={(event) =>
                        setDraft({ ...draft, pack: { ...draft.pack, motif: event.target.value as Motif } })
                      }
                    >
                      {Object.entries(MOTIFS).map(([id, symbol]) => (
                        <option key={id} value={id}>
                          {symbol} {id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className={adminHint}>
                    Use the About icon for Splash and Welcome (468 px recommended) and the Header logo for small marks
                    (108 px). iOS uses the public PNGs; Android uses matching bundled logos and motifs. Static PNGs
                    only, up to 512 KiB and 1024 × 1024 each. These do not change the launcher icon.
                  </p>
                  {SLOTS.map((slot) => (
                    <div key={slot} className="flex flex-wrap items-center justify-between gap-2">
                      <label className={`${adminLabel} min-w-0`}>
                        {SLOT_NAMES[slot]}
                        <input
                          type="file"
                          disabled={!view.assetBaseUrl}
                          accept="image/png"
                          className="mt-1 block max-w-full text-xs font-normal"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) changeArt(slot, file);
                            event.target.value = '';
                          }}
                        />
                      </label>
                      {(art[slot] || draft.pack.assets[slot]) && (
                        <button
                          type="button"
                          className={`${adminSmallButton} max-w-full`}
                          onClick={() => changeArt(slot, null)}
                        >
                          <span className="truncate">{art[slot]?.file.name ?? 'Saved'}</span> · Remove
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              </fieldset>
              <aside
                id="theme-preview"
                aria-label="Theme preview"
                tabIndex={-1}
                className="min-w-0 scroll-mt-24 space-y-4 self-start md:sticky md:top-20 md:max-h-[calc(100dvh-11rem)] md:overflow-y-auto lg:top-6 lg:max-h-[calc(100dvh-3rem)]"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <div role="group" aria-label="Preview platform" className="flex gap-2">
                    {(['iOS', 'Android'] as const).map((os) => (
                      <button
                        type="button"
                        key={os}
                        aria-pressed={platform === os}
                        className={`${adminSmallButton} aria-pressed:bg-profile-tint aria-pressed:text-profile`}
                        onClick={() => setPlatform(os)}
                      >
                        {os}
                      </button>
                    ))}
                  </div>
                  <div role="group" aria-label="Preview type" className="flex gap-2">
                    {(['Screens', 'Splash'] as const).map((type) => (
                      <button
                        type="button"
                        key={type}
                        aria-pressed={preview === type}
                        className={`${adminSmallButton} aria-pressed:bg-profile-tint aria-pressed:text-profile`}
                        onClick={() => setPreview(type)}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>
                <p className={adminHint}>
                  {platform === 'Android' ? 'Bundled artwork only' : 'iOS artwork with bundled fallbacks'}
                </p>
                {preview === 'Splash' ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      {MODES.map((mode) => (
                        <SplashPreview
                          key={mode}
                          mode={mode}
                          pack={prepared.pack}
                          logo={previewSource('aboutMark')}
                          decoration={previewSource('homeArt')}
                        />
                      ))}
                    </div>
                    <p className={adminHint}>
                      The app uses the brand gradient, Home colors and motif automatically. Welcome uses the large
                      logo only on worldwide campaigns with a full rollout. The operating system’s first frame stays the same.
                    </p>
                  </>
                ) : (
                  <>
                    <EventBannerPreview pack={prepared.pack} coverUrl={coverUrl} />
                    {MODES.map((mode) => (
                      <Preview
                        key={mode}
                        mode={mode}
                        domain={domain}
                        onDomain={setDomain}
                        pack={prepared.pack}
                        platform={platform}
                        launcher={launcher}
                        source={previewSource}
                      />
                    ))}
                  </>
                )}
                {problem && (
                  <p className="text-sm text-down" role="alert">
                    {problem}
                  </p>
                )}
                {conflict && (
                  <div role="alert" className="space-y-2 rounded-md bg-warn-tint p-3 text-sm">
                    <p>
                      Someone published another version. Your draft was not saved. Review the latest schedule before
                      replacing this campaign.
                    </p>
                    {campaigns.map((item) => (
                      <p key={item.id} className="break-words">
                        {item.name} v{item.revision} · {utc(item.startsAt)} to {utc(item.endsAt)} UTC
                      </p>
                    ))}
                    <button
                      type="button"
                      className={adminSmallButton}
                      disabled={locked || !!query.error}
                      onClick={() => {
                        setDraft({ ...draft, revision: current?.revision ?? 1 });
                        setConflict(false);
                      }}
                    >
                      Keep my draft
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button className={adminPrimaryButton} disabled={locked || conflict || !!problem}>
                    {busy ? 'Publishing...' : 'Publish campaign'}
                  </button>
                  <button
                    type="button"
                    className={adminSecondaryButton}
                    disabled={busy || readingFile}
                    onClick={() => edit(null)}
                  >
                    Discard draft
                  </button>
                  {current && (!current.enabled || current.endsAt <= now) && (
                    <button
                      type="button"
                      className={adminSmallButton}
                      disabled={locked || conflict}
                      onClick={() => setConfirm('remove')}
                    >
                      Remove from schedule
                    </button>
                  )}
                </div>
              </aside>
            </form>
          )}
          <AdminConfirmDialog
            open={!!confirm}
            title={confirm === 'remove' ? 'Remove this campaign?' : 'Publish to production?'}
            body={`${draft?.name} · ${view.environment}. ${confirm === 'remove' ? 'This removes it from the catalog.' : 'Eligible accounts will use the published schedule. The flight will not change.'}`}
            busy={busy}
            confirmLabel={confirm === 'remove' ? 'Remove' : 'Publish'}
            destructive={confirm === 'remove'}
            onCancel={cancelConfirmation}
            onConfirm={() => void save(confirm === 'remove')}
          />
        </>
      )}
      {feedback && <FeedbackText feedback={feedback} />}
    </div>
  );
}

function PaletteEditor({
  pack,
  prepared,
  domain,
  onDomain,
  onReading,
  onChange,
}: {
  pack: Pack;
  prepared: Pack;
  domain: Domain;
  onDomain: (domain: Domain) => void;
  onReading: (reading: boolean) => void;
  onChange: (pack: Pack) => void;
}) {
  const [mode, setMode] = useState<Mode>('light');
  const colors = pack[mode];
  const accent = colors.accents[domain];
  const effective = prepared[mode].accents[domain];
  const ratios = effective && tabContrast(mode, domain, effective, colors.shades?.[domain]);
  function setAccent(value?: Accent) {
    const accents = { ...colors.accents };
    const shades = { ...colors.shades };
    if (value) accents[domain] = value;
    else {
      delete accents[domain];
      delete shades[domain];
    }
    onChange({ ...pack, [mode]: { brand: colors.brand, accents, ...(Object.keys(shades).length > 0 && { shades }) } });
  }
  return (
    <section className={`${adminCard} space-y-4 p-4`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-bold text-ink">Colors</h2>
        {MODES.map((key) => (
          <button
            type="button"
            key={key}
            className={`${adminSmallButton} aria-pressed:bg-profile-tint`}
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {APPEARANCE[key]}
          </button>
        ))}
      </div>
      <ColorFiles pack={pack} prepared={prepared} onChange={onChange} onReading={onReading} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        Brand gradient
        {colors.brand.map((value, index) => (
          <input
            key={index}
            type="color"
            aria-label={`Gradient stop ${index + 1}`}
            value={value}
            onChange={(event) => {
              const brand: Colors['brand'] = [...colors.brand];
              brand[index] = event.target.value;
              onChange({ ...pack, [mode]: { ...colors, brand } });
            }}
          />
        ))}
      </div>
      <select
        className={adminInput}
        aria-label="Tab"
        value={domain}
        onChange={(event) => onDomain(event.target.value as Domain)}
      >
        {DOMAINS.map((key) => (
          <option value={key} key={key}>
            {key} · {colors.accents[key] ? 'Custom' : 'Default'}
          </option>
        ))}
      </select>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={!!accent}
          onChange={(event) => setAccent(event.target.checked ? BASE[mode][domain] : undefined)}
        />
        Customize tab accents
      </label>
      {accent && effective && ratios && (
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(ACCENT_LABELS) as (keyof Accent)[]).map((key) => (
            <label key={key} className="flex flex-wrap items-center gap-2 text-sm">
              <input
                type="color"
                value={effective[key]}
                onChange={(event) => setAccent({ ...accent, [key]: event.target.value })}
              />
              {ACCENT_LABELS[key]}
            </label>
          ))}
          <p className={`${adminHint} col-span-2`} role="status">
            Text and On fill adjust automatically to meet 4.5:1 contrast.
            <span className="mt-1 block font-mono">
              Text {effective.accentText} ({ratios.accentText.toFixed(2)}:1) · On fill {effective.onAccent} (
              {ratios.onAccent.toFixed(2)}:1)
            </span>
          </p>
          <ShadeEditor
            shades={screenShades(colors, mode, domain)}
            effective={screenShades(prepared[mode], mode, domain)}
            onChange={(shade) =>
              onChange({ ...pack, [mode]: { ...colors, shades: { ...colors.shades, [domain]: shade } } })
            }
          />
        </div>
      )}
    </section>
  );
}

function Preview({
  mode,
  domain,
  onDomain,
  pack,
  platform,
  launcher,
  source,
}: {
  mode: Mode;
  domain: Domain;
  onDomain: (domain: Domain) => void;
  pack: Pack;
  platform: 'iOS' | 'Android';
  launcher?: LauncherIcon;
  source: (slot: Slot) => string | undefined;
}) {
  const colors = pack[mode];
  const android = platform === 'Android';
  const shade = screenShades(colors, mode, domain);
  const selected = colors.accents[domain] ?? BASE[mode][domain];
  const symbol = MOTIFS[pack.motif];
  return (
    <section
      aria-label={`${APPEARANCE[mode]} preview`}
      className="space-y-3 rounded-lg border border-line p-4"
      style={{ color: shade.ink, background: shade.bg, borderColor: shade.faint }}
    >
      {launcher && (
        <div className="flex items-center gap-2 border-b pb-3" style={{ borderColor: shade.faint }}>
          <Image
            unoptimized
            src={launcher.preview[android ? 'android' : mode === 'dark' ? 'iosDark' : 'ios']}
            alt="Launcher icon preview"
            width={44}
            height={44}
            className={android ? 'rounded-full' : 'rounded-xl'}
          />
          <div className="min-w-0 break-words text-xs">
            <strong className="block">{launcher.label}</strong>
            {platform} · App {launcher.minVersion[android ? 'android' : 'ios']}+
          </div>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Image
          unoptimized
          src={source('headerLogo') ?? '/admin-icon.png'}
          alt="Header logo preview"
          width={28}
          height={28}
          className="h-7 w-7 object-contain"
        />
        <strong>
          {source('headerLogo') ? null : symbol} {APPEARANCE[mode]}
        </strong>
        <div aria-hidden className="ml-auto">
          {source('homeArt') ? (
            <Image
              unoptimized
              src={source('homeArt')!}
              alt=""
              width={68}
              height={30}
              className="h-8 w-16 object-contain"
            />
          ) : (
            symbol
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {DOMAINS.map((key) => {
          const group = colors.accents[key] ?? BASE[mode][key];
          return (
            <button
              type="button"
              key={key}
              aria-pressed={domain === key}
              onClick={() => onDomain(key)}
              className="rounded-full px-2 py-1 text-xs font-semibold capitalize aria-pressed:outline aria-pressed:outline-1 aria-pressed:outline-offset-1"
              style={{ color: group.onAccent, background: group.accent }}
            >
              {key}
            </button>
          );
        })}
      </div>
      <div
        className="rounded-md border p-3 text-sm"
        style={{
          background: `linear-gradient(110deg, ${shade.grad.join(',')})`,
          borderColor: shade.faint,
          boxShadow: `0 4px 16px ${shade.glow}`,
        }}
      >
        <strong className="capitalize" style={{ color: selected.accentText }}>
          {domain}
        </strong>
        <p style={{ color: shade.muted }}>Muted text</p>
        <div className="mt-2 flex gap-1" aria-label="Screen shade samples">
          {(['bg2', 'surface', 'surface2', 'overlay', 'glass', 'chipGlow'] as const).map((key) => (
            <span
              key={key}
              title={`${key}: ${shade[key]}`}
              className="h-4 flex-1 rounded border"
              style={{ backgroundColor: shade[key], borderColor: key === 'glass' ? shade.glassBorder : shade.faint }}
            />
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span
          className="flex-1 rounded-full px-3 py-2 text-center text-sm font-semibold text-white"
          style={{ background: `linear-gradient(90deg,${colors.brand.join(',')})` }}
        >
          Brand action
        </span>
        <Image
          unoptimized
          src={source('aboutMark') ?? '/admin/icon-192.png'}
          alt="About icon preview"
          width={32}
          height={32}
          className="h-8 w-8 rounded-md object-cover"
        />
        {!source('aboutMark') && symbol}
      </div>
    </section>
  );
}
