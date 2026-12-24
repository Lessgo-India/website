import { adminFormRequest, adminRequest } from './adminApi';
import type { AdminFlight, FlightEnvironment } from './adminFlightsApi';

export type Domain = 'home' | 'groups' | 'split' | 'updates' | 'profile';
export type Mode = 'light' | 'dark';
export type Slot = 'headerLogo' | 'aboutMark' | 'homeArt';
export type Motif = 'none' | 'stars' | 'hearts' | 'lights' | 'moon' | 'snow' | 'confetti';
export type Accent = { accent: string; accent2: string; accentText: string; onAccent: string };
export type ScreenShades = {
  bg: string;
  bg2: string;
  surface: string;
  surface2: string;
  ink: string;
  muted: string;
  grad: [string, string];
  faint: string;
  overlay: string;
  glass: string;
  glassBorder: string;
  glow: string;
  chipGlow: string;
};
export type Colors = {
  brand: [string, string, string];
  accents: Partial<Record<Domain, Accent>>;
  shades?: Partial<Record<Domain, ScreenShades>>;
};
export type ThemeAsset = { key: string; sha256: string; width: number; height: number; bytes: number };
export interface LauncherIcon {
  key: string;
  label: string;
  minVersion: { ios: string; android: string };
  preview: { ios: string; iosDark: string; android: string };
}
/** The campaign's Home banner, event type and Create Event cover. */
export interface CampaignEvent {
  type: string;
  emoji: string;
  title: string;
  subtitle?: string;
  /** Required to publish; missing only while a new cover is being chosen. */
  cover?: ThemeAsset;
}
export type Pack = Record<Mode, Colors> & {
  motif: Motif;
  launcherIcon?: string;
  event?: CampaignEvent;
  assets: Partial<Record<Slot, ThemeAsset>>;
};
export interface Campaign {
  id: string;
  name: string;
  revision: number;
  enabled: boolean;
  countries: 'worldwide' | string[];
  startsAt: number;
  endsAt: number;
  pack: Pack;
}
export interface ThemesView {
  environment: FlightEnvironment;
  etag: string;
  writable: boolean;
  templateVersion: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  flight: AdminFlight;
  assetBaseUrl: string | null;
  launcherIcons?: LauncherIcon[];
  bundledLogoDigests?: string[];
  catalog: { schemaVersion: 1; campaigns: Campaign[] };
}

export function getAdminThemes() {
  return adminRequest<ThemesView>('/gateway/themes');
}

export function publishAdminThemes(etag: string, campaigns: Campaign[]) {
  const catalog = { schemaVersion: 1, campaigns };
  if (new TextEncoder().encode(JSON.stringify(catalog)).byteLength > 32_000) {
    throw new Error('The theme catalog is full. Remove expired campaigns before publishing.');
  }
  return adminRequest<ThemesView>('/gateway/themes', {
    method: 'PUT',
    body: { etag, catalog },
  });
}

export async function uploadThemeAsset(file: File) {
  const form = new FormData();
  form.append('file', file);
  const asset = await adminFormRequest<ThemeAsset>('/gateway/themes/assets', form);
  if (!asset?.key || !asset.sha256) throw new Error('No artwork reference returned. Please upload again.');
  return asset;
}
