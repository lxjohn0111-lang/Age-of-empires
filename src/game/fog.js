// Fog of war for one team: visible / explored grids plus smoothed display values.
export class FogOfWar {
  constructor(world, team) {
    this.w = world;
    this.team = team;
    const S = world.map.size;
    this.S = S;
    this.visible = new Uint8Array(S * S);
    this.explored = new Uint8Array(S * S);
    this.display = new Uint8Array(S * S);
    this.masks = new Map();
    this.timer = 0;
    this.enabled = true;
    this.revealAll = false;
  }
  mask(r) {
    r = Math.round(r);
    let m = this.masks.get(r);
    if (!m) {
      m = [];
      for (let dz = -r; dz <= r; dz++) { const w = Math.floor(Math.sqrt(r * r - dz * dz + 0.5)); m.push([dz, w]); }
      this.masks.set(r, m);
    }
    return m;
  }
  stamp(x, z, r) {
    const S = this.S, vis = this.visible, exp = this.explored;
    const cx = Math.floor(x), cz = Math.floor(z);
    for (const [dz, w] of this.mask(r)) {
      const zz = cz + dz;
      if (zz < 0 || zz >= S) continue;
      const x0 = Math.max(0, cx - w), x1 = Math.min(S - 1, cx + w);
      const row = zz * S;
      for (let xx = x0; xx <= x1; xx++) { vis[row + xx] = 1; exp[row + xx] = 1; }
    }
  }
  compute() {
    const w = this.w;
    this.visible.fill(0);
    for (const u of w.units) {
      if (!u.alive || u.garrison || u.owner < 0) continue;
      if (w.players[u.owner].team !== this.team) continue;
      this.stamp(u.x, u.z, u.sight);
    }
    for (const b of w.buildings) {
      if (!b.alive || w.players[b.owner].team !== this.team) continue;
      this.stamp(b.x, b.z, b.sight + b.size * 0.4);
    }
    for (const s of w.shrines) if (s.owner >= 0 && w.players[s.owner].team === this.team) this.stamp(s.x, s.z, 6);
  }
  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 0.2; this.compute(); }
    const k = Math.min(255, Math.ceil(dt * 700));
    const d = this.display, vis = this.visible, exp = this.explored;
    for (let i = 0; i < d.length; i++) {
      const t = this.revealAll ? 255 : vis[i] ? 255 : exp[i] ? 128 : 0;
      const c = d[i];
      if (c < t) d[i] = Math.min(t, c + k); else if (c > t) d[i] = Math.max(t, c - (k >> 1));
    }
  }
  isVisible(x, z) {
    if (this.revealAll) return true;
    const S = this.S, cx = Math.floor(x), cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= S || cz >= S) return false;
    return this.visible[cz * S + cx] === 1;
  }
  isExplored(x, z) {
    if (this.revealAll) return true;
    const S = this.S, cx = Math.floor(x), cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= S || cz >= S) return false;
    return this.explored[cz * S + cx] === 1;
  }
}
