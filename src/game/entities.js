// Units, buildings, resources and shrines with their behaviors.
import { UNITS, BUILDINGS, TECHS, GATHER_RATES } from './defs.js';
import { distToRect, dist, angleLerp, clamp } from '../util.js';
import { F_RES, F_BUILD } from '../world/map.js';

const GATHER_ACT = { wood: 1, gold: 1, stone: 1, berry: 4, farm: 4, hunt: 4, sheep: 4 };
const TOOL_FOR = { wood: 'axe', gold: 'pick', stone: 'pick', berry: 'basket', farm: 'sickle', hunt: 'none', sheep: 'none' };

// ------------------------------------------------------------------ Resource
export class Resource {
  constructor(world, kind, x, z, amount, extra = {}) {
    this.world = world;
    this.id = world.nextId++;
    this.kind = 'resource';
    this.rkind = kind; // tree berry gold stone carcass
    this.resType = kind === 'tree' ? 'wood' : kind === 'gold' ? 'gold' : kind === 'stone' ? 'stone' : 'food';
    this.sub = kind === 'tree' ? 'wood' : kind === 'berry' ? 'berry' : kind === 'carcass' ? (extra.animal === 'sheep' ? 'sheep' : 'hunt') : kind;
    this.size = kind === 'gold' || kind === 'stone' ? 3 : kind === 'carcass' ? 0 : 1;
    if (this.size === 3) { this.tx = Math.floor(x) - 1; this.tz = Math.floor(z) - 1; this.x = Math.floor(x) + 0.5; this.z = Math.floor(z) + 0.5; }
    else if (this.size === 1) { this.tx = Math.floor(x); this.tz = Math.floor(z); this.x = this.tx + 0.5; this.z = this.tz + 0.5; }
    else { this.x = x; this.z = z; }
    this.amount = amount;
    this.maxAmount = amount;
    this.alive = true;
    this.species = extra.sp || 'oak';
    this.animal = extra.animal || null;
    this.angle = extra.angle ?? world.rng.range(0, Math.PI * 2);
    this.scale = extra.scale ?? world.rng.range(0.85, 1.25);
    this.felled = false;
    this.fallT = 0;
    this.gatherers = 0;
    this.maxGatherers = this.size === 3 ? 8 : kind === 'carcass' ? 6 : kind === 'tree' ? 2 : 2;
    this.renderDirty = true;
    this.hp = 1; this.maxHp = 1;
    if (this.size > 0) world.grid.setRect(this.tx, this.tz, this.size, this.size, F_RES, true, this);
  }
  rect() {
    if (this.size === 0) return [this.x - 0.4, this.z - 0.4, this.x + 0.4, this.z + 0.4];
    return [this.tx, this.tz, this.tx + this.size, this.tz + this.size];
  }
  take(amt) {
    const t = Math.min(amt, this.amount);
    this.amount -= t;
    if (this.rkind === 'gold' || this.rkind === 'stone') this.renderDirty = true;
    if (this.amount <= 0.001) this.deplete();
    return t;
  }
  fell(angle) {
    if (this.felled || this.rkind !== 'tree') return;
    this.felled = true; this.fallT = 0; this.fallAngle = angle; this.renderDirty = true;
    this.world.emit('treeFell', this);
  }
  deplete() {
    if (!this.alive) return;
    this.alive = false;
    this.amount = 0;
    if (this.size > 0) this.world.grid.setRect(this.tx, this.tz, this.size, this.size, F_RES, false, this);
    this.world.emit('resourceDepleted', this);
  }
}

// ------------------------------------------------------------------ Unit
export class Unit {
  constructor(world, type, owner, x, z) {
    this.world = world;
    this.id = world.nextId++;
    this.kind = 'unit';
    this.type = type;
    this.def = UNITS[type];
    this.owner = owner;
    this.player = owner >= 0 ? world.players[owner] : null;
    this.x = x; this.z = z;
    this.angle = world.rng.range(0, Math.PI * 2);
    this.radius = this.def.radius;
    this.maxHp = this.player ? this.player.maxHpFor(this.def) : this.def.hp;
    this.hp = this.maxHp;
    this.alive = true;
    this.selected = false;
    this.order = { type: 'idle' };
    this.path = null; this.pathI = 0; this.moving = false; this.pathPending = false;
    this.goal = null;
    this.cd = 0;
    this.pendingHit = null;
    this.anim = { walk: Math.random() * 6, amp: 0, act: 0, t: 0, dur: 1, loop: false };
    this.carry = { type: null, amt: 0 };
    this.task = null;
    this.thinkT = Math.random() * 0.5;
    this.stuckT = 0; this.lastX = x; this.lastZ = z; this.repaths = 0;
    this.isVillager = type === 'villager';
    this.isAnimal = !!this.def.animal;
    this.isSiege = this.def.classes.includes('siege');
    this.isCav = this.def.classes.includes('cavalry');
    this.isRanged = this.def.attack && this.def.attack.kind === 'ranged';
    this.homeX = x; this.homeZ = z;
    this.attackedBy = null; this.attackedT = -99;
    this.tool = 'none';
    this.garrison = null;
    this.idleT = 0;
    this.stance = 'aggressive';
    this.female = this.isVillager && Math.random() < 0.45;
    this.deathT = 0;
    this.hitFlash = 0;
    this.wanderT = Math.random() * 8;
    this.regenT = 0;
  }

