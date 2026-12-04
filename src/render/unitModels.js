// Procedural low-poly models for units, animals, siege engines and carried props.
// Convention: model faces +Z, right side is -X. Parts: 1/2 legs, 3 right arm, 4 left arm,
// 6-9 quadruped legs, 10 ram log, 11 wheels, 12 throwing arm, 13 tail/plume.
import * as THREE from 'three';
import { UnitBuilder, PRIM, rotAboutX, jitter } from './builder.js';

const SKINS = ['#e9b98f', '#d9a479', '#c58c62', '#f0c8a0', '#a8714a'];
const HAIR = ['#3b2414', '#6b4423', '#1e1712', '#a8743a', '#c9a25e', '#5a3620'];

const R_SHOULDER = [-0.23, 0.9, 0];
const L_SHOULDER = [0.23, 0.9, 0];
const R_HAND = [-0.23, 0.58, 0.02];
const L_HAND = [0.23, 0.58, 0.02];

// ---------------------------------------------------------------- humanoid
function humanoid(b, o) {
  const skin = o.skin || SKINS[0];
  const legsCol = o.legs || '#5b4a3a';
  const boots = o.boots || '#3a2a1c';
  const yo = o.y || 0; // vertical offset (for riders)
  const seated = !!o.seated;
  const mat = o.armor || 'cloth';
  const torsoCol = o.torso || '#7a5c3c';
  const metal = { rough: 0.38, metal: 0.85 };
  const mail = { rough: 0.55, metal: 0.7 };

  // legs
  if (!seated) {
    for (const [side, part] of [[1, 1], [-1, 2]]) {
      const x = 0.085 * side, piv = [x, 0.53, 0];
      b.box(0.13, 0.13, 0.21, { pos: [x, 0.065, 0.03], color: boots, part, pivot: piv, flat: true });
      b.box(0.12, 0.44, 0.13, { pos: [x, 0.33, 0], color: mat === 'plate' ? '#9aa1aa' : legsCol, part, pivot: piv, ...(mat === 'plate' ? metal : {}) });
      if (mat === 'plate' || mat === 'mail') b.box(0.135, 0.09, 0.14, { pos: [x, 0.36, 0.01], color: '#b7bdc4', part, pivot: piv, ...metal });
    }
  } else {
    // seated legs straddling the saddle
    for (const side of [1, -1]) {
      b.box(0.13, 0.12, 0.4, { pos: [0.2 * side, yo + 0.5, 0.12], color: legsCol, rot: [0.25, 0, 0] });
      b.box(0.12, 0.42, 0.13, { pos: [0.25 * side, yo + 0.28, 0.3], color: legsCol, rot: [-0.15, 0, 0] });
      b.box(0.13, 0.12, 0.2, { pos: [0.25 * side, yo + 0.06, 0.34], color: boots });
    }
  }
  // skirt / tunic lower
  const skirtLen = o.female ? 0.5 : (mat === 'mail' ? 0.34 : 0.24);
  b.cyl(0.18, o.female ? 0.27 : 0.22, skirtLen, 10, { pos: [0, yo + 0.62 - skirtLen / 2, 0], color: o.skirt || torsoCol, scale: [1, 1, 0.85], ...(mat === 'mail' ? mail : {}) });
  // torso
  if (mat === 'plate') {
    b.cyl(0.2, 0.17, 0.38, 10, { pos: [0, yo + 0.78, 0], color: '#aeb5be', scale: [1, 1, 0.78], ...metal });
    b.sphere(0.09, { pos: [-0.2, yo + 0.93, 0], color: '#c4cad1', scale: [1.1, 0.8, 1.1], ...metal });
    b.sphere(0.09, { pos: [0.2, yo + 0.93, 0], color: '#c4cad1', scale: [1.1, 0.8, 1.1], ...metal });
  } else if (mat === 'mail') {
    b.cyl(0.2, 0.17, 0.38, 10, { pos: [0, yo + 0.78, 0], color: '#8d939a', scale: [1, 1, 0.78], ...mail });
  } else {
    b.cyl(0.2, 0.17, 0.38, 10, { pos: [0, yo + 0.78, 0], color: torsoCol, scale: [1, 1, 0.78] });
  }
  if (o.gambeson) { // quilted lines
    for (let i = 0; i < 3; i++) b.cyl(0.203, 0.2, 0.02, 10, { pos: [0, yo + 0.66 + i * 0.1, 0], color: shade(torsoCol, 0.75), scale: [1, 1, 0.78] });
  }
  // tabard (team colored)
  if (o.tabard) {
    b.box(0.3, 0.52, 0.04, { pos: [0, yo + 0.66, 0.135], team: true, teamShade: 1 });
    b.box(0.3, 0.52, 0.04, { pos: [0, yo + 0.66, -0.135], team: true, teamShade: 0.85 });
    b.box(0.31, 0.035, 0.045, { pos: [0, yo + 0.415, 0.137], color: '#d9b04a', rough: 0.4, metal: 0.8 });
    if (o.cross) { b.box(0.05, 0.3, 0.012, { pos: [0, yo + 0.72, 0.16], color: '#f3ecd8' }); b.box(0.2, 0.05, 0.012, { pos: [0, yo + 0.77, 0.16], color: '#f3ecd8' }); }
  }
  if (o.sash) b.box(0.42, 0.08, 0.3, { pos: [0, yo + 0.8, 0], rot: [0, 0, 0.7], team: true });
  // belt
  b.cyl(0.185, 0.185, 0.05, 10, { pos: [0, yo + 0.61, 0], color: '#3d2816', scale: [1, 1, 0.82] });
  b.box(0.06, 0.05, 0.02, { pos: [0, yo + 0.61, 0.155], color: '#d9b04a', rough: 0.3, metal: 1 });
  if (o.pouch) b.box(0.08, 0.1, 0.06, { pos: [0.13, yo + 0.55, 0.1], color: '#5e3d22' });
  // cape
  if (o.cape) {
    b.box(0.36, 0.62, 0.03, { pos: [0, yo + 0.62, -0.17], rot: [0.12, 0, 0], team: true, teamShade: 0.8 });
    b.box(0.38, 0.05, 0.08, { pos: [0, yo + 0.93, -0.14], color: '#d9b04a', rough: 0.35, metal: 0.9 });
  }
  // arms
  for (const [side, part, piv] of [[-1, 3, R_SHOULDER], [1, 4, L_SHOULDER]]) {
    const pv = [piv[0], piv[1] + yo, piv[2]];
    const sleeve = mat === 'plate' ? '#aeb5be' : mat === 'mail' ? '#8d939a' : (o.sleeve || torsoCol);
    const mm = mat === 'plate' ? metal : mat === 'mail' ? mail : {};
    b.sphere(0.075, { pos: [0.21 * side, yo + 0.91, 0], color: sleeve, part, pivot: pv, ...mm });
    b.box(0.095, 0.32, 0.095, { pos: [0.23 * side, yo + 0.75, 0], color: sleeve, part, pivot: pv, ...mm });
    b.sphere(0.055, { pos: [0.23 * side, yo + 0.57, 0.015], color: o.gloves || skin, part, pivot: pv });
  }
  // neck + head
  b.cyl(0.05, 0.055, 0.07, 6, { pos: [0, yo + 0.975, 0], color: skin });
  b.sphere(0.115, { pos: [0, yo + 1.08, 0], color: skin, scale: [1, 1.08, 1] }, 10, 8);
  b.box(0.032, 0.05, 0.05, { pos: [0, yo + 1.065, 0.115], color: shade(skin, 0.9) });
  b.box(0.025, 0.018, 0.01, { pos: [0.042, yo + 1.1, 0.106], color: '#1a120c' });
  b.box(0.025, 0.018, 0.01, { pos: [-0.042, yo + 1.1, 0.106], color: '#1a120c' });
  if (o.beard) b.sphere(0.075, { pos: [0, yo + 1.0, 0.07], color: o.hair || HAIR[0], scale: [1.1, 0.9, 0.7] });
  const hair = o.hair || HAIR[0];
  helmet(b, o.helmet || 'hair', hair, yo, o);
}

