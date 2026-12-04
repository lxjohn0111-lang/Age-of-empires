// In-match HUD: resource bar, selection panel, command grid, tooltips, alerts, objectives, decrees.
import { UNITS, BUILDINGS, TECHS, AGES, RES, RES_NAMES, FACTIONS, ECO_BUILD } from '../game/defs.js';
import { resourceIcon } from '../render/textures.js';
import { iconURL, crestURL } from './icons.js';
import { fmtTime } from '../util.js';
import { SDK_CONFIG } from '../sdk.js';

export const GRID_KEYS = ['Q', 'W', 'E', 'R', 'T', 'A', 'S', 'D', 'F', 'G', 'Z', 'X', 'C', 'V', 'B'];
const VILLAGER_GRID = ['house', 'mill', 'lumberCamp', 'miningCamp', 'farm', 'barracks', 'archeryRange', 'stable', 'blacksmith', 'siegeWorkshop', 'market', 'tower', 'keep', 'townCenter', 'wonder'];
const AGE_NUM = ['I', 'II', 'III', 'IV'];
const STATUS = {
  idle: 'Idle', move: 'Moving', attack: 'Attacking', build: 'Constructing', garrison: 'Seeking shelter', flee: 'Fleeing', follow: 'Following',
};
const GATHER_TXT = { wood: 'Chopping wood', gold: 'Mining gold', stone: 'Quarrying stone', berry: 'Foraging berries', farm: 'Farming', hunt: 'Hunting', sheep: 'Harvesting sheep' };

const $ = (id) => document.getElementById(id);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

export class HUD {
  constructor(game) {
    this.g = game;
    this.resIcons = {};
    for (const r of [...RES, 'pop']) this.resIcons[r] = resourceIcon(r, 64);
    this.selSig = ''; this.cmdSig = '';
    this.cmds = [];
    this.alerts = [];
    this.tick = 0;
    this.hoverCmd = -1;
    this.build();
  }