  get speed() { return (this.player ? this.player.speedFor(this.def) : this.def.speed) * (this.carry.amt > 0 && this.isVillager ? 0.92 : 1); }
  get sight() { return this.def.sight; }
  isEnemyOf(o) {
    if (!o || o.owner === undefined) return false;
    if (this.owner < 0 || o.owner < 0) return this.def.hostile ? o.owner >= 0 : false;
    return this.world.players[this.owner].team !== this.world.players[o.owner].team;
  }
  range() {
    const a = this.def.attack;
    if (!a) return 0;
    let r = a.range;
    if (a.kind === 'ranged' && !this.isSiege && this.player) r += this.player.mods.range;
    return r;
  }
  distTo(e) {
    if (e.kind === 'unit') return dist(this.x, this.z, e.x, e.z) - this.radius - e.radius;
    if (e.kind === 'building') return distToRect(this.x, this.z, e.tx, e.tz, e.tx + e.size, e.tz + e.size) - this.radius;
    if (e.kind === 'resource') { const r = e.rect(); return distToRect(this.x, this.z, r[0], r[1], r[2], r[3]) - this.radius; }
    if (e.kind === 'shrine') return dist(this.x, this.z, e.x, e.z) - 1.5;
    return dist(this.x, this.z, e.x, e.z);
  }

  // ---------------- orders
  setOrder(o) {
    if (this.order.type === 'gather' && this.order.target && this.order.target.kind === 'resource' && this.gatherSlot) { this.order.target.gatherers--; this.gatherSlot = false; }
    if (this.order.type === 'gather' && this.order.target && this.order.target.kind === 'building' && this.order.target.farmWorker === this) this.order.target.farmWorker = null;
    this.order = o;
    this.task = null;
    this.pendingHit = null;
    this.repaths = 0;
    if (this.anim.loop) { this.anim.act = 0; this.anim.loop = false; }
    if (o.type === 'idle') this.stop();
  }
  stop() { this.path = null; this.moving = false; this.pathPending = false; this.goal = null; }

  moveToPoint(x, z) { this.requestMove({ x, z, rect: null }); }
  moveToEntity(e) {
    if (e.kind === 'unit') return this.requestMove({ x: e.x, z: e.z, rect: null, ent: e });
    let r;
    if (e.kind === 'building') r = [e.tx - 1, e.tz - 1, e.tx + e.size, e.tz + e.size];
    else if (e.kind === 'resource') { if (e.size === 0) return this.requestMove({ x: e.x, z: e.z, rect: null }); r = [e.tx - 1, e.tz - 1, e.tx + e.size, e.tz + e.size]; }
    else return this.requestMove({ x: e.x, z: e.z, rect: null });
    this.requestMove({ x: e.x, z: e.z, rect: r, ent: e });
  }
  requestMove(goal) {
    const og = this.goal;
    if (!og || og.ent !== goal.ent || Math.abs(og.x - goal.x) + Math.abs(og.z - goal.z) > 1) this._pathFail = -99;
    this.goal = goal;
    this.goalT = this.world.time;
    this.world.requestPath(this);
  }