function shade(hex, k) {
  const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString();
}

function helmet(b, kind, hair, yo, o) {
  const metal = { rough: 0.35, metal: 0.88 };
  const y = yo + 1.08;
  switch (kind) {
    case 'hair':
      b.sphere(0.122, { pos: [0, y + 0.03, -0.012], color: hair, scale: [1.04, 0.78, 1.04] }, 10, 6);
      break;
    case 'bun':
      b.sphere(0.122, { pos: [0, y + 0.03, -0.012], color: hair, scale: [1.04, 0.8, 1.04] }, 10, 6);
      b.sphere(0.06, { pos: [0, y + 0.06, -0.12], color: hair });
      b.box(0.26, 0.05, 0.22, { pos: [0, y + 0.085, -0.01], color: '#ece3cc' });
      break;
    case 'strawhat':
      b.sphere(0.122, { pos: [0, y + 0.02, -0.01], color: hair, scale: [1.04, 0.78, 1.04] }, 10, 6);
      b.cyl(0.24, 0.26, 0.025, 12, { pos: [0, y + 0.07, 0], color: '#d6b46a' });
      b.cyl(0.1, 0.13, 0.11, 10, { pos: [0, y + 0.13, 0], color: '#c9a55a' });
      b.cyl(0.132, 0.132, 0.025, 10, { pos: [0, y + 0.09, 0], team: true });
      break;
    case 'hood':
      b.sphere(0.138, { pos: [0, y + 0.015, -0.01], team: true, scale: [1, 1.05, 1.05] }, 10, 8);
      b.cone(0.07, 0.25, 6, { pos: [0, y + 0.03, -0.2], rot: [-1.2, 0, 0], team: true, teamShade: 0.85 });
      b.cyl(0.2, 0.26, 0.12, 10, { pos: [0, yo + 0.94, 0], team: true, teamShade: 0.9 });
      b.box(0.2, 0.16, 0.05, { pos: [0, y - 0.005, 0.105], color: o.skin || SKINS[0] });
      break;
    case 'cap':
      b.sphere(0.125, { pos: [0, y + 0.04, 0], team: true, scale: [1.05, 0.65, 1.1] }, 10, 6);
      b.box(0.02, 0.2, 0.02, { pos: [-0.08, y + 0.15, -0.06], rot: [-0.5, 0, 0.3], color: '#f2efe6' });
      b.sphere(0.122, { pos: [0, y - 0.01, -0.03], color: hair, scale: [1.04, 0.7, 1.0] }, 8, 6);
      break;
    case 'kettle':
      b.sphere(0.13, { pos: [0, y + 0.035, 0], color: '#8f969e', scale: [1, 0.8, 1], ...metal }, 10, 6);
      b.cyl(0.22, 0.23, 0.025, 14, { pos: [0, y + 0.04, 0], color: '#7d848c', ...metal });
      break;
    case 'nasal':
      b.cone(0.13, 0.2, 10, { pos: [0, y + 0.12, 0], color: '#9aa1a9', ...metal });
      b.cyl(0.132, 0.132, 0.05, 10, { pos: [0, y + 0.03, 0], color: '#c2a24a', rough: 0.35, metal: 0.9 });
      b.box(0.03, 0.09, 0.02, { pos: [0, y - 0.01, 0.125], color: '#8f969e', ...metal });
      b.cyl(0.14, 0.16, 0.12, 10, { pos: [0, yo + 0.95, 0], color: '#7f868e', rough: 0.55, metal: 0.7 }); // aventail
      break;
    case 'greathelm':
      b.cyl(0.135, 0.14, 0.25, 12, { pos: [0, y + 0.02, 0], color: '#a8afb7', ...metal });
      b.cyl(0.136, 0.136, 0.03, 12, { pos: [0, y + 0.15, 0], color: '#a8afb7', ...metal });
      b.box(0.18, 0.022, 0.02, { pos: [0, y + 0.04, 0.132], color: '#111' });
      b.box(0.022, 0.12, 0.015, { pos: [0, y - 0.02, 0.137], color: '#c9a548', metal: 0.9, rough: 0.3 });
      if (o.crest) b.box(0.03, 0.12, 0.22, { pos: [0, y + 0.22, 0], team: true });
      break;
    case 'sallet':
      b.sphere(0.135, { pos: [0, y + 0.03, -0.01], color: '#c6ccd3', scale: [1, 0.95, 1.15], ...metal }, 12, 8);
      b.box(0.2, 0.06, 0.06, { pos: [0, y - 0.03, 0.11], color: '#c6ccd3', ...metal });
      b.box(0.18, 0.018, 0.02, { pos: [0, y + 0.03, 0.13], color: '#111' });
      // plume
      for (let i = 0; i < 4; i++) b.sphere(0.06, { pos: [0, y + 0.18 + i * 0.03, -0.04 - i * 0.06], team: true, scale: [0.6, 1, 1.4], part: 13, pivot: [0, y + 0.15, 0] });
      break;
    case 'feathercap':
      b.sphere(0.125, { pos: [0, y + 0.04, 0], color: '#3d5a2e', scale: [1.05, 0.62, 1.15] }, 10, 6);
      b.cyl(0.17, 0.18, 0.02, 10, { pos: [0, y + 0.04, 0.01], color: '#34502a' });
      b.box(0.025, 0.25, 0.012, { pos: [0.1, y + 0.13, -0.05], rot: [-0.6, 0, -0.3], team: true });
      break;
    case 'fur':
      b.cyl(0.14, 0.15, 0.12, 10, { pos: [0, y + 0.07, 0], color: '#5a4030' });
      b.cone(0.11, 0.14, 10, { pos: [0, y + 0.18, 0], team: true });
      b.sphere(0.02, { pos: [0, y + 0.26, 0], color: '#d4af37', metal: 1, rough: 0.3 });
      break;
    case 'gildhelm':
      b.sphere(0.14, { pos: [0, y + 0.03, 0], color: '#e2bd52', scale: [1, 1.05, 1.08], rough: 0.25, metal: 1 }, 12, 8);
      b.box(0.18, 0.022, 0.02, { pos: [0, y + 0.03, 0.14], color: '#111' });
      for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; b.cone(0.025, 0.12, 4, { pos: [Math.sin(a) * 0.09, y + 0.2, Math.cos(a) * 0.04], color: '#f3d36b', metal: 1, rough: 0.25 }); }
      break;
  }
}

