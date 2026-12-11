import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatPhoneForDisplay,
  isValidUserId,
  phoneInputToE164,
  phonePlaceholder,
  regionForUserId,
  splitInternationalInput,
  userIdFromE164,
  userIdToE164,
} from './phoneNumber.ts';

test('Indian numbers keep the original 10-digit user id', () => {
  assert.equal(userIdFromE164('+919876543210'), '9876543210');
  assert.equal(userIdToE164('9876543210'), '+919876543210');
  assert.equal(regionForUserId('9876543210'), 'IN');
});

test('other countries use 00 + the E.164 digits', () => {
  assert.equal(userIdFromE164('+14155552671'), '0014155552671');
  assert.equal(userIdToE164('00447400123456'), '+447400123456');
  assert.equal(regionForUserId('0014155552671'), 'US');
  assert.equal(regionForUserId('00447400123456'), 'GB');
  assert.equal(isValidUserId('0014155552671'), true);
});

test('rejects values that are not verified phone numbers', () => {
  assert.equal(userIdFromE164(null), null);
  assert.equal(userIdFromE164('9876543210'), null);
  assert.equal(userIdFromE164('+123'), null);
  assert.equal(isValidUserId('12345'), false);
  assert.equal(userIdToE164('firebase-uid'), null);
});

test('reads the number typed for the chosen country', () => {
  assert.equal(phoneInputToE164('98765 43210', 'IN'), '+919876543210');
  assert.equal(phoneInputToE164('098765 43210', 'IN'), '+919876543210');
  assert.equal(phoneInputToE164('12345678', 'IN'), null);
  assert.equal(phoneInputToE164('(415) 555-2671', 'US'), '+14155552671');
  assert.equal(phoneInputToE164('4155', 'US'), null);
  assert.equal(phonePlaceholder('IN'), '98765 43210');
  assert.match(phonePlaceholder('GB'), /\d/);
});

test('takes the country from a pasted international number', () => {
  assert.deepEqual(splitInternationalInput('+1 415 555 2671'), { country: 'US', national: '4155552671' });
  assert.deepEqual(splitInternationalInput('0044 7400 123456'), { country: 'GB', national: '7400123456' });
  assert.equal(splitInternationalInput('98765 43210'), null);
});

test('formats numbers for display', () => {
  assert.equal(formatPhoneForDisplay('+919876543210'), '+91 98765 43210');
  assert.equal(formatPhoneForDisplay('+14155552671'), '+1 415 555 2671');
});