  // ---------------- update
  update(dt) {
    const W = this.world;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this.cd -= dt;
    // animation timers
    const A = this.anim;
    if (A.act) { A.t += dt / A.dur; if (A.t >= 1) { if (A.loop) A.t -= 1; else { A.act = 0; A.t = 0; } } }
    if (this.pendingHit) {
      this.pendingHit.t -= dt;
      if (this.pendingHit.t <= 0) { const ph = this.pendingHit; this.pendingHit = null; W.resolveAttack(this, ph.target); }
    }
    if (this.def.regen && this.hp < this.maxHp && W.time - this.attackedT > 6) this.hp = Math.min(this.maxHp, this.hp + this.def.regen * dt);
    this.thinkT -= dt;
    const think = this.thinkT <= 0;
    if (think) this.thinkT = 0.35 + Math.random() * 0.2;

    switch (this.order.type) {
      case 'idle': this.updateIdle(dt, think); break;
      case 'move': this.updateMove(dt, think); break;
      case 'attack': this.updateAttack(dt, think); break;
      case 'gather': this.updateGather(dt, think); break;
      case 'build': this.updateBuild(dt, think); break;
      case 'garrison': this.updateGarrison(dt, think); break;
      case 'flee': if (!this.moving && !this.pathPending) this.setOrder({ type: 'idle' }); break;
      case 'follow': this.updateFollow(dt, think); break;
    }
    this.integrate(dt);
  }

  integrate(dt) {
    const A = this.anim;
    if (this.moving && this.path && this.pathI < this.path.length) {
      const wp = this.path[this.pathI];
      const dx = wp.x - this.x, dz = wp.z - this.z;
      const d = Math.hypot(dx, dz);
      const sp = this.speed * (this.world.map.water[Math.floor(this.z) * this.world.map.size + Math.floor(this.x)] === 2 ? 0.7 : 1);
      const step = sp * dt;
      const ang = Math.atan2(dx, dz);
      this.angle = angleLerp(this.angle, ang, Math.min(1, dt * 10));
      if (d <= step) {
        this.x = wp.x; this.z = wp.z; this.pathI++;
        if (this.pathI >= this.path.length) { this.moving = false; this.path = null; }
      } else {
        this.x += (dx / d) * step; this.z += (dz / d) * step;
      }
      A.walk += dt * sp * (this.isCav || this.isAnimal ? 3.2 : 4.6);
      A.amp = Math.min(1, A.amp + dt * 6);
      // stuck detection
      this.stuckT += dt;
      if (this.stuckT > 1.2) {
        const moved = dist(this.x, this.z, this.lastX, this.lastZ);
        if (moved < 0.35 && this.goal) {
          this.repaths++;
          if (this.repaths > 4) { this.stop(); } else this.world.requestPath(this);
        }
        this.stuckT = 0; this.lastX = this.x; this.lastZ = this.z;
      }
    } else {
      A.amp = Math.max(0, A.amp - dt * 5);
      this.stuckT = 0; this.lastX = this.x; this.lastZ = this.z;
    }
  }

  faceTo(x, z, dt) { this.angle = angleLerp(this.angle, Math.atan2(x - this.x, z - this.z), Math.min(1, dt * 8)); }

  playAct(act, dur, loop = false) {
    if (loop && this.anim.act === act && this.anim.loop) return;
    this.anim.act = act; this.anim.t = 0; this.anim.dur = dur; this.anim.loop = loop;
  }

  // ---------------- behaviors
  updateIdle(dt, think) {
    this.idleT += dt;
    if (this.anim.loop) { this.anim.act = 0; this.anim.loop = false; }
    if (this.isAnimal) return this.animalIdle(dt, think);
    if (!think) return;
    if (this.isVillager) return;
    if (this.stance === 'passive') return;
    const e = this.world.findTarget(this, this.sight);
    if (e) {
      if (this.stance === 'hold' && this.distTo(e) > this.range() + 0.2) return;
      this.setOrder({ type: 'attack', target: e, auto: true, homeX: this.x, homeZ: this.z });
    }
  }