// ---------------------------------------------------------------- held items
function sword(b, side = 3, piv = R_SHOULDER, yo = 0, long = 0.5) {
  const pv = [piv[0], piv[1] + yo, piv[2]];
  const hx = piv[0], hy = 0.58 + yo;
  const dir = [0, 0.5, 0.866];
  const ang = -Math.atan2(dir[1], dir[2]);
  const o = (dist, extra) => ({ pos: [hx, hy + dir[1] * dist, 0.02 + dir[2] * dist], rot: [Math.PI / 2 + ang, 0, 0], part: side, pivot: pv, ...extra });
  b.cyl(0.018, 0.018, 0.12, 6, o(0.0, { color: '#4a2f1a' }));
  b.box(0.16, 0.025, 0.03, { ...o(0.07, { color: '#c9a548', metal: 0.9, rough: 0.3 }), rot: [ang, 0, 0] });
  b.box(0.045, long, 0.012, { ...o(0.08 + long / 2, { color: '#d7dde3', metal: 0.95, rough: 0.2 }), rot: [ang + Math.PI / 2, 0, 0], scale: [1, 1, 1] });
  b.sphere(0.025, o(-0.07, { color: '#c9a548', metal: 0.9, rough: 0.3 }));
}

function stick(b, len, color, part, piv, dirAng, opts = {}) {
  // a pole through the hand, pointing in direction angle (radians from +Y towards +Z)
  const hx = piv[0], hy = (opts.hy ?? 0.58) + (opts.yo || 0);
  const dy = Math.cos(dirAng), dz = Math.sin(dirAng);
  const off = opts.offset ?? 0.25;
  b.cyl(opts.r || 0.022, opts.r || 0.022, len, 6, { pos: [hx, hy + dy * (len / 2 - off * len), 0.02 + dz * (len / 2 - off * len)], rot: [dirAng, 0, 0], color, part, pivot: [piv[0], piv[1] + (opts.yo || 0), piv[2]] });
  return { tip: [hx, hy + dy * (len * (1 - off)), 0.02 + dz * (len * (1 - off))], dy, dz };
}

function spear(b, yo = 0, piv = R_SHOULDER, len = 2.0, head = 'spear') {
  const ang = 0.75;
  const t = stick(b, len, '#6b4a2a', 3, piv, ang, { yo, offset: 0.35 });
  const pv = [piv[0], piv[1] + yo, piv[2]];
  if (head === 'spear') {
    b.cone(0.045, 0.2, 6, { pos: [t.tip[0], t.tip[1] + t.dy * 0.1, t.tip[2] + t.dz * 0.1], rot: [ang, 0, 0], color: '#cfd5db', metal: 0.9, rough: 0.25, part: 3, pivot: pv });
  } else if (head === 'halberd') {
    b.cone(0.04, 0.22, 4, { pos: [t.tip[0], t.tip[1] + t.dy * 0.11, t.tip[2] + t.dz * 0.11], rot: [ang, 0, 0], color: '#cfd5db', metal: 0.9, rough: 0.25, part: 3, pivot: pv });
    b.box(0.02, 0.22, 0.2, { pos: [t.tip[0] - 0.01, t.tip[1] - t.dy * 0.1 + 0.04, t.tip[2] - t.dz * 0.1 - 0.08], rot: [ang, 0, 0], color: '#c2c8ce', metal: 0.9, rough: 0.3, part: 3, pivot: pv });
  } else if (head === 'lance') {
    b.cone(0.07, 0.3, 8, { pos: [t.tip[0], t.tip[1] - t.dy * 0.6, t.tip[2] - t.dz * 0.6], rot: [ang + Math.PI, 0, 0], color: '#d9b04a', part: 3, pivot: pv });
    b.cone(0.03, 0.18, 6, { pos: [t.tip[0], t.tip[1] + t.dy * 0.09, t.tip[2] + t.dz * 0.09], rot: [ang, 0, 0], color: '#cfd5db', metal: 0.9, rough: 0.25, part: 3, pivot: pv });
    // pennant
    b.box(0.01, 0.12, 0.3, { pos: [t.tip[0], t.tip[1] - t.dy * 0.25 - 0.06, t.tip[2] - t.dz * 0.25 - 0.12], rot: [0, 0, 0], team: true, part: 3, pivot: pv });
  }
}

function shield(b, kind, yo = 0, piv = L_SHOULDER, sigilShade = 1) {
  const pv = [piv[0], piv[1] + yo, piv[2]];
  const x = piv[0] + 0.07, y = 0.66 + yo, z = 0.1;
  if (kind === 'round') {
    b.cyl(0.22, 0.22, 0.035, 14, { pos: [x, y, z], rot: [0, 0, Math.PI / 2], team: true, teamShade: sigilShade, part: 4, pivot: pv });
    b.add(PRIM.torus(0.215, 0.018, 4, 16), { pos: [x + 0.02, y, z], rot: [0, Math.PI / 2, 0], color: '#6b4a2a', part: 4, pivot: pv });
    b.sphere(0.055, { pos: [x + 0.03, y, z], color: '#c9cfd6', metal: 0.9, rough: 0.3, part: 4, pivot: pv, scale: [0.6, 1, 1] });
  } else if (kind === 'kite') {
    b.box(0.035, 0.42, 0.28, { pos: [x, y + 0.04, z], team: true, part: 4, pivot: pv });
    b.cone(0.14, 0.24, 4, { pos: [x, y - 0.29, z], rot: [Math.PI, Math.PI / 4, 0], scale: [0.18, 1, 1], team: true, part: 4, pivot: pv });
    b.box(0.04, 0.05, 0.27, { pos: [x + 0.005, y + 0.06, z], color: '#e9d48a', part: 4, pivot: pv, metal: 0.8, rough: 0.35 });
    b.box(0.04, 0.4, 0.05, { pos: [x + 0.005, y - 0.02, z], color: '#e9d48a', part: 4, pivot: pv, metal: 0.8, rough: 0.35 });
  } else if (kind === 'heater') {
    b.box(0.035, 0.3, 0.3, { pos: [x, y + 0.06, z], team: true, part: 4, pivot: pv });
    b.cone(0.15, 0.2, 4, { pos: [x, y - 0.18, z], rot: [Math.PI, Math.PI / 4, 0], scale: [0.18, 1, 1], team: true, teamShade: 0.9, part: 4, pivot: pv });
    b.box(0.04, 0.07, 0.07, { pos: [x + 0.01, y + 0.08, z], color: '#f0d77a', part: 4, pivot: pv, metal: 0.9, rough: 0.3 });
  }
}

