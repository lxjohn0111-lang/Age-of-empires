// Procedural building & nature models. Buildings are grouped by material key.
import * as THREE from 'three';
import { MatBuilder, UnitBuilder, PRIM, jitter } from './builder.js';

// ---------------------------------------------------------------- helpers
function timberFrame(b, w, d, y0, h, opts = {}) {
  // posts, beams and braces on a plaster box
  const t = 0.09;
  const hw = w / 2, hd = d / 2;
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) b.box(t * 1.4, h, t * 1.4, 'darkWood', { pos: [x, y0 + h / 2, z] });
  for (const z of [-hd, hd]) {
    b.box(w + 0.05, t, t, 'darkWood', { pos: [0, y0 + h - t / 2, z] });
    b.box(w + 0.05, t, t, 'darkWood', { pos: [0, y0 + t / 2, z] });
    const n = Math.max(1, Math.round(w / 0.9));
    for (let i = 1; i < n; i++) b.box(t, h, t, 'darkWood', { pos: [-hw + (i * w) / n, y0 + h / 2, z + (z > 0 ? 0.01 : -0.01)] });
    if (opts.braces !== false) {
      const len = Math.hypot(w / n, h) * 0.95;
      const ang = Math.atan2(h, w / n);
      b.box(len, t * 0.8, t * 0.8, 'darkWood', { pos: [-hw + w / n / 2, y0 + h / 2, z + (z > 0 ? 0.015 : -0.015)], rot: [0, 0, ang] });
      b.box(len, t * 0.8, t * 0.8, 'darkWood', { pos: [hw - w / n / 2, y0 + h / 2, z + (z > 0 ? 0.015 : -0.015)], rot: [0, 0, -ang] });
    }
  }
  for (const x of [-hw, hw]) {
    b.box(t, t, d + 0.05, 'darkWood', { pos: [x, y0 + h - t / 2, 0] });
    b.box(t, t, d + 0.05, 'darkWood', { pos: [x, y0 + t / 2, 0] });
    const n = Math.max(1, Math.round(d / 0.9));
    for (let i = 1; i < n; i++) b.box(t, h, t, 'darkWood', { pos: [x + (x > 0 ? 0.01 : -0.01), y0 + h / 2, -hd + (i * d) / n] });
  }
}

function windowsOn(b, w, d, y, count, side = 'both') {
  const hw = w / 2, hd = d / 2;
  for (let i = 0; i < count; i++) {
    const x = -hw + ((i + 0.5) * w) / count;
    for (const z of side === 'front' ? [hd] : [-hd, hd]) {
      b.box(0.28, 0.32, 0.05, 'glow', { pos: [x, y, z + (z > 0 ? 0.02 : -0.02)] });
      b.box(0.36, 0.05, 0.08, 'darkWood', { pos: [x, y - 0.19, z + (z > 0 ? 0.04 : -0.04)] });
      b.box(0.03, 0.32, 0.06, 'darkWood', { pos: [x, y, z + (z > 0 ? 0.035 : -0.035)] });
      b.box(0.14, 0.34, 0.03, 'wood', { pos: [x - 0.23, y, z + (z > 0 ? 0.05 : -0.05)], rot: [0, z > 0 ? 0.5 : -0.5, 0] });
    }
  }
}

function door(b, x, z, w = 0.42, h = 0.75, face = 1, y0 = 0) {
  b.box(w, h, 0.06, 'darkWood', { pos: [x, y0 + h / 2, z + 0.02 * face] });
  b.box(w + 0.12, 0.08, 0.1, 'darkWood', { pos: [x, y0 + h + 0.04, z + 0.03 * face] });
  b.box(0.03, 0.03, 0.04, 'metal', { pos: [x + w * 0.3, y0 + h * 0.5, z + 0.06 * face] });
}

function barrel(b, x, z, y = 0, s = 1) {
  b.cyl(0.17 * s, 0.17 * s, 0.4 * s, 10, 'wood', { pos: [x, y + 0.2 * s, z], smooth: true });
  b.cyl(0.19 * s, 0.19 * s, 0.25 * s, 10, 'wood', { pos: [x, y + 0.2 * s, z], smooth: true, scale: [1, 1, 1] });
  b.cyl(0.178 * s, 0.178 * s, 0.03 * s, 10, 'metal', { pos: [x, y + 0.06 * s, z] });
  b.cyl(0.178 * s, 0.178 * s, 0.03 * s, 10, 'metal', { pos: [x, y + 0.34 * s, z] });
}

function crate(b, x, z, y = 0, s = 0.35, r = 0) {
  b.box(s, s, s, 'wood', { pos: [x, y + s / 2, z], rot: [0, r, 0] });
  b.box(s * 1.02, s * 0.12, s * 1.02, 'darkWood', { pos: [x, y + s * 0.85, z], rot: [0, r, 0] });
}

function logPile(b, x, z, rows = 3, len = 1.2, rot = 0) {
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const n = rows - r + 1;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 0.2;
      b.cyl(0.1, 0.1, len, 8, k++ % 3 ? 'wood' : 'darkWood', { pos: [x + Math.cos(rot) * off, 0.1 + r * 0.17, z - Math.sin(rot) * off], rot: [Math.PI / 2, rot, 0], smooth: true });
    }
  }
}

function flagPole(b, x, z, h = 3, y0 = 0, flag = true) {
  b.cyl(0.04, 0.05, h, 6, 'darkWood', { pos: [x, y0 + h / 2, z] });
  b.sphere(0.07, 'gold', { pos: [x, y0 + h + 0.04, z] });
  return { x, y: y0 + h - 0.12, z, flag };
}

function hayBale(b, x, z, y = 0, r = 0) {
  b.cyl(0.25, 0.25, 0.5, 10, 'hay', { pos: [x, y + 0.25, z], rot: [Math.PI / 2, r, 0], smooth: true });
}

function fence(b, w, d, gapSide = 0) {
  const hw = w / 2, hd = d / 2;
  const posts = [];
  for (let i = 0; i <= Math.round(w / 0.8); i++) { const x = -hw + (i * w) / Math.round(w / 0.8); posts.push([x, -hd], [x, hd]); }
  for (let i = 1; i < Math.round(d / 0.8); i++) { const z = -hd + (i * d) / Math.round(d / 0.8); posts.push([-hw, z], [hw, z]); }
  for (const [x, z] of posts) b.box(0.07, 0.45, 0.07, 'darkWood', { pos: [x, 0.22, z] });
  for (const y of [0.18, 0.36]) {
    b.box(w, 0.04, 0.04, 'wood', { pos: [0, y, -hd] });
    if (gapSide !== 1) b.box(w, 0.04, 0.04, 'wood', { pos: [0, y, hd] });
    else { b.box(w * 0.35, 0.04, 0.04, 'wood', { pos: [-w * 0.325, y, hd] }); b.box(w * 0.35, 0.04, 0.04, 'wood', { pos: [w * 0.325, y, hd] }); }
    b.box(0.04, 0.04, d, 'wood', { pos: [-hw, y, 0] });
    b.box(0.04, 0.04, d, 'wood', { pos: [hw, y, 0] });
  }
}

