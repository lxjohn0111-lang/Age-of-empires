// Runtime-generated UI textures (leather, parchment, carved wood, filigree) exposed as CSS variables.
import { Noise2D } from '../util.js';

function tex(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b, a = 255] = fn(x, y);
    const i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function applyTheme() {
  const n = new Noise2D(11), n2 = new Noise2D(23);
  const S = 256;
  // tileable helper (blend four samples)
  const tile = (f, x, y) => {
    const u = x / S, v = y / S;
    return f(x, y) * (1 - u) * (1 - v) + f(x - S, y) * u * (1 - v) + f(x, y - S) * (1 - u) * v + f(x - S, y - S) * u * v;
  };
  const leather = tex(S, S, (x, y) => {
    const a = tile((X, Y) => n.fbm(X * 0.05, Y * 0.05, 4), x, y);
    const cr = tile((X, Y) => Math.abs(n2.noise(X * 0.09, Y * 0.09)), x, y);
    const k = 0.75 + a * 0.35 - (cr < 0.04 ? 0.18 : 0);
    return [52 * k, 36 * k, 24 * k];
  });
  const wood = tex(S, S, (x, y) => {
    const g = tile((X, Y) => n.fbm(X * 0.012, Y * 0.12, 3), x, y);
    const ring = Math.sin((y + g * 40) * 0.35) * 0.5 + 0.5;
    const k = 0.72 + ring * 0.18 + g * 0.2;
    return [70 * k, 46 * k, 28 * k];
  });
  const parch = tex(S, S, (x, y) => {
    const a = tile((X, Y) => n.fbm(X * 0.03, Y * 0.03, 5), x, y);
    const s = tile((X, Y) => n2.fbm(X * 0.15, Y * 0.15, 2), x, y);
    const k = 0.9 + a * 0.12 + s * 0.04;
    return [232 * k, 214 * k, 172 * k];
  });
  const stone = tex(S, S, (x, y) => {
    const a = tile((X, Y) => n.fbm(X * 0.04, Y * 0.04, 5), x, y);
    const k = 0.8 + a * 0.3;
    return [70 * k, 66 * k, 62 * k];
  });
  const root = document.documentElement.style;
  root.setProperty('--tex-leather', `url(${leather.toDataURL()})`);
  root.setProperty('--tex-wood', `url(${wood.toDataURL()})`);
  root.setProperty('--tex-parch', `url(${parch.toDataURL()})`);
  root.setProperty('--tex-stone', `url(${stone.toDataURL()})`);
}