function bow(b, yo = 0, long = false, piv = L_SHOULDER) {
  const pv = [piv[0], piv[1] + yo, piv[2]];
  const aimHand = [piv[0], pv[1] - 0.04, 0.34]; // hand position when arm raised forward
  const post = rotAboutX(1.55, pv);
  const r = long ? 0.42 : 0.32;
  b.add(PRIM.torus(r, 0.016, 4, 12, Math.PI * 0.78), { pos: [aimHand[0], aimHand[1], aimHand[2] - r * 0.55], rot: [0, -Math.PI / 2, Math.PI / 2 - Math.PI * 0.39], color: '#7a4e26', part: 4, pivot: pv, post });
  b.box(0.006, r * 1.55, 0.006, { pos: [aimHand[0], aimHand[1], aimHand[2] - r * 0.5], color: '#e8e0c8', part: 4, pivot: pv, post });
}

function quiver(b, yo = 0) {
  b.cyl(0.06, 0.05, 0.36, 8, { pos: [0.08, yo + 0.82, -0.17], rot: [0.25, 0, -0.35], color: '#6a4426' });
  for (let i = 0; i < 4; i++) b.box(0.012, 0.1, 0.012, { pos: [0.13 + i * 0.015, yo + 1.02, -0.22 + i * 0.01], rot: [0.25, 0, -0.35], color: i % 2 ? '#f2f2f2' : '#c43a2a' });
}

function crossbow(b, yo = 0) {
  const pv = [L_SHOULDER[0], L_SHOULDER[1] + yo, 0];
  const post = rotAboutX(1.55, pv);
  const hand = [0.12, pv[1] - 0.06, 0.3];
  b.box(0.05, 0.05, 0.55, { pos: [hand[0], hand[1], hand[2] + 0.05], color: '#5e3d22', part: 4, pivot: pv, post });
  b.box(0.46, 0.03, 0.04, { pos: [hand[0], hand[1] + 0.02, hand[2] + 0.28], color: '#6a6f75', metal: 0.8, rough: 0.4, part: 4, pivot: pv, post });
  b.box(0.012, 0.012, 0.28, { pos: [hand[0], hand[1] + 0.035, hand[2] + 0.15], color: '#e5dcc0', part: 4, pivot: pv, post });
}

function tool(b, kind, piv = R_SHOULDER) {
  const pv = piv;
  const ang = 0.5; // pointing forward-up from the hand
  if (kind === 'axe') {
    const t = stick(b, 0.62, '#7a5532', 3, piv, ang, { offset: 0.15 });
    b.box(0.03, 0.15, 0.13, { pos: [t.tip[0], t.tip[1] - 0.04, t.tip[2] + 0.04], rot: [ang, 0, 0], color: '#b9c0c7', metal: 0.85, rough: 0.35, part: 3, pivot: pv });
  } else if (kind === 'pick') {
    const t = stick(b, 0.65, '#7a5532', 3, piv, ang, { offset: 0.15 });
    b.box(0.03, 0.04, 0.42, { pos: [t.tip[0], t.tip[1], t.tip[2]], rot: [ang - Math.PI / 2, 0, 0], color: '#8a9096', metal: 0.85, rough: 0.35, part: 3, pivot: pv });
  } else if (kind === 'hammer') {
    const t = stick(b, 0.45, '#7a5532', 3, piv, ang, { offset: 0.15 });
    b.box(0.07, 0.07, 0.16, { pos: [t.tip[0], t.tip[1], t.tip[2]], rot: [ang - Math.PI / 2, 0, 0], color: '#6f757b', metal: 0.8, rough: 0.4, part: 3, pivot: pv });
  } else if (kind === 'sickle') {
    const t = stick(b, 0.2, '#7a5532', 3, piv, ang, { offset: 0.2 });
    b.add(PRIM.torus(0.12, 0.012, 3, 10, Math.PI * 1.2), { pos: [t.tip[0], t.tip[1] + 0.06, t.tip[2] + 0.03], rot: [0, Math.PI / 2, 0], color: '#c9cfd5', metal: 0.85, rough: 0.3, part: 3, pivot: pv });
  } else if (kind === 'basket') {
    b.cyl(0.13, 0.1, 0.14, 10, { pos: [L_HAND[0] + 0.05, 0.56, 0.12], color: '#a07a44', part: 4, pivot: L_SHOULDER });
    for (let i = 0; i < 5; i++) b.sphere(0.035, { pos: [L_HAND[0] + 0.02 + (i % 3) * 0.03, 0.64, 0.09 + Math.floor(i / 3) * 0.05], color: '#b5243a', part: 4, pivot: L_SHOULDER });
  } else if (kind === 'knife') {
    b.box(0.02, 0.02, 0.2, { pos: [piv[0], 0.58, 0.12], color: '#cfd5db', metal: 0.9, rough: 0.3, part: 3, pivot: pv });
  }
}