  animalIdle(dt, think) {
    const W = this.world;
    const def = this.def;
    if (def.herdable) {
      // sheep: grazing, owned sheep walk home to the nearest town center
      if (think) {
        W.updateHerd(this);
        if (this.owner >= 0 && !this.moving && !this.pathPending) {
          const tc = W.nearestBuilding(this.owner, this.x, this.z, b => b.type === 'townCenter' && b.built);
          if (tc && dist(this.x, this.z, tc.x, tc.z) > 6.5) {
            const a = Math.random() * Math.PI * 2;
            this.moveToPoint(tc.x + Math.cos(a) * 4.5, tc.z + Math.sin(a) * 4.5);
            return;
          }
        }
      }
      if (!this.moving) {
        if (this.anim.act !== 6 && Math.random() < dt * 0.3) this.playAct(6, 2.5);
      }
    }
    this.wanderT -= dt;
    if (this.wanderT <= 0 && !this.moving) {
      this.wanderT = 6 + Math.random() * 10;
      if (this.owner < 0 || !def.herdable) {
        const a = Math.random() * Math.PI * 2, r = def.herdable ? 1.5 : 3;
        const tx = this.homeX + Math.cos(a) * r * Math.random() * 2, tz = this.homeZ + Math.sin(a) * r * Math.random() * 2;
        if (W.grid.walkableW(tx, tz)) this.moveToPoint(tx, tz);
      }
    }
    if (think && def.hostile) {
      const e = W.findTarget(this, this.sight, true);
      if (e && dist(e.x, e.z, this.homeX, this.homeZ) < 14) this.setOrder({ type: 'attack', target: e, leash: 14 });
    }
    if (think && def.flee && this.world.time - this.attackedT > 6) {
      // deer get nervous near units
      const near = W.nearestUnit(this.x, this.z, 3.5, u => u.owner >= 0 && !u.isVillager);
      if (near) this.fleeFrom(near.x, near.z, 6);
    }
  }

  fleeFrom(x, z, d) {
    const dx = this.x - x, dz = this.z - z, L = Math.hypot(dx, dz) || 1;
    let tx = this.x + (dx / L) * d + (Math.random() - 0.5) * 2, tz = this.z + (dz / L) * d + (Math.random() - 0.5) * 2;
    tx = clamp(tx, 2, this.world.map.size - 2); tz = clamp(tz, 2, this.world.map.size - 2);
    this.setOrder({ type: 'flee' });
    this.moveToPoint(tx, tz);
  }

  updateMove(dt, think) {
    const o = this.order;
    if (o.attackMove && think) {
      const e = this.world.findTarget(this, this.sight);
      if (e) { this.setOrder({ type: 'attack', target: e, resume: { x: o.x, z: o.z } }); return; }
    }
    if (!this.moving && !this.pathPending) {
      if (o.then) { const next = o.then; this.setOrder(next); return; }
      this.setOrder({ type: 'idle' });
    }
  }

  updateFollow(dt, think) {
    const t = this.order.target;
    if (!t || !t.alive) return this.setOrder({ type: 'idle' });
    if (think && dist(this.x, this.z, t.x, t.z) > 3) this.moveToPoint(t.x, t.z);
  }

  canAttack(t) {
    if (!this.def.attack || !t || !t.alive) return false;
    if (t.kind === 'building') return this.def.siege > 0 && !this.isAnimal;
    if (t.kind === 'unit') return !this.def.buildingsOnly && !t.garrison;
    return false;
  }

