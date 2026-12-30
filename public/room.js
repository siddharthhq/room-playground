// The room as plain data, plus the only code allowed to change it. Runs in the browser and on the server.
// Metres. Origin is the room centre: +x east, +z south. Rotation 0 faces south, 90 faces east.

export const WALLS = ['north', 'east', 'south', 'west'];
export const MATERIALS = ['fabric', 'velvet', 'leather', 'wood', 'metal', 'glass', 'marble', 'stone', 'plastic', 'glow'];
export const FLOORS = ['wood', 'tile', 'carpet', 'concrete'];
export const LIGHTS = ['day', 'evening', 'night'];
export const PLACEMENTS = ['floor', 'rug', 'top', 'wall', 'ceiling'];
export const SHAPES = ['box', 'cylinder', 'cone', 'sphere'];

const def = (layer, size, color, accent, material, extra) => ({ layer, size, color, accent, material, ...extra });
// size is [width, depth, height]; "top" items stand on another item; y is the centre height of wall items.
export const CATALOG = {
  sofa: def('floor', [2.1, 0.92, 0.8], '#8a9a86', '#c98f5f', 'fabric'),
  armchair: def('floor', [0.82, 0.85, 0.82], '#c98f5f', '#5b4030', 'fabric'),
  pouf: def('floor', [0.5, 0.5, 0.4], '#d9c7a8', '#8a6b4d', 'fabric'),
  chair: def('floor', [0.46, 0.5, 0.84], '#b98a5a', '#e8dfd0', 'wood', { tucks: true }),
  office_chair: def('floor', [0.62, 0.62, 1.0], '#3a3f45', '#22262a', 'fabric', { tucks: true }),
  coffee_table: def('floor', [1.1, 0.6, 0.4], '#a8774a', '#3a2c22', 'wood', { surface: true }),
  side_table: def('floor', [0.45, 0.45, 0.52], '#a8774a', '#3a2c22', 'wood', { surface: true }),
  dining_table: def('floor', [1.6, 0.9, 0.75], '#a8774a', '#6e4a2c', 'wood', { surface: true, tuckedUnder: true }),
  desk: def('floor', [1.4, 0.65, 0.75], '#b98a5a', '#2d2d2d', 'wood', { surface: true, tuckedUnder: true }),
  bed: def('floor', [1.6, 2.1, 1.0], '#a8774a', '#eee6d8', 'wood'),
  nightstand: def('floor', [0.45, 0.4, 0.5], '#a8774a', '#d8b36a', 'wood', { surface: true }),
  wardrobe: def('floor', [1.5, 0.6, 2.1], '#e6ddcd', '#b08d57', 'wood'),
  dresser: def('floor', [1.2, 0.45, 0.8], '#a8774a', '#d8b36a', 'wood', { surface: true }),
  bookshelf: def('floor', [0.9, 0.32, 1.9], '#a8774a', '#7d8f7a', 'wood', { surface: true }),
  tv_stand: def('floor', [1.7, 0.42, 0.48], '#8b5e3c', '#2d2d2d', 'wood', { surface: true }),
  floor_lamp: def('floor', [0.42, 0.42, 1.55], '#f2e3c6', '#2d2d2d', 'fabric', { lamp: true }),
  plant: def('floor', [0.65, 0.65, 1.35], '#4f7a4c', '#c9b79c', 'plastic'),
  rug: def('rug', [2.6, 1.8, 0.02], '#e2d5bd', '#b9785a', 'fabric'),
  tv: def('top', [1.2, 0.12, 0.72], '#15171a', '#33383f', 'plastic'),
  table_lamp: def('top', [0.28, 0.28, 0.45], '#f2e3c6', '#b08d57', 'fabric', { lamp: true }),
  vase: def('top', [0.2, 0.2, 0.42], '#c4694a', '#6f8f5f', 'marble'),
  books: def('top', [0.26, 0.19, 0.12], '#7d8f7a', '#c98f5f', 'fabric'),
  wall_tv: def('wall', [1.3, 0.06, 0.75], '#15171a', '#33383f', 'plastic', { y: 1.35 }),
  wall_art: def('wall', [0.8, 0.04, 1.0], '#d98d62', '#33495a', 'wood', { y: 1.6 }),
  mirror: def('wall', [0.7, 0.04, 1.1], '#b08d57', '#dfe9ec', 'metal', { y: 1.5 }),
  wall_shelf: def('wall', [0.9, 0.22, 0.3], '#a8774a', '#7d8f7a', 'wood', { y: 1.6 }),
  curtains: def('wall', [2.2, 0.12, 2.4], '#e9dfcd', '#b08d57', 'fabric', { y: 1.25 }),
  neon_sign: def('wall', [0.9, 0.05, 0.5], '#ff3fa4', '#35e0ff', 'glow', { y: 1.7, lamp: true }),
  pendant_lamp: def('ceiling', [0.5, 0.5, 0.9], '#f2e3c6', '#2d2d2d', 'fabric', { lamp: true }),
  custom: def('floor', [0.6, 0.6, 0.6], '#b98a5a', '#2d2d2d', 'wood', { surface: true }),
};

