// Player state: resources, population, technologies, modifiers, statistics.
import { UNITS, BUILDINGS, TECHS, FACTIONS, RES } from './defs.js';

export class Player {
  constructor(id, o) {
    this.id = id;
    this.name = o.name;
    this.color = o.color;       // hex string
    this.team = o.team;
    this.isHuman = !!o.isHuman;
    this.faction = o.faction || 'aldmoor';
    this.difficulty = o.difficulty || 'normal';
    this.res = { food: 200, wood: 200, gold: 100, stone: 100 };
    if (o.startRes) for (const k of RES) this.res[k] += o.startRes;
    this.age = 0;
    this.pop = 0;
    this.popCap = 0;
    this.techs = new Set();
    this.researching = new Set();
    this.defeated = false;
    this.decrees = [];
    this.pendingDecree = null;
    this.mods = {
      gather: { berry: 1, hunt: 1, farm: 1, sheep: 1, wood: 1, gold: 1, stone: 1 },
      carry: 0, villagerSpeed: 1, buildingSight: 0, meleeAtk: 0, rangedAtk: 0, range: 0, meleeArmor: 0, rangedArmor: 0,
      trainSpeed: 1, rangedHp: 1, cavSpeed: 1, towerDmg: 0, buildingHp: 1, farmDiscount: 1, cavDiscount: 1, shrineGold: 1,
      buildSpeed: 1, infHp: 1, allHp: 1, tcArrows: 0, aiGather: 1,
    };
    this.stats = {
      gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, trained: 0, lost: 0, kills: 0, killValue: 0,
      built: 0, buildingsLost: 0, razed: 0, techs: 0, maxArmy: 0, maxVill: 0, sheep: 0, tcLost: 0,
      timeline: [],
    };
    const f = FACTIONS[this.faction];
    if (f && f.apply) f.apply(this);
  }

  // faction aware unit type for a base type
  unitFor(type) {
    const f = FACTIONS[this.faction];
    if (f && f.replace && f.replace[type]) return f.replace[type];
    return type;
  }
  trainList(bType) {
    const def = BUILDINGS[bType];
    const list = (def.trains || []).map(t => this.unitFor(t));
    const f = FACTIONS[this.faction];
    if (f && f.extra && f.extra[bType]) list.push(f.extra[bType]);
    return list;
  }

  unitCost(type) {
    const def = UNITS[type];
    const c = { ...def.cost };
    if (def.classes.includes('cavalry') && this.mods.cavDiscount !== 1) for (const k in c) c[k] = Math.round(c[k] * this.mods.cavDiscount);
    return c;
  }
  buildingCost(type) {
    const c = { ...BUILDINGS[type].cost };
    if (type === 'farm') c.wood = Math.round(c.wood * this.mods.farmDiscount);
    return c;
  }
  techCost(key) { return { ...TECHS[key].cost }; }

  canAfford(c) { for (const k in c) if ((this.res[k] || 0) < c[k]) return false; return true; }
  missing(c) { const m = {}; for (const k in c) if ((this.res[k] || 0) < c[k]) m[k] = c[k] - Math.floor(this.res[k]); return m; }
  pay(c) { for (const k in c) this.res[k] -= c[k]; }
  refund(c, f = 1) { for (const k in c) this.res[k] += Math.floor(c[k] * f); }
  give(type, amt) { this.res[type] += amt; this.stats.gathered[type] += amt; }

  maxHpFor(def) {
    let hp = def.hp * this.mods.allHp;
    if (def.classes.includes('ranged')) hp *= this.mods.rangedHp;
    if (def.classes.includes('infantry') && !def.classes.includes('villager')) hp *= this.mods.infHp;
    return Math.round(hp);
  }
  speedFor(def) {
    let s = def.speed;
    if (def.classes.includes('villager')) s *= this.mods.villagerSpeed;
    if (def.classes.includes('cavalry')) s *= this.mods.cavSpeed;
    return s;
  }
  isMilitary(def) { return !def.animal && !def.classes.includes('villager'); }

  ageOK(age) { return this.age >= age; }

  techAvailable(key) {
    const t = TECHS[key];
    if (!t) return false;
    if (this.techs.has(key) || this.researching.has(key)) return false;
    if (t.ageUp !== undefined) return this.age === t.age && !this.researchingAge();
    return true;
  }
  researchingAge() { for (const k of this.researching) if (TECHS[k].ageUp !== undefined) return true; return false; }
}
