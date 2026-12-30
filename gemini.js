// Talks to the Gemini API. Best free model first; when its free allowance is used up, the next one takes over.
const MODELS = ['gemini-helium', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const START_TIMEOUT = 15_000; // a model that has not begun to answer by then is skipped
const STALL_TIMEOUT = 30_000; // longest silence allowed in the middle of an answer
const CLOSING_TIMEOUT = 1_500; // Gemini can go quiet for 15 s after its last word, so do not wait for the formal end
const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const REST = 60_000;
const restingUntil = new Map(); // models that were just busy, slow or used up go to the back of the queue

// Its message is written for the person using the app.
export class DesignerError extends Error {}

async function request(body, signal, startTimeout) {
  // Read here, not at startup, so a key saved later works without a restart.
  if (!process.env.GEMINI_API_KEY) try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new DesignerError('The AI designer has no Gemini key yet. Copy your key, then double-click save-key.command in the project folder. Everything else works without it.');
  let busy = false;
  const resting = (m) => (restingUntil.get(m) ?? 0) > Date.now();
  for (const model of [...MODELS.filter((m) => !resting(m)), ...MODELS.filter(resting)]) {
    let res;
    const slow = new AbortController(), timer = setTimeout(() => slow.abort(), startTimeout), began = Date.now();
    try {
      res = await fetch(`${URL_BASE}/${model}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, slow.signal]) : slow.signal });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (slow.signal.aborted) { console.error(`${model}: no answer in time`); busy = true; restingUntil.set(model, Date.now() + REST); continue; }
      throw new DesignerError('Could not reach Gemini. Check your internet connection.');
    } finally {
      clearTimeout(timer);
    }
    if (res.ok) { console.log(`answered by ${model} after ${Date.now() - began} ms`); return res; }
    const detail = (await res.json().catch(() => null))?.error?.message ?? '';
    console.error(`${model}: ${res.status} ${detail.slice(0, 300)}`);
    if (res.status === 401 || res.status === 403 || /api key/i.test(detail)) throw new DesignerError('Gemini did not accept the key. Check GEMINI_API_KEY in the .env file, then restart the server.');
    if (![404, 429, 500, 503].includes(res.status)) throw new DesignerError(`Gemini returned an error (${res.status}). The details are in the server log.`);
    busy ||= res.status !== 429;
    restingUntil.set(model, Date.now() + REST);
  }
  throw new DesignerError(busy ? 'Gemini is overloaded right now. Try again in a minute.' : "Gemini's free allowance is used up for now. Wait a minute and try again. If that does not help, the daily limit resets at midnight Pacific time.");
}

// Streams one reply and returns why it stopped. onPart gets each piece and returns true once the reply is as good as over.
export async function generate(body, { signal, onPart, startTimeout = START_TIMEOUT }) {
  const res = await request(body, signal, startTimeout);
  let buffer = '', finish = null, closing = false;
  const read = (line) => {
    if (!line.startsWith('data:')) return;
    const chunk = JSON.parse(line.slice(5)), reply = chunk.candidates?.[0];
    if (chunk.promptFeedback?.blockReason) finish = chunk.promptFeedback.blockReason;
    for (const part of reply?.content?.parts ?? []) closing = onPart(part) === true || closing;
    finish = reply?.finishReason ?? finish;
  };
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    let timer;
    const silence = new Promise((done) => { timer = setTimeout(done, closing ? CLOSING_TIMEOUT : STALL_TIMEOUT); });
    const next = await Promise.race([reader.read(), silence]).finally(() => clearTimeout(timer));
    if (!next) {
      reader.cancel().catch(() => {});
      if (closing) return 'STOP';
      throw new DesignerError('Gemini stopped answering halfway. Your room is back as it was, so try again.');
    }
    if (next.done) break;
    const lines = (buffer + next.value).split('\n');
    buffer = lines.pop();
    lines.forEach(read);
  }
  read(buffer);
  return finish;
}
