import test from 'node:test';
import assert from 'node:assert/strict';
import { runTurn } from './designer.js';
import { SAMPLES } from './public/room.js';

// Stands in for Gemini: each entry is one reply, [finishReason, ...tool calls].
const turn = async (replies) => {
  const sent = [], requests = [], room = SAMPLES['Empty room']();
  const generate = async (body, { onPart }) => {
    requests.push(structuredClone(body.contents));
    const [finish, ...calls] = replies.shift();
    calls.forEach(([name, args], i) => onPart({ functionCall: { id: `c${i}`, name, args }, ...(i === 0 && { thoughtSignature: 'sig' }) }));
    return finish;
  };
  const error = await runTurn({ generate, room, message: 'hi', send: (e) => sent.push(e) }).catch((e) => e);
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
