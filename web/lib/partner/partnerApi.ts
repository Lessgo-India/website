/**
 * Partner (merchant) portal API.
 *
 * DUMMY by default: every call resolves against the shared demo store
 * (demoStore.ts — also used by the admin console's Partners section),
 * persisted in localStorage so edits survive reloads. With
 * NEXT_PUBLIC_PARTNER_PORTAL_BACKEND=true the same functions call the BFF
 * route documented on each one instead: app/api/partner/* (logic in
 * partnerBff.ts) owns the httpOnly `lessgo_partner_session` cookie and
 * forwards to the gateway's BFF-only /partner-auth/* and /partner/* routes,
 * which proxy to backend-offers-service (contract: offers-backend-spec §4–5).
 *
 * TODO(backend): once the offers service is live, delete the dummy branch of
 * every function below, demoStore.ts, dummyData.ts, dummyVenues.ts and
 * dummyNotifications.ts.
 */
import {
  channelIsLive,
  draftContextFor,
  httpsHostOf,
  isWithinDomain,
  normaliseDomain,
  type OnlineChannel,
} from './channels';
import { PARTNER_PORTAL_CONFIG, PARTNER_SUPPORT_EMAIL } from './config';
import { applyTemporaryCredential, describeDispatch, mintTemporaryPassword, mobileOrUndefined } from './demoLogins';
import {
  credentialAccepts,
  demoPause as pause,
  demoStore as store,
  estimateReach,
  randomBytes,
  randomId,
  recordAudit,
  resetDemoStore,
  saveDemoStore as persist,
  sha256Hex,
  toPartnerLogin,
  type DemoCredential,
  type DemoState,
  type DemoVoucher,
} from './demoStore';
import {
  DEVELOPER_CREDENTIAL_DETAILS,
  developerCredentialAccessRefusal,
  developerCredentialsOf,
  rotateDeveloperCredentialIn,
} from './developerCredentials';
import { dummyDailySeries, dummyIntegrationTest } from './dummyData';
import { DEMO_ALERT_RECIPIENTS, seedDemoInbox, type DemoNotificationRecord } from './dummyNotifications';
import {
  bookingsMovedOffGrid,
  demoAvailability,
  demoBookingActions,
  demoCompleteness,
  demoOnlineAccount,
  demoRegions,
  demoSetupProblems,
  demoVenueRecordFor,
  fitsGrid,
  partnerCloseDemoBooking,
  slotHasRoom,
  upcomingDemoBookings,
  type DemoVenueBooking,
  type DemoVenueRecord,
} from './dummyVenues';
import { getGeoDistrict, isPincodeInState, normalisePincode, stateCodeOfDistrict } from './indiaGeo';
import { normaliseMobile, onlinePaymentsStartProblems } from './onlinePayments';
import { baseUserId, isValidEmail, isValidIndianMobile, uniqueUserId } from './onboarding';
import { partnerMediaError, type PartnerMediaKind, type PartnerMediaUpload } from './partnerMedia';
import { DEFAULT_ANALYTICS_DAYS, MAX_ANALYTICS_DAYS, venueAnalytics } from './venueAnalytics';
import {
  campaignEndDateProblem,
  can,
  canChangeCampaignEnd,
  canChangeCampaignStatus,
  computeDiscount,
  hasDraftErrors,
  hasFeature,
  maskVoucherCode,
  newPasswordProblem,
  normaliseTargeting,
  offerLabel,
  parseRedemptionInput,
  validateCampaignDraft,
  type CampaignDraft,
  type DraftErrors,
  type DraftStep,
  type PartnerCampaignStatusChange,
  type PartnerFeature,
  type PartnerPermission,
} from './rules';
import type {
  BookingIntegration,
  BookingIntegrationInput,
  CampaignStats,
  CheckoutIntegration,
  CheckoutIntegrationInput,
  DeveloperCredentials,
  DeveloperCredentialType,
  IntegrationTestRun,
  IssuedCredential,
  OfferTargeting,
  OnlinePaymentsStartInput,
  OnlinePaymentsView,
  OutletRemovalBlocker,
  OutletRemovalCheck,
  OutletRemovalResult,
  PartnerAccount,
  PartnerBookingActionInput,
  PartnerBookingSetupOutlet,
  PartnerBookingSetupView,
  PartnerCampaign,
  PartnerChannelTotals,
  PartnerLogin,
  PartnerNotification,
  PartnerNotificationSettings,
  PartnerNotificationSettingsInput,
  PartnerNotificationsPage,
  PartnerOutlet,
  PartnerOverview,
  PartnerPushSubscriptionInput,
  PartnerRedemption,
  PartnerSession,
  PartnerUser,
  PartnerVenueBooking,
  PartnerVenueQuery,
  PartnerVoucherLookup,
  RedemptionChannel,
  RevealedCredential,
  TeamLoginInput,
  TeamLoginPatch,
  VenueAnalytics,
  VenueAvailability,
  VenueBookingSetup,
  VenueBookingSetupInput,
  VenueBookingStatus,
  VenueDateOverrideInput,
  VenuePayoutDetails,
  VenuePayoutInput,
  VenueProfile,
  VenueProfileInput,
  VenueProfileView,
  VenueQueryStatus,
} from './types';
import {
  addDays,
  bookingSetupProblems,
  BOOKING_SETUP_LIMITS,
  dateOverrideProblem,
  isAdvanceMode,
  isDayString,
  istDay,
  joinList,
  payoutProblems,
  PUBLISH_REQUIREMENT_NOUNS,
  venueProfileProblems,
} from './venueRules';

export class PartnerApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Field/step errors for validation failures. */
  readonly details?: DraftErrors;
  /** The error's `details` as sent, e.g. { refs } for 409 bookings_exist. */
  readonly rawDetails?: unknown;

  constructor(message: string, status: number, code: string, details?: DraftErrors, rawDetails?: unknown) {
    super(message);
    this.name = 'PartnerApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.rawDetails = rawDetails;
  }
}

/**
 * The booking refs ("LG-7KQ4M2") of a 409 `bookings_exist`: saving would move
 * those active upcoming bookings off the slot grid (saveVenueProfile,
 * saveBookingSetup). Empty for any other error.
 */
export function conflictingBookingRefs(error: unknown): string[] {
  if (!(error instanceof PartnerApiError) || error.code !== 'bookings_exist') return [];
  const refs = (error.rawDetails as { refs?: unknown } | null | undefined)?.refs;
  return Array.isArray(refs) ? refs.filter((ref): ref is string => typeof ref === 'string') : [];
}

const backendEnabled = () => !PARTNER_PORTAL_CONFIG.useDummyData;

const DRAFT_STEPS: readonly DraftStep[] = ['offer', 'creative', 'audience', 'rules'];

/** The per-step messages of a 422 `validation` error, ignoring anything else. */
function draftErrorsFrom(details: unknown): DraftErrors | undefined {
  if (typeof details !== 'object' || details === null || Array.isArray(details)) return undefined;
  const errors: DraftErrors = {};
  for (const step of DRAFT_STEPS) {
    const messages = (details as Record<string, unknown>)[step];
    if (Array.isArray(messages) && messages.length > 0 && messages.every((message) => typeof message === 'string')) {
      errors[step] = messages;
    }
  }
  return Object.keys(errors).length > 0 ? errors : undefined;
}

/**
 * Real mode: same-origin BFF call (app/api/partner/* → gateway → offers
 * service); the session rides in the httpOnly cookie. Errors keep the
 * service's `message` and `code`, plus per-step `details` for 422
 * `validation` and the raw `details` (e.g. booking refs for 409
 * `bookings_exist`); a 401 tells PartnerSessionProvider to sign out. A
 * FormData body goes as multipart (uploads); anything else as JSON.
 */
async function bff<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  options: { idempotencyKey?: string } = {},
): Promise<T> {
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api/partner${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(body === undefined || multipart ? {} : { 'Content-Type': 'application/json' }),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : multipart ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new PartnerApiError('Network error. Check your connection and try again.', 0, 'network_error');
  }
  const payload = (await response.json().catch(() => ({}))) as {
    message?: string | string[];
    code?: string;
    details?: unknown;
  } | null;
  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('partner:unauthorized'));
    }
    const message = Array.isArray(payload?.message) ? payload.message.join(', ') : payload?.message;
    throw new PartnerApiError(
      message || 'Request failed.',
      response.status,
      typeof payload?.code === 'string' ? payload.code : 'error',
      response.status === 422 && payload?.code === 'validation' ? draftErrorsFrom(payload.details) : undefined,
      payload?.details,
    );
  }
  return (payload ?? {}) as T;
}

// ── Demo session ────────────────────────────────────────────────────────────

/** DUMMY session storage; the real session is the httpOnly cookie. */
export const PARTNER_SESSION_STORAGE_KEY = 'lessgo.partner.session.v1';
const SESSION_KEY = PARTNER_SESSION_STORAGE_KEY;

/** Puts every partner, login, campaign and redemption back to the demo start. */
export async function resetPartnerDemo(): Promise<void> {
  if (backendEnabled()) return;
  resetDemoStore();
  await pause(150);
}

// ── Audience ────────────────────────────────────────────────────────────────

/**
 * Users who'd see the campaign, rounded to two significant figures.
 *
 * DUMMY: computed from made-up per-state user counts (demoStore.ts).
 * BACKEND: POST /api/partner/audience/estimate { targeting } → { estimate }
 *   (the offers service counts profiles by home location + age/gender and
 *   rounds like roundEstimate). There is no minimum audience: a campaign can
 *   be submitted and go live whatever the estimate, even 0 or 1.
 */
export async function fetchAudienceEstimate(targeting: OfferTargeting): Promise<number> {
  if (backendEnabled()) {
    const { estimate } = await bff<{ estimate: number }>('POST', '/audience/estimate', { targeting });
    return estimate;
  }
  await pause(120);
  return estimateReach(targeting);
}

// ── Session ─────────────────────────────────────────────────────────────────

export type SignInResult =
  | { kind: 'signed_in'; session: PartnerSession }
  | { kind: 'password_change_required'; challenge: string; user: PartnerUser };

const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();
/** challenge → the login and the credential version (issuedAt) it was issued for. */
const challenges = new Map<string, { userId: string; expiresAt: number; issuedAt: string }>();
const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;

function partnerById(partnerId: string, state: DemoState = store()): PartnerAccount {
  const found = state.partners.find((candidate) => candidate.id === partnerId);
  if (!found) throw new PartnerApiError('Partner account not found.', 404, 'not_found');
  return found;
}

/** Records the sign-in and persists `state`; call it at the end of a synchronous change. */
function startSession(user: PartnerUser, state: DemoState): PartnerSession {
  const now = Date.now();
  const credential = state.credentials[user.userId];
  if (credential) credential.lastSignInAt = new Date(now).toISOString();
  persist(state);
  const session: PartnerSession = {
    token: randomId('pss'),
    user: { ...user, lastActiveAt: new Date(now).toISOString() },
    partner: { ...partnerById(user.partnerId, state) },
    signedInAt: new Date(now).toISOString(),
    expiresAt: now + PARTNER_PORTAL_CONFIG.sessionTtlMs,
  };
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Session lasts for this tab only.
  }
  return session;
}

/** Why a login with the right password still can't sign in, or null. */
function signInBlock(account: PartnerAccount, credential: DemoCredential): PartnerApiError | null {
  if (account.status === 'suspended') {
    return new PartnerApiError(
      `${account.brandName}’s partner account is suspended. Contact ${PARTNER_SUPPORT_EMAIL}.`,
      403,
      'partner_suspended',
    );
  }
  if (credential.status === 'disabled') {
    return new PartnerApiError('This login has been turned off. Ask your account owner or Lessgo.', 403, 'login_disabled');
  }
  if (
    credential.mustChangePassword &&
    credential.temporaryExpiresAt &&
    Date.parse(credential.temporaryExpiresAt) <= Date.now()
  ) {
    return new PartnerApiError(
      'This temporary password has expired. Ask Lessgo to send a new one.',
      401,
      'temporary_password_expired',
    );
  }
  return null;
}

/** Narrows the BFF's login response; anything else is reported, not rendered. */
function parseSignInResult(payload: unknown): SignInResult {
  const value = (payload ?? {}) as {
    kind?: unknown;
    session?: PartnerSession;
    challenge?: unknown;
    user?: PartnerUser;
  };
  if (value.kind === 'signed_in' && value.session?.user && value.session.partner) {
    return { kind: 'signed_in', session: value.session };
  }
  if (value.kind === 'password_change_required' && typeof value.challenge === 'string' && value.user?.userId) {
    return { kind: 'password_change_required', challenge: value.challenge, user: value.user };
  }
  throw new PartnerApiError('Sign-in returned an unexpected response. Try again.', 502, 'bad_response');
}

/**
 * Sign in with the user ID + password Lessgo issued.
 *
 * DUMMY: checks the demo store's credentials (seeded demo logins and any
 * issued from Admin → Partners); 5 failures lock the ID for a minute.
 * BACKEND: POST /api/partner/login { userId, password } → SignInResult:
 *   → 200 { kind: "signed_in", session } and Set-Cookie
 *     lessgo_partner_session (httpOnly, SameSite=Lax, ≤ 8 h); the BFF takes
 *     the gateway's top-level `token` into the cookie and never returns it
 *   → 200 { kind: "password_change_required", challenge, user } for
 *     temporary passwords (`user` greets them on the set-password step)
 *   → 401 invalid_credentials | temporary_password_expired
 *   → 403 login_disabled | partner_suspended (only after a correct password)
 *   → 429 locked (5 failures lock the ID for a minute; the offers service
 *     also limits each IP, which the BFF forwards as x-partner-client-ip).
 */
export async function partnerSignIn(rawUserId: string, password: string): Promise<SignInResult> {
  const userId = rawUserId.trim().toLowerCase();
  if (backendEnabled()) return parseSignInResult(await bff<unknown>('POST', '/login', { userId, password }));

  await pause(450);
  const attempts = failedAttempts.get(userId);
  if (attempts && attempts.lockedUntil > Date.now()) {
    throw new PartnerApiError('Too many attempts. Try again in a minute.', 429, 'locked');
  }

  // Hash before reading the store: everything after this is synchronous.
  const passwordHash = await sha256Hex(password);
  const state = store();
  const user = state.users.find((candidate) => candidate.userId === userId);
  const credential = state.credentials[userId];
  const valid = !!user && !!credential && credentialAccepts(credential, password, passwordHash);

  if (!valid || !user || !credential) {
    const count = (attempts?.count ?? 0) + 1;
    failedAttempts.set(userId, {
      count: count >= MAX_ATTEMPTS ? 0 : count,
      lockedUntil: count >= MAX_ATTEMPTS ? Date.now() + LOCK_MS : 0,
    });
    // Same message for unknown IDs and wrong passwords.
    throw new PartnerApiError('Incorrect user ID or password.', 401, 'invalid_credentials');
  }

  failedAttempts.delete(userId);
  const blocked = signInBlock(partnerById(user.partnerId, state), credential);
  if (blocked) throw blocked;
  if (credential.mustChangePassword) {
    const challenge = randomId('chg');
    challenges.set(challenge, { userId, expiresAt: Date.now() + 10 * 60_000, issuedAt: credential.issuedAt });
    return { kind: 'password_change_required', challenge, user };
  }
  return { kind: 'signed_in', session: startSession(user, state) };
}

/**
 * Replace a temporary password on first sign-in.
 *
 * BACKEND: POST /api/partner/login/first-password { challenge, newPassword }
 *   → { session } + cookie (401 challenge_expired, 400 weak_password, 403 as
 *   for sign-in). The server re-checks the policy, that the new
 *   password differs from the temporary one, and — because an admin may have
 *   acted since the challenge — that the partner isn't suspended, the login is
 *   on, and the temporary password is unexpired and the one the challenge was
 *   issued for (a reset cancels pending challenges). It marks an invited
 *   partner active when the login is the owner's.
 */
