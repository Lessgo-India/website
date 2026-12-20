import type { Accent, Campaign, Domain, Mode, Motif, Slot } from './adminThemesApi';

export const DOMAINS = ['home', 'groups', 'split', 'updates', 'profile'] as const;
export const MODES = ['light', 'dark'] as const;
export const SLOTS = ['headerLogo', 'aboutMark', 'homeArt'] as const;
export const SLOT_NAMES: Record<Slot, string> = {
  headerLogo: 'Header logo',
  aboutMark: 'About icon',
  homeArt: 'Home decoration',
};
export const MOTIFS: Record<Motif, string> = {
  none: '',
  stars: '\u2728',
  hearts: '\u2764\uFE0F',
  lights: '\u{1FA94}',
  moon: '\u{1F319}',
  snow: '\u2744\uFE0F',
  confetti: '\u{1F389}',
};

// Preview the mobile base tokens. Only explicitly customized tabs are published.
function accent(accent: string, accent2: string, onAccent: string, accentText = accent): Accent {
  return { accent, accent2, accentText, onAccent };
}
export const BASE: Record<Mode, Record<Domain, Accent>> = {
  light: {
    home: accent('#BCE940', '#98E3AE', '#192009', '#455D0C'),
    groups: accent('#FFA548', '#FFD685', '#2D1909', '#884106'),
    split: accent('#08734F', '#147660', '#FFFFFF', '#086343'),
    updates: accent('#FF7C75', '#FFBC70', '#300F10', '#A52D3B'),
    profile: accent('#7446BF', '#A04186', '#FFFFFF', '#6434AC'),
  },
  dark: {
    home: accent('#C7F04A', '#95E8AE', '#192009'),
    groups: accent('#FFAE60', '#FFD98C', '#2D1909'),
    split: accent('#71E4B9', '#B8F5C1', '#0B281E'),
    updates: accent('#FF918C', '#FFC580', '#300F10'),
    profile: accent('#CFB2FF', '#F8BBD2', '#211432'),
  },
};

export function newCampaign(id: string, now: number): Campaign {
  const start = Math.floor(now / 60000) * 60000;
  return {
    id,
    name: '',
    revision: 1,
    enabled: true,
    countries: [],
    startsAt: start,
    endsAt: start + 86400000,
    pack: {
      light: { brand: ['#146CAC', '#5947CE', '#A12DA1'], accents: {} },
      dark: { brand: ['#146CAC', '#5947CE', '#A12DA1'], accents: {} },
      assets: {},
      motif: 'stars',
    },
  };
}

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const c = parseInt(color.slice(index, index + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function readable(text: string, surface: string) {
  const a = luminance(text);
  const b = luminance(surface);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5;
}

export function campaignError(draft: Campaign, others: Campaign[]): string | null {
  if (!draft.name.trim()) return 'Enter a campaign name.';
  const { countries, startsAt, endsAt } = draft;
  if (!countries.length) return 'Add a country or choose Worldwide.';
  if (!(startsAt > 0 && endsAt > startsAt)) return 'Choose an end after the start.';
  for (const other of others) {
    if (
      other.id === draft.id ||
      !draft.enabled ||
      !other.enabled ||
      startsAt >= other.endsAt ||
      endsAt <= other.startsAt
    )
      continue;
    const scope = other.countries;
    if (
      countries === 'worldwide' || scope === 'worldwide'
        ? countries === scope
        : countries.some((code) => scope.includes(code))
    ) {
      return `This schedule overlaps ${other.name}. Change the dates or audience.`;
    }
  }
  for (const mode of MODES) {
    const colors = draft.pack[mode];
    const label = mode === 'light' ? 'Day' : 'Night';
    if (colors.brand.some((stop) => !readable('#FFFFFF', stop)))
      return `${label}: use darker gradient stops for 4.5:1 contrast with white.`;
    const surfaces = mode === 'light' ? ['#FFFFFF', '#F7F6F2', '#EEEDE7'] : ['#141310', '#211F1C', '#2D2B27'];
    const heroes =
      mode === 'light'
        ? ['#E8F5BF', '#FFE3C0', '#C4F2DE', '#FFDFD7', '#E9DDFB']
        : ['#333921', '#412C1B', '#153F32', '#42231F', '#382B46'];
    for (const [index, domain] of DOMAINS.entries()) {
      const group = colors.accents[domain];
      if (!group) continue;
      if (
        !readable(group.onAccent, group.accent) ||
        [...surfaces, heroes[index]].some((bg) => !readable(group.accentText, bg))
      ) {
        return `${label} ${domain}: label and accent text need 4.5:1 contrast.`;
      }
    }
  }
  return null;
}
