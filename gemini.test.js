import test from 'node:test';
import assert from 'node:assert/strict';
import { DesignerError, generate } from './gemini.js';

test('moves to the next model when one is out of allowance, and reads split chunks', async (t) => {
  process.env.GEMINI_API_KEY = 'test';
  const urls = [], enc = new TextEncoder();
  const data = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'héllo' }] } }] })}\r\n\r\ndata: ${JSON.stringify({ candidates: [{ finishReason: 'STOP' }] })}`;
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url);
    if (urls.length === 1) return new Response('{"error":{"message":"quota"}}', { status: 429 });
    const bytes = enc.encode(data);
    return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } }));
  });
  const parts = [];
  assert.equal(await generate({}, { onPart: (p) => parts.push(p) }), 'STOP');
  assert.deepEqual(parts, [{ text: 'héllo' }]);
  assert.notEqual(urls[0], urls[1]);

  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 429 }));
  await assert.rejects(generate({}, { onPart() {} }), (e) => e instanceof DesignerError && /allowance/.test(e.message));
});

test('does not wait for a formal end once the reply is over', async (t) => {
  const line = new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'bye' }] } }] })}\n`);
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({ start(c) { c.enqueue(line); } })));
  assert.equal(await generate({}, { onPart: () => true }), 'STOP');
});
