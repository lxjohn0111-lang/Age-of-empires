// Full-screen menus: main menu, quick battle, conquest map, factions, achievements, settings, pause and the end-of-battle Chronicle.
import { FACTIONS, MAP_TYPES, DIFFICULTIES, CAMPAIGN, ACHIEVEMENTS, UNITS, PLAYER_COLORS, rankFor, xpForLevel } from '../game/defs.js';
import { crestURL, iconURL } from './icons.js';
import { fmtTime, Noise2D } from '../util.js';

const $ = (id) => document.getElementById(id);
const AGE_NUM = ['I', 'II', 'III', 'IV'];

export class Screens {
  constructor(game) {
    this.g = game;
    this.root = $('screens');
    this.current = null;
    this.setup = null;
  }
  get prog() { return this.g.prog; }

  show(name, ...args) {
    const keepScroll = this.current === name ? this.root.scrollTop : 0;
    this.current = name;
    this.root.className = 'screens show ' + name;
    this.root.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'screen-inner';
    this.root.appendChild(el);
    this.g.onScreenChange(name);
    this['s_' + name](el, ...args);
    this.root.scrollTop = keepScroll;
  }
  hide() { this.current = null; this.root.className = 'screens'; this.root.innerHTML = ''; this.g.onScreenChange(null); }
  click() { this.g.audio.init(); this.g.audio.play('click'); }
  bind(el, sel, fn) { el.querySelectorAll(sel).forEach(b => b.addEventListener('click', e => { this.click(); fn(b, e); })); }

  profileCard() {
    const d = this.prog.data, need = xpForLevel(d.level);
    const p = this.g.world ? this.g.world.players[this.g.human] : null;
    return `<div class="profile">
      <img class="pf-crest" src="${crestURL('crown', PLAYER_COLORS[0].hex, 96)}">
      <div class="pf-info"><div class="pf-rank">${rankFor(d.level)}</div><div class="pf-lvl">Level ${d.level}</div>
      <div class="xpbar"><i style="width:${(d.xp / need) * 100}%"></i><span>${d.xp} / ${need} XP</span></div>
      <div class="pf-rec">${d.wins} victories · ${d.games} battles · ${this.prog.totalStars()}★ conquest</div></div></div>`;
  }

  // ------------------------------------------------------------------ main menu
  s_main(el) {
    const pr = this.prog, daily = pr.dailyAvailable() ? pr.dailyPreview() : null;
    const quests = pr.questDefs();
    el.innerHTML = `
      <div class="mm-grid">
        <div class="mm-left">
          <div class="logo"><img src="${crestURL('lion', '#8a1f1a', 128)}"><div><h1>Banners<br><small>of the</small> Realm</h1><div class="logo-sub">A Medieval Strategy Saga</div></div></div>
          <div class="mm-buttons">
            <button class="big gold" id="m-quick">⚔ Quick Battle</button>
            <button class="big" id="m-camp">🗺 Conquest of Valdoria <small>${pr.totalStars()}/${CAMPAIGN.length * 3}★</small></button>
            <button id="m-fac">Factions</button>
            <button id="m-ach">Achievements <small>${Object.keys(pr.data.achievements).length}/${ACHIEVEMENTS.length}</small></button>
            <button id="m-set">Settings</button>
            <button id="m-help">How to Play</button>
          </div>
        </div>
        <div class="mm-right">
          ${this.profileCard()}
          ${daily ? `<div class="card daily"><div class="card-h">Royal Tithe <small>Day ${daily.streak} streak</small></div><div class="daily-row">${[1, 2, 3, 4, 5, 6, 7].map(i => `<i class="${i < daily.streak ? 'got' : i === daily.streak ? 'today' : ''}">${i}</i>`).join('')}</div><button class="gold" id="m-daily">Claim +${daily.xp} XP</button></div>` : `<div class="card daily done"><div class="card-h">Royal Tithe</div><div class="muted">Claimed today. Return tomorrow to grow your streak!</div></div>`}
          <div class="card quests"><div class="card-h">Daily Battle Quests</div>${quests.map(q => `<div class="quest ${q.done ? 'done' : ''}"><i></i><span>${q.text}</span><em>+${q.xp} XP</em></div>`).join('')}<div class="muted small">Complete during any battle.</div></div>
        </div>
      </div>`;
    this.bind(el, '#m-quick', () => this.show('quick'));
    this.bind(el, '#m-camp', () => this.show('campaign'));
    this.bind(el, '#m-fac', () => this.show('factions'));
    this.bind(el, '#m-ach', () => this.show('achievements'));
    this.bind(el, '#m-set', () => this.show('settings', 'main'));
    this.bind(el, '#m-help', () => this.show('help', 'main'));
    this.bind(el, '#m-daily', () => {
      const r = pr.claimDaily();
      if (r) { this.g.audio.play('levelup'); this.g.hud.xpToast(`Royal Tithe · day ${r.streak}`, r.xp); for (const u of r.ups) this.g.levelUpFx(u); }
      this.show('main');
    });
  }

