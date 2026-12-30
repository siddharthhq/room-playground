import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES, change, problems, reshape, baseY, bounds, RoomError } from './public/room.js';

const empty = SAMPLES['Empty room']();
const add = (room, type, x, z, more) => change(room, { action: 'add', type, x, z, ...more });

test('sample rooms break no rules', () => {
  for (const make of Object.values(SAMPLES)) assert.deepEqual([...problems(make()).values()], []);
});

test('overlaps and blocked doors are rejected, and the original room is untouched', () => {
  const { room } = add(empty, 'sofa', 0, 0);
  assert.throws(() => add(room, 'armchair', 0.5, 0), RoomError);
  assert.throws(() => add(room, 'bed', 1.4, 1.5), /door_1/);
  assert.equal(room.items.length, 1);
  assert.equal(empty.items.length, 0);
});

test('furniture is nudged inside the walls, including when rotated', () => {
  const { room } = add(empty, 'sofa', -9, -9, { rotation: 90 });
  const b = bounds(room.items[0]);
  assert.ok(b.x0 >= -2.251 && b.z0 >= -2.001);
});

test('wall items snap to the wall and may not cover a window; curtains may', () => {
  const { room } = add(empty, 'wall_art', 0.3, -1.5);
  assert.equal(room.items[0].rot, 0);
  assert.ok(room.items[0].z < -1.9);
  assert.throws(() => add(empty, 'mirror', -2.2, 0), /window_1/);
  add(empty, 'curtains', -2.2, 0);
});

test('things on a table need the table, and move and leave with it', () => {
  assert.throws(() => add(empty, 'vase', 0, 0), /needs a table/);
  let { room } = add(empty, 'dining_table', 0, 0);
  ({ room } = add(room, 'vase', 0.5, 0));
  assert.equal(baseY(room, room.items[1]), 0.75);
  ({ room } = change(room, { action: 'update', id: 'dining_table_1', x: 0.3, rotation: 90 }));
  assert.ok(Math.abs(room.items[1].x - 0.3) < 1e-6 && Math.abs(room.items[1].z + 0.5) < 1e-6);
  assert.equal(change(room, { action: 'remove', id: 'dining_table_1' }).room.items.length, 0);
});

test('chairs tuck under tables', () => { add(add(empty, 'dining_table', 0, 0).room, 'chair', 0, 0.5); });

test('bad input is rejected', () => {
  for (const c of [{ type: 'constructor' }, { type: 'sofa', color: 'red' }, { type: 'sofa', x: NaN }, { type: 'custom' }])
    assert.throws(() => change(empty, { action: 'add', ...c }), RoomError);
  assert.throws(() => change(empty, { action: 'update', id: 'nope' }), RoomError);
});

test('shrinking the room keeps everything inside', () => {
  const room = reshape(SAMPLES['Living room'](), { w: 4, d: 3.5 });
  for (const it of room.items) {
    const b = bounds(it);
    assert.ok(b.x0 >= -2.05 && b.x1 <= 2.05 && b.z0 >= -1.8 && b.z1 <= 1.8, it.id);
  }
});