// ---------------------------------------------------------------- horse
function horse(b, o = {}) {
  const coat = o.coat || '#6b4426';
  const dark = shade(coat, 0.55);
  const hy = 0.98;
  b.cyl(0.27, 0.27, 0.95, 12, { pos: [0, hy, 0], rot: [Math.PI / 2, 0, 0], color: coat, scale: [1, 1, 1.15] });
  b.sphere(0.3, { pos: [0, hy + 0.02, 0.45], color: coat, scale: [0.95, 1.05, 1] }, 12, 8);
  b.sphere(0.31, { pos: [0, hy + 0.03, -0.45], color: coat, scale: [1, 1, 1] }, 12, 8);
  // neck
  b.cyl(0.13, 0.19, 0.62, 10, { pos: [0, hy + 0.32, 0.72], rot: [0.62, 0, 0], color: coat });
  // head
  b.box(0.17, 0.2, 0.42, { pos: [0, hy + 0.58, 0.98], rot: [0.55, 0, 0], color: coat });
  b.box(0.15, 0.16, 0.16, { pos: [0, hy + 0.43, 1.15], rot: [0.55, 0, 0], color: dark });
  b.cone(0.04, 0.11, 4, { pos: [0.06, hy + 0.8, 0.86], color: coat });
  b.cone(0.04, 0.11, 4, { pos: [-0.06, hy + 0.8, 0.86], color: coat });
  b.box(0.012, 0.025, 0.025, { pos: [0.088, hy + 0.62, 1.0], color: '#111' });
  b.box(0.012, 0.025, 0.025, { pos: [-0.088, hy + 0.62, 1.0], color: '#111' });
  // mane
  b.box(0.06, 0.12, 0.62, { pos: [0, hy + 0.47, 0.68], rot: [0.62, 0, 0], color: o.mane || '#2a1a10' });
  // tail
  b.cyl(0.06, 0.03, 0.55, 6, { pos: [0, hy - 0.12, -0.78], rot: [-0.45, 0, 0], color: o.mane || '#2a1a10', part: 13, pivot: [0, hy + 0.1, -0.7] });
  // legs
  const legs = [[0.15, 0.44, 6], [-0.15, 0.44, 7], [0.15, -0.46, 8], [-0.15, -0.46, 9]];
  for (const [x, z, part] of legs) {
    const piv = [x, hy - 0.1, z];
    b.cyl(0.075, 0.055, 0.45, 6, { pos: [x, hy - 0.32, z], color: coat, part, pivot: piv });
    b.cyl(0.045, 0.045, 0.38, 6, { pos: [x, hy - 0.72, z + 0.02], color: coat, part, pivot: piv });
    b.cyl(0.06, 0.065, 0.08, 6, { pos: [x, 0.04, z + 0.03], color: '#1d1510', part, pivot: piv });
    if (o.socks) b.cyl(0.05, 0.055, 0.14, 6, { pos: [x, 0.14, z + 0.025], color: '#efe8dc', part, pivot: piv });
  }
  // saddle & tack
  b.box(0.42, 0.08, 0.46, { pos: [0, hy + 0.28, -0.02], color: '#4a2c16' });
  b.box(0.36, 0.14, 0.08, { pos: [0, hy + 0.34, -0.24], color: '#4a2c16' });
  if (!o.barding) {
    b.box(0.6, 0.32, 0.5, { pos: [0, hy + 0.12, -0.02], team: true, scale: [1, 1, 1] });
    b.box(0.61, 0.035, 0.51, { pos: [0, hy - 0.04, -0.02], color: '#d9b04a', metal: 0.8, rough: 0.35 });
  }
  b.box(0.18, 0.025, 0.025, { pos: [0, hy + 0.55, 1.05], rot: [0.55, 0, 0], color: '#2a1a10', scale: [1.05, 1, 1] });
  if (o.barding) {
    const tint = o.barding === 'gold' ? '#f1e7cf' : null;
    // caparison skirt
    b.cyl(0.36, 0.42, 0.62, 14, { pos: [0, hy - 0.06, -0.02], rot: [Math.PI / 2, 0, 0], scale: [1, 1.5, 0.85], ...(tint ? { color: tint } : { team: true }) });
    b.cyl(0.43, 0.44, 0.06, 14, { pos: [0, hy - 0.06, -0.02], rot: [Math.PI / 2, 0, 0], scale: [1, 1.52, 0.9], color: '#d9b04a', metal: 0.85, rough: 0.3 });
    b.box(0.64, 0.5, 0.36, { pos: [0, hy + 0.04, 0.5], ...(tint ? { color: tint } : { team: true, teamShade: 0.9 }) });
    b.box(0.64, 0.5, 0.36, { pos: [0, hy + 0.04, -0.52], ...(tint ? { color: tint } : { team: true, teamShade: 0.9 }) });
    // chanfron
    b.box(0.19, 0.12, 0.4, { pos: [0, hy + 0.65, 0.99], rot: [0.55, 0, 0], color: o.barding === 'gold' ? '#e2bd52' : '#aab1b9', metal: 0.9, rough: 0.3 });
    if (tint) b.sphere(0.1, { pos: [0.3, hy + 0.12, 0.5], team: true });
  }
}

