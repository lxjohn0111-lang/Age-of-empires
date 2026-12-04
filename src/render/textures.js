// Procedural texture generation (canvas based) with derived normal maps.
import * as THREE from 'three';
import { Noise2D, mulberry32 } from '../util.js';

const noise = new Noise2D(1337);
const noiseB = new Noise2D(7331);

function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// tileable fbm noise: sample on a torus mapping
function tnoise(n, x, y, size, freq, oct = 4) {
  const a = (x / size) * Math.PI * 2, b = (y / size) * Math.PI * 2;
  const r = freq / (Math.PI * 2);
  // 4D-ish trick via two 2D noises blended
  const nx = Math.cos(a) * r, ny = Math.sin(a) * r, nz = Math.cos(b) * r, nw = Math.sin(b) * r;
  let s = 0, amp = 1, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    s += amp * (n.noise(nx * f + nz * f * 0.73, ny * f + nw * f * 1.17) * 0.5 + n.noise(nz * f - 11.3, nw * f + ny * f * 0.31) * 0.5);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return s / norm;
}

function toTexture(canvas, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// Build normal map from a Float32 heightfield (wrap-around)
function normalFromHeight(h, w, strength = 2) {
  const c = makeCanvas(w, w);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, w);
  const d = img.data;
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      const l = h[y * w + ((x - 1 + w) % w)], r = h[y * w + ((x + 1) % w)];
      const u = h[((y - 1 + w) % w) * w + x], dn = h[((y + 1) % w) * w + x];
      let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const i = (y * w + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c, { srgb: false });
}

// generic pixel painter: fn(x,y) -> [r,g,b,height]
function paint(w, fn) {
  const c = makeCanvas(w);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, w);
  const d = img.data;
  const h = new Float32Array(w * w);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const v = fn(x, y);
    const i = (y * w + x) * 4;
    d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255;
    h[y * w + x] = v[3] ?? 0;
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, ctx, height: h };
}

const clamp255 = v => (v < 0 ? 0 : v > 255 ? 255 : v);

