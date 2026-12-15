import test from 'node:test';
import assert from 'node:assert/strict';
import { isAnalyticsSuppressedPath } from './analytics.ts';

test('suppresses analytics on the account deletion route and descendants', () => {
  assert.equal(isAnalyticsSuppressedPath('/delete-account'), true);
  assert.equal(isAnalyticsSuppressedPath('/delete-account/'), true);
  assert.equal(isAnalyticsSuppressedPath('/delete-account/confirm'), true);
});

test('suppresses analytics on the venue checkout, whose URL carries the payment session', () => {
  assert.equal(isAnalyticsSuppressedPath('/pay/venue/vbk_8KQ2M4X7ZP'), true);
  assert.equal(isAnalyticsSuppressedPath('/pay/venue/vbk_8KQ2M4X7ZP/done'), true);
});

test('does not suppress analytics on unrelated or lookalike routes', () => {
  assert.equal(isAnalyticsSuppressedPath('/'), false);
  assert.equal(isAnalyticsSuppressedPath('/help'), false);
  assert.equal(isAnalyticsSuppressedPath('/delete-account-help'), false);
  assert.equal(isAnalyticsSuppressedPath('/admin'), false);
  assert.equal(isAnalyticsSuppressedPath('/payments'), false);
});