// ---------------------------------------------------------------- unit models
const builders = {
  villager(v = {}) {
    const b = new UnitBuilder();
    const female = !!v.female;
    const tunics = ['#8a6a44', '#6f7a46', '#7c5a3a', '#91825c', '#5f6d72'];
    const t = tunics[v.seed % tunics.length];
    humanoid(b, {
      female, torso: t, skirt: female ? '#6d4f36' : t, legs: '#5d4b39', skin: SKINS[v.seed % 4],
      hair: HAIR[(v.seed * 3) % HAIR.length], helmet: female ? 'bun' : (v.seed % 2 ? 'strawhat' : 'hair'), pouch: true, beard: !female && v.seed % 3 === 0,
    });
    // team colored scarf / apron
    if (female) b.box(0.3, 0.36, 0.03, { pos: [0, 0.5, 0.17], team: true, teamShade: 0.95 });
    else b.cyl(0.21, 0.2, 0.09, 10, { pos: [0, 0.93, 0], team: true, scale: [1, 1, 0.82] });
    if (v.tool === 'bow') { bow(b); quiver(b); }
    else if (v.tool && v.tool !== 'none') tool(b, v.tool);
    return b.build();
  },
  scout() {
    const b = new UnitBuilder();
    horse(b, { coat: '#8a5a32', mane: '#3a2414' });
    humanoid(b, { seated: true, y: 0.78, torso: '#6b5034', legs: '#4f3e2c', helmet: 'cap', hair: HAIR[1], tabard: false, sash: true });
    sword(b, 3, R_SHOULDER, 0.78, 0.36);
    return b.build();
  },
  spearman() {
    const b = new UnitBuilder();
    humanoid(b, { torso: '#9b8a68', legs: '#5a4a38', helmet: 'kettle', tabard: true, gambeson: true, hair: HAIR[2] });
    spear(b);
    shield(b, 'round');
    return b.build();
  },
  halberdier() {
    const b = new UnitBuilder();
    humanoid(b, { armor: 'mail', torso: '#555', legs: '#3c3c40', helmet: 'nasal', tabard: true });
    spear(b, 0, R_SHOULDER, 2.1, 'halberd');
    return b.build();
  },
  archer() {
    const b = new UnitBuilder();
    humanoid(b, { torso: '#5e4a30', legs: '#4a3c2c', helmet: 'hood', hair: HAIR[0], pouch: true });
    b.box(0.3, 0.34, 0.03, { pos: [0, 0.74, 0.14], color: '#6b4a2a' }); // leather jerkin front
    bow(b); quiver(b);
    return b.build();
  },
  warbow() {
    const b = new UnitBuilder();
    humanoid(b, { torso: '#4f5a36', legs: '#40382a', helmet: 'feathercap', hair: HAIR[3], tabard: true, pouch: true });
    bow(b, 0, true); quiver(b);
    return b.build();
  },
  crossbowman() {
    const b = new UnitBuilder();
    humanoid(b, { torso: '#7a6248', legs: '#4a3c2c', helmet: 'kettle', tabard: true, gambeson: true });
    crossbow(b);
    b.box(0.14, 0.2, 0.08, { pos: [-0.12, 0.5, -0.15], color: '#6a4426' }); // bolt case
    return b.build();
  },
  manAtArms() {
    const b = new UnitBuilder();
    humanoid(b, { armor: 'mail', torso: '#666', legs: '#45474b', helmet: 'greathelm', tabard: true, cross: true, gloves: '#5a5f66' });
    sword(b, 3, R_SHOULDER, 0, 0.48);
    shield(b, 'kite');
    return b.build();
  },
  royalGuard() {
    const b = new UnitBuilder();
    humanoid(b, { armor: 'plate', torso: '#aaa', legs: '#888', helmet: 'sallet', cape: true, gloves: '#9aa1aa' });
    sword(b, 3, R_SHOULDER, 0, 0.66);
    shield(b, 'heater');
    return b.build();
  },
  horseman() {
    const b = new UnitBuilder();
    horse(b, { coat: '#3f2b1c', mane: '#120c08', socks: true });
    humanoid(b, { seated: true, y: 0.78, armor: 'mail', torso: '#777', legs: '#4a4a4e', helmet: 'nasal', tabard: true });
    sword(b, 3, R_SHOULDER, 0.78, 0.5);
    shield(b, 'round', 0.78);
    return b.build();
  },
  horseArcher() {
    const b = new UnitBuilder();
    horse(b, { coat: '#a8865a', mane: '#3a2a1a' });
    humanoid(b, { seated: true, y: 0.78, torso: '#3f6f58', legs: '#4a3c2c', helmet: 'fur', sash: true });
    bow(b, 0.78); quiver(b, 0.78);
    return b.build();
  },
  knight() {
    const b = new UnitBuilder();
    horse(b, { coat: '#ddd4c4', mane: '#7a6a5a', barding: 'team' });
    humanoid(b, { seated: true, y: 0.78, armor: 'plate', torso: '#aaa', legs: '#888', helmet: 'greathelm', crest: true, tabard: true, gloves: '#9aa1aa' });
    spear(b, 0.78, R_SHOULDER, 2.7, 'lance');
    shield(b, 'heater', 0.78);
    return b.build();
  },
  paladin() {
    const b = new UnitBuilder();
    horse(b, { coat: '#f2ede2', mane: '#d8c9a8', barding: 'gold' });
    humanoid(b, { seated: true, y: 0.78, armor: 'plate', torso: '#aaa', legs: '#888', helmet: 'gildhelm', cape: true, gloves: '#e2bd52' });
    spear(b, 0.78, R_SHOULDER, 2.6, 'lance');
    shield(b, 'heater', 0.78);
    return b.build();
  },
  ram() {
    const b = new UnitBuilder();
    const wood = '#6a4a2c', dark = '#3f2a18';
    // chassis beams
    for (const x of [-0.55, 0.55]) b.box(0.14, 0.14, 2.4, { pos: [x, 0.45, 0], color: dark });
    for (const z of [-1.0, 0, 1.0]) b.box(1.24, 0.12, 0.12, { pos: [0, 0.45, z], color: dark });
    // uprights
    for (const x of [-0.55, 0.55]) for (const z of [-1.0, 0, 1.0]) b.box(0.12, 0.9, 0.12, { pos: [x, 0.95, z], color: wood });
    // roof (hide covered)
    b.box(0.08, 0.95, 2.5, { pos: [-0.38, 1.6, 0], rot: [0, 0, -0.75], color: '#7a5c3e' });
    b.box(0.08, 0.95, 2.5, { pos: [0.38, 1.6, 0], rot: [0, 0, 0.75], color: '#7a5c3e' });
    b.box(0.06, 0.6, 2.2, { pos: [-0.4, 1.58, 0.05], rot: [0, 0, -0.75], team: true, teamShade: 0.8 });
    b.box(0.06, 0.6, 2.2, { pos: [0.4, 1.58, 0.05], rot: [0, 0, 0.75], team: true, teamShade: 0.8 });
    b.box(0.12, 0.12, 2.55, { pos: [0, 1.93, 0], color: dark });
    // ram log with iron head
    b.cyl(0.14, 0.14, 2.3, 10, { pos: [0, 0.95, 0.15], rot: [Math.PI / 2, 0, 0], color: '#7d5a36', part: 10 });
    b.cyl(0.2, 0.16, 0.3, 10, { pos: [0, 0.95, 1.38], rot: [Math.PI / 2, 0, 0], color: '#5e646b', metal: 0.85, rough: 0.4, part: 10 });
    b.cone(0.2, 0.2, 10, { pos: [0, 0.95, 1.62], rot: [Math.PI / 2, 0, 0], color: '#5e646b', metal: 0.85, rough: 0.4, part: 10 });
    for (const z of [-0.5, 0.6]) b.box(0.03, 0.6, 0.03, { pos: [0, 1.3, z], color: '#3a3a3a', metal: 0.6 });
    // wheels
    for (const x of [-0.68, 0.68]) for (const z of [-0.8, 0.8]) {
      b.cyl(0.3, 0.3, 0.1, 12, { pos: [x, 0.3, z], rot: [0, 0, Math.PI / 2], color: wood, part: 11, pivot: [x, 0.3, z] });
      b.box(0.11, 0.52, 0.06, { pos: [x, 0.3, z], color: dark, part: 11, pivot: [x, 0.3, z] });
      b.box(0.11, 0.06, 0.52, { pos: [x, 0.3, z], color: dark, part: 11, pivot: [x, 0.3, z] });
    }
    return b.build();
  },
  mangonel() {
    const b = new UnitBuilder();
    const wood = '#6a4a2c', dark = '#3f2a18';
    for (const x of [-0.45, 0.45]) b.box(0.13, 0.13, 1.9, { pos: [x, 0.42, 0], color: dark });
    for (const z of [-0.8, 0.2, 0.8]) b.box(1.02, 0.12, 0.12, { pos: [0, 0.42, z], color: dark });
    for (const x of [-0.45, 0.45]) {
      b.box(0.12, 0.8, 0.12, { pos: [x, 0.85, 0.25], color: wood });
      b.box(0.1, 0.75, 0.1, { pos: [x, 0.8, 0.0], rot: [0.6, 0, 0], color: wood });
    }
    b.box(1.0, 0.12, 0.14, { pos: [0, 1.22, 0.3], color: wood }); // crossbar stop
    b.cyl(0.07, 0.07, 1.0, 8, { pos: [0, 0.55, -0.3], rot: [0, 0, Math.PI / 2], color: '#4d3a26' }); // torsion skein
    // arm (rest: pointing back-low), pivot at axle
    const piv = [0, 0.55, -0.3];
    b.box(0.1, 0.1, 1.15, { pos: [0, 0.6, -0.85], rot: [-0.1, 0, 0], color: wood, part: 12, pivot: piv });
    b.cyl(0.16, 0.12, 0.12, 10, { pos: [0, 0.7, -1.4], color: '#5a3e26', part: 12, pivot: piv });
    b.sphere(0.11, { pos: [0, 0.78, -1.4], color: '#8a8580', part: 12, pivot: piv });
    for (const x of [-0.58, 0.58]) for (const z of [-0.7, 0.7]) {
      b.cyl(0.27, 0.27, 0.09, 12, { pos: [x, 0.27, z], rot: [0, 0, Math.PI / 2], color: wood, part: 11, pivot: [x, 0.27, z] });
      b.box(0.1, 0.46, 0.05, { pos: [x, 0.27, z], color: dark, part: 11, pivot: [x, 0.27, z] });
    }
    b.box(0.5, 0.08, 0.3, { pos: [0, 0.52, 0.75], team: true }); // team cloth
    // crew member
    const c = new UnitBuilder();
    humanoid(c, { torso: '#6b5034', legs: '#4f3e2c', helmet: 'hood' });
    for (const g of c.list) { g.translate(0.75, 0, -0.9); b.list.push(g); }
    return b.build();
  },
  trebuchet() {
    const b = new UnitBuilder();
    const wood = '#6d4c2e', dark = '#3f2a18';
    for (const x of [-0.55, 0.55]) b.box(0.15, 0.15, 2.6, { pos: [x, 0.35, 0], color: dark });
    for (const z of [-1.1, 0, 1.1]) b.box(1.25, 0.14, 0.14, { pos: [0, 0.35, z], color: dark });
    for (const x of [-0.55, 0.55]) {
      b.box(0.14, 2.7, 0.14, { pos: [x, 1.65, -0.45], rot: [-0.32, 0, 0], color: wood });
      b.box(0.14, 2.7, 0.14, { pos: [x, 1.65, 0.45], rot: [0.32, 0, 0], color: wood });
    }
    b.cyl(0.07, 0.07, 1.3, 8, { pos: [0, 2.85, 0], rot: [0, 0, Math.PI / 2], color: '#4a4f55', metal: 0.7, rough: 0.4 });
    const piv = [0, 2.85, 0];
    // throwing arm: long end back-down, counterweight front-up
    const armAng = -0.95;
    const L = 3.4;
    b.box(0.13, 0.13, L, { pos: [0, 2.85 - Math.sin(-armAng) * (L * 0.3), -Math.cos(armAng) * (L * 0.3)], rot: [armAng, 0, 0], color: wood, part: 12, pivot: piv });
    const tipZ = -Math.cos(armAng) * L * 0.8 + 0.0, tipY = 2.85 - Math.sin(-armAng) * L * 0.8;
    b.box(0.05, 0.05, 0.6, { pos: [0, Math.max(0.3, tipY - 0.2), tipZ + 0.2], color: '#8a7a5a', part: 12, pivot: piv });
    b.box(0.6, 0.6, 0.6, { pos: [0, 3.3, 0.75], color: '#5e4630', part: 12, pivot: piv }); // counterweight box
    b.box(0.62, 0.1, 0.62, { pos: [0, 3.55, 0.75], color: '#3d3d3d', metal: 0.6, part: 12, pivot: piv });
    b.box(0.55, 0.3, 0.02, { pos: [0, 3.25, 1.06], team: true, part: 12, pivot: piv });
    for (const x of [-0.7, 0.7]) for (const z of [-0.95, 0.95]) {
      b.cyl(0.32, 0.32, 0.1, 12, { pos: [x, 0.32, z], rot: [0, 0, Math.PI / 2], color: wood, part: 11, pivot: [x, 0.32, z] });
      b.box(0.11, 0.56, 0.06, { pos: [x, 0.32, z], color: dark, part: 11, pivot: [x, 0.32, z] });
    }
    const c = new UnitBuilder();
    humanoid(c, { torso: '#6b5034', legs: '#4f3e2c', helmet: 'strawhat', hair: HAIR[2] });
    for (const g of c.list) { g.translate(-0.9, 0, 0.6); b.list.push(g); }
    return b.build();
  },
  // ---- animals
  sheep() {
    const b = new UnitBuilder();
    const wool = '#efe9dc';
    const body = jitter(PRIM.ico(0.32, 1), 0.06, 3);
    b.add(body, { pos: [0, 0.55, 0], scale: [0.95, 0.85, 1.25], color: wool });
    b.add(jitter(PRIM.ico(0.16, 1), 0.04, 4), { pos: [0, 0.7, -0.18], color: '#e6dfd0' });
    // head (part 3 for grazing)
    const piv = [0, 0.62, 0.3];
    b.box(0.14, 0.16, 0.24, { pos: [0, 0.6, 0.44], rot: [0.4, 0, 0], color: '#2b2420', part: 3, pivot: piv });
    b.add(jitter(PRIM.ico(0.11, 1), 0.03, 5), { pos: [0, 0.69, 0.38], color: wool, part: 3, pivot: piv });
    b.box(0.12, 0.04, 0.06, { pos: [0.1, 0.66, 0.42], rot: [0, 0, -0.5], color: '#2b2420', part: 3, pivot: piv });
    b.box(0.12, 0.04, 0.06, { pos: [-0.1, 0.66, 0.42], rot: [0, 0, 0.5], color: '#2b2420', part: 3, pivot: piv });
    for (const [x, z, part] of [[0.12, 0.22, 6], [-0.12, 0.22, 7], [0.12, -0.25, 8], [-0.12, -0.25, 9]]) {
      b.cyl(0.035, 0.03, 0.34, 5, { pos: [x, 0.17, z], color: '#2b2420', part, pivot: [x, 0.38, z] });
    }
    return b.build();
  },
  deer() {
    const b = new UnitBuilder();
    const coat = '#9a6a3c';
    b.cyl(0.17, 0.16, 0.75, 10, { pos: [0, 0.85, 0], rot: [Math.PI / 2, 0, 0], color: coat, scale: [1, 1.15, 1] });
    b.sphere(0.18, { pos: [0, 0.86, 0.36], color: coat, scale: [1, 1.12, 1] });
    b.sphere(0.18, { pos: [0, 0.88, -0.36], color: coat });
    b.sphere(0.1, { pos: [0, 0.9, -0.52], color: '#f2ece0' });
    const piv = [0, 1.0, 0.42];
    b.cyl(0.07, 0.1, 0.42, 8, { pos: [0, 1.14, 0.52], rot: [0.45, 0, 0], color: coat, part: 3, pivot: piv });
    b.box(0.12, 0.13, 0.28, { pos: [0, 1.33, 0.68], rot: [0.3, 0, 0], color: coat, part: 3, pivot: piv });
    b.box(0.09, 0.08, 0.08, { pos: [0, 1.29, 0.82], color: '#2a1a12', part: 3, pivot: piv });
    b.cone(0.04, 0.12, 4, { pos: [0.08, 1.46, 0.62], rot: [0, 0, -0.6], color: coat, part: 3, pivot: piv });
    b.cone(0.04, 0.12, 4, { pos: [-0.08, 1.46, 0.62], rot: [0, 0, 0.6], color: coat, part: 3, pivot: piv });
    for (const s of [1, -1]) { // antlers
      b.cyl(0.012, 0.018, 0.3, 4, { pos: [0.07 * s, 1.58, 0.62], rot: [0, 0, -0.4 * s], color: '#d8c8a8', part: 3, pivot: piv });
      b.cyl(0.01, 0.014, 0.16, 4, { pos: [0.13 * s, 1.64, 0.68], rot: [0.6, 0, -0.9 * s], color: '#d8c8a8', part: 3, pivot: piv });
    }
    for (const [x, z, part] of [[0.1, 0.32, 6], [-0.1, 0.32, 7], [0.1, -0.33, 8], [-0.1, -0.33, 9]]) {
      b.cyl(0.04, 0.025, 0.72, 5, { pos: [x, 0.38, z], color: shade(coat, 0.85), part, pivot: [x, 0.74, z] });
    }
    return b.build();
  },
  boar() {
    const b = new UnitBuilder();
    const coat = '#3f3026';
    b.add(jitter(PRIM.ico(0.32, 1), 0.05, 7), { pos: [0, 0.55, 0], scale: [0.95, 0.95, 1.5], color: coat });
    b.box(0.08, 0.12, 0.6, { pos: [0, 0.86, 0.05], color: '#1f1712' });
    const piv = [0, 0.58, 0.38];
    b.box(0.26, 0.26, 0.34, { pos: [0, 0.52, 0.55], rot: [0.25, 0, 0], color: coat, part: 3, pivot: piv });
    b.cyl(0.08, 0.09, 0.1, 8, { pos: [0, 0.44, 0.74], rot: [Math.PI / 2, 0, 0], color: '#6b4a3a', part: 3, pivot: piv });
    b.cone(0.025, 0.14, 4, { pos: [0.09, 0.46, 0.7], rot: [-0.6, 0, -0.3], color: '#f0e8d0', part: 3, pivot: piv });
    b.cone(0.025, 0.14, 4, { pos: [-0.09, 0.46, 0.7], rot: [-0.6, 0, 0.3], color: '#f0e8d0', part: 3, pivot: piv });
    for (const [x, z, part] of [[0.14, 0.3, 6], [-0.14, 0.3, 7], [0.14, -0.32, 8], [-0.14, -0.32, 9]]) {
      b.cyl(0.05, 0.04, 0.34, 5, { pos: [x, 0.17, z], color: '#2a201a', part, pivot: [x, 0.36, z] });
    }
    return b.build();
  },
  wolf() {
    const b = new UnitBuilder();
    const coat = '#6f6a64';
    b.cyl(0.15, 0.14, 0.65, 8, { pos: [0, 0.6, 0], rot: [Math.PI / 2, 0, 0], color: coat, scale: [1, 1.15, 1] });
    b.sphere(0.17, { pos: [0, 0.63, 0.3], color: coat, scale: [1, 1.15, 1] });
    const piv = [0, 0.7, 0.36];
    b.box(0.2, 0.2, 0.26, { pos: [0, 0.76, 0.5], color: coat, part: 3, pivot: piv });
    b.box(0.1, 0.1, 0.18, { pos: [0, 0.71, 0.68], color: '#57524c', part: 3, pivot: piv });
    b.cone(0.05, 0.12, 4, { pos: [0.07, 0.91, 0.46], color: coat, part: 3, pivot: piv });
    b.cone(0.05, 0.12, 4, { pos: [-0.07, 0.91, 0.46], color: coat, part: 3, pivot: piv });
    b.box(0.03, 0.02, 0.01, { pos: [0.06, 0.8, 0.63], color: '#e8c040', part: 3, pivot: piv });
    b.box(0.03, 0.02, 0.01, { pos: [-0.06, 0.8, 0.63], color: '#e8c040', part: 3, pivot: piv });
    b.cyl(0.07, 0.03, 0.45, 6, { pos: [0, 0.5, -0.5], rot: [-0.7, 0, 0], color: '#5a5550', part: 13, pivot: [0, 0.6, -0.3] });
    for (const [x, z, part] of [[0.09, 0.25, 6], [-0.09, 0.25, 7], [0.09, -0.25, 8], [-0.09, -0.25, 9]]) {
      b.cyl(0.035, 0.028, 0.5, 5, { pos: [x, 0.25, z], color: shade(coat, 0.85), part, pivot: [x, 0.5, z] });
    }
    return b.build();
  },
};

