import test from 'node:test';
import assert from 'node:assert/strict';
import { isCheckoutPath, isInternalToolPath } from './internalRoutes.ts';

test('treats the admin console and partner portal as internal tools', () => {
  for (const path of ['/admin', '/admin/', '/admin/reports', '/partner', '/partner/login', '/partner/campaigns/new']) {
    assert.equal(isInternalToolPath(path), true, path);
  }
});

test('leaves public and lookalike routes alone', () => {
  for (const path of ['/', '/features', '/partners', '/partnership', '/administrator', '/e/abc']) {
    assert.equal(isInternalToolPath(path), false, path);
  }
  assert.equal(isInternalToolPath(null), false);
  assert.equal(isInternalToolPath(undefined), false);
});

test('the venue checkout needs no website sign-in', () => {
  for (const path of ['/pay', '/pay/venue/vbk_8KQ2M4X7ZP', '/pay/venue/vbk_8KQ2M4X7ZP/done']) assert.equal(isCheckoutPath(path), true, path);
  for (const path of ['/', '/payments', '/pay-later', '/partner/pay', null, undefined]) assert.equal(isCheckoutPath(path), false, String(path));
  assert.equal(isInternalToolPath('/pay/venue/vbk_8KQ2M4X7ZP'), false);
});
