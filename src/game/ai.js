// Computer opponent: economy management, build orders, age advancement, army composition, waves & defense.
import { UNITS, BUILDINGS, TECHS, DIFFICULTIES } from './defs.js';
import { dist, dist2, distToRect } from '../util.js';

const ECO_TECHS = ['wheelbarrow', 'doubleAxe', 'horticulture', 'goldPick', 'survival', 'sawmill', 'cropRotation', 'shaftMining'];
const MIL_TECHS = ['forgedBlades', 'fletching', 'chainmail', 'temperedSteel', 'bodkin', 'plateArmor', 'masonry', 'arrowslits', 'conscription', 'husbandry', 'fletching2'];

export class AIPlayer {
  constructor(world, pid, opts = {}) {
    this.w = world;
    this.pid = pid;
    this.p = world.players[pid];
    this.diff = DIFFICULTIES[this.p.difficulty] || DIFFICULTIES.normal;
    this.t = Math.random();
    this.nextAttackT = (opts.attackDelay ?? this.diff.attackDelay) + Math.random() * 40;
    this.waveSize = this.diff.waveBase;
    this.attacking = false;
    this.attackStart = 0;
    this.attackForce = 0;
    this.wave = 0;
    this.lastCampCheck = 0;
    this.scoutT = 0;
    this.buildCooldown = 0;
    this.shrineT = 30;
  }

  get tc() {
    let best = null;
    for (const b of this.w.buildings) if (b.alive && b.owner === this.pid && b.type === 'townCenter' && b.built) { best = b; break; }
    if (!best) for (const b of this.w.buildings) if (b.alive && b.owner === this.pid && b.def.landmark) { best = b; break; }
    return best;
  }

