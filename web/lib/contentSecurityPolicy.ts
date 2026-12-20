/**
 * The nonce-based Content-Security-Policy proxy.ts sets on the internal
 * tools — the admin console and the partner portal (/partner: merchant
 * sign-in, passwords and one-time API secrets), which load no marketing
 * analytics and only call their own origin (/api/admin/*, /api/partner/*) —
 * and on the venue-advance checkout (/pay/*), which may only talk to
 * Cashfree's JS checkout.
 *
 * Self-contained so node's test runner can load it (contentSecurityPolicy.test.mjs).
 */

const ASSET_BUCKET = 'https://lessgo-asset.s3.ap-south-1.amazonaws.com';
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const CASHFREE_SDK_ORIGIN = 'https://sdk.cashfree.com';
/**
 * Cashfree's JS checkout: the SDK, its APIs (production and sandbox) — it
 * posts the payment session to /pg/view/sessions/checkout there — and the
 * hosted payment pages.
 */
const CASHFREE_ORIGINS = [
  CASHFREE_SDK_ORIGIN,
  'https://api.cashfree.com',
  'https://sandbox.cashfree.com',
  'https://payments.cashfree.com',
  'https://payments-test.cashfree.com',
].join(' ');

const isUnder = (pathname: string, root: string) => pathname === root || pathname.startsWith(`${root}/`);

export function requiresNonceContentSecurityPolicy(pathname: string): boolean {
  return isUnder(pathname, '/admin') || isUnder(pathname, '/partner') || isUnder(pathname, '/pay');
}

export function contentSecurityPolicyFor(pathname: string, options: { nonce: string; development: boolean }): string {
  const partnerPortal = isUnder(pathname, '/partner');
  // /pay/venue/:bookingId hands the guest's payment session to Cashfree's checkout.
  const checkout = isUnder(pathname, '/pay');
  // Campaign creatives are whatever https URL the partner pasted into the
  // campaign wizard (TODO(backend): direct uploads to the asset bucket), so
  // the portal and Admin → Partners, where campaigns are reviewed, show any
  // https image. The rest of the admin console only shows the asset bucket's.
  const campaignCreatives = partnerPortal || isUnder(pathname, '/admin/partners');
  const themeArt = isUnder(pathname, '/admin/themes') ? ' https://lessgo.blob.core.windows.net' : '';
  const scriptHost = partnerPortal ? ` ${TURNSTILE_ORIGIN}` : checkout ? ` ${CASHFREE_SDK_ORIGIN}` : '';
  // `next dev` (lessgo-local): uploads are served over http by the local blob
  // storage emulator (Azurite), e.g. http://192.168.1.5:10000/devstoreaccount1/….
  const localBlobs = options.development ? ' http:' : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}'${scriptHost}${options.development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    campaignCreatives
      ? `img-src 'self' data: blob: https:${localBlobs}`
      : `img-src 'self' data: blob: ${ASSET_BUCKET}${themeArt}${localBlobs}`,
    "font-src 'self' data:",
    partnerPortal ? `connect-src 'self' ${TURNSTILE_ORIGIN}` : checkout ? `connect-src 'self' ${CASHFREE_ORIGINS}` : "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "media-src 'none'",
    // Outlets show their map pin in an OpenStreetMap embed; partner signup
    // renders Cloudflare Turnstile. Keep both exact origins across /partner
    // because client-side navigation preserves the document's original CSP.
    partnerPortal
      ? `frame-src https://www.openstreetmap.org ${TURNSTILE_ORIGIN}`
      : checkout
        ? `frame-src ${CASHFREE_ORIGINS}`
        : "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    checkout ? `form-action 'self' ${CASHFREE_ORIGINS}` : "form-action 'self'",
  ].join('; ');
}

/**
 * Whether two internal paths share one policy. A document keeps the CSP it
 * was loaded with through client-side navigations, so a link between paths
 * that don't must load a new document (a plain <a>, not next/link): moving
 * between Admin → Partners and the rest of the admin console.
 */
export function sameContentSecurityPolicy(from: string, to: string): boolean {
  const options = { nonce: '', development: false };
  return contentSecurityPolicyFor(from, options) === contentSecurityPolicyFor(to, options);
}
