// Banners of the Realm: bootstrap, match lifecycle, main loop, event → FX/audio/UI wiring, layout & banner placement.
import { GameRenderer } from './render/renderer.js';
import { World } from './game/world.js';
import { FogOfWar } from './game/fog.js';
import { AIPlayer } from './game/ai.js';
import { CrazySDK, SDK_CONFIG } from './sdk.js';
import { AudioEngine } from './audio.js';
import { Progression } from './progression.js';
import { HUD } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { Minimap } from './ui/minimap.js';
import { Input } from './input.js';
import { iconURL } from './ui/icons.js';
import { applyTheme } from './ui/theme.js';
import { FACTIONS, DIFFICULTIES, PLAYER_COLORS, MAP_TYPES, BUILDINGS, TECHS, AGES, RES } from './game/defs.js';
import { lerp, fmtTime, clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const RES_COL = { food: '#ffb27a', wood: '#d9a066', gold: '#ffe066', stone: '#d8d8d0' };
const LORDS = ['Lord Edric the Grim', 'Baroness Ysolde', 'Earl Godwin Blackmere', 'Duke Aldric', 'Lady Morwen Ashby', 'Count Varric', 'Thane Osric', 'Margrave Helmar', 'Queen Rowena', 'Sir Bertram Vane'];

class Game {
  constructor() {
    this.state = 'loading';
    this.paused = false;
    this.adPause = false;
    this.sel = [];
    this.speed = 1;
    this.human = 0;
    this.world = null;
    this.ais = [];
    this.objectives = [];
    this.matchesStarted = 0;
    this.lastT = performance.now();
    this.chestT = -1e9;
  }

  setLoading(k, text) {
    const bar = $('load-bar'); if (bar) bar.style.width = (k * 100) + '%';
    const t = $('load-text'); if (t && text) t.textContent = text;
  }

  async boot() {
    this.setLoading(0.04, 'Unfurling the banners…');
    this.sdk = new CrazySDK();
    await this.sdk.init();
    this.sdk.loadingStart();
    this.prog = new Progression(this.sdk);
    this.prog.load();
    const s = this.prog.data.settings;
    this.quality = s.quality === 'auto' ? autoQuality() : s.quality;
    this.speed = s.speed || 1;
    await nextFrame();
    this.setLoading(0.12, 'Carving stone and timber…');
    await nextFrame();
    this.canvas = $('game');
    this.renderer = new GameRenderer(this.canvas, this.quality);
    this.renderer.setOverlay($('overlay'));
    this.setLoading(0.5, 'Raising the villages…');
    await nextFrame();
    applyTheme();
    this.audio = new AudioEngine();
    this.audio.setVolumes(s.sfx, s.music);
    this.audio.setMuted(!!s.muted);
    this.audio.setSdkMuted(this.sdk.muted);
    this.sdk.onMute(m => this.audio.setSdkMuted(m));
    this.touchUI = !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    this.hud = new HUD(this);
    this.screens = new Screens(this);
    this.minimap = new Minimap($('minimap'), this);
    this.input = new Input(this, this.canvas);
    window.addEventListener('resize', () => this.layout());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing' && !this.paused) this.openPause(); });
    this.state = 'playing';
    this.layout();
    // first battle starts immediately: gameplay first, menus only after leaving
    const first = !this.prog.data.firstMatchDone;
    const setup = first
      ? { faction: 'aldmoor', map: 'heartlands', difficulty: 'easy', enemies: 1, tutorial: true, seed: 20240 }
      : { ...this.prog.data.lastSetup };
    this.setLoading(0.62, 'Surveying the battlefield…');
    await nextFrame();
    this.buildMatch(setup);
    this.setLoading(0.8, 'Painting heraldry…');
    await nextFrame();
    this.prewarmIcons();
    this.setLoading(0.92, 'Sharpening blades…');
    await nextFrame();
    try { this.renderer.r.compile(this.renderer.scene, this.renderer.camera); } catch (e) { /* ignore */ }
    this.renderer.render(0.016, this.hud);
    this.setLoading(1, 'To battle!');
    await nextFrame();
    this.sdk.loadingStop();
    $('loading').classList.add('done');
    setTimeout(() => $('loading').remove(), 900);
    this.startGameplay();
    this.hud.notify(first ? 'Welcome, my liege. Your realm awaits your command.' : `${this.matchInfo.title}: the battle begins!`, 'good', null, { life: 6 });
    requestAnimationFrame(t => this.frame(t));
  }

  prewarmIcons() {
    const p = this.world.players[this.human];
    for (const k in BUILDINGS) this.renderer.renderIcon('building', k, p.color, 96);
    const units = new Set(['villager_m_none']);
    for (const k in BUILDINGS) for (const u of p.trainList(k)) if (u !== 'villager') units.add(u);
    for (const u of units) this.renderer.renderIcon('unit', u, p.color, 96);
  }

  // ------------------------------------------------------------------ match lifecycle
  async newMatch(setup, opts = {}) {
    this.screens.hide();
    if (this.matchesStarted > 0 && !opts.skipAd) {
      this.adPause = true;
      await this.sdk.requestAd('midgame', { before: () => this.audio.pauseAll(true), after: () => this.audio.pauseAll(false) });
      this.audio.pauseAll(false);
      this.adPause = false;
    }
    $('transition').classList.add('show');
    $('transition-text').textContent = setup.campaignName ? `Marching on ${setup.campaignName}…` : `Preparing ${MAP_TYPES[setup.map].name}…`;
    await nextFrame(); await nextFrame();
    this.state = 'playing';
    this.buildMatch(setup);
    this.prewarmIcons();
    this.layout();
    await nextFrame();
    $('transition').classList.remove('show');
    this.startGameplay();
    this.hud.notify(`${this.matchInfo.title}: the battle begins!`, 'good', null, { life: 5 });
  }
  restartMatch() { this.paused = false; this.newMatch(this.currentSetup, { skipAd: true }); }

  buildMatch(setup) {
    this.currentSetup = setup;
    const nEn = setup.enemies || 1;
    const seed = setup.seed || ((Math.random() * 1e9) | 0);
    const fkeys = Object.keys(FACTIONS);
    const lords = [...LORDS].sort(() => Math.random() - 0.5);
    const players = [{ name: 'You', color: PLAYER_COLORS[0].hex, team: 0, isHuman: true, faction: setup.faction }];
    for (let i = 0; i < nEn; i++) players.push({ name: lords[i], color: PLAYER_COLORS[i + 1].hex, team: i + 1, faction: fkeys[(seed + i * 3 + 1) % fkeys.length], difficulty: setup.difficulty });
    const mapSize = nEn === 1 ? 150 : nEn === 2 ? 172 : 192;
    this.sel = [];
    if (this.input) { this.input.cancelModes(); this.input.groups = {}; this.input.box = null; }
    const world = new World({ seed, mapSize, mapType: setup.map, players, enemyAge: setup.enemyAge || 0 });
    world.init();
    this.world = world;
    this.fog = new FogOfWar(world, 0);
    this.fog.compute();
    this.ais = [];
    for (let i = 1; i <= nEn; i++) this.ais.push(new AIPlayer(world, i, setup.tutorial ? { attackDelay: 840 } : {}));
    this.renderer.setWorld(world, this.fog, this.human);
    this.minimap.setWorld(world, this.fog);
    this.wire(world);
    this.matchInfo = {
      title: setup.campaignName || `${MAP_TYPES[setup.map].name}`,
      difficulty: setup.difficulty, diffName: DIFFICULTIES[setup.difficulty].name,
      campaign: setup.campaign || null, tutorial: !!setup.tutorial,
    };
    this.liveAch = [];
    this.objXP = [];
    this.trainedVill = 0;
    this.lastAlert = null;
    this.alertT = {};
    this.chestT = -1e9;
    this.popWarnT = 0;
    this.setupObjectives(setup);
    this.hud.bindWorld();
    const tc = world.buildings.find(b => b.owner === this.human);
    this.renderer.cam.dist = this.renderer.cam.tdist = 38;
    this.renderer.centerOn(tc.x, tc.z + 1);
    this.matchesStarted++;
  }
  startGameplay() {
    this.state = 'playing';
    this.paused = false;
    this.layout();
    this.sdk.gameplayStart();
  }

  endMatch() {
    if (this.state === 'ended') return;
    this.state = 'ended';
    this.paused = false;
    this.input.cancelModes();
    this.sdk.gameplayStop();
    const p = this.world.players[this.human];
    const go = this.world.gameOver;
    if (go && go.victory) this.sdk.happytime();
    // quests completed this match
    const questsDone = [];
    if (!this.matchInfo.tutorial) for (const q of this.prog.questDefs()) if (!q.done && this.prog.questProgress(q, p, this.world) >= q.goal) { this.prog.completeQuest(q.id); questsDone.push(q); }
    for (const q of this.objectives) if (q.questDone && !questsDone.includes(q.def)) questsDone.push(q.def);
    const res = this.prog.matchResult(this.world, p, { ...this.matchInfo, questsDone, objectivesXP: this.objXP, liveAch: this.liveAch });
    this.layout();
    this.screens.show('chronicle', res);
  }
  afterChronicle(what) {
    if (what === 'again') this.newMatch(this.currentSetup);
    else { this.state = 'menu'; this.screens.show('main'); }
  }
  surrender() {
    this.paused = false;
    this.screens.hide();
    if (this.world && !this.world.gameOver) {
      const enemyTeam = this.world.players.find(p => !p.isHuman && !p.defeated);
      this.world.endGame(enemyTeam ? enemyTeam.team : 1, 'surrender');
    } else this.endMatch();
  }
  openPause() {
    if (this.state !== 'playing' || this.paused) return;
    this.paused = true;
    this.input.cancelModes();
    this.sdk.gameplayStop();
    this.screens.show('pause');
  }
  closePause() {
    if (!this.paused) return;
    this.paused = false;
    this.screens.hide();
    this.sdk.gameplayStart();
  }
  onScreenChange() { this.layout(); }

  cycleSpeed() {
    const sp = [0.75, 1, 1.5, 2];
    this.speed = sp[(sp.indexOf(this.speed) + 1) % sp.length];
    this.audio.play('click');
    this.hud.notify(`Game speed ${this.speed}×`, 'info');
  }
  toggleMute() {
    this.audio.init();
    this.audio.setMuted(!this.audio.muted);
    this.prog.data.settings.muted = this.audio.muted;
    this.prog.save();
  }
  applySettings() {
    const s = this.prog.data.settings;
    this.audio.setVolumes(s.sfx, s.music);
    this.speed = this.state === 'playing' ? this.speed : s.speed;
    const q = s.quality === 'auto' ? autoQuality() : s.quality;
    if (q !== this.quality) {
      this.quality = q;
      const R = this.renderer;
      R.quality = q; // grass density etc. for the next match
      R.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1));
      const sh = q !== 'low';
      if (R.r.shadowMap.enabled !== sh) {
        R.r.shadowMap.enabled = sh; R.sun.castShadow = sh;
        R.scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
      }
      this.layout();
    }
  }
  levelUpFx(u) {
    this.audio.play('levelup');
    this.hud.notify(`Level ${u.level} reached!${u.unlocks.length ? ' Unlocked: ' + u.unlocks.map(x => x.name).join(', ') : ''}`, 'good', null, { life: 6 });
  }

  // war chest: rewarded ad for resources (cooldown)
  chestReady() { return this.world && this.world.time - this.chestT >= 300; }
  async warChest() {
    this.audio.init();
    if (!this.world || this.state !== 'playing') return;
    if (!this.chestReady()) { this.hud.notify(`The War Chest refills in ${fmtTime(300 - (this.world.time - this.chestT))}`, 'info'); return; }
    this.adPause = true;
    const ok = await this.sdk.requestAd('rewarded', { before: () => this.audio.pauseAll(true), after: () => this.audio.pauseAll(false) });
    this.audio.pauseAll(false);
    this.adPause = false;
    if (!ok) { this.hud.notify('No reward available right now. Try again later.', 'info'); return; }
    const p = this.world.players[this.human];
    for (const r of RES) p.res[r] += 250;
    this.chestT = this.world.time;
    this.audio.play('coin'); this.audio.play('fanfare');
    this.hud.notify('The War Chest is opened: +250 of every resource!', 'good');
    const tc = this.world.buildings.find(b => b.alive && b.owner === this.human && b.type === 'townCenter');
    if (tc) this.renderer.particles.levelUp(tc.x, this.world.map.groundAt(tc.x, tc.z) + 1, tc.z, [1, 0.85, 0.3]);
  }

  // ------------------------------------------------------------------ objectives
  setupObjectives(setup) {
    const W = this.world, me = this.human;
    const has = (type) => W.buildings.some(b => b.alive && b.built && b.owner === me && b.type === type);
    if (setup.tutorial) {
      this.objTitle = 'Founding of the Realm';
      this.objectives = [
        { text: 'Gather 100 food', hint: 'Drag a box around villagers, then right-click the berry bushes or sheep near your Town Center.', thint: 'Long-press and drag a box around your villagers, then tap the berry bushes or sheep near your Town Center.', check: p => p.stats.gathered.food >= 100, prog: p => `${Math.min(100, Math.floor(p.stats.gathered.food))}/100`, xp: 40 },
        { text: 'Build a House', hint: 'Select a villager and press Q (House), then click to place it. Houses raise your population limit.', thint: 'Select a villager, tap the House button, then tap the ground to place it. Houses raise your population limit.', check: () => has('house'), xp: 40 },
        { text: 'Train 5 more Villagers', hint: 'Select the Town Center (press H) and press Q. Shift+Q queues five at once.', thint: 'Tap your Town Center (or the crest in the top bar), then tap the Villager button.', check: () => this.trainedVill >= 5, prog: () => `${Math.min(5, this.trainedVill)}/5`, xp: 50 },
        { text: 'Build a Lumber Camp by a forest', hint: 'Villager → E. Place it right next to trees so wood carriers walk less.', thint: 'Select a villager and tap Lumber Camp. Place it right next to trees so wood carriers walk less.', check: () => has('lumberCamp'), xp: 40 },
        { text: 'Build a Barracks', hint: 'Villager → A. The Barracks trains Spearmen and Men-at-Arms.', thint: 'Select a villager and tap Barracks. The Barracks trains Spearmen and Men-at-Arms.', check: () => has('barracks'), xp: 50 },
        { text: 'Advance to the Age of Banners', hint: 'Select the Town Center and press A. You need 400 food and 150 gold: build a Mining Camp at a gold vein.', thint: 'Tap your Town Center, then the Advance: Age of Banners button. You need 400 food and 150 gold: build a Mining Camp at a gold vein.', check: p => p.age >= 1, xp: 100 },
        { text: 'Raise an army of 12 soldiers', hint: 'Train soldiers from the Barracks and Archery Range. Mix unit types to counter the enemy.', check: p => (p._army || 0) >= 12, prog: p => `${Math.min(12, p._army || 0)}/12`, xp: 80 },
        { text: 'Destroy the enemy Town Center', hint: 'Find the enemy with your Scout, then attack. Rams make short work of buildings!', check: () => W.gameOver && W.gameOver.victory, xp: 0 },
      ];
    } else {
      this.objTitle = 'Battle Objectives';
      this.objectives = [{ text: 'Destroy every enemy Landmark', hint: 'Alternatively build a Wonder, or hold all Sacred Shrines for 4 minutes.', check: () => W.gameOver && W.gameOver.victory, xp: 0 }];
      for (const q of this.prog.questDefs()) {
        if (q.done) continue;
        this.objectives.push({ text: q.text, def: q, isQuest: true, check: p => this.prog.questProgress(q, p, W) >= q.goal, prog: p => `${this.prog.questProgress(q, p, W)}/${q.goal}`, xp: q.xp });
      }
    }
    this.objT = 0;
    this.objCollapsed = this.compactScreen;
  }
  checkObjectives(dt) {
    this.objT -= dt;
    if (this.objT > 0) return;
    this.objT = 0.5;
    const W = this.world, p = W.players[this.human];
    for (const o of this.objectives) {
      if (o.done) continue;
      if (o.prog) o.progress = o.prog(p);
      if (o.check(p)) {
        o.done = true; o.progress = '';
        if (o.isQuest) { this.prog.completeQuest(o.def.id); o.questDone = true; }
        else if (o.xp) this.objXP.push({ label: `Objective: ${o.text}`, xp: o.xp });
        if (o.xp) { this.hud.xpToast(o.text, o.xp); this.audio.play('levelup'); }
      }
    }
    // live achievements
    const tryA = (cond, id) => { if (cond) { const a = this.prog.unlock(id); if (a) { this.liveAch.push(a); this.hud.achievementToast(a); } } };
    const g = p.stats.gathered;
    tryA(p.age >= 3, 'age4');
    tryA((p._army || 0) >= 50, 'army50');
    tryA((p._vill || 0) >= 60, 'vill60');
    tryA(p.stats.kills >= 100, 'kills100');
    tryA(g.food + g.wood + g.gold + g.stone >= 10000, 'gather10k');
    tryA(p.stats.sheep >= 8, 'sheep');
    // housing warning
    this.popWarnT -= 0.5;
    if (this.popWarnT <= 0 && W.buildings.some(b => b.alive && b.owner === this.human && b.blockedPop)) {
      this.popWarnT = 25;
      this.hud.notify('Population limit reached: build Houses!', 'warn', 'house');
    }
  }

  // ------------------------------------------------------------------ world events → audio / fx / ui
  wire(W) {
    const R = this.renderer, A = this.audio, P = R.particles, me = this.human, fog = this.fog, hud = this.hud;
    const vis = (x, z) => fog.isVisible(x, z);
    const gy = (x, z) => W.map.groundAt(x, z);
    W.on('gatherHit', (u, sub) => {
      if (!vis(u.x, u.z)) return;
      const t = u.order.target;
      const tx = t ? t.x : u.x, tz = t ? t.z : u.z;
      const hx = lerp(u.x, tx, 0.55), hz = lerp(u.z, tz, 0.55), y = gy(u.x, u.z);
      if (sub === 'wood') { A.play('chop', u.x, u.z, 0.55); P.chips(hx, y + 0.8, hz, [0.66, 0.48, 0.28], 3); if (Math.random() < 0.2) P.leaves(tx, y + 2.4, tz, 2); }
      else if (sub === 'gold' || sub === 'stone') { A.play('mine', u.x, u.z, 0.45); P.sparks(hx, y + 0.5, hz, 3, sub === 'gold' ? [1, 0.85, 0.3] : [1, 0.95, 0.85]); P.chips(hx, y + 0.5, hz, sub === 'gold' ? [0.85, 0.68, 0.2] : [0.6, 0.6, 0.57], 2); }
      else if (sub === 'farm' || sub === 'berry') { A.play('forage', u.x, u.z, 0.5); if (sub === 'farm' && Math.random() < 0.5) P.chips(u.x, y + 0.3, u.z, [0.85, 0.72, 0.35], 2); }
      else { A.play('forage', u.x, u.z, 0.4); }
    });
    W.on('buildHit', u => {
      if (!vis(u.x, u.z)) return;
      A.play('hammer', u.x, u.z, 0.5);
      const t = u.order.target;
      if (t && Math.random() < 0.5) P.dust(lerp(u.x, t.x, 0.4), gy(u.x, u.z), lerp(u.z, t.z, 0.4), 1, [0.7, 0.62, 0.48], 0.4, 0.4);
    });
    W.on('dropoff', (u, type, amt) => {
      if (u.owner !== me) return;
      R.floatText(u.x, gy(u.x, u.z) + 1.9, u.z, `+${Math.round(amt)}`, RES_COL[type] || '#fff');
      if (type === 'gold') A.play('coin', u.x, u.z, 0.25); else A.play('drop', u.x, u.z, 0.35);
    });
    W.on('meleeHit', (a, t, dmg) => {
      if (!vis(t.x, t.z)) return;
      const y = gy(t.x, t.z) + (t.kind === 'building' ? 1.2 : 0.85);
      if (t.kind === 'building' || a.isSiege) { A.play('thud', t.x, t.z, 0.7); P.dust(t.x + (a.x - t.x) * 0.3, y - 0.6, t.z + (a.z - t.z) * 0.3, 2, [0.55, 0.5, 0.44], 0.6, 0.6); }
      else {
        const armored = t.def.armor && t.def.armor.melee >= 2;
        A.play(armored || Math.random() < 0.6 ? 'sword' : 'thud', t.x, t.z, 0.55);
        P.sparks(t.x, y, t.z, armored ? 4 : 2);
        if (!armored && !t.isSiege) P.blood(t.x, y, t.z);
      }
      if (a.owner === me || t.owner === me) A.battle();
    });
    W.on('projectileFired', (src, type) => {
      if (!vis(src.x, src.z)) return;
      A.play(type === 'stone' || type === 'boulder' ? 'catapult' : 'bow', src.x, src.z, 0.45);
    });
    W.on('impact', (p, hit) => {
      if (!vis(p.x, p.z)) return;
      const y = gy(p.x, p.z);
      if (p.type === 'stone' || p.type === 'boulder') {
        A.play('crash', p.x, p.z, 0.75);
        P.dust(p.x, y, p.z, p.type === 'boulder' ? 14 : 9, [0.55, 0.5, 0.42], p.type === 'boulder' ? 2.4 : 1.6, 1.1);
        P.chips(p.x, y + 0.3, p.z, [0.52, 0.5, 0.46], 7);
        const d = Math.hypot(p.x - R.cam.x, p.z - R.cam.z);
        if (d < 30) R.addShake(p.type === 'boulder' ? 0.5 : 0.25);
      } else if (hit) A.play('arrowHit', p.x, p.z, 0.35);
      else if (W.map.heightAt(p.x, p.z) < -0.1) P.splash(p.x, p.z);
    });
    W.on('unitDied', u => {
      if (!vis(u.x, u.z)) return;
      if (!u.isAnimal || u.def.hostile) A.play('death', u.x, u.z, 0.45);
      P.dust(u.x, gy(u.x, u.z), u.z, 3, [0.6, 0.55, 0.45], 0.6, 0.5);
    });
    W.on('buildingDestroyed', b => {
      A.play('collapse', b.x, b.z, 1);
      if (b.owner === me) { hud.notify(`Your ${b.def.name} has been destroyed!`, 'danger', b.type); this.minimap.ping(b.x, b.z); }
      else if (b.def.landmark && fog.isExplored(b.x, b.z)) { hud.notify(`Enemy ${b.def.name} destroyed!`, 'good'); A.play('fanfare'); }
    });
    W.on('buildingComplete', b => {
      if (b.owner !== me) return;
      A.play('built', b.x, b.z, 0.9);
      if (b.type !== 'house' && b.type !== 'farm') hud.notify(`${b.def.name} completed`, 'good', b.type);
      P.dust(b.x, gy(b.x, b.z) + 0.2, b.z, 8, [0.7, 0.64, 0.5], b.size * 0.6, 0.9);
    });
    W.on('unitTrained', (u, b) => {
      if (u.owner !== me) return;
      if (u.isVillager) this.trainedVill++;
      if (A.throttle('trained', 400)) A.play('trained', b.x, b.z, 0.6);
    });
    W.on('researchComplete', (p, key) => {
      if (p.id !== me || TECHS[key].ageUp !== undefined) return;
      A.play('research');
      hud.notify(`${TECHS[key].name} researched`, 'good', iconURL(TECHS[key].icon, 64));
    });
    W.on('ageUp', p => {
      if (p.id === me) {
        A.play('fanfare');
        hud.announceAge(p.age);
        for (const b of W.buildings) if (b.alive && b.owner === me && b.type === 'townCenter') P.levelUp(b.x, gy(b.x, b.z) + 0.5, b.z, [1, 0.85, 0.35]);
        R.addShake(0.15);
      } else hud.notify(`${p.name} has reached the ${AGES[p.age].name}`, 'warn');
    });
    W.on('underAttack', (e, src) => {
      if (e.owner !== me || !src || src.owner === undefined) return;
      const key = e.kind === 'building' ? 'b' : e.isVillager ? 'v' : 'm';
      const now = W.time;
      this.lastAlert = { x: e.x, z: e.z };
      if (this.alertT[key] && now - this.alertT[key] < 15) return;
      this.alertT[key] = now;
      this.minimap.ping(e.x, e.z);
      A.play('horn');
      A.battle();
      const msg = e.kind === 'building' ? `Your ${e.def.name} is under attack!` : e.isVillager ? 'Your villagers are under attack!' : 'Your army is engaged in battle!';
      hud.notify(msg + ' <small>(Space)</small>', 'danger', null, { onClick: () => R.centerOn(e.x, e.z) });
    });
    W.on('shrineCaptured', (s, prev) => {
      const p = W.players[s.owner];
      if (s.owner === me) { A.play('capture'); hud.notify('You captured a Sacred Shrine!', 'good', iconURL('shrine', 64)); }
      else if (prev === me) { A.play('horn'); hud.notify(`${p.name} seized one of your Shrines!`, 'danger', iconURL('shrine', 64)); this.minimap.ping(s.x, s.z); }
      else hud.notify(`${p.name} captured a Sacred Shrine`, 'warn', iconURL('shrine', 64));
      P.levelUp(s.x, gy(s.x, s.z) + 0.3, s.z, hexToArr(p.color));
    });
    W.on('sheepCaptured', s => { if (s.owner === me) A.play('sheep', s.x, s.z, 0.8); });
    W.on('bell', (p, on) => {
      if (p.id !== me) return;
      A.play('bell');
      hud.notify(on ? 'The Town Bell rings! Villagers take shelter.' : 'All clear! Villagers return to work.', on ? 'warn' : 'good');
    });
    W.on('playerDefeated', p => {
      if (p.id === me) return;
      hud.notify(`${p.name} has been defeated!`, 'good', null, { life: 6 });
      A.play('fanfare');
    });
    W.on('gameOver', go => {
      A.play(go.victory ? 'victory' : 'defeat');
      if (go.how !== 'surrender') hud.notify(go.victory ? 'VICTORY! The realm is yours.' : 'DEFEAT. Your banners have fallen.', go.victory ? 'good' : 'danger', null, { life: 6 });
      setTimeout(() => this.endMatch(), go.how === 'surrender' ? 400 : 3800);
    });
    W.on('aiAttack', (p, target) => { if (target && target.owner === me) A.battle(); });
  }

  // ------------------------------------------------------------------ main loop
  frame(t) {
    requestAnimationFrame(tt => this.frame(tt));
    let dt = (t - this.lastT) / 1000;
    this.lastT = t;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.1);
    const R = this.renderer, W = this.world;
    const simOn = this.state === 'playing' && !this.paused && !this.adPause;
    if (W && simOn) {
      const simDt = dt * this.speed;
      const steps = Math.max(1, Math.ceil(simDt / 0.05));
      for (let i = 0; i < steps; i++) {
        W.update(simDt / steps);
        for (const ai of this.ais) ai.update(simDt / steps);
      }
      this.fog.update(simDt);
      this.input.update(dt);
      this.checkObjectives(dt);
    } else if (W && this.state !== 'playing') {
      // cinematic drift behind menus
      R.cam.x += dt * 1.6; R.cam.tdist = 52;
      if (R.cam.x > W.map.size - 20) R.cam.x = 20;
      if (!W.gameOver) { W.update(dt * 0.5); for (const ai of this.ais) ai.update(dt * 0.5); this.fog.update(dt); }
      if (this.fog.enabled) { this.fog.revealAll = true; }
    }
    if (W && this.state === 'playing') this.fog.revealAll = false;
    const renderDt = simOn ? dt * Math.min(this.speed, 1.5) : (this.paused || this.adPause ? 0 : dt);
    R.render(renderDt, this.hud);
    if (W && this.state === 'playing') {
      this.minimap.draw(dt);
      this.hud.update(dt);
    }
    this.hud.updateAlerts(dt);
    this.audio.listener.x = R.cam.x; this.audio.listener.z = R.cam.z; this.audio.listener.d = R.cam.dist;
  }

  // ------------------------------------------------------------------ layout & banner
  // Three in-match layouts: desktop (bottom HUD bar), portrait phone (two-row top bar, stacked bottom HUD)
  // and landscape phone (compact top bar, command panel on the right, banner strip under the view).
  // Every overlay is placed inside the view rectangle through the CSS variables set here.
  setTouchUI() {
    this.touchUI = true;
    document.body.classList.add('touch-ui');
    if (this.hud) { this.hud.selSig = ''; if (this.world) this.hud.renderObjectives(true); }
  }
  get compactScreen() { const W = window.innerWidth, H = window.innerHeight; return (H > W && W < 600) || (W >= H && H < 540); }
  layout() {
    const W = window.innerWidth, H = window.innerHeight;
    const menuMode = this.state !== 'playing';
    const root = document.documentElement, body = document.body;
    const hud = $('hud'), slot = $('banner-slot');
    const bannerOn = SDK_CONFIG.SHOW_BANNER_DURING_GAMEPLAY;
    const form = H > W && W < 1000 ? 'portrait' : W >= H && H < 540 ? 'landscape' : 'desktop';
    const pick = (maxW) => (maxW >= 736 ? [728, 90] : maxW >= 476 ? [468, 60] : maxW >= 328 ? [320, 50] : null);
    const L = { form: menuMode ? 'menu' : form, W, H, top: 46, right: 0, bottom: 0, side: 0, sel: 0, btn: 52, mm: 176, hud: 0, banner: null, mode: 'none' };
    if (menuMode) {
      L.top = 0;
      L.banner = pick(H >= 480 ? W - 16 : H >= 400 ? Math.min(W - 16, 476) : Math.min(W - 16, 328));
      L.hud = L.bottom = L.banner ? L.banner[1] + 18 : 0;
      L.mode = 'menu';
    } else if (form === 'portrait') {
      L.top = W < 600 ? 80 : 46;
      L.btn = clamp(Math.floor((W - 56) / 8), 34, 60);
      const gridH = L.btn * 3 + 8;
      L.mm = gridH - 8;
      L.sel = 66;
      let hudH = 8 + L.sel + 6 + gridH + 8;
      const b = bannerOn ? pick(W - 16) : null;
      if (b && H - L.top - (hudH + b[1] + 14) >= 300) { L.banner = b; hudH += b[1] + 14; L.mode = 'row'; }
      L.hud = L.bottom = hudH;
    } else if (form === 'landscape') {
      L.top = 40;
      const ph = H - L.top;
      L.sel = ph >= 320 ? 62 : 54;
      L.btn = clamp(Math.floor((ph - L.sel - 134) / 3), 34, 48);
      const gridH = L.btn * 3 + 8;
      L.side = L.btn * 5 + 16 + 18;
      L.mm = Math.max(60, Math.min(L.side - 26, ph - 8 - L.sel - 6 - gridH - 6 - 8 - 8));
      L.right = L.side;
      const vw = W - L.side;
      if (bannerOn) for (const c of [[728, 90], [468, 60], [320, 50]]) {
        if (c[0] + 16 <= vw && ph - (c[1] + 12) >= (c[1] > 50 ? 330 : 236)) { L.banner = c; break; }
      }
      if (L.banner) { L.bottom = L.banner[1] + 12; L.mode = 'strip'; }
      L.hud = ph;
    } else {
      let hudH = H < 560 ? 148 : H < 760 ? 172 : 194;
      L.btn = clamp(Math.floor((hudH - 30) / 3), 36, 56);
      L.mm = hudH - 22;
      const cmdW = L.btn * 5 + 4 * 4 + 28, mmW = L.mm + 22;
      const centerW = W - cmdW - mmW - 24;
      L.selW = centerW;
      if (bannerOn) {
        if (centerW >= 728 + 330) { L.banner = [728, 90]; L.mode = 'side'; }
        else if (centerW >= 740 && hudH - 90 >= 76) { L.banner = [728, 90]; L.mode = 'stack'; }
        else if (centerW >= 468 + 300) { L.banner = [468, 60]; L.mode = 'side'; }
        else if (centerW >= 480) { L.banner = [468, 60]; L.mode = 'stack'; }
        else if (centerW >= 330) { L.banner = [320, 50]; L.mode = 'stack'; }
        else if (H >= 800) { const b = pick(W - 20); if (b) { L.banner = b; L.mode = 'row'; hudH += b[1] + 16; } }
      }
      if (L.mode === 'side') L.selW -= L.banner[0] + 16;
      L.hud = L.bottom = hudH;
    }
    this.lay = L;
    const viewW = W - L.right, viewH = Math.max(100, H - L.bottom);
    const px = (k, v) => root.style.setProperty(k, Math.round(v) + 'px');
    px('--top-h', L.top); px('--hud-h', L.hud); px('--view-r', L.right); px('--view-b', L.bottom);
    px('--view-w', viewW); px('--view-h', viewH); px('--side-w', L.side); px('--sel-h', L.sel);
    px('--btn', L.btn); px('--mm', L.mm);
    px('--slot-w', L.banner ? L.banner[0] + 8 : 0); px('--slot-h', L.banner ? L.banner[1] + 8 : 0);
    for (const f of ['desktop', 'portrait', 'landscape', 'menu']) body.classList.toggle('lay-' + f, L.form === f);
    const phone = (form === 'portrait' && W < 600) || form === 'landscape';
    body.classList.toggle('compact', !menuMode && phone);
    body.classList.toggle('tb-two', !menuMode && form === 'portrait' && W < 600);
    body.classList.toggle('sel-compact', !menuMode && (form !== 'desktop' || L.selW < 440));
    body.classList.toggle('in-menu', menuMode);
    body.classList.toggle('paused', !!this.paused);
    body.classList.toggle('touch-ui', !!this.touchUI);
    hud.className = 'hud ' + (menuMode ? 'menu-mode' : 'game-mode') + ' banner-' + (L.banner ? L.mode : 'none');
    hud.style.display = L.hud ? '' : 'none';
    for (const id of ['game', 'overlay']) { const c = $(id); c.style.width = viewW + 'px'; c.style.height = viewH + 'px'; }
    if (this.renderer) { this.renderer.resize(viewW, viewH); this.renderer.topInset = L.top; }
    const mm = $('minimap'), dpr = Math.min(2, window.devicePixelRatio || 1);
    mm.width = mm.height = Math.round(L.mm * dpr);
    mm.style.width = mm.style.height = L.mm + 'px';
    if (L.banner) {
      const [bw, bh] = L.banner;
      slot.style.width = (bw + 8) + 'px'; slot.style.height = (bh + 8) + 'px';
      slot.style.display = '';
      if (this.sdk) this.sdk.showBanner(slot, bw, bh);
    } else {
      slot.style.display = 'none';
      if (this.sdk) this.sdk.hideBanner();
    }
    if (this.hud) { this.hud.fitTopbar(); this.hud.positionOverlays(); }
  }
}

function autoQuality() {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse) return 'low';
  if (cores <= 4) return 'medium';
  return 'high';
}
function hexToArr(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }

const game = new Game();
window.__game = game;
window.__debug = { AIPlayer };
game.boot().catch(e => {
  console.error(e);
  const t = document.getElementById('load-text');
  if (t) t.textContent = 'Failed to start: ' + e.message;
});