  update(dt) {
    if (this.p.defeated || this.w.gameOver) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = this.diff.thinkRate;
    const W = this.w, p = this.p;
    const tc = this.tc;
    if (!tc) return;
    this.base = tc;
    // census
    const vills = [], army = [], idleVills = [];
    for (const u of W.units) {
      if (!u.alive || u.owner !== this.pid || u.isAnimal) continue;
      if (u.isVillager) { vills.push(u); if (u.order.type === 'idle' && !u.garrison) idleVills.push(u); }
      else army.push(u);
    }
    const mine = W.buildings.filter(b => b.alive && b.owner === this.pid);
    const count = t => mine.filter(b => b.type === t).length;
    this.vills = vills; this.army = army; this.mine = mine;
    const ageCost = p.age < 3 ? TECHS['age' + (p.age + 2)].cost : null;
    const agingUp = p.researchingAge();
    const vt = Math.min(this.diff.villagerTarget, 20 + p.age * 14 + (this.diff.villagerTarget > 40 ? 8 : 0));
    const wantAge = ageCost && !agingUp && vills.length >= [12, 22, 32][p.age] * (this.diff.villagerTarget / 38 > 1 ? 1 : 0.85);
    const reserve = wantAge ? ageCost : null;

    // ---- town center production
    for (const b of mine) {
      if (b.type !== 'townCenter' || !b.built) continue;
      if (wantAge && b === tc && !agingUp && p.canAfford(ageCost)) { W.queueTech(b, 'age' + (p.age + 2)); continue; }
      const queued = b.queue.filter(q => q.key === 'villager').length;
      if (vills.length + queued < vt && queued < 2 && b.queue.length < 3 && p.pop < p.popCap) {
        if (!reserve || p.res.food - 50 >= reserve.food * 0.9 || vills.length < 14) W.queueUnit(b, 'villager');
      }
      if (p.res.food > 400 && p.res.wood > 200 && !p.techs.has('wheelbarrow')) W.queueTech(b, 'wheelbarrow');
    }

    // ---- assign idle villagers
    for (const v of idleVills) this.assignVillager(v);
    // rebalance a few workers each think
    this.rebalance(vills);

    // ---- houses
    const housing = mine.filter(b => !b.built && b.def.pop).length;
    const prodBuildings = mine.filter(b => b.def.trains).length;
    if (p.popCap < 200 && p.popCap - p.pop <= 3 + prodBuildings * 2 && housing < (p.pop > 60 ? 2 : 1)) this.build('house');

    // ---- economic buildings / camps
    this.lastCampCheck -= this.diff.thinkRate;
    if (this.lastCampCheck <= 0) { this.lastCampCheck = 8; this.checkCamps(); }
    // farms when natural food runs out
    const foodGatherers = vills.filter(v => v.order.type === 'gather' && (v.order.sub === 'farm' || v.order.sub === 'berry' || v.order.sub === 'hunt' || v.order.sub === 'sheep')).length;
    const naturalFood = W.resources.some(r => r.alive && r.resType === 'food' && dist(r.x, r.z, tc.x, tc.z) < 26);
    const farms = count('farm');
    if (!naturalFood || farms < Math.floor(vills.length * 0.25)) {
      const idleFarms = mine.filter(b => b.def.isFarm && (!b.farmWorker || !b.farmWorker.alive)).length;
      if (idleFarms === 0 && farms < vills.length * 0.45 && p.res.wood >= 75 + (reserve ? 0 : 0) && mine.filter(b => b.def.isFarm && !b.built).length < 2) this.build('farm');
    }

    // ---- build order for military & tech
    const nv = vills.length;
    const plan = [];
    if (nv >= 9) plan.push(['barracks', 1]);
    if (nv >= 15) plan.push(['archeryRange', 1]);
    if (p.age >= 1) { plan.push(['blacksmith', 1]); plan.push(['stable', 1]); if (nv >= 25) plan.push(['siegeWorkshop', 1]); if (nv >= 28) plan.push(['market', this.diff.apm > 1 ? 1 : 0]); }
    if (p.age >= 1 && nv >= 24) plan.push(['barracks', this.diff.apm >= 1 ? 2 : 1]);
    if (p.age >= 1 && nv >= 22) plan.push(['tower', this.diff.apm >= 1.4 ? 2 : 1]);
    if (p.age >= 2 && p.res.stone >= 650) plan.push(['keep', 1]);
    if (p.age >= 2 && nv >= 35) { plan.push(['archeryRange', 2]); plan.push(['stable', 2]); }
    if (p.age >= 3 && nv >= 40) plan.push(['siegeWorkshop', 2]);
    if (p.age >= 3 && this.diff.apm >= 1.4 && p.res.stone >= 1200 && p.res.gold >= 1200 && p.res.wood >= 1200) plan.push(['wonder', 1]);
    this.buildCooldown -= this.diff.thinkRate;
    if (this.buildCooldown <= 0) {
      for (const [t, n] of plan) {
        if (count(t) < n && p.age >= BUILDINGS[t].age) {
          const c = p.buildingCost(t);
          if (p.canAfford(c) && (!reserve || t === 'house')) { if (this.build(t)) { this.buildCooldown = 6; break; } }
        }
      }
    }

    // ---- research
    if (!reserve) {
      for (const k of ECO_TECHS) {
        const t = TECHS[k];
        if (!p.techAvailable(k) || p.age < t.age) continue;
        const bType = this.techBuilding(k);
        const b = mine.find(x => x.type === bType && x.built && x.queue.length === 0);
        if (b && this.affordWithSurplus(t.cost, 120)) { W.queueTech(b, k); break; }
      }
      if (p.age >= 1) for (const k of MIL_TECHS) {
        const t = TECHS[k];
        if (!p.techAvailable(k) || p.age < t.age) continue;
        const bType = this.techBuilding(k);
        const b = mine.find(x => x.type === bType && x.built && x.queue.length === 0);
        if (b && this.affordWithSurplus(t.cost, 250)) { W.queueTech(b, k); break; }
      }
    }

    // ---- military production
    this.produceArmy(mine, reserve);

    // ---- unfinished buildings need builders
    for (const b of mine) {
      if (b.built) continue;
      const builders = vills.filter(v => v.order.type === 'build' && v.order.target === b).length;
      if (builders === 0) this.assignBuilders(b, b.def.isFarm ? 1 : b.size >= 4 ? 3 : 2);
    }

    // ---- scout
    this.updateScout(army);
    // ---- army control
    this.controlArmy(army, tc);
    // ---- decrees are chosen randomly in world for AI
    // ---- market: sell surplus
    const market = mine.find(b => b.type === 'market' && b.built);
    if (market) {
      for (const r of ['food', 'wood', 'stone']) if (p.res[r] > 1500 && p.res.gold < 300) W.marketSell(p, r);
      if (p.res.gold > 900) for (const r of ['food', 'wood']) if (p.res[r] < 250 && W.marketPrices[r] < 200) W.marketBuy(p, r);
    }
  }