  // ------------------------------------------------------------------ DOM
  build() {
    const tb = $('topbar');
    tb.innerHTML = `
      <div class="tb-left">
        <div id="age-emblem" class="age-emblem" title="Current age"><img id="age-crest"><span id="age-num">I</span><div class="age-prog"><i id="age-prog"></i></div></div>
        <div class="res-row">
          ${RES.map(r => `<div class="res" id="res-${r}" data-tip="${RES_NAMES[r]}"><img src="${this.resIcons[r]}"><div><b id="rv-${r}">0</b><small id="rs-${r}">0</small></div></div>`).join('')}
          <div class="res pop" id="res-pop" data-tip="Population"><img src="${this.resIcons.pop}"><div><b id="rv-pop">0/0</b><small id="rs-pop">&nbsp;</small></div></div>
        </div>
      </div>
      <div class="tb-center"><div id="age-name">Age of Hearth</div><div id="clock">00:00</div></div>
      <div class="tb-right">
        <button id="btn-idle" class="tbtn" title="Select idle villager (.)"><img src="${iconURL('idle', 64)}"><span class="badge" id="idle-count">0</span></button>
        <button id="btn-chest" class="tbtn chest" title="War Chest: watch an ad for +250 of every resource"><img src="${iconURL('chest', 64)}"><span class="ad-tag">AD</span></button>
        <button id="btn-speed" class="tbtn txt" title="Game speed">1×</button>
        <button id="btn-mute" class="tbtn txt" title="Mute sound">♪</button>
        <button id="btn-menu" class="tbtn txt" title="Menu (Esc)">☰</button>
      </div>`;
    $('btn-idle').onclick = () => this.g.input.selectIdleVillager();
    $('btn-chest').onclick = () => this.g.warChest();
    $('btn-speed').onclick = () => this.g.cycleSpeed();
    $('btn-mute').onclick = () => this.g.toggleMute();
    $('btn-menu').onclick = () => this.g.openPause();
    $('age-emblem').onclick = () => this.g.input.focusTownCenter();
    // command grid
    const grid = $('cmd-grid');
    grid.innerHTML = '';
    this.cmdEls = GRID_KEYS.map((k, i) => {
      const b = h('button', 'cmd empty');
      b.innerHTML = `<img><span class="hk">${k}</span><span class="lock"></span><span class="cnt"></span><i class="prog"></i>`;
      b.onpointerenter = (e) => { if (e.pointerType !== 'mouse') return; this.hoverCmd = i; this.showCmdTip(i, b); };
      b.onpointerleave = (e) => { if (e.pointerType !== 'mouse') return; this.hoverCmd = -1; this.hideTip(); };
      // touch: a tap runs the command, a long press shows its details instead
      b.addEventListener('pointerdown', (e) => {
        this.ptrType = e.pointerType;
        if (e.pointerType === 'mouse') return;
        clearTimeout(this.lpTimer);
        this.lpFired = false;
        this.lpTimer = setTimeout(() => {
          this.lpFired = true;
          this.showCmdTip(i, b);
          try { if (navigator.vibrate) navigator.vibrate(12); } catch (err) { /* ignore */ }
        }, 420);
      });
      const endPress = (e) => {
        if (e.pointerType === 'mouse') return;
        clearTimeout(this.lpTimer);
        if (this.lpFired) { const tok = this.tipToken; setTimeout(() => { if (this.tipToken === tok) this.hideTip(); }, 1600); }
      };
      b.addEventListener('pointerup', endPress);
      b.addEventListener('pointercancel', endPress);
      b.onclick = (e) => {
        if (this.lpFired) { this.lpFired = false; return; }
        this.g.audio.init(); this.runCmd(i, e.shiftKey);
      };
      b.oncontextmenu = (e) => { e.preventDefault(); if (this.ptrType !== 'mouse') return; const c = this.cmds[i]; if (c && c.rightClick) c.rightClick(); };
      grid.appendChild(b);
      return b;
    });
    // generic tooltips for [data-tip]
    document.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (t) this.showTip(`<div class="tt-title">${t.dataset.tip}</div>${t.dataset.tipBody || ''}`, t);
    });
    document.addEventListener('pointerout', e => { if (e.pointerType !== 'mouse') return; const t = e.target.closest && e.target.closest('[data-tip]'); if (t) this.hideTip(); });
  }

  bindWorld() {
    const g = this.g, p = g.world.players[g.human];
    $('age-crest').src = crestURL(FACTIONS[p.faction].sigil, p.color, 96);
    this.selSig = this.cmdSig = '';
    this.alerts = [];
    $('alerts').innerHTML = '';
    $('timers').innerHTML = '';
    $('decree').classList.remove('show');
    this.decreeShown = null;
    this.renderObjectives(true);
  }

  // ------------------------------------------------------------------ per-frame
  update(dt) {
    const g = this.g;
    if (!g.world) return;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.1;
    const W = g.world, p = W.players[g.human];
    // resources & gatherers
    const gat = { food: 0, wood: 0, gold: 0, stone: 0 };
    let idle = 0, builders = 0;
    for (const u of W.units) {
      if (!u.alive || u.owner !== g.human || !u.isVillager || u.garrison) continue;
      const o = u.order;
      if (o.type === 'gather') { const s = o.sub; gat[s === 'wood' ? 'wood' : s === 'gold' ? 'gold' : s === 'stone' ? 'stone' : 'food']++; }
      else if (o.type === 'build') builders++;
      else if (o.type === 'idle') idle++;
    }
    for (const r of RES) {
      $('rv-' + r).textContent = Math.floor(p.res[r]);
      $('rs-' + r).textContent = gat[r];
    }
    const popEl = $('res-pop');
    $('rv-pop').textContent = `${p.pop}/${p.popCap}`;
    $('rs-pop').textContent = builders ? `${builders} building` : ' ';
    popEl.classList.toggle('capped', p.pop >= p.popCap && p.popCap < 200);
    $('idle-count').textContent = idle;
    $('btn-idle').classList.toggle('has-idle', idle > 0);
    $('clock').textContent = fmtTime(W.time);
    $('age-num').textContent = AGE_NUM[p.age];
    if ($('age-name').textContent !== AGES[p.age].name) { $('age-name').textContent = AGES[p.age].name; this.fitT = 0; }
    this.fitT = (this.fitT || 0) - 0.1;
    if (this.fitT <= 0) { this.fitT = 2; this.fitTopbar(); }
    // age research progress
    let ageProg = 0;
    for (const b of W.buildings) if (b.alive && b.owner === g.human && b.queue.length && b.queue[0].kind === 'tech' && TECHS[b.queue[0].key].ageUp !== undefined) ageProg = b.queue[0].progress;
    $('age-prog').style.width = (ageProg * 100) + '%';
    $('age-emblem').classList.toggle('researching', ageProg > 0);
    $('btn-chest').classList.toggle('cooldown', !g.chestReady());
    $('btn-speed').textContent = g.speed + '×';
    $('btn-mute').classList.toggle('off', g.audio.muted);
    // selection & commands
    this.renderSelection();
    this.renderCommands();
    this.renderTimers();
    this.renderObjectives();
    this.renderDecree();
    if (this.hoverCmd >= 0) this.showCmdTip(this.hoverCmd, this.cmdEls[this.hoverCmd]);
    // on small screens an opened objectives list folds itself away again after a while
    if (!g.objCollapsed && this.objOpenedAt && document.body.classList.contains('compact') && performance.now() - this.objOpenedAt > 12000) {
      g.objCollapsed = true; this.objOpenedAt = 0; this.renderObjectives(true);
    }
    this.positionOverlays();
  }

  // ------------------------------------------------------------------ layout helpers
  // Hide the age name (and then the clock) when the top bar is too narrow to show them clear of the resources and buttons.
  fitTopbar() {
    const c = document.querySelector('.tb-center'), l = document.querySelector('.tb-left .res-row'), r = document.querySelector('.tb-right');
    if (!c || !l || !r) return;
    c.classList.remove('tight', 'tighter');
    if (!c.offsetParent) return;
    const n = $('age-name');
    const bad = () => {
      const cr = c.getBoundingClientRect(), lr = l.getBoundingClientRect(), rr = r.getBoundingClientRect();
      const sameRow = (a) => a.top < cr.bottom && a.bottom > cr.top;
      return c.scrollWidth > c.clientWidth + 1 || (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) ||
        (sameRow(lr) && cr.left < lr.right + 6) || (sameRow(rr) && cr.right > rr.left - 6);
    };
    if (bad()) c.classList.add('tight');
    if (bad()) c.classList.add('tighter');
  }
  // Keep the floating panels inside the view and clear of each other: objectives top-left, victory timers top-right,
  // alerts between them (or below them), and the hint, decree and XP toasts stacked up from the bottom of the view.
  positionOverlays() {
    const L = this.g.lay;
    if (!L) return;
    const root = document.documentElement;
    const viewW = L.W - L.right, viewB = L.H - L.bottom, top = L.top + 8;
    const hint = $('hint'), dec = $('decree'), obj = $('objectives'), tim = $('timers'), al = $('alerts');
    const hintH = hint.classList.contains('show') && hint.offsetHeight ? hint.offsetHeight + 8 : 0;
    const decH = dec.classList.contains('show') && dec.offsetHeight ? dec.offsetHeight + 10 : 0;
    if (hintH !== this.hintB) { this.hintB = hintH; root.style.setProperty('--hint-b', hintH + 'px'); }
    if (hintH + decH !== this.stackB) { this.stackB = hintH + decH; root.style.setProperty('--stack-b', this.stackB + 'px'); }
    let floor = viewB - 12 - hintH - decH;
    let oR = 0, oB = 0;
    if (obj.offsetHeight) {
      const mh = Math.max(64, floor - top) + 'px';
      if (obj.style.maxHeight !== mh) obj.style.maxHeight = mh;
      const r = obj.getBoundingClientRect(); oR = r.right; oB = r.bottom;
    }
    let tL = viewW, tB = 0, timMoved = false;
    if (tim.style.top) tim.style.top = '';
    if (tim.offsetHeight) {
      let r = tim.getBoundingClientRect();
      if (oB && r.left < oR + 8) { tim.style.top = (oB + 6) + 'px'; r = tim.getBoundingClientRect(); timMoved = true; }
      tL = r.left; tB = r.bottom;
    }
    let ax, ay, aw;
    const gapL = oR ? oR + 8 : 10, gapR = tB && !timMoved ? tL - 8 : viewW - 10;
    if (gapR - gapL >= Math.min(240, viewW - 20) && !timMoved) {
      aw = Math.min(560, gapR - gapL);
      ax = Math.max(gapL, Math.min(gapR - aw, viewW / 2 - aw / 2));
      ay = top;
    } else {
      aw = Math.min(560, viewW - 20);
      ax = (viewW - aw) / 2;
      ay = Math.max(top, oB + 6, tB + 6);
    }
    al.style.left = Math.round(ax) + 'px'; al.style.top = Math.round(ay) + 'px'; al.style.width = Math.round(aw) + 'px';
    // XP toasts rise from the bottom right: alerts that share their column stop above them
    const toasts = $('xp-toasts');
    if (toasts.children.length) {
      const tr = toasts.getBoundingClientRect();
      if (tr.height && tr.left < ax + aw && tr.right > ax) floor = Math.min(floor, tr.top - 6);
    }
    // newest alerts first: older ones that would run into the bottom stack wait out of sight
    const items = [...al.children];
    for (const el of items) if (el.style.display) el.style.display = '';
    let room = floor - ay;
    for (let i = items.length - 1; i >= 0; i--) {
      const h = items[i].offsetHeight + 5;
      if (room >= h) { room -= h; continue; }
      for (let j = i; j >= 0; j--) items[j].style.display = 'none';
      if (i === items.length - 1 && !this.g.objCollapsed && oB > ay - 10 && document.body.classList.contains('compact')) { this.g.objCollapsed = true; this.renderObjectives(true); }
      break;
    }
  }

  // ------------------------------------------------------------------ selection panel
  portrait(e) {
    const r = this.g.renderer;
    const col = e.owner >= 0 ? this.g.world.players[e.owner].color : '#cfc6a8';
    if (e.kind === 'unit') return r.renderIcon('unit', e.isVillager ? 'villager_m_none' : e.type, col, 96);
    if (e.kind === 'building') return r.renderIcon('building', e.type, col, 96);
    if (e.kind === 'shrine') return iconURL('shrine', 96);
    return resourceIcon(e.resType === 'food' ? 'food' : e.resType, 64);
  }
  renderSelection() {
    const g = this.g, sel = g.sel.filter(e => e.alive && !e.garrison);
    if (sel.length !== g.sel.length) g.sel = sel;
    const panel = $('sel-panel');
    const sig = sel.map(e => e.id).join(',') + '|' + (sel.length === 1 && sel[0].kind === 'building' ? sel[0].queue.map(q => q.key).join('.') + sel[0].built + sel[0].garrisoned.length : '');
    if (sig !== this.selSig) {
      this.selSig = sig;
      panel.innerHTML = '';
      if (!sel.length) { panel.innerHTML = this.emptyPanel(); }
      else if (sel.length === 1) this.buildSingle(panel, sel[0]);
      else this.buildMulti(panel, sel);
      panel.classList.toggle('has-sel', sel.length > 0);
      if (sel.length) {
        const x = h('button', 'sel-x', '✕');
        x.title = 'Deselect';
        x.onclick = () => { this.g.audio.play('click'); this.g.input.select([]); };
        panel.appendChild(x);
      }
    }
    // live values
    if (sel.length === 1) this.updateSingle(sel[0]);
    else if (sel.length > 1) for (const el of panel.querySelectorAll('.mg')) {
      const t = el.dataset.type, list = sel.filter(e => (e.type || e.rkind) === t);
      let hp = 0, mx = 0; for (const e of list) { hp += e.hp; mx += e.maxHp; }
      el.querySelector('i').style.width = (mx ? (hp / mx) * 100 : 0) + '%';
    }
  }
  emptyPanel() {
    const W = this.g.world, p = W.players[this.g.human];
    const f = FACTIONS[p.faction];
    return `<div class="sel-empty"><img src="${crestURL(f.sigil, p.color, 96)}"><div><div class="se-name">${f.name}</div><div class="se-motto">“${f.motto}”</div><div class="se-tip">${this.g.touchUI ? 'Tap to select · long-press and drag to select a group' : 'Select units by clicking or dragging a box. Right-click to command.'}</div></div></div>`;
  }
  buildSingle(panel, e) {
    const W = this.g.world;
    const own = e.owner === this.g.human;
    const ownerName = e.owner >= 0 ? W.players[e.owner].name : (e.kind === 'resource' ? 'Natural resource' : 'Wild');
    const col = e.owner >= 0 ? W.players[e.owner].color : '#cfc6a8';
    let name = e.kind === 'unit' || e.kind === 'building' ? e.def.name : e.kind === 'shrine' ? 'Sacred Shrine' : rname(e);
    const wrap = h('div', 'sel-single');
    wrap.innerHTML = `
      <div class="portrait" style="--pc:${col}"><img src="${this.portrait(e)}"><div class="hpbar"><i id="s-hp"></i></div></div>
      <div class="sel-info">
        <div class="sel-name">${name} <small style="color:${col}">${ownerName}</small></div>
        <div class="sel-hp" id="s-hptxt"></div>
        <div class="sel-stats" id="s-stats"></div>
        <div class="sel-status" id="s-status"></div>
      </div>
      <div class="sel-extra" id="s-extra"></div>`;
    panel.appendChild(wrap);
    const stats = wrap.querySelector('#s-stats');
    if (e.kind === 'unit' && !e.isAnimal || (e.kind === 'unit' && e.def.attack)) stats.innerHTML = this.unitStats(e);
    else if (e.kind === 'building') stats.innerHTML = this.buildingStats(e);
    const extra = wrap.querySelector('#s-extra');
    if (e.kind === 'building' && own && e.built && (e.def.trains || e.def.research)) {
      const q = h('div', 'queue');
      for (let i = 0; i < 6; i++) {
        const it = e.queue[i];
        const slot = h('div', 'qslot' + (it ? '' : ' empty'));
        if (it) {
          const icon = it.kind === 'unit' ? this.g.renderer.renderIcon('unit', it.key === 'villager' ? 'villager_m_none' : it.key, col, 96) : iconURL(TECHS[it.key].icon, 64);
          slot.innerHTML = `<img src="${icon}">${i === 0 ? '<i class="qp" id="q-prog"></i>' : ''}`;
          slot.dataset.tip = (it.kind === 'unit' ? UNITS[it.key].name : TECHS[it.key].name);
          slot.dataset.tipBody = '<div class="tt-desc">Click to cancel (refund)</div>';
          slot.onclick = () => { this.g.world.cancelQueue(e, i); this.g.audio.play('click'); this.hideTip(); this.selSig = ''; };
        }
        q.appendChild(slot);
      }
      extra.appendChild(q);
      wrap.classList.add('has-queue');
    }
    if (e.kind === 'unit' && (e.def.counters || e.def.weakTo)) {
      const c = h('div', 'counters', `${e.def.counters ? `<span class="good">▲ ${e.def.counters}</span>` : ''}${e.def.weakTo ? `<span class="bad">▼ ${e.def.weakTo}</span>` : ''}`);
      extra.appendChild(c);
    }
    if (e.kind === 'unit' && e.def.unique) extra.appendChild(h('div', 'unique-tag', '★ Unique unit'));
  }
  unitStats(e) {
    const p = e.player, a = e.def.attack;
    let s = '';
    if (a) {
      let dmg = a.dmg;
      if (p && !e.isSiege) dmg += a.kind === 'ranged' ? p.mods.rangedAtk : p.mods.meleeAtk;
      if (e.def.buildingsOnly) s += st('forgedBlades', `${e.def.siege}`, 'Siege damage vs buildings');
      else s += st('forgedBlades', dmg, 'Attack');
      if (a.kind === 'ranged') s += st('fletching', e.range().toFixed(1), 'Range');
    }
    const ar = e.def.armor || { melee: 0, ranged: 0 };
    const mods = p && !e.isSiege ? p.mods : { meleeArmor: 0, rangedArmor: 0 };
    s += st('plateArmor', `${ar.melee + mods.meleeArmor}/${ar.ranged + mods.rangedArmor}`, 'Armor (melee / ranged)');
    s += st('husbandry', e.speed.toFixed(1), 'Speed');
    return s;
  }
  buildingStats(b) {
    let s = '';
    if (b.def.attack) s += st('arrowslits', `${b.def.attack.dmg + b.player.mods.towerDmg}×${b.def.attack.arrows + (b.type === 'townCenter' ? b.player.mods.tcArrows : 0) + Math.floor(b.garrisoned.length / 2)}`, 'Arrows');
    if (b.def.garrison) s += st('garrison', `${b.garrisoned.length}/${b.def.garrison}`, 'Garrison');
    if (b.def.pop) s += `<span class="stat" data-tip="Population"><img src="${this.resIcons.pop}">+${b.def.pop}</span>`;
    return s;
  }
  updateSingle(e) {
    const hpEl = $('s-hp');
    if (!hpEl) return;
    const k = e.maxHp ? e.hp / e.maxHp : 1;
    hpEl.style.width = (Math.max(0, k) * 100) + '%';
    hpEl.style.background = k > 0.6 ? '#4cc860' : k > 0.3 ? '#e8b830' : '#e04030';
    const W = this.g.world;
    let hpTxt = '', status = '';
    if (e.kind === 'resource') { hpTxt = `${Math.ceil(e.amount)} ${RES_NAMES[e.resType]} remaining`; status = e.gatherers > 0 ? `${e.gatherers} gathering` : ''; hpEl.style.width = (e.amount / e.maxAmount * 100) + '%'; hpEl.style.background = '#d8b040'; }
    else if (e.kind === 'shrine') {
      hpTxt = e.owner >= 0 ? `Held by ${W.players[e.owner].name}` : 'Unclaimed';
      status = 'Station soldiers nearby to capture. Grants gold. Hold all shrines to win.';
      hpEl.style.width = (e.progress * 100) + '%'; hpEl.style.background = '#7fe0ff';
    } else {
      hpTxt = `${Math.ceil(e.hp)} / ${e.maxHp}`;
      if (e.kind === 'unit') {
        const o = e.order;
        if (e.isAnimal) status = e.def.hostile ? 'Hostile predator' : e.def.herdable ? 'Herdable livestock' : e.def.flee ? 'Skittish game' : 'Dangerous when provoked';
        else if (o.type === 'gather') status = (GATHER_TXT[o.sub] || 'Gathering') + (e.carry.amt > 0 ? ` · carrying ${Math.floor(e.carry.amt)}/${e.capacity()}` : '');
        else status = STATUS[o.type] || '';
        if (e.stance === 'stand' && !e.isVillager) status += ' · Stand ground';
      } else if (e.kind === 'building') {
        if (!e.built) status = `Under construction ${Math.floor(e.progress * 100)}%`;
        else if (e.blockedPop) status = '<span class="warn">Population limit reached: build Houses!</span>';
        else if (e.queue.length) { const q = e.queue[0]; status = `${q.kind === 'unit' ? 'Training' : 'Researching'} ${q.kind === 'unit' ? UNITS[q.key].name : TECHS[q.key].name}: ${Math.floor(q.progress * 100)}%`; }
        else if (e.def.isFarm) status = e.farmWorker && e.farmWorker.alive ? 'Being farmed' : 'Idle: assign a villager';
        else if (e.def.wonder && W.wonderTimer && W.wonderTimer.b === e) status = `Victory in ${fmtTime(W.wonderTimer.t)}`;
        else if (e.def.market) status = 'Trade 100 resources for gold';
        else status = e.def.desc.length < 70 ? e.def.desc : '';
        const qp = $('q-prog'); if (qp && e.queue[0]) qp.style.height = (Math.min(1, e.queue[0].progress) * 100) + '%';
      }
    }
    $('s-hptxt').textContent = hpTxt;
    $('s-status').innerHTML = status;
  }
  buildMulti(panel, sel) {
    const groups = new Map();
    for (const e of sel) { const t = e.type || e.rkind; if (!groups.has(t)) groups.set(t, []); groups.get(t).push(e); }
    const wrap = h('div', 'sel-multi');
    const head = h('div', 'mg-head', `${sel.length} selected`);
    wrap.appendChild(head);
    const grid = h('div', 'mg-grid');
    for (const [t, list] of groups) {
      const e = list[0];
      const el = h('div', 'mg');
      el.dataset.type = t;
      el.innerHTML = `<img src="${this.portrait(e)}"><span class="mgc">${list.length}</span><div class="mhp"><i></i></div>`;
      el.dataset.tip = e.def ? e.def.name : t;
      el.dataset.tipBody = '<div class="tt-desc">Click: select only these · Shift-click: deselect</div>';
      el.onclick = (ev) => {
        this.hideTip();
        if (ev.shiftKey) this.g.input.select(this.g.sel.filter(x => (x.type || x.rkind) !== t));
        else this.g.input.select(list);
      };
      grid.appendChild(el);
    }
    wrap.appendChild(grid);
    panel.appendChild(wrap);
  }

  // ------------------------------------------------------------------ commands
  primaryOf(sel) {
    const own = sel.filter(e => e.owner === this.g.human);
    if (!own.length) return null;
    if (own.every(e => e.kind === 'unit' && e.isVillager)) return { kind: 'villager', list: own };
    const units = own.filter(e => e.kind === 'unit');
    if (units.length) return { kind: 'army', list: units };
    const b = own[0];
    return { kind: 'building', list: own.filter(x => x.type === b.type), b };
  }
  computeCommands() {
    const g = this.g, W = g.world, p = W.players[g.human];
    const cmds = new Array(15).fill(null);
    const pr = this.primaryOf(g.sel);
    if (!pr) return cmds;
    if (pr.kind === 'villager') {
      VILLAGER_GRID.forEach((type, i) => {
        const def = BUILDINGS[type];
        const cost = p.buildingCost(type);
        const locked = p.age < def.age;
        cmds[i] = {
          icon: g.renderer.renderIcon('building', type, p.color, 96), name: def.name, desc: def.desc, cost, time: def.time,
          locked, lockTxt: `Requires ${AGES[def.age].name}`, afford: p.canAfford(cost),
          action: () => this.tryBuild(type),
        };
      });
    } else if (pr.kind === 'army') {
      const mil = pr.list.filter(u => !u.isAnimal);
      cmds[0] = { icon: iconURL('attackMove'), name: 'Attack Move', desc: 'Move to a location, engaging every enemy met along the way.', action: () => g.input.beginAttackMove() };
      cmds[1] = { icon: iconURL('stop'), name: 'Stop', desc: 'Halt all current orders.', action: () => { W.commandStop(pr.list); g.audio.play('command'); } };
      if (mil.length) {
        const stand = mil.every(u => u.stance === 'stand');
        cmds[2] = { icon: iconURL(stand ? 'standGround' : 'stance'), name: stand ? 'Stance: Stand Ground' : 'Stance: Aggressive', desc: stand ? 'Units hold position and only fight enemies in range. Click to switch to Aggressive.' : 'Units chase nearby enemies. Click to switch to Stand Ground.', active: stand, action: () => { for (const u of mil) u.stance = stand ? 'aggressive' : 'stand'; g.audio.play('command'); this.cmdSig = ''; } };
        if (mil.some(u => !u.isCav && !u.isSiege)) cmds[3] = { icon: iconURL('garrison'), name: 'Garrison', desc: 'Enter the nearest Town Center, Keep or Tower. Garrisoned units add arrows.', action: () => this.garrisonNearest(mil) };
      }
      cmds[14] = { icon: iconURL('delete'), name: 'Delete', desc: 'Dismiss the selected units.', danger: true, action: () => this.deleteSel() };
    } else {
      const b = pr.b, list = pr.list;
      if (!b.built) {
        cmds[14] = { icon: iconURL('delete'), name: 'Cancel Construction', desc: 'Cancel and refund the unspent cost.', danger: true, action: () => this.deleteSel() };
        return cmds;
      }
      let i = 0;
      if (b.def.trains) for (const type of p.trainList(b.type)) {
        const def = UNITS[type];
        const cost = p.unitCost(type);
        const n = list.reduce((a, x) => a + x.queue.filter(q => q.key === type).length, 0);
        cmds[i++] = {
          icon: g.renderer.renderIcon('unit', type === 'villager' ? 'villager_m_none' : type, p.color, 96), name: def.name, desc: def.desc, cost, time: def.time, pop: def.pop,
          counters: def.counters, weakTo: def.weakTo, unique: def.unique, count: n,
          locked: p.age < def.age, lockTxt: `Requires ${AGES[def.age].name}`, afford: p.canAfford(cost),
          action: (shift) => { for (let k = 0; k < (shift ? 5 : 1); k++) if (!this.train(list, type)) break; },
          rightClick: () => this.cancelLast(list, type),
        };
      }
      if (b.def.research) {
        i = Math.max(i, 5);
        for (const key of b.def.research) {
          const t = TECHS[key];
          if (p.techs.has(key)) continue;
          if (t.ageUp !== undefined && t.age !== p.age) continue;
          const researching = p.researching.has(key);
          const cost = p.techCost(key);
          cmds[i++] = {
            icon: iconURL(t.icon), name: t.name, desc: t.desc, cost, time: t.time, tech: true, researching,
            locked: p.age < t.age, lockTxt: `Requires ${AGES[t.age].name}`, afford: p.canAfford(cost),
            disabled: researching || (t.ageUp !== undefined && p.researchingAge()),
            action: () => this.research(list, key),
          };
          if (i >= 14) break;
        }
      }
      if (b.def.market) {
        const prices = W.marketPrices;
        ['food', 'wood', 'stone'].forEach((r, k) => {
          const buy = Math.round(prices[r]), sell = Math.round(prices[r] * 0.7);
          cmds[k] = { icon: iconURL('buy'), sub: this.resIcons[r], name: `Buy 100 ${RES_NAMES[r]}`, desc: `Spend ${buy} gold for 100 ${RES_NAMES[r]}. Price rises with each purchase.`, cost: { gold: buy }, afford: p.res.gold >= buy, action: () => { if (W.marketBuy(p, r)) g.audio.play('coin'); else this.error(`Not enough gold`); } };
          cmds[5 + k] = { icon: iconURL('sell'), sub: this.resIcons[r], name: `Sell 100 ${RES_NAMES[r]}`, desc: `Receive ${sell} gold for 100 ${RES_NAMES[r]}. Price falls with each sale.`, cost: { [r]: 100 }, afford: p.res[r] >= 100, action: () => { if (W.marketSell(p, r)) g.audio.play('coin'); else this.error(`Not enough ${RES_NAMES[r].toLowerCase()}`); } };
        });
      }
      if (b.type === 'townCenter') {
        const ringing = W.buildings.some(x => x.alive && x.owner === g.human && x.garrisoned.some(u => u.isVillager));
        cmds[10] = { icon: iconURL(ringing ? 'bellOff' : 'bell'), name: ringing ? 'All Clear' : 'Ring the Town Bell', desc: ringing ? 'Send sheltered villagers back to work.' : 'Villagers rush into nearby Town Centers, Keeps and Towers. Each pair of garrisoned units adds an arrow.', action: () => { W.ringBell(g.human); this.cmdSig = ''; } };
      }
      if (b.def.garrison && b.garrisoned.length) cmds[12] = { icon: iconURL('ungarrison'), name: `Release Garrison (${b.garrisoned.length})`, desc: 'Send all garrisoned units out.', action: () => { for (const x of list) for (const u of [...x.garrisoned]) W.ungarrisonUnit(u, x); g.audio.play('command'); } };
      if (b.def.trains) cmds[13] = { icon: iconURL('rally'), name: 'Set Rally Point', desc: 'Right-click the ground (or a resource) with this building selected to set where new units gather.', action: () => g.input.beginRally() };
      if (b.type !== 'townCenter' || W.buildings.filter(x => x.alive && x.owner === g.human && x.def.landmark).length > 1) cmds[14] = { icon: iconURL('delete'), name: 'Delete Building', desc: 'Demolish this building.', danger: true, action: () => this.deleteSel() };
    }
    return cmds;
  }
  renderCommands() {
    const cmds = this.computeCommands();
    this.cmds = cmds;
    const sig = cmds.map(c => c ? `${c.name}${c.locked ? 1 : 0}${c.afford === false ? 0 : 1}${c.disabled ? 1 : 0}${c.count || ''}${c.active ? 1 : 0}${c.researching ? 1 : 0}` : '-').join('|');
    if (sig === this.cmdSig) return;
    this.cmdSig = sig;
    cmds.forEach((c, i) => {
      const el = this.cmdEls[i];
      if (!c) { el.className = 'cmd empty'; el.querySelector('img').removeAttribute('src'); el.querySelector('.cnt').textContent = ''; return; }
      el.className = 'cmd' + (c.locked ? ' locked' : '') + (c.afford === false ? ' poor' : '') + (c.disabled ? ' disabled' : '') + (c.active ? ' active' : '') + (c.danger ? ' danger' : '') + (c.tech ? ' tech' : '');
      const img = el.querySelector('img');
      if (img.getAttribute('src') !== c.icon) img.src = c.icon;
      el.querySelector('.cnt').textContent = c.count ? c.count : '';
      el.querySelector('.lock').innerHTML = c.sub ? `<img src="${c.sub}">` : '';
      el.classList.toggle('has-sub', !!c.sub);
    });
  }
  runCmd(i, shift = false) {
    const c = this.cmds[i];
    if (!c) return false;
    if (c.locked) { this.error(c.lockTxt); return true; }
    if (c.disabled) { this.error(c.researching ? 'Already researching' : 'Another age advancement is in progress'); return true; }
    c.action(shift);
    this.cmdSig = '';
    this.tick = 0;
    const el = this.cmdEls[i];
    el.classList.remove('pressed'); void el.offsetWidth; el.classList.add('pressed');
    return true;
  }
  hotkey(key, shift) {
    const i = GRID_KEYS.indexOf(key.toUpperCase());
    if (i < 0) return false;
    if (!this.cmds[i]) return false;
    return this.runCmd(i, shift);
  }

  tryBuild(type) {
    const g = this.g, p = g.world.players[g.human];
    const cost = p.buildingCost(type);
    if (!p.canAfford(cost)) { this.error(this.missingText(p, cost)); return; }
    g.input.beginPlacement(type);
    g.audio.play('click');
  }
  train(list, type) {
    const g = this.g, W = g.world, p = W.players[g.human];
    const cost = p.unitCost(type);
    if (!p.canAfford(cost)) { this.error(this.missingText(p, cost)); return false; }
    const b = [...list].filter(x => x.built && x.queue.length < 6).sort((a, c) => a.queue.length - c.queue.length)[0];
    if (!b) { this.error('Production queue is full'); return false; }
    if (!W.queueUnit(b, type)) { this.error('Cannot train that now'); return false; }
    g.audio.play('click');
    if (p.pop >= p.popCap && p.popCap < 200) this.notify('Population limit reached: build more Houses!', 'warn', 'house');
    this.selSig = '';
    return true;
  }
  cancelLast(list, type) {
    for (const b of list) for (let i = b.queue.length - 1; i >= 0; i--) if (b.queue[i].key === type) { this.g.world.cancelQueue(b, i); this.selSig = ''; this.g.audio.play('click'); return; }
  }
  research(list, key) {
    const g = this.g, W = g.world, p = W.players[g.human];
    const cost = p.techCost(key);
    if (!p.canAfford(cost)) { this.error(this.missingText(p, cost)); return; }
    const b = [...list].filter(x => x.built && x.queue.length < 6).sort((a, c) => a.queue.length - c.queue.length)[0];
    if (!b || !W.queueTech(b, key)) { this.error('Cannot research that now'); return; }
    g.audio.play('click');
    this.selSig = '';
  }
  garrisonNearest(units) {
    const W = this.g.world;
    const cx = units.reduce((a, u) => a + u.x, 0) / units.length, cz = units.reduce((a, u) => a + u.z, 0) / units.length;
    const b = W.nearestBuilding(this.g.human, cx, cz, x => x.built && x.def.garrison && x.garrisoned.length < x.def.garrison);
    if (!b) { this.error('No building to garrison in'); return; }
    W.commandGarrison(units, b);
    this.g.audio.play('command');
  }
  deleteSel() {
    const g = this.g;
    for (const e of g.sel) if (e.owner === g.human && (e.kind === 'unit' || e.kind === 'building')) {
      if (e.kind === 'building' && e.type === 'townCenter' && g.world.buildings.filter(x => x.alive && x.owner === g.human && x.def.landmark).length <= 1) continue;
      g.world.deleteEntity(e);
    }
    g.input.select([]);
  }
  missingText(p, cost) {
    const m = p.missing(cost);
    const k = Object.keys(m)[0];
    return k ? `Need ${m[k]} more ${RES_NAMES[k].toLowerCase()}` : '';
  }
  error(msg) {
    this.g.audio.play('error');
    this.notify(msg, 'error');
  }

  // ------------------------------------------------------------------ tooltips
  costHTML(cost, p) {
    let s = '';
    for (const k of RES) if (cost[k]) s += `<span class="cost ${p && p.res[k] < cost[k] ? 'short' : ''}"><img src="${this.resIcons[k]}">${cost[k]}</span>`;
    return s;
  }
  showCmdTip(i, el) {
    const c = this.cmds[i];
    if (!c) { this.hideTip(); return; }
    const p = this.g.world.players[this.g.human];
    let html = `<div class="tt-title">${c.name}<span class="tt-key">${GRID_KEYS[i]}</span></div>`;
    if (c.cost) html += `<div class="tt-cost">${this.costHTML(c.cost, p)}${c.time ? `<span class="cost time">⌛ ${c.time}s</span>` : ''}${c.pop ? `<span class="cost"><img src="${this.resIcons.pop}">${c.pop}</span>` : ''}</div>`;
    if (c.locked) html += `<div class="tt-lock">🔒 ${c.lockTxt}</div>`;
    html += `<div class="tt-desc">${c.desc || ''}</div>`;
    if (c.counters) html += `<div class="tt-ctr"><span class="good">Strong vs: ${c.counters}</span><span class="bad">Weak vs: ${c.weakTo}</span></div>`;
    if (c.unique) html += `<div class="tt-unique">★ Faction unique unit</div>`;
    if (c.rightClick && !this.g.touchUI) html += `<div class="tt-hint">Shift-click: queue 5 · Right-click: cancel one</div>`;
    else if (c.rightClick) html += `<div class="tt-hint">Tap a queued unit in the selection panel to cancel it</div>`;
    this.showTip(html, el);
  }
  showTip(html, el) {
    this.tipToken = (this.tipToken || 0) + 1;
    const t = $('tooltip');
    t.innerHTML = html;
    t.classList.add('show');
    const r = el.getBoundingClientRect();
    const tw = t.offsetWidth, th = t.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2, y = r.top - th - 10;
    if (y < 4) y = r.bottom + 10;
    x = Math.max(6, Math.min(window.innerWidth - tw - 6, x));
    t.style.left = x + 'px'; t.style.top = y + 'px';
  }
  hideTip() { $('tooltip').classList.remove('show'); }

  // ------------------------------------------------------------------ notifications
  notify(text, kind = 'info', icon = null, opts = {}) {
    const box = $('alerts');
    if (this.alerts.length && this.alerts[this.alerts.length - 1].text === text) {
      const a = this.alerts[this.alerts.length - 1];
      a.t = 0; a.el.classList.remove('bump'); void a.el.offsetWidth; a.el.classList.add('bump');
      return;
    }
    const el = h('div', 'alert ' + kind);
    let ic = '';
    if (icon) ic = `<img src="${icon.startsWith('data:') ? icon : this.g.renderer.renderIcon('building', icon, this.g.world ? this.g.world.players[this.g.human].color : '#2d6fe0', 64)}">`;
    el.innerHTML = `${ic}<span>${text}</span>`;
    if (opts.onClick) { el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer'; el.onclick = opts.onClick; }
    box.appendChild(el);
    const a = { el, text, t: 0, life: opts.life || (kind === 'error' ? 2.2 : 4.5) };
    this.alerts.push(a);
    const max = document.body.classList.contains('compact') ? 3 : 5;
    while (this.alerts.length > max) { const o = this.alerts.shift(); o.el.remove(); }
    this.positionOverlays();
  }
  updateAlerts(dt) {
    for (const a of this.alerts) {
      a.t += dt;
      if (a.t > a.life && !a.dead) { a.dead = true; a.el.classList.add('out'); setTimeout(() => a.el.remove(), 400); }
    }
    this.alerts = this.alerts.filter(a => !a.dead);
  }
  announceAge(age, faction) {
    const el = $('age-announce');
    el.innerHTML = `<div class="aa-banner"><div class="aa-num">${AGE_NUM[age]}</div><div class="aa-title">${AGES[age].name}</div><div class="aa-desc">${AGES[age].desc}</div></div>`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this._aaT);
    this._aaT = setTimeout(() => el.classList.remove('show'), 4200);
  }
  xpToast(text, xp) {
    const el = h('div', 'xp-toast', `<b>+${xp} XP</b><span>${text}</span>`);
    const box = $('xp-toasts');
    box.appendChild(el);
    const live = [...box.querySelectorAll('.xp-toast:not(.out)')];
    const keep = document.body.classList.contains('compact') ? 2 : 3;
    for (let i = 0; i < live.length - keep; i++) { live[i].classList.add('out'); setTimeout(() => live[i].remove(), 500); }
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3200);
  }
  achievementToast(a) {
    const el = h('div', 'ach-toast', `<div class="ach-ic">🏆</div><div><small>Achievement unlocked</small><b>${a.name}</b><span>${a.desc}</span></div>`);
    $('xp-toasts').appendChild(el);
    this.g.audio.play('levelup');
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 4800);
  }

  // ------------------------------------------------------------------ victory timers
  renderTimers() {
    const W = this.g.world, box = $('timers');
    let html = '';
    if (W.wonderTimer) {
      const p = W.players[W.wonderTimer.b.owner];
      html += `<div class="vt" style="--c:${p.color}"><b>${p.name}</b> Wonder victory in <span>${fmtTime(Math.max(0, W.wonderTimer.t))}</span></div>`;
    }
    if (W.shrineTimer) {
      const p = W.players.find(x => x.team === W.shrineTimer.team);
      html += `<div class="vt" style="--c:${p.color}"><b>${p.name}</b> holds every Shrine: victory in <span>${fmtTime(Math.max(0, W.shrineTimer.t))}</span></div>`;
    }
    if (W.shrines.length) {
      html += `<div class="shrine-row">${W.shrines.map(s => `<i style="background:${s.owner >= 0 ? W.players[s.owner].color : 'rgba(127,224,255,0.25)'}" data-tip="Sacred Shrine"></i>`).join('')}</div>`;
    }
    if (html !== this._timersHTML) { this._timersHTML = html; box.innerHTML = html; }
  }

  // ------------------------------------------------------------------ objectives
  renderObjectives(force = false) {
    const g = this.g, list = g.objectives || [];
    const box = $('objectives');
    const sig = list.map(o => `${o.text}${o.done ? 1 : 0}${o.progress || ''}`).join('|') + (g.objCollapsed ? 'c' : '') + (g.touchUI ? 't' : '');
    if (!force && sig === this._objSig) return;
    this._objSig = sig;
    if (!list.length) { box.style.display = 'none'; return; }
    box.style.display = '';
    const active = list.find(o => !o.done);
    const done = list.filter(o => o.done).length;
    const shown = g.objCollapsed ? (active ? [active] : []) : list;
    const hint = active && ((g.touchUI && active.thint) || active.hint);
    box.classList.toggle('collapsed', !!g.objCollapsed);
    box.innerHTML = `<div class="obj-head"><span class="obj-title">${g.objTitle || 'Objectives'}</span><span class="obj-tog"><small>${done}/${list.length}</small> ${g.objCollapsed ? '▸' : '▾'}</span></div>` +
      shown.map(o => `<div class="obj ${o.done ? 'done' : ''} ${o === active ? 'active' : ''}"><i></i><span>${o.text}${o.progress ? ` <small>${o.progress}</small>` : ''}</span>${o.xp ? `<em>+${o.xp}</em>` : ''}</div>`).join('') +
      (!g.objCollapsed && hint ? `<div class="obj-hint">${hint}</div>` : '');
    box.onclick = (e) => {
      if (!g.objCollapsed && !e.target.closest('.obj-head')) return;
      g.objCollapsed = !g.objCollapsed;
      this.objOpenedAt = g.objCollapsed ? 0 : performance.now();
      this.renderObjectives(true);
      this.positionOverlays();
    };
  }

  // ------------------------------------------------------------------ decree
  renderDecree() {
    const g = this.g, p = g.world.players[g.human];
    const box = $('decree');
    const pd = p.pendingDecree;
    if (!pd) { if (this.decreeShown) { box.classList.remove('show'); this.decreeShown = null; } return; }
    if (this.decreeShown !== pd) {
      this.decreeShown = pd;
      box.innerHTML = `<div class="dc-title">Royal Decree</div><div class="dc-sub">The ${AGES[pd.age].name} dawns. Choose a boon for your realm.</div>
        <div class="dc-cards">${pd.choices.map((c, i) => `<button class="dc-card" data-i="${i}"><b>${c.name}</b><span>${c.desc}</span></button>`).join('')}</div><div class="dc-timer"><i id="dc-bar"></i></div>`;
      box.querySelectorAll('.dc-card').forEach(b => b.onclick = () => { g.world.applyDecree(p, pd.choices[+b.dataset.i]); g.audio.play('research'); this.notify(`Decree proclaimed: ${pd.choices[+b.dataset.i].name}`, 'good'); });
      box.classList.add('show');
    }
    if (!g.paused && !g.adPause) pd.t -= 0.1 * g.speed;
    const bar = $('dc-bar'); if (bar) bar.style.width = Math.max(0, pd.t / 25 * 100) + '%';
    if (pd.t <= 0) g.world.applyDecree(p, pd.choices[0]);
  }

  // ------------------------------------------------------------------ overlay extras (2D canvas over the 3D view)
  drawOverlayExtras(ctx) {
    const g = this.g, inp = g.input, r = g.renderer;
    // rally point of selected own production building
    const b = g.sel.length === 1 && g.sel[0].kind === 'building' && g.sel[0].owner === g.human ? g.sel[0] : null;
    if (b && b.rally) {
      const map = g.world.map;
      const a = r.project(b.x, map.groundAt(b.x, b.z) + 1, b.z), c = r.project(b.rally.x, map.groundAt(b.rally.x, b.rally.z), b.rally.z);
      if (a.z < 1 && c.z < 1) {
        ctx.save(); ctx.setLineDash([6, 5]); ctx.lineDashOffset = -performance.now() / 50;
        ctx.strokeStyle = 'rgba(255,230,140,0.85)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#5a3a1a'; ctx.fillRect(c.x - 1, c.y - 22, 2.5, 22);
        ctx.fillStyle = g.world.players[g.human].color; ctx.beginPath(); ctx.moveTo(c.x + 1, c.y - 22); ctx.lineTo(c.x + 15, c.y - 18); ctx.lineTo(c.x + 1, c.y - 13); ctx.fill();
      }
    }
    // drag box
    if (inp.box) {
      const { x0, y0, x1, y1 } = inp.box;
      ctx.fillStyle = 'rgba(120,220,140,0.12)'; ctx.strokeStyle = 'rgba(160,255,170,0.9)'; ctx.lineWidth = 1.2;
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.strokeRect(Math.min(x0, x1) + 0.5, Math.min(y0, y1) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0));
    }
  }

  // placement / mode hint bar
  setHint(text, cancel = false) {
    const el = $('hint');
    if (!text) { el.classList.remove('show'); this.positionOverlays(); return; }
    el.innerHTML = `<span>${text}</span>${cancel ? '<button class="hint-x">✕ Cancel</button>' : ''}`;
    const x = el.querySelector('.hint-x');
    if (x) x.onclick = () => { this.g.audio.play('click'); this.g.input.cancelModes(); };
    el.classList.add('show');
    this.positionOverlays();
  }
}

function st(icon, val, tip) { return `<span class="stat" data-tip="${tip}"><img src="${iconURL(icon, 32, false)}">${val}</span>`; }
function rname(r) {
  if (r.rkind === 'tree') return r.species === 'pine' ? 'Pine Tree' : r.species === 'birch' ? 'Birch Tree' : 'Oak Tree';
  if (r.rkind === 'berry') return 'Berry Bush';
  if (r.rkind === 'gold') return 'Gold Vein';
  if (r.rkind === 'stone') return 'Stone Outcrop';
  if (r.rkind === 'carcass') return r.animal ? `${r.animal[0].toUpperCase() + r.animal.slice(1)} carcass` : 'Carcass';
  return 'Resource';
}
export { ECO_BUILD, SDK_CONFIG };
