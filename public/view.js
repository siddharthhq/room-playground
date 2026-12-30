// Draws the room and reports clicks and drags. Holds no design state of its own.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATALOG, WALLS, WALL_ROT, baseY, layerOf, wallLength } from './room.js';
import { build, dispose, rng, woodGrain } from './furniture.js';

const WALL_T = 0.1;
const EYE = 1.6;
const MOODS = {
  day: { bg: '#dcd8cf', sun: '#fff1dc', sunI: 2.3, env: 0.45, sky: 0.6, lamp: 0 },
  evening: { bg: '#8d7567', sun: '#ffb988', sunI: 1.1, env: 0.2, sky: 0.3, lamp: 2.2 },
  night: { bg: '#171a24', sun: '#8fa6e0', sunI: 0.3, env: 0.09, sky: 0.12, lamp: 5 },
};
// shortcut: only the first 8 lamps light the room, because each one costs GPU time in every pixel; raise it if rooms need more.
const MAX_LAMPS = 8;

function floorTexture(kind) {
  const c = document.createElement('canvas'), n = (c.width = c.height = 1024), g = c.getContext('2d'), r = rng(21);
  g.fillStyle = '#f3ede4'; g.fillRect(0, 0, n, n);
  if (kind === 'wood') {
    const rows = 8, ph = n / rows;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 2; x++) {
      const px = x * n * 0.75 + (y * 0.37 * n) % (n * 0.75), v = 215 + r() * 40;
      g.fillStyle = `rgb(${v},${v - 6},${v - 14})`; g.fillRect(px, y * ph, n * 0.75, ph);
      g.save(); g.beginPath(); g.rect(px, y * ph, n * 0.75, ph); g.clip(); woodGrain(g, n * 0.75, ph, r, px, y * ph); g.restore();
      g.strokeStyle = 'rgba(50,30,15,.45)'; g.lineWidth = 2; g.strokeRect(px, y * ph, n * 0.75, ph);
    }
  } else if (kind === 'tile') {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = 238 + r() * 14; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect((x * n) / 2, (y * n) / 2, n / 2, n / 2); }
    g.strokeStyle = 'rgba(80,80,80,.4)'; g.lineWidth = 8;
    for (const k of [0, n / 2, n]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, n); g.moveTo(0, k); g.lineTo(n, k); g.stroke(); }
  } else for (let i = 0; i < (kind === 'carpet' ? 60000 : 9000); i++) {
    const s = kind === 'carpet' ? 3 : 2 + r() * 26;
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${kind === 'carpet' ? 0.12 : 0.018})`; g.fillRect(r() * n, r() * n, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  t.repeat.setScalar(kind === 'tile' ? 1 / 1.2 : 1 / 1.5); // ShapeGeometry UVs are in metres
  return t;
}

export function createView(host, { onSelect, onDrag, onDrop, locked }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // redrawn only when something changes, not on every camera move
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  host.append(renderer.domElement);
  const dom = renderer.domElement;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  const orbit = new OrbitControls(camera, dom);
  Object.assign(orbit, { enableDamping: true, dampingFactor: 0.12, minDistance: 1.2, maxDistance: 22, maxPolarAngle: Math.PI / 2 - 0.03 });

  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  const sky = new THREE.HemisphereLight('#ffffff', '#e2d6c6');
  const lamps = Array.from({ length: MAX_LAMPS }, () => new THREE.PointLight('#ffbe78', 0, 7, 1.8));
  scene.add(sun, sun.target, sky, ...lamps);

  let room, mode = 'overview', shellKey = '', selected = null, awake = 0;
  const shell = new THREE.Group(), wallGroups = {}, items = new Map(), floors = {};
  let ceiling;
  scene.add(shell);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry()), new THREE.LineBasicMaterial({ color: '#e4572e' }));
  outline.visible = false;
  scene.add(outline);
  const wake = (ms = 700) => { awake = Math.max(awake, performance.now() + ms); };

  function buildShell() {
    dispose(shell); shell.clear();
    const std = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...o });
    const trim = std('#fbf8f2', { roughness: 0.6 });
    const floorGeo = new THREE.ShapeGeometry(new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2((x * room.w) / 2, (y * room.d) / 2))));
    const kind = room.floor.material;
    const floor = new THREE.Mesh(floorGeo, std(room.floor.color, { map: (floors[kind] ??= floorTexture(kind)), roughness: { wood: 0.55, tile: 0.25, carpet: 1, concrete: 0.7 }[kind] }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.userData.pick = 'floor';
    const slab = new THREE.Mesh(new THREE.BoxGeometry(room.w + WALL_T * 2, 0.12, room.d + WALL_T * 2), std('#cfc6b8'));
    slab.position.y = -0.065;
    ceiling = new THREE.Mesh(new THREE.BoxGeometry(room.w + WALL_T * 2, 0.05, room.d + WALL_T * 2), std(room.ceiling));
    ceiling.position.y = room.h + 0.026;
    ceiling.castShadow = true;
    shell.add(floor, slab, ceiling);

    for (const wall of WALLS) {
      const len = wallLength(room, wall), g = (wallGroups[wall] = new THREE.Group()), rot = (WALL_ROT[wall] * Math.PI) / 180;
      // Local x runs along the wall; openings are stored along world x or z, so the sign flips on two walls.
      const sign = wall === 'north' || wall === 'east' ? 1 : -1;
      const ext = wall === 'north' || wall === 'south' ? WALL_T : 0;
      const shape = new THREE.Shape([[-len / 2 - ext, 0], [len / 2 + ext, 0], [len / 2 + ext, room.h], [-len / 2 - ext, room.h]].map((p) => new THREE.Vector2(...p)));
      const skirt = [[-len / 2, len / 2]];
      for (const o of room.openings.filter((q) => q.wall === wall)) {
        const x = o.at * sign, l = x - o.w / 2, r = x + o.w / 2, b = Math.max(o.sill, 0.001), t = o.sill + o.h;
        shape.holes.push(new THREE.Path([[l, b], [r, b], [r, t], [l, t]].map((p) => new THREE.Vector2(...p))));
        const bar = (w, h, d, bx, by, bz, m = trim) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(bx, by, bz); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
        const f = 0.055, D = WALL_T + 0.03, z = -WALL_T / 2;
        bar(f, o.h + f, D, l - f / 2, o.sill + (o.h + f) / 2, z); bar(f, o.h + f, D, r + f / 2, o.sill + (o.h + f) / 2, z); bar(o.w, f, D, x, t + f / 2, z);
        if (o.kind === 'window') {
          bar(o.w + 0.2, 0.035, WALL_T + 0.04, x, o.sill - 0.018, z);
          bar(0.03, o.h, 0.03, x, o.sill + o.h / 2, z); bar(o.w, 0.03, 0.03, x, o.sill + o.h * 0.68, z);
          const glass = bar(o.w, o.h, 0.008, x, o.sill + o.h / 2, z, new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }));
          glass.castShadow = false;
        } else {
          bar(o.w, o.h, 0.045, x, o.h / 2, z, std('#efe7d9', { roughness: 0.55 }));
          for (const [py, ph] of [[0.29, 0.36], [0.72, 0.4]]) bar(o.w * 0.7, o.h * ph, 0.012, x, o.h * py, z + 0.028, std('#e7ddcc', { roughness: 0.55 }));
          bar(0.11, 0.02, 0.05, r - 0.1, 1, z + 0.05, new THREE.MeshStandardMaterial({ color: '#b08d57', metalness: 0.9, roughness: 0.3 }));
          const s = skirt.find(([a, c]) => x > a && x < c);
          if (s) skirt.splice(skirt.indexOf(s), 1, [s[0], l - f], [r + f, s[1]]);
        }
      }
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: WALL_T, bevelEnabled: false }), std(room.walls[wall]));
      mesh.position.z = -WALL_T;
      mesh.receiveShadow = true;
      mesh.userData.pick = wall;
      g.add(mesh);
      g.userData.mesh = mesh;
      for (const [a, b] of skirt) if (b - a > 0.02) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.09, 0.015), trim);
        m.position.set((a + b) / 2, 0.045, 0.0075); m.receiveShadow = true; g.add(m);
      }
      g.rotation.y = rot;
      g.position.set(wall === 'west' ? -room.w / 2 : wall === 'east' ? room.w / 2 : 0, 0, wall === 'north' ? -room.d / 2 : wall === 'south' ? room.d / 2 : 0);
      shell.add(g);
    }
    const reach = Math.hypot(room.w, room.d) / 2 + 0.6;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 20 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  function setRoom(next, { instant } = {}) {
    const first = !room, resized = first || next.w !== room.w || next.d !== room.d || next.h !== room.h;
    room = next;
    const key = JSON.stringify([room.w, room.d, room.h, room.walls, room.floor, room.ceiling, room.openings]);
    if (key !== shellKey) { shellKey = key; buildShell(); }
    const mood = MOODS[room.light];
    scene.background.set(mood.bg);
    scene.environmentIntensity = mood.env;
    sun.color.set(mood.sun); sun.intensity = mood.sunI; 

    const live = new Set(room.items.map((i) => i.id));
    for (const [id, e] of items) if (!live.has(id)) { scene.remove(e.group); dispose(e.group); items.delete(id); }
    for (const it of room.items) {
      const { x, z, y, rot, name, ...shape } = it, k = JSON.stringify(shape);
      let e = items.get(it.id);
      if (!e || e.key !== k) {
        const group = build(it);
        group.userData.pick = it.id;
        if (e) { group.position.copy(e.group.position); group.rotation.copy(e.group.rotation); scene.remove(e.group); dispose(e.group); }
        else if (!instant) group.scale.setScalar(0.01);
        scene.add(group);
        const fresh = !e;
        e = { group, key: k, fresh };
        items.set(it.id, e);
      }
      e.pos = new THREE.Vector3(it.x, baseY(room, it), it.z);
      e.rot = (it.rot * Math.PI) / 180;
      e.wall = layerOf(it) === 'wall' ? WALLS.find((w) => WALL_ROT[w] === it.rot) : null;
      if (e.fresh || instant) { e.group.position.copy(e.pos); e.group.rotation.y = e.rot; e.fresh = false; }
      e.group.traverse((o) => { if (o.userData.glow) o.material.emissiveIntensity = mood.lamp ? 0.9 : 0.05; });
    }
    const lit = room.items.filter((i) => CATALOG[i.type].lamp || i.parts?.some((p) => p.material === 'glow'));
    lamps.forEach((l, i) => {
      const it = lit[i], neon = it && (it.type === 'neon_sign' || it.type === 'custom');
      l.visible = mood.lamp > 0; // unlit lamps still cost GPU time
      l.intensity = it ? mood.lamp * (neon ? 0.6 : 1) : 0;
      if (!it) return;
      const a = (it.rot * Math.PI) / 180, out = neon ? it.d / 2 + 0.25 : 0;
      l.position.set(it.x + Math.sin(a) * out, baseY(room, it) + (items.get(it.id).group.userData.lampY ?? it.h * 0.6), it.z + Math.cos(a) * out);
      l.color.set(neon ? (it.parts?.find((p) => p.material === 'glow')?.color ?? it.color) : '#ffbe78');
    });
    if (resized) setMode(mode);
    renderer.shadowMap.needsUpdate = true;
    wake(1200);
  }

  function setMode(m) {
    mode = m;
    renderer.shadowMap.needsUpdate = true;
    const walk = m === 'walk', size = Math.max(room.w, room.d);
    orbit.enabled = !walk;
    // From outside, light the two walls you see. From inside, shine through the first window.
    const win = walk && room.openings.find((o) => o.kind === 'window'), a = win && (WALL_ROT[win.wall] * Math.PI) / 180;
    if (win) sun.position.set(-Math.sin(a) * 7 + Math.cos(a) * 2, 5.5, -Math.cos(a) * 7 - Math.sin(a) * 2);
    else sun.position.set(3.6, 6.5, 4.6);
    camera.fov = walk ? 68 : 38;
    camera.updateProjectionMatrix();
    if (walk) { camera.position.set(room.w * 0.36, EYE, room.d * 0.36); camera.rotation.set(-0.12, 0.72, 0, 'YXZ'); }
    else {
      // Narrow canvases need the camera further back to fit the same width.
      const k = size * Math.max(1, 1.25 / camera.aspect);
      orbit.target.set(0, m === 'top' ? 0 : 0.55, 0);
      camera.position.set(...(m === 'top' ? [0, k * 2.1, 0.01] : [k * 0.92, k * 1.12, k * 1.32]));
      orbit.update();
    }
    wake();
  }

  function select(id) { selected = id; wake(); }

  // ---- pointer: click picks, drag moves the item, drag on nothing turns the camera ----
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3();
  const aim = (e) => {
    const r = dom.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  };
  const pick = (e) => {
    aim(e);
    const roots = [...[...items.values()].map((i) => i.group), ...shell.children].filter((o) => o.visible && o !== ceiling);
    const h = ray.intersectObjects(roots, true)[0];
    for (let o = h?.object; o; o = o.parent) if (o.userData.pick) return { id: o.userData.pick, point: h.point };
    return null;
  };
  let down = null;
  dom.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const p = pick(e), it = p && room.items.find((i) => i.id === p.id);
    down = { p, sx: e.clientX, sy: e.clientY, moved: false, it: !locked() && it, look: camera.rotation.clone() };
    if (down.it) {
      const wallItem = layerOf(it) === 'wall';
      if (wallItem) { const a = (it.rot * Math.PI) / 180; plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), p.point); }
      else plane.set(new THREE.Vector3(0, 1, 0), -p.point.y);
      down.wallItem = wallItem;
      down.off = [it.x - p.point.x, it.y - p.point.y, it.z - p.point.z];
      orbit.enabled = false;
    }
    dom.setPointerCapture(e.pointerId);
  }, true);
  dom.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (!down.moved && Math.hypot(e.clientX - down.sx, e.clientY - down.sy) < 5) return;
    down.moved = true;
    if (down.it) {
      aim(e);
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const c = { id: down.it.id, x: hit.x + down.off[0], z: hit.z + down.off[2] };
      if (down.wallItem) c.y = hit.y + down.off[1];
      onDrag(c);
    } else if (mode === 'walk') {
      camera.rotation.set(THREE.MathUtils.clamp(down.look.x + (e.clientY - down.sy) * 0.004, -1.3, 1.3), down.look.y + (e.clientX - down.sx) * 0.004, 0, 'YXZ');
    }
    wake();
  });
  const release = (e) => {
    if (!down) return;
    const { moved, it, p } = down;
    down = null;
    orbit.enabled = mode !== 'walk';
    if (it && moved) onDrop(it.id);
    else if (!moved && e.type === 'pointerup') onSelect(p?.id ?? null);
  };
  dom.addEventListener('pointerup', release);
  dom.addEventListener('pointercancel', release);
  orbit.addEventListener('change', () => wake());

  const keys = new Set();
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  addEventListener('keydown', (e) => { if (mode === 'walk' && !typing() && /^Key[WASD]$/.test(e.code) && !e.metaKey && !e.ctrlKey) { keys.add(e.code); wake(); } });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    const was = camera.aspect;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (room && Math.abs(was - camera.aspect) > 0.3) setMode(mode);
    wake();
  }).observe(host);

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!room || (now > awake && !keys.size)) return;
    if (orbit.enabled) orbit.update();
    if (mode === 'walk' && keys.size) {
      const f = (keys.has('KeyW') - keys.has('KeyS')) * dt * 1.8, s = (keys.has('KeyD') - keys.has('KeyA')) * dt * 1.8, a = camera.rotation.y;
      camera.position.x = THREE.MathUtils.clamp(camera.position.x - Math.sin(a) * f + Math.cos(a) * s, -room.w / 2 + 0.25, room.w / 2 - 0.25);
      camera.position.z = THREE.MathUtils.clamp(camera.position.z - Math.cos(a) * f - Math.sin(a) * s, -room.d / 2 + 0.25, room.d / 2 - 0.25);
    }
    const walk = mode === 'walk', c = camera.position;
    const shown = { north: c.z > -room.d / 2, south: c.z < room.d / 2, west: c.x > -room.w / 2, east: c.x < room.w / 2 };
    ceiling.visible = walk;
    sky.intensity = MOODS[room.light].sky * (walk ? 2.2 : 1);
    for (const w of WALLS) { wallGroups[w].visible = walk || (mode !== 'top' && shown[w]); wallGroups[w].userData.mesh.castShadow = walk; }
    const ease = 1 - Math.exp(-dt * 12);
    let moving = false;
    for (const [id, e] of items) {
      e.group.visible = e.wall ? wallGroups[e.wall].visible : walk || layerOf(room.items.find((i) => i.id === id)) !== 'ceiling' || mode !== 'top';
      e.group.position.lerp(e.pos, ease);
      e.group.rotation.y += Math.atan2(Math.sin(e.rot - e.group.rotation.y), Math.cos(e.rot - e.group.rotation.y)) * ease;
      e.group.scale.lerp(new THREE.Vector3(1, 1, 1), ease);
      moving ||= e.group.scale.x < 0.999 || e.group.position.distanceToSquared(e.pos) > 1e-6 || Math.abs(Math.sin((e.rot - e.group.rotation.y) / 2)) > 1e-3;
    }
    if (moving) { wake(); renderer.shadowMap.needsUpdate = true; }
    const sel = items.get(selected);
    outline.visible = !!sel?.group.visible;
    if (sel) {
      const it = room.items.find((i) => i.id === selected);
      outline.scale.set(it.w + 0.04, it.h + 0.04, it.d + 0.04);
      outline.position.copy(sel.group.position).y += it.h / 2;
      outline.rotation.y = sel.group.rotation.y;
    }
    renderer.render(scene, camera);
  });

  return { setRoom, setMode, select };
}
