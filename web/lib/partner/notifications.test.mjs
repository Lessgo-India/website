import test from 'node:test';
import assert from 'node:assert/strict';
import {
  badgeText,
  base64UrlToUint8Array,
  bellLabel,
  deepLinkId,
  isUnsupportedPushService,
  markedRead,
  mergeNotifications,
  portalPath,
  pushDeviceState,
  sameServerKey,
} from './notifications.ts';

const notification = (id, createdAt, read = false) => ({
  id,
  kind: 'booking_request',
  title: 'New booking request',
  body: 'Ananya R. · 4-seater for 4',
  link: `/partner/venue-bookings?booking=vbk_${id}`,
  bookingId: `vbk_${id}`,
  createdAt,
  read,
});

test('the bell badge caps at 9+ and names the unread count', () => {
  assert.equal(badgeText(0), '');
  assert.equal(badgeText(-2), '');
  assert.equal(badgeText(Number.NaN), '');
  assert.equal(badgeText(1), '1');
  assert.equal(badgeText(9), '9');
  assert.equal(badgeText(10), '9+');
  assert.equal(badgeText(250), '9+');
  assert.equal(bellLabel(0), 'Notifications');
  assert.equal(bellLabel(12), 'Notifications, 12 unread');
});

test('decodes a base64url VAPID key into the bytes PushManager.subscribe takes', () => {
  const key = base64UrlToUint8Array('BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U');
  assert.equal(key.length, 65);
  assert.equal(key[0], 4, 'an uncompressed P-256 point');
  assert.deepEqual([...base64UrlToUint8Array('-_-_')], [251, 255, 191]);
  assert.deepEqual([...base64UrlToUint8Array('AQ')], [1]);
  assert.deepEqual([...base64UrlToUint8Array('AQ==')], [1]);
  assert.deepEqual([...base64UrlToUint8Array('AQID')], [1, 2, 3]);
  for (const bad of ['', 'a b', 'abc$', 'A', '+/+/', 'AQ=A']) {
    assert.throws(() => base64UrlToUint8Array(bad), /base64url/, bad);
  }
});

test('recognises the server refusing a push service it doesn’t send to', () => {
  const refused = { status: 400, code: 'invalid_input', rawDetails: { field: 'endpoint' }, message: 'endpoint must be a browser push service URL.' };
  assert.equal(isUnsupportedPushService(refused), true);
  assert.equal(isUnsupportedPushService({ ...refused, rawDetails: { field: 'keys.p256dh' } }), false);
  assert.equal(isUnsupportedPushService({ ...refused, status: 422 }), false);
  assert.equal(isUnsupportedPushService({ ...refused, code: 'validation' }), false);
  assert.equal(isUnsupportedPushService(new Error('Network error.')), false);
  assert.equal(isUnsupportedPushService(null), false);
});

test('reuses a browser subscription only when it was made with the same server key', () => {
  const expected = Uint8Array.of(4, 1, 2, 3);
  assert.equal(sameServerKey(Uint8Array.of(4, 1, 2, 3).buffer, expected), true);
  assert.equal(sameServerKey(Uint8Array.of(4, 1, 2, 9).buffer, expected), false);
  assert.equal(sameServerKey(Uint8Array.of(4, 1, 2).buffer, expected), false);
  assert.equal(sameServerKey(null, expected), false);
  assert.equal(sameServerKey(undefined, expected), false);
});

test('reads deep-link ids and keeps notification links inside the portal', () => {
  assert.equal(deepLinkId('vbk_9f2k-1'), 'vbk_9f2k-1');
  assert.equal(deepLinkId(['vqy_1', 'vqy_2']), 'vqy_1');
  for (const bad of [undefined, null, '', '../x', 'a b', 'x'.repeat(65), []]) assert.equal(deepLinkId(bad), null, String(bad));

  assert.equal(portalPath('/partner/venue-bookings?booking=vbk_1'), '/partner/venue-bookings?booking=vbk_1');
  assert.equal(portalPath('/partner/queries?query=vqy_1#latest'), '/partner/queries?query=vqy_1');
  assert.equal(portalPath('/partner/venue-bookings/../queries?query=q'), '/partner/queries?query=q');
  for (const bad of [
    'https://evil.example/partner/queries',
    '//evil.example/partner/queries',
    '/\\evil.example/partner/queries',
    'javascript:alert(1)',
    '/admin/partners',
    '/partner',
    '/partner/../admin',
    'partner/queries',
    '',
    null,
    42,
  ]) {
    assert.equal(portalPath(bad), null, String(bad));
  }
});

test('adds older pages without repeats and marks notifications read like the server', () => {
  const loaded = [notification('c', '2026-12-15T09:00:00.000Z'), notification('b', '2026-12-15T08:00:00.000Z')];
  const older = [notification('b', '2026-12-15T08:00:00.000Z'), notification('a', '2026-12-14T08:00:00.000Z', true)];
  assert.deepEqual(
    mergeNotifications(loaded, older).map((item) => item.id),
    ['c', 'b', 'a'],
  );
  // Same time: by id, descending (the server's tie-break), in code-unit order.
  const tied = mergeNotifications([notification('pnt_a', '2026-12-15T08:00:00.000Z')], [notification('pnt_B', '2026-12-15T08:00:00.000Z')]);
  assert.deepEqual(tied.map((item) => item.id), ['pnt_a', 'pnt_B']);

  const some = markedRead(loaded, ['b']);
  assert.deepEqual(some.map((item) => item.read), [false, true]);
  assert.equal(some[0], loaded[0], 'untouched notifications keep their identity');
  assert.deepEqual(markedRead(loaded).map((item) => item.read), [true, true]);
});

test('works out what "This device" can offer', () => {
  const ready = {
    secure: true,
    supported: true,
    ios: false,
    standalone: false,
    configured: true,
    permission: 'default',
    subscribed: false,
  };
  assert.equal(pushDeviceState(ready), 'off');
  assert.equal(pushDeviceState({ ...ready, permission: 'granted', subscribed: true }), 'on');
  // A subscription left behind after permission was reset doesn't count as on.
  assert.equal(pushDeviceState({ ...ready, permission: 'default', subscribed: true }), 'off');
  assert.equal(pushDeviceState({ ...ready, permission: 'denied', subscribed: true }), 'denied');
  assert.equal(pushDeviceState({ ...ready, configured: false }), 'not_configured');
  assert.equal(pushDeviceState({ ...ready, supported: false }), 'unsupported');
  assert.equal(pushDeviceState({ ...ready, secure: false }), 'insecure');
  // iPhone / iPad: Safari tabs have no Push API; the Home Screen app does (iOS 16.4+).
  assert.equal(pushDeviceState({ ...ready, ios: true, supported: false }), 'ios_install');
  assert.equal(pushDeviceState({ ...ready, ios: true, standalone: true }), 'off');
  assert.equal(pushDeviceState({ ...ready, ios: true, standalone: true, supported: false }), 'unsupported');
});
