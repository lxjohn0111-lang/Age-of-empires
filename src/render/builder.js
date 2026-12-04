// Geometry builders: compose primitives into merged geometries.
// UnitBuilder -> single geometry with per-vertex color, part id, pivot, team mask, roughness/metalness.
// MatBuilder  -> geometries grouped by material key with world-space box UV projection.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function xform(o) {
  const p = o.pos || [0, 0, 0], r = o.rot || [0, 0, 0];
  let sc = o.scale ?? [1, 1, 1];
  if (typeof sc === 'number') sc = [sc, sc, sc];
  _e.set(r[0], r[1], r[2], o.order || 'XYZ');
  _q.setFromEuler(_e);
  return _m.compose(_v.set(p[0], p[1], p[2]), _q, _s.set(sc[0], sc[1], sc[2]));
}

// hash-based jitter for organic shapes (consistent per position => no cracks)
export function jitter(geom, amount, seed = 1) {
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.3) * 43758.5453;
    const h2 = Math.sin(x * 269.5 + y * 183.3 + z * 246.1 + seed * 7.1) * 43758.5453;
    const h3 = Math.sin(x * 113.5 + y * 271.9 + z * 124.6 + seed * 3.7) * 43758.5453;
    pos.setXYZ(i, x + (h - Math.floor(h) - 0.5) * amount, y + (h2 - Math.floor(h2) - 0.5) * amount, z + (h3 - Math.floor(h3) - 0.5) * amount);
  }
  geom.computeVertexNormals();
  return geom;
}

// rotation of `angle` around the X axis through `pivot`
export function rotAboutX(angle, pivot) {
  const t1 = new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
  const r = new THREE.Matrix4().makeRotationX(angle);
  const t2 = new THREE.Matrix4().makeTranslation(pivot[0], pivot[1], pivot[2]);
  return t2.multiply(r).multiply(t1);
}

export const PRIM = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, seg = 8, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open),
  sphere: (r, ws = 8, hs = 6) => new THREE.SphereGeometry(r, ws, hs),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  cone: (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg),
  torus: (r, t, rs = 6, ts = 12, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc),
  dodeca: r => new THREE.DodecahedronGeometry(r, 0),
};