  updateAttack(dt, think) {
    const o = this.order, t = o.target, W = this.world;
    if (!t || !t.alive || (t.kind === 'unit' && t.garrison) || !this.canAttack(t) && !(this.isVillager && t.isAnimal)) {
      if (this.isVillager && o.huntFor) return;
      if (o.resume) { this.setOrder({ type: 'move', x: o.resume.x, z: o.resume.z, attackMove: true }); this.moveToPoint(o.resume.x, o.resume.z); return; }
      const e = this.isAnimal ? null : W.findTarget(this, this.sight);
      if (e && !this.isVillager) { this.setOrder({ type: 'attack', target: e, auto: o.auto, homeX: o.homeX, homeZ: o.homeZ }); return; }
      if (this.isAnimal) { this.setOrder({ type: 'idle' }); this.moveToPoint(this.homeX, this.homeZ); return; }
      this.setOrder({ type: 'idle' });
      return;
    }
    // leash for animals / auto-acquired defenders
    if (o.leash && dist(this.x, this.z, this.homeX, this.homeZ) > o.leash) {
      this.setOrder({ type: 'idle' }); this.moveToPoint(this.homeX, this.homeZ); return;
    }
    if (o.auto && this.stance !== 'aggressive' && o.homeX !== undefined && dist(this.x, this.z, o.homeX, o.homeZ) > 8) {
      this.setOrder({ type: 'idle' }); this.moveToPoint(o.homeX, o.homeZ); return;
    }
    const range = this.isVillager ? (t.isAnimal && t.type !== 'sheep' ? 4.5 : 0.45) : this.range();
    const d = this.distTo(t);
    const minR = this.def.attack && this.def.attack.minRange ? this.def.attack.minRange : 0;
    if (d <= range + 0.05 && d >= minR - 0.5) {
      if (this.moving) this.stop();
      this.faceTo(t.x, t.z, dt);
      if (this.cd <= 0 && !this.pendingHit) {
        const a = this.def.attack;
        const cd = this.isVillager ? 1.5 : a.cd;
        this.cd = cd;
        const ranged = this.isVillager ? range > 1 : a.kind === 'ranged';
        if (this.type === 'ram') { this.playAct(1, Math.min(cd, 1.6)); this.pendingHit = { target: t, t: 0.68 }; }
        else if (this.type === 'mangonel' || this.type === 'trebuchet') { this.playAct(1, Math.min(cd * 0.9, 3)); this.pendingHit = { target: t, t: 0.5 }; }
        else if (ranged) { this.playAct(2, 0.9); this.pendingHit = { target: t, t: 0.55 }; if (this.isVillager) this.tool = 'bow'; }
        else if (this.type === 'spearman' || this.type === 'halberdier' || this.type === 'knight' || this.type === 'paladin') { this.playAct(3, 0.7); this.pendingHit = { target: t, t: 0.42 }; }
        else if (this.isAnimal) { this.playAct(1, 0.6); this.pendingHit = { target: t, t: 0.35 }; }
        else { this.playAct(1, 0.7); this.pendingHit = { target: t, t: 0.45 }; }
      }
    } else if (d < minR - 0.5) {
      // too close for a siege engine: back away
      if (think) this.fleeFromTarget(t);
    } else {
      if (this.stance === 'hold' && !o.forced) { this.setOrder({ type: 'idle' }); return; }
      if (think || (!this.moving && !this.pathPending)) {
        const g = this.goal;
        if (!g || g.ent !== t || !this.moving || (t.kind === 'unit' && dist(g.x, g.z, t.x, t.z) > 1.2)) this.moveToEntity(t);
      }
    }
  }
  fleeFromTarget(t) {
    const dx = this.x - t.x, dz = this.z - t.z, L = Math.hypot(dx, dz) || 1;
    this.moveToPoint(this.x + (dx / L) * 3, this.z + (dz / L) * 3);
  }

  gatherRate(sub) {
    const p = this.player;
    return GATHER_RATES[sub] * p.mods.gather[sub] * p.mods.aiGather;
  }
  capacity() { return 10 + (this.player ? this.player.mods.carry : 0); }

