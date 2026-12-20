import { adminFormRequest, adminRequest } from './adminApi';
import type { AdminFlight, FlightEnvironment } from './adminFlightsApi';

export type Domain = 'home' | 'groups' | 'split' | 'updates' | 'profile';
export type Mode = 'light' | 'dark';
export type Slot = 'headerLogo' | 'aboutMark' | 'homeArt';
export type Motif = 'none' | 'stars' | 'hearts' | 'lights' | 'moon' | 'snow' | 'confetti';
export type Accent = { accent: string; accent2: string; accentText: string; onAccent: string };
export type Colors = { brand: [string, string, string]; accents: Partial<Record<Domain, Accent>> };
export type ThemeAsset = { key: string; sha256: string; width: number; height: number; bytes: number };
export type Pack = Record<Mode, Colors> & {
  motif: Motif;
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
  catalog: { schemaVersion: 1; campaigns: Campaign[] };
}

export function getAdminThemes() {
  return adminRequest<ThemesView>('/gateway/themes');
}

export function publishAdminThemes(etag: string, campaigns: Campaign[]) {
  return adminRequest<ThemesView>('/gateway/themes', {
    method: 'PUT',
    body: { etag, catalog: { schemaVersion: 1, campaigns } },
  });
}

export async function uploadThemeAsset(file: File) {
  const form = new FormData();
  form.append('file', file);
  const asset = await adminFormRequest<ThemeAsset>('/gateway/themes/assets', form);
  if (!asset?.key || !asset.sha256) throw new Error('No artwork reference returned. Please upload again.');
  return asset;
}