const MAX_ITEMS = 80;
const MAX_PARTS = 40;
const EPS = 0.015;
const DOOR_CLEARANCE = 0.75;

export class RoomError extends Error {}
const fail = (m) => { throw new RoomError(m); };

const num = (v, name, min, max) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${name} must be a number`);
  return Math.round(Math.min(max, Math.max(min, v)) * 1000) / 1000;
};
const hex = (v, name) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fail(`${name} must be a hex colour like #a1b2c3`));
const oneOf = (v, list, name) => (list.includes(v) ? v : fail(`${name} must be one of: ${list.join(', ')}`));

export const layerOf = (it) => (it.type === 'custom' && it.placement) || CATALOG[it.type].layer;
export const labelOf = (it) => it.name || it.type.replaceAll('_', ' ');
export const wallLength = (room, wall) => (wall === 'north' || wall === 'south' ? room.w : room.d);
export const WALL_ROT = { north: 0, east: 270, south: 180, west: 90 };

export function nearestWall(room, x, z) {
  const dist = { north: z + room.d / 2, south: room.d / 2 - z, west: x + room.w / 2, east: room.w / 2 - x };
  return WALLS.reduce((a, b) => (dist[b] < dist[a] ? b : a));
}

export function corners(it, grow = 0) {
  const a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const w = it.w / 2 + grow, d = it.d / 2 + grow;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => [it.x + x * c + z * s, it.z - x * s + z * c]);
}