  updateGather(dt, think) {
    const W = this.world, o = this.order;
    let r = o.target;
    // hunting a live animal
    if (r && r.kind === 'unit') {
      if (!r.alive) {
        if (r.carcass && r.carcass.alive) { o.target = r.carcass; r = r.carcass; }
        else { o.target = null; r = null; }
      } else {
        if (this.carry.amt > 0 && this.carry.type !== 'food') { this.task = 'drop'; }
        else {
          // shoot / strike the animal
          const range = r.type === 'sheep' ? 0.45 : 4.5;
          const d = this.distTo(r);
          this.tool = r.type === 'sheep' ? 'none' : 'bow';
          if (d <= range) {
            if (this.moving) this.stop();
            this.faceTo(r.x, r.z, dt);
            if (this.cd <= 0 && !this.pendingHit) {
              this.cd = 1.4;
              if (range > 1) { this.playAct(2, 0.9); this.pendingHit = { target: r, t: 0.55 }; }
              else { this.playAct(1, 0.7); this.pendingHit = { target: r, t: 0.45 }; }
            }
          } else if (think || (!this.moving && !this.pathPending)) {
            if (!this.goal || this.goal.ent !== r || dist(this.goal.x, this.goal.z, r.x, r.z) > 1.5 || !this.moving) this.moveToEntity(r);
          }
          return;
        }
      }
    }
    const sub = o.sub;
    const rType = r ? (r.kind === 'building' ? 'food' : r.resType) : null;
    if (this.task === 'drop' || this.carry.amt >= this.capacity() - 0.001 || (this.carry.amt > 0 && rType && this.carry.type !== rType)) {
      this.task = 'drop';
      return this.doDropoff(dt, think, () => { this.task = null; });
    }
    if (!r || !r.alive || (r.kind === 'building' && !r.built)) {
      if (r && r.kind === 'building' && r.alive && !r.built) { this.setOrder({ type: 'build', target: r, then: { type: 'gather', target: r, sub: 'farm' } }); return; }
      if (!think) return;
      if (this.gatherSlot && r && r.kind === 'resource') { r.gatherers--; this.gatherSlot = false; }
      const nr = sub === 'farm' ? W.findIdleFarm(this.owner, this.x, this.z, 14) : W.findResource(sub, this.x, this.z, 14, this);
      if (nr) { o.target = nr; this.task = null; return; }
      if (this.carry.amt > 0) { this.task = 'drop'; o.finishAfterDrop = true; return; }
      this.setOrder({ type: 'idle' });
      return;
    }
    // farms: claim
    if (r.kind === 'building') {
      if (r.farmWorker && r.farmWorker !== this && r.farmWorker.alive && r.farmWorker.order.target === r) {
        if (think) { const f = W.findIdleFarm(this.owner, this.x, this.z, 14); if (f) o.target = f; else this.setOrder({ type: 'idle' }); }
        return;
      }
      r.farmWorker = this;
    } else if (!this.gatherSlot) {
      if (r.gatherers >= r.maxGatherers && this.distTo(r) > 1.2) {
        if (think) { const nr = W.findResource(r.sub, this.x, this.z, 10, this, r); if (nr) o.target = nr; }
        if (o.target === r && !this.moving && !this.pathPending) this.moveToEntity(r);
        return;
      }
      r.gatherers++; this.gatherSlot = true;
    }
    const inRange = r.kind === 'building'
      ? (this.x > r.tx + 0.2 && this.x < r.tx + r.size - 0.2 && this.z > r.tz + 0.2 && this.z < r.tz + r.size - 0.2)
      : this.distTo(r) <= 0.4;
    if (inRange) {
      if (this.moving) this.stop();
      this.faceTo(r.x, r.z, dt);
      const s = r.kind === 'building' ? 'farm' : r.sub;
      this.tool = TOOL_FOR[s] || 'none';
      if (r.kind === 'building' && !this.farmSpot) this.farmSpot = true;
      this.playAct(GATHER_ACT[s] || 1, s === 'wood' ? 0.95 : s === 'farm' ? 1.4 : 0.85, true);
      if (r.kind === 'resource' && r.rkind === 'tree' && !r.felled) r.fell(this.angle);
      const amt = this.gatherRate(s) * dt;
      let got = amt;
      if (r.kind === 'resource') got = r.take(amt);
      const rt = r.kind === 'building' ? 'food' : r.resType;
      if (this.carry.type !== rt) { this.carry.type = rt; this.carry.amt = 0; }
      this.carry.amt += got;
      this.gatherTick = (this.gatherTick || 0) + dt;
      if (this.gatherTick > (s === 'wood' ? 0.95 : 0.85)) { this.gatherTick = 0; W.emit('gatherHit', this, s); }
    } else {
      this.anim.loop = false;
      if (!this.moving && !this.pathPending) {
        if (r.kind === 'building') {
          // walk to a spot inside the farm
          const fx = r.tx + 0.8 + Math.random() * (r.size - 1.6), fz = r.tz + 0.8 + Math.random() * (r.size - 1.6);
          this.moveToPoint(fx, fz);
        } else this.moveToEntity(r);
      }
    }
  }

  doDropoff(dt, think, done) {
    const W = this.world;
    let b = this.dropTarget;
    if (!b || !b.alive || !b.built || b.owner !== this.owner) {
      b = this.dropTarget = W.nearestDropoff(this.owner, this.carry.type, this.x, this.z);
      if (!b) { if (think) this.anim.loop = false; return; }
      this.moveToEntity(b);
    }
    if (this.distTo(b) <= 0.5) {
      if (this.moving) this.stop();
      const amt = Math.floor(this.carry.amt + 0.001);
      if (amt > 0) {
        this.player.give(this.carry.type, amt);
        W.emit('dropoff', this, this.carry.type, amt);
      }
      this.carry.amt = 0; this.carry.type = null;
      this.dropTarget = null;
      if (this.order.finishAfterDrop) { this.setOrder({ type: 'idle' }); return; }
      done();
      // head back to the resource
      const r = this.order.target;
      if (r && r.alive) this.moveToEntity(r);
    } else if (!this.moving && !this.pathPending) {
      this.moveToEntity(b);
    }
    this.anim.loop = false;
  }

  updateBuild(dt, think) {
    const b = this.order.target, W = this.world;
    if (!b || !b.alive) { this.setOrder({ type: 'idle' }); return; }
    if (b.built && b.hp >= b.maxHp - 0.5) return this.onBuildDone(b);
    const d = this.distTo(b);
    const inRange = b.def.walkable ? d <= 0.6 : d <= 0.45;
    if (inRange) {
      if (this.moving) this.stop();
      this.faceTo(b.x, b.z, dt);
      this.tool = 'hammer';
      this.playAct(1, 0.6, true);
      b.builders++;
      if (b.built) b.hp = Math.min(b.maxHp, b.hp + dt * 18 * this.player.mods.buildSpeed);
      this.buildTick = (this.buildTick || 0) + dt;
      if (this.buildTick > 0.6) { this.buildTick = 0; W.emit('buildHit', this); }
    } else {
      this.anim.loop = false;
      if (!this.moving && !this.pathPending) this.moveToEntity(b);
    }
  }

