import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTurn } from './designer.js';
import { DesignerError } from './gemini.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 5173;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const MAX_BODY = 8_000_000; // four photos, shrunk by the browser, are about 2 MB
const MAX_PHOTOS = 4;

async function chat(req, res) {
  // Requiring JSON makes other websites fail the browser's CORS preflight, so they cannot use up the user's allowance.
  if (!req.headers['content-type']?.startsWith('application/json')) return res.writeHead(415).end();
  let body = '';
  for await (const chunk of req.setEncoding('utf8')) {
    body += chunk;
    if (body.length > MAX_BODY) return res.writeHead(413).end();
  }
  let input;
  try { input = JSON.parse(body); } catch { return res.writeHead(400).end(); }
  if (typeof input?.message !== 'string' || !input.message.trim() || !Array.isArray(input.room?.items)) return res.writeHead(400).end();
  const photos = input.photos ?? [];
  if (!Array.isArray(photos) || photos.length > MAX_PHOTOS || !photos.every((p) => typeof p === 'string' && /^[A-Za-z0-9+/]+=*$/.test(p))) return res.writeHead(400).end();
  const known = Object.fromEntries(['width', 'length', 'height'].filter((k) => Number.isFinite(input.known?.[k])).map((k) => [k, input.known[k]]));
  const history = (Array.isArray(input.history) ? input.history : [])
    .filter((m) => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string' && m.content)
    .map(({ role, content }) => ({ role, content }));

  const abort = new AbortController();
  res.on('close', () => abort.abort());
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
  const send = (event) => { if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`); };
  try {
    await runTurn({ room: input.room, message: input.message, selected: input.selected, history, photos, known, signal: abort.signal, send });
  } catch (e) {
    if (!abort.signal.aborted) { console.error(e); send({ t: 'error', m: e instanceof DesignerError ? e.message : 'Something went wrong. The details are in the server log.' }); }
  }
  res.end();
}

async function file(req, res) {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const [base, rel] = url.startsWith('/three/') ? [path.join(ROOT, 'node_modules/three'), url.slice(7)] : [path.join(ROOT, 'public'), url === '/' ? 'index.html' : url.slice(1)];
  const target = path.resolve(base, rel);
  if (!target.startsWith(base + path.sep)) return res.writeHead(404).end();
  const data = await readFile(target);
  res.writeHead(200, { 'content-type': MIME[path.extname(target)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(data);
}

http.createServer((req, res) => {
  if (!HOSTS.has(req.headers.host)) return res.writeHead(403).end();
  const handler = req.method === 'POST' && req.url === '/api/chat' ? chat : file;
  handler(req, res).catch(() => { if (!res.headersSent) res.writeHead(404); res.end(); });
}).listen(PORT, '127.0.0.1', () => console.log(`Room playground: http://localhost:${PORT}`));
