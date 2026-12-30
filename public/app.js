import { CATALOG, FLOORS, MATERIALS, SAMPLES, WALLS, RoomError, change, labelOf, layerOf, reshape } from './room.js';
import { createView } from './view.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const cap = (s) => s[0].toUpperCase() + s.slice(1).replaceAll('_', ' ');
const SAVE = 'room-playground';

const PALETTES = {
  'Olive and oak': ['#f1ebdd', '#7a8450', '#4a5234', '#b98a5a', '#3b2f25'],
  'Coast': ['#f4f6f3', '#a9c6cf', '#2f5d73', '#dcc9a3', '#e07a5f'],
  'Terracotta': ['#f6e7d8', '#c8643f', '#8a3b24', '#e2a76f', '#40514e'],
  'Ink and brass': ['#e9e4da', '#1f2a37', '#46566b', '#b8904f', '#0f141b'],
  'Sorbet': ['#fff4ee', '#f4a7b9', '#f7cf7d', '#8fcfc0', '#6a5b8c'],
};
const IDEAS = ['Which sofa would look best in this room?', 'Make it a cosy cabin in winter', 'Go full cyberpunk', 'What would you put in the emptiest corner?'];

// ---- state: one list of rooms is both the undo history and the source of truth ----
function load() {
  try { const r = JSON.parse(localStorage.getItem(SAVE)); return change(r, { action: 'paint' }).room; } catch { return SAMPLES['Living room'](); }
}
let past = [], room = load(), future = [], selected = null, busy = null, palette = PALETTES['Olive and oak'], group = null;
const talk = [];

const view = createView($('stage'), {
  locked: () => !!busy,
  onSelect: (id) => select(id),
  onDrag: (() => {
    return (c) => {
      dragFrom ??= room;
      if (selected !== c.id) select(c.id);
      // Slide along whatever is in the way instead of stopping dead.
      const { x, z, ...rest } = c;
      for (const attempt of [c, { ...rest, x }, { ...rest, z }]) {
        try { room = change(room, { action: 'update', ...attempt }).room; view.setRoom(room); return; } catch (e) { if (!(e instanceof RoomError)) throw e; }
      }
    };
  })(),
  onDrop: () => { if (dragFrom && dragFrom !== room) { past.push(dragFrom); future = []; group = null; } dragFrom = null; refresh(); },
});
let dragFrom = null;

// Changes that share a group (flipping between options, dragging a slider) count as one undo step.
function commit(next, g = null) {
  if (next === room) return;
  if (!g || g !== group) past.push(room);
  if (past.length > 100) past.shift();
  group = g;
  room = next;
  future = [];
  refresh();
}
function refresh() {
  if (selected && !WALLS.includes(selected) && selected !== 'floor' && !room.items.some((i) => i.id === selected)) selected = null;
  view.setRoom(room);
  view.select(selected);
  $('undo').disabled = !past.length || !!busy;
  $('redo').disabled = !future.length || !!busy;
  for (const b of $('lights').children) b.setAttribute('aria-pressed', b.dataset.v === room.light);
  drawInspector();
  if (!$('roomPanel').hidden) drawRoomPanel();
  if (!busy) try { localStorage.setItem(SAVE, JSON.stringify(room)); } catch { toast('This browser is not saving your room.'); }
}
const step = (from, to) => { if (busy || !from.length) return; to.push(room); room = from.pop(); group = null; refresh(); };

let toastTimer;
function toast(text) { $('toast').textContent = text; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600); }

const friendly = (e) => (/blocks door/.test(e.message) ? 'That would block a door.' : /covers/.test(e.message) ? 'That would cover a door or window.' : /overlaps/.test(e.message) ? 'There is something in the way.' : /needs a table/.test(e.message) ? 'That needs a table or shelf to stand on.' : cap(e.message));
function edit(c, g) {
  if (busy) return toast('Wait for the designer to finish, or press Stop.');
  try { const r = change(room, c); commit(r.room, g); return r.id; } catch (e) { if (!(e instanceof RoomError)) throw e; toast(friendly(e)); refresh(); }
}
function select(id) { selected = id; view.select(id); drawInspector(); }