export async function partnerCompleteFirstLogin(challenge: string, newPassword: string): Promise<PartnerSession> {
  if (backendEnabled()) {
    const { session } = await bff<{ session?: PartnerSession }>('POST', '/login/first-password', {
      challenge,
      newPassword,
    });
    if (!session?.user || !session.partner) {
      throw new PartnerApiError('Sign-in returned an unexpected response. Try again.', 502, 'bad_response');
    }
    return session;
  }

  await pause(400);
  const expired = () =>
    new PartnerApiError('This sign-in expired. Sign in again with your temporary password.', 401, 'challenge_expired');
  const pending = challenges.get(challenge);
  if (!pending || pending.expiresAt < Date.now()) {
    challenges.delete(challenge);
    throw expired();
  }

  // Hash before reading the store: everything after this is synchronous.
  const newHash = await sha256Hex(newPassword);
  const state = store();
  const credential = state.credentials[pending.userId];
  const user = state.users.find((candidate) => candidate.userId === pending.userId);
  if (!credential || !user) {
    challenges.delete(challenge);
    throw new PartnerApiError('Account not found.', 404, 'not_found');
  }
  const account = partnerById(user.partnerId, state);
  const blocked =
    credential.issuedAt !== pending.issuedAt || !credential.mustChangePassword
      ? expired()
      : signInBlock(account, credential);
  if (blocked) {
    challenges.delete(challenge);
    throw blocked;
  }
  const problem =
    newPasswordProblem(newPassword, { userId: pending.userId }) ??
    (credentialAccepts(credential, newPassword, newHash) ? 'Choose a new password, not the temporary one.' : null);
  if (problem) throw new PartnerApiError(problem, 400, 'weak_password');

  credential.passwordHash = newHash;
  delete credential.demoPassword;
  delete credential.temporaryExpiresAt;
  credential.mustChangePassword = false;
  challenges.delete(challenge);

  recordAudit(state, { partnerId: account.id, actor: user.userId, action: 'login.password_set', detail: `${user.userId} set their own password.` });
  if (account.status === 'invited' && user.role === 'owner') {
    account.status = 'active';
    account.activatedAt = new Date().toISOString();
    recordAudit(state, { partnerId: account.id, actor: user.userId, action: 'partner.activated', detail: 'Owner set a password and signed in.' });
  }
  return startSession(user, state);
}

/**
 * The signed-in partner, or null.
 *
 * DUMMY: re-checks the stored session against the demo store, the way the
 * server re-reads the session on every request — suspending the partner,
 * turning the login off or resetting its password ends it for good (those
 * actions revoke sessions, so reactivating doesn't bring it back).
 * BACKEND: GET /api/partner/session → { session } | 401 (no cookie, or the
 *   offers service revoked it — the BFF then clears the cookie).
 */
export async function getPartnerSession(): Promise<PartnerSession | null> {
  if (backendEnabled()) {
    try {
      const { session } = await bff<{ session?: PartnerSession }>('GET', '/session');
      return session?.user && session.partner ? session : null;
    } catch (error) {
      if (error instanceof PartnerApiError && error.status === 401) return null;
      throw error;
    }
  }

  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    const session = raw ? (JSON.parse(raw) as PartnerSession) : null;
    if (!session) return null;
    const state = store();
    const user = state.users.find((candidate) => candidate.userId === session.user.userId);
    const credential = state.credentials[session.user.userId];
    const account = state.partners.find((candidate) => candidate.id === session.partner.id);
    const revoked =
      !!credential?.sessionsRevokedAt && Date.parse(credential.sessionsRevokedAt) > Date.parse(session.signedInAt);
    if (
      session.expiresAt <= Date.now() ||
      !user ||
      !credential ||
      !account ||
      credential.status !== 'active' ||
      credential.mustChangePassword ||
      account.status === 'suspended' ||
      revoked
    ) {
      window.localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return { ...session, user: { ...user, lastActiveAt: session.user.lastActiveAt }, partner: { ...account } };
  } catch {
    return null;
  }
}

/** BACKEND: POST /api/partner/logout → 204 (revokes the session; the BFF always clears the cookie). */
export async function partnerSignOut(): Promise<void> {
  if (backendEnabled()) {
    await bff('POST', '/logout');
    return;
  }
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** BACKEND: POST /api/partner/password { currentPassword, newPassword } → 204 (revokes other sessions). */
export async function changePartnerPassword(
  session: PartnerSession,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (backendEnabled()) {
    await bff('POST', '/password', { currentPassword, newPassword });
    return;
  }

  await pause(400);
  const { userId } = session.user;
  // Hash before reading the store: everything after this is synchronous.
  const [currentHash, newHash] = await Promise.all([sha256Hex(currentPassword), sha256Hex(newPassword)]);
  const state = store();
  const credential = state.credentials[userId];
  if (!credential || !credentialAccepts(credential, currentPassword, currentHash)) {
    throw new PartnerApiError('Your current password is incorrect.', 400, 'invalid_credentials');
  }
  const problem = newPasswordProblem(newPassword, { userId, previous: currentPassword });
  if (problem) throw new PartnerApiError(problem, 400, 'weak_password');
  credential.passwordHash = newHash;
  delete credential.demoPassword;
  recordAudit(state, { partnerId: session.partner.id, actor: userId, action: 'login.password_set', detail: `${userId} changed their password.` });
  persist(state);
}

// ── Overview ────────────────────────────────────────────────────────────────

function partnerCampaigns(partnerId: string): PartnerCampaign[] {
  return store().campaigns.filter((campaign) => campaign.partnerId === partnerId);
}

function zeroStats(): CampaignStats {
  return {
    reach: 0,
    impressions: 0,
    opens: 0,
    claims: 0,
    eventsCreated: 0,
    applied: 0,
    redeemed: 0,
    discountMinor: 0,
    gmvMinor: 0,
    checkouts: 0,
    units: 0,
    reversed: 0,
  };
}

function sumStats(campaigns: readonly PartnerCampaign[]): CampaignStats {
  const totals = zeroStats();
  for (const campaign of campaigns) {
    for (const key of Object.keys(totals) as (keyof CampaignStats)[]) {
      totals[key] = key === 'reach' ? Math.max(totals.reach, campaign.stats.reach) : totals[key] + campaign.stats[key];
    }
  }
  return totals;
}

/**
 * Dashboard numbers for the signed-in partner, overall and per channel.
 *
 * BACKEND: GET /api/partner/overview?days=30 → PartnerOverview
 *   (aggregated from offer_events + redemptions by the offers service).
 */
export async function getPartnerOverview(session: PartnerSession): Promise<PartnerOverview> {
  if (backendEnabled()) return bff<PartnerOverview>('GET', '/overview?days=30');

  await pause();
  const state = store();
  const account = partnerById(session.partner.id, state);
  const campaigns = state.campaigns.filter((campaign) => campaign.partnerId === account.id);
  const isRunning = (campaign: PartnerCampaign) => ['live', 'paused', 'ended'].includes(campaign.status);
  const running = campaigns.filter(isRunning);
  const live = campaigns.filter((campaign) => campaign.status === 'live');
  const totals = sumStats(running);
  const campaignIds = new Set(campaigns.map((campaign) => campaign.id));
  const redemptions = state.redemptions.filter((row) => campaignIds.has(row.campaignId));

  const byDistrict = new Map<string, number>();
  for (const row of redemptions) {
    const districtId = row.outletId ? state.outlets.find((candidate) => candidate.id === row.outletId)?.districtId : undefined;
    if (districtId) byDistrict.set(districtId, (byDistrict.get(districtId) ?? 0) + 1);
  }
  const byChannel: PartnerChannelTotals[] = account.channels.map((channel) => {
    const own = campaigns.filter((campaign) => campaign.channel === channel);
    return {
      channel,
      campaigns: own.length,
      liveCampaigns: own.filter((campaign) => campaign.status === 'live').length,
      totals: sumStats(own.filter(isRunning)),
    };
  });

  return {
    partner: account,
    totals,
    byChannel,
    liveCampaigns: live.length,
    // A partner with nothing live has no activity to chart (e.g. just onboarded).
    daily: live.length > 0 ? dummyDailySeries(session.partner.id, sumStats(live)) : [],
    recentRedemptions: redemptions.slice(0, 8),
    topDistricts: [...byDistrict.entries()]
      .map(([districtId, redeemed]) => ({ districtId, redeemed }))
      .sort((a, b) => b.redeemed - a.redeemed)
      .slice(0, 5),
  };
}

// ── Campaigns ───────────────────────────────────────────────────────────────

const STATUS_ORDER: Record<PartnerCampaign['status'], number> = {
  live: 0,
  paused: 1,
  scheduled: 2,
  in_review: 3,
  rejected: 4,
  draft: 5,
  ended: 6,
};

/** BACKEND: GET /api/partner/campaigns → { campaigns: PartnerCampaign[] } */
export async function listPartnerCampaigns(session: PartnerSession): Promise<PartnerCampaign[]> {
  if (backendEnabled()) return (await bff<{ campaigns: PartnerCampaign[] }>('GET', '/campaigns')).campaigns;

  await pause();
  return partnerCampaigns(session.partner.id).sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.schedule.startAt.localeCompare(a.schedule.startAt),
  );
}

/** BACKEND: GET /api/partner/campaigns/:id → PartnerCampaign | 404 */
export async function getPartnerCampaign(session: PartnerSession, campaignId: string): Promise<PartnerCampaign> {
  if (backendEnabled()) return bff<PartnerCampaign>('GET', `/campaigns/${encodeURIComponent(campaignId)}`);

  await pause();
  const campaign = partnerCampaigns(session.partner.id).find((candidate) => candidate.id === campaignId);
  if (!campaign) throw new PartnerApiError('Campaign not found.', 404, 'not_found');
  return campaign;
}

/**
 * The partner-editable fields of a campaign, built from a validated draft.
 * Only the chosen channel's settings are kept (a resubmission can switch
 * channel), so stale online/booking/outlet settings never linger.
 */
function campaignFields(draft: CampaignDraft) {
  const targeting = normaliseTargeting(draft.targeting);
  const online =
    draft.channel === 'online_code' && draft.online
      ? {
          ...draft.online,
          landingUrl: draft.online.landingUrl.trim(),
          ...(draft.online.applyUrlTemplate?.trim() ? { applyUrlTemplate: draft.online.applyUrlTemplate.trim() } : {}),
          appliesTo: draft.online.appliesTo.trim(),
        }
      : undefined;
  if (online && !draft.online?.applyUrlTemplate?.trim()) delete online.applyUrlTemplate;
  return {
    headline: draft.headline.trim(),
    description: draft.description.trim(),
    terms: draft.terms.map((term) => term.trim()).filter(Boolean),
    creative: { storyImageUrl: draft.storyImageUrl, coverImageUrl: draft.coverImageUrl },
    offer: { ...draft.offer, label: offerLabel(draft.offer) },
    voucherPolicy: draft.voucherPolicy,
    targeting,
    channel: draft.channel,
    online,
    booking:
      draft.channel === 'api_booking' && draft.booking ? { ...draft.booking, scope: draft.booking.scope.trim() } : undefined,
    outletIds: draft.channel === 'in_store' ? draft.outletIds : [],
    schedule: { startAt: draft.startAt, endAt: draft.endAt },
    eventDefaults: { eventType: draft.eventType, name: draft.eventName.trim() },
  } satisfies Partial<PartnerCampaign>;
}

/**
 * Submit a campaign for Lessgo review — a new one, or (`resubmitOf`) a
 * rejected one after addressing the review note, which keeps its id.
 *
 * `idempotencyKey` names the submit, not the request: the wizard keeps it
 * across retries (idempotency.ts), so a retry after a timeout gets back the
 * campaign the first attempt created rather than a duplicate. Only the POST
 * sends it; DUMMY ignores it.
 *
 * BACKEND:
 *   POST /api/partner/campaigns (Idempotency-Key) { draft }
 *     → 201 PartnerCampaign { status: "in_review" } (the same key again → that campaign)
 *     | 422 { code: "validation", details: DraftErrors }
 *   PUT /api/partner/campaigns/:id { draft }   (resubmission)
 *     → 200 PartnerCampaign { status: "in_review" } | 409 unless "rejected" or
 *     "draft" (withdrawn from review) | 422
 *   An admin approves it in the Admin portal (→ "scheduled"/"live"). From
 *   then on the offers service's distribution engine matches users against
 *   `targeting` (home location + age/gender) for GET /offers/tray, and mints
 *   each user's unique voucher on claim, enforcing voucherPolicy limits
 *   atomically.
 */
export async function submitPartnerCampaign(
  session: PartnerSession,
  draft: CampaignDraft,
  options: { idempotencyKey: string; resubmitOf?: string },
): Promise<PartnerCampaign> {
  if (backendEnabled()) {
    return options.resubmitOf
      ? bff<PartnerCampaign>('PUT', `/campaigns/${encodeURIComponent(options.resubmitOf)}`, { draft })
      : bff<PartnerCampaign>('POST', '/campaigns', { draft }, { idempotencyKey: options.idempotencyKey });
  }

  await pause(600);
  // Synchronous from here: read the store once and save that same object.
  const state = store();
  const errors = validateCampaignDraft(draft, { partner: draftContextFor(partnerById(session.partner.id, state)) });
  if (hasDraftErrors(errors)) {
    throw new PartnerApiError('Fix the highlighted steps and submit again.', 422, 'validation', errors);
  }
  const ownOutletIds = new Set(
    state.outlets
      .filter((candidate) => candidate.partnerId === session.partner.id && candidate.status !== 'removed')
      .map((candidate) => candidate.id),
  );
  if (draft.outletIds.some((id) => !ownOutletIds.has(id))) {
    throw new PartnerApiError('One of the selected outlets no longer exists.', 422, 'validation');
  }

  const now = new Date().toISOString();
  const fields = campaignFields(draft);

  if (options.resubmitOf) {
    const rejected = state.campaigns.find(
      (candidate) => candidate.id === options.resubmitOf && candidate.partnerId === session.partner.id,
    );
    if (!rejected) throw new PartnerApiError('Campaign not found.', 404, 'not_found');
    // Rejected ones, or drafts withdrawn from review.
    if (rejected.status !== 'rejected' && rejected.status !== 'draft') {
      throw new PartnerApiError('Only campaigns that need changes or were withdrawn can be resubmitted.', 409, 'invalid_state');
    }
    Object.assign(rejected, fields, {
      status: 'in_review',
      updatedAt: now,
      submittedAt: now,
      // A new submission: an admin decision on the previous one is refused (409 review_stale).
      reviewRevision: (rejected.reviewRevision ?? 0) + 1,
    });
    if (!fields.online) delete rejected.online;
    if (!fields.booking) delete rejected.booking;
    delete rejected.reviewNote;
    rejected.stats.reach = estimateReach(fields.targeting);
    recordAudit(state, {
      partnerId: session.partner.id,
      actor: session.user.userId,
      action: 'campaign.submitted',
      detail: `Resubmitted “${rejected.headline}” after changes.`,
    });
    persist(state);
    return rejected;
  }

  const campaign: PartnerCampaign = {
    id: randomId('cmp'),
    partnerId: session.partner.id,
    status: 'in_review',
    ...fields,
    createdAt: now,
    updatedAt: now,
    submittedAt: now,
    reviewRevision: 1,
    stats: { ...zeroStats(), reach: estimateReach(fields.targeting) },
  };
  if (!campaign.online) delete campaign.online;
  if (!campaign.booking) delete campaign.booking;
  state.campaigns.unshift(campaign);
  recordAudit(state, {
    partnerId: session.partner.id,
    actor: session.user.userId,
    action: 'campaign.submitted',
    detail: `Submitted “${campaign.headline}”.`,
  });
  persist(state);
  return campaign;
}

/** DUMMY: the offers service's wording when a status change isn't possible. */
const STATUS_CHANGE_VERB: Record<PartnerCampaignStatusChange, string> = {
  paused: 'paused',
  live: 'resumed',
  ended: 'ended',
  draft: 'withdrawn from review',
};

/** DUMMY: one of the partner's campaigns, for a login that may change campaigns. */
function writableCampaign(session: PartnerSession, state: DemoState, campaignId: string): PartnerCampaign {
  if (!can(session.user.role, 'campaigns.write')) {
    throw new PartnerApiError(PERMISSION_DENIED['campaigns.write'] ?? 'This login can’t do that.', 403, 'forbidden');
  }
  const campaign = state.campaigns.find(
    (candidate) => candidate.id === campaignId && candidate.partnerId === session.partner.id,
  );
  if (!campaign) throw new PartnerApiError('Campaign not found.', 404, 'not_found');
  return campaign;
}