export class UnitBuilder {
  constructor() { this.list = []; }
  add(geom, o = {}) {
    let g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(xform(o));
    if (o.post) g.applyMatrix4(o.post);
    if (o.flat) g.computeVertexNormals();
    const n = g.attributes.position.count;
    _c.set(o.color ?? '#ffffff');
    if (o.team) { const k = o.teamShade ?? 1; _c.setRGB(k, k, k); }
    const col = new Float32Array(n * 3), part = new Float32Array(n), piv = new Float32Array(n * 3), team = new Float32Array(n), rm = new Float32Array(n * 2);
    const pv = o.pivot || [0, 0, 0];
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
      part[i] = o.part || 0;
      piv[i * 3] = pv[0]; piv[i * 3 + 1] = pv[1]; piv[i * 3 + 2] = pv[2];
      team[i] = o.team ? 1 : 0;
      rm[i * 2] = o.rough ?? (o.metal ? 0.35 : 0.85); rm[i * 2 + 1] = o.metal ?? 0;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    g.setAttribute('aPivot', new THREE.BufferAttribute(piv, 3));
    g.setAttribute('aTeam', new THREE.BufferAttribute(team, 1));
    g.setAttribute('aMatRM', new THREE.BufferAttribute(rm, 2));
    this.list.push(g);
    return this;
  }
  box(w, h, d, o) { return this.add(PRIM.box(w, h, d), o); }
  cyl(rt, rb, h, seg, o) { return this.add(PRIM.cyl(rt, rb, h, seg), o); }
  sphere(r, o, ws = 8, hs = 6) { return this.add(PRIM.sphere(r, ws, hs), o); }
  cone(r, h, seg, o) { return this.add(PRIM.cone(r, h, seg), o); }
  // merge another builder's parts with an extra transform/override
  build() {
    const g = mergeGeometries(this.list, false);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// --- Material-grouped builder with world box-projected UVs (for buildings/props)
const UV_SCALE = { stone: 1.6, wood: 1.4, darkWood: 1.4, plaster: 2.2, roof: 1.6, roofBlue: 1.6, thatch: 2.0, shingle: 1.4, cobble: 2.5, cloth: 1, team: 1, metal: 1, gold: 1, dark: 1, glow: 1, flag: 1, leaf: 1, hay: 1.5, white: 1, rope: 1, glass: 1, green: 1, water: 1, crop: 1 };

function projectUV(g, scale) {
  const pos = g.attributes.position;
  const n = pos.count;
  const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a); ac.subVectors(c, a); ab.cross(ac);
    const ax = Math.abs(ab.x), ay = Math.abs(ab.y), az = Math.abs(ab.z);
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      let u, v;
      if (ay >= ax && ay >= az) { if (ax > az) { u = p.z; v = p.x; } else { u = p.x; v = p.z; } }
      else if (ax >= az) { u = p.z; v = p.y; }
      else { u = p.x; v = p.y; }
      uv[(i + k) * 2] = u / scale; uv[(i + k) * 2 + 1] = v / scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export class MatBuilder {
  constructor() { this.groups = {}; }
  add(geom, mat, o = {}) {
    let g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.applyMatrix4(xform(o));
    if (o.flat !== false && !o.smooth) g.computeVertexNormals();
    if (!o.keepUV) projectUV(g, o.uvScale ?? UV_SCALE[mat] ?? 1.5);
    else if (!g.attributes.uv) projectUV(g, 1);
    // drop attributes not shared by all
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    (this.groups[mat] ||= []).push(g);
    return this;
  }
  box(w, h, d, mat, o) { return this.add(PRIM.box(w, h, d), mat, o); }
  cyl(rt, rb, h, seg, mat, o) { return this.add(PRIM.cyl(rt, rb, h, seg), mat, o); }
  cone(r, h, seg, mat, o) { return this.add(PRIM.cone(r, h, seg), mat, o); }
  sphere(r, mat, o, ws = 10, hs = 8) { return this.add(PRIM.sphere(r, ws, hs), mat, o); }
  // gable roof along X (ridge parallel to X). w along x, d along z, h height. base at y=0
  gable(w, d, h, mat, o = {}, gableMat = null) {
    const hw = w / 2, hd = d / 2;
    const pos = [
      // south slope (z+)
      -hw, 0, hd, hw, 0, hd, hw, h, 0, -hw, 0, hd, hw, h, 0, -hw, h, 0,
      // north slope (z-)
      hw, 0, -hd, -hw, 0, -hd, -hw, h, 0, hw, 0, -hd, -hw, h, 0, hw, h, 0,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // thickness: duplicate underside
    const under = new THREE.BufferGeometry();
    const p2 = pos.slice();
    for (let i = 0; i < p2.length; i += 9) { // reverse winding
      const t = p2.slice(i + 3, i + 6); p2.splice(i + 3, 3, ...p2.slice(i + 6, i + 9)); p2.splice(i + 6, 3, ...t);
    }
    for (let i = 1; i < p2.length; i += 3) p2[i] -= 0.08;
    under.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
    this.add(g, mat, o);
    this.add(under, 'darkWood', o);
    if (gableMat) {
      const tri = new THREE.BufferGeometry();
      const inset = 0.1;
      const tp = [-hw + inset, 0, -hd + 0.15, -hw + inset, 0, hd - 0.15, -hw + inset, h - 0.15, 0, hw - inset, 0, hd - 0.15, hw - inset, 0, -hd + 0.15, hw - inset, h - 0.15, 0];
      tri.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
      this.add(tri, gableMat, o);
    }
    return this;
  }
  // pyramid/hip roof (4 sides)
  hip(w, d, h, mat, o = {}) {
    const hw = w / 2, hd = d / 2;
    const ridge = Math.max(0, (w - d) / 2) * 0.9;
    const pos = [
      -hw, 0, hd, hw, 0, hd, ridge, h, 0, -hw, 0, hd, ridge, h, 0, -ridge, h, 0,
      hw, 0, -hd, -hw, 0, -hd, -ridge, h, 0, hw, 0, -hd, -ridge, h, 0, ridge, h, 0,
      hw, 0, hd, hw, 0, -hd, ridge, h, 0,
      -hw, 0, -hd, -hw, 0, hd, -ridge, h, 0,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return this.add(g, mat, o);
  }
  // crenellated parapet ring around a rect
  crenels(w, d, y, mat, o = {}, size = 0.32, gap = 0.3, height = 0.38, thick = 0.25) {
    const step = size + gap;
    const base = o.pos || [0, 0, 0];
    for (const side of [0, 1, 2, 3]) {
      const len = side < 2 ? w : d;
      const cnt = Math.max(2, Math.floor(len / step));
      for (let i = 0; i < cnt; i++) {
        const t = -len / 2 + (i + 0.5) * (len / cnt);
        let x, z;
        if (side === 0) { x = t; z = d / 2 - thick / 2; } else if (side === 1) { x = t; z = -d / 2 + thick / 2; }
        else if (side === 2) { x = w / 2 - thick / 2; z = t; } else { x = -w / 2 + thick / 2; z = t; }
        const sx = side < 2 ? size : thick, sz = side < 2 ? thick : size;
        this.box(sx, height, sz, mat, { pos: [base[0] + x, base[1] + y + height / 2, base[2] + z] });
      }
    }
    return this;
  }
  build() {
    const out = {};
    for (const k in this.groups) {
      const g = mergeGeometries(this.groups[k], false);
      g.computeBoundingSphere();
      out[k] = g;
    }
    return out;
  }
}
