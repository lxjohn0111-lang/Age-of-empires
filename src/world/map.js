// Procedural map generation: heightmap, water, forests, resources, starting positions.
import { Noise2D, RNG, clamp, smoothstep, dist } from '../util.js';

export const WATER_LEVEL = 0;
export const F_WATER = 1, F_RES = 2, F_BUILD = 4, F_SHALLOW = 8;

export class GameMap {
  constructor({ size = 160, seed = 1, type = 'heartlands', players = 2, teams = null }) {
    this.size = size;
    this.seed = seed;
    this.type = type;
    this.numPlayers = players;
    this.teams = teams;
    this.rng = new RNG(seed);
    this.noise = new Noise2D(seed);
    this.noise2 = new Noise2D(seed * 7 + 3);
    const n = size + 1;
    this.heights = new Float32Array(n * n);
    this.water = new Uint8Array(size * size); // 0 land, 1 deep, 2 shallow
    this.forestMask = new Float32Array(size * size);
  }

  h(x, z) { return this.heights[z * (this.size + 1) + x]; }

  heightAt(x, z) {
    const s = this.size;
    x = clamp(x, 0, s - 0.001); z = clamp(z, 0, s - 0.001);
    const x0 = Math.floor(x), z0 = Math.floor(z), tx = x - x0, tz = z - z0;
    const n = s + 1, H = this.heights;
    const a = H[z0 * n + x0], b = H[z0 * n + x0 + 1], c = H[(z0 + 1) * n + x0], d = H[(z0 + 1) * n + x0 + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }
  // height for objects: never below water surface
  groundAt(x, z) { return Math.max(this.heightAt(x, z), WATER_LEVEL - 0.15); }

  generate() {
    const S = this.size, n = S + 1, rng = this.rng, N = this.noise, N2 = this.noise2;
    const t = this.type;
    const amp = t === 'highlands' ? 3.6 : t === 'blackwood' ? 1.6 : 2.2;
    // starting positions
    this.starts = this.makeStarts();
    // base heights
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      let h = 1.4 + N.fbm(x * 0.018, z * 0.018, 4) * amp + N2.fbm(x * 0.07, z * 0.07, 2) * 0.35;
      if (t === 'highlands') h += Math.max(0, N2.fbm(x * 0.03 + 9, z * 0.03, 3)) * 3.2;
      // gentle border rise
      const e = Math.min(x, z, S - x, S - z);
      h += (1 - smoothstep(0, 10, e)) * 1.5;
      this.heights[z * n + x] = h;
    }
    // water features
    const carve = (x, z, depth) => { const i = z * n + x; this.heights[i] = Math.min(this.heights[i], depth); };
    if (t === 'lakeside') {
      const cx = S / 2, cz = S / 2;
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const r = S * 0.15 + N2.noise(x * 0.04, z * 0.04) * S * 0.04;
        const d = dist(x, z, cx, cz);
        if (d < r + 6) {
          const k = smoothstep(r + 6, r - 2, d);
          const i = z * n + x;
          this.heights[i] = this.heights[i] * (1 - k) + (-2.6) * k;
        }
      }
    } else if (t === 'rivers') {
      // river perpendicular to the axis between first two starts
      const a = this.starts[0], b = this.starts[1] || { x: S - a.x, z: S - a.z };
      const ax = b.x - a.x, az = b.z - a.z, L = Math.hypot(ax, az);
      const px = -az / L, pz = ax / L; // river direction
      const fords = [-0.3, 0.0, 0.3];
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
        const rx = x - S / 2, rz = z - S / 2;
        const along = (rx * px + rz * pz) / S; // -0.7..0.7
        const across = (rx * ax + rz * az) / L + Math.sin(along * 9) * 6 + N2.noise(x * 0.03, z * 0.03) * 4;
        const w = 4.2;
        const d = Math.abs(across);
        if (d < w + 5) {
          let depth = -2.0;
          for (const f of fords) if (Math.abs(along - f) < 0.045) depth = -0.35;
          const k = smoothstep(w + 5, w - 1, d);
          const i = z * n + x;
          this.heights[i] = this.heights[i] * (1 - k) + depth * k;
        }
      }
    } else {
      // a couple of ponds away from starts
      const ponds = t === 'heartlands' ? 2 : t === 'blackwood' ? 1 : 1;
      for (let p = 0; p < ponds; p++) {
        let px, pz, ok = false;
        for (let tries = 0; tries < 50 && !ok; tries++) {
          px = rng.range(25, S - 25); pz = rng.range(25, S - 25);
          ok = this.starts.every(s => dist(px, pz, s.x, s.z) > 30);
        }
        if (!ok) continue;
        const r = rng.range(5, 9);
        for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
          const d = dist(x, z, px, pz) + N2.noise(x * 0.1, z * 0.1) * 2;
          if (d < r + 5) {
            const k = smoothstep(r + 5, r - 1, d);
            const i = z * n + x;
            this.heights[i] = this.heights[i] * (1 - k) + -1.8 * k;
          }
        }
      }
    }
    // flatten starts
    for (const s of this.starts) this.flatten(s.x, s.z, 14, 1.6);
    // classify water cells
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const h = (this.h(x, z) + this.h(x + 1, z) + this.h(x, z + 1) + this.h(x + 1, z + 1)) / 4;
      this.water[z * S + x] = h < -0.75 ? 1 : h < 0.05 ? 2 : 0;
    }
    return this.populate();
  }

  flatten(cx, cz, r, target) {
    const n = this.size + 1;
    for (let z = Math.max(0, Math.floor(cz - r - 6)); z <= Math.min(this.size, cz + r + 6); z++)
      for (let x = Math.max(0, Math.floor(cx - r - 6)); x <= Math.min(this.size, cx + r + 6); x++) {
        const d = dist(x, z, cx, cz);
        const k = smoothstep(r + 6, r, d);
        const i = z * n + x;
        this.heights[i] = this.heights[i] * (1 - k) + target * k;
      }
  }

  makeStarts() {
    const S = this.size, P = this.numPlayers, rng = this.rng;
    const starts = [];
    const R = S * (P > 2 ? 0.36 : 0.34);
    const base = rng.range(0, Math.PI * 2);
    // team layout: teams adjacent around the circle
    for (let i = 0; i < P; i++) {
      const a = base + (i / P) * Math.PI * 2 + rng.range(-0.12, 0.12);
      starts.push({ x: Math.round(S / 2 + Math.cos(a) * R), z: Math.round(S / 2 + Math.sin(a) * R), angle: a });
    }
    return starts;
  }

  isLand(x, z) {
    const S = this.size;
    if (x < 1 || z < 1 || x >= S - 1 || z >= S - 1) return false;
    return this.water[Math.floor(z) * S + Math.floor(x)] === 0;
  }

  populate() {
    const S = this.size, rng = this.rng, N = this.noise2;
    const occ = new Uint8Array(S * S);
    const res = [];
    const animals = [];
    const decor = [];
    const shrines = [];
    const free = (x, z, r = 0) => {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const cx = Math.floor(x + dx), cz = Math.floor(z + dz);
        if (!this.isLand(cx, cz) || occ[cz * S + cx]) return false;
      }
      return true;
    };
    const mark = (x, z, r = 0, v = 1) => {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const cx = Math.floor(x + dx), cz = Math.floor(z + dz);
        if (cx >= 0 && cz >= 0 && cx < S && cz < S) occ[cz * S + cx] = v;
      }
    };
    // reserve town center areas
    for (const s of this.starts) mark(s.x, s.z, 4, 2);
    const placeNear = (sx, sz, dmin, dmax, r, tries = 80, avoidStarts = 0) => {
      for (let i = 0; i < tries; i++) {
        const a = rng.range(0, Math.PI * 2), d = rng.range(dmin, dmax);
        const x = Math.floor(sx + Math.cos(a) * d), z = Math.floor(sz + Math.sin(a) * d);
        if (!free(x, z, r + 1)) continue;
        if (avoidStarts && this.starts.some(s => dist(x, z, s.x, s.z) < avoidStarts)) continue;
        return { x, z };
      }
      return null;
    };
    const addDeposit = (kind, p, amount) => { mark(p.x, p.z, 2); res.push({ kind, x: p.x, z: p.z, amount }); };
    const goldAmt = this.type === 'highlands' ? 4000 : 3000;
    // per player resources
    for (const s of this.starts) {
      // berries: cluster
      const bp = placeNear(s.x, s.z, 8, 10, 2);
      if (bp) {
        for (let i = 0; i < 8; i++) {
          const x = bp.x + (i % 3) - 1 + (i > 5 ? 1 : 0), z = bp.z + Math.floor(i / 3) - 1;
          if (free(x, z)) { mark(x, z, 0); res.push({ kind: 'berry', x, z, amount: 125 }); }
        }
        mark(bp.x, bp.z, 2);
      }
      const g1 = placeNear(s.x, s.z, 11, 13, 1); if (g1) addDeposit('gold', g1, goldAmt);
      const st1 = placeNear(s.x, s.z, 12, 15, 1); if (st1) addDeposit('stone', st1, 2000);
      const g2 = placeNear(s.x, s.z, 22, 27, 1); if (g2) addDeposit('gold', g2, goldAmt);
      // sheep near TC
      for (let i = 0; i < 5; i++) { const p = placeNear(s.x, s.z, 6, 8, 0); if (p) animals.push({ type: 'sheep', x: p.x + 0.5, z: p.z + 0.5 }); }
      for (let i = 0; i < 3; i++) { const p = placeNear(s.x, s.z, 15, 22, 0); if (p) animals.push({ type: 'sheep', x: p.x + 0.5, z: p.z + 0.5 }); }
      // deer herd
      const dp = placeNear(s.x, s.z, 17, 22, 1);
      if (dp) for (let i = 0; i < 5; i++) animals.push({ type: 'deer', x: dp.x + rng.range(-2, 2), z: dp.z + rng.range(-2, 2) });
      const bo = placeNear(s.x, s.z, 15, 20, 1); if (bo) animals.push({ type: 'boar', x: bo.x + 0.5, z: bo.z + 0.5 });
      // starting woodlines: dense patches
      for (let w = 0; w < 2; w++) {
        const wp = placeNear(s.x, s.z, 14, 18, 1);
        if (!wp) continue;
        const ang = rng.range(0, Math.PI * 2);
        for (let i = 0; i < 70; i++) {
          const along = rng.range(-7, 7), across = rng.range(-2.5, 2.5) * (1 - Math.abs(along) / 10);
          const x = Math.floor(wp.x + Math.cos(ang) * along - Math.sin(ang) * across);
          const z = Math.floor(wp.z + Math.sin(ang) * along + Math.cos(ang) * across);
          if (dist(x, z, s.x, s.z) < 11) continue;
          if (free(x, z)) { mark(x, z, 0); res.push({ kind: 'tree', x, z, amount: 100, sp: this.treeSpecies(x, z) }); }
        }
      }
    }
    // shrines
    const P = this.starts.length;
    const shrinePts = [{ x: S / 2, z: S / 2 }];
    {
      const a = this.starts[0].angle + Math.PI / 2 + (P > 2 ? Math.PI / P : 0);
      for (const sgn of [1, -1]) shrinePts.push({ x: S / 2 + Math.cos(a) * S * 0.3 * sgn, z: S / 2 + Math.sin(a) * S * 0.3 * sgn });
    }
    for (const sp of shrinePts) {
      let p = { x: Math.floor(sp.x), z: Math.floor(sp.z) };
      if (!free(p.x, p.z, 2)) p = placeNear(sp.x, sp.z, 0, 14, 2) || p;
      // flatten around shrine
      this.flatten(p.x + 0.5, p.z + 0.5, 3, Math.max(0.6, this.heightAt(p.x, p.z)));
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const cx = p.x + dx, cz = p.z + dz;
        if (cx >= 0 && cz >= 0 && cx < S && cz < S) this.water[cz * S + cx] = 0;
      }
      mark(p.x, p.z, 5, 2);
      shrines.push({ x: p.x + 0.5, z: p.z + 0.5 });
    }
    // neutral resources
    const neutralGold = this.type === 'highlands' ? 6 : 3, neutralStone = this.type === 'highlands' ? 4 : 2;
    for (let i = 0; i < neutralGold; i++) { const p = placeNear(S / 2, S / 2, 8, S * 0.42, 1, 200, 30); if (p) addDeposit('gold', p, goldAmt); }
    for (let i = 0; i < neutralStone; i++) { const p = placeNear(S / 2, S / 2, 8, S * 0.42, 1, 200, 30); if (p) addDeposit('stone', p, 2000); }
    for (let i = 0; i < 3; i++) { const p = placeNear(S / 2, S / 2, 10, S * 0.4, 1, 200, 30); if (p) for (let k = 0; k < 4; k++) animals.push({ type: 'deer', x: p.x + rng.range(-2, 2), z: p.z + rng.range(-2, 2) }); }
    for (let i = 0; i < 2; i++) { const p = placeNear(S / 2, S / 2, 15, S * 0.4, 1, 200, 32); if (p) { animals.push({ type: 'wolf', x: p.x, z: p.z }); animals.push({ type: 'wolf', x: p.x + 1, z: p.z + 1 }); } }
    for (let i = 0; i < 2; i++) { const p = placeNear(S / 2, S / 2, 10, S * 0.4, 1, 200, 30); if (p) animals.push({ type: 'boar', x: p.x, z: p.z }); }
    // corridors (keep forests from sealing players in)
    const corridor = new Uint8Array(S * S);
    const carveLine = (ax, az, bx, bz, w) => {
      const L = dist(ax, az, bx, bz);
      for (let t = 0; t <= L; t += 1) {
        const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L;
        for (let dz = -w; dz <= w; dz++) for (let dx = -w; dx <= w; dx++) {
          const cx = Math.floor(x + dx), cz = Math.floor(z + dz);
          if (cx >= 0 && cz >= 0 && cx < S && cz < S) corridor[cz * S + cx] = 1;
        }
      }
    };
    for (const s of this.starts) for (const sh of shrines) carveLine(s.x, s.z, sh.x, sh.z, 2);
    for (let i = 0; i < this.starts.length; i++) {
      const a = this.starts[i], b = this.starts[(i + 1) % this.starts.length];
      carveLine(a.x, a.z, b.x, b.z, 2);
    }
    // forests by noise
    const density = this.type === 'blackwood' ? 0.05 : this.type === 'highlands' ? 0.32 : 0.2;
    for (let z = 1; z < S - 1; z++) for (let x = 1; x < S - 1; x++) {
      const i = z * S + x;
      if (occ[i] || corridor[i] || !this.isLand(x, z)) continue;
      if (this.starts.some(s => dist(x, z, s.x, s.z) < 13)) continue;
      const e = Math.min(x, z, S - 1 - x, S - 1 - z);
      let v = N.fbm(x * 0.045, z * 0.045, 3) + (e < 6 ? 0.6 : 0);
      if (v > density && rng.chance(0.62 + Math.min(0.3, (v - density)))) {
        occ[i] = 1;
        res.push({ kind: 'tree', x, z, amount: 100, sp: this.treeSpecies(x, z) });
      } else if (v > density - 0.15 && rng.chance(0.05)) {
        occ[i] = 1;
        res.push({ kind: 'tree', x, z, amount: 100, sp: this.treeSpecies(x, z) });
      }
    }
    // stragglers
    for (let i = 0; i < S * 0.6; i++) {
      const x = rng.int(2, S - 3), z = rng.int(2, S - 3);
      if (!free(x, z, 1) || corridor[z * S + x]) continue;
      if (this.starts.some(s => dist(x, z, s.x, s.z) < 8)) continue;
      occ[z * S + x] = 1;
      res.push({ kind: 'tree', x, z, amount: 100, sp: this.treeSpecies(x, z) });
    }
    // decor (purely visual)
    for (let i = 0; i < S * S * 0.012; i++) {
      const x = rng.range(1, S - 1), z = rng.range(1, S - 1);
      const cx = Math.floor(x), cz = Math.floor(z);
      if (!this.isLand(cx, cz) || occ[cz * S + cx] === 1) continue;
      const r = rng.next();
      decor.push({ kind: r < 0.35 ? 'rock' : r < 0.7 ? 'bush' : 'flowers', x, z, rot: rng.range(0, 6.28), s: rng.range(0.7, 1.3) });
    }
    return { resources: res, animals, decor, shrines, starts: this.starts };
  }

  treeSpecies(x, z) {
    const v = this.noise.noise(x * 0.03 + 50, z * 0.03 - 20);
    const h = this.heightAt(x, z);
    if (this.type === 'blackwood') return v > -0.2 ? 'pine' : 'oak';
    if (h > 3.2 || v > 0.35) return 'pine';
    if (v < -0.35) return 'birch';
    return 'oak';
  }
}