  onBuildDone(b) {
    const W = this.world;
    if (this.order.then) { const t = this.order.then; this.setOrder(t); return; }
    if (b.def.isFarm) { if (!b.farmWorker || !b.farmWorker.alive || b.farmWorker.order.target !== b) { this.setOrder({ type: 'gather', target: b, sub: 'farm' }); return; } }
    // continue with other unfinished buildings nearby
    const other = W.nearestBuilding(this.owner, this.x, this.z, x => !x.built && x !== b, 10);
    if (other) { this.setOrder({ type: 'build', target: other }); return; }
    if (b.def.dropoff && b.type !== 'townCenter') {
      for (const t of b.def.dropoff) {
        const sub = t === 'food' ? 'berry' : t;
        const r = W.findResource(sub, b.x, b.z, 12, this);
        if (r) { this.setOrder({ type: 'gather', target: r, sub: r.sub }); return; }
      }
    }
    this.setOrder({ type: 'idle' });
  }

  updateGarrison(dt, think) {
    const b = this.order.target;
    if (!b || !b.alive || !b.built) { this.setOrder({ type: 'idle' }); return; }
    if (this.distTo(b) <= 0.6) { this.world.garrisonUnit(this, b); return; }
    if (!this.moving && !this.pathPending) this.moveToEntity(b);
  }

  takeDamage(dmg, src) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.hitFlash = 0.15;
    this.attackedBy = src; this.attackedT = this.world.time;
    if (this.hp <= 0) { this.world.killUnit(this, src); return; }
    // reactions
    if (this.isAnimal) {
      if (this.def.flee) this.fleeFrom(src.x, src.z, 9);
      else if ((this.def.defensive || this.def.hostile) && this.order.type !== 'attack' && src.kind === 'unit') this.setOrder({ type: 'attack', target: src, leash: 16 });
      return;
    }
    if (src && src.kind === 'unit' && !this.isVillager && (this.order.type === 'idle' || (this.order.type === 'attack' && this.order.auto && !this.canAttack(this.order.target))) && this.canAttack(src) && this.stance !== 'passive') {
      this.setOrder({ type: 'attack', target: src, auto: true, homeX: this.x, homeZ: this.z });
    }
    if (this.owner >= 0) this.world.emit('underAttack', this, src);
  }
}

// ------------------------------------------------------------------ Building
export class Building {
  constructor(world, type, owner, tx, tz, built = false) {
    this.world = world;
    this.id = world.nextId++;
    this.kind = 'building';
    this.type = type;
    this.def = BUILDINGS[type];
    this.owner = owner;
    this.player = world.players[owner];
    this.tx = tx; this.tz = tz;
    this.size = this.def.size;
    this.x = tx + this.size / 2; this.z = tz + this.size / 2;
    this.radius = this.size * 0.5;
    this.maxHp = Math.round(this.def.hp * this.player.mods.buildingHp);
    this.built = built;
    this.progress = built ? 1 : 0;
    this.hp = built ? this.maxHp : Math.max(1, this.maxHp * 0.05);
    this.alive = true;
    this.selected = false;
    this.queue = [];
    this.rally = null;
    this.garrisoned = [];
    this.cd = Math.random();
    this.builders = 0;
    this.variant = Math.floor(world.rng.next() * 3);
    this.angle = 0;
    this.farmWorker = null;
    this.blockedPop = false;
    this.fireT = 0;
    if (!this.def.walkable) world.grid.setRect(tx, tz, this.size, this.size, F_BUILD, true, this);
    else world.grid.setRect(tx, tz, this.size, this.size, 0, true, this);
  }
  get sight() { return (this.def.sight || 4) + (this.built ? this.player.mods.buildingSight : 0); }
  isEnemyOf(o) {
    if (!o || o.owner === undefined || o.owner < 0) return o && o.def && o.def.hostile;
    return this.world.players[this.owner].team !== this.world.players[o.owner].team;
  }
  rect() { return [this.tx, this.tz, this.tx + this.size, this.tz + this.size]; }

