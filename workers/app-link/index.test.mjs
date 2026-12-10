import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import worker from './index.ts';
import { IOS_APP_URL as WEBSITE_IOS_URL } from '../../web/lib/config.ts';

const ANDROID_URL = 'https://play.google.com/store/apps/details?id=com.lessgo.india';
const IOS_URL = 'https://apps.apple.com/in/app/lessgo-hangouts-made-easy/id6812147102';
const env = { ANDROID_APP_URL: ANDROID_URL, IOS_APP_URL: IOS_URL };

function request(userAgent = '', { path = '/invite', method = 'GET', platform } = {}) {
  const headers = { 'User-Agent': userAgent };
  if (platform) headers['Sec-CH-UA-Platform'] = platform;
  return new Request(`https://go.lessgo.in${path}`, { method, headers });
}

for (const userAgent of [
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 [FBAN/FB4A;FBAV/490.0.0.0]',
]) {
  test(`redirects Android to the configured Google Play listing: ${userAgent}`, async () => {
    const response = worker.fetch(request(userAgent), env);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), ANDROID_URL);
    assert.equal(await response.text(), '');
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.equal(response.headers.get('Vary'), 'User-Agent, Sec-CH-UA-Platform');
  });
}

for (const device of ['iPhone', 'iPad', 'iPod']) {
  test(`redirects ${device} to the configured App Store listing`, () => {
    const response = worker.fetch(request(`Mozilla/5.0 (${device}; CPU OS 18_0 like Mac OS X)`), env);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), IOS_URL);
  });
}

for (const [platform, destination] of [['"Android"', ANDROID_URL], ['"iOS"', IOS_URL]]) {
  test(`recognizes the ${platform} platform hint`, () => {
    const response = worker.fetch(request('Mozilla/5.0', { platform }), env);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), destination);
  });
}

for (const userAgent of [
  '',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64)',
  'facebookexternalhit/1.1',
  'WhatsApp/2.24.11.79 A',
  'TelegramBot (like TwitterBot)',
  'Slackbot-LinkExpanding 1.0',
  'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Googlebot/2.1',
]) {
  test(`serves the branded fallback to desktop, unknown devices, or previews: ${userAgent}`, async () => {
    const response = worker.fetch(request(userAgent), env);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Location'), null);
    assert.match(response.headers.get('Content-Type'), /text\/html/);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.match(html, /href="https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.lessgo\.india"/);
    assert.ok(html.includes(`href="${IOS_URL}"`));
    assert.match(html, /property="og:url" content="https:\/\/go\.lessgo\.in\/invite"/);
    assert.match(html, /property="og:title" content="Fun is on you\. Managing is on us\."/);
    assert.match(html, /property="og:image" content="https:\/\/go\.lessgo\.in\/social\/app-invite-v4\.png"/);
    assert.match(html, /property="og:image:width" content="1200"/);
    assert.match(html, /property="og:image:height" content="630"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /class="poster" src="\/social\/app-invite-v4\.png"/);
    assert.match(html, /src="\/store-badges\/app-store\.svg" alt="Download on the App Store"/);
    assert.match(html, /src="\/store-badges\/play-store-badge\.png" alt="Get it on Google Play"/);
    assert.match(html, /rel="icon" type="image\/x-icon" href="\/favicon\.ico"/);
    assert.doesNotMatch(html, /\.android\s*\{/);
    assert.doesNotMatch(html, /<script/i);
  });
}

test('preview agents override mobile platform hints', () => {
  const response = worker.fetch(request('facebookexternalhit/1.1', { platform: '"Android"' }), env);
  assert.equal(response.status, 200);
});

test('an unpublished iOS listing has an explicit coming-soon state, not a broken redirect', async () => {
  const response = worker.fetch(request('Mozilla/5.0 (iPhone)'), { ANDROID_APP_URL: ANDROID_URL });
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Location'), null);
  assert.match(html, /Lessgo for iOS is coming soon/);
  assert.match(html, /aria-disabled="true"/);
  assert.doesNotMatch(html, /href="https:\/\/apps\.apple\.com/);
});

test('an empty iOS binding is the documented unpublished state', async () => {
  const response = worker.fetch(request(), { ...env, IOS_APP_URL: '  ' });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Lessgo for iOS is coming soon/);
});

test('Android still redirects when the iOS listing is unpublished', () => {
  const response = worker.fetch(request('Android'), { ANDROID_APP_URL: ANDROID_URL });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), ANDROID_URL);
});