function hangingBanner(b, x, y, z, w = 0.45, h = 1.0, face = 1) {
  b.box(w + 0.1, 0.05, 0.05, 'darkWood', { pos: [x, y, z + 0.05 * face] });
  b.box(w, h, 0.03, 'team', { pos: [x, y - h / 2, z + 0.06 * face] });
  b.cone(w / 2, 0.22, 3, 'team', { pos: [x, y - h - 0.1, z + 0.06 * face], rot: [Math.PI, 0, 0], scale: [1, 1, 0.1] });
  b.box(w * 0.5, w * 0.5, 0.035, 'gold', { pos: [x, y - h * 0.4, z + 0.075 * face], rot: [0, 0, Math.PI / 4] });
}

// ---------------------------------------------------------------- buildings
const B = {};

B.house = (v = 0) => {
  const b = new MatBuilder();
  const w = 1.85, d = 1.6;
  b.box(w + 0.15, 0.3, d + 0.15, 'stone', { pos: [0, 0.15, 0] });
  if (v === 1) { // log cabin with thatch
    b.box(w, 1.05, d, 'wood', { pos: [0, 0.82, 0] });
    for (let i = 0; i < 5; i++) b.cyl(0.07, 0.07, d + 0.2, 6, 'darkWood', { pos: [w / 2 + 0.03, 0.4 + i * 0.22, 0], rot: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 5; i++) b.cyl(0.07, 0.07, d + 0.2, 6, 'darkWood', { pos: [-w / 2 - 0.03, 0.4 + i * 0.22, 0], rot: [Math.PI / 2, 0, 0] });
    b.gable(w + 0.5, d + 0.55, 1.05, 'thatch', { pos: [0, 1.32, 0] }, 'wood');
  } else if (v === 2) { // two storey jettied
    b.box(w, 0.9, d, 'stone', { pos: [0, 0.75, 0] });
    b.box(w + 0.2, 0.85, d + 0.2, 'plaster', { pos: [0, 1.62, 0] });
    timberFrame(b, w + 0.2, d + 0.2, 1.2, 0.85);
    windowsOn(b, w, d, 1.62, 2);
    b.gable(w + 0.55, d + 0.65, 1.1, 'roof', { pos: [0, 2.04, 0] }, 'plaster');
  } else {
    b.box(w, 1.1, d, 'plaster', { pos: [0, 0.85, 0] });
    timberFrame(b, w, d, 0.3, 1.1);
    windowsOn(b, w, d, 0.9, 1, 'back');
    b.gable(w + 0.45, d + 0.55, 1.0, 'roof', { pos: [0, 1.4, 0] }, 'plaster');
  }
  const roofTop = v === 2 ? 3.1 : 2.35;
  // chimney
  b.box(0.3, roofTop - 0.6, 0.3, 'stone', { pos: [w / 2 - 0.35, (roofTop - 0.6) / 2 + 0.6, -0.25] });
  b.box(0.36, 0.08, 0.36, 'stone', { pos: [w / 2 - 0.35, roofTop, -0.25] });
  door(b, -0.3, d / 2, 0.38, 0.72, 1, 0.3);
  b.box(0.3, 0.3, 0.05, 'glow', { pos: [0.4, 0.95, d / 2 + 0.02] });
  barrel(b, -0.85, d / 2 + 0.35, 0, 0.8);
  if (v !== 1) crate(b, 0.8, d / 2 + 0.3, 0, 0.3, 0.3);
  logPile(b, -w / 2 - 0.25, -0.2, 2, 0.8, Math.PI / 2);
  return { geo: b.build(), smoke: [[w / 2 - 0.35, roofTop + 0.1, -0.25]], height: roofTop };
};

B.townCenter = () => {
  const b = new MatBuilder();
  // stepped platform
  b.box(4.9, 0.2, 4.9, 'cobble', { pos: [0, 0.1, 0] });
  b.box(4.5, 0.2, 4.5, 'stone', { pos: [0, 0.3, 0] });
  // main hall ground floor stone
  b.box(3.6, 1.6, 3.0, 'stone', { pos: [0, 1.2, 0] });
  // upper jettied timber floor
  b.box(3.9, 1.3, 3.3, 'plaster', { pos: [0, 2.65, 0] });
  timberFrame(b, 3.9, 3.3, 2.0, 1.3);
  windowsOn(b, 3.9, 3.3, 2.65, 4);
  // big roof
  b.gable(4.4, 3.9, 1.9, 'roof', { pos: [0, 3.3, 0] }, 'plaster');
  // dormers
  for (const x of [-1.0, 1.0]) {
    b.box(0.6, 0.5, 0.5, 'plaster', { pos: [x, 3.75, 1.35] });
    b.gable(0.75, 0.8, 0.4, 'roof', { pos: [x, 4.0, 1.35], rot: [0, Math.PI / 2, 0] });
    b.box(0.26, 0.3, 0.04, 'glow', { pos: [x, 3.75, 1.61] });
  }
  // bell tower
  b.box(1.3, 5.2, 1.3, 'stone', { pos: [0, 3.0, -0.9] });
  b.box(1.45, 0.15, 1.45, 'stone', { pos: [0, 5.65, -0.9] });
  for (const [x, z] of [[-0.55, -0.35], [0.55, -0.35], [-0.55, -1.45], [0.55, -1.45]]) b.box(0.22, 1.0, 0.22, 'stone', { pos: [x, 6.2, z] });
  b.cyl(0.25, 0.32, 0.4, 10, 'gold', { pos: [0, 6.3, -0.9] });
  b.box(1.5, 0.12, 1.5, 'stone', { pos: [0, 6.75, -0.9] });
  b.hip(1.75, 1.75, 1.6, 'roofBlue', { pos: [0, 6.8, -0.9] });
  b.sphere(0.1, 'gold', { pos: [0, 8.45, -0.9] });
  for (const z of [-0.24]) b.box(0.5, 0.6, 0.05, 'glow', { pos: [0, 4.8, z] });
  // grand doorway arch
  b.box(1.1, 1.3, 0.15, 'darkWood', { pos: [0, 1.05, 1.52] });
  b.cyl(0.55, 0.55, 0.16, 12, 'darkWood', { pos: [0, 1.7, 1.52], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1] });
  b.box(1.4, 0.25, 0.3, 'stone', { pos: [0, 2.35, 1.6] });
  for (const x of [-0.7, 0.7]) b.box(0.25, 1.9, 0.3, 'stone', { pos: [x, 1.35, 1.6] });
  // steps
  b.box(1.6, 0.12, 0.5, 'stone', { pos: [0, 0.46, 1.85] });
  // side wing
  b.box(1.2, 1.2, 1.6, 'plaster', { pos: [-2.1, 1.0, 0.6] });
  timberFrame(b, 1.2, 1.6, 0.4, 1.2);
  b.gable(1.8, 1.5, 0.75, 'thatch', { pos: [-2.1, 1.6, 0.6], rot: [0, Math.PI / 2, 0] }, 'plaster');
  // corner turret
  b.cyl(0.55, 0.6, 3.6, 12, 'stone', { pos: [1.9, 2.0, 1.5] });
  b.cyl(0.66, 0.6, 0.25, 12, 'stone', { pos: [1.9, 3.9, 1.5] });
  b.cone(0.72, 1.4, 12, 'roofBlue', { pos: [1.9, 4.7, 1.5] });
  b.box(0.18, 0.3, 0.05, 'glow', { pos: [1.9, 2.8, 2.06] });
  // well and props
  b.cyl(0.35, 0.38, 0.4, 12, 'stone', { pos: [-1.7, 0.6, 2.0] });
  b.cyl(0.28, 0.28, 0.05, 12, 'water', { pos: [-1.7, 0.75, 2.0] });
  for (const x of [-2.0, -1.4]) b.box(0.06, 0.8, 0.06, 'darkWood', { pos: [x, 1.0, 2.0] });
  b.gable(0.8, 0.5, 0.25, 'shingle', { pos: [-1.7, 1.38, 2.0], rot: [0, Math.PI / 2, 0] });
  barrel(b, 2.0, 0.2, 0.4); barrel(b, 2.15, -0.25, 0.4, 0.9); crate(b, 1.95, -0.75, 0.4);
  hangingBanner(b, -1.3, 3.2, 1.66, 0.5, 1.2);
  hangingBanner(b, 1.3, 3.2, 1.66, 0.5, 1.2);
  const flags = [flagPole(b, -2.2, 2.2, 3.2, 0.4), flagPole(b, 0, -0.9, 1.4, 8.5)];
  return { geo: b.build(), flags, smoke: [[-2.1 + 0.4, 2.6, 0.6]], height: 8.6 };
};