  update(dt) {
    const W = this.world;
    if (!this.built) {
      if (this.builders > 0) {
        const n = this.builders;
        const eff = (1 + (n - 1) * 0.65) * this.player.mods.buildSpeed;
        const dp = (dt * eff) / this.def.time;
        this.progress = Math.min(1, this.progress + dp);
        this.hp = Math.min(this.maxHp, this.hp + dp * this.maxHp * 0.95);
        if (this.progress >= 1) W.completeBuilding(this);
      }
      this.builders = 0;
      return;
    }
    this.builders = 0;
    // production
    if (this.queue.length) {
      const q = this.queue[0];
      if (q.kind === 'unit') {
        const def = UNITS[q.key];
        if (this.player.pop + def.pop > this.player.popCap) { this.blockedPop = true; }
        else {
          this.blockedPop = false;
          const mil = !def.classes.includes('villager');
          const speed = mil ? this.player.mods.trainSpeed : 1;
          q.progress += (dt * speed) / def.time;
          if (q.progress >= 1) { this.queue.shift(); W.spawnFromBuilding(this, q.key); }
        }
      } else {
        const t = TECHS[q.key];
        q.progress += dt / t.time;
        if (q.progress >= 1) { this.queue.shift(); W.completeResearch(this, q.key); }
      }
    } else this.blockedPop = false;
    // defensive fire
    const atk = this.def.attack;
    if (atk) {
      this.cd -= dt;
      if (this.cd <= 0) {
        this.cd = atk.cd;
        const range = atk.range;
        const tgt = W.findTargetForBuilding(this, range);
        if (tgt) {
          let arrows = atk.arrows + Math.floor(this.garrisoned.length / 2);
          if (this.type === 'townCenter') arrows += this.player.mods.tcArrows;
          for (let i = 0; i < arrows; i++) {
            const t2 = i === 0 ? tgt : (W.findTargetForBuilding(this, range, true) || tgt);
            W.fireProjectile(this, t2, 'arrow', atk.dmg + this.player.mods.towerDmg, i * 0.12);
          }
        }
      }
    }
    // garrison heal
    for (const u of this.garrisoned) u.hp = Math.min(u.maxHp, u.hp + dt * 1.5);
  }

  takeDamage(dmg, src) {
    if (!this.alive) return;
    this.hp -= dmg;
    if (src && src.owner >= 0) this.world.emit('underAttack', this, src);
    if (this.hp <= 0) this.world.destroyBuilding(this, src);
  }
}

// ------------------------------------------------------------------ Shrine
export class Shrine {
  constructor(world, x, z) {
    this.world = world;
    this.id = world.nextId++;
    this.kind = 'shrine';
    this.x = x; this.z = z;
    this.tx = Math.floor(x) - 1; this.tz = Math.floor(z) - 1; this.size = 3;
    this.owner = -1;
    this.capTeam = -1;
    this.progress = 0; // 0..1 capture progress for capTeam
    this.contested = false;
    this.alive = true;
    this.hp = 1; this.maxHp = 1;
    this.radius = 1.5;
    world.grid.setRect(this.tx, this.tz, 3, 3, F_BUILD, true, this);
  }
  update(dt) {
    const W = this.world;
    const teams = new Map();
    W.forUnitsInRadius(this.x, this.z, 5.5, u => {
      if (u.owner < 0 || u.isVillager || u.isSiege || u.isAnimal || u.garrison) return;
      const t = W.players[u.owner].team;
      if (!teams.has(t)) teams.set(t, u.owner);
    });
    this.contested = teams.size > 1;
    const ownerTeam = this.owner >= 0 ? W.players[this.owner].team : -1;
    if (teams.size === 1) {
      const [team, pid] = [...teams.entries()][0];
      if (team !== ownerTeam) {
        if (this.capTeam !== team) { this.capTeam = team; this.progress = 0; }
        this.progress += dt / 12;
        if (this.progress >= 1) {
          const prev = this.owner;
          this.owner = pid; this.progress = 0; this.capTeam = -1;
          W.emit('shrineCaptured', this, prev);
        }
      } else { this.progress = Math.max(0, this.progress - dt / 12); }
    } else if (teams.size === 0) {
      this.progress = Math.max(0, this.progress - dt / 20);
    }
    if (this.owner >= 0) {
      const p = W.players[this.owner];
      if (!p.defeated) { const g = dt * 1.1 * p.mods.shrineGold; p.res.gold += g; p.stats.gathered.gold += g; }
    }
  }
}