/**
 * Pause or resume a running campaign, end it now, or withdraw it from review.
 * Paused and ended campaigns leave the tray at once and nobody can claim new
 * vouchers; vouchers already claimed stay valid until they expire. A
 * withdrawn campaign is an editable draft again: edit and submit it like a
 * rejected one (submitPartnerCampaign with `resubmitOf`). Scheduled
 * campaigns can't be ended.
 *
 * BACKEND: PATCH /api/partner/campaigns/:id { status: "paused" | "live" | "ended" | "draft" }
 *   → PartnerCampaign (ending early moves schedule.endAt to now)
 *   | 409 invalid_state (not from its current status, rules.ts PARTNER_CAMPAIGN_TRANSITIONS)
 *   | 409 channel_not_live when resuming a campaign whose online channel
 *   Lessgo has taken offline (or not approved yet) — only Lessgo can undo that.
 */
export async function setCampaignStatus(
  session: PartnerSession,
  campaignId: string,
  status: PartnerCampaignStatusChange,
): Promise<PartnerCampaign> {
  if (backendEnabled()) {
    return bff<PartnerCampaign>('PATCH', `/campaigns/${encodeURIComponent(campaignId)}`, { status });
  }

  await pause();
  const state = store();
  const campaign = writableCampaign(session, state, campaignId);
  if (!canChangeCampaignStatus(campaign.status, status)) {
    throw new PartnerApiError(
      `A ${campaign.status.replace('_', ' ')} campaign can’t be ${STATUS_CHANGE_VERB[status]}.`,
      409,
      'invalid_state',
    );
  }
  if (status === 'live' && !channelIsLive(partnerById(session.partner.id, state), campaign.channel)) {
    throw new PartnerApiError(
      'Lessgo has taken this channel offline. It can be resumed once the connection is live again (Integrations).',
      409,
      'channel_not_live',
    );
  }
  const now = new Date().toISOString();
  // Ended early: the dates show when it really stopped.
  if (status === 'ended' && campaign.schedule.endAt > now) campaign.schedule = { ...campaign.schedule, endAt: now };
  campaign.status = status;
  campaign.updatedAt = now;
  if (status === 'ended' || status === 'draft') {
    recordAudit(state, {
      partnerId: session.partner.id,
      actor: session.user.userId,
      action: status === 'ended' ? 'campaign.ended' : 'campaign.withdrawn',
      detail:
        status === 'ended'
          ? `Ended “${campaign.headline}” early; coupons already claimed stay valid until they expire.`
          : `Withdrew “${campaign.headline}” from review.`,
    });
  }
  persist(state);
  return campaign;
}

/**
 * Move a live or paused campaign's end — at least an hour from now, at most
 * 180 days after the start (rules.ts campaignEndDateProblem). To stop it
 * sooner, end it now (setCampaignStatus "ended").
 *
 * BACKEND: PATCH /api/partner/campaigns/:id/schedule { endAt } (ISO)
 *   → PartnerCampaign | 422 validation (the campaignEndDateProblem message)
 *   | 409 invalid_state (not live or paused).
 */
export async function changeCampaignEndDate(session: PartnerSession, campaignId: string, endAt: string): Promise<PartnerCampaign> {
  if (backendEnabled()) {
    return bff<PartnerCampaign>('PATCH', `/campaigns/${encodeURIComponent(campaignId)}/schedule`, { endAt });
  }

  await pause();
  const state = store();
  const campaign = writableCampaign(session, state, campaignId);
  if (!canChangeCampaignEnd(campaign.status)) {
    throw new PartnerApiError('Only a live or paused campaign’s end date can be changed.', 409, 'invalid_state');
  }
  const nextEndMs = Date.parse(endAt);
  const problem = campaignEndDateProblem(
    { startMs: Date.parse(campaign.schedule.startAt), endMs: Date.parse(campaign.schedule.endAt) },
    nextEndMs,
    Date.now(),
  );
  if (problem) throw new PartnerApiError(problem, 422, 'validation');
  const previous = campaign.schedule.endAt;
  campaign.schedule = { ...campaign.schedule, endAt: new Date(nextEndMs).toISOString() };
  campaign.updatedAt = new Date().toISOString();
  recordAudit(state, {
    partnerId: session.partner.id,
    actor: session.user.userId,
    action: 'campaign.end_changed',
    detail: `Moved the end of “${campaign.headline}” from ${previous} to ${campaign.schedule.endAt}.`,
  });
  persist(state);
  return campaign;
}

// ── Outlets ─────────────────────────────────────────────────────────────────

/** BACKEND: GET /api/partner/outlets → { outlets: PartnerOutlet[] } (removed ones never come back). */
export async function listPartnerOutlets(session: PartnerSession): Promise<PartnerOutlet[]> {
  if (backendEnabled()) return (await bff<{ outlets: PartnerOutlet[] }>('GET', '/outlets')).outlets;

  await pause(250);
  return store().outlets.filter((candidate) => candidate.partnerId === session.partner.id && candidate.status !== 'removed');
}

export interface OutletInput {
  name: string;
  address: string;
  pincode: string;
  stateCode: string;
  districtId: string;
  coordinates: [number, number];
}

function haversineKm([lat1, lng1]: readonly [number, number], [lat2, lng2]: readonly [number, number]): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Hard checks for a new outlet; null when it can be saved. */
export function outletProblem(input: OutletInput): string | null {
  if (input.name.trim().length < 3) return 'Give the outlet a name.';
  if (input.address.trim().length < 8) return 'Add the street address.';
  if (!input.stateCode) return 'Pick the state or union territory.';
  if (!isPincodeInState(input.pincode, input.stateCode)) return 'That PIN code isn’t in the selected state.';
  if (stateCodeOfDistrict(input.districtId) !== input.stateCode) return 'Pick a district in the selected state.';
  const [lat, lng] = input.coordinates;
  if (!(lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 97.5)) return 'The map pin must be inside India.';
  return null;
}

/**
 * Soft check for a pin that is far from its district. District centres are
 * approximate and big districts (Kutch, Leh, Lahaul & Spiti…) span well over
 * 100 km, so this asks for a second look instead of blocking the save.
 */
export function outletPinWarning(input: Pick<OutletInput, 'districtId' | 'coordinates'>): string | null {
  const district = getGeoDistrict(input.districtId);
  if (!district) return null;
  const distanceKm = haversineKm(district.centroid, input.coordinates);
  if (distanceKm <= 60) return null;
  return `The pin is about ${Math.round(distanceKm)} km from the centre of ${district.name}. Double-check the coordinates before saving.`;
}

/**
 * Add an outlet. New outlets can be picked as event venues straight away.
 *
 * BACKEND: POST /api/partner/outlets { OutletInput } → 201 PartnerOutlet
 *   (server checks PIN → district against the India Post directory).
 */
export async function createPartnerOutlet(session: PartnerSession, input: OutletInput): Promise<PartnerOutlet> {
  if (backendEnabled()) return bff<PartnerOutlet>('POST', '/outlets', input);

  await pause(450);
  const problem = outletProblem(input);
  if (problem) throw new PartnerApiError(problem, 422, 'validation');
  const created: PartnerOutlet = {
    id: randomId('out'),
    partnerId: session.partner.id,
    name: input.name.trim(),
    address: input.address.trim(),
    pincode: input.pincode,
    stateCode: input.stateCode,
    districtId: input.districtId,
    coordinates: input.coordinates,
    status: 'active',
  };
  const state = store();
  state.outlets.push(created);
  persist(state);
  return created;
}

/** DUMMY: one of the partner's outlets (not removed), for a login that may change outlets. */
function writableOutlet(session: PartnerSession, state: DemoState, outletId: string) {
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'outlets.write', 'outlets');
  const outlet = state.outlets.find(
    (candidate) => candidate.id === outletId && candidate.partnerId === account.id && candidate.status !== 'removed',
  );
  if (!outlet) throw new PartnerApiError('Outlet not found.', 404, 'not_found');
  return { account, outlet };
}

/**
 * Edit an outlet: every field, with the same checks as adding one. Moving it
 * — another district, or the map pin more than ~10 m away — waits until its
 * upcoming venue bookings are over or cancelled; a new name carries over to
 * them.
 *
 * BACKEND: PUT /api/partner/outlets/:id { OutletInput } → PartnerOutlet
 *   | 422 validation | 404 | 409 bookings_exist, details { refs } (show the message).
 */
export async function updatePartnerOutlet(session: PartnerSession, outletId: string, input: OutletInput): Promise<PartnerOutlet> {
  if (backendEnabled()) return bff<PartnerOutlet>('PUT', `/outlets/${encodeURIComponent(outletId)}`, input);

  await pause(450);
  const problem = outletProblem(input);
  if (problem) throw new PartnerApiError(problem, 422, 'validation');
  const state = store();
  const { account, outlet } = writableOutlet(session, state, outletId);
  const [lat, lng] = outlet.coordinates;
  const moved =
    outlet.districtId !== input.districtId ||
    Math.abs(lat - input.coordinates[0]) > 1e-4 ||
    Math.abs(lng - input.coordinates[1]) > 1e-4;
  const upcoming = upcomingDemoBookings(venueRecord(state, account).bookings, outletId, Date.now());
  if (moved && upcoming.length > 0) {
    const refs = upcoming.slice(0, 20).map((booking) => booking.ref);
    throw new PartnerApiError(
      `Guests have upcoming bookings here (${refs.join(', ')}). You can move the outlet once they’re over, or after cancelling them.`,
      409,
      'bookings_exist',
      undefined,
      { refs },
    );
  }
  const name = input.name.trim();
  const previousName = outlet.name;
  // Upcoming bookings show the outlet's current name.
  if (name !== previousName) for (const booking of upcoming) booking.outletName = name;
  Object.assign(outlet, {
    name,
    address: input.address.trim(),
    pincode: normalisePincode(input.pincode),
    stateCode: input.stateCode,
    districtId: input.districtId,
    coordinates: [input.coordinates[0], input.coordinates[1]],
  });
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'outlet.updated',
    detail: name === previousName ? `Edited outlet “${name}”.` : `Edited outlet “${previousName}” (now “${name}”).`,
  });
  persist(state);
  return { ...outlet, coordinates: [outlet.coordinates[0], outlet.coordinates[1]] };
}

/** BACKEND: PATCH /api/partner/outlets/:id { status: "active" | "paused" } → PartnerOutlet */
export async function setOutletStatus(
  session: PartnerSession,
  outletId: string,
  status: Exclude<PartnerOutlet['status'], 'removed'>,
): Promise<PartnerOutlet> {
  if (backendEnabled()) return bff<PartnerOutlet>('PATCH', `/outlets/${encodeURIComponent(outletId)}`, { status });

  await pause(250);
  const state = store();
  const found = state.outlets.find(
    (candidate) => candidate.id === outletId && candidate.partnerId === session.partner.id && candidate.status !== 'removed',
  );
  if (!found) throw new PartnerApiError('Outlet not found.', 404, 'not_found');
  found.status = status;
  persist(state);
  return found;
}

/** Campaigns still running (or about to): an outlet they list matters. */
const RUNNING_CAMPAIGN_STATUSES: readonly PartnerCampaign['status'][] = ['in_review', 'scheduled', 'live', 'paused'];
/** Not over yet: a removed outlet is taken off these when they list other outlets too. */
const OPEN_CAMPAIGN_STATUSES: readonly PartnerCampaign['status'][] = [...RUNNING_CAMPAIGN_STATUSES, 'draft', 'rejected'];
const OUTLET_REMOVAL_REASON = 'The venue closed this outlet.';

/** DUMMY: the offers service's reasons an outlet can't be removed yet. */
function demoOutletBlockers(state: DemoState, outlet: PartnerOutlet): OutletRemovalBlocker[] {
  const staff = state.users.filter(
    (member) =>
      member.partnerId === outlet.partnerId &&
      member.role === 'cashier' &&
      member.outletId === outlet.id &&
      state.credentials[member.userId]?.status === 'active',
  );
  // Running campaigns listing it and no other outlet that's still open.
  const open = new Set(
    state.outlets
      .filter((candidate) => candidate.partnerId === outlet.partnerId && candidate.status !== 'removed')
      .map((candidate) => candidate.id),
  );
  const onlyHere = state.campaigns.filter(
    (campaign) =>
      campaign.partnerId === outlet.partnerId &&
      RUNNING_CAMPAIGN_STATUSES.includes(campaign.status) &&
      campaign.outletIds.includes(outlet.id) &&
      !campaign.outletIds.some((id) => id !== outlet.id && open.has(id)),
  );
  const blockers: OutletRemovalBlocker[] = [];
  if (staff.length > 0) {
    blockers.push({
      code: 'staff_assigned',
      message: `Counter staff work at “${outlet.name}” (${staff.map((member) => member.userId).join(', ')}). Move them to another outlet or turn their logins off under Team first.`,
      userIds: staff.map((member) => member.userId),
    });
  }
  if (onlyHere.length > 0) {
    const first = onlyHere[0];
    const action =
      first.status === 'in_review'
        ? 'withdraw it from review'
        : first.status === 'scheduled'
          ? 'wait until it starts and end it, or ask Lessgo to cancel it'
          : 'end it';
    blockers.push({
      code: 'only_campaign_outlet',
      message: `“${first.headline}” runs only at this outlet — ${action} first${onlyHere.length > 1 ? ` (and ${onlyHere.length - 1} more)` : ''}.`,
      campaignIds: onlyHere.map((campaign) => campaign.id),
    });
  }
  return blockers;
}

/** DUMMY: running campaigns that list the outlet and others too (removing it takes it off them). */
function campaignsSharing(state: DemoState, outlet: PartnerOutlet, statuses: readonly PartnerCampaign['status'][]): PartnerCampaign[] {
  return state.campaigns.filter(
    (campaign) =>
      campaign.partnerId === outlet.partnerId &&
      statuses.includes(campaign.status) &&
      campaign.outletIds.length > 1 &&
      campaign.outletIds.includes(outlet.id),
  );
}

/** UPI advances already paid on these bookings: refunded by the partner by hand. */
const upiAdvancesPaid = (bookings: readonly DemoVenueBooking[]) =>
  bookings.filter(
    (booking) => booking.payment.mode === 'upi_prepay' && (booking.payment.status === 'submitted' || booking.payment.status === 'verified'),
  ).length;

/**
 * What removing the outlet would do — or, in `blockers`, why it can't be
 * removed yet: counter staff still work there (move them or turn their logins
 * off under Team), or a running campaign has no other open outlet (end it, or
 * withdraw it from review).
 *
 * BACKEND: GET /api/partner/outlets/:id/removal → OutletRemovalCheck (owners: outlets.write)
 */
export async function getOutletRemovalCheck(session: PartnerSession, outletId: string): Promise<OutletRemovalCheck> {
  if (backendEnabled()) return bff<OutletRemovalCheck>('GET', `/outlets/${encodeURIComponent(outletId)}/removal`);

  await pause(300);
  const state = store();
  const { account, outlet } = writableOutlet(session, state, outletId);
  const upcoming = upcomingDemoBookings(venueRecord(state, account).bookings, outletId, Date.now());
  return {
    blockers: demoOutletBlockers(state, outlet),
    upcomingBookings: upcoming.length,
    upiAdvancesToRefund: upiAdvancesPaid(upcoming),
    campaigns: campaignsSharing(state, outlet, RUNNING_CAMPAIGN_STATUSES).map((campaign) => ({
      id: campaign.id,
      headline: campaign.headline,
    })),
  };
}

/**
 * Remove an outlet. It's archived — bookings, redemptions and reports keep
 * it, but groups can't pick or book it and it leaves the portal — its
 * upcoming bookings are declined or cancelled (guests are told; online
 * advances are refunded automatically, UPI advances become "refund due" for
 * the partner to refund by hand), campaigns that list other outlets too drop
 * it, and its booking setup is switched off. Safe to repeat: on an outlet
 * already removed it finishes whatever a removal cut short and returns the
 * same kind of result.
 *
 * BACKEND: DELETE /api/partner/outlets/:id → OutletRemovalResult
 *   | 409 outlet_in_use, details { blockers } (see getOutletRemovalCheck) | 404.
 */