B.mill = () => {
  const b = new MatBuilder();
  b.box(2.8, 0.15, 2.8, 'cobble', { pos: [0, 0.07, 0] });
  b.cyl(0.85, 1.1, 3.0, 12, 'stone', { pos: [0.3, 1.6, -0.2] });
  b.cyl(0.95, 0.95, 0.15, 12, 'darkWood', { pos: [0.3, 3.15, -0.2] });
  b.cone(1.15, 1.5, 12, 'thatch', { pos: [0.3, 3.95, -0.2] });
  door(b, 0.3, 0.83, 0.4, 0.8, 1, 0.15);
  b.box(0.25, 0.3, 0.05, 'glow', { pos: [0.3, 2.3, 0.8] });
  // hub
  b.cyl(0.16, 0.16, 0.4, 8, 'darkWood', { pos: [0.3, 3.0, 0.9], rot: [Math.PI / 2, 0, 0] });
  // grain sacks and cart
  for (let i = 0; i < 4; i++) b.sphere(0.2, 'white', { pos: [-0.9 + (i % 2) * 0.35, 0.3 + Math.floor(i / 2) * 0.28, 0.8 + (i % 2) * 0.1], scale: [1, 0.8, 0.8] }, 8, 6);
  b.box(0.8, 0.3, 0.5, 'wood', { pos: [-0.8, 0.5, -0.8] });
  for (const z of [-1.05, -0.55]) b.cyl(0.22, 0.22, 0.06, 10, 'darkWood', { pos: [-0.8, 0.25, z], rot: [Math.PI / 2, 0, 0] });
  b.cyl(0.03, 0.03, 0.9, 5, 'darkWood', { pos: [-0.2, 0.5, -0.8], rot: [0, 0, Math.PI / 2 - 0.3] });
  hayBale(b, 1.15, 0.9);
  const flags = [flagPole(b, -1.1, 0.2, 2.0, 0)];
  // sails as separate rotating geometry
  const s = new MatBuilder();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    s.box(0.08, 1.9, 0.06, 'darkWood', { pos: [Math.sin(a) * 0.95, Math.cos(a) * 0.95, 0], rot: [0, 0, -a] });
    s.box(0.42, 1.55, 0.02, 'white', { pos: [Math.sin(a) * 1.05 + Math.cos(a) * 0.22, Math.cos(a) * 1.05 - Math.sin(a) * 0.22, 0.02], rot: [0, 0, -a] });
  }
  return { geo: b.build(), sails: { geo: s.build(), pos: [0.3, 3.0, 1.12] }, flags, height: 4.7 };
};

B.lumberCamp = () => {
  const b = new MatBuilder();
  b.box(2.8, 0.06, 2.8, 'dirtpad', { pos: [0, 0.03, 0] });
  for (const [x, z] of [[-1.1, -1.0], [1.1, -1.0], [-1.1, 0.3], [1.1, 0.3]]) b.box(0.14, 1.6, 0.14, 'darkWood', { pos: [x, 0.8, z] });
  b.box(2.5, 0.1, 1.6, 'darkWood', { pos: [0, 1.6, -0.35] });
  b.add(PRIM.box(2.7, 0.08, 1.9), 'shingle', { pos: [0, 1.75, -0.35], rot: [-0.25, 0, 0] });
  b.box(2.4, 1.2, 0.08, 'wood', { pos: [0, 0.75, -1.05] });
  logPile(b, -0.4, -0.5, 3, 1.4, 0);
  logPile(b, 0.9, 0.95, 2, 1.0, Math.PI / 2);
  // sawhorse + log + saw
  for (const x of [-0.9, -0.3]) { b.box(0.06, 0.6, 0.06, 'darkWood', { pos: [x, 0.3, 0.9], rot: [0.4, 0, 0] }); b.box(0.06, 0.6, 0.06, 'darkWood', { pos: [x, 0.3, 1.1], rot: [-0.4, 0, 0] }); }
  b.cyl(0.14, 0.14, 1.2, 8, 'wood', { pos: [-0.6, 0.62, 1.0], rot: [0, 0, Math.PI / 2], smooth: true });
  b.box(0.6, 0.12, 0.015, 'metal', { pos: [-0.5, 0.85, 1.0], rot: [0, 0, -0.3] });
  // chopping block with axe
  b.cyl(0.22, 0.25, 0.35, 10, 'wood', { pos: [0.9, 0.18, 0.0] });
  b.box(0.04, 0.5, 0.04, 'wood', { pos: [0.95, 0.5, 0.0], rot: [0, 0, 0.4] });
  b.box(0.04, 0.12, 0.16, 'metal', { pos: [0.86, 0.38, 0.0], rot: [0, 0, 0.4] });
  const flags = [flagPole(b, 1.25, 1.2, 2.2, 0)];
  return { geo: b.build(), flags, height: 2.4 };
};

B.miningCamp = () => {
  const b = new MatBuilder();
  b.box(2.8, 0.06, 2.8, 'dirtpad', { pos: [0, 0.03, 0] });
  for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 0.4], [1.1, 0.4]]) b.box(0.15, 1.7, 0.15, 'darkWood', { pos: [x, 0.85, z] });
  b.gable(2.7, 2.1, 0.8, 'thatch', { pos: [0, 1.7, -0.35] }, 'wood');
  b.box(2.3, 0.08, 1.4, 'wood', { pos: [0, 0.02, -0.35] });
  // mine cart with ore
  b.box(0.8, 0.45, 0.55, 'wood', { pos: [0.3, 0.45, 0.95] });
  for (const x of [0.0, 0.6]) for (const z of [0.68, 1.22]) b.cyl(0.14, 0.14, 0.05, 8, 'metal', { pos: [x, 0.16, z], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 6; i++) b.add(PRIM.ico(0.11, 0), 'gold', { pos: [0.05 + (i % 3) * 0.24, 0.72, 0.85 + Math.floor(i / 3) * 0.2] });
  // stone blocks pile
  for (let i = 0; i < 5; i++) b.box(0.32, 0.25, 0.25, 'stone', { pos: [-0.75 + (i % 3) * 0.33, 0.13 + Math.floor(i / 3) * 0.26, 1.0], rot: [0, i * 0.3, 0] });
  // tools rack
  b.box(1.4, 0.06, 0.06, 'darkWood', { pos: [0, 0.9, -1.12] });
  for (let i = 0; i < 3; i++) { b.box(0.04, 0.7, 0.04, 'wood', { pos: [-0.4 + i * 0.4, 0.55, -1.05], rot: [0.2, 0, 0] }); b.box(0.04, 0.04, 0.3, 'metal', { pos: [-0.4 + i * 0.4, 0.9, -1.0] }); }
  b.box(0.12, 0.16, 0.12, 'glow', { pos: [1.1, 1.4, 0.5] });
  barrel(b, -1.0, -0.2, 0);
  const flags = [flagPole(b, -1.25, 1.2, 2.2, 0)];
  return { geo: b.build(), flags, height: 2.6 };
};

