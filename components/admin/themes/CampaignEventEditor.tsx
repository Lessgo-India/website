import Image from 'next/image';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { adminCard, adminHint, adminInput, adminLabel, adminSmallButton } from '@ui/admin/partners/partnerAdminUi';
import type { CampaignEvent, Mode, Pack } from '@web/lib/adminThemesApi';
import { EVENT_LIMITS, MODES, MOTIFS, newCampaignEvent, readableBrand } from '@web/lib/adminThemesView';
import { prepareEventCover } from '@web/lib/eventCover';

const EMOJI = ['🎄', '🎅', '🎆', '🪔', '🎨', '🌙', '❤️', '🎃', '🐣', '🎉'];

/** The campaign's Home banner, event type and Create Event cover. */
export function CampaignEventEditor({
  pack,
  name,
  coverUrl,
  canUpload,
  onChange,
  onCover,
  onPreparing,
}: {
  pack: Pack;
  name: string;
  coverUrl?: string;
  canUpload: boolean;
  onChange: (event?: CampaignEvent) => void;
  onCover: (file: File) => void;
  onPreparing: (preparing: boolean) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const event = pack.event;
  const set = (changes: Partial<CampaignEvent>) => event && onChange({ ...event, ...changes });

  async function choose(file: File) {
    onPreparing(true);
    setError(null);
    try {
      onCover(await prepareEventCover(file));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'That photo could not be prepared.');
    } finally {
      onPreparing(false);
    }
  }

  return (
    <section className={`${adminCard} space-y-3 p-4`}>
      <h2 className="font-bold text-ink">Event banner</h2>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={!!event}
          onChange={(change) => onChange(change.target.checked ? newCampaignEvent(name, pack.motif) : undefined)}
        />
        Invite people to plan an event for this campaign
      </label>
      <p className={adminHint}>
        Shows an animated banner above Live Events. Tapping it opens Create Event with this cover and event type. The
        type is also listed first in the event editors. It all follows this campaign’s dates, countries and flight.
      </p>
      {event && (
        <>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <label className={adminLabel}>
              Event type
              <input
                className={adminInput}
                maxLength={EVENT_LIMITS.type}
                value={event.type}
                placeholder="e.g. Christmas"
                onChange={(change) => set({ type: change.target.value })}
              />
            </label>
            <label className={adminLabel}>
              Emoji
              <input
                className={adminInput}
                maxLength={EVENT_LIMITS.emoji}
                value={event.emoji}
                onChange={(change) => set({ emoji: change.target.value.trim() })}
              />
            </label>
          </div>
          <div role="group" aria-label="Suggested emoji" className="flex flex-wrap gap-1.5">
            {EMOJI.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`Use ${emoji}`}
                aria-pressed={event.emoji === emoji}
                className={`${adminSmallButton} aria-pressed:bg-profile-tint`}
                onClick={() => set({ emoji })}
              >
                {emoji}
              </button>
            ))}
          </div>
          <label className={adminLabel}>
            Banner title
            <input
              className={adminInput}
              maxLength={EVENT_LIMITS.title}
              value={event.title}
              onChange={(change) => set({ title: change.target.value })}
            />
          </label>
          <label className={adminLabel}>
            Banner subtitle (optional)
            <input
              className={adminInput}
              maxLength={EVENT_LIMITS.subtitle}
              value={event.subtitle ?? ''}
              onChange={(change) => set({ subtitle: change.target.value })}
            />
          </label>
          <label className={adminLabel}>
            Event cover
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={!canUpload}
              className="mt-1 block max-w-full text-xs font-normal"
              onChange={(change) => {
                const file = change.target.files?.[0];
                if (file) void choose(file);
                change.target.value = '';
              }}
            />
          </label>
          {coverUrl && (
            <Image
              unoptimized
              src={coverUrl}
              alt="Event cover preview"
              width={320}
              height={180}
              className="aspect-video w-full max-w-xs rounded-md border border-line object-cover"
            />
          )}
          <p className={adminHint}>
            Any photo works: it is cropped to 16:9 and resized here. iOS and Android both use it, and events keep it
            after the campaign ends, so use only images you have the rights to.
          </p>
          {error && (
            <p role="alert" className="text-sm text-down">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** How the banner looks on Home in each appearance. */
export function EventBannerPreview({ pack, coverUrl }: { pack: Pack; coverUrl?: string }) {
  const event = pack.event;
  if (!event) return null;
  return (
    <section aria-label="Event banner preview" className="space-y-2">
      {MODES.map((mode: Mode) => {
        const [first, second, third] = readableBrand(pack[mode].brand);
        return (
          <div
            key={mode}
            className="relative flex min-h-[84px] items-center gap-3 overflow-hidden rounded-lg px-4 py-3 text-white"
            style={{ background: first }}
          >
            {coverUrl && (
              <Image
                unoptimized
                src={coverUrl}
                alt=""
                width={240}
                height={135}
                className="absolute inset-y-0 right-0 h-full w-[55%] object-cover"
              />
            )}
            <div
              className="absolute inset-0"
              style={{ background: `linear-gradient(90deg, ${first}, ${second} 74%, ${third}40)` }}
            />
            <span aria-hidden className="absolute right-16 top-1 text-sm opacity-60">
              {MOTIFS[pack.motif]}
            </span>
            <span aria-hidden className="relative text-3xl motion-safe:animate-pulse">
              {event.emoji}
            </span>
            <span className="relative min-w-0 max-w-[56%] break-words">
              <strong className="block text-[17px] leading-tight">{event.title || 'Banner title'}</strong>
              {event.subtitle && <span className="block text-[13px]">{event.subtitle}</span>}
            </span>
            <span
              aria-hidden
              className="relative ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full"
              style={{ background: first }}
            >
              <Plus size={18} />
            </span>
          </div>
        );
      })}
      <p className={adminHint}>
        Day, then Night. The app darkens light brand colors for readable text, sways the emoji and drifts the motif
        (still with Reduce Motion).
      </p>
    </section>
  );
}