  // ------------------------------------------------------------------ quick battle
  s_quick(el) {
    const pr = this.prog;
    const s = this.setup || (this.setup = { ...pr.data.lastSetup });
    if (!pr.factionUnlocked(s.faction)) s.faction = 'aldmoor';
    if (!pr.mapUnlocked(s.map)) s.map = 'heartlands';
    if (!pr.difficultyUnlocked(s.difficulty)) s.difficulty = 'normal';
    el.innerHTML = `
      <div class="hdr"><button class="back" id="q-back">‹ Back</button><h2>Quick Battle</h2></div>
      <div class="qb">
        <div class="qb-sec"><h3>Choose your Faction</h3><div class="fac-row">${Object.entries(FACTIONS).map(([k, f]) => {
          const lock = !pr.factionUnlocked(k);
          return `<button class="fac ${s.faction === k ? 'sel' : ''} ${lock ? 'locked' : ''}" data-k="${k}"><img src="${crestURL(f.sigil, f.colors[0], 96)}"><b>${f.name}</b><small>${lock ? `🔒 Level ${f.unlock}` : f.motto}</small></button>`;
        }).join('')}</div>
        <div class="fac-bonus">${FACTIONS[s.faction].bonus.map(b => `<span>◆ ${b}</span>`).join('')}</div></div>
        <div class="qb-sec"><h3>Battlefield</h3><div class="opt-row">${Object.entries(MAP_TYPES).map(([k, m]) => {
          const lock = !pr.mapUnlocked(k);
          return `<button class="opt ${s.map === k ? 'sel' : ''} ${lock ? 'locked' : ''}" data-map="${k}"><b>${m.name}</b><small>${lock ? `🔒 Level ${m.unlock}` : m.desc}</small></button>`;
        }).join('')}</div></div>
        <div class="qb-sec two">
          <div><h3>Opponent Strength</h3><div class="opt-row">${Object.entries(DIFFICULTIES).map(([k, d]) => {
            const lock = !pr.difficultyUnlocked(k);
            return `<button class="opt small ${s.difficulty === k ? 'sel' : ''} ${lock ? 'locked' : ''}" data-diff="${k}"><b>${d.name}</b><small>${lock ? `🔒 Level ${k === 'hard' ? 3 : 6}` : { easy: 'Relaxed', normal: 'Balanced', hard: 'Aggressive', brutal: 'Merciless' }[k]}</small></button>`;
          }).join('')}</div></div>
          <div><h3>Enemy Lords</h3><div class="opt-row">${[1, 2, 3].map(n => `<button class="opt small ${s.enemies === n ? 'sel' : ''}" data-en="${n}"><b>${n}</b><small>${n === 1 ? 'Duel' : n === 2 ? 'Free for all' : 'Grand war'}</small></button>`).join('')}</div></div>
        </div>
        <button class="big gold start" id="q-go">To Battle!</button>
      </div>`;
    this.bind(el, '#q-back', () => this.show('main'));
    this.bind(el, '.fac', b => { if (b.classList.contains('locked')) return; s.faction = b.dataset.k; this.show('quick'); });
    this.bind(el, '[data-map]', b => { if (b.classList.contains('locked')) return; s.map = b.dataset.map; this.show('quick'); });
    this.bind(el, '[data-diff]', b => { if (b.classList.contains('locked')) return; s.difficulty = b.dataset.diff; this.show('quick'); });
    this.bind(el, '[data-en]', b => { s.enemies = +b.dataset.en; this.show('quick'); });
    this.bind(el, '#q-go', () => { pr.data.lastSetup = { ...s }; pr.save(); this.g.newMatch({ ...s }); });
  }

