import Image from 'next/image';
import { useState } from 'react';
import { Circle, Droplet, Flame, Gift, Heart, Moon, Music, Snowflake, Sparkles, Star, Sun, TreePine } from 'lucide-react';
import type { Mode, Motif, Pack } from '@web/lib/adminThemesApi';
import { BASE, MOTIFS, screenShades } from '@web/lib/adminThemesView';
import lessgoMark from '../../../design/social/lessgo-logo.png';

const GLYPHS: Record<Motif, typeof Star[]> = {
  none: [],
  stars: [Star, Sparkles],
  hearts: [Heart, Heart, Gift],
  lights: [Flame, Star, Sun],
  moon: [Moon, Star, Star],
  snow: [Snowflake, Gift, TreePine, Snowflake],
  confetti: [Droplet, Star, Music, Circle],
};

// A still frame of the mobile launch cover, independent of the tab being edited.
export function SplashPreview({
  mode, pack, logo, decoration,
}: {
  mode: Mode;
  pack: Pack;
  logo?: string;
  decoration?: string;
}) {
  const [failedLogo, setFailedLogo] = useState<string>();
  const [failedArt, setFailedArt] = useState<string>();
  const label = mode === 'light' ? 'Day' : 'Night';
  const colors = pack[mode];
  const home = screenShades(colors, mode, 'home');
  const accent = colors.accents.home ?? BASE[mode].home;
  const [a, b, c] = colors.brand;
  const palette = [a, b, c, accent.accentText, accent.accent2];
  const glyphs = GLYPHS[pack.motif];
  const symbol = MOTIFS[pack.motif];
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 text-center text-sm font-semibold text-ink">{label}</figcaption>
      <div
        role="img"
        aria-label={`${label} splash preview`}
        className="relative grid aspect-[1/2] place-items-center overflow-hidden rounded-2xl border border-line [container-type:inline-size]"
        style={{ backgroundColor: home.bg, backgroundImage: `linear-gradient(155deg,${a}38,${b}0A,${c}40)` }}
      >
        {symbol && Array.from({ length: 50 }, (_, index) => {
          const x = 10 + (index % 5) * 20 + Math.sin(index * 13) * 5;
          const y = 5 + Math.floor(index / 5) * 10 + Math.cos(index * 7) * 2;
          if (Math.hypot(x - 50, 2 * (y - 50)) < 40) return null;
          const Glyph = glyphs[index % glyphs.length];
          return (
            <Glyph
              key={index}
              className="absolute size-[4.5cqw] -translate-x-1/2 -translate-y-1/2 opacity-[0.18]"
              style={{ left: `${x}%`, top: `${y}%`, color: palette[(index * 7 + Math.floor(index / 5)) % palette.length] }}
            />
          );
        })}
        {decoration && decoration !== failedArt && (
          <Image
            unoptimized src={decoration} alt="" width={288} height={192}
            className="absolute top-0 right-0 aspect-[3/2] w-[70%] object-contain object-right-top"
            onError={() => setFailedArt(decoration)}
          />
        )}
        <div className="relative grid aspect-square w-[68%] place-items-center rounded-full border" style={{ borderColor: home.faint }}>
          <div className="absolute size-[78%] rounded-full border" style={{ borderColor: home.glow }}>
            <span className="absolute top-[24%] left-[6%] size-[2cqw] rounded-full" style={{ backgroundColor: accent.accent }} />
            <span className="absolute right-[6%] bottom-[24%] size-[2cqw] rounded-full" style={{ backgroundColor: accent.accent2 }} />
          </div>
          {symbol && (
            <>
              <span className="absolute top-[5%] right-[10%] text-[9cqw] leading-tight">{symbol}</span>
              <span className="absolute bottom-[8%] left-[11%] text-[6cqw] leading-tight">{symbol}</span>
            </>
          )}
          <Image
            unoptimized src={logo && logo !== failedLogo ? logo : lessgoMark} alt="" width={140} height={140}
            className="relative aspect-square w-[53%] object-contain"
            style={{ filter: `drop-shadow(0 0 4cqw ${b}80)` }}
            onError={() => setFailedLogo(logo)}
          />
        </div>
      </div>
    </figure>
  );
}
