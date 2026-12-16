import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, upgrade } from '../web/state.js';

test('older Katarina links keep the dagger-only finish, new ones keep both hits', () => {
  const s = emptyState();
  const burst = 'E W AA Q R E AA';
  Object.assign(s.cols[0], { champion: 'Katarina', burst });
  assert.equal(upgrade({ ...s, v: 3 }, true).cols[0].burst, burst + ' (dagger only)');
  assert.equal(upgrade(s, true).cols[0].burst, burst);
});

test('new build follows AA range, with independent switches for kiting and distance', () => {
  const s = emptyState();
  assert.ok(s.autoDistance);
  assert.equal(s.movement, 'approach');
  assert.equal(s.reactionMs, 0);
  Object.assign(s, { autoDistance: false, movement: 'kite', reactionMs: 135 });
  assert.deepEqual(upgrade(JSON.parse(JSON.stringify(s)), true), s);
});

test('default to one enemy attack per second and keep explicit settings and older links', () => {
  const s = emptyState();
  assert.equal(s.enemy.attackSpeed, 1);
  s.enemy.attackSpeed = 0;
  assert.equal(upgrade(s).enemy.attackSpeed, 0);
  assert.equal(upgrade({ ...s, v: 2 }).enemy.attackSpeed, 1);
  assert.equal(upgrade({ ...s, v: 2 }, true).enemy.attackSpeed, 0);
  s.enemy.attackSpeed = 1.5;
  assert.equal(upgrade({ ...s, v: 2 }).enemy.attackSpeed, 1.5);
});

test('migrate v1 default locally, keep custom distances, and preserve legacy links', () => {
  const v1 = { v: 1, target: { distance: 600 }, cols: [{ champion: 'Jinx' }] };
  const migrated = upgrade(v1);
  assert.equal(migrated.cols[0].champion, 'Jinx');
  assert.ok(migrated.autoDistance);
  const oldLink = upgrade(v1, true);
  assert.equal(oldLink.movement, 'legacy');
  assert.ok(!('primaryOnly' in upgrade({ ...v1, v: 3, primaryOnly: false }, true)));
  assert.ok(!oldLink.autoDistance);
  v1.target.distance = 1000;
  assert.equal(upgrade(v1).autoDistance, false);
  assert.equal(upgrade(v1).target.distance, 1000);
});
