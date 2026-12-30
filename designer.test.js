import test from 'node:test';
import assert from 'node:assert/strict';
import { runTurn } from './designer.js';
import { SAMPLES } from './public/room.js';

// Stands in for Gemini: each entry is one reply, [finishReason, ...tool calls].
const turn = async (replies, more) => {
  const sent = [], requests = [], room = SAMPLES['Empty room']();
  const generate = async (body, { onPart }) => {
    requests.push(structuredClone(body.contents));
    const [finish, ...calls] = replies.shift();
    calls.forEach(([name, args], i) => onPart({ functionCall: { id: `c${i}`, name, args }, ...(i === 0 && { thoughtSignature: 'sig' }) }));
    return finish;
  };
  const error = await runTurn({ generate, room, message: 'hi', ...more, send: (e) => sent.push(e) }).catch((e) => e);
  return { sent, requests, room, error };
};
test('an unknown material is swapped for a close one instead of rejected', async () => {
  const { sent, requests } = await turn([['STOP', ['add_item', { type: 'sofa', x: 0, z: -1.5, material: 'brick' }]]]);
  assert.equal(requests.length, 1);
  assert.equal(sent[0].room.items[0].material, 'stone');
});

const sofa = { type: 'sofa', x: 0, z: -1.5 };

test('good edits are sent out, bad ones go back to the model as errors', async () => {
  const { sent, requests } = await turn([['STOP', ['add_item', sofa], ['add_item', sofa], ['nope', {}]], ['STOP']]);
  assert.equal(sent.filter((e) => e.t === 'room').length, 1);
  assert.deepEqual(requests[1].at(-1).parts.map((p) => 'error' in p.functionResponse.response), [false, true, true]);
  assert.equal(requests[1].at(-2).parts[0].thoughtSignature, 'sig');
});

test('a turn that ends badly puts the room back', async () => {
  const { sent, room, error } = await turn([['SAFETY', ['add_item', sofa]]]);
  assert.match(error.message, /back as it was/);
  assert.deepEqual(sent.at(-1), { t: 'room', room });
});

test('options are applied to copies and shown only when all of them work', async () => {
  const ok = { title: 'a', why: 'b', changes: [{ action: 'add', ...sofa }] };
  const bad = { ...ok, changes: [ok.changes[0], ok.changes[0]] };
  const { sent } = await turn([['STOP', ['propose_options', { options: [ok, bad] }]], ['STOP', ['propose_options', { options: [ok, ok] }]]]);
  assert.deepEqual(sent.map((e) => e.t), ['options', 'text']);
  assert.equal(sent[0].options[1].room.items.length, 1);
});

test('a turn where everything fits uses one request', async () => {
  const { requests } = await turn([['STOP', ['add_item', sofa]]]);
  assert.equal(requests.length, 1);
});

test('photos start from an empty room, are sent along, and measured sizes beat estimates', async () => {
  const { sent, requests } = await turn([['STOP', ['shape_room', { width: 9, length: 3, openings: [] }], ['add_item', { type: 'sofa', x: 0, z: -1 }]]], { photos: ['AAAA'], known: { width: 4.2 } });
  assert.equal(requests[0][0].parts[1].inlineData.data, 'AAAA');
  const { room } = sent.findLast((e) => e.t === 'room');
  assert.deepEqual([room.w, room.d, room.openings.length, room.items.length], [4.2, 3, 0, 1]);
});

test('photos that fail give the old room back', async () => {
  const { sent, room } = await turn([['SAFETY', ['shape_room', { width: 5 }]]], { photos: ['AAAA'] });
  assert.deepEqual(sent.at(-1), { t: 'room', room });
});

test('when a smaller room leaves furniture in the way, the model is told to sort it out', async () => {
  const { sent, requests } = await turn([
    ['STOP', ['add_item', { type: 'bed', x: -1.3, z: -0.9 }], ['add_item', { type: 'desk', x: 1.4, z: -1.6 }], ['shape_room', { width: 2.4 }]],
    ['STOP', ['remove_item', { id: 'desk_1' }]],
  ]);
  assert.match(requests[1].at(-1).parts.at(-1).functionResponse.response.still_to_fix.join(), /overlaps/);
  assert.equal(sent.findLast((e) => e.t === 'room').room.items.length, 1);
});

test('furniture read from photos moves to the nearest free spot, and only the last summary is shown', async () => {
  const { sent, requests } = await turn([
    ['STOP', ['add_item', sofa], ['add_item', { type: 'armchair', x: 0.4, z: -1.5 }], ['nope', {}], ['say', { text: 'first' }]],
    ['STOP', ['say', { text: 'second' }]],
  ], { photos: ['AAAA'] });
  assert.deepEqual(requests[1].at(-1).parts.map((p) => 'error' in p.functionResponse.response), [false, false, true, false]);
  assert.equal(sent.findLast((e) => e.t === 'room').room.items.length, 2);
  assert.deepEqual(sent.filter((e) => e.t === 'text').map((e) => e.d), ['second']);
});

test('a finished draft from photos is kept when a later correction fails', async () => {
  const { sent, error } = await turn([['STOP', ['add_item', sofa], ['nope', {}]], ['SAFETY', ['remove_item', { id: 'sofa_1' }]]], { photos: ['AAAA'] });
  assert.equal(error, undefined);
  assert.equal(sent.findLast((e) => e.t === 'room').room.items.length, 1);
  assert.match(sent.at(-1).d, /first draft/);
});