for (const [field, value] of [
  ['ANDROID_APP_URL', undefined],
  ['ANDROID_APP_URL', 123],
  ['ANDROID_APP_URL', ''],
  ['ANDROID_APP_URL', 'not a url'],
  ['ANDROID_APP_URL', 'http://play.google.com/store/apps/details?id=com.lessgo.india'],
  ['ANDROID_APP_URL', 'https://example.com/store/apps/details?id=com.lessgo.india'],
  ['ANDROID_APP_URL', 'https://play.google.com/store/apps/details?id=com.other.app'],
  ['ANDROID_APP_URL', `${ANDROID_URL}&id=com.other.app`],
  ['ANDROID_APP_URL', 'https://secret@play.google.com/store/apps/details?id=com.lessgo.india'],
  ['IOS_APP_URL', 'https://example.com/app/id6812147102'],
  ['IOS_APP_URL', 'https://apps.apple.com/not-a-listing'],
  ['IOS_APP_URL', 'https://apps.apple.com/in/app/lessgo-hangouts-made-easy/id1234567890'],
  ['IOS_APP_URL', 'http://apps.apple.com/in/app/lessgo-hangouts-made-easy/id6812147102'],
  ['IOS_APP_URL', 'javascript:alert(1)'],
  ['IOS_APP_URL', null],
  ['IOS_APP_URL', 123],
]) {
  test(`rejects invalid ${field} without logging its value: ${value}`, async () => {
    const errorLog = mock.method(console, 'error', () => {});
    try {
      const response = worker.fetch(request('Android'), { ...env, [field]: value });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get('Location'), null);
      assert.equal(response.headers.get('Retry-After'), '60');
      assert.match(await response.text(), /temporarily unavailable/);
      assert.deepEqual(errorLog.mock.calls[0].arguments, ['app_link.configuration_invalid', { field }]);
    } finally {
      errorLog.mock.restore();
    }
  });
}

test('escapes configured store URL query parameters in the fallback HTML', async () => {
  const response = worker.fetch(request(), {
    ...env,
    ANDROID_APP_URL: `${ANDROID_URL}&pcampaignid=web_share`,
  });
  assert.match(await response.text(), /id=com\.lessgo\.india&amp;pcampaignid=web_share/);
});

test('incoming query parameters cannot change a redirect or leak into the fallback', async () => {
  const path = '/app?redirect=https%3A%2F%2Fexample.com&token=private-value';
  const android = worker.fetch(request('Android', { path }), env);
  assert.equal(android.headers.get('Location'), ANDROID_URL);
  const desktop = worker.fetch(request('', { path }), env);
  assert.doesNotMatch(await desktop.text(), /example\.com|private-value/);
});

for (const path of ['/', '/app', '/app/', '/invite', '/invite/']) {
  test(`accepts the download path ${path}`, () => {
    assert.equal(worker.fetch(request('Android', { path }), env).status, 302);
  });
}

for (const userAgent of ['Android', 'iPhone', '']) {
  test(`HEAD preserves GET status and headers with no body: ${userAgent}`, async () => {
    const get = worker.fetch(request(userAgent), env);
    const head = worker.fetch(request(userAgent, { method: 'HEAD' }), env);
    assert.equal(head.status, get.status);
    assert.deepEqual([...head.headers], [...get.headers]);
    assert.equal(await head.text(), '');
  });
}

test('unsupported methods and paths are explicit errors, not store redirects', () => {
  const method = worker.fetch(request('Android', { method: 'POST' }), env);
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('Allow'), 'GET, HEAD');
  assert.equal(worker.fetch(request('Android', { path: '/e/existing-event' }), env).status, 404);
});

test('production uses the custom domain and staging cannot claim it', () => {
  const config = JSON.parse(readFileSync(new URL('./wrangler.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.routes, [{ pattern: 'go.lessgo.in', custom_domain: true }]);
  assert.equal(config.workers_dev, false);
  assert.deepEqual(config.env.staging.routes, []);
  assert.equal(config.env.staging.workers_dev, true);
  assert.equal(config.vars.ANDROID_APP_URL, ANDROID_URL);
  assert.equal(config.vars.IOS_APP_URL, IOS_URL);
  assert.equal(config.vars.IOS_APP_URL, WEBSITE_IOS_URL);
  const ios = worker.fetch(request('iPhone'), config.vars);
  assert.equal(ios.status, 302);
  assert.equal(ios.headers.get('Location'), IOS_URL);
  assert.deepEqual(config.env.staging.vars, config.vars);
  assert.deepEqual(config.assets, { directory: './assets', run_worker_first: false });
  assert.deepEqual(config.env.staging.assets, config.assets);
});

test('the social preview is a real 1200x630 PNG within the sharing size budget', () => {
  const png = readFileSync(new URL('./assets/social/app-invite-v4.png', import.meta.url));
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(png.length <= 500_000, `Preview is too large: ${png.length} bytes`);
  const headers = readFileSync(new URL('./assets/_headers', import.meta.url), 'utf8');
  assert.match(headers, /^\/social\/app-invite-v4\.png/m);
  assert.match(headers, /Cache-Control: public, max-age=31536000, immutable/);
});

test('the neutral store badges reuse the website assets without recolouring', () => {
  for (const name of ['app-store.svg', 'play-store-badge.png']) {
    const copied = readFileSync(new URL(`./assets/store-badges/${name}`, import.meta.url));
    const original = readFileSync(new URL(`../../public/store-badges/${name}`, import.meta.url));
    assert.deepEqual(copied, original);
  }
});

test('the Go favicon is a valid multi-resolution ICO with a revalidating cache policy', () => {
  const icon = readFileSync(new URL('./assets/favicon.ico', import.meta.url));
  assert.equal(icon.readUInt16LE(0), 0);
  assert.equal(icon.readUInt16LE(2), 1);
  assert.ok(icon.readUInt16LE(4) > 0);
  assert.ok(icon.length > 6 + icon.readUInt16LE(4) * 16);
  const headers = readFileSync(new URL('./assets/_headers', import.meta.url), 'utf8');
  assert.match(headers, /\/favicon\.ico\n  Content-Type: image\/x-icon\n  Cache-Control: public, max-age=86400, must-revalidate/);
});