B.farm = () => {
  const b = new MatBuilder();
  b.box(3.85, 0.08, 3.85, 'crop', { pos: [0, 0.04, 0], keepUV: false, uvScale: 3.85 });
  fence(b, 3.9, 3.9, 1);
  // scarecrow with team shirt
  b.box(0.06, 1.3, 0.06, 'darkWood', { pos: [1.4, 0.65, -1.4] });
  b.box(0.8, 0.06, 0.06, 'darkWood', { pos: [1.4, 1.05, -1.4] });
  b.box(0.36, 0.4, 0.16, 'team', { pos: [1.4, 0.95, -1.4] });
  b.sphere(0.13, 'hay', { pos: [1.4, 1.35, -1.4] });
  b.cone(0.22, 0.2, 8, 'hay', { pos: [1.4, 1.5, -1.4] });
  hayBale(b, -1.55, -1.55, 0, 0.6);
  return { geo: b.build(), height: 1.5, isFarm: true };
};

B.barracks = () => {
  const b = new MatBuilder();
  b.box(3.8, 0.2, 3.8, 'cobble', { pos: [0, 0.1, 0] });
  b.box(3.4, 0.5, 2.2, 'stone', { pos: [0, 0.45, -0.6] });
  b.box(3.3, 1.3, 2.1, 'wood', { pos: [0, 1.35, -0.6] });
  timberFrame(b, 3.3, 2.1, 0.7, 1.3, { braces: false });
  b.gable(3.8, 2.7, 1.3, 'shingle', { pos: [0, 2.0, -0.6] }, 'wood');
  b.box(0.35, 1.0, 0.35, 'stone', { pos: [-1.2, 3.0, -1.1] });
  door(b, 0, 0.45, 0.8, 1.0, 1, 0.2);
  windowsOn(b, 3.3, 2.1, 1.45, 3, 'front');
  // shields on wall
  for (const x of [-1.1, 1.1]) { b.cyl(0.22, 0.22, 0.05, 10, 'team', { pos: [x, 1.6, 0.5], rot: [Math.PI / 2, 0, 0] }); b.sphere(0.06, 'metal', { pos: [x, 1.6, 0.53] }); }
  // weapon rack
  b.box(1.2, 0.08, 0.08, 'darkWood', { pos: [1.0, 0.9, 1.2] });
  for (let i = 0; i < 5; i++) { b.cyl(0.02, 0.02, 1.5, 4, 'wood', { pos: [0.55 + i * 0.22, 0.95, 1.25], rot: [0.12, 0, 0] }); b.cone(0.04, 0.15, 4, 'metal', { pos: [0.55 + i * 0.22, 1.75, 1.34] }); }
  // training dummy
  b.box(0.07, 1.2, 0.07, 'darkWood', { pos: [-1.1, 0.8, 1.3] });
  b.cyl(0.18, 0.2, 0.5, 8, 'hay', { pos: [-1.1, 1.1, 1.3] });
  b.box(0.7, 0.07, 0.07, 'darkWood', { pos: [-1.1, 1.25, 1.3] });
  b.sphere(0.13, 'hay', { pos: [-1.1, 1.5, 1.3] });
  b.box(0.42, 0.3, 0.05, 'team', { pos: [-1.1, 1.05, 1.5] });
  const flags = [flagPole(b, 1.65, 1.6, 3.0, 0.2), flagPole(b, -1.65, 1.6, 3.0, 0.2)];
  return { geo: b.build(), flags, smoke: [[-1.2, 3.6, -1.1]], height: 3.4 };
};

B.archeryRange = () => {
  const b = new MatBuilder();
  b.box(3.8, 0.06, 3.8, 'dirtpad', { pos: [0, 0.03, 0] });
  b.box(3.4, 0.35, 1.7, 'stone', { pos: [0, 0.2, -0.9] });
  for (const x of [-1.6, -0.55, 0.55, 1.6]) for (const z of [-1.65, -0.15]) b.box(0.13, 1.6, 0.13, 'darkWood', { pos: [x, 1.15, z] });
  b.box(3.4, 1.1, 0.08, 'wood', { pos: [0, 0.9, -1.68] });
  b.hip(3.9, 2.1, 1.0, 'roof', { pos: [0, 1.95, -0.9] });
  // targets
  for (const x of [-1.2, 0, 1.2]) {
    b.box(0.06, 0.9, 0.06, 'darkWood', { pos: [x, 0.45, 1.5] });
    b.cyl(0.35, 0.35, 0.1, 14, 'hay', { pos: [x, 0.85, 1.42], rot: [Math.PI / 2, 0, 0] });
    b.cyl(0.25, 0.25, 0.11, 14, 'team', { pos: [x, 0.85, 1.42], rot: [Math.PI / 2, 0, 0] });
    b.cyl(0.14, 0.14, 0.12, 14, 'white', { pos: [x, 0.85, 1.42], rot: [Math.PI / 2, 0, 0] });
    b.cyl(0.06, 0.06, 0.13, 10, 'gold', { pos: [x, 0.85, 1.42], rot: [Math.PI / 2, 0, 0] });
    b.box(0.01, 0.01, 0.3, 'wood', { pos: [x + 0.08, 0.9, 1.3], rot: [0.1, 0.1, 0] });
  }
  // quiver barrels
  barrel(b, -1.4, 0.2, 0, 0.9); barrel(b, 1.45, 0.25, 0, 0.9);
  for (let i = 0; i < 6; i++) b.box(0.015, 0.4, 0.015, 'wood', { pos: [-1.4 + (i % 3 - 1) * 0.05, 0.55, 0.2 + (i > 2 ? 0.05 : -0.05)] });
  const flags = [flagPole(b, 1.75, 1.0, 2.8, 0)];
  return { geo: b.build(), flags, height: 3.0 };
};