export function bounds(it) {
  const p = corners(it), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

// Separating-axis test for two rotated rectangles.
function overlap(a, b) {
  const pa = corners(a, -EPS), pb = corners(b, -EPS);
  for (const [p, q] of [[pa[0], pa[1]], [pa[1], pa[2]], [pb[0], pb[1]], [pb[1], pb[2]]]) {
    const nx = q[1] - p[1], nz = p[0] - q[0];
    const span = (pts) => pts.map(([x, z]) => x * nx + z * nz);
    const sa = span(pa), sb = span(pb);
    if (Math.max(...sa) <= Math.min(...sb) || Math.max(...sb) <= Math.min(...sa)) return false;
  }
  return true;
}

function contains(it, x, z) {
  const a = (it.rot * Math.PI) / 180, dx = x - it.x, dz = z - it.z;
  return Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= it.w / 2 + EPS
    && Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= it.d / 2 + EPS;
}

export const supportOf = (room, it) =>
  room.items.find((o) => o.id !== it.id && layerOf(o) === 'floor' && CATALOG[o.type].surface && contains(o, it.x, it.z));

// Height of the item's lowest point.
export function baseY(room, it) {
  switch (layerOf(it)) {
    case 'wall': return it.y - it.h / 2;
    case 'ceiling': return room.h - it.h;
    case 'top': return supportOf(room, it)?.h ?? 0;
    default: return 0;
  }
}

export function openingRect(room, o) {
  const rot = WALL_ROT[o.wall];
  const along = o.at;
  const [x, z] = { north: [along, -room.d / 2], south: [along, room.d / 2], west: [-room.w / 2, along], east: [room.w / 2, along] }[o.wall];
  return { x, z, rot, w: o.w };
}

// Every rule the room currently breaks, as key -> message. Keys are stable so old problems can be told from new ones.
export function problems(room) {
  const out = new Map();
  const where = (it) => {
    const b = bounds(it);
    return `${it.id} (x ${b.x0.toFixed(2)} to ${b.x1.toFixed(2)}, z ${b.z0.toFixed(2)} to ${b.z1.toFixed(2)})`;
  };
  const doors = room.openings.filter((o) => o.kind === 'door').map((o) => {
    const r = openingRect(room, o), a = (r.rot * Math.PI) / 180;
    return { id: o.id, x: r.x + (Math.sin(a) * DOOR_CLEARANCE) / 2, z: r.z + (Math.cos(a) * DOOR_CLEARANCE) / 2, rot: r.rot, w: o.w, d: DOOR_CLEARANCE };
  });

  room.items.forEach((a, i) => {
    const la = layerOf(a), b = bounds(a);
    if (b.x1 - b.x0 > room.w + EPS || b.z1 - b.z0 > room.d + EPS || a.h > room.h + EPS) out.set(`big:${a.id}`, `${a.id} is too big for the room`);
    if (la === 'top' && !supportOf(room, a)) out.set(`float:${a.id}`, `${a.id} needs a table, shelf or cabinet under its centre`);
    if (la === 'floor') for (const door of doors) if (overlap(a, door)) out.set(`door:${a.id}:${door.id}`, `${where(a)} blocks ${where(door)}`);
    if (la === 'wall') {
      const wall = nearestWall(room, a.x, a.z), at = wallLength(room, wall) === room.w && (wall === 'north' || wall === 'south') ? a.x : a.z;
      for (const o of room.openings) {
        if (o.wall !== wall || (o.kind === 'window' && a.type === 'curtains')) continue;
        if (Math.abs(at - o.at) < (a.w + o.w) / 2 - EPS && a.y - a.h / 2 < o.sill + o.h - EPS && a.y + a.h / 2 > o.sill + EPS)
          out.set(`open:${a.id}:${o.id}`, `${a.id} covers ${o.id} on the ${wall} wall`);
      }
    }
    for (const c of room.items.slice(i + 1)) {
      const lc = layerOf(c), pair = [la, lc].sort().join();
      if (!['floor,floor', 'top,top', 'wall,wall', 'floor,wall'].includes(pair) || !overlap(a, c)) continue;
      const ca = CATALOG[a.type], cc = CATALOG[c.type];
      if ((ca.tucks && cc.tuckedUnder) || (cc.tucks && ca.tuckedUnder)) continue;
      if (pair === 'floor,wall' && (a.type === 'curtains' || c.type === 'curtains')) continue;
      const ya = baseY(room, a), yc = baseY(room, c);
      if (ya >= yc + c.h - EPS || yc >= ya + a.h - EPS) continue;
      out.set(`hit:${[a.id, c.id].sort().join(':')}`, `${where(a)} overlaps ${where(c)}`);
    }
  });
  return out;
}

// Wall items snap to a wall, and so does furniture when a wall is given; everything else is nudged back inside the room.
function fit(room, it, wall) {
  if (layerOf(it) === 'wall') {
    const side = wall ?? nearestWall(room, it.x, it.z), half = Math.max(0, wallLength(room, side) / 2 - it.w / 2);
    const along = side === 'north' || side === 'south' ? 'x' : 'z', out = along === 'x' ? 'z' : 'x';
    it[along] = Math.min(half, Math.max(-half, it[along]));
    it[out] = ((out === 'z' ? room.d : room.w) / 2 - it.d / 2) * (side === 'north' || side === 'west' ? -1 : 1);
    it.rot = WALL_ROT[side];
    it.y = Math.max(it.h / 2, Math.min(room.h - it.h / 2, it.y));
  } else {
    if (wall && layerOf(it) === 'floor') {
      it.rot = WALL_ROT[wall];
      if (wall === 'north' || wall === 'south') it.z = (room.d - it.d) / 2 * (wall === 'north' ? -1 : 1);
      else it.x = (room.w - it.d) / 2 * (wall === 'west' ? -1 : 1);
    }
    const b = bounds(it), hw = room.w / 2, hd = room.d / 2;
    if (b.x0 < -hw) it.x += -hw - b.x0; else if (b.x1 > hw) it.x -= b.x1 - hw;
    if (b.z0 < -hd) it.z += -hd - b.z0; else if (b.z1 > hd) it.z -= b.z1 - hd;
  }
}

function setFields(room, it, c) {
  if (c.x !== undefined) it.x = num(c.x, 'x', -room.w, room.w);
  if (c.z !== undefined) it.z = num(c.z, 'z', -room.d, room.d);
  if (c.y !== undefined) it.y = num(c.y, 'y', 0, room.h);
  if (c.rotation !== undefined) it.rot = ((num(c.rotation, 'rotation', -3600, 3600) % 360) + 360) % 360;
  if (c.width !== undefined) it.w = num(c.width, 'width', 0.05, 12);
  if (c.depth !== undefined) it.d = num(c.depth, 'depth', 0.02, 12);
  if (c.height !== undefined) it.h = num(c.height, 'height', 0.01, 5);
  if (c.color !== undefined) it.color = hex(c.color, 'color');
  if (c.accent !== undefined) it.accent = hex(c.accent, 'accent');
  if (c.material !== undefined) it.material = oneOf(c.material, MATERIALS, 'material');
  if (c.name !== undefined) it.name = String(c.name).slice(0, 40);
  if (it.type === 'custom') {
    if (c.placement !== undefined) it.placement = oneOf(c.placement, PLACEMENTS, 'placement');
    if (c.parts !== undefined) {
      if (!Array.isArray(c.parts) || !c.parts.length || c.parts.length > MAX_PARTS) fail(`parts must list 1 to ${MAX_PARTS} shapes`);
      it.parts = c.parts.map((p) => ({
        shape: oneOf(p?.shape, SHAPES, 'part shape'),
        x: num(p.x, 'part x', 0, 1), y: num(p.y, 'part y', 0, 1), z: num(p.z, 'part z', 0, 1),
        w: num(p.w, 'part w', 0.005, 1), h: num(p.h, 'part h', 0.005, 1), d: num(p.d, 'part d', 0.005, 1),
        color: hex(p.color, 'part color'), material: oneOf(p.material ?? it.material, MATERIALS, 'part material'),
      }));
    }
    if (!it.parts) fail('a custom item needs parts');
  }
}

const find = (room, id) => room.items.find((i) => i.id === id) ?? fail(`no item with id "${id}". Items: ${room.items.map((i) => i.id).join(', ') || 'none'}`);
const restingOn = (room, it) => room.items.filter((o) => layerOf(o) === 'top' && supportOf(room, o)?.id === it.id);

function readOpenings(list) {
  if (!Array.isArray(list) || list.length > 12) fail('openings must list at most 12 doors and windows');
  const count = { door: 0, window: 0 };
  const out = list.map((o) => {
    const kind = oneOf(o?.kind, ['door', 'window'], 'opening kind');
    return { id: `${kind}_${++count[kind]}`, kind, wall: oneOf(o.wall, WALLS, 'opening wall'), at: num(o.centre_along_wall, 'centre_along_wall', -6, 6), w: num(o.width, 'opening width', 0.4, 12) };
  });
  out.forEach((a, i) => out.slice(i + 1).forEach((b) => {
    if (a.wall === b.wall && Math.abs(a.at - b.at) < (a.w + b.w) / 2 - EPS) fail(`${a.id} and ${b.id} overlap on the ${a.wall} wall`);
  }));
  return out;
}

// Returns { room, id } with a new room, or throws RoomError and leaves the original untouched.
export function change(prev, c) {
  const room = structuredClone(prev);
  let id = c.id;
  if (c.action === 'add') {
    const base = Object.hasOwn(CATALOG, c.type) ? CATALOG[c.type] : fail(`type must be one of: ${Object.keys(CATALOG).join(', ')}`);
    if (room.items.length >= MAX_ITEMS) fail(`the room already has ${MAX_ITEMS} items`);
    let n = 1;
    while (room.items.some((i) => i.id === `${c.type}_${n}`)) n++;
    id = `${c.type}_${n}`;
    const it = { id, type: c.type, x: 0, z: 0, rot: 0, w: base.size[0], d: base.size[1], h: base.size[2], color: base.color, accent: base.accent, material: base.material, y: base.y ?? 1.5 };
    setFields(room, it, c);
    fit(room, it, c.wall && oneOf(c.wall, WALLS, 'wall'));
    room.items.push(it);
  } else if (c.action === 'update') {
    const it = find(room, id), riders = restingOn(room, it), old = { ...it };
    setFields(room, it, c);
    fit(room, it, c.wall && oneOf(c.wall, WALLS, 'wall'));
    const a = ((it.rot - old.rot) * Math.PI) / 180;
    for (const r of riders) {
      const dx = r.x - old.x, dz = r.z - old.z;
      r.x = it.x + dx * Math.cos(a) + dz * Math.sin(a);
      r.z = it.z - dx * Math.sin(a) + dz * Math.cos(a);
      r.rot = (r.rot + it.rot - old.rot + 360) % 360;
    }
  } else if (c.action === 'remove') {
    const it = find(room, id), gone = new Set([id, ...restingOn(room, it).map((r) => r.id)]);
    room.items = room.items.filter((i) => !gone.has(i.id));
  } else if (c.action === 'paint') {
    if (c.all_walls !== undefined) for (const w of WALLS) room.walls[w] = hex(c.all_walls, 'all_walls');
    for (const w of WALLS) if (c[w] !== undefined) room.walls[w] = hex(c[w], w);
    if (c.floor_color !== undefined) room.floor.color = hex(c.floor_color, 'floor_color');
    if (c.floor_material !== undefined) room.floor.material = oneOf(c.floor_material, FLOORS, 'floor_material');
    if (c.ceiling !== undefined) room.ceiling = hex(c.ceiling, 'ceiling');
    if (c.light !== undefined) room.light = oneOf(c.light, LIGHTS, 'light');
  } else if (c.action === 'shape') {
    // Allowed even when furniture ends up in the way: the caller checks problems() and sorts it out.
    return { room: reshape(prev, { w: c.width, d: c.length, h: c.height, openings: c.openings && readOpenings(c.openings) }) };
  } else fail(`unknown action "${c.action}"`);

  const before = problems(prev);
  const fresh = [...problems(room)].filter(([k]) => !before.has(k)).map(([, m]) => m);
  if (fresh.length) fail(fresh.join('; '));
  return { room, id };
}

// Changing the shell never fails: openings and furniture are pushed back inside.
export function reshape(prev, { w, d, h, openings }) {
  const room = structuredClone(prev);
  room.w = num(w ?? room.w, 'width', 1.5, 12);
  room.d = num(d ?? room.d, 'length', 1.5, 12);
  room.h = num(h ?? room.h, 'height', 2, 5);
  room.openings = (openings ?? room.openings).map((o) => {
    const door = o.kind === 'door', len = wallLength(room, o.wall);
    const ow = num(o.w, 'opening width', 0.4, len), half = (len - ow) / 2;
    const sill = door ? 0 : 0.85;
    return { id: o.id, kind: o.kind, wall: o.wall, w: ow, at: num(o.at, 'opening position', -half, half), sill, h: Math.min(door ? 2.05 : 1.3, room.h - sill - 0.1) };
  });
  const tops = room.items.filter((i) => layerOf(i) === 'top').map((i) => [i, supportOf(prev, i)?.id]);
  // Furniture standing against a wall stays against it.
  for (const it of room.items) if (layerOf(it) === 'floor') {
    const b = bounds(it), near = (gap) => gap < 0.15, dx = (room.w - prev.w) / 2, dz = (room.d - prev.d) / 2;
    if (near(b.x0 + prev.w / 2)) it.x -= dx; else if (near(prev.w / 2 - b.x1)) it.x += dx;
    if (near(b.z0 + prev.d / 2)) it.z -= dz; else if (near(prev.d / 2 - b.z1)) it.z += dz;
  }
  for (const it of room.items) if (layerOf(it) !== 'top') fit(room, it, layerOf(it) === 'wall' ? nearestWall(prev, it.x, it.z) : undefined);
  for (const [it, id] of tops) {
    const was = prev.items.find((i) => i.id === id), now = room.items.find((i) => i.id === id);
    if (was) { it.x += now.x - was.x; it.z += now.z - was.z; }
  }
  return room;
}

const shell = (w, d, openings, walls, floor) => reshape({
  w, d, h: 2.6, openings: [], items: [], ceiling: '#f7f4ee', light: 'day',
  walls: Object.fromEntries(WALLS.map((k) => [k, walls])), floor,
}, { openings });
const door = (wall, at) => ({ id: 'door_1', kind: 'door', wall, at, w: 0.9 });
const win = (n, wall, at, w) => ({ id: `window_${n}`, kind: 'window', wall, at, w });
const furnish = (room, list) => list.reduce((r, [type, x, z, rotation, more]) => change(r, { action: 'add', type, x, z, rotation, ...more }).room, room);

export const SAMPLES = {
  'Living room': () => furnish(
    shell(5.2, 4.2, [door('south', 1.8), win(1, 'west', -0.2, 1.7), win(2, 'north', 1.5, 1.2)], '#ece4d6', { material: 'wood', color: '#c39a6b' }), [
      ['rug', -0.3, 0.1, 0, { width: 3, depth: 2.1 }],
      ['sofa', -0.4, -1.55, 0],
      ['coffee_table', -0.4, -0.1, 0],
      ['armchair', -1.85, 0.35, 70],
      ['tv_stand', -0.5, 1.85, 180],
      ['tv', -0.5, 1.85, 180],
      ['floor_lamp', -1.95, -1.75, 0],
      ['plant', 2.15, -1.7, 0],
      ['bookshelf', 2.4, 0, 270],
      ['wall_art', -0.4, -2.1, 0, { width: 1.1, height: 0.75, y: 1.65 }],
      ['vase', -0.7, -0.1, 0],
      ['books', -0.1, -0.05, 20],
    ]),
  Bedroom: () => furnish(
    shell(4.2, 3.8, [door('south', -1.4), win(1, 'east', 0.2, 1.6)], '#dfe3da', { material: 'wood', color: '#b98c60' }), [
      ['rug', 0, 0.1, 0, { width: 2.8, depth: 2 }],
      ['bed', 0, -0.8, 0, { accent: '#f3ece0' }],
      ['nightstand', -1.1, -1.65, 0],
      ['nightstand', 1.1, -1.65, 0],
      ['table_lamp', -1.1, -1.65, 0],
      ['table_lamp', 1.1, -1.65, 0],
      ['wardrobe', -1.8, 0.1, 90, { width: 1.3 }],
      ['plant', 1.7, 1.5, 0],
      ['dresser', 0.6, 1.65, 180],
      ['mirror', 0.6, 1.9, 180],
    ]),
  'Empty room': () => shell(4.5, 4, [door('south', 1.4), win(1, 'west', 0, 1.6)], '#efeae0', { material: 'wood', color: '#c39a6b' }),
};