export const VILLAGER_TOOLS = ['none', 'axe', 'pick', 'hammer', 'basket', 'bow', 'sickle'];

export function buildUnitGeometries() {
  const G = {};
  for (const key of Object.keys(builders)) {
    if (key === 'villager') continue;
    G[key] = builders[key]();
  }
  for (const tool of VILLAGER_TOOLS) {
    G[`villager_m_${tool}`] = builders.villager({ tool, seed: 1 });
    G[`villager_f_${tool}`] = builders.villager({ tool, seed: 2, female: true });
  }
  return G;
}

// Carried resource props (attached at the villager's back)
export function buildCarryGeometries() {
  const C = {};
  let b = new UnitBuilder();
  for (let i = 0; i < 3; i++) b.cyl(0.05, 0.05, 0.5, 7, { pos: [-0.06 + i * 0.06, 0.95, -0.16 + (i % 2) * 0.02], rot: [0, 0, Math.PI / 2 - 0.2], color: i % 2 ? '#7a5432' : '#8a6038' });
  C.wood = b.build();
  b = new UnitBuilder();
  b.sphere(0.13, { pos: [0, 0.82, -0.2], color: '#a88a5a', scale: [1, 1.2, 0.8] });
  for (let i = 0; i < 3; i++) b.add(PRIM.ico(0.05, 0), { pos: [-0.04 + i * 0.04, 0.98, -0.2], color: '#e8b830', metal: 1, rough: 0.3 });
  C.gold = b.build();
  b = new UnitBuilder();
  b.sphere(0.13, { pos: [0, 0.82, -0.2], color: '#a88a5a', scale: [1, 1.2, 0.8] });
  for (let i = 0; i < 3; i++) b.add(PRIM.dodeca(0.06), { pos: [-0.05 + i * 0.05, 0.98, -0.2], color: '#b9b4aa' });
  C.stone = b.build();
  b = new UnitBuilder();
  b.cyl(0.14, 0.11, 0.16, 10, { pos: [0, 0.86, -0.2], color: '#a07a44' });
  for (let i = 0; i < 6; i++) b.sphere(0.04, { pos: [-0.06 + (i % 3) * 0.06, 0.96, -0.24 + Math.floor(i / 3) * 0.07], color: i % 2 ? '#c42a3a' : '#e0b040' });
  C.food = b.build();
  return C;
}