  // ------------------------------------------------------------------ conquest campaign
  s_campaign(el, selIdx) {
    const pr = this.prog;
    let sel = selIdx ?? Math.max(0, CAMPAIGN.findIndex((c, i) => pr.campaignUnlocked(i) && !pr.campaignStars(c.id)));
    if (sel < 0) sel = CAMPAIGN.length - 1;
    const c = CAMPAIGN[sel];
    const s = this.setup || (this.setup = { ...pr.data.lastSetup });
    el.innerHTML = `
      <div class="hdr"><button class="back" id="c-back">‹ Back</button><h2>Conquest of Valdoria</h2><span class="stars-total">${pr.totalStars()} / ${CAMPAIGN.length * 3} ★</span></div>
      <div class="camp">
        <div class="camp-map"><canvas id="camp-canvas"></canvas>${CAMPAIGN.map((r, i) => {
          const unl = pr.campaignUnlocked(i), st = pr.campaignStars(r.id);
          return `<button class="node ${unl ? '' : 'locked'} ${st ? 'won' : ''} ${i === sel ? 'sel' : ''}" style="left:${r.x * 100}%;top:${r.y * 100}%" data-i="${i}"><i>${i + 1}</i><span>${r.name}</span><em>${'★'.repeat(st)}${'☆'.repeat(3 - st)}</em></button>`;
        }).join('')}</div>
        <div class="camp-side card">
          <div class="card-h">${c.name}</div>
          <p class="story">${c.story}</p>
          <div class="kv"><span>Battlefield</span><b>${MAP_TYPES[c.map].name}</b></div>
          <div class="kv"><span>Enemy</span><b>${DIFFICULTIES[c.difficulty].name} × ${c.enemies}</b></div>
          ${c.enemyAge ? `<div class="kv"><span>Enemy starts in</span><b>Age ${AGE_NUM[c.enemyAge]}</b></div>` : ''}
          <div class="kv"><span>Your faction</span><select id="c-fac">${Object.entries(FACTIONS).filter(([k]) => pr.factionUnlocked(k)).map(([k, f]) => `<option value="${k}" ${s.faction === k ? 'selected' : ''}>${f.name}</option>`).join('')}</select></div>
          <div class="stars-info">★ Victory &nbsp; ★ Under 25 min &nbsp; ★ Never lose a Town Center</div>
          <button class="big gold" id="c-go" ${pr.campaignUnlocked(sel) ? '' : 'disabled'}>${pr.campaignUnlocked(sel) ? 'March to War' : '🔒 Conquer the previous region'}</button>
        </div>
      </div>`;
    this.drawCampaignMap(el.querySelector('#camp-canvas'));
    this.bind(el, '#c-back', () => this.show('main'));
    this.bind(el, '.node', b => this.show('campaign', +b.dataset.i));
    el.querySelector('#c-fac').onchange = (e) => { s.faction = e.target.value; };
    this.bind(el, '#c-go', () => {
      if (!pr.campaignUnlocked(sel)) return;
      this.g.newMatch({ faction: s.faction, map: c.map, difficulty: c.difficulty, enemies: c.enemies, enemyAge: c.enemyAge || 0, campaign: c.id, campaignName: c.name, seed: 1000 + sel * 77 });
    });
  }
  drawCampaignMap(cv) {
    const box = cv.parentElement.getBoundingClientRect();
    const W = Math.max(300, box.width | 0), H = Math.max(200, box.height | 0);
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const n = new Noise2D(42);
    // parchment
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const v = n.fbm(x * 0.02, y * 0.02, 4) * 0.5 + 0.5;
      const edge = Math.min(x, y, W - x, H - y) / 40;
      const ed = Math.min(1, edge);
      // land mask
      const nx = x / W - 0.5, ny = y / H - 0.5;
      const land = 0.42 - Math.hypot(nx * 1.0, ny * 1.25) + n.fbm(x * 0.006 + 3, y * 0.006, 4) * 0.22;
      let r = 226, g = 206, b = 160;
      if (land < 0) { const d = Math.min(1, -land * 5); r = 180 - d * 40; g = 196 - d * 30; b = 186 - d * 10; }
      else if (land < 0.02) { r = 120; g = 96; b = 60; }
      r *= 0.85 + v * 0.2; g *= 0.85 + v * 0.2; b *= 0.85 + v * 0.18;
      r *= 0.6 + ed * 0.4; g *= 0.55 + ed * 0.45; b *= 0.5 + ed * 0.5;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // mountains & forests
    const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 140; k++) {
      const x = rnd() * W, y = rnd() * H;
      const nx = x / W - 0.5, ny = y / H - 0.5;
      const land = 0.42 - Math.hypot(nx, ny * 1.25) + n.fbm(x * 0.006 + 3, y * 0.006, 4) * 0.22;
      if (land < 0.05) continue;
      if (n.noise(x * 0.01, y * 0.01) > 0.15) {
        ctx.strokeStyle = 'rgba(90,64,34,0.75)'; ctx.fillStyle = 'rgba(160,130,90,0.5)';
        ctx.beginPath(); ctx.moveTo(x - 9, y + 6); ctx.lineTo(x, y - 8); ctx.lineTo(x + 9, y + 6); ctx.fill(); ctx.stroke();
      } else if (n.noise(x * 0.012 + 5, y * 0.012) < -0.1) {
        ctx.fillStyle = 'rgba(70,92,48,0.7)';
        for (let t = 0; t < 3; t++) { ctx.beginPath(); ctx.arc(x + t * 5 - 5, y + (t % 2) * 3, 4, 0, 7); ctx.fill(); }
      }
    }
    // roads between regions
    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(110,40,20,0.65)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    CAMPAIGN.forEach((c, i) => { const x = c.x * W, y = c.y * H; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]);
    // compass rose
    ctx.save(); ctx.translate(W - 60, H - 60); ctx.strokeStyle = 'rgba(80,50,20,0.8)'; ctx.fillStyle = 'rgba(120,30,20,0.8)';
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6, -8); ctx.lineTo(0, -34); ctx.lineTo(-6, -8); ctx.closePath(); i % 2 ? ctx.stroke() : ctx.fill(); }
    ctx.font = 'bold 14px Georgia'; ctx.fillStyle = '#5a3a1a'; ctx.textAlign = 'center'; ctx.fillText('N', 0, -40);
    ctx.restore();
    ctx.font = 'italic 22px Georgia'; ctx.fillStyle = 'rgba(90,50,20,0.55)'; ctx.textAlign = 'left';
    ctx.fillText('The Realm of Valdoria', 24, 36);
  }

  // ------------------------------------------------------------------ factions
  s_factions(el) {
    const pr = this.prog, r = this.g.renderer;
    el.innerHTML = `<div class="hdr"><button class="back" id="f-back">‹ Back</button><h2>Factions of the Realm</h2></div>
      <div class="fac-grid">${Object.entries(FACTIONS).map(([k, f]) => {
        const lock = !pr.factionUnlocked(k);
        const uniq = f.replace ? Object.values(f.replace)[0] : Object.values(f.extra)[0];
        return `<div class="card facard ${lock ? 'locked' : ''}" style="--fc:${f.colors[0]}">
          <div class="fa-top"><img src="${crestURL(f.sigil, f.colors[0], 128)}"><div><div class="card-h">${f.name}</div><i>“${f.motto}”</i></div></div>
          <ul>${f.bonus.map(b => `<li>${b}</li>`).join('')}</ul>
          <div class="fa-unique"><img src="${r.renderIcon('unit', uniq, f.colors[0], 96)}"><div><b>${UNITS[uniq].name}</b><small>${UNITS[uniq].desc}</small></div></div>
          ${lock ? `<div class="lockband">🔒 Unlocks at Level ${f.unlock}</div>` : ''}
        </div>`;
      }).join('')}</div>`;
    this.bind(el, '#f-back', () => this.show('main'));
  }

  // ------------------------------------------------------------------ achievements
  s_achievements(el) {
    const pr = this.prog;
    el.innerHTML = `<div class="hdr"><button class="back" id="a-back">‹ Back</button><h2>Achievements</h2></div>
      <div class="ach-grid">${ACHIEVEMENTS.map(a => `<div class="ach ${pr.hasAch(a.id) ? 'got' : ''}"><div class="ach-ic">${pr.hasAch(a.id) ? '🏆' : '🔒'}</div><div><b>${a.name}</b><small>${a.desc}</small></div></div>`).join('')}</div>`;
    this.bind(el, '#a-back', () => this.show('main'));
  }

  // ------------------------------------------------------------------ settings
  s_settings(el, from = 'main') {
    const s = this.prog.data.settings;
    el.innerHTML = `<div class="hdr"><button class="back" id="s-back">‹ Back</button><h2>Settings</h2></div>
      <div class="card settings">
        <div class="row"><span>Graphics quality</span><div class="seg">${['low', 'medium', 'high'].map(q => `<button data-q="${q}" class="${(s.quality === q || (s.quality === 'auto' && q === this.g.quality)) ? 'sel' : ''}">${q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</div></div>
        <div class="row"><span>Music volume</span><input type="range" min="0" max="1" step="0.05" value="${s.music}" id="s-music"></div>
        <div class="row"><span>Effects volume</span><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" id="s-sfx"></div>
        <div class="row"><span>Edge scrolling</span><label class="tog"><input type="checkbox" id="s-edge" ${s.edgeScroll ? 'checked' : ''}><i></i></label></div>
        <div class="row"><span>Default game speed</span><div class="seg">${[0.75, 1, 1.5, 2].map(v => `<button data-sp="${v}" class="${s.speed === v ? 'sel' : ''}">${v}×</button>`).join('')}</div></div>
        <div class="muted small">Graphics changes apply immediately. Lower quality improves performance on older devices.</div>
      </div>`;
    const save = () => { this.prog.save(); this.g.applySettings(); };
    this.bind(el, '#s-back', () => (from === 'pause' ? this.show('pause') : this.show('main')));
    this.bind(el, '[data-q]', b => { s.quality = b.dataset.q; save(); this.show('settings', from); });
    this.bind(el, '[data-sp]', b => { s.speed = +b.dataset.sp; save(); this.show('settings', from); });
    el.querySelector('#s-music').oninput = e => { s.music = +e.target.value; save(); };
    el.querySelector('#s-sfx').oninput = e => { s.sfx = +e.target.value; save(); };
    el.querySelector('#s-edge').onchange = e => { s.edgeScroll = e.target.checked; save(); };
  }

  s_help(el, from = 'main') {
    const touchRows = [
      ['Tap', 'Select a unit or building'],
      ['Double-tap a unit', 'Select every unit of that type on screen'],
      ['Long-press, then drag', 'Box-select a group of units'],
      ['Tap the ground or a target', 'Move, gather, attack, build or garrison the selection'],
      ['Drag with one finger', 'Move the camera'],
      ['Pinch', 'Zoom in and out'],
      ['Tap the minimap', 'Jump to that spot'],
      ['Long-press a command', 'Show its cost and details'],
      ['✕ on the selection panel', 'Clear the selection'],
    ];
    const rows = [
      ['Left-click / drag', 'Select a unit or building / box-select units'],
      ['Double-click', 'Select all units of that type on screen'],
      ['Right-click', 'Smart command: move, gather, attack, build, garrison'],
      ['Q W E R T · A S D F G · Z X C V B', 'Command grid hotkeys (build, train, research)'],
      ['Shift', 'Add to selection · place several buildings · queue 5 units'],
      ['Ctrl + 1–9 / 1–9', 'Assign / recall control groups (press twice to jump)'],
      ['H · . (period) · Space', 'Town Center · next idle villager · last alert'],
      ['Arrow keys · screen edge · middle-drag', 'Move the camera'],
      ['Mouse wheel', 'Zoom'],
      ['Esc', 'Cancel / menu'],
      ['Delete', 'Delete selection'],
    ];
    const tips = [
      'Keep your Town Center producing villagers. A strong economy wins wars.',
      'Build Houses before you hit the population limit.',
      'Place Lumber Camps, Mills and Mining Camps right next to resources.',
      'Spearmen beat cavalry, archers beat spearmen, horsemen beat archers. Men-at-Arms shrug off arrows.',
      'Destroy every enemy Landmark (Town Centers, Keeps, Wonders) to win, or hold all Shrines, or build a Wonder.',
      'Ring the Town Bell when raided: villagers hide and add arrows to your buildings.',
    ];
    const card = (title, list) => `<div class="card"><div class="card-h">${title}</div>${list.map(r => `<div class="kv"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('')}</div>`;
    const touchCard = card('Touch Controls', touchRows);
    const keys = card(this.g.touchUI ? 'Keyboard &amp; Mouse' : 'Controls', rows);
    const wisdom = `<div class="card"><div class="card-h">Wisdom of the Elders</div>${tips.map(t => `<p class="tip">◆ ${t}</p>`).join('')}</div>`;
    el.innerHTML = `<div class="hdr"><button class="back" id="h-back">‹ Back</button><h2>How to Play</h2></div>
      <div class="help-grid">${this.g.touchUI ? touchCard + wisdom + keys : keys + wisdom}</div>`;
    this.bind(el, '#h-back', () => (from === 'pause' ? this.show('pause') : this.show('main')));
  }

  // ------------------------------------------------------------------ pause
  s_pause(el) {
    const g = this.g, quests = this.prog.questDefs();
    el.innerHTML = `<div class="pause card">
      <div class="card-h big">Battle Paused</div>
      <div class="muted">${g.matchInfo ? g.matchInfo.title : ''} · ${fmtTime(g.world ? g.world.time : 0)}</div>
      <button class="big gold" id="p-resume">Resume</button>
      <button id="p-help">How to Play</button>
      <button id="p-set">Settings</button>
      <button id="p-restart">Restart Battle</button>
      <button class="danger" id="p-leave">Surrender &amp; Leave</button>
      <div class="pq">${quests.map(q => `<div class="quest ${q.done ? 'done' : ''}"><i></i><span>${q.text}</span>${g.world && !q.done ? `<small>${this.prog.questProgress(q, g.world.players[g.human], g.world)}/${q.goal}</small>` : ''}</div>`).join('')}</div>
    </div>`;
    this.bind(el, '#p-resume', () => g.closePause());
    this.bind(el, '#p-help', () => this.show('help', 'pause'));
    this.bind(el, '#p-set', () => this.show('settings', 'pause'));
    this.bind(el, '#p-restart', () => g.restartMatch());
    this.bind(el, '#p-leave', () => g.surrender());
  }

  // ------------------------------------------------------------------ chronicle (end of battle)
  s_chronicle(el, res) {
    const g = this.g, W = g.world, go = W.gameOver || { victory: false, how: 'surrender', time: W.time };
    const human = W.players[g.human];
    const how = { conquest: 'All enemy Landmarks destroyed', wonder: 'The Wonder stood for four minutes', shrines: 'All Sacred Shrines held', surrender: 'You surrendered the field' }[go.how] || '';
    const score = p => Math.round(p.stats.killValue * 0.5 + (p.stats.gathered.food + p.stats.gathered.wood + p.stats.gathered.gold + p.stats.gathered.stone) * 0.1 + p.stats.techs * 40 + p.age * 200 + p.stats.razed * 30);
    el.innerHTML = `<div class="chron">
      <div class="ch-title ${go.victory ? 'win' : 'lose'}"><span>${go.victory ? 'Victory' : 'Defeat'}</span><small>${how} · ${fmtTime(go.time)}</small>${res.stars ? `<div class="ch-stars">${'★'.repeat(res.stars)}${'☆'.repeat(3 - res.stars)}</div>` : ''}</div>
      <div class="ch-body">
        <div class="card ch-stats"><div class="card-h">The Chronicle of Battle</div>
          <div class="tbl-wrap"><table><thead><tr><th>Lord</th><th>Score</th><th>Kills</th><th>Lost</th><th>Gathered</th><th>Techs</th><th>Razed</th><th>Age</th></tr></thead><tbody>
          ${W.players.map(p => `<tr class="${p.defeated ? 'dead' : ''}"><td><i style="background:${p.color}"></i><span class="ln">${p.name}</span></td><td>${score(p)}</td><td>${p.stats.kills}</td><td>${p.stats.lost}</td><td>${Math.round(p.stats.gathered.food + p.stats.gathered.wood + p.stats.gathered.gold + p.stats.gathered.stone)}</td><td>${p.stats.techs}</td><td>${p.stats.razed}</td><td>${AGE_NUM[p.age]}</td></tr>`).join('')}
          </tbody></table></div>
          <canvas id="ch-graph"></canvas>
        </div>
        <div class="card ch-xp"><div class="card-h">Renown Earned</div>
          <div class="xp-lines">${res.lines.map((l, i) => `<div class="xl" style="animation-delay:${0.15 * i}s"><span>${l.label}</span><b>+${l.xp}</b></div>`).join('')}</div>
          <div class="xl total"><span>Total</span><b id="ch-total">+${res.total} XP</b></div>
          <div class="xpbar big"><i id="ch-bar"></i><span id="ch-lvl"></span></div>
          ${res.ups.length ? `<div class="unlocks">${res.ups.map(u => `<div class="lvup">⬆ Level ${u.level}: ${rankFor(u.level)}${u.unlocks.map(x => `<br><small>Unlocked: ${x.name}</small>`).join('')}</div>`).join('')}</div>` : ''}
          <div class="ch-btns">
            ${res.doubled ? '' : `<button class="gold" id="ch-double">▶ Watch ad: Double XP</button>`}
            <button class="big gold" id="ch-cont">Continue</button>
            <button id="ch-again">Play Again</button>
          </div>
        </div>
      </div></div>`;
    this.drawGraph(el.querySelector('#ch-graph'), W);
    // animate XP bar
    const bar = el.querySelector('#ch-bar'), lvl = el.querySelector('#ch-lvl');
    const d = this.prog.data;
    const before = res.before;
    bar.style.width = (before.xp / before.need * 100) + '%';
    lvl.textContent = `Level ${before.level}`;
    setTimeout(() => {
      if (res.ups.length) { bar.style.width = '100%'; setTimeout(() => { bar.style.transition = 'none'; bar.style.width = '0%'; void bar.offsetWidth; bar.style.transition = ''; bar.style.width = (d.xp / xpForLevel(d.level) * 100) + '%'; lvl.textContent = `Level ${d.level} · ${rankFor(d.level)}`; g.audio.play('levelup'); }, 900); }
      else { bar.style.width = (d.xp / xpForLevel(d.level) * 100) + '%'; lvl.textContent = `Level ${d.level} · ${d.xp}/${xpForLevel(d.level)}`; }
    }, 600 + res.lines.length * 150);
    this.bind(el, '#ch-cont', () => g.afterChronicle('menu'));
    this.bind(el, '#ch-again', () => g.afterChronicle('again'));
    this.bind(el, '#ch-double', async (b) => {
      b.disabled = true;
      const ok = await g.sdk.requestAd('rewarded', { before: () => g.audio.pauseAll(true), after: () => g.audio.pauseAll(false) });
      if (ok) {
        const ups = this.prog.addXP(res.total);
        g.hud.xpToast('Double renown!', res.total);
        res.total *= 2; res.doubled = true; res.ups = res.ups.concat(ups);
        res.before = { level: d.level, xp: d.xp, need: xpForLevel(d.level) };
        for (const u of ups) g.levelUpFx(u);
        this.show('chronicle', res);
      } else { b.disabled = false; b.textContent = 'Ad unavailable, try later'; }
    });
  }
  drawGraph(cv, W) {
    const box = cv.getBoundingClientRect();
    const w = Math.max(200, box.width | 0), hgt = Math.max(90, box.height | 0);
    cv.width = w * 2; cv.height = hgt * 2;
    const ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, w, hgt);
    let maxV = 1, maxT = 1;
    for (const p of W.players) for (const s of p.stats.timeline) { maxV = Math.max(maxV, s.res); maxT = Math.max(maxT, s.t); }
    ctx.strokeStyle = 'rgba(255,230,180,0.12)'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, hgt * i / 4); ctx.lineTo(w, hgt * i / 4); ctx.stroke(); }
    for (const p of W.players) {
      ctx.strokeStyle = p.color; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0, hgt);
      for (const s of p.stats.timeline) ctx.lineTo(s.t / maxT * w, hgt - s.res / maxV * (hgt - 8));
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,235,200,0.7)'; ctx.font = '11px Georgia';
    ctx.fillText('Resources gathered over time', 8, 14);
  }
}