export async function removePartnerOutlet(session: PartnerSession, outletId: string): Promise<OutletRemovalResult> {
  if (backendEnabled()) return bff<OutletRemovalResult>('DELETE', `/outlets/${encodeURIComponent(outletId)}`);

  await pause(500);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'outlets.write', 'outlets');
  // Removed ones too: repeating a removal finishes it.
  const outlet = state.outlets.find((candidate) => candidate.id === outletId && candidate.partnerId === account.id);
  if (!outlet) throw new PartnerApiError('Outlet not found.', 404, 'not_found');
  const resumed = outlet.status === 'removed';
  const now = new Date().toISOString();
  if (!resumed) {
    const blockers = demoOutletBlockers(state, outlet);
    if (blockers.length > 0) throw new PartnerApiError(blockers[0].message, 409, 'outlet_in_use', undefined, { blockers });
    outlet.status = 'removed';
    outlet.removedAt = now;
  }
  const record = venueRecord(state, account);
  const upcoming = upcomingDemoBookings(record.bookings, outletId, Date.parse(now));
  for (const booking of upcoming) {
    partnerCloseDemoBooking(booking, booking.status === 'pending' ? 'declined' : 'cancelled', OUTLET_REMOVAL_REASON, now);
  }
  const upiAdvancesToRefund = upcoming.filter(
    (booking) => booking.payment.mode === 'upi_prepay' && booking.payment.status === 'refund_due',
  ).length;
  for (const campaign of campaignsSharing(state, outlet, OPEN_CAMPAIGN_STATUSES)) {
    campaign.outletIds = campaign.outletIds.filter((id) => id !== outletId);
    campaign.updatedAt = now;
  }
  const setup = record.setups[outletId];
  if (setup) {
    setup.enabled = false;
    setup.updatedAt = now;
  }
  if (!resumed || upcoming.length > 0) {
    recordAudit(state, {
      partnerId: account.id,
      actor: session.user.userId,
      action: 'outlet.removed',
      detail: `${resumed ? 'Finished removing' : 'Removed'} outlet “${outlet.name}”${
        upcoming.length > 0 ? `; cancelled ${upcoming.length} upcoming booking${upcoming.length === 1 ? '' : 's'}` : ''
      }.`,
    });
  }
  persist(state);
  return { outlet: { ...outlet }, cancelledBookings: upcoming.length, upiAdvancesToRefund, needsAttention: [] };
}

// ── Redemption ──────────────────────────────────────────────────────────────

function toLookup(voucher: DemoVoucher): PartnerVoucherLookup {
  const campaign = store().campaigns.find((candidate) => candidate.id === voucher.campaignId);
  if (!campaign) throw new PartnerApiError('No Lessgo voucher matches this code.', 404, 'not_found');
  const expired = voucher.status !== 'redeemed' && Date.parse(voucher.validUntil) <= Date.now();
  return {
    voucherId: voucher.voucherId,
    code: voucher.code,
    maskedCode: maskVoucherCode(voucher.code),
    campaignId: campaign.id,
    campaignHeadline: campaign.headline,
    offer: campaign.offer,
    status: expired ? 'expired' : voucher.status,
    holderDisplayName: voucher.holderDisplayName,
    eventName: voucher.eventName,
    eventStartAt: voucher.eventStartAt,
    acceptedCount: voucher.acceptedCount,
    ...(voucher.outletId ? { outletId: voucher.outletId } : {}),
    validUntil: voucher.validUntil,
    ...(voucher.redeemedAt ? { redeemedAt: voucher.redeemedAt } : {}),
    ...(voucher.redemptionId ? { redemptionId: voucher.redemptionId } : {}),
  };
}

/**
 * Look a voucher up from a scanned QR payload or a typed code.
 *
 * DUMMY: any 6-digit live code is accepted.
 * BACKEND: POST /api/partner/vouchers/lookup { input } → PartnerVoucherLookup
 *   QR payloads carry the rotating code, which the offers service verifies
 *   as a 30-second TOTP (±1 step) so screenshots can't be reused. Unknown
 *   codes and other partners' codes both return 404.
 */
export async function lookupVoucher(session: PartnerSession, input: string): Promise<PartnerVoucherLookup> {
  if (backendEnabled()) return bff<PartnerVoucherLookup>('POST', '/vouchers/lookup', { input });

  await pause(400);
  const parsed = parseRedemptionInput(input);
  if (parsed.kind === 'invalid') throw new PartnerApiError(parsed.reason, 400, 'invalid_input');
  const voucher = store().vouchers.find((candidate) =>
    parsed.kind === 'qr' ? candidate.voucherId === parsed.voucherId : candidate.code === parsed.code,
  );
  if (!voucher || voucher.partnerId !== session.partner.id) {
    throw new PartnerApiError('No Lessgo voucher matches this code.', 404, 'not_found');
  }
  return toLookup(voucher);
}

export interface RedeemRequest {
  voucherId: string;
  /** Required only when the campaign explicitly restricts redemption outlets. */
  outletId?: string;
  billMinor: number;
  /** The 6-digit live code when the code was typed rather than scanned. */
  liveCode?: string;
}

/**
 * Confirm an in-person redemption.
 *
 * `idempotencyKey` names this redemption: the console mints one per
 * looked-up voucher and reuses it on every Confirm retry (idempotency.ts), so
 * a retry after a timeout gets the redemption the first attempt booked rather
 * than 409 not_redeemable. DUMMY ignores it.
 *
 * BACKEND: POST /api/partner/redemptions (Idempotency-Key) { RedeemRequest }
 *   → 201 PartnerRedemption (the same key again → that redemption)
 *   | 409 not_redeemable | 409 idempotency_conflict (key used for another voucher).
 *   The offers service flips the voucher to "redeemed" and emits
 *   voucher.redeemed: the app shows "Coupon Redeemed" on the event, and for
 *   percent offers the coupon-credit expense is booked with the actual
 *   discount (backend-transactions-service /internal/coupon-credits).
 *   Enterprise partners can report the same thing from their POS via
 *   POST /webhooks/offers/:partnerId (HMAC-signed) instead of this console.
 */
export async function redeemVoucher(
  session: PartnerSession,
  request: RedeemRequest,
  options: { idempotencyKey: string },
): Promise<PartnerRedemption> {
  if (backendEnabled()) {
    return bff<PartnerRedemption>('POST', '/redemptions', request, { idempotencyKey: options.idempotencyKey });
  }

  await pause(550);
  const state = store();
  const voucher = state.vouchers.find(
    (candidate) => candidate.voucherId === request.voucherId && candidate.partnerId === session.partner.id,
  );
  if (!voucher) throw new PartnerApiError('No Lessgo voucher matches this code.', 404, 'not_found');
  const current = toLookup(voucher);
  if (current.status !== 'applied') {
    throw new PartnerApiError(
      current.status === 'redeemed' ? 'This voucher was already redeemed.' : 'This voucher can’t be redeemed.',
      409,
      'not_redeemable',
    );
  }
  const campaign = state.campaigns.find((candidate) => candidate.id === voucher.campaignId);
  if (!campaign) throw new PartnerApiError('Campaign not found.', 404, 'not_found');
  const requestedOutletId = session.user.role === 'cashier' ? session.user.outletId : request.outletId;
  const outlet = requestedOutletId
    ? state.outlets.find(
        (candidate) =>
          candidate.id === requestedOutletId && candidate.partnerId === session.partner.id && candidate.status !== 'removed',
      )
    : undefined;
  if (campaign.outletIds.length > 0 && (!outlet || !campaign.outletIds.includes(outlet.id))) {
    throw new PartnerApiError('Pick the outlet you’re redeeming at.', 400, 'invalid_input');
  }
  const quote = computeDiscount(campaign.offer, request.billMinor);
  if (!quote.eligible) throw new PartnerApiError(quote.note ?? 'This bill isn’t eligible.', 400, 'not_eligible');

  const redemption: PartnerRedemption = {
    id: randomId('rdm'),
    voucherId: voucher.voucherId,
    maskedCode: maskVoucherCode(voucher.code),
    campaignId: campaign.id,
    channel: 'in_store',
    ...(outlet ? { outletId: outlet.id } : {}),
    staffUserId: session.user.userId,
    holderDisplayName: voucher.holderDisplayName,
    groupSize: voucher.acceptedCount,
    billMinor: request.billMinor,
    discountMinor: quote.discountMinor,
    redeemedAt: new Date().toISOString(),
    source: 'console',
  };
  voucher.status = 'redeemed';
  voucher.redeemedAt = redemption.redeemedAt;
  voucher.redemptionId = redemption.id;
  campaign.stats.redeemed += 1;
  campaign.stats.discountMinor += quote.discountMinor;
  campaign.stats.gmvMinor += request.billMinor;
  state.redemptions.unshift(redemption);
  persist(state);
  return redemption;
}

/**
 * Confirmed coupon uses: outlet redemptions, online orders and bookings.
 *
 * BACKEND: GET /api/partner/redemptions?campaignId=&channel=&limit=
 *   → { redemptions }. Online orders arrive through the Partner API
 *   (POST /partner-api/v1/vouchers/redeem) and bookings through the
 *   booking.confirmed webhook; cancellations set `reversedAt`.
 */
export async function listPartnerRedemptions(
  session: PartnerSession,
  options: { campaignId?: string; channel?: RedemptionChannel; limit?: number } = {},
): Promise<PartnerRedemption[]> {
  if (backendEnabled()) {
    const query = new URLSearchParams();
    if (options.campaignId) query.set('campaignId', options.campaignId);
    if (options.channel) query.set('channel', options.channel);
    if (options.limit) query.set('limit', String(options.limit));
    const search = query.toString();
    return (await bff<{ redemptions: PartnerRedemption[] }>('GET', `/redemptions${search ? `?${search}` : ''}`))
      .redemptions;
  }

  await pause(250);
  const campaignIds = new Set(partnerCampaigns(session.partner.id).map((campaign) => campaign.id));
  const rows = store().redemptions.filter(
    (row) =>
      campaignIds.has(row.campaignId) &&
      (!options.campaignId || row.campaignId === options.campaignId) &&
      (!options.channel || row.channel === options.channel) &&
      (session.user.role !== 'cashier' || row.outletId === session.user.outletId),
  );
  return rows.slice(0, options.limit ?? 50);
}

/** DUMMY only: codes to try in the redeem console (there is no real app traffic yet). */
export function demoVouchersFor(session: PartnerSession): (DemoVoucher & { qrPayload: string })[] {
  if (backendEnabled()) return [];
  const live = new Set(
    partnerCampaigns(session.partner.id)
      .filter((campaign) => campaign.status === 'live' || campaign.status === 'paused')
      .map((campaign) => campaign.id),
  );
  return store()
    .vouchers.filter((voucher) => live.has(voucher.campaignId))
    .map((voucher) => ({
      ...voucher,
      qrPayload: `LGV1:${voucher.voucherId}:${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`,
    }));
}

// ── Team & integrations ─────────────────────────────────────────────────────

const ROLE_ORDER: Record<PartnerUser['role'], number> = { owner: 0, manager: 1, cashier: 2 };

/**
 * Everyone who can sign in for this partner, with their email and mobile:
 * owners, managers, counter staff, then by user ID.
 *
 * BACKEND: GET /api/partner/team → { members: PartnerLogin[] } for owners
 *   and managers; 403 forbidden for cashiers.
 */
export async function listPartnerTeam(session: PartnerSession): Promise<PartnerLogin[]> {
  if (backendEnabled()) return (await bff<{ members: PartnerLogin[] }>('GET', '/team')).members;

  await pause(250);
  if (session.user.role === 'cashier') {
    throw new PartnerApiError('Only owners and managers can see the team.', 403, 'forbidden');
  }
  const state = store();
  return state.users
    .filter((member) => member.partnerId === session.partner.id)
    .map((member) => toPartnerLogin(member, state.credentials[member.userId]))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.userId.localeCompare(b.userId));
}

/** DUMMY: the owner-only team guard. */
function teamWriter(session: PartnerSession, state: DemoState): PartnerAccount {
  if (!can(session.user.role, 'team.write')) {
    throw new PartnerApiError(PERMISSION_DENIED['team.write'] ?? 'This login can’t do that.', 403, 'forbidden');
  }
  return partnerById(session.partner.id, state);
}

/** DUMMY: a manager / counter-staff login of this partner other than the caller's. */
function staffLogin(session: PartnerSession, state: DemoState, userId: string): PartnerUser {
  if (userId === session.user.userId) {
    throw new PartnerApiError('You can’t change your own login here — use Change password.', 409, 'invalid_state');
  }
  const user = state.users.find((candidate) => candidate.userId === userId && candidate.partnerId === session.partner.id);
  if (!user || !state.credentials[userId]) throw new PartnerApiError('Login not found.', 404, 'not_found');
  if (user.role === 'owner') throw new PartnerApiError('Owner logins are managed by Lessgo — contact support.', 403, 'forbidden');
  return user;
}

/**
 * Add a manager or counter staff (for one open outlet). The temporary
 * password comes back once — show it, it can't be fetched again — and is
 * emailed to them; they choose their own password at first sign-in.
 *
 * DUMMY: the email is marked queued; nothing leaves the browser.
 * BACKEND: POST /api/partner/team { name, email, phone?, role, outletId? }
 *   → 201 { login: PartnerLogin, credential: IssuedCredential } (owners: team.write)
 *   | 422 validation (name, email, mobile, outlet) — the admin console's rules.
 */
export async function addTeamLogin(
  session: PartnerSession,
  input: TeamLoginInput,
): Promise<{ login: PartnerLogin; credential: IssuedCredential }> {
  if (backendEnabled()) return bff<{ login: PartnerLogin; credential: IssuedCredential }>('POST', '/team', input);

  await pause(450);
  // Hash first: from the store read on, everything stays synchronous.
  const minted = await mintTemporaryPassword();
  const state = store();
  const account = teamWriter(session, state);
  if (input.role !== 'manager' && input.role !== 'cashier') throw new PartnerApiError('Pick a role.', 422, 'validation');
  if (input.role === 'cashier' && !account.channels.includes('in_store')) {
    throw new PartnerApiError('Counter-staff logins are only for partners whose groups redeem in store.', 422, 'validation');
  }
  if (input.name.trim().length < 2) throw new PartnerApiError('Add the person’s name.', 422, 'validation');
  if (!isValidEmail(input.email)) throw new PartnerApiError('Enter a valid email address.', 422, 'validation');
  // The mobile is stored on the login, so a typo is rejected.
  if (input.phone?.trim() && !isValidIndianMobile(input.phone)) {
    throw new PartnerApiError('Enter a 10-digit Indian mobile number.', 422, 'validation');
  }
  const outlet =
    input.role === 'cashier'
      ? state.outlets.find(
          (candidate) => candidate.id === input.outletId && candidate.partnerId === account.id && candidate.status === 'active',
        )
      : undefined;
  if (input.role === 'cashier' && !outlet) throw new PartnerApiError('Pick the outlet this cashier works at.', 422, 'validation');
  const phone = mobileOrUndefined(input.phone);
  const user: PartnerUser = {
    userId: uniqueUserId(baseUserId(account.handle, input.role, outlet?.name), new Set(state.users.map((member) => member.userId))),
    partnerId: account.id,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    ...(phone ? { phone } : {}),
    role: input.role,
    ...(outlet ? { outletId: outlet.id } : {}),
  };
  state.users.push(user);
  const credential = applyTemporaryCredential(state, user, minted, { email: true });
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'login.issued',
    detail: `Issued ${user.userId} (${user.role}${outlet ? `, ${outlet.name}` : ''}); ${describeDispatch(credential)}.`,
  });
  persist(state);
  return { login: toPartnerLogin(user, state.credentials[user.userId]), credential };
}

/**
 * Turn a manager's or counter staff's login off (signs them out at once) or
 * back on, and move counter staff to another open outlet. Owner logins and
 * your own login can't be changed here; counter staff whose outlet was
 * removed are moved before they can be turned back on.
 *
 * DUMMY: checks everything before changing anything.
 * BACKEND: PATCH /api/partner/team/:userId { status?, outletId? } → PartnerLogin
 *   | 403 (owner logins) | 409 invalid_state (your own login; a removed outlet)
 *   | 422 validation (not counter staff; not an open outlet).
 */
