import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeRollout,
  draftFromFlight,
  flightDraftErrors,
  flightInputFromDraft,
  isDraftChanged,
  regionsFromGeoRule,
  regionsToGeoRule,
  resolveFlightEdit,
  resolveRingsEdit,
  ringMemberError,
  userCheckErrors,
  userCheckQuery,
} from './adminFlightsView.ts';

const NOIDA = 'UP-gautam-buddha-nagar';
const names = { [NOIDA]: 'Noida', DL: 'Delhi', MH: 'Maharashtra', KA: 'Karnataka' };
const regionName = (code) => names[code] ?? code;

const rule = (overrides = {}) => ({ on: false, regions: [], percent: 100, ...overrides });

function flight(overrides = {}) {
  return {
    key: 'venue_bookings',
    description: 'Book Partner venues for an event',
    enabled: true,
    minAppVersion: '5.23.0',
    rings: {
      devs: rule({ on: true }),
      team: rule({ on: true }),
      beta: rule({ on: true, regions: [NOIDA] }),
      everyone: rule({ on: true, regions: [NOIDA], percent: 10 }),
    },
    controlledBy: 'page',
    customRules: [],
    ...overrides,
  };
}

function withRings(base, rings) {
  return { ...base, rings: { ...base.rings, ...rings } };
}

test('describes a rollout in plain words', () => {
  assert.equal(
    describeRollout(flight(), regionName),
    'On for Devs, Team, Beta in Noida, and 10% of Everyone in Noida on 5.23.0+',
  );
  const devsAndTeam = withRings(flight({ minAppVersion: null }), { beta: rule(), everyone: rule() });
  assert.equal(describeRollout(devsAndTeam, regionName), 'On for Devs and Team');
  assert.equal(
    describeRollout(
      withRings(flight({ minAppVersion: null }), {
        devs: rule(),
        team: rule(),
        beta: rule({ on: true, regions: [NOIDA, 'DL'] }),
        everyone: rule({ on: true, regions: [NOIDA, 'DL', 'MH', 'KA'] }),
      }),
      regionName,
    ),
    'On for Beta in Noida or Delhi and Everyone in 4 regions',
  );
  assert.equal(
    describeRollout(withRings(flight(), { devs: rule(), team: rule(), beta: rule(), everyone: rule() }), regionName),
    'Off for everyone (no ring is on)',
  );
  assert.equal(describeRollout(flight({ enabled: false }), regionName), 'Off for everyone (kill switch)');
  assert.equal(
    describeRollout(flight({ controlledBy: 'console' }), regionName),
    'Decided in the Firebase console (parameter venue_bookings)',
  );
  // The kill switch beats the console.
  assert.equal(describeRollout(flight({ controlledBy: 'console', enabled: false }), regionName), 'Off for everyone (kill switch)');
});

test('saves Devs and Team everywhere, Beta at 100% and Everyone at its share', () => {
  const published = flight();
  const draft = draftFromFlight(published);
  draft.minAppVersion = ' 5.24.0 ';
  draft.rings.devs.regions = ['DL'];
  draft.rings.beta = { on: true, regions: ['DL', NOIDA, 'DL'], percent: '40' };
  draft.rings.everyone.percent = ' 25 ';

  assert.deepEqual(flightInputFromDraft(published, draft), {
    enabled: true,
    minAppVersion: '5.24.0',
    rings: {
      devs: { on: true, regions: [], percent: 100 },
      team: { on: true, regions: [], percent: 100 },
      beta: { on: true, regions: ['DL', NOIDA], percent: 100 },
      everyone: { on: true, regions: [NOIDA], percent: 25 },
    },
  });

  // An empty version is any version; Everyone turned off keeps its published share.
  draft.minAppVersion = '';
  draft.rings.everyone = { on: false, regions: [], percent: '' };
  const input = flightInputFromDraft(published, draft);
  assert.equal(input.minAppVersion, null);
  assert.deepEqual(input.rings.everyone, { on: false, regions: [], percent: 10 });
});

test('a console-controlled flight only changes its kill switch', () => {
  const published = flight({
    controlledBy: 'console',
    customRules: [
      { condition: 'Devs and team', value: 'true' },
      { condition: 'Default', value: 'false' },
    ],
  });
  const draft = draftFromFlight(published);
  assert.equal(isDraftChanged(published, draft), false);

  draft.rings.everyone.percent = '50';
  draft.minAppVersion = '6.0.0';
  assert.equal(isDraftChanged(published, draft), false);

  draft.enabled = false;
  assert.equal(isDraftChanged(published, draft), true);
  assert.deepEqual(flightInputFromDraft(published, draft), {
    enabled: false,
    minAppVersion: published.minAppVersion,
    rings: published.rings,
  });
});

