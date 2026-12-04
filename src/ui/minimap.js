// Minimap: painted terrain, fog of war, units, buildings, resources, camera frustum and alert pings.
import { F_WATER } from '../world/map.js';

export class Minimap {
  constructor(canvas, game) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.pings = [];
    this.t = 0;
    this.dragging = false;
    canvas.addEventListener('pointerdown', e => this.onDown(e));
    canvas.addEventListener('pointermove', e => { if (this.dragging) this.moveCam(e); });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
  setWorld(world, fog) {
    this.world = world; this.fog = fog;
    const S = world.map.size;
    this.S = S;
    this.base = document.createElement('canvas'); this.base.width = this.base.height = S;
    this.res = document.createElement('canvas'); this.res.width = this.res.height = S;
    this.fogC = document.createElement('canvas'); this.fogC.width = this.fogC.height = S;
    this.fogImg = this.fogC.getContext('2d').createImageData(S, S);
    this.paintBase();
    this.paintResources();
    this.resT = 0; this.fogT = 0;
  }
  paintBase() {
    const S = this.S, map = this.world.map;
    const ctx = this.base.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const i = (z * S + x) * 4;
      const w = map.water[z * S + x];
      const h = map.heightAt(x + 0.5, z + 0.5);
      const hx = map.heightAt(x + 1.5, z + 0.5) - map.heightAt(x - 0.5, z + 0.5);
      const hz = map.heightAt(x + 0.5, z + 1.5) - map.heightAt(x + 0.5, z - 0.5);
      const light = 1 + (-hx * 0.5 - hz * 0.5) * 0.35;
      let r, g, b;
      if (w === 1) { const d = Math.min(1, -h / 2); r = 40 - d * 20; g = 92 - d * 30; b = 128 - d * 20; }
      else if (w === 2) { r = 70; g = 130; b = 150; }
      else if (h < 0.35) { r = 196; g = 180; b = 128; }
      else {
        const k = Math.min(1, Math.max(0, (h - 0.5) / 5));
        r = 92 + k * 40; g = 128 + k * 6; b = 58 + k * 20;
        if (h > 4.5) { r = 140; g = 132; b = 112; }
      }
      img.data[i] = Math.min(255, r * light); img.data[i + 1] = Math.min(255, g * light); img.data[i + 2] = Math.min(255, b * light); img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  paintResources() {
    const ctx = this.res.getContext('2d');
    ctx.clearRect(0, 0, this.S, this.S);
    for (const r of this.world.resources) {
      if (!r.alive) continue;
      if (r.rkind === 'tree') { ctx.fillStyle = r.species === 'pine' ? '#1f4a26' : '#2c5a26'; ctx.fillRect(r.tx, r.tz, 1, 1); }
      else if (r.rkind === 'gold') { ctx.fillStyle = '#ffd23a'; ctx.fillRect(r.tx, r.tz, 3, 3); }
      else if (r.rkind === 'stone') { ctx.fillStyle = '#d0ccc4'; ctx.fillRect(r.tx, r.tz, 3, 3); }
      else if (r.rkind === 'berry') { ctx.fillStyle = '#d24a8a'; ctx.fillRect(r.tx, r.tz, 1, 1); }
    }
  }
  ping(x, z, color = '#ff3a2a') { this.pings.push({ x, z, t: 0, color }); }

  toWorld(e) {
    const rect = this.c.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width, v = (e.clientY - rect.top) / rect.height;
    return { x: u * this.S, z: v * this.S };
  }
  onDown(e) {
    if (!this.world) return;
    e.preventDefault();
    const p = this.toWorld(e);
    if (e.button === 2) { this.game.input.minimapCommand(p.x, p.z); return; }
    this.dragging = true;
    this.moveCam(e);
  }
  moveCam(e) { const p = this.toWorld(e); this.game.renderer.centerOn(p.x, p.z); }

  draw(dt) {
    if (!this.world) return;
    this.t += dt;
    const ctx = this.ctx, W = this.c.width, H = this.c.height, S = this.S, k = W / S;
    const W_ = this.world, fog = this.fog, human = this.game.human;
    this.resT -= dt;
    if (this.resT <= 0) { this.resT = 3; this.paintResources(); }
    this.fogT -= dt;
    if (this.fogT <= 0) {
      this.fogT = 0.25;
      const d = fog.display, data = this.fogImg.data;
      for (let i = 0; i < d.length; i++) { const v = d[i]; data[i * 4 + 3] = v >= 250 ? 0 : v >= 120 ? 255 - v * 0.9 : 255 - v * 0.6; }
      this.fogC.getContext('2d').putImageData(this.fogImg, 0, 0);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.base, 0, 0, W, H);
    ctx.drawImage(this.res, 0, 0, W, H);
    // shrines
    for (const s of W_.shrines) {
      if (!fog.isExplored(s.x, s.z)) continue;
      const col = s.owner >= 0 ? W_.players[s.owner].color : '#7fe0ff';
      ctx.save(); ctx.translate(s.x * k, s.z * k); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8); ctx.restore();
    }
    // buildings
    for (const b of W_.buildings) {
      if (!b.alive) continue;
      if (b.owner !== human && !fog.isExplored(b.x, b.z)) continue;
      ctx.fillStyle = '#000';
      ctx.fillRect(b.tx * k - 1, b.tz * k - 1, b.size * k + 2, b.size * k + 2);
      ctx.fillStyle = W_.players[b.owner].color;
      ctx.fillRect(b.tx * k, b.tz * k, b.size * k, b.size * k);
    }
    // units
    const us = Math.max(2, k * 1.4);
    for (const u of W_.units) {
      if (!u.alive || u.garrison) continue;
      if (u.owner !== human && !fog.isVisible(u.x, u.z)) continue;
      if (u.owner < 0) { if (u.isAnimal) { ctx.fillStyle = u.def.hostile ? '#a03030' : '#e8e0c8'; ctx.fillRect(u.x * k - 1, u.z * k - 1, 2, 2); } continue; }
      ctx.fillStyle = u.selected ? '#ffffff' : W_.players[u.owner].color;
      ctx.fillRect(u.x * k - us / 2, u.z * k - us / 2, us, us);
    }
    ctx.drawImage(this.fogC, 0, 0, W, H);
    // pings
    this.pings = this.pings.filter(p => (p.t += dt) < 3);
    for (const p of this.pings) {
      const r = ((p.t % 1) * 18 + 4) * (W / 180);
      ctx.strokeStyle = p.color; ctx.globalAlpha = 1 - (p.t % 1); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x * k, p.z * k, r, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // camera view
    const q = this.game.renderer.viewQuad();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    q.forEach((p, i) => { const x = Math.max(0, Math.min(W, p.x * k)), y = Math.max(0, Math.min(H, p.z * k)); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath(); ctx.stroke();
  }
}