  affordWithSurplus(cost, s) { for (const k in cost) if (this.p.res[k] < cost[k] + s) return false; return true; }
  techBuilding(k) {
    for (const [bt, d] of Object.entries(BUILDINGS)) if (d.research && d.research.includes(k)) return bt;
    return 'townCenter';
  }

  desiredRatios() {
    const a = this.p.age;
    if (a === 0) return { food: 0.55, wood: 0.35, gold: 0.1, stone: 0 };
    if (a === 1) return { food: 0.42, wood: 0.3, gold: 0.24, stone: 0.04 };
    if (a === 2) return { food: 0.38, wood: 0.24, gold: 0.3, stone: 0.08 };
    return { food: 0.36, wood: 0.24, gold: 0.3, stone: 0.1 };
  }
  workerCounts() {
    const c = { food: 0, wood: 0, gold: 0, stone: 0 };
    for (const v of this.vills) {
      if (v.order.type !== 'gather') continue;
      const s = v.order.sub;
      const t = s === 'wood' ? 'wood' : s === 'gold' ? 'gold' : s === 'stone' ? 'stone' : 'food';
      c[t]++;
    }
    return c;
  }
  pickResourceType() {
    const r = this.desiredRatios(), c = this.workerCounts();
    const n = Math.max(1, this.vills.length);
    let best = 'food', bd = -1e9;
    for (const k of ['food', 'wood', 'gold', 'stone']) {
      const d = r[k] - c[k] / n;
      if (d > bd) { bd = d; best = k; }
    }
    return best;
  }