B.stable = () => {
  const b = new MatBuilder();
  b.box(3.8, 0.06, 3.8, 'dirtpad', { pos: [0, 0.03, 0] });
  b.box(3.0, 1.7, 2.0, 'wood', { pos: [0, 0.85, -0.8] });
  timberFrame(b, 3.0, 2.0, 0, 1.7, { braces: false });
  b.gable(3.5, 2.6, 1.4, 'thatch', { pos: [0, 1.7, -0.8] }, 'wood');
  // big doors
  for (const x of [-0.45, 0.45]) b.box(0.85, 1.25, 0.06, 'darkWood', { pos: [x, 0.62, 0.22], rot: [0, x < 0 ? 0.6 : -0.6, 0] });
  b.box(1.7, 1.25, 0.05, 'dark', { pos: [0, 0.62, 0.2] });
  b.box(0.7, 0.4, 0.06, 'darkWood', { pos: [0, 2.3, 0.18] }); // hay loft door
  hayBale(b, 0, 2.15, 0.12);
  // paddock fence
  for (let i = 0; i < 5; i++) b.box(0.07, 0.6, 0.07, 'darkWood', { pos: [-1.8 + i * 0.9, 0.3, 1.75] });
  for (const y of [0.25, 0.5]) b.box(3.6, 0.05, 0.05, 'wood', { pos: [0, y, 1.75] });
  for (let i = 0; i < 3; i++) b.box(0.07, 0.6, 0.07, 'darkWood', { pos: [1.8, 0.3, 0.4 + i * 0.6] });
  for (const y of [0.25, 0.5]) b.box(0.05, 0.05, 1.4, 'wood', { pos: [1.8, y, 1.05] });
  // trough + hay
  b.box(1.0, 0.3, 0.35, 'wood', { pos: [-1.1, 0.15, 1.1] });
  b.box(0.9, 0.04, 0.27, 'water', { pos: [-1.1, 0.29, 1.1] });
  hayBale(b, 1.1, 0.9, 0, 0.3); hayBale(b, 1.3, 0.6, 0, 1.6);
  const flags = [flagPole(b, -1.75, 0.5, 2.8, 0)];
  return { geo: b.build(), flags, height: 3.2 };
};

B.blacksmith = () => {
  const b = new MatBuilder();
  b.box(2.9, 0.15, 2.9, 'cobble', { pos: [0, 0.07, 0] });
  b.box(2.4, 1.5, 1.5, 'stone', { pos: [0, 0.9, -0.55] });
  b.gable(2.8, 2.6, 0.95, 'shingle', { pos: [0, 1.65, -0.1] }, 'stone');
  for (const x of [-1.1, 1.1]) b.box(0.15, 1.5, 0.15, 'darkWood', { pos: [x, 0.9, 1.05] });
  b.box(2.4, 0.15, 0.15, 'darkWood', { pos: [0, 1.6, 1.05] });
  // chimney / forge
  b.box(0.6, 3.1, 0.6, 'stone', { pos: [0.75, 1.6, -0.75] });
  b.box(0.7, 0.1, 0.7, 'stone', { pos: [0.75, 3.15, -0.75] });
  b.box(0.7, 0.6, 0.5, 'stone', { pos: [0.75, 0.45, -0.1] });
  b.box(0.45, 0.25, 0.1, 'glowHot', { pos: [0.75, 0.55, 0.16] });
  // anvil
  b.box(0.2, 0.3, 0.2, 'darkWood', { pos: [-0.3, 0.3, 0.5] });
  b.box(0.42, 0.12, 0.18, 'metal', { pos: [-0.3, 0.5, 0.5] });
  b.cone(0.08, 0.16, 6, 'metal', { pos: [-0.57, 0.5, 0.5], rot: [0, 0, Math.PI / 2] });
  // grindstone, weapons display
  b.cyl(0.25, 0.25, 0.08, 12, 'stone', { pos: [-0.95, 0.45, 0.6], rot: [0, 0, Math.PI / 2] });
  b.box(0.04, 0.6, 0.04, 'darkWood', { pos: [-0.95, 0.3, 0.45] });
  for (let i = 0; i < 3; i++) b.box(0.04, 0.5, 0.01, 'metal', { pos: [-0.6 + i * 0.3, 1.1, -0.18], rot: [0, 0, 0.05] });
  b.cyl(0.18, 0.18, 0.04, 10, 'team', { pos: [0.1, 1.1, -0.18], rot: [Math.PI / 2, 0, 0] });
  barrel(b, 1.2, 0.8, 0.15, 0.8);
  return { geo: b.build(), smoke: [[0.75, 3.3, -0.75]], height: 3.3, forge: [0.75, 0.6, 0.2] };
};

B.siegeWorkshop = () => {
  const b = new MatBuilder();
  b.box(3.8, 0.06, 3.8, 'dirtpad', { pos: [0, 0.03, 0] });
  for (const x of [-1.6, 0, 1.6]) for (const z of [-1.5, 0.5]) b.box(0.18, 2.4, 0.18, 'darkWood', { pos: [x, 1.2, z] });
  b.box(3.5, 0.15, 2.3, 'darkWood', { pos: [0, 2.4, -0.5] });
  b.gable(3.9, 2.8, 1.2, 'roof', { pos: [0, 2.45, -0.5] }, 'wood');
  b.box(3.3, 1.8, 0.08, 'wood', { pos: [0, 1.0, -1.55] });
  // crane
  b.box(0.15, 3.4, 0.15, 'wood', { pos: [1.5, 1.7, 1.4] });
  b.box(0.12, 0.12, 2.0, 'wood', { pos: [1.5, 3.3, 0.7], rot: [0.2, 0, 0] });
  b.box(0.02, 1.3, 0.02, 'rope', { pos: [1.5, 2.5, 0.0] });
  b.box(0.3, 0.3, 0.3, 'stone', { pos: [1.5, 1.7, 0.0] });
  // half built wheel & beams
  b.add(PRIM.torus(0.5, 0.06, 4, 14), 'wood', { pos: [-0.8, 0.5, 1.2], rot: [0, 0.3, 0] });
  for (let i = 0; i < 4; i++) b.box(0.06, 1.0, 0.06, 'darkWood', { pos: [-0.8, 0.5, 1.2], rot: [0, 0.3, (i * Math.PI) / 4] });
  for (let i = 0; i < 4; i++) b.box(2.4, 0.18, 0.18, i % 2 ? 'wood' : 'darkWood', { pos: [0, 0.09 + Math.floor(i / 2) * 0.18, -0.6 + (i % 2) * 0.22] });
  const flags = [flagPole(b, -1.75, 1.7, 3.0, 0)];
  return { geo: b.build(), flags, height: 3.7 };
};

