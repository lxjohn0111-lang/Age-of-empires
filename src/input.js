// Mouse, keyboard and touch input: camera control, selection, smart commands, placement, hotkeys and control groups.
import { BUILDINGS } from './game/defs.js';
import { cursorCSS } from './ui/icons.js';
import { clamp, dist } from './util.js';

export class Input {
  constructor(game, canvas) {
    this.g = game;
    this.c = canvas;
    this.mx = -1; this.my = -1; this.inside = false;
    this.keys = new Set();
    this.box = null;
    this.down = null;
    this.mode = null; // {type:'place', building} | {type:'attackMove'} | {type:'rally'}
    this.groups = {};
    this.lastGroupKey = { k: null, t: 0 };
    this.lastClick = { t: 0, e: null };
    this.idleIdx = 0;
    this.hoverDirty = true;
    this.touches = new Map();
    this.cursor = '';
    this.bind();
  }

  get playing() { return this.g.state === 'playing' && !this.g.paused; }
  get human() { return this.g.human; }
  get W() { return this.g.world; }
  get R() { return this.g.renderer; }

  bind() {
    const c = this.c;
    c.addEventListener('pointerdown', e => this.onDown(e));
    window.addEventListener('pointermove', e => this.onMove(e));
    window.addEventListener('pointerup', e => this.onUp(e));
    window.addEventListener('pointercancel', e => {
      this.touches.delete(e.pointerId);
      if (this.tbox) { this.tbox = false; this.box = null; }
      clearTimeout(this.lpTimer);
    });
    // the first touch anywhere switches the interface texts to touch wording
    window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !this.g.touchUI) this.g.setTouchUI(); }, true);
    c.addEventListener('wheel', e => { e.preventDefault(); if (this.g.state !== 'playing') return; const cam = this.R.cam; cam.tdist = clamp(cam.tdist * (1 + Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * 0.0012)), cam.min, cam.max); }, { passive: false });
    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('mouseleave', () => { this.inside = false; });
    document.addEventListener('mouseenter', () => { this.inside = true; });
    window.addEventListener('blur', () => { this.keys.clear(); this.inside = false; });
    window.addEventListener('keydown', e => this.onKey(e));
    window.addEventListener('keyup', e => { this.keys.delete(e.key); });
  }

  canvasPos(e) {
    const r = this.c.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  // ------------------------------------------------------------------ pointer
  onDown(e) {
    this.g.audio.init();
    if (e.pointerType === 'touch') return this.touchDown(e);
    if (!this.playing) return;
    const [x, y] = this.canvasPos(e);
    this.mx = x; this.my = y;
    if (e.button === 1) { e.preventDefault(); this.down = { x, y, button: 1, cx: this.R.cam.x, cz: this.R.cam.z }; return; }
    if (e.button === 2) { this.rightClick(x, y, e.shiftKey); return; }
    if (e.button !== 0) return;
    if (this.mode) { this.modeClick(x, y, e.shiftKey); return; }
    this.down = { x, y, button: 0, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey };
  }
  onMove(e) {
    if (e.pointerType === 'touch') return this.touchMove(e);
    const [x, y] = this.canvasPos(e);
    this.mx = x; this.my = y; this.inside = true;
    this.hoverDirty = true;
    if (!this.down) return;
    if (this.down.button === 1) {
      const cam = this.R.cam, k = cam.dist / this.R.h * 1.5;
      cam.x = this.down.cx - (x - this.down.x) * k;
      cam.z = this.down.cz - (y - this.down.y) * k;
      return;
    }
    if (this.down.button === 0 && (Math.abs(x - this.down.x) > 6 || Math.abs(y - this.down.y) > 6)) {
      this.box = { x0: this.down.x, y0: this.down.y, x1: x, y1: y };
    }
  }
  onUp(e) {
    if (e.pointerType === 'touch') return this.touchUp(e);
    const d = this.down;
    this.down = null;
    if (!d || !this.playing) { this.box = null; return; }
    if (d.button !== 0) return;
    if (this.box) { this.boxSelect(this.box, d.shift); this.box = null; return; }
    this.clickSelect(d.x, d.y, d.shift, d.ctrl);
  }

  // ------------------------------------------------------------------ touch (one finger: pan / tap, two fingers: pinch zoom)
  touchDown(e) {
    const [x, y] = this.canvasPos(e);
    this.touches.set(e.pointerId, { x, y, sx: x, sy: y, t: performance.now() });
    clearTimeout(this.lpTimer);
    if (this.touches.size === 1) {
      this.tpan = { cx: this.R.cam.x, cz: this.R.cam.z, x, y, moved: false };
      // long-press without moving, then drag: box selection
      if (this.playing && !this.mode) this.lpTimer = setTimeout(() => {
        if (!this.tpan || this.tpan.moved || this.touches.size !== 1 || !this.playing) return;
        this.tbox = true;
        this.box = { x0: x, y0: y, x1: x, y1: y };
        try { if (navigator.vibrate) navigator.vibrate(15); } catch (err) { /* ignore */ }
      }, 380);
    }
    if (this.touches.size === 2) {
      if (this.tbox) { this.tbox = false; this.box = null; }
      const [a, b] = [...this.touches.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.R.cam.tdist };
    }
  }
  touchMove(e) {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    const [x, y] = this.canvasPos(e);
    t.x = x; t.y = y;
    if (this.tbox && this.box && this.touches.size === 1) { this.box.x1 = x; this.box.y1 = y; return; }
    if (this.touches.size === 2 && this.pinch) {
      const [a, b] = [...this.touches.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.R.cam.tdist = clamp(this.pinch.dist * this.pinch.d / Math.max(20, d), this.R.cam.min, this.R.cam.max);
      if (this.tpan) this.tpan.moved = true;
      return;
    }
    if (this.tpan && this.touches.size === 1) {
      if (Math.hypot(x - this.tpan.x, y - this.tpan.y) > 12) this.tpan.moved = true;
      if (this.tpan.moved && !this.mode) {
        const cam = this.R.cam, k = cam.dist / this.R.h * 1.5;
        cam.x = this.tpan.cx - (x - this.tpan.x) * k;
        cam.z = this.tpan.cz - (y - this.tpan.y) * k;
      }
      if (this.mode && this.mode.type === 'place') { this.mx = x; this.my = y; this.hoverDirty = true; }
    }
  }
  touchUp(e) {
    const t = this.touches.get(e.pointerId);
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = null;
    clearTimeout(this.lpTimer);
    if (this.tbox && t) {
      const b = this.box;
      this.tbox = false; this.box = null;
      if (this.touches.size === 0) this.tpan = null;
      if (!b || !this.playing) return;
      // a long press that did not drag selects what is under the finger (or clears the selection on open ground)
      if (Math.abs(b.x1 - b.x0) < 12 && Math.abs(b.y1 - b.y0) < 12) this.clickSelect(b.x0, b.y0, false, false);
      else this.boxSelect(b, false);
      return;
    }
    if (!t || !this.playing) return;
    if (this.tpan && !this.tpan.moved && this.touches.size === 0) {
      const x = t.x, y = t.y;
      this.mx = x; this.my = y;
      if (this.mode) { this.modeClick(x, y, false); return; }
      const hit = this.pick(x, y);
      const own = this.g.sel.filter(s => s.owner === this.human && s.kind === 'unit');
      const prodSel = this.g.sel.length && this.g.sel[0].kind === 'building' && this.g.sel[0].owner === this.human;
      if (hit && hit.owner === this.human && hit.kind === 'unit') this.clickSelect(x, y, false, false);
      else if (own.length || (prodSel && !(hit && hit.owner === this.human))) this.rightClick(x, y, false);
      else this.clickSelect(x, y, false, false);
    }
    if (this.touches.size === 0) this.tpan = null;
  }

  // ------------------------------------------------------------------ picking
  pick(sx, sy) {
    const W = this.W, R = this.R, map = W.map;
    let best = null, bestScore = 1;
    for (const u of R.visibleUnits || []) {
      const gy = map.groundAt(u.x, u.z);
      const hgt = u.def.height || 1.2;
      const p0 = R.project(u.x, gy, u.z), p1 = R.project(u.x, gy + hgt, u.z);
      const size = Math.abs(p0.y - p1.y);
      const cx = p0.x, cy = (p0.y + p1.y) / 2;
      const rx = Math.max(10, size * (u.isCav || u.isSiege ? 0.75 : 0.45)), ry = Math.max(12, size * 0.65);
      const d = Math.hypot((sx - cx) / rx, (sy - cy) / ry);
      const score = d + (u.owner === this.human ? 0 : -0.05);
      if (d < 1 && score < bestScore) { bestScore = score; best = u; }
    }
    if (best) return best;
    let bd = 1e9;
    for (const [b, grp] of R.bmeshes || []) {
      if (!grp.visible || !b.alive) continue;
      const y0 = grp.position.y;
      const top = (grp.userData.model.height || 3) * (b.built ? 0.85 : Math.max(0.25, b.progress)) + 0.3;
      const d = R.rayHitsBox(sx, sy, b.tx + 0.1, y0 - 0.2, b.tz + 0.1, b.tx + b.size - 0.1, y0 + (b.def.isFarm ? 0.4 : top), b.tz + b.size - 0.1);
      if (d !== null && d < bd) { bd = d; best = b; }
    }
    for (const s of W.shrines) {
      if (!this.g.fog.isExplored(s.x, s.z)) continue;
      const y0 = map.groundAt(s.x, s.z);
      const d = R.rayHitsBox(sx, sy, s.x - 1.5, y0, s.z - 1.5, s.x + 1.5, y0 + 3.5, s.z + 1.5);
      if (d !== null && d < bd) { bd = d; best = s; }
    }
    const gp = R.screenToGround(sx, sy);
    for (const r of W.resources) {
      if (!r.alive || Math.abs(r.x - gp.x) > 7 || Math.abs(r.z - gp.z) > 7) continue;
      if (!this.g.fog.isExplored(r.x, r.z)) continue;
      const y0 = map.groundAt(r.x, r.z);
      let d = null;
      if (r.rkind === 'tree') { if (r.felled) d = R.rayHitsBox(sx, sy, r.x - 0.6, y0, r.z - 0.6, r.x + 0.6, y0 + 0.6, r.z + 0.6); else d = R.rayHitsBox(sx, sy, r.x - 0.5, y0, r.z - 0.5, r.x + 0.5, y0 + 3 * r.scale, r.z + 0.5); }
      else if (r.size === 3) d = R.rayHitsBox(sx, sy, r.tx, y0 - 0.2, r.tz, r.tx + 3, y0 + 1.3, r.tz + 3);
      else if (r.rkind === 'berry') d = R.rayHitsBox(sx, sy, r.x - 0.55, y0, r.z - 0.55, r.x + 0.55, y0 + 0.9, r.z + 0.55);
      else d = R.rayHitsBox(sx, sy, r.x - 0.6, y0, r.z - 0.6, r.x + 0.6, y0 + 0.7, r.z + 0.6);
      if (d !== null && d < bd - 0.5) { bd = d; best = r; }
    }
    return best;
  }

  // ------------------------------------------------------------------ selection
  select(list, add = false, sound = true) {
    const g = this.g;
    if (!add) for (const e of g.sel) e.selected = false;
    const set = add ? new Set(g.sel) : new Set();
    for (const e of list) if (e && e.alive) set.add(e);
    g.sel = [...set];
    for (const e of g.sel) e.selected = true;
    this.g.hud.selSig = ''; this.g.hud.cmdSig = '';
    if (sound && g.sel.length) {
      const e = g.sel[0];
      if (e.kind === 'building') g.audio.play('selectBuilding');
      else if (g.sel.some(u => u.kind === 'unit' && !u.isVillager && !u.isAnimal)) g.audio.play('selectMil');
      else if (e.kind === 'unit') g.audio.play('select');
      else g.audio.play('click');
    }
  }
  clickSelect(x, y, shift, ctrl) {
    const e = this.pick(x, y);
    const now = performance.now();
    const dbl = e && this.lastClick.e === e && now - this.lastClick.t < 350;
    this.lastClick = { t: now, e };
    if (!e) { if (!shift) this.select([]); return; }
    if ((dbl || ctrl) && e.owner === this.human && e.kind !== 'resource') {
      const same = [];
      if (e.kind === 'unit') for (const u of this.R.visibleUnits) { if (u.owner === this.human && u.type === e.type) same.push(u); }
      else for (const [b, grp] of this.R.bmeshes) if (grp.visible && b.alive && b.owner === this.human && b.type === e.type) same.push(b);
      this.select(same, shift);
      return;
    }
    if (shift && e.owner === this.human && e.kind === 'unit' && this.g.sel.every(s => s.owner === this.human && s.kind === 'unit')) {
      if (e.selected) { e.selected = false; this.select(this.g.sel.filter(s => s !== e), false, false); }
      else this.select([e], true);
      return;
    }
    this.select([e]);
  }
  boxSelect(b, shift) {
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    const map = this.W.map;
    const out = [];
    for (const u of this.R.visibleUnits) {
      if (u.owner !== this.human) continue;
      const p = this.R.project(u.x, map.groundAt(u.x, u.z) + 0.6, u.z);
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) out.push(u);
    }
    // prefer military if box mixes soldiers and livestock
    const list = out.some(u => !u.isAnimal) ? out.filter(u => !u.isAnimal) : out;
    if (list.length) this.select(list, shift);
    else if (!shift) this.select([]);
  }
  selectIdleVillager() {
    if (!this.W) return;
    const idle = this.W.units.filter(u => u.alive && u.owner === this.human && u.isVillager && !u.garrison && u.order.type === 'idle');
    if (!idle.length) { this.g.hud.notify('No idle villagers', 'info'); return; }
    this.idleIdx = (this.idleIdx + 1) % idle.length;
    const u = idle[this.idleIdx];
    this.select([u]);
    this.R.centerOn(u.x, u.z);
  }
  focusTownCenter() {
    if (!this.W) return;
    const tcs = this.W.buildings.filter(b => b.alive && b.owner === this.human && (b.type === 'townCenter' || b.def.landmark));
    if (!tcs.length) return;
    this.tcIdx = ((this.tcIdx || 0) + 1) % tcs.length;
    const b = tcs[this.tcIdx];
    this.select([b]);
    this.R.centerOn(b.x, b.z);
  }

  // ------------------------------------------------------------------ commands
  rightClick(x, y, shift) {
    const g = this.g, W = this.W;
    if (this.mode) { this.cancelModes(); return; }
    const own = g.sel.filter(e => e.owner === this.human && e.alive);
    if (!own.length) return;
    const gp = this.R.screenToGround(x, y);
    const target = this.pick(x, y);
    const units = own.filter(e => e.kind === 'unit');
    if (units.length) {
      const r = W.commandSmart(units, target && target !== units[0] ? target : null, gp.x, gp.z, this.human);
      const col = r === 'attack' ? '#ff4030' : r === 'gather' || r === 'build' ? '#ffd050' : '#70ff90';
      this.R.marker(target && target.kind !== 'shrine' ? target.x : gp.x, target && target.kind !== 'shrine' ? target.z : gp.z, col);
      g.audio.play(r === 'attack' ? 'attackCmd' : 'command');
      if (target && target !== units[0]) { target.hitFlash = 0.25; }
      return;
    }
    // buildings: rally point
    const prod = own.filter(e => e.kind === 'building' && e.built && e.def.trains);
    if (prod.length) {
      const t = target && (target.kind === 'resource' || target.kind === 'building') ? target : null;
      for (const b of prod) b.rally = { x: t ? t.x : gp.x, z: t ? t.z : gp.z, target: t };
      this.R.marker(gp.x, gp.z, '#ffd050');
      g.audio.play('command');
    }
  }
  minimapCommand(x, z) {
    if (!this.playing) return;
    const own = this.g.sel.filter(e => e.owner === this.human && e.alive);
    const units = own.filter(e => e.kind === 'unit');
    if (units.length) { this.W.commandMove(units, x, z, this.keys.has('Control')); this.g.audio.play('command'); this.R.marker(x, z, '#70ff90'); }
    else for (const b of own) if (b.kind === 'building' && b.def.trains) { b.rally = { x, z, target: null }; this.g.audio.play('command'); }
  }

  // ------------------------------------------------------------------ modes
  beginPlacement(type) {
    this.cancelModes();
    this.mode = { type: 'place', building: type };
    this.R.setGhost(type, this.human);
    this.hoverDirty = true;
    this.g.hud.setHint(this.g.touchUI ? `<b>${BUILDINGS[type].name}</b> · Tap the ground to place it` : `<b>${BUILDINGS[type].name}</b> · Left-click to place · Shift to place several · Right-click / Esc to cancel`, true);
  }
  beginAttackMove() {
    this.cancelModes();
    this.mode = { type: 'attackMove' };
    this.g.hud.setHint(this.g.touchUI ? '<b>Attack Move</b> · Tap a destination' : '<b>Attack Move</b> · Left-click a destination · Right-click / Esc to cancel', true);
  }
  beginRally() {
    this.cancelModes();
    this.mode = { type: 'rally' };
    this.g.hud.setHint(this.g.touchUI ? '<b>Rally Point</b> · Tap the ground or a resource' : '<b>Rally Point</b> · Left-click the ground or a resource', true);
  }
  cancelModes() {
    if (this.mode && this.mode.type === 'place') this.R.setGhost(null);
    this.mode = null;
    this.g.hud.setHint(null);
  }
  placementCell(x, y) {
    const type = this.mode.building, s = BUILDINGS[type].size;
    const gp = this.R.screenToGround(x, y);
    const tx = Math.round(gp.x - s / 2), tz = Math.round(gp.z - s / 2);
    let ok = this.W.canPlace(type, tx, tz, this.human);
    if (ok) for (let z = tz; z < tz + s && ok; z += Math.max(1, s - 1)) for (let xx = tx; xx < tx + s; xx += Math.max(1, s - 1)) if (!this.g.fog.isExplored(xx + 0.5, z + 0.5)) { ok = false; break; }
    return { tx, tz, ok, s };
  }
  modeClick(x, y, shift) {
    const g = this.g, W = this.W, m = this.mode;
    if (m.type === 'place') {
      const { tx, tz, ok } = this.placementCell(x, y);
      if (!ok) { g.hud.error('Cannot build there'); return; }
      const p = W.players[this.human];
      const b = W.placeBuilding(this.human, m.building, tx, tz);
      if (!b) { g.hud.error(g.hud.missingText(p, p.buildingCost(m.building)) || 'Cannot build there'); return; }
      const vills = g.sel.filter(u => u.kind === 'unit' && u.isVillager && u.owner === this.human);
      if (vills.length) W.commandBuild(vills, b);
      g.audio.play('place', b.x, b.z);
      if (!(shift || this.keys.has('Shift')) || !p.canAfford(p.buildingCost(m.building))) this.cancelModes();
      return;
    }
    const gp = this.R.screenToGround(x, y);
    if (m.type === 'attackMove') {
      const units = g.sel.filter(e => e.kind === 'unit' && e.owner === this.human);
      const t = this.pick(x, y);
      if (t && t.owner >= 0 && W.isEnemy(this.human, t.owner)) W.commandAttack(units, t);
      else W.commandMove(units, gp.x, gp.z, true);
      this.R.marker(gp.x, gp.z, '#ff4030');
      g.audio.play('attackCmd');
      this.cancelModes();
      return;
    }
    if (m.type === 'rally') { this.rightClick(x, y, false); this.cancelModes(); }
  }

  // ------------------------------------------------------------------ keyboard
  onKey(e) {
    const g = this.g;
    const k = e.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Tab'].includes(k)) e.preventDefault();
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    g.audio.init();
    this.keys.add(k);
    if (k === 'Escape' || k === 'F10') {
      e.preventDefault();
      if (g.state === 'playing' && g.paused) { g.closePause(); return; }
      if (g.state !== 'playing') return;
      if (this.mode) { this.cancelModes(); return; }
      if (k === 'Escape' && g.sel.length) { this.select([]); return; }
      g.openPause();
      return;
    }
    if (!this.playing) return;
    if (e.ctrlKey || e.metaKey) {
      if (/^[0-9]$/.test(k)) { e.preventDefault(); this.groups[k] = g.sel.filter(s => s.owner === this.human); g.hud.notify(`Group ${k} assigned (${this.groups[k].length})`, 'info'); }
      return;
    }
    if (/^[0-9]$/.test(k)) {
      const grp = (this.groups[k] || []).filter(s => s.alive && !s.garrison);
      if (!grp.length) return;
      const now = performance.now();
      if (this.lastGroupKey.k === k && now - this.lastGroupKey.t < 400) {
        const cx = grp.reduce((a, s) => a + s.x, 0) / grp.length, cz = grp.reduce((a, s) => a + s.z, 0) / grp.length;
        this.R.centerOn(cx, cz);
      }
      this.lastGroupKey = { k, t: now };
      this.select(grp);
      return;
    }
    if (k === 'Delete' || k === 'Backspace') { g.hud.deleteSel(); return; }
    if (k === 'h' || k === 'H') { this.focusTownCenter(); return; }
    if (k === '.' || k === ',' || k === '`') { this.selectIdleVillager(); return; }
    if (k === ' ') { if (g.lastAlert) this.R.centerOn(g.lastAlert.x, g.lastAlert.z); else if (g.sel.length) this.R.centerOn(g.sel[0].x, g.sel[0].z); return; }
    if (k === '+' || k === '=') { this.R.cam.tdist = clamp(this.R.cam.tdist * 0.85, this.R.cam.min, this.R.cam.max); return; }
    if (k === '-' || k === '_') { this.R.cam.tdist = clamp(this.R.cam.tdist * 1.15, this.R.cam.min, this.R.cam.max); return; }
    if (k.length === 1 && g.hud.hotkey(k, e.shiftKey)) { e.preventDefault(); return; }
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    const g = this.g;
    if (g.state !== 'playing' || g.paused || !this.W) return;
    const cam = this.R.cam;
    const sp = cam.dist * 1.15 * dt;
    let dx = 0, dz = 0;
    if (this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('ArrowRight')) dx += 1;
    if (this.keys.has('ArrowUp')) dz -= 1;
    if (this.keys.has('ArrowDown')) dz += 1;
    const edge = g.prog.data.settings.edgeScroll && this.inside && !this.down && document.hasFocus();
    if (edge && this.mx >= 0) {
      const W = window.innerWidth, H = window.innerHeight, m = 6;
      const r = this.c.getBoundingClientRect();
      const ax = this.mx + r.left, ay = this.my + r.top;
      if (ax <= m) dx -= 1; else if (ax >= W - m) dx += 1;
      if (ay <= m) dz -= 1; else if (ay >= H - m) dz += 1;
    }
    if (dx || dz) { const L = Math.hypot(dx, dz); cam.x += dx / L * sp; cam.z += dz / L * sp; this.hoverDirty = true; }
    // hover & cursor
    if (this.hoverDirty && this.mx >= 0 && this.my >= 0 && this.my < this.R.h) {
      this.hoverDirty = false;
      if (this.mode && this.mode.type === 'place') {
        const { tx, tz, ok, s } = this.placementCell(this.mx, this.my);
        this.R.moveGhost(tx, tz, ok, s);
        this.R.hoverEnt = null;
        this.setCursor('default');
        return;
      }
      const e = this.box ? null : this.pick(this.mx, this.my);
      this.R.hoverEnt = e;
      this.setCursor(this.cursorFor(e));
    }
  }
  cursorFor(e) {
    if (this.mode && this.mode.type === 'attackMove') return 'attack';
    if (this.mode && this.mode.type === 'rally') return 'target';
    const own = this.g.sel.filter(s => s.owner === this.human && s.kind === 'unit');
    if (!own.length || !e) return 'default';
    const vill = own.some(u => u.isVillager), mil = own.some(u => !u.isVillager && !u.isAnimal);
    if (e.owner >= 0 && e.owner !== this.human && this.W.isEnemy(this.human, e.owner)) return 'attack';
    if (e.kind === 'unit' && e.isAnimal && e.def.hostile && (mil || vill)) return 'attack';
    if (vill) {
      if (e.kind === 'resource') return e.resType === 'wood' ? 'gather_wood' : e.resType === 'food' ? 'gather_food' : 'gather_mine';
      if (e.kind === 'unit' && e.isAnimal && e.def.food > 0) return 'gather_food';
      if (e.kind === 'building' && e.owner === this.human && (!e.built || e.hp < e.maxHp)) return 'build';
      if (e.kind === 'building' && e.owner === this.human && e.def.isFarm) return 'gather_food';
      if (e.kind === 'building' && e.owner === this.human && e.def.garrison) return 'garrison';
    }
    return 'default';
  }
  setCursor(kind) {
    if (kind === this.cursor) return;
    this.cursor = kind;
    this.c.style.cursor = cursorCSS(kind);
  }
}

export { dist };
