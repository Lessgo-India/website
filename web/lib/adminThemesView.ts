import type { Accent, Campaign, CampaignEvent, Colors, Domain, Mode, Motif, Pack, ScreenShades, Slot } from './adminThemesApi';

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

/** The gateway's limits; the event service caps a custom type at 24. */
export const EVENT_LIMITS = { type: 24, emoji: 16, title: 40, subtitle: 60 } as const;

export function newCampaignEvent(name: string, motif: Motif): CampaignEvent {
  const type = name.trim().slice(0, EVENT_LIMITS.type).trim();
  const title = `Plan your ${type || 'celebration'}`;
  return { type, emoji: MOTIFS[motif] || MOTIFS.confetti, title: title.slice(0, EVENT_LIMITS.title) };
}

/** Published copy: trimmed, and without an empty subtitle. */
export function trimmedEvent({ type, emoji, title, subtitle, cover }: CampaignEvent): CampaignEvent {
  const line = subtitle?.trim();
  return { type: type.trim(), emoji: emoji.trim(), title: title.trim(), ...(line && { subtitle: line }), ...(cover && { cover }) };
}

export function eventError(event: CampaignEvent | undefined, hasCover: boolean): string | null {
  if (!event) return null;
  const { type, emoji, title } = trimmedEvent(event);
  if (!type) return 'Name the event type, or turn off the event banner.';
  if (type.startsWith('__')) return 'Choose another event type name.';
  if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji) || /[\p{L}\s]/u.test(emoji)) {
    return 'Choose an emoji for the event type.';
  }
  if (!title) return 'Enter a banner title.';
  if (!hasCover) return 'Add an event cover, or turn off the event banner.';
  return null;
}

const MIN_CONTRAST = 4.5;
export const SOLIDS = ['bg', 'bg2', 'surface', 'surface2', 'ink', 'muted'] as const;
export const TINTS = ['faint', 'overlay', 'glass', 'glassBorder', 'glow', 'chipGlow'] as const;
const STATUS = {
  light: ['#096741', '#AE2941', '#874408'],
  dark: ['#75E3AD', '#FF9295', '#FFC174'],
};
const CANVAS = {
  light: {
    bg: '#F7F6F2',
    bg2: '#FCFBF8',
    surface: '#FFFFFF',
    surface2: '#EEEDE7',
    ink: '#1C1B18',
    muted: '#5F5E57',
    faint: '#2824171C',
    overlay: '#2824170D',
    glass: '#FFFFFFAD',
    glassBorder: '#FFFFFFD9',
  },
  dark: {
    bg: '#141310',
    bg2: '#191815',
    surface: '#211F1C',
    surface2: '#2D2B27',
    ink: '#FAF8F2',
    muted: '#B9B6AD',
    faint: '#FFF8E31C',
    overlay: '#FFF8E312',
    glass: '#FFFFFF12',
    glassBorder: '#FFFFFF26',
  },
};
const HERO: Record<Mode, Record<Domain, string>> = {
  light: { home: '#E8F5BF', groups: '#FFE3C0', split: '#C4F2DE', updates: '#FFDFD7', profile: '#E9DDFB' },
  dark: { home: '#333921', groups: '#412C1B', split: '#153F32', updates: '#42231F', profile: '#382B46' },
};
const GLOWS: Record<Mode, Record<Domain, [string, string]>> = {
  light: {
    home: ['#A1CA204D', '#B4E22E36'],
    groups: ['#EE841942', '#FFA54830'],
    split: ['#10A07338', '#10A0731C'],
    updates: ['#FF5E4C42', '#FF7C7533'],
    profile: ['#A267EE40', '#9259E629'],
  },
  dark: {
    home: ['#C7F04A33', '#C7F04A1F'],
    groups: ['#FFAE6033', '#FFAE6021'],
    split: ['#71E4B933', '#71E4B91F'],
    updates: ['#FF918C33', '#FF918C21'],
    profile: ['#CFB2FF38', '#CFB2FF24'],
  },
};

/** Match the mobile resolver for both inherited and accent-only campaigns. */
export function screenShades(colors: Colors, mode: Mode, domain: Domain): ScreenShades {
  const custom = colors.shades?.[domain];
  if (custom) return custom;
  const fill = colors.accents[domain]?.accent;
  const [glow, chipGlow] = fill
    ? [fill + (mode === 'dark' ? '33' : '47'), fill + (mode === 'dark' ? '21' : '33')]
    : GLOWS[mode][domain];
  return { ...CANVAS[mode], grad: [HERO[mode][domain], CANVAS[mode].surface], glow, chipGlow };
}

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

function shadeSurfaces(shades: ScreenShades) {
  return [shades.bg, shades.bg2, shades.surface, shades.surface2, ...shades.grad];
}

function textSurfaces(mode: Mode, domain: Domain, shades?: ScreenShades) {
  // Accent labels also appear on the original surfaces on older clients.
  const { surface, bg, surface2 } = CANVAS[mode];
  return [surface, bg, surface2, HERO[mode][domain], ...(shades ? shadeSurfaces(shades) : [])];
}

