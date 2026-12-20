import type { Accent, Campaign, Domain, Mode, Motif, Pack, Slot } from './adminThemesApi';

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

const MIN_CONTRAST = 4.5;
const SURFACES = {
  light: ['#FFFFFF', '#F7F6F2', '#EEEDE7'],
  dark: ['#141310', '#211F1C', '#2D2B27'],
};
const HERO: Record<Mode, Record<Domain, string>> = {
  light: { home: '#E8F5BF', groups: '#FFE3C0', split: '#C4F2DE', updates: '#FFDFD7', profile: '#E9DDFB' },
  dark: { home: '#333921', groups: '#412C1B', split: '#153F32', updates: '#42231F', profile: '#382B46' },
};

function rgb(color: string) {
  return [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));
}

function luminance(color: string) {
  const [r, g, b] = rgb(color).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function minimumContrast(text: string, surfaces: string[]) {
  const a = luminance(text);
  return Math.min(
    ...surfaces.map((surface) => {
      const b = luminance(surface);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }),
  );
}

function textSurfaces(mode: Mode, domain: Domain) {
  return [...SURFACES[mode], HERO[mode][domain]];
}

export function tabContrast(mode: Mode, domain: Domain, group: Accent) {
  return {
    onAccent: minimumContrast(group.onAccent, [group.accent]),
    accentText: minimumContrast(group.accentText, textSurfaces(mode, domain)),
  };
}

function readableText(text: string, surfaces: string[]): string {
  if (minimumContrast(text, surfaces) >= MIN_CONTRAST) return text;
  const target = minimumContrast('#000000', surfaces) >= minimumContrast('#FFFFFF', surfaces) ? 0 : 255;
  const channels = rgb(text);
  const mix = (step: number) =>
    '#' +
    channels
      .map((channel) =>
        Math.round(channel + ((target - channel) * step) / 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');

  // Find the first passing tint or shade, checking the actual hex color rather than a rounded ratio.
  let low = 1;
  let high = 255;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (minimumContrast(mix(middle), surfaces) >= MIN_CONTRAST) high = middle;
    else low = middle + 1;
  }
  return mix(low);
}

export function readablePack(pack: Pack): Pack {
  const result = { ...pack };
  for (const mode of MODES) {
    const accents = { ...pack[mode].accents };
    for (const domain of DOMAINS) {
      const group = accents[domain];
      if (!group) continue;
      accents[domain] = {
        ...group,
        onAccent: readableText(group.onAccent, [group.accent]),
        accentText: readableText(group.accentText, textSurfaces(mode, domain)),
      };
    }
    result[mode] = { ...pack[mode], accents };
  }
  return result;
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
    for (const domain of DOMAINS) {
      const group = colors.accents[domain];
      if (!group) continue;
      const { onAccent, accentText } = tabContrast(mode, domain, group);
      if (!(onAccent >= MIN_CONTRAST && accentText >= MIN_CONTRAST)) {
        return `${label} ${domain}: label and accent text need 4.5:1 contrast.`;
      }
    }
  }
  return null;
}