export async function updateTeamLogin(session: PartnerSession, userId: string, patch: TeamLoginPatch): Promise<PartnerLogin> {
  if (backendEnabled()) return bff<PartnerLogin>('PATCH', `/team/${encodeURIComponent(userId)}`, patch);

  await pause(300);
  const state = store();
  const account = teamWriter(session, state);
  const user = staffLogin(session, state, userId);
  if (!patch.status && !patch.outletId) throw new PartnerApiError('Send status and/or outletId.', 400, 'invalid_input');
  const credential = state.credentials[userId];
  const moveTo =
    patch.outletId !== undefined && patch.outletId !== user.outletId
      ? state.outlets.find(
          (candidate) => candidate.id === patch.outletId && candidate.partnerId === account.id && candidate.status === 'active',
        )
      : undefined;
  if (patch.outletId !== undefined && patch.outletId !== user.outletId) {
    if (user.role !== 'cashier') throw new PartnerApiError('Only counter staff work at one outlet.', 422, 'validation');
    if (!moveTo) throw new PartnerApiError('Pick an open outlet.', 422, 'validation');
  }
  const turningOn = patch.status === 'active' && credential.status !== 'active';
  if (turningOn && user.role === 'cashier') {
    if (!account.channels.includes('in_store')) {
      throw new PartnerApiError('Counter-staff logins only work for partners that redeem in store.', 409, 'invalid_state');
    }
    const outletId = moveTo?.id ?? user.outletId;
    const outlet = state.outlets.find((candidate) => candidate.id === outletId && candidate.partnerId === account.id);
    if (outletId && (!outlet || outlet.status === 'removed')) {
      throw new PartnerApiError(
        'This counter-staff login’s outlet was removed. Move it to another outlet first.',
        409,
        'invalid_state',
      );
    }
  }
  if (moveTo) {
    user.outletId = moveTo.id;
    recordAudit(state, {
      partnerId: account.id,
      actor: session.user.userId,
      action: 'login.outlet_changed',
      detail: `Moved ${userId} to “${moveTo.name}”.`,
    });
  }
  if (patch.status !== undefined && patch.status !== credential.status) {
    credential.status = patch.status;
    if (patch.status === 'disabled') credential.sessionsRevokedAt = new Date().toISOString();
    recordAudit(state, {
      partnerId: account.id,
      actor: session.user.userId,
      action: patch.status === 'disabled' ? 'login.disabled' : 'login.enabled',
      detail: `${patch.status === 'disabled' ? 'Turned off' : 'Turned on'} ${userId}.`,
    });
  }
  persist(state);
  return toPartnerLogin(user, credential);
}

/**
 * Replace a manager's or counter staff's password with a new temporary one —
 * shown once and emailed — and sign them out everywhere.
 *
 * BACKEND: POST /api/partner/team/:userId/reset-password → { credential: IssuedCredential }
 *   | 403 (owner logins) | 409 invalid_state (your own login; turned off — turn it on first).
 */
export async function resetTeamPassword(session: PartnerSession, userId: string): Promise<IssuedCredential> {
  if (backendEnabled()) {
    return (await bff<{ credential: IssuedCredential }>('POST', `/team/${encodeURIComponent(userId)}/reset-password`)).credential;
  }

  await pause(450);
  const minted = await mintTemporaryPassword();
  const state = store();
  const account = teamWriter(session, state);
  const user = staffLogin(session, state, userId);
  if (state.credentials[userId].status === 'disabled') {
    throw new PartnerApiError('Turn the login back on first.', 409, 'invalid_state');
  }
  const credential = applyTemporaryCredential(state, user, minted, { email: true });
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'login.reset',
    detail: `Reset ${userId}; ${describeDispatch(credential)}.`,
  });
  persist(state);
  return credential;
}

/**
 * Fire a signed test event at the partner's webhook.
 *
 * BACKEND: POST /api/partner/integrations/webhook/test → { status, latencyMs }
 *   Payload { type: "voucher.redeemed.test", ... } signed with
 *   X-Lessgo-Signature: t=<unix>,v1=<HMAC-SHA256(secret, t.body)>.
 */
export async function sendTestWebhook(session: PartnerSession): Promise<{ status: number; latencyMs: number }> {
  if (backendEnabled()) return bff('POST', '/integrations/webhook/test');

  await pause(700);
  if (!session.partner.integration.webhookUrl) {
    throw new PartnerApiError('Ask Lessgo to register a webhook URL first.', 400, 'no_webhook');
  }
  return { status: 200, latencyMs: 140 + Math.round(Math.random() * 120) };
}

// ── Online integrations ─────────────────────────────────────────────────────
// online_code: the partner's checkout calls Lessgo (Partner API) — the portal
// manages its domains and sandbox checks. api_booking: Lessgo calls the
// partner's booking API — the portal manages the connection details.

export interface PartnerIntegrations {
  channels: RedemptionChannel[];
  website?: string;
  checkout?: CheckoutIntegration;
  booking?: BookingIntegration;
}

/** Days a passing sandbox run stays good enough to request go-live. */
const TEST_FRESH_MS = 7 * 24 * 60 * 60 * 1000;

function ownerOnly(session: PartnerSession): void {
  if (session.user.role !== 'owner') {
    throw new PartnerApiError('Only the account owner can manage integrations.', 403, 'forbidden');
  }
}

function integrationOf(account: PartnerAccount, channel: OnlineChannel): CheckoutIntegration | BookingIntegration {
  const integration = channel === 'online_code' ? account.integration.checkout : account.integration.booking;
  if (!account.channels.includes(channel) || !integration) {
    throw new PartnerApiError('This channel isn’t enabled for your account. Ask Lessgo to add it.', 404, 'not_found');
  }
  return integration;
}

const CHANNEL_NAME: Record<OnlineChannel, string> = { online_code: 'Online checkout', api_booking: 'Booking API' };

/** BACKEND: GET /api/partner/integrations → PartnerIntegrations (owner only). */
export async function getPartnerIntegrations(session: PartnerSession): Promise<PartnerIntegrations> {
  if (backendEnabled()) return bff<PartnerIntegrations>('GET', '/integrations');

  await pause(250);
  ownerOnly(session);
  const account = partnerById(session.partner.id);
  const { checkout, booking } = account.integration;
  return {
    channels: [...account.channels],
    ...(account.website ? { website: account.website } : {}),
    ...(checkout && account.channels.includes('online_code') ? { checkout: structuredClone(checkout) } : {}),
    ...(booking && account.channels.includes('api_booking') ? { booking: structuredClone(booking) } : {}),
  };
}

/** A live connection is changed by Lessgo (roll back to testing first), never silently by the partner. */
function assertEditable(integration: CheckoutIntegration | BookingIntegration): void {
  if (integration.status === 'live') {
    throw new PartnerApiError(
      'This connection is live. Ask Lessgo to move it back to testing before changing it.',
      409,
      'integration_live',
    );
  }
}

/**
 * Checkout domains for the online checkout code channel.
 *
 * BACKEND: PUT /api/partner/integrations/checkout { allowedDomains }
 *   → CheckoutIntegration. The offers service verifies each domain (DNS TXT
 *   record) before it counts, and only ever opens or accepts links on them.
 */
export async function saveCheckoutIntegration(
  session: PartnerSession,
  input: CheckoutIntegrationInput,
): Promise<CheckoutIntegration> {
  if (backendEnabled()) return bff<CheckoutIntegration>('PUT', '/integrations/checkout', input);

  await pause(450);
  ownerOnly(session);
  const state = store();
  const account = partnerById(session.partner.id, state);
  const integration = integrationOf(account, 'online_code') as CheckoutIntegration;
  assertEditable(integration);
  const websiteHost = account.website ? httpsHostOf(account.website) : null;
  const domains = [...new Set(input.allowedDomains.map((domain) => normaliseDomain(domain)))];
  if (domains.length === 0 || domains.length > 5 || domains.some((domain) => !domain)) {
    throw new PartnerApiError('Add 1–5 domains like shop.example.com (no https:// or paths).', 422, 'validation');
  }
  if (websiteHost && domains.some((domain) => !isWithinDomain(domain as string, websiteHost))) {
    throw new PartnerApiError(`Checkout domains must be on ${websiteHost}.`, 422, 'validation');
  }
  integration.allowedDomains = domains as string[];
  if (integration.status === 'not_connected' || integration.status === 'ready_for_review') {
    integration.status = 'testing';
    delete integration.goLiveRequestedAt;
  }
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'integration.updated',
    detail: `Online checkout domains: ${integration.allowedDomains.join(', ')}.`,
  });
  persist(state);
  return structuredClone(integration);
}

/**
 * Connection to the partner's booking API (Lessgo Connect or an adapter).
 *
 * BACKEND: PUT /api/partner/integrations/booking
 *   { sandboxBaseUrl, liveBaseUrl?, auth, clientId, clientSecret? }
 *   → BookingIntegration. The secret is write-only: the offers service
 *   encrypts it (AES-256-GCM, Key Vault) and never returns it.
 */
export async function saveBookingIntegration(
  session: PartnerSession,
  input: BookingIntegrationInput,
): Promise<BookingIntegration> {
  if (backendEnabled()) return bff<BookingIntegration>('PUT', '/integrations/booking', input);

  await pause(450);
  ownerOnly(session);
  const state = store();
  const account = partnerById(session.partner.id, state);
  const integration = integrationOf(account, 'api_booking') as BookingIntegration;
  assertEditable(integration);
  if (!httpsHostOf(input.sandboxBaseUrl)) {
    throw new PartnerApiError('The sandbox base URL must be an https address.', 422, 'validation');
  }
  if (input.liveBaseUrl?.trim() && !httpsHostOf(input.liveBaseUrl)) {
    throw new PartnerApiError('The production base URL must be an https address.', 422, 'validation');
  }
  if (!/^[A-Za-z0-9._-]{3,64}$/.test(input.clientId.trim())) {
    throw new PartnerApiError('The client ID must be 3–64 letters, digits, dots, dashes or underscores.', 422, 'validation');
  }
  const secret = input.clientSecret?.trim();
  if (secret !== undefined && secret !== '' && secret.length < 16) {
    throw new PartnerApiError('The client secret must be at least 16 characters.', 422, 'validation');
  }
  if (!secret && !integration.secretPreview) {
    throw new PartnerApiError('Add the client secret or API key.', 422, 'validation');
  }

  integration.sandboxBaseUrl = input.sandboxBaseUrl.trim();
  if (input.liveBaseUrl?.trim()) integration.liveBaseUrl = input.liveBaseUrl.trim();
  else delete integration.liveBaseUrl;
  integration.auth = input.auth;
  integration.clientId = input.clientId.trim();
  // DUMMY: only a preview is kept; the secret itself is never stored here.
  if (secret) integration.secretPreview = `••••${secret.slice(-4)}`;
  // Any change needs a fresh sandbox run before go-live.
  integration.status = 'testing';
  delete integration.goLiveRequestedAt;
  delete integration.lastTest;
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'integration.updated',
    detail: `Booking API: ${integration.sandboxBaseUrl} (${input.auth === 'api_key' ? 'API key' : 'OAuth client credentials'}).`,
  });
  persist(state);
  return structuredClone(integration);
}

/**
 * Run the end-to-end check for an online channel.
 *
 * BACKEND: POST /api/partner/integrations/:channel/test → IntegrationTestRun
 *   api_booking: the offers service calls the partner's sandbox —
 *     GET /lessgo/v1/inventory → POST /quotes (test coupon) → POST /bookings
 *     → waits for the signed booking.confirmed webhook → POST /bookings/:id/cancel.
 *   online_code: reports the sandbox calls the partner's checkout made with
 *     its lgp_test_ key — validate → redeem → reverse, signatures checked.
 *   Live integrations run the same checks against production as a health check.
 */
export async function runIntegrationTest(session: PartnerSession, channel: OnlineChannel): Promise<IntegrationTestRun> {
  if (backendEnabled()) return bff<IntegrationTestRun>('POST', `/integrations/${channel}/test`);

  await pause(1_200);
  ownerOnly(session);
  const state = store();
  const account = partnerById(session.partner.id, state);
  const integration = integrationOf(account, channel);
  if (integration.status === 'not_connected') {
    throw new PartnerApiError('Save the connection details first.', 409, 'not_configured');
  }
  const environment = integration.status === 'live' ? 'live' : 'sandbox';
  let failAt: number | undefined;
  let failure: string | undefined;
  if (channel === 'api_booking') {
    const booking = integration as BookingIntegration;
    const host = httpsHostOf((environment === 'live' ? booking.liveBaseUrl : booking.sandboxBaseUrl) ?? '') ?? '';
    // DUMMY failure modes so the error states can be seen.
    if (/fail|down/.test(host)) {
      failAt = 0;
      failure = `Connection to ${host} timed out after 10 s`;
    } else if (/bad|wrong/.test(booking.clientId ?? '')) {
      failAt = 1;
      failure = '401 invalid_client — check the client ID and secret';
    }
  }
  const run = dummyIntegrationTest(channel, {
    at: Date.now(),
    environment,
    failAt,
    failure,
    product: channel === 'api_booking' ? (integration as BookingIntegration).products[0] : undefined,
  });
  integration.lastTest = run;
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'integration.tested',
    detail: `${CHANNEL_NAME[channel]}: ${environment} checks ${run.ok ? 'passed' : 'failed'}.`,
  });
  persist(state);
  return structuredClone(run);
}

/**
 * Ask Lessgo to approve production for a channel.
 *
 * BACKEND: POST /api/partner/integrations/:channel/go-live
 *   → the integration { status: "ready_for_review", goLiveRequestedAt }.
 *   Needs a passing sandbox run from the last 7 days (409 test_required);
 *   an admin approves it under Admin → Partners.
 */
export async function requestIntegrationGoLive(
  session: PartnerSession,
  channel: OnlineChannel,
): Promise<CheckoutIntegration | BookingIntegration> {
  if (backendEnabled()) return bff('POST', `/integrations/${channel}/go-live`);

  await pause(450);
  ownerOnly(session);
  const state = store();
  const account = partnerById(session.partner.id, state);
  const integration = integrationOf(account, channel);
  if (integration.status !== 'testing') {
    throw new PartnerApiError(
      integration.status === 'ready_for_review' ? 'Lessgo is already reviewing this connection.' : 'Save and test the connection first.',
      409,
      'invalid_state',
    );
  }
  const test = integration.lastTest;
  if (!test || !test.ok || test.environment !== 'sandbox' || Date.now() - Date.parse(test.at) > TEST_FRESH_MS) {
    throw new PartnerApiError('Run the sandbox checks until they pass, then ask to go live.', 409, 'test_required');
  }
  integration.status = 'ready_for_review';
  integration.goLiveRequestedAt = new Date().toISOString();
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'integration.go_live_requested',
    detail: `${CHANNEL_NAME[channel]}: asked Lessgo to go live.`,
  });
  persist(state);
  return structuredClone(integration);
}

// ── Developer credentials ───────────────────────────────────────────────────

/**
 * The signing secret every online partner's servers sign with, plus the
 * Partner API keys for online checkout — previews and dates only (owner only).
 * Booking-only partners get testKey/liveKey null.
 *
 * DUMMY: the rules in developerCredentials.ts on the demo store.
 * BACKEND: GET /api/partner/integrations/credentials → DeveloperCredentials
 *   (403 forbidden for non-owners, 404 without an online channel).
 */
export async function getDeveloperCredentials(session: PartnerSession): Promise<DeveloperCredentials> {
  if (backendEnabled()) return bff<DeveloperCredentials>('GET', '/integrations/credentials');

  await pause(250);
  const state = store();
  const account = partnerById(session.partner.id, state);
  const refusal = developerCredentialAccessRefusal(account, session.user.role);
  if (refusal) throw new PartnerApiError(refusal.message, refusal.status, refusal.code);
  return developerCredentialsOf(account, state.developerCredentials?.[account.id]);
}

/**
 * Generate a new credential of `type`. The previous one stops working at
 * once; the full value is returned exactly once (only a preview is kept).
 *
 * DUMMY: a fake value in the real format (crypto.getRandomValues).
 * BACKEND: POST /api/partner/integrations/credentials { type }
 *   → RevealedCredential | 409 not_applicable (test_key/live_key without
 *   online checkout) | 409 integration_not_live (live_key before Lessgo
 *   approves go-live) | 403 forbidden (not the owner); audit
 *   integration.credentials_rotated.
 */
