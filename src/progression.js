// Player profile: XP, levels & ranks, unlocks, campaign stars, achievements, daily rewards and quests.
import { FACTIONS, MAP_TYPES, ACHIEVEMENTS, CAMPAIGN, rankFor, xpForLevel } from './game/defs.js';

const KEY = 'banners_realm_save_v1';

const QUEST_POOL = [
  { id: 'q_army', text: 'Command an army of 20 soldiers', goal: 20, stat: (p) => p._army || 0, max: true, xp: 120 },
  { id: 'q_age3', text: 'Reach the Age of Keeps', goal: 2, stat: (p) => p.age, max: true, xp: 150 },
  { id: 'q_gather', text: 'Gather 4,000 resources', goal: 4000, stat: (p) => sumGather(p), xp: 120 },
  { id: 'q_kills', text: 'Defeat 30 enemy units', goal: 30, stat: (p) => p.stats.kills, xp: 140 },
  { id: 'q_raze', text: 'Destroy 6 enemy buildings', goal: 6, stat: (p) => p.stats.razed, xp: 140 },
  { id: 'q_techs', text: 'Research 8 technologies', goal: 8, stat: (p) => p.stats.techs, xp: 110 },
  { id: 'q_vill', text: 'Grow to 40 villagers', goal: 40, stat: (p) => p._vill || 0, max: true, xp: 110 },
  { id: 'q_shrine', text: 'Capture a Sacred Shrine', goal: 1, stat: (p, w) => w.shrines.filter(s => s.owner === p.id).length, max: true, xp: 120 },
  { id: 'q_built', text: 'Construct 15 buildings', goal: 15, stat: (p) => p.stats.built, xp: 100 },
  { id: 'q_sheep', text: 'Herd 4 sheep', goal: 4, stat: (p) => p.stats.sheep, xp: 80 },
];
function sumGather(p) { const g = p.stats.gathered; return g.food + g.wood + g.gold + g.stone; }

