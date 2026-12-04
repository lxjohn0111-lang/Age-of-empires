// The simulation: map, entities, combat, production, victory conditions and commands.
import { GameMap, F_WATER, F_SHALLOW, F_BUILD, F_RES } from '../world/map.js';
import { Grid } from '../world/grid.js';
import { Unit, Building, Resource, Shrine } from './entities.js';
import { Player } from './player.js';
import { UNITS, BUILDINGS, TECHS, DECREES, DIFFICULTIES, RES } from './defs.js';
import { RNG, dist, dist2, distToRect, clamp } from '../util.js';

const HASH = 4;

export class World {
  constructor(cfg) {
    this.cfg = cfg;
    this.rng = new RNG(cfg.seed || 1);
    this.nextId = 1;
    this.time = 0;
    this.listeners = {};
    this.units = [];
    this.buildings = [];
    this.resources = [];
    this.shrines = [];
    this.projectiles = [];
    this.corpses = [];
    this.pathQueue = [];
    this.players = cfg.players.map((p, i) => new Player(i, p));
    for (const p of this.players) if (!p.isHuman) p.mods.aiGather = DIFFICULTIES[p.difficulty].gather;
    this.map = new GameMap({ size: cfg.mapSize || 160, seed: cfg.seed || 1, type: cfg.mapType || 'heartlands', players: this.players.length });
    this.grid = new Grid(this.map.size);
    this.hash = new Map();
    this.wonderTimer = null; // {player, t}
    this.shrineTimer = null; // {team, t}
    this.gameOver = null;
    this.victoryT = 0;
    this.marketPrices = { food: 100, wood: 100, stone: 100 };
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { const l = this.listeners[ev]; if (l) for (const f of l) f(...a); }

  init() {
    const gen = this.map.generate();
    const S = this.map.size;
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const w = this.map.water[z * S + x];
      if (w === 1) this.grid.setFlag(x, z, F_WATER, true);
      else if (w === 2) this.grid.setFlag(x, z, F_SHALLOW, true);
    }
    // map edges blocked
    for (let i = 0; i < S; i++) { this.grid.setFlag(i, 0, F_WATER, true); this.grid.setFlag(i, S - 1, F_WATER, true); this.grid.setFlag(0, i, F_WATER, true); this.grid.setFlag(S - 1, i, F_WATER, true); }
    this.decor = gen.decor;
    for (const r of gen.resources) {
      if (r.kind === 'tree' || r.kind === 'berry') {
        if (!this.grid.walkable(r.x, r.z)) continue;
        this.resources.push(new Resource(this, r.kind, r.x, r.z, r.amount, { sp: r.sp }));
      } else {
        if (!this.grid.rectFree(r.x - 1, r.z - 1, 3, 3)) continue;
        this.resources.push(new Resource(this, r.kind, r.x, r.z, r.amount));
      }
    }
    for (const s of gen.shrines) this.shrines.push(new Shrine(this, s.x, s.z));
    for (const a of gen.animals) {
      if (!this.grid.walkableW(a.x, a.z)) continue;
      const u = this.addUnit(a.type, -1, a.x, a.z);
      u.homeX = a.x; u.homeZ = a.z;
    }
    // players
    this.players.forEach((p, i) => {
      const s = gen.starts[i];
      p.start = { x: s.x, z: s.z };
      const tc = this.addBuilding('townCenter', i, Math.round(s.x - 2.5), Math.round(s.z - 2.5), true);
      const startAge = p.isHuman ? 0 : (this.cfg.enemyAge || 0);
      for (let a = 0; a < startAge; a++) { p.age++; const d = DECREES[p.age]; if (d) { const c = d[Math.floor(this.rng.next() * 2)]; c.apply(p); p.decrees.push(c.id); } }
      const n = 6;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        this.addUnit('villager', i, tc.x + Math.cos(a) * 3.6, tc.z + Math.sin(a) * 3.6);
      }
      this.addUnit('scout', i, tc.x + 3.8, tc.z + 3.8);
      if (startAge > 0) { for (let k = 0; k < 4; k++) this.addUnit(p.unitFor('spearman'), i, tc.x - 3.5 + k, tc.z + 4); p.res.food += 200; p.res.wood += 200; }
    });
    this.recountPop();
  }

  // ------------------------------------------------------------- entity management
  addUnit(type, owner, x, z) {
    const u = new Unit(this, type, owner, x, z);
    this.units.push(u);
    this.emit('unitAdded', u);
    return u;
  }
  addBuilding(type, owner, tx, tz, built = false) {
    const b = new Building(this, type, owner, tx, tz, built);
    this.buildings.push(b);
    if (built) { this.recountPop(); if (b.def.isFarm) { /* none */ } }
    this.emit('buildingAdded', b);
    return b;
  }

  recountPop() {
    for (const p of this.players) { p.pop = 0; p.popCap = 0; p._army = 0; p._vill = 0; }
    for (const u of this.units) {
      if (!u.alive || u.owner < 0 || u.isAnimal) continue;
      const p = this.players[u.owner];
      p.pop += u.def.pop;
      if (u.isVillager) p._vill++; else p._army += u.def.pop;
    }
    for (const b of this.buildings) if (b.alive && b.built && b.def.pop) this.players[b.owner].popCap += b.def.pop;
    for (const p of this.players) {
      p.popCap = Math.min(200, p.popCap);
      p.stats.maxArmy = Math.max(p.stats.maxArmy, p._army);
      p.stats.maxVill = Math.max(p.stats.maxVill, p._vill);
    }
  }

  // ------------------------------------------------------------- update
  update(dt) {
    if (this.gameOver && this.victoryT > 4) return;
    this.time += dt;
    // spatial hash
    this.hash.clear();
    for (const u of this.units) {
      if (!u.alive || u.garrison) continue;
      const k = ((u.x / HASH) | 0) * 1000 + ((u.z / HASH) | 0);
      let a = this.hash.get(k); if (!a) { a = []; this.hash.set(k, a); } a.push(u);
    }
    this.processPaths();
    for (let i = 0; i < this.units.length; i++) { const u = this.units[i]; if (u.alive && !u.garrison) u.update(dt); }
    for (const b of this.buildings) if (b.alive) b.update(dt);
    for (const s of this.shrines) s.update(dt);
    this.separate(dt);
    this.updateProjectiles(dt);
    // trees falling
    for (const r of this.resources) if (r.felled && r.fallT < 1) { r.fallT = Math.min(1, r.fallT + dt * 1.4); r.renderDirty = true; }
    // corpses
    for (const c of this.corpses) c.deathT += dt;
    if (this.corpses.length && this.corpses[0].deathT > 9) this.corpses = this.corpses.filter(c => c.deathT <= 9 || c.carcassRef && c.carcassRef.alive);
    // cleanup
    this._cleanT = (this._cleanT || 0) + dt;
    if (this._cleanT > 2) {
      this._cleanT = 0;
      this.units = this.units.filter(u => u.alive);
      this.buildings = this.buildings.filter(b => b.alive);
      this.resources = this.resources.filter(r => r.alive);
      this.recountPop();
      this.marketDrift();
    }
    this._victT = (this._victT || 0) + dt;
    if (this._victT > 1) { this.checkVictory(this._victT); this._victT = 0; }
    if (this.gameOver) this.victoryT += dt;
    // timeline sampling for end screen graphs
    this._tlT = (this._tlT || 0) + dt;
    if (this._tlT > 20) {
      this._tlT = 0;
      for (const p of this.players) {
        const g = p.stats.gathered;
        p.stats.timeline.push({ t: this.time, res: g.food + g.wood + g.gold + g.stone, army: p._army || 0, vill: p._vill || 0 });
      }
    }
  }

  // ------------------------------------------------------------- paths
  requestPath(u) {
    if (!u.goal) return;
    if (this.time - (u._pathFail ?? -99) < 1) return;
    // straight line shortcut
    const g = u.goal;
    let tx = g.x, tz = g.z;
    if (!g.rect && this.grid.walkableW(tx, tz) && this.grid.clearLine(u.x, u.z, tx, tz) && dist(u.x, u.z, tx, tz) < 40) {
      u.path = [{ x: tx, z: tz }]; u.pathI = 0; u.moving = true; u.pathPending = false;
      return;
    }
    if (g.rect && g.ent && g.ent.kind !== 'unit') {
      // already adjacent?
      const d = u.distTo(g.ent);
      if (d < 0.35) { u.path = null; u.moving = false; u.pathPending = false; return; }
    }
    if (!u.pathPending) { u.pathPending = true; this.pathQueue.push(u); }
  }
  processPaths() {
    let budget = 30;
    const t0 = performance.now();
    while (this.pathQueue.length && budget-- > 0 && performance.now() - t0 < 6) {
      const u = this.pathQueue.shift();
      if (!u.alive || !u.pathPending || !u.goal) { u.pathPending = false; continue; }
      u.pathPending = false;
      const g = u.goal;
      let path;
      if (g.rect) path = this.grid.findPath(u.x, u.z, g.rect[0], g.rect[1], g.rect[2], g.rect[3]);
      else {
        const cx = Math.floor(g.x), cz = Math.floor(g.z);
        path = this.grid.findPath(u.x, u.z, cx, cz, cx, cz);
        if (path && path.length && !path.partial && this.grid.walkableW(g.x, g.z)) path[path.length - 1] = { x: g.x, z: g.z };
      }
      // final approach: walk right up to the edge of the target entity
      if (g.rect && g.ent && g.ent.kind !== 'unit' && g.ent.rect && (!path || !path.partial)) {
        const r = g.ent.rect();
        const last = path && path.length ? path[path.length - 1] : { x: u.x, z: u.z };
        const px = clamp(last.x, r[0], r[2]), pz = clamp(last.z, r[1], r[3]);
        const dx = last.x - px, dz = last.z - pz, L = Math.hypot(dx, dz);
        if (L > 0.001) {
          const off = u.radius + 0.06;
          const ax = px + (dx / L) * off, az = pz + (dz / L) * off;
          if (Math.hypot(ax - last.x, az - last.z) > 0.05 && this.grid.walkableW(ax, az)) (path || (path = [])).push({ x: ax, z: az });
        }
      }
      if (path && path.length) { u.path = path; u.pathI = 0; u.moving = true; u._pathFail = -99; }
      else { u.path = null; u.moving = false; u._pathFail = this.time; }
    }
  }

  // ------------------------------------------------------------- spatial
  forUnitsInRadius(x, z, r, fn) {
    const x0 = ((x - r) / HASH) | 0, x1 = ((x + r) / HASH) | 0, z0 = ((z - r) / HASH) | 0, z1 = ((z + r) / HASH) | 0;
    const r2 = r * r;
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const a = this.hash.get(gx * 1000 + gz);
      if (!a) continue;
      for (const u of a) if (u.alive && dist2(u.x, u.z, x, z) <= r2) fn(u);
    }
  }
  nearestUnit(x, z, r, filter) {
    let best = null, bd = r * r;
    this.forUnitsInRadius(x, z, r, u => { const d = dist2(u.x, u.z, x, z); if (d < bd && filter(u)) { bd = d; best = u; } });
    return best;
  }

  separate(dt) {
    const grid = this.grid;
    for (const [k, a] of this.hash) {
      const gx = Math.floor(k / 1000), gz = k % 1000;
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
        const b = this.hash.get((gx + ox) * 1000 + gz + oz);
        if (!b) continue;
        for (const u of a) {
          if (!u.alive) continue;
          for (const v of b) {
            if (v.id <= u.id || !v.alive) continue;
            const dx = v.x - u.x, dz = v.z - u.z;
            const min = (u.radius + v.radius) * 0.85;
            const d2 = dx * dx + dz * dz;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2) || 0.01;
            const push = (min - d) * 0.5;
            const nx = d2 > 0 ? dx / d : Math.random() - 0.5, nz = d2 > 0 ? dz / d : Math.random() - 0.5;
            let wu = u.moving ? 0.3 : 0.7, wv = v.moving ? 0.3 : 0.7;
            if (u.isSiege) wu *= 0.2; if (v.isSiege) wv *= 0.2;
            // gathering/building villagers hold their spot more
            if (!u.moving && u.anim.loop) wu *= 0.4; if (!v.moving && v.anim.loop) wv *= 0.4;
            const s = wu + wv || 1;
            u.x -= nx * push * (wu / s) * 2; u.z -= nz * push * (wu / s) * 2;
            v.x += nx * push * (wv / s) * 2; v.z += nz * push * (wv / s) * 2;
          }
        }
      }
    }
    // keep out of blocked cells
    const S = this.map.size;
    for (const u of this.units) {
      if (!u.alive || u.garrison) continue;
      u.x = clamp(u.x, 1.2, S - 1.2); u.z = clamp(u.z, 1.2, S - 1.2);
      const cx = Math.floor(u.x), cz = Math.floor(u.z);
      if (!grid.walkable(cx, cz)) {
        const nw = grid.nearestWalkable(cx, cz, 6);
        if (nw) {
          const tx = nw[0] + 0.5, tz = nw[1] + 0.5;
          const dx = tx - u.x, dz = tz - u.z, d = Math.hypot(dx, dz) || 1;
          const step = Math.min(d, Math.max(dt * 6, d - 0.45));
          u.x += (dx / d) * step; u.z += (dz / d) * step;
        }
      }
    }
  }

  // ------------------------------------------------------------- queries
  isEnemy(aOwner, bOwner) {
    if (aOwner < 0 || bOwner < 0) return false;
    return this.players[aOwner].team !== this.players[bOwner].team;
  }
  findTarget(u, r, unitsOnly = false) {
    // prefer combat units, then villagers, then buildings
    let best = null, bs = -1e9;
    const buildingsOnly = u.def.buildingsOnly;
    if (!buildingsOnly) {
      this.forUnitsInRadius(u.x, u.z, r, v => {
        if (v.garrison || !u.isEnemyOf(v)) return;
        if (v.isAnimal && !v.def.hostile) return;
        if (v.isAnimal && !u.def.hostile && u.owner >= 0 && !v.def.hostile) return;
        const d = dist(u.x, u.z, v.x, v.z);
        let s = -d;
        if (!v.isVillager && !v.isAnimal) s += 4;
        if (v.isSiege && u.isCav) s += 3;
        if (v.attackedBy === u) s += 2;
        if (s > bs) { bs = s; best = v; }
      });
    }
    if (best || unitsOnly || u.owner < 0) return best;
    if (u.def.siege > 0 && (buildingsOnly || u.isSiege || !best)) {
      let bd = (buildingsOnly ? r * 1.4 : r) ;
      for (const b of this.buildings) {
        if (!b.alive || !this.isEnemy(u.owner, b.owner)) continue;
        const d = distToRect(u.x, u.z, b.tx, b.tz, b.tx + b.size, b.tz + b.size);
        if (d < bd && (b.def.attack || b.def.landmark || buildingsOnly || d < r * 0.6)) { bd = d; best = b; }
      }
    }
    return best;
  }
  findTargetForBuilding(b, r, random = false) {
    const cands = [];
    this.forUnitsInRadius(b.x, b.z, r + b.size / 2, v => {
      if (v.garrison || v.owner < 0 && !v.def.hostile) return;
      if (v.owner >= 0 && !this.isEnemy(b.owner, v.owner)) return;
      cands.push(v);
    });
    if (!cands.length) return null;
    if (random) return cands[Math.floor(Math.random() * cands.length)];
    cands.sort((a, c) => dist2(a.x, a.z, b.x, b.z) - dist2(c.x, c.z, b.x, b.z));
    return cands[0];
  }
  nearestDropoff(owner, type, x, z) {
    let best = null, bd = 1e9;
    for (const b of this.buildings) {
      if (!b.alive || !b.built || b.owner !== owner || !b.def.dropoff || !b.def.dropoff.includes(type)) continue;
      const d = distToRect(x, z, b.tx, b.tz, b.tx + b.size, b.tz + b.size);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  nearestBuilding(owner, x, z, filter, maxD = 1e9) {
    let best = null, bd = maxD;
    for (const b of this.buildings) {
      if (!b.alive || b.owner !== owner || !filter(b)) continue;
      const d = dist(x, z, b.x, b.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  findResource(sub, x, z, maxD, unit, exclude = null) {
    let best = null, bd = maxD * maxD;
    const subs = sub === 'berry' || sub === 'hunt' || sub === 'sheep' ? ['berry', 'hunt', 'sheep'] : [sub];
    for (const r of this.resources) {
      if (!r.alive || r === exclude || !subs.includes(r.sub)) continue;
      if (r.gatherers >= r.maxGatherers) continue;
      let d = dist2(x, z, r.x, r.z);
      if (r.sub !== sub) d *= 1.6;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  findIdleFarm(owner, x, z, maxD) {
    let best = null, bd = maxD;
    for (const b of this.buildings) {
      if (!b.alive || b.owner !== owner || !b.def.isFarm || !b.built) continue;
      if (b.farmWorker && b.farmWorker.alive && b.farmWorker.order.target === b) continue;
      const d = dist(x, z, b.x, b.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  entityAtCell(x, z) { return this.grid.objAt(Math.floor(x), Math.floor(z)); }

  // herdable sheep conversion
  updateHerd(s) {
    let near = null, nd = 25;
    this.forUnitsInRadius(s.x, s.z, 5, u => {
      if (u.owner < 0 || u.isAnimal) return;
      const d = dist2(u.x, u.z, s.x, s.z);
      if (d < nd) { nd = d; near = u; }
    });
    if (!near) return;
    if (s.owner === near.owner) return;
    if (s.owner >= 0) {
      // only stolen if no owner unit nearby
      let guarded = false;
      this.forUnitsInRadius(s.x, s.z, 5, u => { if (u.owner === s.owner && !u.isAnimal) guarded = true; });
      if (guarded) return;
    }
    s.owner = near.owner; s.player = this.players[near.owner];
    s.player.stats.sheep++;
    s.setOrder({ type: 'idle' });
    this.emit('sheepCaptured', s);
  }

  // ------------------------------------------------------------- combat
  attackDamage(a, t) {
    if (t.kind === 'building') return a.def.siege;
    const at = a.isVillager && t.isAnimal ? { dmg: 4, kind: 'ranged' } : a.def.attack;
    if (!at) return 0;
    let dmg = at.dmg;
    const p = a.player;
    const military = p && !a.isVillager && !a.isAnimal;
    if (military && !a.isSiege) dmg += at.kind === 'ranged' ? p.mods.rangedAtk : p.mods.meleeAtk;
    if (at.bonus) for (const c in at.bonus) if (t.def.classes.includes(c)) dmg += at.bonus[c];
    let armor = t.def.armor ? t.def.armor[at.kind === 'ranged' ? 'ranged' : 'melee'] : 0;
    const tp = t.player;
    if (tp && !t.isVillager && !t.isAnimal && !t.isSiege) armor += at.kind === 'ranged' ? tp.mods.rangedArmor : tp.mods.meleeArmor;
    return Math.max(1, dmg - armor);
  }

  resolveAttack(a, t) {
    if (!a.alive || !t || !t.alive) return;
    const at = a.def.attack;
    const ranged = a.isVillager ? t.isAnimal && t.type !== 'sheep' : at && at.kind === 'ranged';
    if (ranged) {
      const proj = a.isVillager ? 'arrow' : at.proj || 'arrow';
      this.fireProjectile(a, t, proj, null, 0);
      return;
    }
    if (a.distTo(t) > (a.range ? a.range() : 0.5) + 1.0) return;
    const dmg = this.attackDamage(a, t);
    t.takeDamage(dmg, a);
    this.emit('meleeHit', a, t, dmg);
  }

  fireProjectile(src, t, type, dmgOverride, delay) {
    const sx = src.x, sz = src.z;
    const sy = src.kind === 'building' ? (src.def.size >= 5 ? 5 : 3.5) : 1.0;
    let tx = t.x, tz = t.z;
    if (t.kind === 'unit' && t.moving && t.path && t.pathI < t.path.length) {
      // lead the target a little
      const wp = t.path[t.pathI];
      const dx = wp.x - t.x, dz = wp.z - t.z, L = Math.hypot(dx, dz) || 1;
      const lead = Math.min(1.2, dist(sx, sz, tx, tz) / 18 * t.speed);
      tx += (dx / L) * lead; tz += (dz / L) * lead;
    }
    if (t.kind === 'building') { tx += (Math.random() - 0.5) * t.size * 0.6; tz += (Math.random() - 0.5) * t.size * 0.6; }
    const d = dist(sx, sz, tx, tz);
    const speed = type === 'boulder' ? 11 : type === 'stone' ? 12 : type === 'bolt' ? 24 : 18;
    const dur = Math.max(0.15, d / speed);
    const ty = t.kind === 'building' ? 1.5 : (t.def.height || 1) * 0.6;
    this.projectiles.push({
      type, src, srcOwner: src.owner, target: t, sx, sy, sz, tx, ty, tz, t: -delay, dur,
      arc: type === 'boulder' ? d * 0.35 : type === 'stone' ? d * 0.25 : type === 'bolt' ? d * 0.05 : d * 0.13,
      dmg: dmgOverride, splash: src.def && src.def.attack ? src.def.attack.splash : 0,
      x: sx, y: sy, z: sz, vx: 0, vy: 0, vz: 0,
    });
    if (delay <= 0) this.emit('projectileFired', src, type);
  }

  updateProjectiles(dt) {
    const out = [];
    for (const p of this.projectiles) {
      const wasNeg = p.t < 0;
      p.t += dt;
      if (p.t < 0) { out.push(p); continue; }
      if (wasNeg) this.emit('projectileFired', p.src, p.type);
      const k = Math.min(1, p.t / p.dur);
      const nx = p.sx + (p.tx - p.sx) * k, nz = p.sz + (p.tz - p.sz) * k;
      const ny = p.sy + (p.ty - p.sy) * k + p.arc * 4 * k * (1 - k);
      p.vx = nx - p.x; p.vy = ny - p.y; p.vz = nz - p.z;
      p.x = nx; p.y = ny; p.z = nz;
      if (k >= 1) this.projectileHit(p);
      else out.push(p);
    }
    this.projectiles = out;
  }

  projectileHit(p) {
    const t = p.target;
    const src = p.src;
    if (p.splash) {
      // area damage
      const r = p.splash;
      this.forUnitsInRadius(p.tx, p.tz, r + 0.5, u => {
        if (u.owner < 0 || !this.isEnemy(p.srcOwner, u.owner)) return;
        const d = dist(u.x, u.z, p.tx, p.tz);
        if (d > r + u.radius) return;
        const dmg = src.alive ? this.attackDamage(src, u) : 20;
        u.takeDamage(dmg * (d < r * 0.5 ? 1 : 0.6), src);
      });
      for (const b of this.buildings) {
        if (!b.alive || !this.isEnemy(p.srcOwner, b.owner)) continue;
        if (distToRect(p.tx, p.tz, b.tx, b.tz, b.tx + b.size, b.tz + b.size) < r) b.takeDamage(src.def.siege, src);
      }
      this.emit('impact', p, true);
      return;
    }
    if (!t || !t.alive) { this.emit('impact', p, false); return; }
    let hit = false;
    if (t.kind === 'building') hit = true;
    else hit = dist(t.x, t.z, p.tx, p.tz) < t.radius + 0.7;
    if (hit) {
      let dmg;
      if (p.dmg != null) {
        // tower / town center arrows
        dmg = t.kind === 'building' ? 1 : Math.max(1, p.dmg - (t.def.armor ? t.def.armor.ranged : 0) - (t.player && !t.isVillager && !t.isAnimal && !t.isSiege ? t.player.mods.rangedArmor : 0));
        if (t.isSiege) dmg = Math.max(1, Math.round(p.dmg * 0.15));
      } else dmg = src.alive || src.def ? this.attackDamage(src, t) : 4;
      t.takeDamage(dmg, src);
    }
    this.emit('impact', p, hit);
  }

  killUnit(u, src) {
    if (!u.alive) return;
    u.alive = false;
    u.selected = false;
    u.deathT = 0;
    if (u.order.type === 'gather' && u.order.target && u.order.target.kind === 'resource' && u.gatherSlot) u.order.target.gatherers--;
    if (u.order.target && u.order.target.farmWorker === u) u.order.target.farmWorker = null;
    if (u.owner >= 0 && !u.isAnimal) this.players[u.owner].stats.lost++;
    if (src && src.owner >= 0 && src.player && (u.owner >= 0 || u.isAnimal)) {
      if (!u.isAnimal || u.def.hostile) { src.player.stats.kills++; const c = u.def.cost || {}; src.player.stats.killValue += (c.food || 0) + (c.wood || 0) + (c.gold || 0) * 1.5; }
    }
    // animals become carcasses
    if (u.isAnimal && u.def.food > 0) {
      const r = new Resource(this, 'carcass', u.x, u.z, u.def.food, { animal: u.type, angle: u.angle });
      this.resources.push(r);
      u.carcass = r;
      u.carcassRef = r;
      this.emit('resourceAdded', r);
    }
    this.corpses.push(u);
    this.emit('unitDied', u, src);
    if (u.owner >= 0 && !u.isAnimal) this.recountPop();
  }

  destroyBuilding(b, src) {
    if (!b.alive) return;
    b.alive = false;
    b.selected = false;
    this.grid.setRect(b.tx, b.tz, b.size, b.size, b.def.walkable ? 0 : F_BUILD, false, b);
    // refund queued items
    for (const q of b.queue) {
      const cost = q.kind === 'unit' ? b.player.unitCost(q.key) : b.player.techCost(q.key);
      b.player.refund(cost);
      if (q.kind === 'tech') b.player.researching.delete(q.key);
    }
    b.queue = [];
    for (const u of [...b.garrisoned]) this.ungarrisonUnit(u, b);
    const p = this.players[b.owner];
    p.stats.buildingsLost++;
    if (b.type === 'townCenter') p.stats.tcLost++;
    if (src && src.player) { src.player.stats.razed++; if (src.type === 'trebuchet' && (b.type === 'keep' || b.type === 'townCenter')) src.player.stats.trebLandmark = true; }
    if (this.wonderTimer && this.wonderTimer.b === b) this.wonderTimer = null;
    this.recountPop();
    this.emit('buildingDestroyed', b, src);
  }

  completeBuilding(b) {
    b.built = true; b.progress = 1; b.hp = Math.max(b.hp, b.maxHp * 0.999); b.hp = b.maxHp;
    this.players[b.owner].stats.built++;
    this.recountPop();
    if (b.def.wonder) this.wonderTimer = { b, t: 240 };
    this.emit('buildingComplete', b);
  }

  spawnFromBuilding(b, type) {
    const p = this.players[b.owner];
    // find exit cell near rally or front
    const tx = b.rally ? b.rally.x : b.x, tz = b.rally ? b.rally.z : b.z + b.size;
    let best = null, bd = 1e9;
    for (let x = b.tx - 1; x <= b.tx + b.size; x++) for (let z = b.tz - 1; z <= b.tz + b.size; z++) {
      if (x >= b.tx && x < b.tx + b.size && z >= b.tz && z < b.tz + b.size) continue;
      if (!this.grid.walkable(x, z)) continue;
      const d = dist2(x + 0.5, z + 0.5, tx, tz);
      if (d < bd) { bd = d; best = [x + 0.5, z + 0.5]; }
    }
    if (!best) { const nw = this.grid.nearestWalkable(b.x, b.z, 10); if (!nw) return; best = [nw[0] + 0.5, nw[1] + 0.5]; }
    const u = this.addUnit(type, b.owner, best[0], best[1]);
    u.angle = Math.atan2(tx - b.x, tz - b.z);
    p.stats.trained++;
    this.recountPop();
    this.emit('unitTrained', u, b);
    if (b.rally) {
      const r = b.rally;
      if (r.target && r.target.alive) {
        const t = r.target;
        if (u.isVillager && t.kind === 'resource') this.commandGather([u], t);
        else if (u.isVillager && t.kind === 'building' && t.owner === b.owner && !t.built) this.commandBuild([u], t);
        else if (u.isVillager && t.kind === 'building' && t.def.isFarm) this.commandGather([u], t);
        else this.commandMove([u], r.x, r.z, false);
      } else this.commandMove([u], r.x, r.z, !u.isVillager);
    }
  }

  completeResearch(b, key) {
    const p = this.players[b.owner];
    const t = TECHS[key];
    p.researching.delete(key);
    p.techs.add(key);
    p.stats.techs++;
    if (t.ageUp !== undefined) {
      p.age = t.ageUp;
      const choices = DECREES[p.age];
      if (choices) {
        if (p.isHuman) p.pendingDecree = { age: p.age, choices, t: 25 };
        else { const c = choices[Math.floor(this.rng.next() * 2)]; this.applyDecree(p, c); }
      }
      this.emit('ageUp', p);
    } else if (t.apply) {
      t.apply(p);
      if (key === 'masonry') for (const bb of this.buildings) if (bb.owner === p.id && bb.alive) { const r = bb.hp / bb.maxHp; bb.maxHp = Math.round(bb.def.hp * p.mods.buildingHp); bb.hp = bb.maxHp * r; }
      if (key === 'fletching2') for (const u of this.units) if (u.owner === p.id && u.alive && u.def.classes.includes('ranged')) { const r = u.hp / u.maxHp; u.maxHp = p.maxHpFor(u.def); u.hp = u.maxHp * r; }
    }
    this.emit('researchComplete', p, key, b);
  }

  applyDecree(p, c) {
    c.apply(p);
    p.decrees.push(c.id);
    p.pendingDecree = null;
    if (c.id === 'glory') for (const u of this.units) if (u.owner === p.id && u.alive) { const r = u.hp / u.maxHp; u.maxHp = p.maxHpFor(u.def); u.hp = u.maxHp * r; }
    this.emit('decree', p, c);
  }

  garrisonUnit(u, b) {
    const cap = b.def.garrison || 0;
    if (b.garrisoned.length >= cap) { u.setOrder({ type: 'idle' }); return false; }
    u.garrison = b; u.stop(); u.selected = false;
    b.garrisoned.push(u);
    this.emit('garrison', u, b);
    return true;
  }
  ungarrisonUnit(u, b) {
    b.garrisoned = b.garrisoned.filter(x => x !== u);
    u.garrison = null;
    const nw = this.grid.nearestWalkable(b.x, b.tz + b.size + 0.5, 8) || [b.x, b.z];
    u.x = nw[0] + 0.5 + (Math.random() - 0.5) * 0.5; u.z = nw[1] + 0.5 + (Math.random() - 0.5) * 0.5;
    u.setOrder({ type: 'idle' });
    if (u.bellReturn && u.bellReturn.target && u.bellReturn.target.alive) { const o = u.bellReturn; u.bellReturn = null; u.setOrder(o); }
  }

  // ------------------------------------------------------------- victory
  hasLandmark(pid) {
    for (const b of this.buildings) if (b.alive && b.built && b.owner === pid && b.def.landmark) return true;
    return false;
  }
  checkVictory(dt) {
    if (this.gameOver) return;
    for (const p of this.players) {
      if (p.defeated) continue;
      if (!this.hasLandmark(p.id)) {
        // grace: unfinished landmark foundations don't count, but units alone can't keep you alive
        p.defeated = true;
        this.emit('playerDefeated', p);
        for (const u of this.units) if (u.alive && u.owner === p.id) { u.takeDamage(9999, null); }
        for (const b of this.buildings) if (b.alive && b.owner === p.id) this.destroyBuilding(b, null);
      }
    }
    // wonder
    if (this.wonderTimer) {
      const b = this.wonderTimer.b;
      if (!b.alive || this.players[b.owner].defeated) this.wonderTimer = null;
      else { this.wonderTimer.t -= dt; if (this.wonderTimer.t <= 0) return this.endGame(this.players[b.owner].team, 'wonder'); }
    }
    // shrines
    if (this.shrines.length) {
      const o = this.shrines[0].owner;
      const team = o >= 0 ? this.players[o].team : -1;
      const all = team >= 0 && this.shrines.every(s => s.owner >= 0 && this.players[s.owner].team === team);
      if (all) {
        if (!this.shrineTimer || this.shrineTimer.team !== team) this.shrineTimer = { team, t: 240 };
        this.shrineTimer.t -= dt;
        if (this.shrineTimer.t <= 0) return this.endGame(team, 'shrines');
      } else this.shrineTimer = null;
    }
    // conquest
    const aliveTeams = new Set(this.players.filter(p => !p.defeated).map(p => p.team));
    if (aliveTeams.size <= 1) this.endGame(aliveTeams.size ? [...aliveTeams][0] : -1, 'conquest');
  }
  endGame(team, how) {
    if (this.gameOver) return;
    const human = this.players.find(p => p.isHuman);
    this.gameOver = { winnerTeam: team, how, victory: human && human.team === team, time: this.time };
    this.emit('gameOver', this.gameOver);
  }

  // ------------------------------------------------------------- market
  marketDrift() { for (const k in this.marketPrices) this.marketPrices[k] += (100 - this.marketPrices[k]) * 0.02; }
  marketBuy(p, res) {
    const price = Math.round(this.marketPrices[res]);
    if (p.res.gold < price) return false;
    p.res.gold -= price; p.res[res] += 100;
    this.marketPrices[res] = Math.min(300, this.marketPrices[res] + 6);
    return true;
  }
  marketSell(p, res) {
    if (p.res[res] < 100) return false;
    const gain = Math.round(this.marketPrices[res] * 0.7);
    p.res[res] -= 100; p.res.gold += gain;
    this.marketPrices[res] = Math.max(25, this.marketPrices[res] - 6);
    return true;
  }

  // ------------------------------------------------------------- placement
  canPlace(type, tx, tz, pid) {
    const def = BUILDINGS[type];
    const s = def.size;
    if (tx < 2 || tz < 2 || tx + s > this.map.size - 2 || tz + s > this.map.size - 2) return false;
    if (!this.grid.rectFree(tx, tz, s, s)) return false;
    // no overlapping walkable buildings (farms)
    for (let z = tz; z < tz + s; z++) for (let x = tx; x < tx + s; x++) if (this.grid.obj[z * this.map.size + x]) return false;
    // terrain must be fairly flat
    let mn = 1e9, mx = -1e9;
    for (let z = tz; z <= tz + s; z += Math.max(1, s / 2)) for (let x = tx; x <= tx + s; x += Math.max(1, s / 2)) { const h = this.map.heightAt(x, z); mn = Math.min(mn, h); mx = Math.max(mx, h); }
    if (mx - mn > 1.6 + s * 0.15) return false;
    if (def.wonder && this.buildings.some(b => b.alive && b.owner === pid && b.def.wonder)) return false;
    return true;
  }

  placeBuilding(pid, type, tx, tz) {
    const p = this.players[pid];
    const def = BUILDINGS[type];
    if (p.age < def.age) return null;
    const cost = p.buildingCost(type);
    if (!p.canAfford(cost)) return null;
    if (!this.canPlace(type, tx, tz, pid)) return null;
    p.pay(cost);
    const b = this.addBuilding(type, pid, tx, tz, false);
    // push units off the footprint
    for (const u of this.units) {
      if (!u.alive || u.garrison) continue;
      if (u.x > tx - 0.3 && u.x < tx + def.size + 0.3 && u.z > tz - 0.3 && u.z < tz + def.size + 0.3 && !def.walkable) {
        const nw = this.grid.nearestWalkable(u.x, u.z, 8);
        if (nw) { u.x = nw[0] + 0.5; u.z = nw[1] + 0.5; }
      }
    }
    // flatten terrain visually under building (small)
    this.emit('buildingPlaced', b);
    return b;
  }

  // ------------------------------------------------------------- commands
  formationTargets(units, x, z) {
    const n = units.length;
    if (n === 1) return [[x, z]];
    let cx = 0, cz = 0;
    for (const u of units) { cx += u.x; cz += u.z; }
    cx /= n; cz /= n;
    let fx = x - cx, fz = z - cz;
    const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    const rx = -fz, rz = fx; // right vector
    const sorted = [...units].sort((a, b) => rank(a) - rank(b));
    const cols = Math.max(1, Math.ceil(Math.sqrt(n * 1.6)));
    const out = new Map();
    let row = 0, col = 0;
    for (let i = 0; i < sorted.length; i++) {
      const u = sorted[i];
      const sp = u.isCav || u.isSiege ? 1.6 : 1.15;
      const rowCount = Math.min(cols, sorted.length - row * cols);
      const ox = (col - (rowCount - 1) / 2) * sp, oz = -row * sp;
      let tx = x + rx * ox + fx * oz, tz = z + rz * ox + fz * oz;
      if (!this.grid.walkableW(tx, tz)) { const nw = this.grid.nearestWalkable(tx, tz, 5); if (nw) { tx = nw[0] + 0.5; tz = nw[1] + 0.5; } else { tx = x; tz = z; } }
      out.set(u, [tx, tz]);
      if (++col >= cols) { col = 0; row++; }
    }
    return units.map(u => out.get(u));
    function rank(u) { return u.isSiege ? 3 : u.isRanged ? 2 : u.isVillager ? 1.5 : u.isCav ? 0.5 : 0; }
  }

  commandMove(units, x, z, attackMove = false) {
    units = units.filter(u => u.alive && !u.garrison);
    const pts = this.formationTargets(units, x, z);
    units.forEach((u, i) => {
      u.setOrder({ type: 'move', x: pts[i][0], z: pts[i][1], attackMove: attackMove && !u.isVillager && !!u.def.attack });
      u.moveToPoint(pts[i][0], pts[i][1]);
    });
  }
  commandAttack(units, target) {
    for (const u of units) {
      if (!u.alive || u.garrison) continue;
      if (u.isVillager) {
        if (target.kind === 'unit' && target.isAnimal && target.def.food > 0) { this.commandGather([u], target); continue; }
        if (target.kind === 'building') { u.setOrder({ type: 'attack', target, forced: true }); continue; }
        u.setOrder({ type: 'attack', target, forced: true });
        continue;
      }
      if (!u.canAttack(target)) { this.commandMove([u], target.x, target.z, true); continue; }
      u.setOrder({ type: 'attack', target, forced: true });
      u.moveToEntity(target);
    }
  }
  commandGather(units, target) {
    for (const u of units) {
      if (!u.alive || !u.isVillager) continue;
      let sub = target.kind === 'building' ? 'farm' : target.kind === 'unit' ? (target.type === 'sheep' ? 'sheep' : 'hunt') : target.sub;
      u.setOrder({ type: 'gather', target, sub });
      if (target.kind === 'unit') u.moveToEntity(target);
      else if (target.kind === 'building') { /* handled in update */ }
      else u.moveToEntity(target);
    }
  }
  commandBuild(units, b) {
    for (const u of units) {
      if (!u.alive || !u.isVillager) continue;
      u.setOrder({ type: 'build', target: b });
      u.moveToEntity(b);
    }
  }
  commandGarrison(units, b) {
    for (const u of units) {
      if (!u.alive || u.isSiege || u.isAnimal || u.isCav) continue;
      u.setOrder({ type: 'garrison', target: b });
      u.moveToEntity(b);
    }
  }
  commandStop(units) { for (const u of units) if (u.alive) u.setOrder({ type: 'idle' }); }
  commandDropoff(units, b) {
    for (const u of units) {
      if (!u.alive || !u.isVillager || u.carry.amt <= 0) continue;
      u.setOrder({ type: 'gather', target: u.order.target && u.order.target.alive ? u.order.target : null, sub: u.order.sub || 'wood', finishAfterDrop: !u.order.target });
      u.task = 'drop'; u.dropTarget = b; u.moveToEntity(b);
    }
  }

  // smart right-click
  commandSmart(units, target, x, z, pid) {
    units = units.filter(u => u.alive && u.owner === pid);
    if (!units.length) return null;
    if (!target) { this.commandMove(units, x, z, false); return 'move'; }
    const vill = units.filter(u => u.isVillager), mil = units.filter(u => !u.isVillager && !u.isAnimal), sheep = units.filter(u => u.isAnimal);
    if (sheep.length) this.commandMove(sheep, x, z);
    if (target.kind === 'resource') {
      this.commandGather(vill, target);
      if (mil.length) this.commandMove(mil, x, z);
      return 'gather';
    }
    if (target.kind === 'unit') {
      if (target.owner === pid || (target.owner >= 0 && !this.isEnemy(pid, target.owner))) {
        if (target.isAnimal && target.def.food > 0 && target.owner === pid && vill.length) { this.commandGather(vill, target); this.commandMove(mil, x, z); return 'gather'; }
        for (const u of units) { u.setOrder({ type: 'follow', target }); }
        return 'move';
      }
      if (target.isAnimal && !target.def.hostile && target.def.food > 0) {
        this.commandGather(vill, target);
        if (mil.length) this.commandAttack(mil, target);
        return 'gather';
      }
      this.commandAttack(units, target);
      return 'attack';
    }
    if (target.kind === 'building') {
      if (target.owner === pid) {
        if (!target.built || target.hp < target.maxHp) { this.commandBuild(vill, target); }
        else if (target.def.isFarm && vill.length) { this.commandGather(vill.slice(0, 1), target); if (vill.length > 1) this.commandMove(vill.slice(1), x, z); }
        else if (target.def.dropoff && vill.some(v => v.carry.amt > 0)) { this.commandDropoff(vill.filter(v => v.carry.amt > 0), target); this.commandMove(vill.filter(v => v.carry.amt <= 0), x, z); }
        else if (target.def.garrison) this.commandGarrison(vill, target);
        else this.commandMove(vill, x, z);
        if (mil.length) this.commandMove(mil, x, z);
        return 'build';
      }
      if (this.isEnemy(pid, target.owner)) { this.commandAttack(units, target); return 'attack'; }
      this.commandMove(units, x, z);
      return 'move';
    }
    if (target.kind === 'shrine') { this.commandMove(units, target.x, target.z + 3, false); return 'move'; }
    this.commandMove(units, x, z);
    return 'move';
  }

  queueUnit(b, type) {
    const p = this.players[b.owner];
    if (!b.built || b.queue.length >= 6) return false;
    const def = UNITS[type];
    if (p.age < def.age) return false;
    const cost = p.unitCost(type);
    if (!p.canAfford(cost)) return false;
    p.pay(cost);
    b.queue.push({ kind: 'unit', key: type, progress: 0 });
    return true;
  }
  queueTech(b, key) {
    const p = this.players[b.owner];
    if (!b.built || b.queue.length >= 6) return false;
    const t = TECHS[key];
    if (!p.techAvailable(key) || p.age < t.age) return false;
    const cost = p.techCost(key);
    if (!p.canAfford(cost)) return false;
    p.pay(cost);
    p.researching.add(key);
    b.queue.push({ kind: 'tech', key, progress: 0 });
    return true;
  }
  cancelQueue(b, idx) {
    const q = b.queue[idx];
    if (!q) return;
    const p = this.players[b.owner];
    const cost = q.kind === 'unit' ? p.unitCost(q.key) : p.techCost(q.key);
    p.refund(cost);
    if (q.kind === 'tech') p.researching.delete(q.key);
    b.queue.splice(idx, 1);
  }
  deleteEntity(e) {
    if (e.kind === 'unit') e.takeDamage(99999, null);
    else if (e.kind === 'building') {
      if (!e.built) { const c = e.player.buildingCost(e.type); e.player.refund(c, 1 - e.progress); }
      this.destroyBuilding(e, null);
    }
  }

  ringBell(pid) {
    const p = this.players[pid];
    const shelters = this.buildings.filter(b => b.alive && b.built && b.owner === pid && b.def.garrison);
    const anyIn = shelters.some(b => b.garrisoned.some(u => u.isVillager));
    if (anyIn) {
      for (const b of shelters) for (const u of [...b.garrisoned]) if (u.isVillager) this.ungarrisonUnit(u, b);
      this.emit('bell', p, false);
      return false;
    }
    for (const u of this.units) {
      if (!u.alive || u.owner !== pid || !u.isVillager || u.garrison) continue;
      let best = null, bd = 30;
      for (const b of shelters) { const d = dist(u.x, u.z, b.x, b.z); if (d < bd && b.garrisoned.length + (b._incoming || 0) < b.def.garrison) { bd = d; best = b; } }
      if (best) {
        best._incoming = (best._incoming || 0) + 1;
        if (u.order.type === 'gather' || u.order.type === 'build') u.bellReturn = { ...u.order };
        u.setOrder({ type: 'garrison', target: best });
        u.moveToEntity(best);
      }
    }
    for (const b of shelters) b._incoming = 0;
    this.emit('bell', p, true);
    return true;
  }
}