// ---- selected item, wall or floor ----
function drawInspector() {
  $('picker').replaceChildren(
    new Option('Nothing', ''), new Option('Floor', 'floor'), ...WALLS.map((w) => new Option(`${cap(w)} wall`, w)),
    ...room.items.map((i) => new Option(cap(labelOf(i)), i.id)),
  );
  $('picker').value = selected ?? '';
  const it = room.items.find((i) => i.id === selected), box = $('fields');
  // Rebuilding would close an open colour picker or drop a slider mid-drag.
  if (box.contains(document.activeElement) && box.dataset.for === String(selected) && /^(color|range)$/.test(document.activeElement.type)) return;
  box.dataset.for = String(selected);
  box.replaceChildren();
  const colour = (label, value, fn) => el('label', { className: 'colour' }, el('input', { type: 'color', value, oninput: (e) => fn(e.target.value) }), label);
  const choice = (label, list, value, fn) => el('label', {}, label, el('select', { onchange: (e) => fn(e.target.value) }, ...list.map((o) => new Option(cap(o), o, false, o === value))));
  const row = (...k) => el('div', { className: 'row' }, ...k);
  if (selected === 'floor') {
    box.append(row(colour('Colour', room.floor.color, (v) => edit({ action: 'paint', floor_color: v }, 'floor'))), row(choice('Material', FLOORS, room.floor.material, (v) => edit({ action: 'paint', floor_material: v }))));
  } else if (WALLS.includes(selected)) {
    const w = selected;
    box.append(row(colour('This wall', room.walls[w], (v) => edit({ action: 'paint', [w]: v }, w))), row(colour('All walls', room.walls[w], (v) => edit({ action: 'paint', all_walls: v }, 'walls'))));
  } else if (it) {
    const set = (k, v, g) => edit({ action: 'update', id: it.id, [k]: v }, g && `${it.id}:${k}`);
    const size = (label, k, v) => el('label', {}, label, el('input', { type: 'number', step: 0.05, min: 0.05, max: 12, value: v, onchange: (e) => (e.target.value ? set(k, +e.target.value) : refresh()) }));
    if (it.type !== 'custom') box.append(row(colour('Main', it.color, (v) => set('color', v, true)), colour('Accent', it.accent, (v) => set('accent', v, true))), row(choice('Material', MATERIALS, it.material, (v) => set('material', v))));
    box.append(row(size('Width', 'width', it.w), size('Depth', 'depth', it.d), size('Height', 'height', it.h)));
    if (layerOf(it) !== 'wall') box.append(row(el('label', {}, 'Turn', el('input', { type: 'range', min: 0, max: 345, step: 15, value: it.rot, oninput: (e) => set('rotation', +e.target.value, true) }))));
    box.append(row(el('button', { textContent: 'Remove', onclick: () => edit({ action: 'remove', id: it.id }) })));
  } else box.append(el('p', { textContent: 'Click anything in the room to change it. Drag furniture to move it.', style: 'margin:8px 0 0;font-size:13px' }));
}
$('picker').onchange = (e) => select(e.target.value || null);