export async function rotateDeveloperCredential(
  session: PartnerSession,
  type: DeveloperCredentialType,
): Promise<RevealedCredential> {
  if (backendEnabled()) return bff<RevealedCredential>('POST', '/integrations/credentials', { type });

  await pause(450);
  const state = store();
  const account = partnerById(session.partner.id, state);
  const records = { ...state.developerCredentials?.[account.id] };
  const result = rotateDeveloperCredentialIn(account, session.user.role, records, type, {
    now: Date.now(),
    randomBytes,
  });
  if (!result.ok) throw new PartnerApiError(result.message, result.status, result.code);
  state.developerCredentials = { ...state.developerCredentials, [account.id]: records };
  const { label } = DEVELOPER_CREDENTIAL_DETAILS[result.revealed.type];
  recordAudit(state, {
    partnerId: account.id,
    actor: session.user.userId,
    action: 'integration.credentials_rotated',
    detail: result.replaced
      ? `${label}: generated a new one (${result.revealed.preview}); the previous one stopped working.`
      : `${label}: generated (${result.revealed.preview}).`,
  });
  persist(state);
  return result.revealed;
}

// ── Partner page, venue bookings & queries ──────────────────────────────────
// Every partner has a public Partner page (venue_page) and answers questions
// groups send from the app (queries); in-store partners can also take
// Lessgo-hosted bookings at their outlets (bookings). The offers service
// guards each route with the permission and feature named in its contract.

/** DUMMY: the offers service's 403 / 404 messages (partner-access.decorators.ts). */
const PERMISSION_DENIED: Partial<Record<PartnerPermission, string>> = {
  'campaigns.write': 'Only owners and managers can change campaigns.',
  'outlets.write': 'Only the account owner can add or change outlets.',
  'team.write': 'Only the account owner can manage the team’s logins.',
  venue: 'Only owners and managers can see the Partner page.',
  'venue.write': 'Only owners and managers can edit the Partner page.',
  bookings: 'This login can’t see bookings.',
  'bookings.setup': 'Only owners and managers can change the booking setup.',
  payouts: 'Only the account owner can see or change payment details.',
  queries: 'Only owners and managers can answer queries.',
};

const FEATURE_MISSING: Partial<Record<PartnerFeature, string>> = {
  outlets: 'Outlets are only for partners whose groups redeem in store.',
  venue_page: 'Partner pages aren’t available for this account.',
  bookings: 'Venue bookings are only for partners with outlets (in store).',
  queries: 'Queries aren’t available for this account.',
};

/** DUMMY: the guards on every venue route. */
function demoGuard(session: PartnerSession, account: PartnerAccount, permission: PartnerPermission, feature: PartnerFeature): void {
  if (!hasFeature(account.channels, feature)) {
    throw new PartnerApiError(FEATURE_MISSING[feature] ?? 'Not found.', 404, 'not_found');
  }
  if (!can(session.user.role, permission)) {
    throw new PartnerApiError(PERMISSION_DENIED[permission] ?? 'This login can’t do that.', 403, 'forbidden');
  }
}

/**
 * DUMMY: the partner's page, setups, bookings and queries — seeded on first
 * use; bookings are re-made each IST day (dummyVenues.ts), and pending ones
 * close once their slot is over. The page's logo is always the account's
 * brand logo.
 */
function venueRecord(state: DemoState, account: PartnerAccount, now = Date.now()): DemoVenueRecord {
  const { record, changed } = demoVenueRecordFor(state, account, now);
  if (changed) persist(state);
  return record;
}

/** DUMMY: the offers service's answer when a change would strand bookings. */
function bookingsExistError(moved: readonly DemoVenueBooking[]): PartnerApiError {
  const many = moved.length > 1;
  return new PartnerApiError(
    `This change would move ${moved.length} upcoming booking${many ? 's' : ''} off your slots. Undo it, or cancel ${many ? 'those bookings' : 'that booking'} first.`,
    409,
    'bookings_exist',
    undefined,
    { refs: moved.map((booking) => booking.ref) },
  );
}

/** The partner's outlets in the portal (removed ones are archived). */
function ownOutlets(state: DemoState, partnerId: string): PartnerOutlet[] {
  return state.outlets.filter((outlet) => outlet.partnerId === partnerId && outlet.status !== 'removed');
}

function venueProfileView(state: DemoState, account: PartnerAccount, record: DemoVenueRecord): VenueProfileView {
  const outlets = ownOutlets(state, account.id);
  return structuredClone({
    profile: record.profile,
    regions: demoRegions(outlets, record.profile.extraDistrictIds),
    completeness: demoCompleteness(record.profile, account, outlets.filter((outlet) => outlet.status === 'active').length),
    ...(record.hidden ? { hiddenByLessgo: { at: record.hidden.at, reason: record.hidden.reason } } : {}),
  });
}

/**
 * The partner's public page as the portal edits it, the districts its outlets
 * cover ("Regions") and what's still needed before it can be published.
 *
 * BACKEND: GET /api/partner/venue-profile → VenueProfileView
 *   (permission venue, feature venue_page).
 */
export async function getVenueProfile(session: PartnerSession): Promise<VenueProfileView> {
  if (backendEnabled()) return bff<VenueProfileView>('GET', '/venue-profile');

  await pause(250);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'venue', 'venue_page');
  return venueProfileView(state, account, venueRecord(state, account));
}

/**
 * Save the Partner page (everything except publication). Images and
 * brochures are uploaded first (uploadPartnerMedia); `logoUrl` is the brand
 * logo shown everywhere. A published page changes in the app at once.
 *
 * BACKEND: PUT /api/partner/venue-profile { VenueProfileInput }
 *   → VenueProfileView | 422 validation (a readable message)
 *   | 409 bookings_exist, details { refs } — new working hours would move
 *     active upcoming bookings off an outlet's slots (conflictingBookingRefs).
 */
export async function saveVenueProfile(session: PartnerSession, input: VenueProfileInput): Promise<VenueProfileView> {
  if (backendEnabled()) return bff<VenueProfileView>('PUT', '/venue-profile', input);

  await pause(450);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'venue.write', 'venue_page');
  const problems = venueProfileProblems(input);
  if (problems.length > 0) throw new PartnerApiError(problems[0], 422, 'validation');

  const record = venueRecord(state, account);
  const now = new Date().toISOString();
  const previous = new Map(record.profile.brochures.map((brochure) => [brochure.id, brochure]));
  const profile: VenueProfile = {
    partnerId: account.id,
    published: record.profile.published,
    ...(record.profile.publishedAt ? { publishedAt: record.profile.publishedAt } : {}),
    ...(input.venueType ? { venueType: input.venueType } : {}),
    tagline: input.tagline.trim(),
    about: input.about.trim(),
    ...(input.coverUrl ? { coverUrl: input.coverUrl } : {}),
    ...(input.logoUrl ? { logoUrl: input.logoUrl } : {}),
    galleryUrls: [...input.galleryUrls],
    brochures: input.brochures.map((brochure) => {
      const kept = brochure.id ? previous.get(brochure.id) : undefined;
      return {
        id: kept?.id ?? randomId('bro'),
        title: brochure.title.trim(),
        url: brochure.url,
        kind: brochure.kind,
        uploadedAt: kept && kept.url === brochure.url ? kept.uploadedAt : now,
      };
    }),
    workingHours: structuredClone(input.workingHours),
    hoursNote: input.hoursNote.trim(),
    contacts: { ...input.contacts },
    amenities: [...new Set(input.amenities)],
    ...(input.priceLevel ? { priceLevel: input.priceLevel } : {}),
    ...(input.costForTwoMinor ? { costForTwoMinor: input.costForTwoMinor } : {}),
    extraDistrictIds: [...input.extraDistrictIds],
    updatedAt: now,
    updatedBy: session.user.userId,
  };
  const moved = Object.values(record.setups).flatMap((setup) =>
    bookingsMovedOffGrid(
      record.bookings,
      setup.outletId,
      { setup, hours: record.profile.workingHours },
      { setup, hours: profile.workingHours },
      Date.parse(now),
    ),
  );
  if (moved.length > 0) throw bookingsExistError(moved);
  if (profile.published) {
    const active = ownOutlets(state, account.id).filter((outlet) => outlet.status === 'active').length;
    const { missing } = demoCompleteness(profile, account, active);
    if (missing.length > 0) {
      throw new PartnerApiError(
        `A published page needs ${joinList(missing.map((requirement) => PUBLISH_REQUIREMENT_NOUNS[requirement]))}. Unpublish the page first to remove ${missing.length > 1 ? 'them' : 'it'}.`,
        422,
        'validation',
      );
    }
  }
  record.profile = profile;
  if (input.logoUrl) account.logoUrl = input.logoUrl;
  else delete account.logoUrl;
  persist(state);
  return venueProfileView(state, account, record);
}

/**
 * Publish or unpublish the Partner page. Publishing needs everything in
 * `completeness.missing` done; an unpublished page (and its bookings) is
 * hidden in the app.
 *
 * BACKEND: POST /api/partner/venue-profile/publish { published }
 *   → VenueProfileView | 422 validation, details { missing: VenuePublishRequirement[] }.
 */
export async function setVenuePublished(session: PartnerSession, published: boolean): Promise<VenueProfileView> {
  if (backendEnabled()) return bff<VenueProfileView>('POST', '/venue-profile/publish', { published });

  await pause(350);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'venue.write', 'venue_page');
  const record = venueRecord(state, account);
  const view = venueProfileView(state, account, record);
  if (published && !view.completeness.ready) {
    const missing = view.completeness.missing.map((requirement) => PUBLISH_REQUIREMENT_NOUNS[requirement]);
    throw new PartnerApiError(`Before publishing, add ${joinList(missing)}.`, 422, 'validation');
  }
  if (published && !record.profile.published) record.profile.publishedAt = new Date().toISOString();
  if (!published) delete record.profile.publishedAt;
  record.profile.published = published;
  persist(state);
  return venueProfileView(state, account, record);
}

function setupOutletView(record: DemoVenueRecord, outlet: PartnerOutlet): PartnerBookingSetupOutlet {
  const setup = record.setups[outlet.id] ?? null;
  const today = istDay();
  return structuredClone({
    outlet,
    setup: setup
      ? {
          ...setup,
          dateOverrides: setup.dateOverrides
            .filter((override) => override.date >= today)
            .sort((a, b) => a.date.localeCompare(b.date)),
        }
      : null,
    problems: demoSetupProblems(outlet, setup, record.profile, record.payout, !!record.hidden, record.onlinePayments?.status === 'active'),
  });
}

/** DUMMY: the guarded record and one of the partner's outlets. */
function setupContext(session: PartnerSession, outletId: string) {
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'bookings.setup', 'bookings');
  const outlet = ownOutlets(state, account.id).find((candidate) => candidate.id === outletId);
  if (!outlet) throw new PartnerApiError('Outlet not found.', 404, 'not_found');
  return { state, account, outlet, record: venueRecord(state, account) };
}

function requireSetup(record: DemoVenueRecord, outletId: string): VenueBookingSetup {
  const setup = record.setups[outletId];
  if (!setup) throw new PartnerApiError('Set up bookings for this outlet first.', 409, 'not_configured');
  return setup;
}

/**
 * Every outlet's booking setup and what stops guests booking it, the Partner
 * page's working hours (slot and table grids use them) and, for owners, the
 * payment details advances are paid to.
 *
 * BACKEND: GET /api/partner/booking-setup → PartnerBookingSetupView
 *   (permission bookings.setup, feature bookings).
 */
export async function getBookingSetup(session: PartnerSession): Promise<PartnerBookingSetupView> {
  if (backendEnabled()) return bff<PartnerBookingSetupView>('GET', '/booking-setup');

  await pause(300);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'bookings.setup', 'bookings');
  const record = venueRecord(state, account);
  return {
    outlets: ownOutlets(state, account.id).map((outlet) => setupOutletView(record, outlet)),
    workingHours: structuredClone(record.profile.workingHours),
    payout: session.user.role === 'owner' && record.payout ? structuredClone(record.payout) : null,
  };
}

/**
 * Set up (or change) what guests can book at an outlet: ONE booking type,
 * its units, schedule, rules and payment. Existing units keep their `id`
 * (renaming one is fine); new units omit it.
 *
 * BACKEND: PUT /api/partner/booking-setup/:outletId { VenueBookingSetupInput }
 *   → PartnerBookingSetupOutlet | 422 validation
 *   | 409 bookings_exist, details { refs } — the change (type, slot length,
 *     sessions, removed units) would move active upcoming bookings off the
 *     grid (conflictingBookingRefs).
 */
export async function saveBookingSetup(
  session: PartnerSession,
  outletId: string,
  input: VenueBookingSetupInput,
): Promise<PartnerBookingSetupOutlet> {
  if (backendEnabled()) {
    return bff<PartnerBookingSetupOutlet>('PUT', `/booking-setup/${encodeURIComponent(outletId)}`, input);
  }

  await pause(450);
  const { state, outlet, record } = setupContext(session, outletId);
  const problems = bookingSetupProblems(input);
  if (problems.length > 0) throw new PartnerApiError(problems[0], 422, 'validation');
  const existing = record.setups[outletId];
  const knownUnits = new Set(existing?.units.map((unit) => unit.id) ?? []);
  const seat = input.type === 'seat';
  const single = input.type === 'table' || input.type === 'day';
  const next: VenueBookingSetup = {
    outletId,
    enabled: input.enabled,
    type: input.type,
    units: input.units.map((unit) => ({
      id: unit.id && knownUnits.has(unit.id) ? unit.id : randomId('unt'),
      name: unit.name.trim(),
      count: unit.count,
      capacity: seat ? 1 : unit.capacity,
      minParty: seat ? 1 : unit.minParty,
      priceMinor: unit.priceMinor,
      priceBasis: seat ? 'per_unit' : unit.priceBasis,
    })),
    slotMinutes: input.type === 'day' ? 1440 : input.slotMinutes,
    sessions: seat ? structuredClone(input.sessions) : [],
    dayCheckIn: input.type === 'day' ? input.dayCheckIn : '',
    dayCheckOut: input.type === 'day' ? input.dayCheckOut : '',
    rules: {
      ...input.rules,
      maxUnitsPerBooking: single ? 1 : input.rules.maxUnitsPerBooking,
      cancellationNote: input.rules.cancellationNote.trim(),
      houseRules: input.rules.houseRules.map((rule) => rule.trim()).filter(Boolean),
      bookingNote: input.rules.bookingNote.trim(),
    },
    payment: isAdvanceMode(input.payment.mode) ? { ...input.payment } : { mode: input.payment.mode },
    dateOverrides: existing?.dateOverrides ?? [],
    updatedAt: new Date().toISOString(),
  };
  if (existing) {
    const hours = record.profile.workingHours;
    const moved = bookingsMovedOffGrid(record.bookings, outletId, { setup: existing, hours }, { setup: next, hours }, Date.now());
    if (moved.length > 0) throw bookingsExistError(moved);
  }
  record.setups[outletId] = next;
  persist(state);
  return setupOutletView(record, outlet);
}

/**
 * The master switch: guests can book the outlet only while it's on.
 *
 * BACKEND: PATCH /api/partner/booking-setup/:outletId { enabled }
 *   → PartnerBookingSetupOutlet | 409 not_configured before the first save.
 */
export async function setOutletBookingsEnabled(
  session: PartnerSession,
  outletId: string,
  enabled: boolean,
): Promise<PartnerBookingSetupOutlet> {
  if (backendEnabled()) {
    return bff<PartnerBookingSetupOutlet>('PATCH', `/booking-setup/${encodeURIComponent(outletId)}`, { enabled });
  }

  await pause(300);
  const { state, outlet, record } = setupContext(session, outletId);
  const setup = requireSetup(record, outletId);
  setup.enabled = enabled;
  setup.updatedAt = new Date().toISOString();
  persist(state);
  return setupOutletView(record, outlet);
}

/**
 * Set one date apart: switch bookings off (a private event, a holiday) or
 * handle that day's new bookings with another approval (e.g. decline them
 * automatically). Bookings already made that day stay; cancel them from the
 * booking if needed. Saving a date again replaces its override.
 *
 * BACKEND: PUT /api/partner/booking-setup/:outletId/dates { date, closed, note?, approval? }
 *   → PartnerBookingSetupOutlet | 422 validation (needs closed=true or an
 *   approval; past or > 365 days ahead).
 */