export class Progression {
  constructor(sdk) {
    this.sdk = sdk;
    this.data = this.defaults();
  }
  defaults() {
    return {
      v: 1, xp: 0, level: 1, games: 0, wins: 0, losses: 0, totalKills: 0, bestTime: 0,
      campaign: {}, achievements: {}, firstMatchDone: false,
      settings: { quality: 'auto', music: 0.45, sfx: 0.8, edgeScroll: true, speed: 1, healthBars: true },
      lastSetup: { faction: 'aldmoor', map: 'heartlands', difficulty: 'normal', enemies: 1 },
      daily: { last: '', streak: 0, claimed: '' },
      quests: { day: '', list: [] },
      seen: {},
    };
  }
  load() {
    try {
      const raw = this.sdk.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        const def = this.defaults();
        this.data = { ...def, ...d, settings: { ...def.settings, ...(d.settings || {}) }, lastSetup: { ...def.lastSetup, ...(d.lastSetup || {}) }, daily: { ...def.daily, ...(d.daily || {}) }, quests: { ...def.quests, ...(d.quests || {}) } };
      }
    } catch (e) { console.warn('save load failed', e); }
    this.rollQuests();
    return this.data;
  }
  save() { try { this.sdk.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* ignore */ } }

  get level() { return this.data.level; }
  get rank() { return rankFor(this.data.level); }
  get xpNeeded() { return xpForLevel(this.data.level); }

  addXP(n) {
    const d = this.data;
    const ups = [];
    d.xp += Math.round(n);
    while (d.xp >= xpForLevel(d.level)) {
      d.xp -= xpForLevel(d.level);
      d.level++;
      ups.push({ level: d.level, unlocks: this.unlocksAt(d.level) });
    }
    this.save();
    return ups;
  }
  unlocksAt(level) {
    const u = [];
    for (const k in FACTIONS) if (FACTIONS[k].unlock === level) u.push({ kind: 'faction', key: k, name: FACTIONS[k].name });
    for (const k in MAP_TYPES) if (MAP_TYPES[k].unlock === level) u.push({ kind: 'map', key: k, name: MAP_TYPES[k].name });
    if (level === 3) u.push({ kind: 'difficulty', key: 'hard', name: 'Warlord difficulty' });
    if (level === 6) u.push({ kind: 'difficulty', key: 'brutal', name: 'Conqueror difficulty' });
    return u;
  }
  factionUnlocked(k) { return this.data.level >= (FACTIONS[k].unlock || 1); }
  mapUnlocked(k) { return this.data.level >= (MAP_TYPES[k].unlock || 1); }
  difficultyUnlocked(k) { return k === 'hard' ? this.data.level >= 3 : k === 'brutal' ? this.data.level >= 6 : true; }

  // campaign
  campaignStars(id) { return this.data.campaign[id] || 0; }
  campaignUnlocked(idx) { return idx === 0 || this.campaignStars(CAMPAIGN[idx - 1].id) > 0; }
  setCampaignStars(id, s) { if (s > (this.data.campaign[id] || 0)) { this.data.campaign[id] = s; this.save(); return true; } return false; }
  totalStars() { return Object.values(this.data.campaign).reduce((a, b) => a + b, 0); }

  // achievements
  unlock(id) {
    if (this.data.achievements[id]) return null;
    this.data.achievements[id] = Date.now();
    this.save();
    return ACHIEVEMENTS.find(a => a.id === id);
  }
  hasAch(id) { return !!this.data.achievements[id]; }

  // daily reward (login streak)
  today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
  dailyAvailable() { return this.data.daily.claimed !== this.today(); }
  dailyPreview() {
    const d = this.data.daily;
    const y = new Date(Date.now() - 86400000);
    const yKey = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    const streak = d.last === yKey ? Math.min(7, d.streak + 1) : d.last === this.today() ? d.streak : 1;
    return { streak, xp: 60 + streak * 40 };
  }
  claimDaily() {
    if (!this.dailyAvailable()) return null;
    const pv = this.dailyPreview();
    this.data.daily = { last: this.today(), streak: pv.streak, claimed: this.today() };
    const ups = this.addXP(pv.xp);
    return { ...pv, ups };
  }

  // daily battle quests (persist for the day; progress is per-battle)
  rollQuests() {
    const q = this.data.quests;
    if (q.day === this.today() && q.list.length) return;
    const pool = [...QUEST_POOL];
    const pick = [];
    let seed = [...this.today()].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    while (pick.length < 3 && pool.length) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      pick.push(pool.splice(seed % pool.length, 1)[0].id);
    }
    this.data.quests = { day: this.today(), list: pick.map(id => ({ id, done: false })) };
    this.save();
  }
  questDefs() { return this.data.quests.list.map(q => ({ ...QUEST_POOL.find(d => d.id === q.id), done: q.done })).filter(q => q.id); }
  questProgress(def, p, w) { return Math.min(def.goal, Math.floor(def.stat(p, w))); }
  completeQuest(id) {
    const q = this.data.quests.list.find(x => x.id === id);
    if (!q || q.done) return false;
    q.done = true; this.save(); return true;
  }

  // ------------------------------------------------------------------ end of match
  // Returns {lines:[{label,xp}], total, ups:[...], achievements:[...]}
  matchResult(world, human, info) {
    const p = human, s = p.stats, go = world.gameOver || { victory: false, how: 'surrender', time: world.time };
    const lines = [];
    const diffMul = { easy: 0.8, normal: 1, hard: 1.35, brutal: 1.75 }[info.difficulty] || 1;
    lines.push({ label: 'Battle fought', xp: 100 });
    if (go.victory) lines.push({ label: `Victory (${info.diffName})`, xp: Math.round(300 * diffMul) });
    const g = sumGather(p);
    lines.push({ label: `Resources gathered (${Math.round(g).toLocaleString()})`, xp: Math.round(Math.min(400, g / 40)) });
    if (s.kills) lines.push({ label: `Enemies defeated (${s.kills})`, xp: Math.min(400, s.kills * 4) });
    if (s.razed) lines.push({ label: `Buildings razed (${s.razed})`, xp: Math.min(300, s.razed * 15) });
    if (s.techs) lines.push({ label: `Technologies (${s.techs})`, xp: Math.min(250, s.techs * 10) });
    if (p.age) lines.push({ label: `Reached age ${['I', 'II', 'III', 'IV'][p.age]}`, xp: p.age * 60 });
    for (const q of info.questsDone || []) lines.push({ label: `Quest: ${q.text}`, xp: q.xp });
    for (const o of info.objectivesXP || []) lines.push(o);
    const total = lines.reduce((a, l) => a + l.xp, 0);
    // records
    const d = this.data;
    d.games++;
    if (go.victory) d.wins++; else d.losses++;
    d.totalKills += s.kills;
    d.firstMatchDone = true;
    // achievements
    const ach = [];
    const tryA = (cond, id) => { if (cond) { const a = this.unlock(id); if (a) ach.push(a); } };
    tryA(go.victory, 'firstWin');
    tryA(p.age >= 3, 'age4');
    tryA(go.victory && go.how === 'wonder', 'wonder');
    tryA(go.victory && go.how === 'shrines', 'shrines');
    tryA(s.maxArmy >= 50, 'army50');
    tryA(s.maxVill >= 60, 'vill60');
    tryA(s.kills >= 100, 'kills100');
    tryA(go.victory && go.time < 900, 'fast');
    tryA(go.victory && (info.difficulty === 'hard' || info.difficulty === 'brutal'), 'hard');
    tryA(go.victory && info.difficulty === 'brutal', 'brutal');
    tryA(g >= 10000, 'gather10k');
    tryA(s.trebLandmark, 'trebuchet');
    tryA(s.sheep >= 8, 'sheep');
    tryA(go.victory && s.tcLost === 0, 'nolosses');
    let stars = 0;
    if (info.campaign && go.victory) {
      stars = 1 + (go.time < 1500 ? 1 : 0) + (s.tcLost === 0 ? 1 : 0);
      this.setCampaignStars(info.campaign, stars);
      if (info.campaign === CAMPAIGN[CAMPAIGN.length - 1].id) tryA(true, 'campaign');
    }
    for (const a of [...(info.liveAch || []), ...ach]) lines.push({ label: `Achievement: ${a.name}`, xp: 150 });
    const total2 = lines.reduce((a, l) => a + l.xp, 0);
    const before = { level: d.level, xp: d.xp, need: xpForLevel(d.level) };
    const ups = this.addXP(total2);
    this.save();
    return { lines, total: total2, ups, achievements: ach, stars, before, base: total };
  }
}