test('notices real changes only and checks the version and share', () => {
  const published = flight();
  const draft = draftFromFlight(published);
  draft.rings.everyone.regions = [NOIDA];
  draft.rings.beta.regions = [NOIDA];
  draft.rings.everyone.percent = '010';
  assert.equal(isDraftChanged(published, draft), false);
  draft.rings.beta.regions = [NOIDA, 'DL'];
  assert.equal(isDraftChanged(published, draft), true);
  assert.deepEqual(flightDraftErrors(draft), {});

  draft.minAppVersion = '5.23';
  draft.rings.everyone.percent = '0';
  assert.deepEqual(Object.keys(flightDraftErrors(draft)), ['minAppVersion', 'percent']);
  for (const percent of ['', '101', '2.5', 'ten']) {
    draft.rings.everyone.percent = percent;
    assert.ok(flightDraftErrors(draft).percent, percent);
  }
  // Hidden while Everyone is off, so it can't block saving.
  draft.rings.everyone.on = false;
  assert.equal(flightDraftErrors(draft).percent, undefined);
});

test('keeps unsaved edits across a reload unless someone else changed that flight', () => {
  const base = flight();
  const draft = draftFromFlight(base);
  draft.rings.everyone.percent = '50';
  const edit = { base, draft };

  // Someone published another flight: the template moved on, this flight didn't.
  const untouched = structuredClone(base);
  assert.deepEqual(resolveFlightEdit(edit, untouched), { draft, changed: true, conflict: false });

  // Someone changed this flight: the edit is dropped and the card says so.
  const changed = withRings(base, { beta: rule({ on: true, regions: ['DL'] }) });
  assert.deepEqual(resolveFlightEdit(edit, changed), {
    draft: draftFromFlight(changed),
    changed: false,
    conflict: true,
  });

  // …unless they made the same change, or it was handed over to the console.
  const same = withRings(base, { everyone: rule({ on: true, regions: [NOIDA], percent: 50 }) });
  assert.deepEqual(resolveFlightEdit(edit, same), { draft: draftFromFlight(same), changed: false, conflict: false });
  assert.equal(resolveFlightEdit(edit, { ...base, controlledBy: 'console' }).conflict, true);

  // Nothing to keep without real changes.
  assert.equal(resolveFlightEdit({ base, draft: draftFromFlight(base) }, changed).conflict, false);
  assert.equal(resolveFlightEdit(undefined, changed).changed, false);
});

test('keeps unsaved ring members unless someone else changed them', () => {
  const base = { devs: ['9000000001'], team: ['9000000002'] };
  const edit = { base, draft: { devs: ['9000000001', '9000000010'], team: ['9000000002'] } };
  assert.deepEqual(resolveRingsEdit(edit, { devs: ['9000000001'], team: ['9000000002'] }), {
    draft: edit.draft,
    changed: true,
    conflict: false,
  });
  const theirs = { devs: ['9000000001'], team: [] };
  assert.deepEqual(resolveRingsEdit(edit, theirs), { draft: theirs, changed: false, conflict: true });
  const sameAsMine = { devs: ['9000000010', '9000000001'], team: ['9000000002'] };
  assert.deepEqual(resolveRingsEdit(edit, sameAsMine), { draft: sameAsMine, changed: false, conflict: false });
});

test('checks ring members, the user check and region round trips', () => {
  const members = { devs: ['9000000001'], team: ['9000000002'] };
  assert.equal(ringMemberError(members, 'devs', '9000000010'), null);
  assert.equal(ringMemberError(members, 'devs', '9000000001'), 'Already in Devs.');
  assert.equal(ringMemberError(members, 'devs', '9000000002'), 'Already in Team: remove it there first.');
  assert.match(ringMemberError(members, 'team', '94'), /Lessgo user id/);

  assert.deepEqual(userCheckErrors({ userId: '9000000010', appVersion: '', platform: '' }), {});
  assert.deepEqual(Object.keys(userCheckErrors({ userId: '94 52', appVersion: '5.23', platform: 'ios' })), [
    'userId',
    'appVersion',
  ]);
  assert.deepEqual(userCheckQuery({ userId: '9000000010', appVersion: ' 5.23.0 ', platform: 'android' }), {
    userId: '9000000010',
    appVersion: '5.23.0',
    platform: 'android',
  });
  assert.deepEqual(userCheckQuery({ userId: '9000000010', appVersion: '', platform: '' }), { userId: '9000000010' });

  const regions = ['DL', NOIDA, 'MH-pune'];
  assert.deepEqual(regionsToGeoRule(regions), { states: ['DL'], districts: [NOIDA, 'MH-pune'] });
  assert.deepEqual(regionsToGeoRule([]), {});
  assert.deepEqual(regionsFromGeoRule(regionsToGeoRule(regions)), regions);
});
