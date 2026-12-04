// Hand-painted (procedural) 2D icons for technologies and commands, rendered to dataURLs.
import { drawSigil } from '../render/textures.js';

const cache = new Map();

function metal(ctx, x0, y0, x1, y1, c0 = '#f4f6f8', c1 = '#9aa4ae', c2 = '#4d555e') {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, c0); g.addColorStop(0.5, c1); g.addColorStop(1, c2);
  return g;
}
function goldG(ctx, x0, y0, x1, y1) { return metal(ctx, x0, y0, x1, y1, '#fff3b0', '#e0a92a', '#7a5208'); }
function woodG(ctx, x0, y0, x1, y1) { return metal(ctx, x0, y0, x1, y1, '#c99160', '#8a5a30', '#4a2c14'); }

function sword(ctx, x, y, ang, len = 44, hiltCol = '#c9a24a') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = metal(ctx, -4, 0, 4, 0);
  ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.lineTo(3, -len + 6); ctx.lineTo(0, -len); ctx.lineTo(-3, -len + 6); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -len + 4); ctx.stroke();
  ctx.fillStyle = goldG(ctx, -10, 0, 10, 4); ctx.fillRect(-11, 0, 22, 4.5);
  ctx.fillStyle = '#4a2a14'; ctx.fillRect(-2.5, 4.5, 5, 10);
  ctx.fillStyle = hiltCol; ctx.beginPath(); ctx.arc(0, 16.5, 3.4, 0, 7); ctx.fill();
  ctx.restore();
}
function axe(ctx, x, y, ang, s = 1, double = false) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
  ctx.fillStyle = woodG(ctx, -3, 0, 3, 0); ctx.fillRect(-2.5, -22, 5, 44);
  const blade = (dir) => {
    ctx.fillStyle = metal(ctx, 0, -20, dir * 18, -6);
    ctx.beginPath(); ctx.moveTo(dir * 2, -18); ctx.quadraticCurveTo(dir * 14, -26, dir * 20, -24); ctx.quadraticCurveTo(dir * 15, -12, dir * 20, -2); ctx.quadraticCurveTo(dir * 12, -4, dir * 2, -8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  };
  blade(1); if (double) blade(-1);
  ctx.restore();
}
function pick(ctx, x, y, ang, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
  ctx.fillStyle = woodG(ctx, -3, 0, 3, 0); ctx.fillRect(-2.5, -20, 5, 42);
  ctx.fillStyle = metal(ctx, -20, -24, 20, -16);
  ctx.beginPath(); ctx.moveTo(-22, -12); ctx.quadraticCurveTo(-10, -26, 0, -25); ctx.quadraticCurveTo(10, -26, 22, -12); ctx.quadraticCurveTo(8, -20, 0, -19); ctx.quadraticCurveTo(-8, -20, -22, -12); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
function arrow(ctx, x, y, ang, len = 46, head = 'leaf') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, len / 2); ctx.lineTo(0, -len / 2 + 6); ctx.stroke();
  ctx.fillStyle = metal(ctx, -5, 0, 5, 0);
  ctx.beginPath();
  if (head === 'bodkin') { ctx.moveTo(-2.5, -len / 2 + 8); ctx.lineTo(0, -len / 2 - 8); ctx.lineTo(2.5, -len / 2 + 8); }
  else { ctx.moveTo(-5, -len / 2 + 6); ctx.lineTo(0, -len / 2 - 5); ctx.lineTo(5, -len / 2 + 6); ctx.lineTo(0, -len / 2 + 3); }
  ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#e8e0d0';
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, len / 2 - 12); ctx.lineTo(d * 6, len / 2 - 4); ctx.lineTo(d * 6, len / 2 + 2); ctx.lineTo(0, len / 2 - 4); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function shield(ctx, x, y, s, col = '#2d5fb0', rim = true) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-18, -20); ctx.lineTo(18, -20); ctx.quadraticCurveTo(20, 6, 0, 24); ctx.quadraticCurveTo(-20, 6, -18, -20); ctx.closePath();
  const g = ctx.createLinearGradient(-18, -20, 18, 24); g.addColorStop(0, col); g.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = g; ctx.fill();
  if (rim) { ctx.lineWidth = 3; ctx.strokeStyle = goldG(ctx, -18, -20, 18, 24); ctx.stroke(); }
  ctx.restore();
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function wheat(ctx, x, y, s = 1, ang = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
  ctx.strokeStyle = '#b8902e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(0, -16); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const yy = -16 + i * 6;
    for (const d of [-1, 1]) {
      ctx.save(); ctx.translate(0, yy); ctx.rotate(d * 0.5);
      ctx.fillStyle = goldG(ctx, -3, -6, 3, 6); ctx.beginPath(); ctx.ellipse(d * 4, 0, 3, 6, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
  }
  ctx.fillStyle = goldG(ctx, -3, -26, 3, -16); ctx.beginPath(); ctx.ellipse(0, -20, 3, 6, 0, 0, 7); ctx.fill();
  ctx.restore();
}
function coin(ctx, x, y, r) {
  ctx.fillStyle = goldG(ctx, x - r, y - r, x + r, y + r); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#6a4605'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,220,0.7)'; ctx.beginPath(); ctx.arc(x, y, r * 0.65, 0, 7); ctx.stroke();
}
function tower(ctx, x, y, s = 1, col = '#a8a49a') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const g = ctx.createLinearGradient(-14, 0, 14, 0); g.addColorStop(0, shade(col, 0.2)); g.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = g; ctx.fillRect(-12, -16, 24, 40);
  for (let i = 0; i < 3; i++) ctx.fillRect(-14 + i * 10.5, -24, 7, 9);
  ctx.fillRect(-14, -17, 28, 4);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
  for (let r = 0; r < 6; r++) { ctx.beginPath(); ctx.moveTo(-12, -10 + r * 6); ctx.lineTo(12, -10 + r * 6); ctx.stroke(); }
  ctx.fillStyle = '#1a1208'; ctx.beginPath(); ctx.moveTo(-5, 24); ctx.lineTo(-5, 14); ctx.arc(0, 14, 5, Math.PI, 0); ctx.lineTo(5, 24); ctx.fill();
  ctx.restore();
}
function circleArrows(ctx, x, y, r, col = '#9fe08a') {
  ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    const a0 = k * Math.PI + 0.3, a1 = a0 + Math.PI - 0.7;
    ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke();
    const ex = x + Math.cos(a1) * r, ey = y + Math.sin(a1) * r;
    ctx.fillStyle = col; ctx.beginPath();
    const t = a1 + Math.PI / 2;
    ctx.moveTo(ex + Math.cos(t) * 7, ey + Math.sin(t) * 7); ctx.lineTo(ex + Math.cos(a1) * 6, ey + Math.sin(a1) * 6); ctx.lineTo(ex - Math.cos(a1) * 6, ey - Math.sin(a1) * 6); ctx.fill();
  }
  ctx.restore();
}
function numeral(ctx, txt, x, y, size = 30) {
  ctx.save();
  ctx.font = `bold ${size}px Georgia, 'Times New Roman', serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 4; ctx.strokeStyle = '#2a1a06'; ctx.strokeText(txt, x, y);
  ctx.fillStyle = goldG(ctx, x, y - size / 2, x, y + size / 2); ctx.fillText(txt, x, y);
  ctx.restore();
}

const PAINTERS = {
  age2: c => { banner(c, '#2d5fb0'); numeral(c, 'II', 32, 30); },
  age3: c => { banner(c, '#8a2a2a'); numeral(c, 'III', 32, 30, 26); },
  age4: c => { banner(c, '#5a2a8a'); numeral(c, 'IV', 32, 30); crown(c, 32, 10, 0.5); },
  wheelbarrow: c => {
    c.fillStyle = woodG(c, 10, 22, 52, 40); c.beginPath(); c.moveTo(12, 24); c.lineTo(50, 24); c.lineTo(44, 40); c.lineTo(18, 40); c.closePath(); c.fill();
    c.strokeStyle = '#3a2210'; c.lineWidth = 1.5; c.stroke();
    c.strokeStyle = '#6a4020'; c.lineWidth = 3; c.beginPath(); c.moveTo(44, 36); c.lineTo(58, 46); c.moveTo(20, 40); c.lineTo(18, 52); c.stroke();
    c.fillStyle = '#2a2a2a'; c.beginPath(); c.arc(30, 46, 8, 0, 7); c.fill(); c.fillStyle = metal(c, 24, 40, 36, 52); c.beginPath(); c.arc(30, 46, 5, 0, 7); c.fill();
    c.fillStyle = '#c8a050'; for (const [x, y] of [[22, 22], [30, 19], [38, 21], [44, 22]]) { c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
  },
  townWatch: c => {
    c.fillStyle = '#f2ecd8'; c.beginPath(); c.moveTo(6, 32); c.quadraticCurveTo(32, 6, 58, 32); c.quadraticCurveTo(32, 58, 6, 32); c.fill();
    const g = c.createRadialGradient(30, 30, 1, 32, 32, 12); g.addColorStop(0, '#9ad0ff'); g.addColorStop(0.6, '#2d6fb0'); g.addColorStop(1, '#0d2a50');
    c.fillStyle = g; c.beginPath(); c.arc(32, 32, 12, 0, 7); c.fill(); c.fillStyle = '#060606'; c.beginPath(); c.arc(32, 32, 5, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(28, 28, 2.5, 0, 7); c.fill();
    c.strokeStyle = '#3a2a10'; c.lineWidth = 2; c.beginPath(); c.moveTo(6, 32); c.quadraticCurveTo(32, 6, 58, 32); c.quadraticCurveTo(32, 58, 6, 32); c.stroke();
  },
  horticulture: c => { wheat(c, 22, 34, 0.9, -0.25); wheat(c, 32, 32, 1); wheat(c, 42, 34, 0.9, 0.25); },
  survival: c => {
    // antlers + spear
    c.strokeStyle = '#d8c8a0'; c.lineWidth = 3.5; c.lineCap = 'round';
    for (const d of [-1, 1]) { c.beginPath(); c.moveTo(32 + d * 4, 40); c.quadraticCurveTo(32 + d * 18, 30, 32 + d * 22, 10); c.moveTo(32 + d * 14, 30); c.lineTo(32 + d * 24, 24); c.moveTo(32 + d * 19, 20); c.lineTo(32 + d * 12, 12); c.stroke(); }
    c.fillStyle = '#8a5a30'; c.beginPath(); c.ellipse(32, 44, 9, 12, 0, 0, 7); c.fill();
    c.fillStyle = '#1a1008'; c.beginPath(); c.arc(28, 42, 1.6, 0, 7); c.arc(36, 42, 1.6, 0, 7); c.fill();
  },
  cropRotation: c => { circleArrows(c, 32, 32, 22, '#9fd46a'); wheat(c, 32, 33, 0.75); },
  doubleAxe: c => { axe(c, 32, 34, 0.3, 1.1, true); },
  sawmill: c => {
    c.save(); c.translate(32, 32);
    c.fillStyle = metal(c, -22, -22, 22, 22);
    c.beginPath(); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 18 : 24; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.stroke();
    c.fillStyle = woodG(c, -6, -6, 6, 6); c.beginPath(); c.arc(0, 0, 7, 0, 7); c.fill();
    c.restore();
  },
  goldPick: c => { pick(c, 32, 34, -0.4, 1.05); coin(c, 46, 46, 8); },
  shaftMining: c => {
    c.fillStyle = '#2a2016'; c.beginPath(); c.moveTo(14, 56); c.lineTo(20, 22); c.lineTo(44, 22); c.lineTo(50, 56); c.fill();
    c.fillStyle = woodG(c, 0, 0, 0, 60); c.fillRect(14, 18, 36, 6); c.fillRect(16, 22, 5, 34); c.fillRect(43, 22, 5, 34);
    c.fillStyle = '#e8c040'; for (const [x, y] of [[26, 40], [36, 46], [32, 34]]) { c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); }
    pick(c, 40, 16, 0.9, 0.55);
  },
  forgedBlades: c => { sword(c, 32, 40, 0.2); sparkle(c, 46, 18); },
  temperedSteel: c => { sword(c, 24, 42, -0.5); sword(c, 40, 42, 0.5); },
  fletching: c => { arrow(c, 32, 32, 0.6, 50); feather(c, 18, 46); },
  bodkin: c => { arrow(c, 26, 34, 0.7, 44, 'bodkin'); arrow(c, 38, 34, 0.7, 44, 'bodkin'); },
  chainmail: c => {
    c.save(); c.beginPath(); c.moveTo(14, 14); c.lineTo(50, 14); c.lineTo(54, 52); c.lineTo(10, 52); c.closePath(); c.clip();
    c.fillStyle = '#2a2e34'; c.fillRect(0, 0, 64, 64);
    c.strokeStyle = metal(c, 0, 0, 64, 64); c.lineWidth = 1.6;
    for (let y = 12; y < 56; y += 5) for (let x = 8 + ((y / 5) % 2) * 2.5; x < 58; x += 5) { c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.stroke(); }
    c.restore();
    c.strokeStyle = '#151515'; c.lineWidth = 2; c.beginPath(); c.moveTo(14, 14); c.lineTo(50, 14); c.lineTo(54, 52); c.lineTo(10, 52); c.closePath(); c.stroke();
  },
  plateArmor: c => {
    c.fillStyle = metal(c, 12, 10, 52, 56);
    c.beginPath(); c.moveTo(18, 12); c.lineTo(46, 12); c.quadraticCurveTo(54, 22, 50, 36); c.quadraticCurveTo(46, 52, 32, 56); c.quadraticCurveTo(18, 52, 14, 36); c.quadraticCurveTo(10, 22, 18, 12); c.fill();
    c.strokeStyle = '#2a2e34'; c.lineWidth = 2; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.moveTo(32, 14); c.lineTo(32, 54); c.stroke();
    c.strokeStyle = goldG(c, 0, 0, 64, 64); c.lineWidth = 2; c.beginPath(); c.moveTo(18, 40); c.quadraticCurveTo(32, 46, 46, 40); c.stroke();
  },
  conscription: c => { drum(c, 32, 38); c.strokeStyle = woodG(c, 0, 0, 64, 64); c.lineWidth = 3; c.beginPath(); c.moveTo(14, 10); c.lineTo(30, 26); c.moveTo(50, 10); c.lineTo(34, 26); c.stroke(); },
  steadyAim: c => {
    for (const [r, col] of [[24, '#f2ecd8'], [18, '#c8352b'], [12, '#f2ecd8'], [6, '#c8352b']]) { c.fillStyle = col; c.beginPath(); c.arc(32, 32, r, 0, 7); c.fill(); }
    arrow(c, 36, 28, 0.78, 38);
  },
  husbandry: c => {
    c.save(); c.translate(32, 34);
    c.strokeStyle = metal(c, -20, -20, 20, 20); c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, 16, Math.PI * 0.85, Math.PI * 2.15); c.stroke();
    c.fillStyle = '#20242a'; for (let i = 0; i < 6; i++) { const a = Math.PI * 0.95 + i * 0.22 * Math.PI; c.beginPath(); c.arc(Math.cos(a) * 16, Math.sin(a) * 16, 1.5, 0, 7); c.fill(); }
    c.restore();
  },
  arrowslits: c => { tower(c, 32, 34, 1); c.fillStyle = '#111'; c.fillRect(30, 6 + 14, 4, 12); arrow(c, 48, 28, 1.2, 28); },
  masonry: c => {
    for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) {
      const x = 8 + k * 13 + (r % 2) * 6.5, y = 12 + r * 9;
      if (x > 52) continue;
      c.fillStyle = metal(c, x, y, x + 12, y + 8, '#d8d2c4', '#a8a092', '#6a6458'); c.fillRect(x, y, 12, 8);
      c.strokeStyle = '#4a4438'; c.lineWidth = 1; c.strokeRect(x, y, 12, 8);
    }
  },
  // ---- commands
  stop: c => {
    c.save(); c.translate(32, 32);
    c.fillStyle = '#a82a20'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; c.lineTo(Math.cos(a) * 22, Math.sin(a) * 22); } c.closePath(); c.fill();
    c.strokeStyle = '#f2ecd8'; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = '#f2ecd8'; c.fillRect(-10, -3.5, 20, 7);
    c.restore();
  },
  attackMove: c => { sword(c, 28, 40, -0.6, 38); c.fillStyle = '#e0d060'; c.beginPath(); c.moveTo(38, 36); c.lineTo(56, 26); c.lineTo(50, 44); c.closePath(); c.fill(); c.strokeStyle = '#e0d060'; c.lineWidth = 3; c.beginPath(); c.moveTo(20, 50); c.quadraticCurveTo(36, 48, 46, 36); c.stroke(); },
  stance: c => { shield(c, 32, 32, 1, '#3a6a3a'); c.fillStyle = '#f2ecd8'; c.fillRect(30, 18, 4, 22); c.fillRect(22, 26, 20, 4); },
  standGround: c => { shield(c, 32, 32, 1, '#7a5a2a'); c.strokeStyle = '#f2ecd8'; c.lineWidth = 3; c.beginPath(); c.moveTo(22, 22); c.lineTo(42, 42); c.moveTo(42, 22); c.lineTo(22, 42); c.stroke(); },
  bell: c => {
    c.fillStyle = goldG(c, 14, 10, 50, 50);
    c.beginPath(); c.moveTo(32, 10); c.quadraticCurveTo(46, 10, 46, 30); c.quadraticCurveTo(46, 42, 54, 46); c.lineTo(10, 46); c.quadraticCurveTo(18, 42, 18, 30); c.quadraticCurveTo(18, 10, 32, 10); c.fill();
    c.strokeStyle = '#5a3a05'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = '#6a4a10'; c.beginPath(); c.arc(32, 50, 5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,240,200,0.8)'; c.lineWidth = 2; for (const d of [-1, 1]) { c.beginPath(); c.arc(32, 30, 28, d > 0 ? -0.4 : Math.PI - 0.0, d > 0 ? 0.1 : Math.PI + 0.4); c.stroke(); }
  },
  bellOff: c => { PAINTERS.bell(c); c.strokeStyle = '#d83a2a'; c.lineWidth = 4; c.beginPath(); c.moveTo(10, 10); c.lineTo(54, 54); c.stroke(); },
  delete: c => {
    c.fillStyle = '#e8e0cc'; c.beginPath(); c.arc(32, 26, 15, 0, 7); c.fill(); c.fillRect(24, 34, 16, 10);
    c.fillStyle = '#1a1008'; c.beginPath(); c.arc(26, 26, 4, 0, 7); c.arc(38, 26, 4, 0, 7); c.fill(); c.beginPath(); c.moveTo(32, 30); c.lineTo(29, 35); c.lineTo(35, 35); c.fill();
    for (let i = 0; i < 3; i++) c.fillRect(26 + i * 5, 40, 2, 4);
    c.strokeStyle = '#a82a20'; c.lineWidth = 4; c.beginPath(); c.moveTo(12, 52); c.lineTo(52, 12); c.stroke();
  },
  ungarrison: c => {
    tower(c, 24, 36, 0.8);
    c.strokeStyle = '#9fe08a'; c.fillStyle = '#9fe08a'; c.lineWidth = 4; c.beginPath(); c.moveTo(36, 36); c.lineTo(54, 36); c.stroke();
    c.beginPath(); c.moveTo(58, 36); c.lineTo(48, 28); c.lineTo(48, 44); c.fill();
  },
  garrison: c => {
    tower(c, 40, 36, 0.8);
    c.strokeStyle = '#ffd060'; c.fillStyle = '#ffd060'; c.lineWidth = 4; c.beginPath(); c.moveTo(6, 36); c.lineTo(22, 36); c.stroke();
    c.beginPath(); c.moveTo(28, 36); c.lineTo(18, 28); c.lineTo(18, 44); c.fill();
  },
  buy: c => { coin(c, 22, 40, 11); coin(c, 34, 44, 9); c.fillStyle = '#9fe08a'; c.font = 'bold 28px Georgia'; c.fillText('+', 40, 26); },
  sell: c => { coin(c, 22, 40, 11); coin(c, 34, 44, 9); c.fillStyle = '#f07a5a'; c.font = 'bold 30px Georgia'; c.fillText('−', 40, 26); },
  rally: c => {
    c.fillStyle = woodG(c, 0, 0, 64, 64); c.fillRect(18, 8, 4, 50);
    c.fillStyle = '#c83a2a'; c.beginPath(); c.moveTo(22, 10); c.quadraticCurveTo(36, 6, 50, 14); c.lineTo(50, 32); c.quadraticCurveTo(36, 26, 22, 30); c.fill();
  },
  back: c => { c.fillStyle = '#e8dcc0'; c.beginPath(); c.moveTo(10, 32); c.lineTo(30, 14); c.lineTo(30, 24); c.lineTo(52, 24); c.lineTo(52, 40); c.lineTo(30, 40); c.lineTo(30, 50); c.closePath(); c.fill(); },
  ecoBuild: c => { house(c, 30, 38); PAINTERS_HAMMER(c, 46, 22); },
  milBuild: c => { tower(c, 26, 36, 0.85); sword(c, 46, 42, 0.4, 32); },
  repair: c => { PAINTERS_HAMMER(c, 32, 32, 1.4); },
  idle: c => { c.fillStyle = '#e8dcc0'; c.beginPath(); c.arc(32, 20, 9, 0, 7); c.fill(); c.beginPath(); c.ellipse(32, 46, 14, 16, 0, Math.PI, 0); c.fill(); c.fillStyle = '#ffd060'; c.font = 'bold 18px Georgia'; c.fillText('z', 44, 18); c.font = 'bold 12px Georgia'; c.fillText('z', 52, 10); },
  chest: c => {
    c.fillStyle = woodG(c, 10, 22, 54, 54); c.fillRect(10, 28, 44, 24);
    c.beginPath(); c.moveTo(10, 28); c.quadraticCurveTo(32, 8, 54, 28); c.fill();
    c.fillStyle = goldG(c, 0, 0, 64, 64); c.fillRect(10, 30, 44, 4); c.fillRect(14, 28, 4, 24); c.fillRect(46, 28, 4, 24); c.fillRect(28, 32, 8, 10);
    c.fillStyle = 'rgba(255,230,120,0.85)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(18 + i * 7, 22 - (i % 2) * 3, 3, 0, 7); c.fill(); }
  },
  shrine: c => {
    c.fillStyle = metal(c, 0, 10, 0, 60, '#e8e4dc', '#a8a49a', '#5a5650');
    c.fillRect(12, 46, 40, 8); c.fillRect(16, 16, 6, 30); c.fillRect(42, 16, 6, 30); c.fillRect(12, 12, 40, 6);
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 12); g.addColorStop(0, '#e0ffff'); g.addColorStop(0.5, '#60d0ff'); g.addColorStop(1, 'rgba(40,120,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(32, 32, 12, 0, 7); c.fill();
  },
  unknown: c => { numeral(c, '?', 32, 32, 34); },
};
function PAINTERS_HAMMER(c, x, y, s = 1) {
  c.save(); c.translate(x, y); c.rotate(0.6); c.scale(s, s);
  c.fillStyle = woodG(c, -2, 0, 2, 0); c.fillRect(-2, -6, 4, 22);
  c.fillStyle = metal(c, -9, -12, 9, -4); c.fillRect(-9, -12, 18, 8);
  c.restore();
}
function house(c, x, y) {
  c.fillStyle = '#e8dcc0'; c.fillRect(x - 14, y - 6, 28, 18);
  c.fillStyle = woodG(c, 0, 0, 0, 64); c.fillRect(x - 14, y - 6, 3, 18); c.fillRect(x + 11, y - 6, 3, 18); c.fillRect(x - 14, y - 6, 28, 3);
  c.fillStyle = '#9a3a24'; c.beginPath(); c.moveTo(x - 18, y - 4); c.lineTo(x, y - 20); c.lineTo(x + 18, y - 4); c.closePath(); c.fill();
  c.fillStyle = '#3a2210'; c.fillRect(x - 3, y + 3, 6, 9);
}
function banner(c, col) {
  c.fillStyle = woodG(c, 0, 0, 64, 0); c.fillRect(8, 6, 48, 4);
  const g = c.createLinearGradient(12, 0, 52, 0); g.addColorStop(0, shade(col, 0.15)); g.addColorStop(1, shade(col, -0.45));
  c.fillStyle = g; c.beginPath(); c.moveTo(12, 9); c.lineTo(52, 9); c.lineTo(52, 54); c.lineTo(32, 46); c.lineTo(12, 54); c.closePath(); c.fill();
  c.strokeStyle = goldG(c, 0, 0, 64, 64); c.lineWidth = 2; c.stroke();
}
function crown(c, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = goldG(c, -20, -14, 20, 10);
  c.beginPath(); c.moveTo(-20, 10); c.lineTo(-22, -10); c.lineTo(-10, 0); c.lineTo(0, -16); c.lineTo(10, 0); c.lineTo(22, -10); c.lineTo(20, 10); c.closePath(); c.fill();
  c.restore();
}
function feather(c, x, y) {
  c.save(); c.translate(x, y); c.rotate(-0.8);
  c.fillStyle = '#f2ecd8'; c.beginPath(); c.ellipse(0, 0, 4, 12, 0, 0, 7); c.fill();
  c.strokeStyle = '#8a7a5a'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 14); c.stroke();
  c.restore();
}
function sparkle(c, x, y) {
  c.fillStyle = '#fff6c0';
  c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x + 2, y - 2); c.lineTo(x + 9, y); c.lineTo(x + 2, y + 2); c.lineTo(x, y + 9); c.lineTo(x - 2, y + 2); c.lineTo(x - 9, y); c.lineTo(x - 2, y - 2); c.closePath(); c.fill();
}
function drum(c, x, y) {
  c.fillStyle = '#8a2a20'; c.fillRect(x - 18, y - 10, 36, 20);
  c.fillStyle = '#e8dcc0'; c.beginPath(); c.ellipse(x, y - 10, 18, 6, 0, 0, 7); c.fill();
  c.strokeStyle = goldG(c, 0, 0, 64, 64); c.lineWidth = 1.5;
  c.beginPath(); for (let i = 0; i < 6; i++) { c.moveTo(x - 18 + i * 7.2, y - 8); c.lineTo(x - 14 + i * 7.2, y + 10); } c.stroke();
  c.beginPath(); c.ellipse(x, y + 10, 18, 6, 0, 0, Math.PI); c.strokeStyle = '#4a1510'; c.stroke();
}

export function iconURL(key, size = 64, bg = true) {
  const ck = key + ':' + size + ':' + bg;
  if (cache.has(ck)) return cache.get(ck);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.scale(size / 64, size / 64);
  if (bg) {
    const g = ctx.createRadialGradient(28, 22, 4, 32, 32, 46);
    g.addColorStop(0, '#4a3c2c'); g.addColorStop(1, '#16100a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  }
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  const p = PAINTERS[key] || PAINTERS.unknown;
  p(ctx);
  const url = c.toDataURL();
  cache.set(ck, url);
  return url;
}

// factional crest (shield with sigil)
export function crestURL(sigil, color = '#2d5fb0', size = 96) {
  const ck = 'crest:' + sigil + color + size;
  if (cache.has(ck)) return cache.get(ck);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.scale(size / 64, size / 64);
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  shield(ctx, 32, 31, 1.25, color);
  ctx.shadowColor = 'transparent';
  ctx.save(); ctx.translate(32, 29); ctx.scale(0.26, 0.26);
  ctx.fillStyle = '#f5e6b8'; ctx.strokeStyle = '#f5e6b8'; ctx.lineWidth = 6;
  drawSigil(ctx, sigil);
  ctx.restore();
  const url = c.toDataURL();
  cache.set(ck, url);
  return url;
}

// cursors (gauntlet pointer, sword, axe, pick, hammer, basket, flag)
export function cursorCSS(kind) {
  const ck = 'cursor:' + kind;
  if (cache.has(ck)) return cache.get(ck);
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const ctx = c.getContext('2d');
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 2; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
  let hx = 2, hy = 2;
  if (kind === 'default') {
    ctx.fillStyle = goldG(ctx, 0, 0, 24, 24);
    ctx.beginPath(); ctx.moveTo(2, 2); ctx.lineTo(22, 12); ctx.lineTo(13, 14); ctx.lineTo(17, 24); ctx.lineTo(13, 26); ctx.lineTo(9, 16); ctx.lineTo(3, 21); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.strokeStyle = '#3a2406'; ctx.lineWidth = 1.4; ctx.stroke();
  } else if (kind === 'attack') {
    ctx.scale(0.55, 0.55); sword(ctx, 30, 40, -0.78, 44, '#c83a2a'); hx = 2; hy = 2;
  } else if (kind === 'gather_wood') { ctx.scale(0.5, 0.5); axe(ctx, 30, 34, -0.5, 1); hx = 6; hy = 4; }
  else if (kind === 'gather_mine') { ctx.scale(0.5, 0.5); pick(ctx, 32, 34, -0.5, 1); hx = 6; hy = 4; }
  else if (kind === 'gather_food') { ctx.scale(0.5, 0.5); wheat(ctx, 32, 32, 1, -0.4); hx = 8; hy = 4; }
  else if (kind === 'build') { ctx.scale(0.5, 0.5); PAINTERS_HAMMER(ctx, 32, 34, 1.8); hx = 4; hy = 4; }
  else if (kind === 'garrison') { ctx.scale(0.5, 0.5); PAINTERS.garrison(ctx); hx = 16; hy = 16; }
  else if (kind === 'target') {
    ctx.strokeStyle = '#ffd060'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(16, 16, 9, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, 2); ctx.lineTo(16, 10); ctx.moveTo(16, 22); ctx.lineTo(16, 30); ctx.moveTo(2, 16); ctx.lineTo(10, 16); ctx.moveTo(22, 16); ctx.lineTo(30, 16); ctx.stroke();
    hx = 16; hy = 16;
  }
  const css = `url(${c.toDataURL()}) ${hx} ${hy}, auto`;
  cache.set(ck, css);
  return css;
}