export async function setBookingDateOverride(
  session: PartnerSession,
  outletId: string,
  input: VenueDateOverrideInput,
): Promise<PartnerBookingSetupOutlet> {
  if (backendEnabled()) {
    return bff<PartnerBookingSetupOutlet>('PUT', `/booking-setup/${encodeURIComponent(outletId)}/dates`, input);
  }

  await pause(300);
  const { state, outlet, record } = setupContext(session, outletId);
  const setup = requireSetup(record, outletId);
  const today = istDay();
  const problem = dateOverrideProblem(input, today);
  if (problem) throw new PartnerApiError(problem, 422, 'validation');
  setup.dateOverrides = [
    ...setup.dateOverrides.filter((override) => override.date !== input.date && override.date >= today),
    {
      date: input.date,
      closed: input.closed,
      note: input.note?.trim() ?? '',
      // A closed date takes no bookings, so how to handle them doesn't apply.
      ...(input.approval && !input.closed ? { approval: input.approval } : {}),
    },
  ].sort((a, b) => a.date.localeCompare(b.date));
  setup.updatedAt = new Date().toISOString();
  persist(state);
  return setupOutletView(record, outlet);
}

/** BACKEND: DELETE /api/partner/booking-setup/:outletId/dates/:date → PartnerBookingSetupOutlet (bookings back on). */
export async function removeBookingDateOverride(
  session: PartnerSession,
  outletId: string,
  date: string,
): Promise<PartnerBookingSetupOutlet> {
  if (backendEnabled()) {
    return bff<PartnerBookingSetupOutlet>(
      'DELETE',
      `/booking-setup/${encodeURIComponent(outletId)}/dates/${encodeURIComponent(date)}`,
    );
  }

  await pause(300);
  const { state, outlet, record } = setupContext(session, outletId);
  const setup = requireSetup(record, outletId);
  setup.dateOverrides = setup.dateOverrides.filter((override) => override.date !== date);
  setup.updatedAt = new Date().toISOString();
  persist(state);
  return setupOutletView(record, outlet);
}

/**
 * What guests would see when booking the outlet on `date` — a preview of the
 * app (every unit, before party-size filtering).
 *
 * BACKEND: GET /api/partner/booking-setup/:outletId/availability?date=YYYY-MM-DD → VenueAvailability
 */
export async function getBookingAvailability(
  session: PartnerSession,
  outletId: string,
  date: string,
): Promise<VenueAvailability> {
  if (backendEnabled()) {
    return bff<VenueAvailability>(
      'GET',
      `/booking-setup/${encodeURIComponent(outletId)}/availability?date=${encodeURIComponent(date)}`,
    );
  }

  await pause(250);
  if (!isDayString(date)) throw new PartnerApiError('Pick a date.', 400, 'invalid_input');
  const { record } = setupContext(session, outletId);
  return demoAvailability({
    outletId,
    date,
    setup: record.setups[outletId] ?? null,
    hours: record.profile.workingHours,
    bookings: record.bookings,
    now: Date.now(),
  });
}

/**
 * Where UPI advances are paid (and, later, payouts): owner only. The bank
 * account number is write-only — only its last 4 digits come back.
 *
 * BACKEND: GET /api/partner/payout → { payout: VenuePayoutDetails | null }
 */
export async function getVenuePayout(session: PartnerSession): Promise<VenuePayoutDetails | null> {
  if (backendEnabled()) return (await bff<{ payout: VenuePayoutDetails | null }>('GET', '/payout')).payout ?? null;

  await pause(250);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'payouts', 'bookings');
  return structuredClone(venueRecord(state, account).payout);
}

/**
 * BACKEND: PUT /api/partner/payout { VenuePayoutInput } → { payout } | 422 validation.
 *   Omit `bank.accountNumber` to keep the stored one; `bank: null` removes the account.
 */
export async function saveVenuePayout(session: PartnerSession, input: VenuePayoutInput): Promise<VenuePayoutDetails> {
  if (backendEnabled()) {
    const { payout } = await bff<{ payout: VenuePayoutDetails | null }>('PUT', '/payout', input);
    if (!payout) throw new PartnerApiError('Saving returned an unexpected response. Try again.', 502, 'bad_response');
    return payout;
  }

  await pause(450);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'payouts', 'bookings');
  const record = venueRecord(state, account);
  const storedBank = record.payout?.bank;
  const problems = payoutProblems(input, { accountOnFile: !!storedBank });
  if (problems.length > 0) throw new PartnerApiError(problems[0], 422, 'validation');
  const bank =
    input.bank === null
      ? undefined
      : input.bank
        ? {
            accountHolder: input.bank.accountHolder.trim(),
            accountNumberLast4: input.bank.accountNumber?.trim().slice(-4) ?? storedBank?.accountNumberLast4 ?? '',
            ifsc: input.bank.ifsc.trim().toUpperCase(),
            ...(input.bank.bankName?.trim() ? { bankName: input.bank.bankName.trim() } : {}),
          }
        : storedBank;
  record.payout = {
    ...(input.upiId?.trim() ? { upiId: input.upiId.trim() } : {}),
    payeeName: input.payeeName.trim(),
    ...(bank ? { bank } : {}),
    updatedAt: new Date().toISOString(),
    updatedBy: session.user.userId,
  };
  persist(state);
  return structuredClone(record.payout);
}

// ── Online payments (online advances through Cashfree) ──────────────────────
// Lessgo makes each partner a Cashfree sub-merchant ("Embedded Payments
// Partner"): guests' online advances settle to the partner's own account and
// Lessgo takes no fee. Owners only (permission payouts), in-store partners
// (feature bookings).

function onlinePaymentsOf(body: { onlinePayments?: OnlinePaymentsView } | null): OnlinePaymentsView {
  if (!body?.onlinePayments) {
    throw new PartnerApiError('The partner service returned an unexpected response. Try again.', 502, 'bad_response');
  }
  return body.onlinePayments;
}

/** DUMMY: the demo runs on the offers service's built-in test provider. */
function demoOnlinePaymentsView(record: DemoVenueRecord): OnlinePaymentsView {
  const online = record.onlinePayments;
  return structuredClone({
    available: true,
    mode: 'test',
    status: online?.status ?? 'not_started',
    ...(online ? { account: online.account } : {}),
  });
}

/** DUMMY: the guarded record for the online payments routes. */
function onlinePaymentsContext(session: PartnerSession) {
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'payouts', 'bookings');
  return { state, account, record: venueRecord(state, account) };
}

/**
 * The owner's online payments account: whether Lessgo takes online payments
 * here (`available`; the portal hides online advances when it doesn't), the
 * mode (test / sandbox / production) and the account's status.
 *
 * DUMMY: available in test mode; nothing started unless the demo seeded it.
 * BACKEND: GET /api/partner/online-payments → { onlinePayments: OnlinePaymentsView }
 *   (permission payouts = owners, feature bookings).
 */
export async function getOnlinePayments(session: PartnerSession): Promise<OnlinePaymentsView> {
  if (backendEnabled()) return onlinePaymentsOf(await bff<{ onlinePayments?: OnlinePaymentsView }>('GET', '/online-payments'));

  await pause(250);
  return demoOnlinePaymentsView(onlinePaymentsContext(session).record);
}

/**
 * Create the partner's Cashfree account (once; starting again returns it).
 * The owner verifies the business on Cashfree's page next
 * (getOnlinePaymentsOnboardingLink).
 *
 * DUMMY: the account is active straight away, like the test provider's.
 * BACKEND: POST /api/partner/online-payments/start { phone, legalName?, email? } → { onlinePayments }
 *   | 422 validation (mobile, email, business name) | 409 merchant_email_taken
 *   | 422 payments_rejected (Cashfree refused) | 409 not_configured (not available here).
 */
export async function startOnlinePayments(session: PartnerSession, input: OnlinePaymentsStartInput): Promise<OnlinePaymentsView> {
  if (backendEnabled()) {
    return onlinePaymentsOf(await bff<{ onlinePayments?: OnlinePaymentsView }>('POST', '/online-payments/start', input));
  }

  await pause(600);
  const { state, account, record } = onlinePaymentsContext(session);
  if (!record.onlinePayments) {
    const name = (input.legalName?.trim() || account.legalName).slice(0, 100);
    const email = (input.email?.trim() || session.user.email || account.contactEmail).toLowerCase();
    const problem = onlinePaymentsStartProblems({ legalName: name, email, phone: input.phone })[0];
    if (problem) throw new PartnerApiError(problem, 422, 'validation');
    record.onlinePayments = demoOnlineAccount(account, { name, email, phone: normaliseMobile(input.phone) ?? input.phone }, new Date().toISOString());
    persist(state);
  }
  return demoOnlinePaymentsView(record);
}

/**
 * Cashfree's page where the owner verifies the business (KYC) — valid for
 * about an hour; Cashfree sends them back to
 * /partner/venue-bookings/setup?payments=onboarding. No link once the account
 * is active.
 *
 * DUMMY: the demo's accounts are active at once, so there's never a link.
 * BACKEND: POST /api/partner/online-payments/onboarding-link → { onlinePayments, link?: { url, expiresAt? } }
 *   | 409 invalid_state (start first) | 409 not_configured.
 */
export async function getOnlinePaymentsOnboardingLink(
  session: PartnerSession,
): Promise<{ onlinePayments: OnlinePaymentsView; link?: { url: string; expiresAt?: string } }> {
  if (backendEnabled()) {
    const body = await bff<{ onlinePayments?: OnlinePaymentsView; link?: { url: string; expiresAt?: string } }>(
      'POST',
      '/online-payments/onboarding-link',
    );
    return { onlinePayments: onlinePaymentsOf(body), ...(body.link?.url ? { link: body.link } : {}) };
  }

  await pause(400);
  const { record } = onlinePaymentsContext(session);
  if (!record.onlinePayments) throw new PartnerApiError('Start online payments first.', 409, 'invalid_state');
  return { onlinePayments: demoOnlinePaymentsView(record) };
}

/**
 * Ask Cashfree where the account stands now (the offers service also re-checks
 * pending accounts every 15 minutes and on Cashfree's webhook).
 *
 * BACKEND: POST /api/partner/online-payments/refresh → { onlinePayments }
 */
export async function refreshOnlinePayments(session: PartnerSession): Promise<OnlinePaymentsView> {
  if (backendEnabled()) return onlinePaymentsOf(await bff<{ onlinePayments?: OnlinePaymentsView }>('POST', '/online-payments/refresh'));

  await pause(400);
  return demoOnlinePaymentsView(onlinePaymentsContext(session).record);
}

export interface VenueBookingFilters {
  /** Ignored for cashiers: they only ever see their own outlet. */
  outletId?: string;
  statuses?: VenueBookingStatus[];
  /** IST days, inclusive; the server defaults to today … +30 days. */
  from?: string;
  to?: string;
}

function withActions(booking: DemoVenueBooking): PartnerVenueBooking {
  return { ...structuredClone(booking), actions: demoBookingActions(booking, Date.now()) };
}

/**
 * Lessgo-hosted bookings at the partner's outlets, earliest first.
 *
 * BACKEND: GET /api/partner/bookings?outletId=&status=a,b&from=YYYY-MM-DD&to=YYYY-MM-DD
 *   → { bookings: PartnerVenueBooking[] } (permission bookings; cashiers only
 *   get their outlet). Each booking lists the `actions` this login can take.
 */
export async function listVenueBookings(
  session: PartnerSession,
  filters: VenueBookingFilters = {},
): Promise<PartnerVenueBooking[]> {
  if (backendEnabled()) {
    const query = new URLSearchParams();
    if (filters.outletId) query.set('outletId', filters.outletId);
    if (filters.statuses?.length) query.set('status', filters.statuses.join(','));
    if (filters.from) query.set('from', filters.from);
    if (filters.to) query.set('to', filters.to);
    const search = query.toString();
    return (await bff<{ bookings: PartnerVenueBooking[] }>('GET', `/bookings${search ? `?${search}` : ''}`)).bookings;
  }

  await pause(300);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'bookings', 'bookings');
  const today = istDay();
  const from = filters.from ?? today;
  const to = filters.to ?? addDays(today, 30);
  const outletId = session.user.role === 'cashier' ? session.user.outletId : filters.outletId;
  return venueRecord(state, account)
    .bookings.filter(
      (booking) =>
        booking.date >= from &&
        booking.date <= to &&
        (!outletId || booking.outletId === outletId) &&
        (!filters.statuses?.length || filters.statuses.includes(booking.status)),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(withActions);
}

function demoBooking(session: PartnerSession, bookingId: string) {
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'bookings', 'bookings');
  const record = venueRecord(state, account);
  const booking = record.bookings.find(
    (candidate) =>
      candidate.id === bookingId && (session.user.role !== 'cashier' || candidate.outletId === session.user.outletId),
  );
  if (!booking) throw new PartnerApiError('Booking not found.', 404, 'not_found');
  return { state, record, booking };
}

/** BACKEND: GET /api/partner/bookings/:bookingId → PartnerVenueBooking */
export async function getVenueBooking(session: PartnerSession, bookingId: string): Promise<PartnerVenueBooking> {
  if (backendEnabled()) return bff<PartnerVenueBooking>('GET', `/bookings/${encodeURIComponent(bookingId)}`);

  await pause(200);
  return withActions(demoBooking(session, bookingId).booking);
}

/**
 * Act on a booking — one of `booking.actions`. decline and cancel need a
 * reason (the guest sees it); verify_payment says the guest's UPI advance
 * reached the partner's account (and confirms a pending booking); accept
 * takes an automatically declined booking anyway. Online advances are
 * verified and refunded by the payment gateway: no verify_payment, and
 * mark_refunded only after an automatic refund failed.
 *
 * BACKEND: POST /api/partner/bookings/:bookingId/actions { action, reason? }
 *   → PartnerVenueBooking | 409 invalid_state (no longer allowed)
 *   | 409 slot_unavailable (accept: the slot has filled up) | 422 validation.
 */
export async function actOnVenueBooking(
  session: PartnerSession,
  bookingId: string,
  input: PartnerBookingActionInput,
): Promise<PartnerVenueBooking> {
  if (backendEnabled()) {
    return bff<PartnerVenueBooking>('POST', `/bookings/${encodeURIComponent(bookingId)}/actions`, input);
  }

  await pause(400);
  const { state, record, booking } = demoBooking(session, bookingId);
  if (!demoBookingActions(booking, Date.now()).includes(input.action)) {
    throw new PartnerApiError('This booking has changed — refresh and try again.', 409, 'invalid_state');
  }
  const reason = input.reason?.trim() ?? '';
  const needsReason = input.action === 'decline' || input.action === 'cancel';
  if (needsReason && (!reason || reason.length > BOOKING_SETUP_LIMITS.reason)) {
    throw new PartnerApiError('Tell the guest why, in up to 200 characters.', 422, 'validation');
  }
  const now = new Date().toISOString();
  const { payment } = booking;
  const close = (status: VenueBookingStatus) => {
    booking.status = status;
    booking.closedAt = now;
    booking.closedBy = 'partner';
    delete booking.holdExpiresAt;
  };
  const confirm = () => {
    booking.status = 'confirmed';
    booking.confirmedAt = now;
    delete booking.holdExpiresAt;
  };
  switch (input.action) {
    case 'confirm':
      confirm();
      break;
    case 'accept': {
      const setup = record.setups[booking.outletId];
      if (!setup || !fitsGrid(booking, setup, record.profile.workingHours)) {
        throw new PartnerApiError('That time isn’t on your booking setup any more, so it can’t be accepted.', 409, 'slot_unavailable');
      }
      if (!slotHasRoom(record.bookings, setup, booking)) {
        throw new PartnerApiError('That time just sold out. Pick another.', 409, 'slot_unavailable');
      }
      confirm();
      delete booking.autoDeclined;
      delete booking.closedAt;
      delete booking.closedBy;
      delete booking.statusReason;
      // Nothing was asked for when it was declined; now the advance is due.
      payment.status = isAdvanceMode(payment.mode) && payment.advanceMinor > 0 ? 'due' : 'not_required';
      break;
    }
    case 'decline':
    case 'cancel':
      // Money the guest sent comes back (online: refunded automatically); nothing is due any more.
      partnerCloseDemoBooking(booking, input.action === 'decline' ? 'declined' : 'cancelled', reason, now);
      break;
    case 'verify_payment':
      payment.status = 'verified';
      payment.verifiedAt = now;
      if (booking.status === 'pending') confirm();
      break;
    case 'check_in':
      close('completed');
      break;
    case 'no_show':
      close('no_show');
      break;
    case 'mark_refunded':
      payment.status = 'refunded';
      payment.refundedAt = now;
      break;
  }
  booking.updatedAt = now;
  persist(state);
  return withActions(booking);
}

/**
 * Bookings and questions received in the last `days` IST days (Insights).
 *
 * DUMMY: the offers service's rules (venueAnalytics.ts) over the demo
 *   bookings and questions.
 * BACKEND: GET /api/partner/venue-analytics?days&outletId → VenueAnalytics
 *   (permission bookings.setup, feature bookings; days 1–180, default 30).
 */