// ---- adding things by hand ----
function addByHand(type) {
  // Try the middle first, then a grid outwards, then turned sideways.
  const layer = CATALOG[type].layer, spots = [];
  if (layer === 'top') for (const s of room.items) if (CATALOG[s.type].surface) for (const k of [0, -0.3, 0.3]) {
    const a = (s.rot * Math.PI) / 180;
    spots.push([s.x + Math.cos(a) * s.w * k, s.z - Math.sin(a) * s.w * k, s.rot]);
  }
  if (layer !== 'top') for (const rotation of [0, 90]) for (let x = -room.w / 2; x <= room.w / 2; x += 0.25) for (let z = -room.d / 2; z <= room.d / 2; z += 0.25) spots.push([x, z, rotation]);
  if (layer !== 'top') spots.sort((a, b) => a[2] - b[2] || Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  if (busy) return toast('Wait for the designer to finish, or press Stop.');
  for (const [x, z, rotation] of spots) {
    try { const r = change(room, { action: 'add', type, x, z, rotation }); commit(r.room); select(r.id); return; } catch (e) { if (!(e instanceof RoomError)) throw e; }
  }
  toast(layer === 'top' ? 'That needs a free table or shelf to stand on.' : 'There is no free space for that.');
}
$('catalog').append(...Object.keys(CATALOG).filter((t) => t !== 'custom').map((t) => el('button', { textContent: cap(t), onclick: () => addByHand(t) })));

// ---- room size, doors and windows ----
const resize = (c, g) => { if (busy) return toast('Wait for the designer to finish, or press Stop.'); try { commit(reshape(room, c), g); } catch (e) { if (!(e instanceof RoomError)) throw e; toast(cap(e.message)); refresh(); } };
for (const [id, k] of [['roomW', 'w'], ['roomD', 'd'], ['roomH', 'h']]) $(id).onchange = (e) => (e.target.value ? resize({ [k]: +e.target.value }) : refresh());
function drawRoomPanel() {
  $('roomW').value = room.w; $('roomD').value = room.d; $('roomH').value = room.h;
  if ($('openings').contains(document.activeElement) && document.activeElement.type === 'range') return;
  $('openings').replaceChildren(...room.openings.map((o, i) => {
    const put = (more, g) => resize({ openings: room.openings.map((p, j) => (j === i ? { ...p, ...more } : p)) }, g);
    const len = o.wall === 'north' || o.wall === 'south' ? room.w : room.d, half = (len - o.w) / 2;
    return el('div', {},
      el('div', { className: 'row' }, el('label', {}, cap(o.kind), el('select', { onchange: (e) => put({ wall: e.target.value }) }, ...WALLS.map((w) => new Option(`${cap(w)} wall`, w, false, w === o.wall)))),
        el('label', {}, 'Width', el('input', { type: 'number', min: 0.4, max: len, step: 0.1, value: o.w, onchange: (e) => put({ w: +e.target.value || o.w }) })),
        el('button', { textContent: 'Remove', onclick: () => resize({ openings: room.openings.filter((_, j) => j !== i) }) })),
      el('label', {}, 'Position', el('input', { type: 'range', min: -half, max: half, step: 0.05, value: o.at, oninput: (e) => put({ at: +e.target.value }, o.id) })));
  }));
}
const addOpening = (kind, w) => {
  let n = 1;
  while (room.openings.some((o) => o.id === `${kind}_${n}`)) n++;
  resize({ openings: [...room.openings, { id: `${kind}_${n}`, kind, wall: 'north', at: 0, w }] });
};
$('addDoor').onclick = () => addOpening('door', 0.9);
$('addWindow').onclick = () => addOpening('window', 1.4);
$('samples').append(...Object.keys(SAMPLES).map((k) => el('button', { textContent: k, onclick: () => { if (busy) return toast('Wait for the designer to finish, or press Stop.'); talk.length = 0; commit(SAMPLES[k]()); } })));

// ---- toolbar ----
for (const b of document.querySelectorAll('[data-panel]')) b.onclick = () => {
  for (const o of document.querySelectorAll('[data-panel]')) {
    const open = o === b && $(o.dataset.panel).hidden;
    $(o.dataset.panel).hidden = !open;
    o.setAttribute('aria-expanded', open);
  }
  drawRoomPanel();
};
$('undo').onclick = () => step(past, future);
$('redo').onclick = () => step(future, past);
$('views').onclick = ({ target: { dataset: { v } } }) => {
  if (!v) return;
  for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.v === v);
  $('hint').textContent = v === 'walk' ? 'Drag to look around. W A S D to walk.' : '';
  view.setMode(v);
};
$('lights').onclick = ({ target: { dataset: { v } } }) => v && edit({ action: 'paint', light: v });
addEventListener('keydown', (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? step(future, past) : step(past, future); }
  const it = room.items.find((i) => i.id === selected);
  if (!it || e.metaKey || e.ctrlKey) return;
  const move = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
  if (move) { e.preventDefault(); edit({ action: 'update', id: it.id, x: it.x + move[0], z: it.z + move[1] }, `${it.id}:move`); }
  else if (e.key.toLowerCase() === 'r') edit({ action: 'update', id: it.id, rotation: it.rot + 15 }, `${it.id}:rotation`);
  else if (e.key === 'Delete' || e.key === 'Backspace') edit({ action: 'remove', id: it.id });
});

// ---- palette ----
function drawPalette() {
  $('chips').replaceChildren(...palette.map((c) => el('i', { style: `background:${c}` })));
  $('swatches').replaceChildren(...palette.map((c, i) => el('input', { type: 'color', value: c, ariaLabel: `Palette colour ${i + 1}`, oninput: (e) => { palette = palette.with(i, e.target.value); $('chips').children[i].style.background = e.target.value; } })));
}
$('presets').append(...Object.entries(PALETTES).map(([k, v]) => el('button', { textContent: k, onclick: () => { palette = v; drawPalette(); } })));
$('usePalette').onclick = () => {
  const extra = $('say').value.trim();
  $('say').value = '';
  $('palette').open = false;
  ask(`Redesign the whole room using this palette: ${palette.join(', ')}.${extra ? ` ${extra}` : ''}`, `Redesign the room with my palette.${extra ? ` ${extra}` : ''}`);
};