// ------------------------------------------------------------------ terrain
function dirtTexture(w) {
  const rnd = mulberry32(99);
  const p = paint(w, (x, y) => {
    const n1 = tnoise(noise, x + 100, y, w, 5, 5), n2 = tnoise(noiseB, x, y + 50, w, 30, 2);
    const k = 1 + n1 * 0.22 + n2 * 0.08;
    return [clamp255(122 * k), clamp255(94 * k), clamp255(64 * k), n1 + n2 * 0.5];
  });
  const ctx = p.ctx;
  for (let i = 0; i < w * w / 90; i++) {
    const x = rnd() * w, y = rnd() * w, r = 0.6 + rnd() * 2.2;
    const s = 90 + rnd() * 80;
    ctx.fillStyle = `rgba(${s | 0},${(s * 0.85) | 0},${(s * 0.7) | 0},0.8)`;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(40,28,18,0.35)';
    ctx.beginPath(); ctx.ellipse(x + 0.6, y + 0.8, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  }
  return toTexture(p.canvas);
}

function rockTexture(w) {
  const p = paint(w, (x, y) => {
    const n1 = tnoise(noise, x + 300, y + 200, w, 4, 5);
    const cr = Math.abs(tnoise(noiseB, x, y, w, 10, 3));
    const crack = cr < 0.04 ? 0.6 : 1;
    const k = (1 + n1 * 0.25) * crack;
    return [clamp255(128 * k), clamp255(124 * k), clamp255(116 * k), n1 - (cr < 0.04 ? 0.4 : 0)];
  });
  return toTexture(p.canvas);
}

function sandTexture(w) {
  const p = paint(w, (x, y) => {
    const n1 = tnoise(noise, x + 500, y, w, 8, 4);
    const ripple = Math.sin((y + n1 * 18) / w * Math.PI * 2 * 18) * 0.04;
    const k = 1 + n1 * 0.1 + ripple;
    return [clamp255(206 * k), clamp255(184 * k), clamp255(136 * k), ripple * 4];
  });
  return toTexture(p.canvas);
}

function farmTexture(w) {
  const rnd = mulberry32(5);
  const p = paint(w, (x, y) => {
    const row = Math.sin((x / w) * Math.PI * 2 * 8);
    const n1 = tnoise(noise, x, y, w, 10, 3);
    const k = 0.85 + n1 * 0.15 + row * 0.12;
    return [clamp255(110 * k), clamp255(78 * k), clamp255(50 * k), row];
  });
  const ctx = p.ctx;
  // crop rows
  for (let r = 0; r < 8; r++) {
    const cx = (r + 0.5) * (w / 8);
    for (let y = 0; y < w; y += 3) {
      const g = 120 + rnd() * 80;
      ctx.fillStyle = `rgba(${(g * 0.75) | 0},${g | 0},${(g * 0.3) | 0},0.9)`;
      ctx.fillRect(cx - 3 + rnd() * 2, y, 4 + rnd() * 2, 2.5);
    }
  }
  return toTexture(p.canvas);
}

// ---------------------------------------------------------------- buildings
function stoneWallTexture(w) {
  const rnd = mulberry32(42);
  const c = makeCanvas(w); const ctx = c.getContext('2d');
  const h = new Float32Array(w * w);
  ctx.fillStyle = '#6d6a63'; ctx.fillRect(0, 0, w, w);
  const rows = 8, rh = w / rows;
  const blocks = [];
  for (let r = 0; r < rows; r++) {
    let x = r % 2 ? -rnd() * rh : 0;
    while (x < w) {
      const bw = rh * (1.2 + rnd() * 1.3);
      blocks.push([x, r * rh, bw, rh]);
      x += bw;
    }
  }
  const img = ctx.getImageData(0, 0, w, w);
  const d = img.data;
  for (const [bx, by, bw, bh] of blocks) {
    const tint = 0.78 + rnd() * 0.35;
    const warm = rnd() * 14 - 4;
    for (let y = Math.floor(by); y < by + bh; y++) {
      for (let xx = Math.floor(bx); xx < bx + bw; xx++) {
        const x = ((xx % w) + w) % w;
        const yy = y % w;
        const ex = Math.min(xx - bx, bx + bw - xx), ey = Math.min(y - by, by + bh - y);
        const edge = Math.min(ex, ey);
        const i = (yy * w + x) * 4;
        if (edge < 1.6) { d[i] = 62; d[i + 1] = 58; d[i + 2] = 52; h[yy * w + x] = 0; continue; }
        const n = tnoise(noise, x, yy, w, 12, 3);
        const bev = Math.min(1, edge / 5);
        const k = tint * (0.82 + 0.18 * bev) * (1 + n * 0.16);
        d[i] = clamp255((150 + warm) * k); d[i + 1] = clamp255(144 * k); d[i + 2] = clamp255((132 - warm) * k);
        h[yy * w + x] = bev * 0.8 + n * 0.25;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  // moss on lower rows
  for (let i = 0; i < 260; i++) {
    const x = rnd() * w, y = w - rnd() * rnd() * w * 0.5;
    ctx.fillStyle = `rgba(${70 + rnd() * 20},${90 + rnd() * 30},${40},${0.12 + rnd() * 0.15})`;
    ctx.beginPath(); ctx.arc(x, y, 1 + rnd() * 4, 0, 7); ctx.fill();
  }
  return { map: toTexture(c), normal: normalFromHeight(h, w, 3) };
}

function plankTexture(w, base = [126, 88, 56]) {
  const rnd = mulberry32(77 + base[0]);
  const c = makeCanvas(w); const ctx = c.getContext('2d');
  const h = new Float32Array(w * w);
  const img = ctx.createImageData(w, w); const d = img.data;
  const boards = 6, bw = w / boards;
  const tints = Array.from({ length: boards }, () => 0.8 + rnd() * 0.35);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const b = Math.floor(x / bw), lx = x - b * bw;
    const grain = Math.sin((x * 0.9 + tnoise(noise, x, y, w, 3, 3) * 30 + b * 13) * 0.55) * 0.5 + 0.5;
    const n = tnoise(noiseB, x, y, w, 20, 2);
    let k = tints[b] * (0.85 + grain * 0.18 + n * 0.1);
    let hh = 0.6 + grain * 0.1;
    if (lx < 1.5 || lx > bw - 1.5) { k *= 0.45; hh = 0; }
    const i = (y * w + x) * 4;
    d[i] = clamp255(base[0] * k); d[i + 1] = clamp255(base[1] * k); d[i + 2] = clamp255(base[2] * k); d[i + 3] = 255;
    h[y * w + x] = hh;
  }
  ctx.putImageData(img, 0, 0);
  // knots / nails
  for (let b = 0; b < boards; b++) {
    for (let k = 0; k < 2; k++) {
      ctx.fillStyle = 'rgba(40,28,20,0.6)';
      ctx.beginPath(); ctx.ellipse(b * bw + bw * (0.3 + rnd() * 0.4), rnd() * w, 2, 3.5, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(30,30,30,0.8)';
    ctx.fillRect(b * bw + bw / 2 - 1, 8, 2, 2); ctx.fillRect(b * bw + bw / 2 - 1, w - 10, 2, 2);
  }
  return { map: toTexture(c), normal: normalFromHeight(h, w, 2) };
}

function plasterTexture(w) {
  const rnd = mulberry32(12);
  const p = paint(w, (x, y) => {
    const n = tnoise(noise, x, y, w, 7, 5), n2 = tnoise(noiseB, x, y, w, 2, 2);
    const k = 1 + n * 0.07 + n2 * 0.05;
    return [clamp255(228 * k), clamp255(214 * k), clamp255(184 * k), n];
  });
  const ctx = p.ctx;
  for (let i = 0; i < 30; i++) { // stains
    const x = rnd() * w, y = rnd() * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 10 + rnd() * 30);
    g.addColorStop(0, 'rgba(120,100,70,0.12)'); g.addColorStop(1, 'rgba(120,100,70,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
  }
  return { map: toTexture(p.canvas), normal: normalFromHeight(p.height, w, 1.2) };
}

function roofTileTexture(w, col = [168, 72, 48]) {
  const rnd = mulberry32(col[0] * 3);
  const c = makeCanvas(w); const ctx = c.getContext('2d');
  const h = new Float32Array(w * w);
  const img = ctx.createImageData(w, w); const d = img.data;
  const rows = 10, cols = 8, rh = w / rows, cw = w / cols;
  const tints = []; for (let i = 0; i < rows * cols * 2; i++) tints.push(0.75 + rnd() * 0.4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const r = Math.floor(y / rh), ly = (y - r * rh) / rh;
    const off = (r % 2) * cw * 0.5;
    const cx = Math.floor((x + off) / cw), lx = ((x + off) % cw) / cw;
    const curve = Math.sin(lx * Math.PI); // barrel tile
    const t = tints[(r * cols + (cx % cols)) % tints.length];
    const shade = (0.55 + 0.45 * curve) * (0.75 + 0.35 * ly) * t;
    const n = tnoise(noise, x, y, w, 16, 2);
    let k = shade * (1 + n * 0.1);
    let hh = curve * 0.6 + ly * 0.5;
    if (ly > 0.92) { k *= 0.5; hh = 0; }
    const i = (y * w + x) * 4;
    d[i] = clamp255(col[0] * k); d[i + 1] = clamp255(col[1] * k); d[i + 2] = clamp255(col[2] * k); d[i + 3] = 255;
    h[y * w + x] = hh;
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 40; i++) { // lichen
    ctx.fillStyle = `rgba(${150 + rnd() * 50},${150 + rnd() * 40},90,${0.1 + rnd() * 0.15})`;
    ctx.beginPath(); ctx.arc(rnd() * w, rnd() * w, 1 + rnd() * 3, 0, 7); ctx.fill();
  }
  return { map: toTexture(c), normal: normalFromHeight(h, w, 3) };
}

function thatchTexture(w) {
  const rnd = mulberry32(31);
  const c = makeCanvas(w); const ctx = c.getContext('2d');
  ctx.fillStyle = '#8a6a32'; ctx.fillRect(0, 0, w, w);
  for (let i = 0; i < w * 9; i++) {
    const x = rnd() * w, y = rnd() * w, len = 8 + rnd() * 18;
    const l = 120 + rnd() * 90;
    ctx.strokeStyle = `rgba(${l | 0},${(l * 0.82) | 0},${(l * 0.45) | 0},${0.5 + rnd() * 0.5})`;
    ctx.lineWidth = 0.8 + rnd();
    ctx.beginPath();
    for (const ox of [0, w, -w]) for (const oy of [0, w, -w]) { ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + (rnd() - 0.5) * 2, y + oy + len); }
    ctx.stroke();
  }
  // layer bands
  for (let r = 0; r < 6; r++) {
    const y = (r + 1) * w / 6;
    const g = ctx.createLinearGradient(0, y - 8, 0, y);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,25,5,0.45)');
    ctx.fillStyle = g; ctx.fillRect(0, y - 8, w, 8);
  }
  const data = ctx.getImageData(0, 0, w, w).data;
  const h = new Float32Array(w * w);
  for (let i = 0; i < w * w; i++) h[i] = data[i * 4] / 255;
  return { map: toTexture(c), normal: normalFromHeight(h, w, 2) };
}

function shingleTexture(w) {
  return roofTileTexture(w, [92, 88, 96]);
}

function cobbleTexture(w) {
  const rnd = mulberry32(8);
  const c = makeCanvas(w); const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a443c'; ctx.fillRect(0, 0, w, w);
  const h = new Float32Array(w * w);
  for (let i = 0; i < 180; i++) {
    const x = rnd() * w, y = rnd() * w, r = 6 + rnd() * 8;
    const l = 100 + rnd() * 60;
    for (const ox of [0, w, -w]) for (const oy of [0, w, -w]) {
      const g = ctx.createRadialGradient(x + ox - r * 0.3, y + oy - r * 0.3, 1, x + ox, y + oy, r);
      g.addColorStop(0, `rgb(${l + 30},${l + 25},${l + 15})`); g.addColorStop(1, `rgb(${l * 0.6},${l * 0.58},${l * 0.5})`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x + ox, y + oy, r, r * 0.8, rnd(), 0, 7); ctx.fill();
    }
  }
  const data = ctx.getImageData(0, 0, w, w).data;
  for (let i = 0; i < w * w; i++) h[i] = data[i * 4] / 255;
  return { map: toTexture(c), normal: normalFromHeight(h, w, 2.5) };
}

function clothTexture(w) {
  const p = paint(w, (x, y) => {
    const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 1 : 0.9;
    const n = tnoise(noise, x, y, w, 8, 2);
    const v = 235 * weave * (1 + n * 0.05);
    return [v, v, v, weave];
  });
  return toTexture(p.canvas);
}

// soft particle sprite
function particleTexture() {
  const c = makeCanvas(64); const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Meadow detail texture (linear data, tileable), tinted in the terrain shader by the shared grass palette.
//  R: blade strokes seen from above (light tips over dark undergrowth)
//  G: soft clump mottling
//  B: clover / leafy patches
// Returns { map, normal } where normal is derived from the stroke layer.
function grassDetailTexture(w = 512) {
  const rnd = mulberry32(4242);
  const c = makeCanvas(w); const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(92,92,92)'; ctx.fillRect(0, 0, w, w);
  // soft dark undergrowth blobs
  for (let i = 0; i < 520; i++) {
    const x = rnd() * w, y = rnd() * w, r = 6 + rnd() * 16, v = 40 + rnd() * 40;
    for (const [ox, oy] of wrapOffsets(x, y, r + 2, w)) {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(${v | 0},${v | 0},${v | 0},0.55)`); g.addColorStop(1, `rgba(${v | 0},${v | 0},${v | 0},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // tufts: blades fanning out from clump centres, dark first then progressively lighter (depth layering)
  const blade = (x, y, ang, len, wid, v, a) => {
    const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
    const nx = -Math.sin(ang) * wid, ny = Math.cos(ang) * wid;
    const bend = (rnd() - 0.5) * len * 0.35;
    for (const [ox, oy] of wrapOffsets(x, y, len + 4, w)) {
      ctx.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},${a})`;
      ctx.beginPath();
      ctx.moveTo(x + ox - nx, y + oy - ny);
      ctx.quadraticCurveTo((x + ex) / 2 + ox - ny * 0 + Math.cos(ang + 1.57) * bend, (y + ey) / 2 + oy + Math.sin(ang + 1.57) * bend, ex + ox, ey + oy);
      ctx.quadraticCurveTo((x + ex) / 2 + ox + Math.cos(ang + 1.57) * bend, (y + ey) / 2 + oy + Math.sin(ang + 1.57) * bend, x + ox + nx, y + oy + ny);
      ctx.closePath(); ctx.fill();
    }
  };
  const layers = [[55, 90, 0.85], [95, 135, 0.8], [140, 185, 0.75], [185, 235, 0.7]];
  const clumps = [];
  for (let i = 0; i < 420; i++) clumps.push([rnd() * w, rnd() * w, 0.6 + rnd() * 0.8]);
  for (const [v0, v1, al] of layers) {
    for (const [cx, cy, k] of clumps) {
      const n = 3 + Math.floor(rnd() * 5 * k);
      for (let j = 0; j < n; j++) {
        const ang = rnd() * Math.PI * 2, off = rnd() * 4;
        blade(cx + Math.cos(ang) * off, cy + Math.sin(ang) * off, ang + (rnd() - 0.5) * 0.6, (9 + rnd() * 18) * k, 1.2 + rnd() * 1.6, v0 + rnd() * (v1 - v0), al);
      }
    }
    // loose blades between the clumps
    for (let i = 0; i < 900; i++) blade(rnd() * w, rnd() * w, rnd() * Math.PI * 2, 6 + rnd() * 13, 0.9 + rnd() * 1.2, v0 + rnd() * (v1 - v0), al * 0.85);
  }
  const strokes = ctx.getImageData(0, 0, w, w).data;
  // clover / broad-leaf patches
  const c2 = makeCanvas(w); const ctx2 = c2.getContext('2d');
  ctx2.fillStyle = '#000'; ctx2.fillRect(0, 0, w, w);
  for (let i = 0; i < 70; i++) {
    const px = rnd() * w, py = rnd() * w, pr = 10 + rnd() * 22;
    for (let j = 0; j < 14; j++) {
      const a = rnd() * Math.PI * 2, d = rnd() * pr, x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
      for (const [ox, oy] of wrapOffsets(x, y, 8, w)) {
        ctx2.fillStyle = `rgba(255,255,255,${0.5 + rnd() * 0.5})`;
        for (let l = 0; l < 3; l++) { const la = a + l * 2.09 + rnd() * 0.3; ctx2.beginPath(); ctx2.arc(x + ox + Math.cos(la) * 2.2, y + oy + Math.sin(la) * 2.2, 2.1, 0, Math.PI * 2); ctx2.fill(); }
      }
    }
  }
  const clover = ctx2.getImageData(0, 0, w, w).data;
  const out = new Uint8Array(w * w * 4);
  const height = new Float32Array(w * w);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const m = tnoise(noiseB, x, y, w, 9, 3) * 0.5 + tnoise(noise, x + 37, y + 11, w, 22, 2) * 0.35;
    const sv = strokes[i * 4] / 255;
    out[i * 4] = strokes[i * 4];
    out[i * 4 + 1] = clamp255(128 + m * 230);
    out[i * 4 + 2] = clover[i * 4];
    out[i * 4 + 3] = 255;
    height[i] = sv * 0.8 + m * 0.25;
  }
  const map = new THREE.DataTexture(out, w, w, THREE.RGBAFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.NoColorSpace;
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const normal = normalFromHeight(height, w, 2.2);
  normal.flipY = false; // match the DataTexture row order of the colour map
  return { map, normal };
}
function wrapOffsets(x, y, r, w) {
  const xs = [0], ys = [0];
  if (x < r) xs.push(w); if (x > w - r) xs.push(-w);
  if (y < r) ys.push(w); if (y > w - r) ys.push(-w);
  const o = [];
  for (const ox of xs) for (const oy of ys) o.push([ox, oy]);
  return o;
}

// heraldic emblem textures for flags (white symbol; tinted in shader by team color)
export function emblemCanvas(sigil, fg = '#f5e6b8', bg = null, size = 128) {
  const c = makeCanvas(size); const ctx = c.getContext('2d');
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
  ctx.save(); ctx.translate(size / 2, size / 2); ctx.scale(size / 128, size / 128);
  ctx.fillStyle = fg; ctx.strokeStyle = fg; ctx.lineWidth = 6;
  drawSigil(ctx, sigil);
  ctx.restore();
  return c;
}

export function drawSigil(ctx, sigil) {
  ctx.beginPath();
  if (sigil === 'lion') {
    // heraldic lion rampant (facing dexter)
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.save(); ctx.translate(4, 6); ctx.rotate(-0.38); ctx.beginPath(); ctx.ellipse(0, 0, 13, 25, 0, 0, 7); ctx.fill(); ctx.restore();
    // mane
    ctx.beginPath();
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r = i % 2 ? 13 : 19; ctx.lineTo(-9 + Math.cos(a) * r, -24 + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill();
    // head & muzzle
    ctx.beginPath(); ctx.arc(-12, -25, 10, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-18, -31); ctx.lineTo(-31, -27); ctx.lineTo(-30, -20); ctx.lineTo(-24, -17); ctx.lineTo(-14, -18); ctx.closePath(); ctx.fill();
    // raised forelegs with claws
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-4, -10); ctx.lineTo(-22, -10); ctx.lineTo(-33, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-22, 6); ctx.lineTo(-35, 0); ctx.stroke();
    // hind legs
    ctx.beginPath(); ctx.moveTo(8, 22); ctx.lineTo(-6, 34); ctx.lineTo(-19, 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(20, 36); ctx.lineTo(10, 44); ctx.stroke();
    // tail with tuft
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(15, 16); ctx.quadraticCurveTo(40, 8, 30, -14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(30, -14); ctx.lineTo(36, -26); ctx.lineTo(28, -20); ctx.lineTo(24, -28); ctx.lineTo(24, -14); ctx.closePath(); ctx.fill();
    // tongue & eye
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(-15, -28, 2.2, 0, 7); ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  } else if (sigil === 'sun') {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = i % 2 ? 46 : 36;
      ctx.moveTo(Math.cos(a - 0.12) * 22, Math.sin(a - 0.12) * 22); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a + 0.12) * 22, Math.sin(a + 0.12) * 22);
    }
    ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.fill();
  } else if (sigil === 'tower') {
    ctx.fillRect(-22, -20, 44, 58);
    for (let i = 0; i < 4; i++) ctx.fillRect(-26 + i * 15, -38, 9, 20);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(0, 26, 10, Math.PI, 0); ctx.rect(-10, 26, 20, 12); ctx.fill();
    ctx.fillRect(-4, -6, 8, 14);
    ctx.globalCompositeOperation = 'source-over';
  } else if (sigil === 'horse') {
    ctx.moveTo(-30, 40); ctx.quadraticCurveTo(-28, 0, -6, -20); ctx.lineTo(-14, -42); ctx.lineTo(4, -28);
    ctx.quadraticCurveTo(30, -26, 34, -6); ctx.lineTo(26, 2); ctx.quadraticCurveTo(10, -6, 6, 6); ctx.quadraticCurveTo(10, 24, 24, 40); ctx.closePath(); ctx.fill();
  } else if (sigil === 'crown') {
    ctx.moveTo(-36, 24); ctx.lineTo(-40, -20); ctx.lineTo(-18, 2); ctx.lineTo(0, -30); ctx.lineTo(18, 2); ctx.lineTo(40, -20); ctx.lineTo(36, 24); ctx.closePath(); ctx.fill();
    ctx.fillRect(-36, 28, 72, 10);
  } else if (sigil === 'eagle') {
    ctx.moveTo(0, -36); ctx.lineTo(8, -20); ctx.lineTo(44, -26); ctx.lineTo(20, 0); ctx.lineTo(30, 10); ctx.lineTo(8, 8); ctx.lineTo(12, 36); ctx.lineTo(0, 26);
    ctx.lineTo(-12, 36); ctx.lineTo(-8, 8); ctx.lineTo(-30, 10); ctx.lineTo(-20, 0); ctx.lineTo(-44, -26); ctx.lineTo(-8, -20); ctx.closePath(); ctx.fill();
  } else { // cross / default
    ctx.fillRect(-8, -40, 16, 80); ctx.fillRect(-32, -14, 64, 16);
  }
}

// Banner flag texture: team color field with emblem, borders
function bannerTexture(sigil) {
  const w = 128, c = makeCanvas(w, w * 2); const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, w * 2);
  // white = team color tint area; emblem drawn in pure gold-ish yellow which shader keeps
  ctx.fillStyle = '#000000'; // black marks = trim (shader maps to gold)
  ctx.fillRect(0, 0, w, 8); ctx.fillRect(0, 0, 8, w * 2); ctx.fillRect(w - 8, 0, 8, w * 2);
  // swallowtail drawn in geometry; emblem:
  const e = emblemCanvas(sigil, '#000000', null, 100);
  ctx.drawImage(e, 14, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildTextures() {
  const T = {};
  T.grassDetail = grassDetailTexture(512);
  T.dirt = dirtTexture(512);
  T.rock = rockTexture(256);
  T.sand = sandTexture(256);
  T.farm = farmTexture(256);
  T.stone = stoneWallTexture(256);
  T.wood = plankTexture(256);
  T.darkWood = plankTexture(256, [86, 58, 38]);
  T.plaster = plasterTexture(256);
  T.roof = roofTileTexture(256);
  T.roofBlue = roofTileTexture(256, [70, 84, 120]);
  T.thatch = thatchTexture(256);
  T.shingle = shingleTexture(256);
  T.cobble = cobbleTexture(256);
  T.cloth = clothTexture(64);
  T.particle = particleTexture();
  T.banners = {};
  for (const s of ['lion', 'sun', 'tower', 'horse', 'crown', 'eagle']) T.banners[s] = bannerTexture(s);
  return T;
}

// Icons for resources (2D canvases -> dataURL) used by UI
export function resourceIcon(kind, size = 64) {
  const c = makeCanvas(size); const ctx = c.getContext('2d');
  ctx.scale(size / 64, size / 64);
  ctx.lineJoin = 'round';
  if (kind === 'food') {
    // roast meat + wheat
    ctx.save(); ctx.translate(32, 34); ctx.rotate(-0.5);
    ctx.fillStyle = '#e8d7b0'; ctx.fillRect(10, -4, 18, 8); ctx.beginPath(); ctx.arc(28, -4, 5, 0, 7); ctx.arc(28, 4, 5, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(-4, -6, 2, 0, 0, 22); g.addColorStop(0, '#e2875a'); g.addColorStop(0.6, '#a6452b'); g.addColorStop(1, '#5e2215');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(-2, 0, 20, 15, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3a140b'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,180,0.5)'; ctx.beginPath(); ctx.ellipse(-8, -6, 7, 3, -0.3, 0, 7); ctx.fill();
    ctx.restore();
  } else if (kind === 'wood') {
    for (const [x, y] of [[14, 40], [36, 40], [25, 22]]) {
      ctx.fillStyle = '#7a4a26'; ctx.fillRect(x - 12, y - 8, 26, 16);
      ctx.fillStyle = '#5a3418'; ctx.fillRect(x - 12, y - 8, 26, 3);
      const g = ctx.createRadialGradient(x + 14, y, 1, x + 14, y, 9); g.addColorStop(0, '#f0c98a'); g.addColorStop(0.7, '#c28a4e'); g.addColorStop(1, '#6b3d1c');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x + 14, y, 6, 8, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x + 14, y, 3, 4.5, 0, 0, 7); ctx.stroke();
    }
  } else if (kind === 'gold') {
    for (const [x, y, r] of [[22, 40, 13], [40, 42, 11], [31, 26, 12]]) {
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, 1, x, y, r); g.addColorStop(0, '#fff6b8'); g.addColorStop(0.45, '#f0c030'); g.addColorStop(1, '#7c5208');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.42, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#b07e12'; ctx.fillRect(x - r, y, r * 2, 4);
      ctx.strokeStyle = '#5c3c05'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.42, 0, 0, 7); ctx.stroke();
    }
  } else if (kind === 'stone') {
    const pts = [[10, 48], [16, 26], [30, 14], [48, 20], [56, 40], [46, 54], [20, 56]];
    const g = ctx.createLinearGradient(10, 10, 56, 56); g.addColorStop(0, '#d8d4cc'); g.addColorStop(1, '#5d5a55');
    ctx.fillStyle = g; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3a3835'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.moveTo(16, 26); ctx.lineTo(32, 32); ctx.lineTo(48, 20); ctx.moveTo(32, 32); ctx.lineTo(30, 54); ctx.stroke();
  } else if (kind === 'pop') {
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath(); ctx.arc(22, 20, 8, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(22, 44, 13, 16, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#c8b890';
    ctx.beginPath(); ctx.arc(42, 22, 7, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(42, 46, 11, 14, 0, Math.PI, 0); ctx.fill();
  }
  return c.toDataURL();
}
