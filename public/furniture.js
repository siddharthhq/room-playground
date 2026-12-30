// Turns an item's data into a 3D object. Local space: origin at floor centre, front faces +z, sizes in metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Seeded, so textures and plants look the same after every rebuild.
export const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

export function woodGrain(g, w, h, rand, x0 = 0, y0 = 0) {
  for (let i = 0; i < h / 3; i++) {
    const y = y0 + rand() * h;
    g.strokeStyle = `rgba(${rand() < 0.6 ? '70,40,15' : '255,245,225'},${0.03 + rand() * 0.09})`;
    g.lineWidth = 0.5 + rand() * 1.8;
    g.beginPath();
    g.moveTo(x0, y);
    g.bezierCurveTo(x0 + w * 0.3, y + rand() * 8 - 4, x0 + w * 0.6, y + rand() * 8 - 4, x0 + w, y);
    g.stroke();
  }
}

const TEX = {
  wood: canvasTexture(512, (g, n) => { g.fillStyle = '#f4ece2'; g.fillRect(0, 0, n, n); woodGrain(g, n, n, rng(7)); }),
  weave: canvasTexture(128, (g, n) => {
    const r = rng(3);
    for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
      const v = 175 + ((x + y) % 4 ? 0 : 45) + r() * 35;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 2, 2);
    }
  }),
  marble: canvasTexture(512, (g, n) => {
    const r = rng(11);
    g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(90,95,105,${0.05 + r() * 0.16})`; g.lineWidth = 0.6 + r() * 3;
      let x = r() * n, y = r() * n; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) g.lineTo((x += r() * 90 - 25), (y += r() * 90 - 25));
      g.stroke();
    }
  }),
};
for (const k of ['wood', 'marble']) TEX[k].colorSpace = THREE.SRGBColorSpace;
TEX.weave.repeat.set(5, 5);

export function material(kind, color) {
  const std = (o) => new THREE.MeshStandardMaterial({ color, ...o });
  switch (kind) {
    case 'fabric': return std({ roughness: 0.95, bumpMap: TEX.weave, bumpScale: 0.6 });
    case 'velvet': return new THREE.MeshPhysicalMaterial({ color, roughness: 0.75, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.5) });
    case 'leather': return std({ roughness: 0.42 });
    case 'metal': return std({ roughness: 0.28, metalness: 0.95 });
    case 'glass': return new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false });
    case 'marble': return std({ roughness: 0.25, map: TEX.marble });
    case 'stone': return std({ roughness: 0.95, map: TEX.marble, bumpMap: TEX.marble, bumpScale: 3 });
    case 'plastic': return std({ roughness: 0.55 });
    case 'glow': return std({ emissive: color, emissiveIntensity: 1.6, roughness: 0.5 });
    default: return std({ roughness: 0.6, map: TEX.wood });
  }
}

export function build(it) {
  const g = new THREE.Group(), { w, d, h } = it;
  const main = material(it.material, it.color), acc = (kind = 'fabric') => material(kind, it.accent);
  const put = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = !mat.transparent;
    g.add(m);
    return m;
  };
  // y is always the bottom of the part
  const box = (bw, bh, bd, x, y, z, mat, r = 0.012) => put(new RoundedBoxGeometry(bw, bh, bd, 4, Math.min(r, bw / 2.01, bh / 2.01, bd / 2.01)), mat, x, y + bh / 2, z);
  const cyl = (top, bottom, ch, x, y, z, mat, seg = 40) => put(new THREE.CylinderGeometry(top, bottom, ch, seg), mat, x, y + ch / 2, z);
  const legs = (lw, ld, lh, mat, r = 0.02) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(r, r * 0.65, lh, sx * (lw / 2 - r * 1.6), 0, sz * (ld / 2 - r * 1.6), mat, 16); };
  const shade = (r, sh, y, z = 0) => {
    const m = new THREE.MeshStandardMaterial({ color: it.color, emissive: '#ffcf8a', emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide });
    const s = put(new THREE.CylinderGeometry(r * 0.72, r, sh, 40, 1, true), m, 0, y + sh / 2, z);
    s.castShadow = false;
    s.userData.glow = true;
    g.userData.lampY = y + sh / 2;
  };
  const fronts = (cols, rows, y0, fh, handle) => {
    const cw = (w - 0.04) / cols, rh = fh / rows;
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = -w / 2 + 0.02 + cw * (c + 0.5), y = y0 + rh * r;
      box(cw - 0.012, rh - 0.012, 0.02, x, y + 0.006, d / 2 - 0.004, main, 0.006);
      if (handle === 'bar') box(0.014, Math.min(0.32, rh * 0.4), 0.018, x + (c % 2 ? -1 : 1) * (cw / 2 - 0.05), y + rh * 0.42, d / 2 + 0.014, acc('metal'), 0.005);
      else box(Math.min(0.14, cw * 0.35), 0.014, 0.018, x, y + rh * 0.62, d / 2 + 0.014, acc('metal'), 0.005);
    }
  };
  const bookRow = (x0, x1, y, maxH, z, depth, seed) => {
    const r = rng(seed), base = new THREE.Color(it.accent);
    for (let x = x0; x < x1 - 0.05;) {
      const bw = 0.018 + r() * 0.028, bh = maxH * (0.6 + r() * 0.35), c = base.clone().offsetHSL((r() - 0.5) * 0.12, (r() - 0.5) * 0.15, (r() - 0.5) * 0.35);
      if (r() < 0.12) { x += 0.05; continue; }
      box(bw, bh, depth * (0.7 + r() * 0.2), x + bw / 2, y, z, material('plastic', c), 0.003);
      x += bw + 0.002;
    }
  };

  const builders = {
    sofa() {
      const arm = Math.min(0.17, w * 0.12), leg = 0.1, seat = h * 0.52, inner = w - arm * 2, back = d * 0.24, n = Math.max(1, Math.round(inner / 0.75));
      legs(w - 0.06, d - 0.06, leg, material('wood', '#4a3424'), 0.022);
      box(w, seat - 0.14 - leg, d, 0, leg, 0, main, 0.04);
      box(w, h - leg - 0.04, back, 0, leg, -d / 2 + back / 2, main, 0.07);
      for (const s of [-1, 1]) box(arm, h * 0.72 - leg, d, s * (w - arm) / 2, leg, 0, main, 0.06);
      const cw = inner / n;
      for (let i = 0; i < n; i++) {
        const x = -inner / 2 + cw * (i + 0.5);
        box(cw - 0.008, 0.17, d - back + 0.01, x, seat - 0.155, back / 2, main, 0.055);
        box(cw - 0.02, h - seat + 0.02, 0.17, x, seat - 0.01, -d / 2 + back + 0.05, main, 0.07).rotation.x = -0.12;
      }
      if (it.type === 'sofa') for (const s of [-1, 1]) {
        const p = box(0.42, 0.4, 0.13, s * (inner / 2 - 0.24), seat + 0.01, -d / 2 + back + 0.2, acc(), 0.06);
        p.rotation.set(-0.3, s * -0.25, s * 0.08);
      }
    },
    armchair() { builders.sofa(); },
    pouf() { box(w, h, d, 0, 0, 0, main, Math.min(w, d, h) * 0.32); cyl(0.03, 0.03, 0.012, 0, h - 0.004, 0, acc(), 24); },
    chair() {
      const seat = h * 0.54, frame = main;
      legs(w, d, seat - 0.03, frame, 0.02);
      box(w, 0.035, d, 0, seat - 0.035, 0, frame, 0.015);
      box(w * 0.9, 0.04, d * 0.86, 0, seat, 0.01, acc(), 0.018);
      for (const s of [-1, 1]) cyl(0.014, 0.018, h - seat, s * (w / 2 - 0.035), seat, -d / 2 + 0.03, frame, 14);
      box(w, h * 0.2, 0.028, 0, h * 0.8, -d / 2 + 0.03, frame, 0.013);
    },
    office_chair() {
      const seat = h * 0.46, m = acc('metal');
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2, r = w * 0.42, arm = box(r, 0.03, 0.04, (Math.sin(a) * r) / 2, 0.06, (Math.cos(a) * r) / 2, m, 0.01);
        arm.rotation.y = a - Math.PI / 2;
        put(new THREE.SphereGeometry(0.03, 16, 12), m, Math.sin(a) * r, 0.03, Math.cos(a) * r);
      }
      cyl(0.025, 0.03, seat - 0.14, 0, 0.07, 0, m, 20);
      box(w * 0.82, 0.08, d * 0.8, 0, seat - 0.07, 0.02, main, 0.035);
      box(w * 0.74, h - seat - 0.08, 0.07, 0, seat + 0.08, -d * 0.36, main, 0.032).rotation.x = -0.1;
      for (const s of [-1, 1]) { box(0.05, 0.03, d * 0.4, s * w * 0.43, seat + 0.17, 0, m, 0.012); box(0.03, 0.2, 0.04, s * w * 0.43, seat - 0.03, 0, m, 0.01); }
    },
    coffee_table() {
      box(w, 0.04, d, 0, h - 0.04, 0, main, 0.018);
      legs(w - 0.08, d - 0.08, h - 0.04, acc('wood'), 0.024);
      box(w * 0.84, 0.02, d * 0.78, 0, h * 0.32, 0, main, 0.008);
    },
    side_table() { cyl(w / 2, w / 2, 0.03, 0, h - 0.03, 0, main).scale.z = d / w; cyl(0.02, 0.02, h - 0.05, 0, 0.02, 0, acc('metal'), 20); cyl(w * 0.3, w * 0.33, 0.02, 0, 0, 0, acc('metal')).scale.z = d / w; },
    dining_table() { box(w, 0.045, d, 0, h - 0.045, 0, main, 0.018); box(w - 0.24, 0.07, d - 0.24, 0, h - 0.115, 0, acc('wood')); legs(w - 0.1, d - 0.1, h - 0.045, acc('wood'), 0.036); },
    desk() {
      box(w, 0.035, d, 0, h - 0.035, 0, main, 0.014);
      for (const s of [-1, 1]) for (const z of [-1, 1]) box(0.035, h - 0.035, 0.035, s * (w / 2 - 0.05), 0, z * (d / 2 - 0.05), acc('metal'), 0.006);
      const dw = Math.min(0.4, w * 0.35);
      box(dw, 0.13, d * 0.8, w / 2 - dw / 2 - 0.09, h - 0.165, 0, main, 0.01);
      box(dw * 0.4, 0.012, 0.015, w / 2 - dw / 2 - 0.09, h - 0.1, d * 0.4 + 0.008, acc('metal'), 0.004);
    },
    bed() {
      const base = Math.min(0.3, h * 0.3), linen = material('fabric', '#f8f5ee');
      box(w, h, 0.07, 0, 0, -d / 2 + 0.035, main, 0.025);
      box(w, base - 0.08, d - 0.07, 0, 0.08, 0.035, main, 0.02);
      legs(w - 0.08, d - 0.08, 0.09, main, 0.03);
      box(w - 0.05, 0.24, d - 0.12, 0, base - 0.02, 0.03, linen, 0.07);
      box(w + 0.015, 0.16, d * 0.66, 0, base + 0.09, d * 0.16, acc(), 0.06);
      box(w + 0.02, 0.07, d * 0.13, 0, base + 0.2, -d * 0.13, linen, 0.03);
      const n = w > 1.2 ? 2 : 1, pw = (w - 0.2) / n;
      for (let i = 0; i < n; i++) box(pw - 0.05, 0.15, 0.42, -w / 2 + 0.1 + pw * (i + 0.5), base + 0.2, -d / 2 + 0.34, linen, 0.07).rotation.x = 0.28;
    },
    nightstand() { box(w, h - 0.12, d - 0.02, 0, 0.12, -0.01, main, 0.012); legs(w - 0.04, d - 0.05, 0.12, main, 0.018); fronts(1, 2, 0.14, h - 0.17); },
    wardrobe() { box(w, h, d - 0.02, 0, 0, -0.01, main, 0.012); fronts(Math.max(2, Math.round(w / 0.5)), 1, 0.07, h - 0.1, 'bar'); },
    dresser() { box(w, h - 0.12, d - 0.02, 0, 0.12, -0.01, main, 0.012); legs(w - 0.06, d - 0.06, 0.12, main, 0.022); fronts(w > 0.9 ? 2 : 1, 3, 0.14, h - 0.17); },
    tv_stand() { box(w, h - 0.12, d - 0.02, 0, 0.12, -0.01, main, 0.012); legs(w - 0.1, d - 0.08, 0.12, acc('metal'), 0.018); fronts(Math.max(2, Math.round(w / 0.55)), 1, 0.14, h - 0.17); },
    bookshelf() {
      const t = 0.025, n = Math.max(1, Math.round(h / 0.36)), gap = (h - t) / n;
      for (const s of [-1, 1]) box(t, h, d, s * (w - t) / 2, 0, 0, main, 0.005);
      box(w - t, h, 0.012, 0, 0, -d / 2 + 0.006, main, 0.004);
      for (let i = 0; i <= n; i++) box(w - t, t, d, 0, i * gap, 0, main, 0.005);
      for (let i = 0; i < n; i++) bookRow(-w / 2 + 0.05, i % 2 ? w * 0.18 : w / 2 - 0.05, i * gap + t, gap - t, -0.01, d * 0.8, 31 + i * 17);
    },
    wall_shelf() { box(w, 0.03, d, 0, 0, 0, main, 0.008); bookRow(-w * 0.42, w * 0.15, 0.03, h - 0.03, 0, d * 0.8, 91); cyl(0.05, 0.035, 0.09, w * 0.32, 0.03, 0, material('marble', '#eee7da'), 24); },
    floor_lamp() { cyl(w * 0.33, w * 0.35, 0.025, 0, 0, 0, acc('metal')); cyl(0.011, 0.011, h - 0.2, 0, 0.02, 0, acc('metal'), 16); shade(w / 2, h * 0.19, h * 0.81); },
    table_lamp() { put(new THREE.SphereGeometry(w * 0.3, 32, 24), acc('marble'), 0, h * 0.24, 0); cyl(w * 0.2, w * 0.22, 0.02, 0, 0, 0, acc('metal')); cyl(0.008, 0.008, h * 0.35, 0, h * 0.35, 0, acc('metal'), 12); shade(w / 2, h * 0.46, h * 0.54); },
    pendant_lamp() { cyl(0.004, 0.004, h - 0.25, 0, 0.25, 0, acc('plastic'), 8); cyl(0.05, 0.05, 0.02, 0, h - 0.02, 0, acc('metal')); shade(w / 2, Math.min(0.28, h * 0.6), 0); },
    plant() {
      const r = rng(Math.round(h * 1000) + 5), pot = Math.min(0.32, h * 0.3), pr = Math.min(w, d) * 0.27, leafGeo = new THREE.SphereGeometry(1, 14, 10);
      cyl(pr, pr * 0.74, pot, 0, 0, 0, acc('marble'));
      cyl(pr * 0.92, pr * 0.92, 0.01, 0, pot - 0.005, 0, material('fabric', '#3b2c20'));
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4, k = (i + 1) / 26, reach = Math.min(w, d) * (0.42 - k * 0.2), y = pot + (h - pot) * (0.2 + 0.72 * k);
        const x = Math.sin(a) * reach * 0.62, z = Math.cos(a) * reach * 0.62;
        const leaf = put(leafGeo, material('plastic', new THREE.Color(it.color).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.1)), x, y, z);
        leaf.scale.set(0.055 + r() * 0.02, 0.008, reach * 0.55);
        leaf.rotation.set(-0.75 + r() * 0.5, a, 0, 'YXZ');
        const from = new THREE.Vector3(0, pot, 0), to = new THREE.Vector3(x * 0.6, y, z * 0.6), dir = to.clone().sub(from);
        const stem = put(new THREE.CylinderGeometry(0.004, 0.007, dir.length(), 6), material('plastic', '#5b6b3c'), ...from.clone().add(to).multiplyScalar(0.5));
        stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      }
    },
    rug() {
      box(w, h, d, 0, 0, 0, main, 0.009);
      const t = 0.045, i = 0.12, y = h - 0.007;
      if (w > 0.6 && d > 0.6) for (const s of [-1, 1]) { box(w - i * 2, 0.01, t, 0, y, s * (d / 2 - i), acc(), 0.004); box(t, 0.01, d - i * 2, s * (w / 2 - i), y, 0, acc(), 0.004); }
    },
    tv() { box(w, h - 0.07, 0.035, 0, 0.07, 0, main, 0.01); box(w - 0.03, h - 0.1, 0.004, 0, 0.085, 0.018, material('leather', '#0b0d10'), 0.002); box(w * 0.3, 0.012, d, 0, 0, 0, acc('metal'), 0.005); box(0.05, 0.08, 0.02, 0, 0, -0.01, acc('metal'), 0.005); },
    wall_tv() { box(w, h, d, 0, 0, 0, main, 0.01); box(w - 0.03, h - 0.03, 0.004, 0, 0.015, d / 2, material('leather', '#0b0d10'), 0.002); },
    vase() { put(new THREE.LatheGeometry([[0.001, 0], [0.3, 0], [0.5, 0.18], [0.42, 0.36], [0.2, 0.5], [0.26, 0.58]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), 40), main, 0, 0, 0).material.side = THREE.DoubleSide;
      const r = rng(9); for (let i = 0; i < 9; i++) { const a = i * 2.4, k = 0.08 + r() * 0.22, y = h * (0.72 + r() * 0.24); cyl(0.003, 0.003, h * 0.4, Math.sin(a) * w * k * 0.5, h * 0.48, Math.cos(a) * w * k * 0.5, acc('plastic'), 6); put(new THREE.SphereGeometry(0.022, 10, 8), acc('plastic'), Math.sin(a) * w * k, y, Math.cos(a) * w * k).scale.y = 1.6; } },
    books() { const r = rng(5), n = Math.max(2, Math.round(h / 0.035)); for (let i = 0; i < n; i++) box(w * (0.85 + r() * 0.15), h / n - 0.002, d * (0.85 + r() * 0.15), 0, (i * h) / n, 0, i % 2 ? main : acc('plastic'), 0.004).rotation.y = (r() - 0.5) * 0.3; },
    wall_art() {
      const t = 0.03, paper = material('plastic', '#f6f1e7'), z = d / 2, s = Math.min(w, h);
      box(w, h, d, 0, 0, 0, material(it.material, '#3b2d22'), 0.004);
      box(w - t * 2, h - t * 2, 0.004, 0, t, z, paper, 0.001);
      const disc = (r, x, y, mat, k) => { put(new THREE.CylinderGeometry(r, r, 0.003, 48), mat, x, y, z + 0.002 * k).rotation.x = Math.PI / 2; };
      disc(s * 0.2, w * 0.12, h * 0.62, material('plastic', it.color), 2);
      box(w * 0.62, h * 0.24, 0.003, -w * 0.04, h * 0.17, z + 0.006, acc('plastic'), 0.001);
      disc(s * 0.1, -w * 0.18, h * 0.47, material('plastic', new THREE.Color(it.color).lerp(new THREE.Color(it.accent), 0.5)), 4);
    },
    mirror() { box(w, h, d, 0, 0, 0, main, 0.012); box(w - 0.05, h - 0.05, 0.004, 0, 0.025, d / 2, new THREE.MeshStandardMaterial({ color: it.accent, metalness: 1, roughness: 0.04 }), 0.001); },
    curtains() {
      cyl(0.012, 0.012, w, 0, 0, 0, acc('metal'), 16).rotation.z = Math.PI / 2;
      g.children[0].position.y = h - 0.02;
      const pw = w * 0.24;
      for (const s of [-1, 1]) {
        const geo = new THREE.PlaneGeometry(pw, h - 0.05, 60, 1), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / pw) * Math.PI * 12) * d * 0.28);
        geo.computeVertexNormals();
        const m = material(it.material, it.color);
        m.side = THREE.DoubleSide;
        put(geo, m, s * (w - pw) / 2, (h - 0.05) / 2, 0);
      }
    },
    neon_sign() {
      const tube = (pts, mat) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3((x - 0.5) * w, y * h, 0))), 80, 0.011, 10), mat, 0, 0, d / 2);
      tube([[0.03, 0.5], [0.16, 0.9], [0.3, 0.12], [0.44, 0.88], [0.58, 0.12], [0.72, 0.88], [0.85, 0.12], [0.97, 0.5]], material('glow', it.color));
      tube([[0.05, 0.04], [0.5, 0.01], [0.95, 0.04]], material('glow', it.accent));
      g.userData.lampY = h / 2;
    },
    custom() {
      for (const p of it.parts) {
        const geo = { box: () => new RoundedBoxGeometry(p.w * w, p.h * h, p.d * d, 3, Math.min(0.012, (Math.min(p.w * w, p.h * h, p.d * d)) / 2.01)), cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 40), cone: () => new THREE.ConeGeometry(0.5, 1, 40), sphere: () => new THREE.SphereGeometry(0.5, 32, 20) }[p.shape]();
        const m = put(geo, material(p.material, p.color), (p.x - 0.5) * w, p.y * h, (p.z - 0.5) * d);
        if (p.shape !== 'box') m.scale.set(p.w * w, p.h * h, p.d * d);
      }
    },
  };
  builders[it.type]();
  return g;
}

// Textures are shared between items, so only geometry and materials are freed.
export function dispose(group) {
  group.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
}