export function tabContrast(mode: Mode, domain: Domain, group: Accent, shades?: ScreenShades) {
  return {
    onAccent: minimumContrast(group.onAccent, [group.accent]),
    accentText: minimumContrast(group.accentText, textSurfaces(mode, domain, shades)),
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

/** Brand stops as the app uses them behind white text. */
export function readableBrand([first, second, third]: Colors['brand']): Colors['brand'] {
  const readable = (color: string) => readableText(color, ['#FFFFFF']);
  return [readable(first), readable(second), readable(third)];
}

export function readablePack(pack: Pack): Pack {
  const result = { ...pack };
  for (const mode of MODES) {
    const accents = { ...pack[mode].accents };
    const shades = { ...pack[mode].shades };
    for (const domain of DOMAINS) {
      const group = accents[domain];
      if (!group) continue;
      const shade = shades[domain];
      if (shade) {
        const surfaces = shadeSurfaces(shade);
        shades[domain] = {
          ...shade,
          ink: readableText(shade.ink, surfaces),
          muted: readableText(shade.muted, surfaces),
        };
      }
      accents[domain] = {
        ...group,
        onAccent: readableText(group.onAccent, [group.accent]),
        accentText: readableText(group.accentText, textSurfaces(mode, domain, shade)),
      };
    }
    result[mode] = { ...pack[mode], accents, ...(pack[mode].shades && { shades }) };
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
  return colorError(draft.pack);
}

export function colorError(pack: Pack): string | null {
  for (const mode of MODES) {
    const colors = pack[mode];
    const label = mode === 'light' ? 'Day' : 'Night';
    for (const domain of DOMAINS) {
      const group = colors.accents[domain];
      if (!group) continue;
      const shade = colors.shades?.[domain];
      if (shade) {
        const surfaces = shadeSurfaces(shade);
        for (const surface of ['bg', 'bg2', 'surface', 'surface2', 'grad'] as const) {
          const stops = surface === 'grad' ? shade.grad : [shade[surface]];
          if (STATUS[mode].some((text) => minimumContrast(text, stops) < MIN_CONTRAST)) {
            return `${mode}.screens.${domain}.${surface}: choose a ${mode === 'light' ? 'lighter' : 'darker'} shade for readable status colors.`;
          }
        }
        if ([shade.ink, shade.muted].some((text) => minimumContrast(text, surfaces) < MIN_CONTRAST)) {
          return `${label} ${domain}: use consistent surface shades so text can reach 4.5:1 contrast.`;
        }
      }
      const { onAccent, accentText } = tabContrast(mode, domain, group, shade);
      if (!(onAccent >= MIN_CONTRAST && accentText >= MIN_CONTRAST)) {
        return `${label} ${domain}: label and accent text need 4.5:1 contrast.`;
      }
    }
  }
  return null;
}

export function themeColorsJson(pack: Pack): string {
  const colors = readablePack(pack);
  const appearance = (mode: Mode) => ({
    brand: colors[mode].brand,
    screens: Object.fromEntries(
      DOMAINS.map((domain) => [
        domain,
        {
          ...(colors[mode].accents[domain] ?? BASE[mode][domain]),
          ...screenShades(colors[mode], mode, domain),
        },
      ]),
    ),
  });
  return JSON.stringify({ schemaVersion: 1, light: appearance('light'), dark: appearance('dark') }, null, 2) + '\n';
}

function fields(value: unknown, keys: readonly string[], path: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path} must be an object.`);
  const unexpected = Object.keys(value).find((key) => !keys.includes(key));
  if (unexpected !== undefined) throw new Error(`Unexpected field ${path}.${unexpected}.`);
  const missing = keys.find((key) => !Object.prototype.hasOwnProperty.call(value, key));
  if (missing) throw new Error(`Missing ${path}.${missing}.`);
}

function isHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

const ACCENTS = ['accent', 'accent2', 'accentText', 'onAccent'] as const;

function checkScreen(value: unknown, path: string): asserts value is Accent & ScreenShades {
  fields(value, [...ACCENTS, ...SOLIDS, ...TINTS, 'grad'], path);
  for (const key of [...ACCENTS, ...SOLIDS]) {
    if (!isHex(value[key])) throw new Error(`${path}.${key} must be #RRGGBB.`);
  }
  for (const key of TINTS) {
    const tint = value[key];
    if (typeof tint !== 'string' || !/^#[0-9a-f]{8}$/i.test(tint)) throw new Error(`${path}.${key} must be #RRGGBBAA.`);
  }
  if (!Array.isArray(value.grad) || value.grad.length !== 2 || !value.grad.every(isHex)) {
    throw new Error(`${path}.grad needs two #RRGGBB colors.`);
  }
}

function parseAppearance(value: unknown, mode: Mode): Colors {
  fields(value, ['brand', 'screens'], mode);
  const { brand, screens } = value;
  if (!Array.isArray(brand) || brand.length !== 3 || !brand.every(isHex)) {
    throw new Error(`${mode}.brand needs three #RRGGBB colors.`);
  }
  fields(screens, DOMAINS, `${mode}.screens`);
  const accents: Colors['accents'] = {};
  const shades: NonNullable<Colors['shades']> = {};
  for (const domain of DOMAINS) {
    const screen = screens[domain];
    checkScreen(screen, `${mode}.screens.${domain}`);
    const { accent, accent2, accentText, onAccent, ...rest } = screen;
    accents[domain] = { accent, accent2, accentText, onAccent };
    shades[domain] = rest;
  }
  return { brand: [brand[0], brand[1], brand[2]], accents, shades };
}

/** Replace only the colors. A file cannot change artwork, targeting or the rollout. */
export function importThemeColors(raw: string, pack: Pack): Pack {
  let file: unknown;
  try {
    file = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error('Invalid JSON. Check the syntax or start with Download JSON.');
  }
  fields(file, ['schemaVersion', 'light', 'dark'], 'colors');
  if (file.schemaVersion !== 1) throw new Error('Unsupported schemaVersion. Use version 1.');
  const next = { ...pack, light: parseAppearance(file.light, 'light'), dark: parseAppearance(file.dark, 'dark') };
  const error = colorError(readablePack(next));
  if (error) throw new Error(error);
  return next;
}
