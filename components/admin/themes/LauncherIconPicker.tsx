import Image from 'next/image';
import { Smartphone } from 'lucide-react';
import { adminCard, adminHint } from '@ui/admin/partners/partnerAdminUi';
import type { LauncherIcon } from '@web/lib/adminThemesApi';

export function LauncherIconPicker({
  icons,
  value,
  onChange,
}: {
  icons: LauncherIcon[];
  value?: string;
  onChange: (key?: string) => void;
}) {
  return (
    <section className={`${adminCard} space-y-3 p-4`}>
      <h2 id="launcher-title" className="font-bold text-ink">Launcher icon</h2>
      <p id="launcher-help" className={adminHint}>
        Offer an icon in Profile → Appearance. Each preview shows the minimum app version. Older builds still get the
        in-app theme.
      </p>
      <div
        role="radiogroup"
        aria-labelledby="launcher-title"
        aria-describedby="launcher-help"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2"
      >
        {[undefined, ...icons].map((icon) => {
          const selected = value === icon?.key;
          const title = icon?.label ?? 'No seasonal icon';
          return (
            <label
              key={icon?.key ?? ''}
              className={`flex min-w-0 cursor-pointer flex-col gap-3 rounded-lg border p-3 focus-within:ring-2 focus-within:ring-profile ${
                selected ? 'border-profile bg-profile-tint' : 'border-line hover:bg-surface-2'
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                <input
                  type="radio"
                  name="launcherIcon"
                  aria-label={title}
                  className="h-4 w-4 shrink-0 accent-profile"
                  value={icon?.key ?? ''}
                  checked={selected}
                  onChange={() => onChange(icon?.key)}
                />
                <span className="min-w-0 break-words">{title}</span>
              </span>
              {icon ? (
                <span className="grid grid-cols-2 gap-2">
                  {(['ios', 'android'] as const).map((os) => {
                    const label = os === 'ios' ? 'iOS' : 'Android';
                    return (
                      <span key={os} className="flex min-w-0 flex-col items-center gap-1 text-xs text-ink-muted">
                        <Image
                          unoptimized
                          src={icon.preview[os]}
                          alt={`${icon.label} on ${label}`}
                          width={48}
                          height={48}
                          className={`border border-line ${os === 'ios' ? 'rounded-xl' : 'rounded-full'}`}
                        />
                        <span>{label}</span>
                        <span className="break-all font-mono">{icon.minVersion[os]}+</span>
                      </span>
                    );
                  })}
                </span>
              ) : (
                <span className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-ink-muted">
                  <Smartphone aria-hidden size={26} />
                  Keep the current app icon
                </span>
              )}
            </label>
          );
        })}
      </div>
      {!icons.length && <p className={adminHint}>No bundled launcher icons available for this environment.</p>}
    </section>
  );
}