export async function getVenueAnalytics(
  session: PartnerSession,
  options: { days?: number; outletId?: string } = {},
): Promise<VenueAnalytics> {
  const days = options.days ?? DEFAULT_ANALYTICS_DAYS;
  if (backendEnabled()) {
    const query = [`days=${days}`, ...(options.outletId ? [`outletId=${encodeURIComponent(options.outletId)}`] : [])].join('&');
    return bff<VenueAnalytics>('GET', `/venue-analytics?${query}`);
  }

  await pause(300);
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'bookings.setup', 'bookings');
  if (!Number.isInteger(days) || days < 1 || days > MAX_ANALYTICS_DAYS) {
    throw new PartnerApiError(`days must be 1–${MAX_ANALYTICS_DAYS}.`, 400, 'invalid_input');
  }
  const record = venueRecord(state, account);
  const { outletId } = options;
  return venueAnalytics({
    days,
    now: Date.now(),
    ...(outletId ? { outletId } : {}),
    bookings: record.bookings.filter((booking) => !outletId || booking.outletId === outletId),
    queries: record.queries.filter((query) => !outletId || query.outletId === outletId),
  });
}

function queriesOf(session: PartnerSession) {
  const state = store();
  const account = partnerById(session.partner.id, state);
  demoGuard(session, account, 'queries', 'queries');
  return { state, queries: venueRecord(state, account).queries };
}

function demoQuery(session: PartnerSession, queryId: string) {
  const { state, queries } = queriesOf(session);
  const query = queries.find((candidate) => candidate.id === queryId);
  if (!query) throw new PartnerApiError('Query not found.', 404, 'not_found');
  return { state, query };
}

/**
 * Questions groups sent from the app, newest message first.
 *
 * BACKEND: GET /api/partner/queries?status=open,answered → { queries: PartnerVenueQuery[] }
 *   (no status = all).
 */
export async function listVenueQueries(
  session: PartnerSession,
  statuses: readonly VenueQueryStatus[] = [],
): Promise<PartnerVenueQuery[]> {
  if (backendEnabled()) {
    const search = statuses.length ? `?status=${statuses.join(',')}` : '';
    return (await bff<{ queries: PartnerVenueQuery[] }>('GET', `/queries${search}`)).queries;
  }

  await pause(250);
  return structuredClone(
    queriesOf(session)
      .queries.filter((query) => statuses.length === 0 || statuses.includes(query.status))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)),
  );
}

/** BACKEND: GET /api/partner/queries/:queryId → PartnerVenueQuery (and marks it read). */
export async function getVenueQuery(session: PartnerSession, queryId: string): Promise<PartnerVenueQuery> {
  if (backendEnabled()) return bff<PartnerVenueQuery>('GET', `/queries/${encodeURIComponent(queryId)}`);

  await pause(200);
  const { state, query } = demoQuery(session, queryId);
  if (query.unread) {
    query.unread = false;
    persist(state);
  }
  return structuredClone(query);
}

/**
 * Reply to a query; the guest gets a notification in the app.
 *
 * BACKEND: POST /api/partner/queries/:queryId/messages { text }
 *   → PartnerVenueQuery (status "answered") | 409 when closed | 422 validation.
 */
export async function replyToVenueQuery(session: PartnerSession, queryId: string, text: string): Promise<PartnerVenueQuery> {
  if (backendEnabled()) {
    return bff<PartnerVenueQuery>('POST', `/queries/${encodeURIComponent(queryId)}/messages`, { text });
  }

  await pause(350);
  const { state, query } = demoQuery(session, queryId);
  const message = text.trim();
  if (!message || message.length > 1000) throw new PartnerApiError('Write a reply of up to 1,000 characters.', 422, 'validation');
  if (query.status === 'closed') throw new PartnerApiError('Reopen the query to reply.', 409, 'invalid_state');
  const at = new Date().toISOString();
  query.messages.push({ id: randomId('vqm'), from: 'partner', text: message, at });
  query.status = 'answered';
  query.lastMessageAt = at;
  query.unread = false;
  persist(state);
  return structuredClone(query);
}

/**
 * Close a query (nothing left to answer) or reopen it.
 *
 * BACKEND: PATCH /api/partner/queries/:queryId { status: "open" | "closed" } → PartnerVenueQuery
 */
export async function setVenueQueryStatus(
  session: PartnerSession,
  queryId: string,
  status: 'open' | 'closed',
): Promise<PartnerVenueQuery> {
  if (backendEnabled()) return bff<PartnerVenueQuery>('PATCH', `/queries/${encodeURIComponent(queryId)}`, { status });

  await pause(250);
  const { state, query } = demoQuery(session, queryId);
  // Reopened threads are "answered" again when the partner had the last word.
  query.status = status === 'closed' ? 'closed' : query.messages.at(-1)?.from === 'partner' ? 'answered' : 'open';
  persist(state);
  return structuredClone(query);
}

// ── Notifications ───────────────────────────────────────────────────────────
// Booking and question alerts. Every login has its own inbox (the bell);
// owners choose who gets alerts (default: the owners; counter staff only get
// their own outlet's bookings), and each login turns Web Push on per device.

/** DUMMY: the partner's alert list and inboxes; the inboxes follow the demo bookings, so they're re-made each IST day. */
function notificationRecord(state: DemoState, account: PartnerAccount, now = Date.now()): DemoNotificationRecord {
  const records = (state.notifications ??= {});
  const today = istDay(now);
  let record = records[account.id];
  if (!record) {
    const saved = DEMO_ALERT_RECIPIENTS[account.id];
    record = { ...(saved ? { recipients: [...saved] } : {}), inbox: {}, day: today };
    records[account.id] = record;
  } else if (record.day !== today) {
    record.inbox = {};
    record.day = today;
  }
  return record;
}

/** DUMMY: the partner's logins that can sign in (the offers service's active logins). */
function activeLogins(state: DemoState, partnerId: string): PartnerUser[] {
  return state.users.filter((member) => member.partnerId === partnerId && state.credentials[member.userId]?.status === 'active');
}

/** DUMMY: the signed-in login's inbox, newest first, made on first use. */
function demoInbox(session: PartnerSession): { state: DemoState; inbox: PartnerNotification[] } {
  const state = store();
  const account = partnerById(session.partner.id, state);
  const record = notificationRecord(state, account);
  let inbox = record.inbox[session.user.userId];
  if (!inbox) {
    const logins = activeLogins(state, account.id);
    const login = logins.find((member) => member.userId === session.user.userId) ?? session.user;
    inbox = seedDemoInbox(venueRecord(state, account), logins, record.recipients, login, Date.now());
    record.inbox[session.user.userId] = inbox;
    persist(state);
  }
  return { state, inbox };
}

const unreadIn = (inbox: readonly PartnerNotification[]) => inbox.filter((notification) => !notification.read).length;

/** DUMMY: the offers service's `nextBefore` cursor, "<ISO time>~<id>" (opaque to the portal). */
const demoCursor = (notification: PartnerNotification) => `${notification.createdAt}~${notification.id}`;

/** DUMMY: newest first, ties on the time by id (descending) — the offers service's order. */
function demoNewestFirst(a: PartnerNotification, b: PartnerNotification): number {
  return b.createdAt.localeCompare(a.createdAt) || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0);
}

/** DUMMY: after `cursor` in that order (the stand-in may read its own cursor; the portal never does). */
function demoOlderThan(notification: PartnerNotification, cursor: string): boolean {
  const [at, id] = cursor.split('~');
  return notification.createdAt < at || (notification.createdAt === at && !!id && notification.id < id);
}

/**
 * The signed-in login's notifications, newest first (the bell's list).
 *
 * BACKEND: GET /api/partner/notifications?before&limit (limit 1–100, default 30)
 *   → { notifications, unread, nextBefore? } — `nextBefore` is an opaque
 *   cursor: send it back unchanged (URL-encoded) as `before` for older ones.
 */
export async function listPartnerNotifications(
  session: PartnerSession,
  options: { before?: string; limit?: number } = {},
): Promise<PartnerNotificationsPage> {
  if (backendEnabled()) {
    const query = [
      ...(options.before ? [`before=${encodeURIComponent(options.before)}`] : []),
      ...(options.limit ? [`limit=${options.limit}`] : []),
    ].join('&');
    return bff<PartnerNotificationsPage>('GET', `/notifications${query ? `?${query}` : ''}`);
  }

  await pause(200);
  const { inbox } = demoInbox(session);
  const limit = Math.min(Math.max(1, Math.floor(options.limit ?? 30)), 100);
  const sorted = [...inbox].sort(demoNewestFirst);
  const before = options.before;
  const older = before ? sorted.filter((notification) => demoOlderThan(notification, before)) : sorted;
  const page = older.slice(0, limit);
  return {
    notifications: structuredClone(page),
    unread: unreadIn(inbox),
    ...(older.length > limit ? { nextBefore: demoCursor(page[page.length - 1]) } : {}),
  };
}

/** BACKEND: GET /api/partner/notifications/unread → { unread } (the bell asks every minute while the tab is visible). */
export async function getUnreadNotificationCount(session: PartnerSession): Promise<number> {
  if (backendEnabled()) return (await bff<{ unread: number }>('GET', '/notifications/unread')).unread;
  return unreadIn(demoInbox(session).inbox);
}

/** BACKEND: POST /api/partner/notifications/read { ids? } (none = all) → { unread }. */
export async function markNotificationsRead(session: PartnerSession, ids?: readonly string[]): Promise<number> {
  if (backendEnabled()) {
    return (await bff<{ unread: number }>('POST', '/notifications/read', ids ? { ids: [...ids] } : {})).unread;
  }

  await pause(150);
  const { state, inbox } = demoInbox(session);
  for (const notification of inbox) if (!ids || ids.includes(notification.id)) notification.read = true;
  persist(state);
  return unreadIn(inbox);
}

function demoNotificationSettings(session: PartnerSession, state: DemoState, record: DemoNotificationRecord): PartnerNotificationSettings {
  const outlets = ownOutlets(state, session.partner.id);
  const recipients = activeLogins(state, session.partner.id).map((login) => {
    const outletName = login.role === 'cashier' ? outlets.find((outlet) => outlet.id === login.outletId)?.name : undefined;
    return {
      userId: login.userId,
      name: login.name,
      role: login.role,
      ...(outletName ? { outletName } : {}),
      selected: record.recipients ? record.recipients.includes(login.userId) : login.role === 'owner',
    };
  });
  return {
    recipients,
    receivesAlerts: recipients.some((recipient) => recipient.userId === session.user.userId && recipient.selected),
    canEdit: can(session.user.role, 'notifications.settings'),
    // Nothing can push to the demo: devices are a live-portal feature.
    push: { configured: false, devices: 0 },
  };
}

/**
 * Who gets booking and question alerts, whether this login does, and Web
 * Push for its devices.
 *
 * BACKEND: GET /api/partner/notifications/settings → PartnerNotificationSettings
 *   (recipients = the partner's active logins; never saved = the owners).
 */
export async function getNotificationSettings(session: PartnerSession): Promise<PartnerNotificationSettings> {
  if (backendEnabled()) return bff<PartnerNotificationSettings>('GET', '/notifications/settings');

  await pause(200);
  const state = store();
  return demoNotificationSettings(session, state, notificationRecord(state, partnerById(session.partner.id, state)));
}

/**
 * Choose who gets alerts (owners). Counter staff on the list only get
 * bookings at their own outlet, never questions; it applies to new alerts.
 *
 * BACKEND: PUT /api/partner/notifications/settings { recipientUserIds }
 *   → PartnerNotificationSettings | 403 forbidden (not an owner)
 *   | 422 validation (unknown or inactive logins).
 */
export async function saveNotificationSettings(
  session: PartnerSession,
  input: PartnerNotificationSettingsInput,
): Promise<PartnerNotificationSettings> {
  if (backendEnabled()) return bff<PartnerNotificationSettings>('PUT', '/notifications/settings', input);

  await pause(300);
  if (!can(session.user.role, 'notifications.settings')) {
    throw new PartnerApiError('Only the account owner can choose who gets booking alerts.', 403, 'forbidden');
  }
  const state = store();
  const account = partnerById(session.partner.id, state);
  const known = new Set(activeLogins(state, account.id).map((login) => login.userId));
  const ids = [...new Set(input.recipientUserIds.map((id) => id.trim()))];
  if (ids.some((id) => !known.has(id))) {
    throw new PartnerApiError('Pick active logins of your team to get booking alerts.', 422, 'validation');
  }
  const record = notificationRecord(state, account);
  const before = record.recipients ?? activeLogins(state, account.id).filter((login) => login.role === 'owner').map((login) => login.userId);
  // Nothing new happens in the demo, so a login just added gets today's alerts made again (once).
  for (const userId of ids) if (!before.includes(userId)) delete record.inbox[userId];
  record.recipients = ids;
  persist(state);
  return demoNotificationSettings(session, state, record);
}

/**
 * Turn Web Push on for this browser (its PushSubscription.toJSON()). A
 * browser belongs to the login that turned it on last; a login has at most
 * 10. Returns the login's device count.
 *
 * DUMMY: nothing can push to the demo, so this answers like a server without
 *   Web Push keys (the settings say so first).
 * BACKEND: POST /api/partner/notifications/push-subscriptions
 *   { endpoint, keys: { p256dh, auth } } as the browser made them → { devices }
 *   | 400 invalid_input (details.field "endpoint": not one of the browser push
 *   services the server sends to — pushDevice.ts words it for the partner).
 */
export async function savePushSubscription(session: PartnerSession, input: PartnerPushSubscriptionInput): Promise<number> {
  if (backendEnabled()) return (await bff<{ devices: number }>('POST', '/notifications/push-subscriptions', input)).devices;

  await pause(200);
  throw new PartnerApiError('Device notifications work on the live portal only.', 503, 'not_configured');
}

/** BACKEND: DELETE /api/partner/notifications/push-subscriptions { endpoint } → { devices } (this login's). */
export async function removePushSubscription(session: PartnerSession, endpoint: string): Promise<number> {
  if (backendEnabled()) {
    return (await bff<{ devices: number }>('DELETE', '/notifications/push-subscriptions', { endpoint })).devices;
  }
  return 0;
}

const DEMO_IMAGE_EDGE: Record<PartnerMediaKind, number> = { logo: 320, cover: 1280, gallery: 960, brochure: 1600 };

/**
 * DUMMY: a downscaled JPEG data URL for images, so they survive reloads in
 * the demo store; an object URL (this tab only) for PDFs.
 */
async function demoMediaUrl(file: File, kind: PartnerMediaKind): Promise<string> {
  if (file.type.startsWith('image/')) {
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, DEMO_IMAGE_EDGE[kind] / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      }
      bitmap.close();
      if (context) return canvas.toDataURL('image/jpeg', 0.8);
    } catch {
      // Not decodable here: fall back to an object URL.
    }
  }
  return URL.createObjectURL(file);
}

/**
 * Upload a Partner page image (logo, cover, gallery) or brochure; the URL it
 * returns goes into the page, which is then saved with saveVenueProfile.
 *
 * DUMMY: nothing leaves the browser (demoMediaUrl), so editing works offline.
 * BACKEND: POST /api/partner/media (multipart `kind` + `file`; the BFF
 *   checks type and size and forwards to the gateway's POST /partner-media)
 *   → { url, kind, fileName, contentType, size } | 400 invalid_input.
 */
export async function uploadPartnerMedia(
  session: PartnerSession,
  file: File,
  kind: PartnerMediaKind,
): Promise<PartnerMediaUpload> {
  const problem = partnerMediaError(file, kind);
  if (problem) throw new PartnerApiError(problem, 400, 'invalid_input');
  if (backendEnabled()) {
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    const uploaded = await bff<Partial<PartnerMediaUpload>>('POST', '/media', form);
    if (typeof uploaded.url !== 'string' || !uploaded.url) {
      throw new PartnerApiError('The upload service returned an unexpected response. Try again.', 502, 'bad_response');
    }
    return uploaded as PartnerMediaUpload;
  }

  await pause(300);
  demoGuard(session, partnerById(session.partner.id), 'venue.write', 'venue_page');
  return { url: await demoMediaUrl(file, kind), kind, fileName: file.name, contentType: file.type, size: file.size };
}
