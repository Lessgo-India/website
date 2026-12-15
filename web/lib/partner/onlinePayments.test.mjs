import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normaliseMobile,
  onboardingReturnNote,
  ONLINE_PAYMENTS_STATUS_COPY,
  onlineAdvanceLabel,
  onlineAdvanceState,
  onlinePaymentsModeLabel,
  onlinePaymentsStartProblems,
} from './onlinePayments.ts';

test('badges the account outside production', () => {
  assert.equal(onlinePaymentsModeLabel('test'), 'Test mode');
  assert.equal(onlinePaymentsModeLabel('sandbox'), 'Sandbox');
  assert.equal(onlinePaymentsModeLabel('production'), null);
  assert.equal(onlinePaymentsModeLabel(undefined), null);
});

test('describes every account status, and the re-check after Cashfree sends the owner back', () => {
  assert.equal(ONLINE_PAYMENTS_STATUS_COPY.pending.title, 'Verify your business with Cashfree');
  assert.equal(ONLINE_PAYMENTS_STATUS_COPY.active.title, 'Online payments are on');
  assert.match(ONLINE_PAYMENTS_STATUS_COPY.rejected.body, /Cashfree support/);
  assert.match(ONLINE_PAYMENTS_STATUS_COPY.not_started.body, /Cashfree’s fees apply/);
  assert.equal(onboardingReturnNote('active'), 'Cashfree approved your account — online payments are on.');
  assert.match(onboardingReturnNote('pending'), /Cashfree is checking your details/);
  assert.equal(onboardingReturnNote('suspended'), 'Online payments are suspended');
});

test('reads Indian mobiles like the offers service, and checks the start form', () => {
  assert.equal(normaliseMobile('+91 98450 12345'), '9845012345');
  assert.equal(normaliseMobile('09845012345'), '9845012345');
  assert.equal(normaliseMobile('98450-12345'), '9845012345');
  for (const bad of ['', '12345', '5845012345', '+1 415 555 0100']) assert.equal(normaliseMobile(bad), null, bad);

  assert.deepEqual(onlinePaymentsStartProblems({ legalName: 'Brew Brothers Hospitality', email: 'owner@brewbros.in', phone: '9845012345' }), []);
  assert.deepEqual(onlinePaymentsStartProblems({ legalName: ' B ', email: 'owner@brewbros', phone: '12345' }), [
    'Enter your registered business name.',
    'Enter an email address Cashfree can reach you at.',
    'Enter a 10-digit mobile number.',
  ]);
});

test('says where an online advance stands, short for the table and in full for the booking', () => {
  const formatTime = (iso) => `at ${iso.slice(11, 16)}`;
  const label = (payment, detailed = false) => onlineAdvanceLabel(payment, { detailed, formatTime });

  assert.equal(label({ status: 'due' }), 'Online advance due');
  assert.equal(label({ status: 'due' }, true), 'Waiting for the online advance');
  assert.equal(onlineAdvanceState({ status: 'due', online: { lastAttempt: 'dropped' } }), 'failed_try');
  assert.equal(label({ status: 'due', online: { lastAttempt: 'failed' } }), 'Last try failed');

  const paid = { status: 'verified', online: { paidAt: '2026-12-15T13:35:00.000Z' } };
  assert.equal(label(paid), 'Paid online');
  assert.equal(label(paid, true), 'Paid online at 13:35');

  const refund = (status) => ({ status, amountMinor: 60_000, requestedAt: '2026-12-15T14:00:00.000Z', updatedAt: '2026-12-15T14:01:00.000Z' });
  assert.equal(label({ status: 'refund_due', online: { paidAt: paid.online.paidAt, refund: refund('pending') } }), 'Refund in progress');
  // The refund hasn't been asked for yet: it starts by itself.
  assert.equal(label({ status: 'refund_due', online: {} }), 'Refund in progress');
  assert.equal(label({ status: 'refund_due', online: { refund: refund('failed') } }), 'Refund failed');
  assert.equal(
    label({ status: 'refund_due', online: { refund: refund('failed') } }, true),
    'Automatic refund failed — refund the guest yourself, then mark it refunded',
  );
  assert.equal(label({ status: 'refunded', online: { refund: refund('success') } }), 'Refunded');
  assert.equal(label({ status: 'refunded', online: { refund: refund('failed') } }), 'Refunded by you');
  assert.equal(label({ status: 'not_required' }), 'Nothing due');
});