// ---- photos ----
const MAX_PHOTOS = 4, PHOTO_SIZE = 1280;
// Redrawing makes the upload small and drops hidden data such as where the photo was taken.
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error(`This browser cannot open ${file.name}. Save it as a JPEG and try again.`); });
  const k = Math.min(1, PHOTO_SIZE / Math.max(img.width, img.height));
  const c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
$('usePhotos').onclick = async () => {
  const files = [...$('photoFiles').files];
  if (busy) return toast('Wait for the designer to finish, or press Stop.');
  if (!files.length || files.length > MAX_PHOTOS) return toast(files.length ? `Choose up to ${MAX_PHOTOS} photos.` : 'Choose some photos first.');
  if (['knownW', 'knownD', 'knownH'].some((id) => !$(id).reportValidity())) return;
  const known = Object.fromEntries([['width', 'knownW'], ['length', 'knownD'], ['height', 'knownH']].filter(([, id]) => $(id).value).map(([k, id]) => [k, +$(id).value]));
  $('usePhotos').disabled = true;
  try {
    const photos = await Promise.all(files.map(shrink));
    $('photos').open = false;
    talk.length = 0;
    await ask('Build my room from my photos.', `Build my room from ${files.length === 1 ? 'this photo' : `these ${files.length} photos`}.`, { photos, known });
  } catch (e) { toast(e.message); }
  $('usePhotos').disabled = false;
};

// ---- the designer ----
const say = (cls, text = '') => { const p = el('p', { className: cls, textContent: text }); $('log').append(p); p.scrollIntoView({ block: 'end' }); return p; };
function showOptions(options, before) {
  const g = `options:${crypto.randomUUID()}`;
  const list = [...options, { title: 'As it was', why: '', room: before }];
  const wrap = el('div', {}, ...list.map((o) => el('button', {
    className: 'option', ariaPressed: 'false',
    onclick: (e) => {
      if (busy) return;
      for (const b of wrap.children) b.setAttribute('aria-pressed', b === e.currentTarget);
      commit(o.room, g);
    },
  }, o.title, el('small', { textContent: o.why }))));
  $('log').append(wrap);
  wrap.scrollIntoView({ block: 'end' });
  return wrap;
}
async function ask(message, shown = message, extra) {
  if (busy || !message.trim()) return;
  busy = new AbortController();
  const before = room;
  $('ideas').hidden = true;
  $('send').textContent = 'Stop';
  say('me', shown);
  const wait = say('busy', extra ? 'Studying your photos. This can take a minute…' : 'Looking at your room…');
  let line = null, reply = '', options = null, failed = false;
  refresh();
  try {
    const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: busy.signal, body: JSON.stringify({ room, message, selected, history: talk.slice(-16), ...extra }) });
    if (!res.ok) throw new Error(`The server refused the request (${res.status}).`);
    let buffer = '';
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop();
      for (const e of lines.map((l) => JSON.parse(l))) {
        if (e.t === 'text') { line ??= say(''); reply += e.d; line.textContent = reply.trimStart(); line.scrollIntoView({ block: 'end' }); }
        if (e.t === 'room') { room = e.room; wait.textContent = 'Working on it…'; refresh(); }
        if (e.t === 'options') { options = e.options; }
        if (e.t === 'error') { failed = true; say('err', e.m); }
      }
    }
  } catch (e) {
    failed = true;
    if (e.name !== 'AbortError') { room = before; say('err', e instanceof TypeError ? 'Lost the connection to the server. Your room is back as it was.' : e.message); }
    else say('busy', room === before ? 'Stopped.' : 'Stopped. Undo brings your old room back.');
  }
  wait.remove();
  busy = null;
  $('send').textContent = 'Send';
  if (room !== before) { const now = room; room = before; commit(now); }
  if (options && !failed) {
    const wrap = showOptions(options, room);
    wrap.children[0].click();
    reply += `\n[Showed options: ${options.map((o) => o.title).join('; ')}]`;
  }
  if (!failed) talk.push({ role: 'user', content: message }, { role: 'assistant', content: reply || '[Changed the room]' });
  refresh();
}
$('chat').onsubmit = (e) => {
  e.preventDefault();
  if (busy) return busy.abort();
  const text = $('say').value.trim();
  $('say').value = '';
  ask(text);
};
$('say').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) $('chat').requestSubmit(); } };
$('ideas').append(...IDEAS.map((t) => el('button', { textContent: t, onclick: () => ask(t) })));

drawPalette();
view.setRoom(room, { instant: true });
refresh();
