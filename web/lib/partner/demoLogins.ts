/**
 * DUMMY logins shared by Admin → Partners (adminPartnersApi.ts) and the
 * portal's Settings → Team (partnerApi.ts): a temporary password, its
 * "delivery", and the wording the audit trail uses — what the offers
 * service's AdminLoginsService does for real.
 *
 * TODO(backend): delete together with demoStore.ts.
 */
import { partnerLoginUrl } from './config';
import { randomBytes, sha256Hex, type DemoState } from './demoStore';
import { generateTemporaryPassword, isValidIndianMobile, normaliseIndianMobile, TEMPORARY_PASSWORD_TTL_MS } from './onboarding';
import type { CredentialDispatch, IssuedCredential, PartnerUser } from './types';

export interface MintedPassword {
  temporaryPassword: string;
  passwordHash: string;
}

/**
 * Generates and hashes a temporary password. Call it before reading the
 * store: everything after the read stays synchronous, so a write from another
 * tab can't land between reading and saving.
 */
export async function mintTemporaryPassword(): Promise<MintedPassword> {
  const temporaryPassword = generateTemporaryPassword(randomBytes);
  return { temporaryPassword, passwordHash: await sha256Hex(temporaryPassword) };
}

/** Replaces the login's password with `minted` (signing it out) and "sends" it. */
export function applyTemporaryCredential(
  state: DemoState,
  user: PartnerUser,
  minted: MintedPassword,
  dispatch: { email: boolean },
): IssuedCredential {
  const now = Date.now();
  const expiresAt = new Date(now + TEMPORARY_PASSWORD_TTL_MS).toISOString();
  const previous = state.credentials[user.userId];
  state.credentials[user.userId] = {
    passwordHash: minted.passwordHash,
    mustChangePassword: true,
    temporaryExpiresAt: expiresAt,
    status: previous?.status ?? 'active',
    issuedAt: new Date(now).toISOString(),
    ...(previous?.lastSignInAt ? { lastSignInAt: previous.lastSignInAt } : {}),
    // Any open portal session — or half-finished first sign-in — ends now.
    sessionsRevokedAt: new Date(now).toISOString(),
  };
  // The offers service emails these over SMTP, always to the address stored
  // on the login; the dummy marks them queued and sends nothing.
  const sent: CredentialDispatch[] = [];
  if (dispatch.email) sent.push({ channel: 'email', to: user.email, status: 'queued' });
  return { userId: user.userId, temporaryPassword: minted.temporaryPassword, expiresAt, loginUrl: partnerLoginUrl(), dispatch: sent };
}

/** "98450 12345" → "9845012345" when it's a valid mobile, else undefined. */
export function mobileOrUndefined(input: string | undefined): string | undefined {
  return input && isValidIndianMobile(input) ? normaliseIndianMobile(input) : undefined;
}

export function describeDispatch(credential: IssuedCredential): string {
  if (credential.dispatch.length === 0) return 'nothing sent — shared manually';
  return credential.dispatch
    .map((item) => (item.status === 'failed' ? `email to ${item.to} failed` : `emailed ${item.to}`))
    .join(', ');
}