B.market = () => {
  const b = new MatBuilder();
  b.box(3.9, 0.12, 3.9, 'cobble', { pos: [0, 0.06, 0] });
  const stalls = [[-1.1, -1.1, 0], [1.1, -1.1, 0], [-1.1, 1.1, Math.PI], [1.1, 1.1, Math.PI]];
  for (const [x, z, r] of stalls) {
    const c = Math.cos(r), s = Math.sin(r);
    for (const [px, pz] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) b.box(0.07, 1.3, 0.07, 'darkWood', { pos: [x + px * c - pz * s, 0.65, z + px * s + pz * c] });
    b.box(1.3, 0.08, 0.9, 'wood', { pos: [x, 0.6, z] });
    for (let i = 0; i < 4; i++) b.box(0.33, 0.04, 1.05, i % 2 ? 'team' : 'white', { pos: [x + (-0.5 + i * 0.33) * c, 1.38, z + (-0.5 + i * 0.33) * s], rot: [0.35 * (r ? -1 : 1), r, 0] });
    for (let i = 0; i < 3; i++) b.sphere(0.1, i === 0 ? 'crop' : i === 1 ? 'hay' : 'gold', { pos: [x - 0.35 + i * 0.35, 0.72, z] }, 8, 6);
  }
  // central well/fountain
  b.cyl(0.45, 0.5, 0.45, 14, 'stone', { pos: [0, 0.32, 0] });
  b.cyl(0.38, 0.38, 0.05, 14, 'water', { pos: [0, 0.5, 0] });
  b.cyl(0.08, 0.1, 0.8, 8, 'stone', { pos: [0, 0.75, 0] });
  b.sphere(0.14, 'gold', { pos: [0, 1.2, 0] });
  barrel(b, -1.8, 0, 0, 0.8); barrel(b, 1.8, 0.1, 0, 0.8); crate(b, 1.75, -0.4, 0, 0.3); crate(b, -1.75, 0.4, 0, 0.3, 0.4);
  const flags = [flagPole(b, 0, 1.85, 3.0, 0)];
  return { geo: b.build(), flags, height: 3.0 };
};

B.tower = () => {
  const b = new MatBuilder();
  b.box(1.9, 0.3, 1.9, 'stone', { pos: [0, 0.15, 0] });
  b.box(1.45, 3.6, 1.45, 'stone', { pos: [0, 2.0, 0] });
  b.box(1.7, 0.15, 1.7, 'stone', { pos: [0, 3.85, 0] });
  // wooden hoarding
  b.box(1.95, 0.75, 1.95, 'wood', { pos: [0, 4.3, 0] });
  for (const [x, z] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) b.box(0.1, 0.9, 0.1, 'darkWood', { pos: [x, 4.3, z] });
  b.box(1.0, 0.18, 0.06, 'dark', { pos: [0, 4.35, 0.99] });
  b.box(0.06, 0.18, 1.0, 'dark', { pos: [0.99, 4.35, 0] });
  b.hip(2.3, 2.3, 1.4, 'roofBlue', { pos: [0, 4.65, 0] });
  b.sphere(0.08, 'gold', { pos: [0, 6.1, 0] });
  for (const y of [1.6, 2.8]) b.box(0.08, 0.35, 0.05, 'dark', { pos: [0, y, 0.74] });
  door(b, 0, 0.73, 0.45, 0.8, 1, 0.3);
  hangingBanner(b, 0.45, 3.5, 0.73, 0.32, 0.8);
  const flags = [flagPole(b, 0, 0, 0.8, 6.1)];
  return { geo: b.build(), flags, height: 6.9 };
};

B.keep = () => {
  const b = new MatBuilder();
  b.box(4.9, 0.4, 4.9, 'stone', { pos: [0, 0.2, 0] });
  // curtain base
  b.box(4.4, 1.6, 4.4, 'stone', { pos: [0, 1.2, 0] });
  b.crenels(4.4, 4.4, 2.0, 'stone');
  // donjon
  b.box(2.9, 5.0, 2.9, 'stone', { pos: [0, 3.0, -0.2] });
  b.box(3.15, 0.2, 3.15, 'stone', { pos: [0, 5.6, -0.2] });
  b.crenels(3.15, 3.15, 5.7, 'stone', { pos: [0, 0, -0.2] }, 0.32, 0.26, 0.45, 0.3);
  b.hip(2.4, 2.4, 1.6, 'roofBlue', { pos: [0, 5.7, -0.2] });
  // corner towers
  for (const [x, z] of [[-2.05, -2.05], [2.05, -2.05], [-2.05, 2.05], [2.05, 2.05]]) {
    b.cyl(0.62, 0.72, 3.8, 12, 'stone', { pos: [x, 1.9, z] });
    b.cyl(0.78, 0.66, 0.35, 12, 'stone', { pos: [x, 3.9, z] });
    b.cone(0.84, 1.7, 12, 'roofBlue', { pos: [x, 4.9, z] });
    b.sphere(0.07, 'gold', { pos: [x, 5.78, z] });
    b.box(0.08, 0.35, 0.05, 'dark', { pos: [x, 2.6, z + (z > 0 ? 0.65 : -0.65)] });
  }
  // gatehouse with portcullis
  b.box(1.4, 2.4, 0.7, 'stone', { pos: [0, 1.4, 2.25] });
  b.crenels(1.4, 0.7, 2.6, 'stone', { pos: [0, 0, 2.25] }, 0.25, 0.2, 0.35, 0.2);
  b.box(0.8, 1.2, 0.08, 'dark', { pos: [0, 0.9, 2.62] });
  for (let i = 0; i < 5; i++) b.box(0.04, 1.2, 0.04, 'metal', { pos: [-0.32 + i * 0.16, 0.9, 2.66] });
  for (let i = 0; i < 4; i++) b.box(0.8, 0.04, 0.04, 'metal', { pos: [0, 0.45 + i * 0.3, 2.66] });
  // windows & banners
  for (const y of [3.0, 4.3]) for (const x of [-0.7, 0.7]) b.box(0.12, 0.45, 0.05, 'glow', { pos: [x, y, 1.26] });
  hangingBanner(b, -0.8, 5.4, 1.26, 0.55, 1.7);
  hangingBanner(b, 0.8, 5.4, 1.26, 0.55, 1.7);
  const flags = [flagPole(b, 0, -0.2, 1.6, 7.3), flagPole(b, -2.05, 2.05, 0.8, 5.8), flagPole(b, 2.05, 2.05, 0.8, 5.8)];
  return { geo: b.build(), flags, height: 9.0 };
};