// Projectiles
export function buildProjectileGeometries() {
  const P = {};
  let b = new UnitBuilder();
  b.cyl(0.012, 0.012, 0.6, 4, { rot: [Math.PI / 2, 0, 0], color: '#8a6a44' });
  b.cone(0.025, 0.08, 4, { pos: [0, 0, 0.32], rot: [Math.PI / 2, 0, 0], color: '#9aa0a6', metal: 0.8 });
  b.box(0.06, 0.005, 0.1, { pos: [0, 0, -0.26], color: '#f0f0f0' });
  b.box(0.005, 0.06, 0.1, { pos: [0, 0, -0.26], color: '#c43a2a' });
  P.arrow = b.build();
  b = new UnitBuilder();
  b.cyl(0.018, 0.018, 0.4, 4, { rot: [Math.PI / 2, 0, 0], color: '#6a4a2a' });
  b.cone(0.035, 0.08, 4, { pos: [0, 0, 0.22], rot: [Math.PI / 2, 0, 0], color: '#9aa0a6', metal: 0.8 });
  P.bolt = b.build();
  b = new UnitBuilder();
  b.add(jitter(PRIM.ico(0.18, 1), 0.06, 9), { color: '#8a857c' });
  P.stone = b.build();
  b = new UnitBuilder();
  b.add(jitter(PRIM.ico(0.32, 1), 0.1, 11), { color: '#7d776e' });
  P.boulder = b.build();
  return P;
}
