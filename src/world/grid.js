// Occupancy grid + A* pathfinding with binary heap and line-of-sight smoothing.
import { F_WATER, F_RES, F_BUILD, F_SHALLOW } from './map.js';

const BLOCK = F_WATER | F_RES | F_BUILD;
const SQ2 = Math.SQRT2;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];

export class Grid {
  constructor(n) {
    this.n = n;
    this.flags = new Uint8Array(n * n);
    this.obj = new Array(n * n).fill(null);
    this.g = new Float32Array(n * n);
    this.parent = new Int32Array(n * n);
    this.seen = new Uint32Array(n * n);
    this.closed = new Uint32Array(n * n);
    this.stamp = 0;
    this.heap = new Int32Array(n * n * 2);
    this.heapF = new Float32Array(n * n * 2);
    this.heapSize = 0;
  }
  inb(x, z) { return x >= 0 && z >= 0 && x < this.n && z < this.n; }
  walkable(x, z) { return this.inb(x, z) && (this.flags[z * this.n + x] & BLOCK) === 0; }
  walkableW(wx, wz) { return this.walkable(Math.floor(wx), Math.floor(wz)); }
  setFlag(x, z, f, on) {
    if (!this.inb(x, z)) return;
    const i = z * this.n + x;
    if (on) this.flags[i] |= f; else this.flags[i] &= ~f;
  }
  setRect(x0, z0, w, h, f, on, obj) {
    for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) {
      if (!this.inb(x, z)) continue;
      this.setFlag(x, z, f, on);
      if (obj !== undefined) this.obj[z * this.n + x] = on ? obj : null;
    }
  }
  rectFree(x0, z0, w, h, allowMask = 0) {
    for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) {
      if (!this.inb(x, z)) return false;
      const f = this.flags[z * this.n + x] & ~allowMask;
      if (f & (BLOCK | F_SHALLOW)) return false;
    }
    return true;
  }
  objAt(x, z) { return this.inb(x, z) ? this.obj[z * this.n + x] : null; }

  // nearest walkable cell to (cx,cz) by spiral search
  nearestWalkable(cx, cz, maxR = 12) {
    cx = Math.floor(cx); cz = Math.floor(cz);
    if (this.walkable(cx, cz)) return [cx, cz];
    for (let r = 1; r <= maxR; r++) {
      let best = null, bd = 1e9;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (this.walkable(cx + dx, cz + dz)) { const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = [cx + dx, cz + dz]; } }
      }
      if (best) return best;
    }
    return null;
  }

  push(i, f) {
    let k = this.heapSize++;
    const H = this.heap, F = this.heapF;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (F[p] <= f) break;
      H[k] = H[p]; F[k] = F[p]; k = p;
    }
    H[k] = i; F[k] = f;
  }
  pop() {
    const H = this.heap, F = this.heapF;
    const top = H[0];
    const last = --this.heapSize;
    if (last > 0) {
      const li = H[last], lf = F[last];
      let k = 0;
      while (true) {
        let c = 2 * k + 1;
        if (c >= last) break;
        if (c + 1 < last && F[c + 1] < F[c]) c++;
        if (F[c] >= lf) break;
        H[k] = H[c]; F[k] = F[c]; k = c;
      }
      H[k] = li; F[k] = lf;
    }
    return top;
  }

  /**
   * Find a path from world (sx,sz) to a goal rect of cells [gx0..gx1]x[gz0..gz1] (inclusive).
   * Returns array of world waypoints, or null.
   */
  findPath(sx, sz, gx0, gz0, gx1, gz1, maxNodes = 14000) {
    const n = this.n;
    let start = [Math.floor(sx), Math.floor(sz)];
    if (!this.walkable(start[0], start[1])) { start = this.nearestWalkable(start[0], start[1], 4); if (!start) return null; }
    gx0 = Math.max(0, gx0); gz0 = Math.max(0, gz0); gx1 = Math.min(n - 1, gx1); gz1 = Math.min(n - 1, gz1);
    // ensure at least one walkable goal cell exists; otherwise expand goal to nearest walkable
    let anyGoal = false;
    for (let z = gz0; z <= gz1 && !anyGoal; z++) for (let x = gx0; x <= gx1; x++) if (this.walkable(x, z)) { anyGoal = true; break; }
    if (!anyGoal) {
      const nw = this.nearestWalkable((gx0 + gx1) / 2, (gz0 + gz1) / 2, 10);
      if (!nw) return null;
      gx0 = gx1 = nw[0]; gz0 = gz1 = nw[1];
    }
    const inGoal = (x, z) => x >= gx0 && x <= gx1 && z >= gz0 && z <= gz1;
    const hFn = (x, z) => {
      const dx = Math.max(gx0 - x, 0, x - gx1), dz = Math.max(gz0 - z, 0, z - gz1);
      return Math.max(dx, dz) + (SQ2 - 1) * Math.min(dx, dz);
    };
    this.stamp++;
    const st = this.stamp;
    this.heapSize = 0;
    const si = start[1] * n + start[0];
    this.g[si] = 0; this.parent[si] = -1; this.seen[si] = st;
    this.push(si, hFn(start[0], start[1]));
    let best = si, bestH = hFn(start[0], start[1]);
    let found = -1, count = 0;
    const flags = this.flags;
    while (this.heapSize > 0) {
      const cur = this.pop();
      if (this.closed[cur] === st) continue;
      this.closed[cur] = st;
      const cx = cur % n, cz = (cur / n) | 0;
      if (inGoal(cx, cz)) { found = cur; break; }
      if (++count > maxNodes) break;
      const hc = hFn(cx, cz);
      if (hc < bestH) { bestH = hc; best = cur; }
      const gc = this.g[cur];
      for (let d = 0; d < 8; d++) {
        const D = DIRS[d];
        const nx = cx + D[0], nz = cz + D[1];
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = nz * n + nx;
        if (flags[ni] & BLOCK) continue;
        if (D[2] > 1) { // no corner cutting
          if ((flags[cz * n + nx] & BLOCK) || (flags[nz * n + cx] & BLOCK)) continue;
        }
        if (this.closed[ni] === st) continue;
        const cost = gc + D[2] * ((flags[ni] & F_SHALLOW) ? 1.6 : 1);
        if (this.seen[ni] !== st || cost < this.g[ni]) {
          this.seen[ni] = st; this.g[ni] = cost; this.parent[ni] = cur;
          this.push(ni, cost + hFn(nx, nz) * 1.05);
        }
      }
    }
    const end = found >= 0 ? found : best;
    // reconstruct
    const cells = [];
    let c = end;
    while (c >= 0) { cells.push(c); c = this.parent[c]; if (cells.length > 4000) break; }
    cells.reverse();
    // smooth via line of sight
    const pts = [];
    let anchor = 0;
    pts.push(cells[0]);
    for (let i = 2; i < cells.length; i++) {
      if (!this.los(cells[anchor], cells[i])) { anchor = i - 1; pts.push(cells[anchor]); }
    }
    if (cells.length > 1) pts.push(cells[cells.length - 1]);
    const out = pts.slice(1).map(ci => ({ x: (ci % n) + 0.5, z: ((ci / n) | 0) + 0.5 }));
    out.partial = found < 0;
    return out;
  }

  // supercover line check between cell indices
  los(a, b) {
    const n = this.n;
    let x0 = a % n, z0 = (a / n) | 0;
    const x1 = b % n, z1 = (b / n) | 0;
    const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0);
    const sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1;
    let err = dx - dz;
    const flags = this.flags;
    let steps = dx + dz + 2;
    while (steps-- > 0) {
      if (flags[z0 * n + x0] & BLOCK) return false;
      if (flags[z0 * n + x0] & F_SHALLOW) return false;
      if (x0 === x1 && z0 === z1) return true;
      const e2 = 2 * err;
      if (e2 > -dz && e2 < dx) { // diagonal step: check both neighbors
        if ((flags[z0 * n + x0 + sx] & BLOCK) || (flags[(z0 + sz) * n + x0] & BLOCK)) return false;
      }
      if (e2 > -dz) { err -= dz; x0 += sx; }
      if (e2 < dx) { err += dx; z0 += sz; }
    }
    return true;
  }

  // straight walkability between two world points (for short direct moves)
  clearLine(ax, az, bx, bz) {
    const n = this.n;
    return this.los(Math.floor(az) * n + Math.floor(ax), Math.floor(bz) * n + Math.floor(bx));
  }
}