B.wonder = () => {
  const b = new MatBuilder();
  b.box(6.9, 0.3, 6.9, 'cobble', { pos: [0, 0.15, 0] });
  b.box(6.4, 0.4, 6.4, 'stone', { pos: [0, 0.5, 0] });
  // nave
  b.box(2.6, 4.2, 5.4, 'stone', { pos: [0, 2.8, -0.4] });
  b.gable(5.6, 3.2, 2.2, 'roofBlue', { pos: [0, 4.9, -0.4], rot: [0, Math.PI / 2, 0] }, 'stone');
  // aisles
  for (const x of [-1.85, 1.85]) {
    b.box(1.1, 2.5, 5.0, 'stone', { pos: [x, 1.95, -0.4] });
    b.add(PRIM.box(1.4, 0.1, 5.2), 'roofBlue', { pos: [x, 3.3, -0.4], rot: [0, 0, x > 0 ? -0.35 : 0.35] });
    // flying buttresses
    for (let i = 0; i < 4; i++) {
      const z = -2.4 + i * 1.3;
      b.box(0.25, 3.2, 0.3, 'stone', { pos: [x * 1.55, 1.9, z] });
      b.box(0.18, 1.6, 0.25, 'stone', { pos: [x * 1.2, 3.6, z], rot: [0, 0, x > 0 ? 0.9 : -0.9] });
      b.cone(0.16, 0.6, 6, 'stone', { pos: [x * 1.55, 3.8, z] });
      b.box(0.3, 1.5, 0.05, 'glowBlue', { pos: [x * 0.9 + (x > 0 ? 0.1 : -0.1), 2.2, z + 0.6], rot: [0, Math.PI / 2, 0] });
    }
  }
  // transept
  b.box(5.2, 3.6, 1.6, 'stone', { pos: [0, 2.5, -1.4] });
  b.gable(5.4, 2.0, 1.6, 'roofBlue', { pos: [0, 4.3, -1.4] }, 'stone');
  // crossing tower + spire
  b.box(1.5, 2.2, 1.5, 'stone', { pos: [0, 6.0, -1.4] });
  b.crenels(1.6, 1.6, 7.1, 'stone', { pos: [0, 0, -1.4] }, 0.2, 0.18, 0.3, 0.18);
  b.cone(0.95, 4.2, 8, 'roofBlue', { pos: [0, 9.2, -1.4] });
  b.sphere(0.18, 'gold', { pos: [0, 11.4, -1.4] });
  b.box(0.06, 0.7, 0.06, 'gold', { pos: [0, 11.8, -1.4] });
  b.box(0.4, 0.06, 0.06, 'gold', { pos: [0, 11.85, -1.4] });
  // facade twin towers
  for (const x of [-1.55, 1.55]) {
    b.box(1.3, 6.4, 1.3, 'stone', { pos: [x, 3.9, 2.35] });
    b.box(1.45, 0.2, 1.45, 'stone', { pos: [x, 7.2, 2.35] });
    b.cone(0.85, 3.4, 8, 'roofBlue', { pos: [x, 9.0, 2.35] });
    for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) b.cone(0.12, 0.8, 6, 'stone', { pos: [x + dx, 7.7, 2.35 + dz] });
    b.sphere(0.13, 'gold', { pos: [x, 10.8, 2.35] });
    for (const y of [2.5, 4.5, 6.0]) b.box(0.25, 0.7, 0.05, 'glowBlue', { pos: [x, y, 3.02] });
  }
  b.box(1.9, 4.8, 0.7, 'stone', { pos: [0, 3.1, 2.4] });
  b.cyl(0.65, 0.65, 0.1, 16, 'glowBlue', { pos: [0, 4.3, 2.78], rot: [Math.PI / 2, 0, 0] });
  b.add(PRIM.torus(0.68, 0.07, 6, 18), 'stone', { pos: [0, 4.3, 2.8] });
  for (let i = 0; i < 8; i++) b.box(0.04, 1.3, 0.04, 'stone', { pos: [0, 4.3, 2.82], rot: [0, 0, (i * Math.PI) / 8] });
  b.gable(1.9, 0.8, 0.9, 'stone', { pos: [0, 5.5, 2.4] });
  // portal
  b.box(1.0, 1.9, 0.1, 'darkWood', { pos: [0, 1.65, 2.8] });
  b.cyl(0.5, 0.5, 0.12, 12, 'darkWood', { pos: [0, 2.6, 2.8], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 3; i++) b.box(0.15, 2.6 - i * 0.2, 0.2, 'gold', { pos: [-0.62 - i * 0.12, 1.9, 2.82 - i * 0.04] });
  for (let i = 0; i < 3; i++) b.box(0.15, 2.6 - i * 0.2, 0.2, 'gold', { pos: [0.62 + i * 0.12, 1.9, 2.82 - i * 0.04] });
  b.box(2.6, 0.15, 0.8, 'stone', { pos: [0, 0.75, 3.3] });
  hangingBanner(b, -1.55, 6.6, 3.0, 0.6, 2.0);
  hangingBanner(b, 1.55, 6.6, 3.0, 0.6, 2.0);
  // apse
  b.cyl(1.3, 1.3, 3.6, 10, 'stone', { pos: [0, 2.5, -3.1] });
  b.cone(1.45, 1.6, 10, 'roofBlue', { pos: [0, 5.1, -3.1] });
  const flags = [flagPole(b, -1.55, 2.35, 1.2, 10.9), flagPole(b, 1.55, 2.35, 1.2, 10.9)];
  return { geo: b.build(), flags, height: 12.5 };
};

B.shrine = () => {
  const b = new MatBuilder();
  b.cyl(1.6, 1.75, 0.2, 18, 'cobble', { pos: [0, 0.1, 0] });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    b.add(jitter(PRIM.box(0.35, 1.5, 0.25), 0.05, i), 'stone', { pos: [Math.cos(a) * 1.35, 0.8, Math.sin(a) * 1.35], rot: [0, -a, (i % 2 ? 0.06 : -0.05)] });
    if (i % 2 === 0) b.box(0.08, 0.5, 0.02, 'glowRune', { pos: [Math.cos(a) * 1.22, 0.9, Math.sin(a) * 1.22], rot: [0, -a + Math.PI / 2, 0] });
  }
  b.cyl(0.45, 0.55, 0.5, 8, 'stone', { pos: [0, 0.35, 0] });
  b.add(PRIM.ico(0.3, 0), 'glowRune', { pos: [0, 1.0, 0], scale: [0.8, 1.7, 0.8] });
  return { geo: b.build(), height: 2.0 };
};

export function buildScaffold(size) {
  const b = new MatBuilder();
  const h = Math.max(1.6, size * 0.75), hs = size / 2 - 0.1;
  for (const x of [-hs, 0, hs]) for (const z of [-hs, 0, hs]) if (x !== 0 || z !== 0) b.box(0.07, h, 0.07, 'wood', { pos: [x, h / 2, z] });
  for (const y of [h * 0.35, h * 0.7, h]) {
    b.box(size - 0.2, 0.05, 0.05, 'wood', { pos: [0, y, -hs] }); b.box(size - 0.2, 0.05, 0.05, 'wood', { pos: [0, y, hs] });
    b.box(0.05, 0.05, size - 0.2, 'wood', { pos: [-hs, y, 0] }); b.box(0.05, 0.05, size - 0.2, 'wood', { pos: [hs, y, 0] });
  }
  b.box(size - 0.1, 0.04, size - 0.1, 'dirtpad', { pos: [0, 0.03, 0] });
  return b.build();
}

export function buildRubble(size) {
  const b = new MatBuilder();
  const n = Math.round(size * size * 1.2);
  let s = size * 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * size * 0.9, z = (rnd() - 0.5) * size * 0.9;
    if (rnd() < 0.6) b.add(PRIM.dodeca(0.15 + rnd() * 0.25), 'stone', { pos: [x, 0.08, z], rot: [rnd() * 3, rnd() * 3, 0] });
    else b.box(0.1, 0.1, 0.6 + rnd() * 0.8, 'darkWood', { pos: [x, 0.08, z], rot: [rnd() * 0.3, rnd() * 3, 0] });
  }
  b.box(size * 0.95, 0.04, size * 0.95, 'dark', { pos: [0, 0.02, 0] });
  return b.build();
}

export function buildBuildingModels() {
  const M = {};
  for (const k of Object.keys(B)) {
    if (k === 'house') { M.house = [B.house(0), B.house(1), B.house(2)]; continue; }
    M[k] = [B[k]()];
  }
  return M;
}

