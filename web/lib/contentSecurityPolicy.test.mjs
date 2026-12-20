import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contentSecurityPolicyFor,
  requiresNonceContentSecurityPolicy,
  sameContentSecurityPolicy,
} from './contentSecurityPolicy.ts';

const ASSET_BUCKET = 'https://lessgo-asset.s3.ap-south-1.amazonaws.com';
const ADMIN_PAGES = ['/admin', '/admin/reports', '/admin/bugs', '/admin/notifications', '/admin/settings'];
const ADMIN_PARTNER_PAGES = ['/admin/partners', '/admin/partners/new', '/admin/partners/ptr_brew_bros'];
const PORTAL_PAGES = ['/partner', '/partner/signup', '/partner/login', '/partner/dashboard', '/partner/campaigns/new', '/partner/redeem'];
const CHECKOUT_PAGES = ['/pay/venue/vbk_8KQ2M4X7ZP', '/pay/venue/vbk_8KQ2M4X7ZP/done'];
const CASHFREE =
  'https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com';

/** directive → its sources, for one path. */
function directives(pathname, options = { nonce: 'bm9uY2U=', development: false }) {
  return new Map(
    contentSecurityPolicyFor(pathname, options)
      .split('; ')
      .map((directive) => {
        const [name, ...sources] = directive.split(' ');
        return [name, sources.join(' ')];
      }),
  );
}

test('nonce CSP is limited to the dynamic internal tools and the venue checkout', () => {
  for (const pathname of [...ADMIN_PAGES, ...ADMIN_PARTNER_PAGES, ...PORTAL_PAGES, ...CHECKOUT_PAGES]) {
    assert.equal(requiresNonceContentSecurityPolicy(pathname), true, pathname);
  }

  for (const pathname of ['/', '/design', '/features', '/administrator', '/partners', '/payments', '/pay-later', '/venues/brewbros']) {
    assert.equal(requiresNonceContentSecurityPolicy(pathname), false, pathname);
  }
});

test('Admin → Partners shows campaign creatives from any https host, like the partner portal', () => {
  for (const pathname of [...ADMIN_PARTNER_PAGES, ...PORTAL_PAGES]) {
    assert.equal(directives(pathname).get('img-src'), "'self' data: blob: https:", pathname);
  }
});

test('only the theme editor additionally allows the Lessgo artwork origin', () => {
  assert.equal(directives('/admin/themes').get('img-src'), `'self' data: blob: ${ASSET_BUCKET} https://lessgo.blob.core.windows.net`);
  assert.equal(sameContentSecurityPolicy('/admin/flights', '/admin/themes'), false);
  assert.equal(directives('/admin/themes').get('connect-src'), "'self'");
});

test('the rest of the admin console only loads images from the asset bucket', () => {
  for (const pathname of [...ADMIN_PAGES, '/admin/partners-archive', '/adminpartners']) {
    assert.equal(directives(pathname).get('img-src'), `'self' data: blob: ${ASSET_BUCKET}`, pathname);
  }
});

test('Admin → Partners relaxes only img-src: everything else matches the rest of the console', () => {
  const restOfConsole = directives('/admin/bugs');
  for (const pathname of ADMIN_PARTNER_PAGES) {
    const partners = directives(pathname);
    assert.deepEqual([...partners.keys()], [...restOfConsole.keys()]);
    for (const [name, sources] of partners) {
      if (name !== 'img-src') assert.equal(sources, restOfConsole.get(name), `${pathname} ${name}`);
    }
    assert.equal(partners.get('connect-src'), "'self'");
    assert.equal(partners.get('frame-src'), "'none'");
    assert.equal(partners.get('frame-ancestors'), "'none'");
    assert.equal(partners.get('object-src'), "'none'");
  }
});

test('only the partner portal frames OpenStreetMap; eval only in development', () => {
  const partner = directives('/partner/outlets');
  assert.equal(
    partner.get('frame-src'),
    'https://www.openstreetmap.org https://challenges.cloudflare.com',
  );
  assert.equal(
    partner.get('connect-src'),
    "'self' https://challenges.cloudflare.com",
  );
  assert.equal(
    directives('/admin', { nonce: 'abc', development: true }).get('script-src'),
    "'self' 'nonce-abc' 'unsafe-eval'",
  );
  assert.equal(
    directives('/partner', { nonce: 'abc', development: false }).get('script-src'),
    "'self' 'nonce-abc' https://challenges.cloudflare.com",
  );
});

test('only development shows images from the local blob storage emulator (http)', () => {
  const development = { nonce: 'abc', development: true };
  assert.equal(directives('/partner/venue', development).get('img-src'), "'self' data: blob: https: http:");
  assert.equal(directives('/admin', development).get('img-src'), `'self' data: blob: ${ASSET_BUCKET} http:`);
  assert.equal(directives('/pay/venue/vbk_1', development).get('img-src'), `'self' data: blob: ${ASSET_BUCKET} http:`);
  for (const pathname of ['/partner/venue', '/admin', '/admin/partners', '/pay/venue/vbk_1']) {
    assert.doesNotMatch(directives(pathname).get('img-src'), /http:/, pathname);
  }
});

test('links between pages with different policies must load a new document', () => {
  assert.equal(sameContentSecurityPolicy('/admin', '/admin/bugs'), true);
  assert.equal(sameContentSecurityPolicy('/admin/partners', '/admin/partners/ptr_brew_bros'), true);
  assert.equal(sameContentSecurityPolicy('/admin/partners/new', '/admin/partners'), true);
  assert.equal(sameContentSecurityPolicy('/admin', '/admin/partners'), false);
  assert.equal(sameContentSecurityPolicy('/admin/partners/ptr_brew_bros', '/admin/settings'), false);
});

test('the venue checkout may load Cashfree’s SDK and talk to Cashfree, and nothing else gets that', () => {
  for (const pathname of CHECKOUT_PAGES) {
    const checkout = directives(pathname);
    assert.equal(checkout.get('script-src'), "'self' 'nonce-bm9uY2U=' https://sdk.cashfree.com", pathname);
    assert.equal(checkout.get('connect-src'), `'self' ${CASHFREE}`, pathname);
    assert.equal(checkout.get('frame-src'), CASHFREE, pathname);
    assert.equal(checkout.get('form-action'), `'self' ${CASHFREE}`, pathname);
    assert.equal(checkout.get('img-src'), `'self' data: blob: ${ASSET_BUCKET}`, pathname);
    assert.equal(checkout.get('frame-ancestors'), "'none'", pathname);
    assert.equal(checkout.get('object-src'), "'none'", pathname);
  }
  assert.equal(
    directives(CHECKOUT_PAGES[0], { nonce: 'abc', development: true }).get('script-src'),
    "'self' 'nonce-abc' https://sdk.cashfree.com 'unsafe-eval'",
  );
  for (const pathname of [...ADMIN_PAGES, ...ADMIN_PARTNER_PAGES, ...PORTAL_PAGES]) {
    assert.doesNotMatch(contentSecurityPolicyFor(pathname, { nonce: 'abc', development: false }), /cashfree/, pathname);
  }
});