  assignVillager(v, forced = null) {
    const W = this.w, tc = this.base;
    const type = forced || this.pickResourceType();
    if (type === 'food') {
      // sheep -> berries -> hunt -> farms
      const sheep = W.nearestUnit(tc.x, tc.z, 12, u => u.alive && u.type === 'sheep' && u.owner === this.pid);
      const carcass = W.resources.find(r => r.alive && r.rkind === 'carcass' && r.gatherers < 4 && dist(r.x, r.z, tc.x, tc.z) < 22);
      if (carcass) return W.commandGather([v], carcass);
      if (sheep) return W.commandGather([v], sheep);
      const berry = W.findResource('berry', tc.x, tc.z, 22, v);
      if (berry && berry.sub === 'berry') return W.commandGather([v], berry);
      const farm = W.findIdleFarm(this.pid, tc.x, tc.z, 40);
      if (farm) return W.commandGather([v], farm);
      const deer = W.nearestUnit(tc.x, tc.z, 26, u => u.alive && u.type === 'deer');
      if (deer && this.vills.filter(x => x.order.sub === 'hunt').length < 5) return W.commandGather([v], deer);
      if (this.p.res.wood >= 75) { const f = this.build('farm', v); if (f) return; }
      return this.assignVillager(v, 'wood');
    }
    const r = this.findNearResource(type, v);
    if (r) return W.commandGather([v], r);
    if (type !== 'wood') return this.assignVillager(v, 'wood');
  }
  findNearResource(sub, v) {
    const W = this.w, tc = this.base;
    let best = null, bd = 1e9;
    for (const r of W.resources) {
      if (!r.alive || r.sub !== sub || r.gatherers >= r.maxGatherers) continue;
      // prefer near a dropoff
      const drop = W.nearestDropoff(this.pid, r.resType, r.x, r.z);
      const dd = drop ? distToRect(r.x, r.z, drop.tx, drop.tz, drop.tx + drop.size, drop.tz + drop.size) : 99;
      const d = dist(r.x, r.z, v ? v.x : tc.x, v ? v.z : tc.z) * 0.5 + dd * 1.5 + dist(r.x, r.z, tc.x, tc.z) * 0.3;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  rebalance(vills) {
    if (Math.random() > 0.3) return;
    const r = this.desiredRatios(), c = this.workerCounts(), n = Math.max(1, vills.length);
    let over = null, od = 0.12;
    for (const k in c) { const d = c[k] / n - r[k]; if (d > od) { od = d; over = k; } }
    if (!over) return;
    const v = vills.find(x => x.order.type === 'gather' && x.carry.amt < 2 && ((over === 'food') === ['farm', 'berry', 'hunt', 'sheep'].includes(x.order.sub)) && (over === 'food' || x.order.sub === over));
    if (v && v.order.sub !== 'farm') { v.setOrder({ type: 'idle' }); this.assignVillager(v); }
  }

  checkCamps() {
    const W = this.w, tc = this.base, p = this.p;
    for (const [type, camp, sub] of [['wood', 'lumberCamp', 'wood'], ['gold', 'miningCamp', 'gold'], ['stone', 'miningCamp', 'stone'], ['food', 'mill', 'berry']]) {
      const workers = this.vills.filter(v => v.order.type === 'gather' && v.order.sub === sub);
      if (workers.length < (sub === 'berry' ? 2 : 3)) continue;
      // centroid of resources in use
      let cx = 0, cz = 0, k = 0;
      for (const v of workers) if (v.order.target && v.order.target.alive) { cx += v.order.target.x; cz += v.order.target.z; k++; }
      if (!k) continue;
      cx /= k; cz /= k;
      const drop = W.nearestDropoff(this.pid, type, cx, cz);
      const d = drop ? distToRect(cx, cz, drop.tx, drop.tz, drop.tx + drop.size, drop.tz + drop.size) : 99;
      const pending = this.mine.some(b => !b.built && b.type === camp && dist(b.x, b.z, cx, cz) < 10);
      if (d > 7 && !pending && p.canAfford(p.buildingCost(camp))) this.build(camp, null, { x: cx, z: cz, min: 2, max: 7 });
    }
  }

  // place building of type near anchor; assign builders
  build(type, builder = null, anchor = null) {
    const W = this.w, p = this.p, tc = this.base;
    const cost = p.buildingCost(type);
    if (!p.canAfford(cost) || p.age < BUILDINGS[type].age) return null;
    const s = BUILDINGS[type].size;
    let spot = null;
    if (type === 'farm') spot = this.findFarmSpot();
    else {
      const a = anchor || this.anchorFor(type);
      spot = this.findSpot(type, a.x, a.z, a.min ?? 7, a.max ?? 24);
    }
    if (!spot) return null;
    const b = W.placeBuilding(this.pid, type, spot[0], spot[1]);
    if (!b) return null;
    if (builder) W.commandBuild([builder], b);
    else this.assignBuilders(b, type === 'farm' ? 1 : s >= 5 ? 4 : s >= 4 ? 3 : 2);
    return b;
  }
  anchorFor(type) {
    const tc = this.base;
    const enemy = this.enemyBase();
    if (type === 'tower' && enemy) {
      const dx = enemy.x - tc.x, dz = enemy.z - tc.z, L = Math.hypot(dx, dz) || 1;
      return { x: tc.x + (dx / L) * 12, z: tc.z + (dz / L) * 12, min: 0, max: 10 };
    }
    if (type === 'house') return { x: tc.x, z: tc.z, min: 8, max: 22 };
    if (type === 'keep' || type === 'wonder') return { x: tc.x, z: tc.z, min: 9, max: 26 };
    return { x: tc.x, z: tc.z, min: 8, max: 24 };
  }
  findSpot(type, ax, az, min, max) {
    const W = this.w, s = BUILDINGS[type].size;
    const margin = type === 'house' ? 1 : 1;
    for (let tries = 0; tries < 70; tries++) {
      const a = Math.random() * Math.PI * 2, d = min + Math.random() * (max - min);
      const tx = Math.round(ax + Math.cos(a) * d - s / 2), tz = Math.round(az + Math.sin(a) * d - s / 2);
      if (!W.canPlace(type, tx, tz, this.pid)) continue;
      if (!W.grid.rectFree(tx - margin, tz - margin, s + margin * 2, s + margin * 2)) continue;
      // don't build inside resource clusters (keep 2 tiles from resources unless a camp)
      if (!type.endsWith('Camp') && type !== 'mill' && !this.clearOfResources(tx - 2, tz - 2, s + 4)) continue;
      return [tx, tz];
    }
    return null;
  }
  clearOfResources(x0, z0, s) {
    const g = this.w.grid;
    for (let z = z0; z < z0 + s; z++) for (let x = x0; x < x0 + s; x++) { const o = g.objAt(x, z); if (o && o.kind === 'resource') return false; }
    return true;
  }
  findFarmSpot() {
    const W = this.w;
    const anchors = this.mine.filter(b => (b.type === 'townCenter' || b.type === 'mill') && b.built);
    for (const a of anchors) {
      const s = 4;
      const ring = [];
      for (let dx = -s - 1; dx <= a.size + 1; dx += 1) for (const dz of [-s, a.size]) ring.push([a.tx + dx, a.tz + dz]);
      for (let dz = -s + 1; dz <= a.size - 1; dz += 1) for (const dx of [-s, a.size]) ring.push([a.tx + dx, a.tz + dz]);
      ring.sort(() => Math.random() - 0.5);
      for (const [tx, tz] of ring) if (W.canPlace('farm', tx, tz, this.pid)) return [tx, tz];
      // second ring
      for (let i = 0; i < 40; i++) {
        const ang = Math.random() * Math.PI * 2, d = a.size / 2 + 6 + Math.random() * 4;
        const tx = Math.round(a.x + Math.cos(ang) * d - 2), tz = Math.round(a.z + Math.sin(ang) * d - 2);
        if (W.canPlace('farm', tx, tz, this.pid)) return [tx, tz];
      }
    }
    return null;
  }
  assignBuilders(b, n) {
    const cands = this.vills.filter(v => v.order.type !== 'build' && !v.garrison && v.order.sub !== 'farm')
      .sort((a, c) => dist2(a.x, a.z, b.x, b.z) - dist2(c.x, c.z, b.x, b.z));
    const pick = cands.slice(0, n);
    if (pick.length) this.w.commandBuild(pick, b);
  }

  enemyBase() {
    let best = null, bd = 1e9;
    for (const b of this.w.buildings) {
      if (!b.alive || !this.w.isEnemy(this.pid, b.owner)) continue;
      const d = dist(b.x, b.z, this.base.x, this.base.z) - (b.def.landmark ? 20 : 0);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  produceArmy(mine, reserve) {
    const W = this.w, p = this.p;
    const enemyComp = { cav: 0, ranged: 0, heavy: 0, inf: 0 };
    for (const u of W.units) {
      if (!u.alive || u.owner < 0 || !W.isEnemy(this.pid, u.owner) || u.isVillager) continue;
      if (u.isCav) enemyComp.cav++; if (u.isRanged) enemyComp.ranged++; if (u.def.classes.includes('heavy')) enemyComp.heavy++; if (u.def.classes.includes('infantry')) enemyComp.inf++;
    }
    for (const b of mine) {
      if (!b.built || !b.def.trains || b.type === 'townCenter') continue;
      if (b.queue.length >= 2) continue;
      if (p.pop >= p.popCap) break;
      const opts = p.trainList(b.type).filter(t => p.age >= UNITS[t].age);
      if (!opts.length) continue;
      let choice = this.chooseUnit(opts, enemyComp);
      if (!choice) continue;
      const cost = p.unitCost(choice);
      let ok = p.canAfford(cost);
      if (ok && reserve) { for (const k in cost) if (p.res[k] - cost[k] < (reserve[k] || 0)) ok = false; }
      if (ok) W.queueUnit(b, choice);
      if (!b.rally) { const r = this.rallyPoint(); b.rally = { x: r.x, z: r.z }; }
    }
  }
  chooseUnit(opts, ec) {
    const weights = opts.map(t => {
      const d = UNITS[t];
      let w = 1;
      if (d.classes.includes('siege')) w = this.army && this.army.filter(u => u.isSiege).length >= 3 + this.p.age ? 0 : 0.5;
      if (t === 'spearman' || t === 'halberdier') w += ec.cav * 0.3;
      if (t === 'archer' || t === 'warbow') w += ec.inf * 0.15 + 0.5;
      if (t === 'crossbowman') w += ec.heavy * 0.35 + 0.6;
      if (t === 'manAtArms') w += ec.ranged * 0.25 + 0.6;
      if (t === 'horseman' || t === 'horseArcher') w += ec.ranged * 0.3 + 0.4;
      if (t === 'knight' || t === 'paladin') w += 1.0 + ec.ranged * 0.2;
      if (t === 'royalGuard') w += 1.2;
      if (t === 'scout') w = this.army.filter(u => u.type === 'scout').length > 1 ? 0 : 0.2;
      if (!this.p.canAfford(this.p.unitCost(t))) w *= 0.15;
      return Math.max(0, w);
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum <= 0) return null;
    let r = Math.random() * sum;
    for (let i = 0; i < opts.length; i++) { r -= weights[i]; if (r <= 0) return opts[i]; }
    return opts[0];
  }
  rallyPoint() {
    const tc = this.base, e = this.enemyBase();
    if (!e) return { x: tc.x + 6, z: tc.z + 6 };
    const dx = e.x - tc.x, dz = e.z - tc.z, L = Math.hypot(dx, dz) || 1;
    let x = tc.x + (dx / L) * 11, z = tc.z + (dz / L) * 11;
    const nw = this.w.grid.nearestWalkable(x, z, 8);
    return nw ? { x: nw[0] + 0.5, z: nw[1] + 0.5 } : { x: tc.x, z: tc.z };
  }

  updateScout(army) {
    const W = this.w;
    const scout = army.find(u => u.type === 'scout');
    if (!scout || W.time > 300) return;
    if (scout.order.type === 'idle') {
      const tc = this.base;
      const sheep = W.nearestUnit(tc.x, tc.z, 32, u => u.type === 'sheep' && u.owner < 0);
      if (sheep) scout.moveToPoint(sheep.x, sheep.z), scout.setOrder({ type: 'move', x: sheep.x, z: sheep.z }), scout.moveToPoint(sheep.x, sheep.z);
      else { const a = Math.random() * Math.PI * 2, d = 14 + Math.random() * 16; W.commandMove([scout], tc.x + Math.cos(a) * d, tc.z + Math.sin(a) * d); }
    }
  }

  controlArmy(army, tc) {
    const W = this.w;
    const fighters = army.filter(u => u.type !== 'scout' || W.time > 300);
    const pop = fighters.reduce((s, u) => s + u.def.pop, 0);
    // defense: enemy near our buildings
    let threat = null, tn = 0;
    for (const u of W.units) {
      if (!u.alive || u.owner < 0 || !W.isEnemy(this.pid, u.owner) || u.isVillager || u.garrison) continue;
      for (const b of this.mine) {
        if (!b.alive || b.def.isFarm && Math.random() < 0.5) continue;
        if (dist(u.x, u.z, b.x, b.z) < 16 + b.size) { tn++; if (!threat) threat = u; break; }
      }
    }
    if (threat) {
      const defenders = this.attacking && tn < 4 ? fighters.filter(u => dist(u.x, u.z, tc.x, tc.z) < 40) : fighters;
      for (const u of defenders) if (u.order.type !== 'attack' || !u.order.target || !u.order.target.alive || dist(u.x, u.z, threat.x, threat.z) > 25) {
        u.setOrder({ type: 'move', x: threat.x, z: threat.z, attackMove: true }); u.moveToPoint(threat.x, threat.z);
      }
      // villagers hide when outmatched (hard+)
      if (this.diff.apm >= 1.4 && tn > pop + 3 && !this.bellRung) { W.ringBell(this.pid); this.bellRung = W.time; }
      if (!this.attacking) return;
    } else if (this.bellRung && W.time - this.bellRung > 15) { W.ringBell(this.pid); this.bellRung = null; }

    if (this.attacking) {
      const alive = fighters.length;
      if (alive < this.attackForce * 0.28 || W.time - this.attackStart > 300) {
        this.attacking = false;
        const r = this.rallyPoint();
        W.commandMove(fighters, r.x, r.z, false);
        this.nextAttackT = W.time + 70 + Math.random() * 60;
        this.waveSize += this.diff.waveGrow;
        return;
      }
      // retarget idle attackers
      const target = this.attackTarget();
      if (!target) return;
      for (const u of fighters) {
        if (u.order.type === 'idle' || (u.order.type === 'move' && !u.moving && !u.pathPending)) {
          if (u.isSiege) { u.setOrder({ type: 'attack', target, forced: true }); u.moveToEntity(target); }
          else { u.setOrder({ type: 'move', x: target.x, z: target.z, attackMove: true }); u.moveToPoint(target.x, target.z); }
        }
      }
      // reinforce with new units at rally
      for (const u of fighters) if (u.order.type === 'idle' && dist(u.x, u.z, tc.x, tc.z) < 20) { u.setOrder({ type: 'move', x: target.x, z: target.z, attackMove: true }); u.moveToPoint(target.x, target.z); }
      return;
    }
    // shrines in Age II+
    this.shrineT -= this.diff.thinkRate;
    if (this.p.age >= 1 && this.shrineT <= 0 && fighters.length >= 6) {
      this.shrineT = 40;
      const free = W.shrines.filter(s => s.owner < 0 || W.isEnemy(this.pid, s.owner)).sort((a, b) => dist(a.x, a.z, tc.x, tc.z) - dist(b.x, b.z, tc.x, tc.z))[0];
      if (free) { const squad = fighters.filter(u => !u.isSiege && u.order.type === 'idle').slice(0, 4); if (squad.length >= 2) W.commandMove(squad, free.x, free.z + 2.5, true); }
    }
    // launch an attack
    if (W.time >= this.nextAttackT && pop >= this.waveSize) {
      const target = this.attackTarget();
      if (!target) return;
      this.attacking = true; this.attackStart = W.time; this.attackForce = fighters.length; this.wave++;
      for (const u of fighters) {
        if (u.isSiege) { u.setOrder({ type: 'attack', target, forced: true }); u.moveToEntity(target); }
        else { u.setOrder({ type: 'move', x: target.x, z: target.z, attackMove: true }); u.moveToPoint(target.x, target.z); }
      }
      W.emit('aiAttack', this.p, target);
      return;
    }
    // idle army gathers at rally point
    const r = this.rallyPoint();
    const idle = fighters.filter(u => u.order.type === 'idle' && dist(u.x, u.z, r.x, r.z) > 7);
    if (idle.length) W.commandMove(idle, r.x, r.z, false);
  }

  attackTarget() {
    const W = this.w;
    // prefer the human's nearest landmark, else any building
    let best = null, bd = 1e9;
    for (const b of W.buildings) {
      if (!b.alive || !W.isEnemy(this.pid, b.owner)) continue;
      let d = dist(b.x, b.z, this.base.x, this.base.z);
      if (b.def.landmark) d -= 15;
      if (b.def.attack) d += 8;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
}