// ---------------------------------------------------------------- nature (vertex colored)
export function buildNatureGeometries() {
  const N = {};
  // oak
  {
    const b = new UnitBuilder();
    b.cyl(0.13, 0.22, 1.9, 7, { pos: [0, 0.95, 0], color: '#5a4030' });
    b.cyl(0.05, 0.09, 0.9, 5, { pos: [0.3, 1.7, 0.05], rot: [0, 0, -0.8], color: '#5a4030' });
    b.cyl(0.05, 0.09, 0.8, 5, { pos: [-0.25, 1.8, -0.1], rot: [0.3, 0, 0.8], color: '#5a4030' });
    const cs = [[0, 2.55, 0, 0.95], [0.55, 2.2, 0.2, 0.7], [-0.5, 2.3, -0.2, 0.72], [0.1, 2.15, -0.55, 0.68], [-0.1, 2.2, 0.55, 0.66], [0.15, 3.05, 0.05, 0.62]];
    const greens = ['#4e7a2e', '#5b8a34', '#46702a', '#64913a', '#3f6626', '#6a9a40'];
    cs.forEach(([x, y, z, r], i) => b.add(jitter(PRIM.ico(r, 1), r * 0.25, i + 1), { pos: [x, y, z], color: greens[i % greens.length], scale: [1, 0.85, 1] }));
    N.oak = b.build();
  }
  // pine
  {
    const b = new UnitBuilder();
    b.cyl(0.08, 0.17, 3.4, 6, { pos: [0, 1.7, 0], color: '#4a3424' });
    const layers = 5;
    for (let i = 0; i < layers; i++) {
      const r = 1.15 - i * 0.2, y = 1.15 + i * 0.62;
      b.add(jitter(PRIM.cone(r, 1.15, 9), 0.08, i + 20), { pos: [0, y, 0], color: i % 2 ? '#2f5a34' : '#2a5030' });
    }
    N.pine = b.build();
  }
  // birch
  {
    const b = new UnitBuilder();
    b.cyl(0.08, 0.12, 2.6, 6, { pos: [0, 1.3, 0], color: '#e8e4da' });
    for (let i = 0; i < 6; i++) b.box(0.13, 0.04, 0.13, { pos: [0, 0.4 + i * 0.35, 0], rot: [0, i, 0], color: '#2a2622' });
    const cs = [[0, 2.8, 0, 0.62], [0.35, 2.4, 0.1, 0.5], [-0.3, 2.5, -0.15, 0.5], [0.05, 3.25, 0.0, 0.45]];
    cs.forEach(([x, y, z, r], i) => b.add(jitter(PRIM.ico(r, 1), r * 0.3, i + 40), { pos: [x, y, z], color: i % 2 ? '#8aae4a' : '#9cbc56', scale: [0.9, 1.1, 0.9] }));
    N.birch = b.build();
  }
  // stump
  {
    const b = new UnitBuilder();
    b.cyl(0.18, 0.24, 0.32, 8, { pos: [0, 0.16, 0], color: '#5a4030' });
    b.cyl(0.17, 0.17, 0.02, 8, { pos: [0, 0.33, 0], color: '#c8a678' });
    N.stump = b.build();
  }
  // berry bush
  {
    const b = new UnitBuilder();
    b.add(jitter(PRIM.ico(0.4, 1), 0.1, 51), { pos: [0, 0.35, 0], color: '#3f6a2a', scale: [1.1, 0.8, 1.1] });
    b.add(jitter(PRIM.ico(0.3, 1), 0.08, 52), { pos: [0.25, 0.3, 0.15], color: '#4a7a30' });
    b.add(jitter(PRIM.ico(0.28, 1), 0.08, 53), { pos: [-0.22, 0.28, -0.12], color: '#467230' });
    let s = 3;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2, r = 0.3 + rnd() * 0.18, y = 0.25 + rnd() * 0.35;
      b.sphere(0.045, { pos: [Math.cos(a) * r, y, Math.sin(a) * r], color: i % 3 ? '#b01e3a' : '#5a2a8a', rough: 0.3 }, 6, 4);
    }
    N.berry = b.build();
  }
  // gold deposit
  {
    const b = new UnitBuilder();
    const rocks = [[0, 0.35, 0, 0.75], [0.7, 0.25, 0.4, 0.5], [-0.65, 0.25, 0.3, 0.55], [0.3, 0.2, -0.7, 0.5], [-0.4, 0.22, -0.6, 0.45]];
    rocks.forEach(([x, y, z, r], i) => b.add(jitter(PRIM.dodeca(r), r * 0.2, i + 60), { pos: [x, y, z], color: i % 2 ? '#6e655a' : '#5f574d', scale: [1, 0.75, 1], flat: true }));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + i, r = 0.25 + (i % 4) * 0.2;
      b.add(PRIM.ico(0.12 + (i % 3) * 0.05, 0), { pos: [Math.cos(a) * r, 0.45 + (i % 3) * 0.12, Math.sin(a) * r], rot: [i, i * 2, 0], color: '#f2c234', metal: 1, rough: 0.28, flat: true });
    }
    N.gold = b.build();
  }
  // stone deposit
  {
    const b = new UnitBuilder();
    const rocks = [[0, 0.4, 0, 0.7], [0.7, 0.3, 0.35, 0.55], [-0.65, 0.3, 0.3, 0.55], [0.35, 0.25, -0.65, 0.5], [-0.35, 0.28, -0.6, 0.5], [0.1, 0.85, 0.1, 0.4]];
    rocks.forEach(([x, y, z, r], i) => b.add(jitter(PRIM.dodeca(r), r * 0.15, i + 80), { pos: [x, y, z], color: ['#b5b0a6', '#c8c3b8', '#a5a096'][i % 3], scale: [1, 0.85, 1], flat: true }));
    for (let i = 0; i < 6; i++) b.box(0.3, 0.2, 0.22, { pos: [-0.9 + i * 0.35, 0.1, 0.85], rot: [0, i * 0.4, 0], color: '#cfcac0' });
    N.stone = b.build();
  }
  // rocks decor
  {
    const b = new UnitBuilder();
    b.add(jitter(PRIM.dodeca(0.3), 0.08, 90), { pos: [0, 0.12, 0], color: '#8a857b', scale: [1, 0.6, 1], flat: true });
    b.add(jitter(PRIM.dodeca(0.18), 0.05, 91), { pos: [0.3, 0.06, 0.1], color: '#77726a', scale: [1, 0.6, 1], flat: true });
    N.rock = b.build();
  }
  // bush decor
  {
    const b = new UnitBuilder();
    b.add(jitter(PRIM.ico(0.35, 1), 0.1, 95), { pos: [0, 0.25, 0], color: '#4a6e2c', scale: [1.2, 0.7, 1] });
    b.add(jitter(PRIM.ico(0.25, 1), 0.08, 96), { pos: [0.3, 0.2, 0.1], color: '#5a7e34', scale: [1, 0.7, 1] });
    N.bush = b.build();
  }
  // flowers decor
  {
    const b = new UnitBuilder();
    const cols = ['#f4e04a', '#f2f2f0', '#c87ad8', '#e85a4a'];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.1 + (i % 3) * 0.12;
      b.cyl(0.008, 0.008, 0.22, 3, { pos: [Math.cos(a) * r, 0.11, Math.sin(a) * r], color: '#4a7a2a' });
      b.sphere(0.035, { pos: [Math.cos(a) * r, 0.23, Math.sin(a) * r], color: cols[i % 4] }, 5, 3);
    }
    N.flowers = b.build();
  }
  return N;
}
