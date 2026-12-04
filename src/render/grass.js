// Meadow grass: instanced clumps of curved 3D blades, coloured from the same palette as the ground,
// bent by travelling wind gusts, with wildflowers mixed in. Chunked for frustum culling.
import * as THREE from 'three';
import { mulberry32 } from '../util.js';
import { FOG_PARS, GRASS_GLSL, bindUniforms } from './materials.js';

const CHUNK = 30;

// One clump of blades. uv.x = per-blade random, uv.y = height along the blade (0 root, 1 tip).
function clumpGeometry(blades, seed) {
  const rnd = mulberry32(seed);
  const pos = [], nor = [], uv = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + rnd() * 0.9;
    const r = 0.02 + rnd() * 0.15;
    const bx = Math.cos(ang) * r, bz = Math.sin(ang) * r;
    // lean outward from the clump centre, plus a little randomness
    const lean = 0.2 + rnd() * 0.36;
    const lx = Math.cos(ang) * lean + (rnd() - 0.5) * 0.12, lz = Math.sin(ang) * lean + (rnd() - 0.5) * 0.12;
    const h = 0.24 + rnd() * 0.26;
    const wd = 0.05 + rnd() * 0.035;
    const face = ang + Math.PI / 2 + (rnd() - 0.5) * 1.2;
    const sx = Math.cos(face), sz = Math.sin(face);
    // blade surface normal (perpendicular to the blade plane), softened towards up for meadow-like lighting
    let nx = -sz, nz = sx;
    const fn = [nx * 0.38, 1, nz * 0.38];
    const fl = Math.hypot(fn[0], fn[1], fn[2]);
    const br = rnd();
    const base = pos.length / 3;
    const segs = [0, 0.5, 1];
    for (const t of segs) {
      const bend = t * t;
      const cx = bx + lx * h * bend, cz = bz + lz * h * bend;
      const cy = h * t * (1 - 0.22 * lean * t);
      const w = wd * (1 - Math.pow(t, 1.6));
      if (t < 1) {
        pos.push(cx - sx * w, cy, cz - sz * w, cx + sx * w, cy, cz + sz * w);
        uv.push(br, t, br, t);
        nor.push(fn[0] / fl, fn[1] / fl, fn[2] / fl, fn[0] / fl, fn[1] / fl, fn[2] / fl);
      } else {
        pos.push(cx, cy, cz);
        uv.push(br, t);
        nor.push(fn[0] / fl, fn[1] / fl, fn[2] / fl);
      }
    }
    // one quad from root to mid, one triangle to the tip
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3, base + 2, base + 4, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A few wildflowers: thin stems with star-shaped heads facing up (readable from the RTS camera).
function flowerGeometry(seed) {
  const rnd = mulberry32(seed);
  const pos = [], nor = [], uv = [], idx = [];
  const n = 3;
  for (let f = 0; f < n; f++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 0.16;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 0.3 + rnd() * 0.16, r = 0.05 + rnd() * 0.025, br = rnd();
    const lx = (rnd() - 0.5) * 0.08, lz = (rnd() - 0.5) * 0.08;
    // stem
    let b = pos.length / 3;
    const face = rnd() * Math.PI, sx = Math.cos(face) * 0.008, sz = Math.sin(face) * 0.008;
    pos.push(x - sx, 0, z - sz, x + sx, 0, z + sz, x + lx, h, z + lz);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(br, 0, br, 0, br, 1);
    idx.push(b, b + 2, b + 1);
    // head: centre + 10 rim points alternating long/short = 5 petals
    b = pos.length / 3;
    const hx = x + lx, hz = z + lz, hy = h + 0.005;
    pos.push(hx, hy + 0.012, hz); nor.push(0, 1, 0); uv.push(br, 2);
    const rot = rnd() * Math.PI;
    for (let k = 0; k < 10; k++) {
      const aa = rot + (k / 10) * Math.PI * 2, rr = k % 2 ? r * 0.45 : r;
      pos.push(hx + Math.cos(aa) * rr, hy + (k % 2 ? 0.004 : 0.012), hz + Math.sin(aa) * rr);
      nor.push(0, 1, 0); uv.push(br, 3);
    }
    for (let k = 0; k < 10; k++) idx.push(b, b + 1 + ((k + 1) % 10), b + 1 + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function grassMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => 'meadowGrass';
  mat.onBeforeCompile = shader => {
    bindUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform sampler2D uCloudTex;
        varying vec2 vFogXZ;
        ${GRASS_GLSL}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec2 gIP = instanceMatrix[3].xz;
        float gT = min(uv.y, 1.0);
        float gR = uv.x;
        float gHead = step(1.5, uv.y);
        float gGust = windGust(gIP);
        vec3 gGround = grassPalette(gIP);
        float gDry = instanceColor.g;
        vec3 gTip = mix(gGround * vec3(1.2, 1.36, 1.02), vec3(0.36, 0.34, 0.11), gDry * 0.7);
        vec3 gCol = mix(gGround * 0.5, gTip, smoothstep(0.0, 0.9, gT));
        gCol *= instanceColor.r * (0.86 + gR * 0.28);
        gCol *= 1.0 + gGust * 0.14 * gT * uBiome.z;
        // wildflower heads (uv.y 2 = centre, 3 = petal rim); type in instanceColor.b
        if (gHead > 0.5) {
          float fl = instanceColor.b, rim = step(2.5, uv.y);
          vec3 petal = fl < 0.3 ? vec3(0.86, 0.85, 0.78) : fl < 0.55 ? vec3(0.95, 0.72, 0.04) : fl < 0.8 ? vec3(0.22, 0.26, 0.85) : vec3(0.85, 0.07, 0.04);
          vec3 heart = fl < 0.55 ? vec3(0.95, 0.6, 0.02) : vec3(0.05, 0.04, 0.05);
          gCol = mix(heart, petal, rim) * (0.85 + gR * 0.3);
        }
        vColor.rgb = gCol;`)
      .replace('#include <project_vertex>', `
        vec4 gWP = instanceMatrix * vec4(transformed, 1.0);
        gWP = modelMatrix * gWP;
        {
          float baseY = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).y;
          float hgt = gWP.y - baseY;
          // fade grass out with camera distance (it is sub-pixel when zoomed far out)
          float cd = length(cameraPosition - gWP.xyz);
          float fade = 1.0 - smoothstep(88.0, 125.0, cd);
          // wind: steady lean + travelling gusts + per-blade flutter, strongest at the tips
          float flut = sin(uTime * (2.3 + gR * 1.7) + gIP.x * 1.31 + gIP.y * 0.87 + gR * 6.28);
          float bend = (0.04 + gGust * 0.26 * uBiome.z) + flut * (0.03 + gGust * 0.045);
          float k = gT * gT * hgt * 2.2;
          gWP.xz += WIND_DIR * bend * k;
          gWP.y = baseY + hgt * fade - abs(bend) * k * 0.28;
        }
        vec4 mvPosition = viewMatrix * gWP;
        gl_Position = projectionMatrix * mvPosition;
        vFogXZ = gWP.xz;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = gWP;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FOG_PARS)
      // both faces share the soft upward normal (no dark backfaces, no duplicated triangles)
      .replace('#include <normal_fragment_begin>', `
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize(vNormal);
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <dithering_fragment>', 'gl_FragColor.rgb = applyWorldFx(gl_FragColor.rgb);\n#include <dithering_fragment>');
  };
  return mat;
}

/**
 * The meadow: grass clumps and wildflowers scattered over the playable map, chunked for culling,
 * with a per-cell index so buildings can clear it and marching feet can trample it.
 */
export class GrassField {
  constructor(group, world, terrain, material, quality) {
    this.S = world.map.size;
    this.terrain = terrain;
    this.chunks = buildGrass(group, world, terrain, material, quality);
    this.cells = new Array(this.S * this.S);
    this.chunks.forEach((m, mi) => {
      m.userData.state = new Uint8Array(m.count);
      m.userData.list.forEach((p, i) => {
        const ci = Math.floor(p[1]) * this.S + Math.floor(p[0]);
        (this.cells[ci] ||= []).push(mi * 65536 + i);
      });
    });
    this._m = new THREE.Matrix4();
  }
  // visit instances whose cell overlaps the rectangle
  _each(x0, z0, x1, z1, fn) {
    const S = this.S, dirty = new Set();
    for (let cz = Math.max(0, Math.floor(z0)); cz <= Math.min(S - 1, Math.floor(z1)); cz++)
      for (let cx = Math.max(0, Math.floor(x0)); cx <= Math.min(S - 1, Math.floor(x1)); cx++) {
        const refs = this.cells[cz * S + cx];
        if (!refs) continue;
        for (const r of refs) {
          const m = this.chunks[r >> 16], i = r & 65535;
          if (fn(m, i, m.userData.list[i])) dirty.add(m);
        }
      }
    for (const m of dirty) m.instanceMatrix.needsUpdate = true;
  }
  // remove grass under a building footprint (plus a margin for its dirt apron)
  hideRect(x0, z0, x1, z1) {
    const zero = this._m.makeScale(0, 0, 0);
    this._each(x0, z0, x1, z1, (m, i, p) => {
      if (m.userData.state[i] === 2 || p[0] < x0 || p[0] > x1 || p[1] < z0 || p[1] > z1) return false;
      m.userData.state[i] = 2; m.setMatrixAt(i, zero); return true;
    });
  }
  // flatten grass where feet have worn the ground into a path
  wear(x, z) {
    const t = this.terrain, R = t.splatRes, k = R / this.S;
    const sx = Math.min(R - 1, Math.max(0, Math.floor(x * k))), sz = Math.min(R - 1, Math.max(0, Math.floor(z * k)));
    if (t.splat[(sz * R + sx) * 4] < 92) return;
    const r2 = 0.55 * 0.55, m4 = this._m;
    this._each(x - 0.6, z - 0.6, x + 0.6, z + 0.6, (m, i, p) => {
      if (m.userData.state[i] || (p[0] - x) ** 2 + (p[1] - z) ** 2 > r2) return false;
      m.userData.state[i] = 1;
      m.getMatrixAt(i, m4);
      const e = m4.elements; e[4] *= 0.3; e[5] *= 0.3; e[6] *= 0.3;
      m.setMatrixAt(i, m4); return true;
    });
  }
}

function buildGrass(group, world, terrain, material, quality) {
  const map = world.map, S = map.size, grid = world.grid;
  const density = quality === 'high' ? 3 : 1.4;
  const blades = quality === 'high' ? 12 : 8;
  const variants = [clumpGeometry(blades, 11), clumpGeometry(blades, 23), clumpGeometry(blades, 37), flowerGeometry(5)];
  const rnd = mulberry32(map.seed ? map.seed * 7 + 3 : 9917);
  const sp = terrain.splat, SR = terrain.splatRes / S;
  const splatAt = (x, z, ch) => {
    const sx = Math.min(terrain.splatRes - 1, Math.floor(x * SR)), sz = Math.min(terrain.splatRes - 1, Math.floor(z * SR));
    return sp[(sz * terrain.splatRes + sx) * 4 + ch] / 255;
  };
  const chunks = {};
  const flowerRate = quality === 'high' ? 0.8 : 0.45;
  const spot = (x, z) => {
    if (grid.flags[Math.floor(z) * S + Math.floor(x)]) return null;
    const dirt = splatAt(x, z, 0), rock = splatAt(x, z, 1), sand = splatAt(x, z, 2);
    if (dirt > 0.42 || rock > 0.35 || sand > 0.35) return null;
    const h0 = map.heightAt(x, z);
    if (h0 < 0.12) return null;
    // steep slopes turn to rock in the terrain shader: keep grass off them
    const slope = Math.abs(map.heightAt(x + 0.5, z) - map.heightAt(x - 0.5, z)) + Math.abs(map.heightAt(x, z + 0.5) - map.heightAt(x, z - 0.5));
    if (slope > 0.9) return null;
    return { h0, edge: 1 - Math.min(1, dirt * 2.2 + sand * 2.5 + rock * 2.5), lush: splatAt(x, z, 3) };
  };
  for (let cz = 1; cz < S - 1; cz++) for (let cx = 1; cx < S - 1; cx++) {
    if (map.water[cz * S + cx] !== 0) continue;
    // meadow patches: denser and taller grass in some places, short lawn in others
    const meadow = map.noise2.noise(cx * 0.07 + 13.1, cz * 0.07 - 4.7);
    const mw = Math.max(0, meadow);
    const n = density * (0.5 + mw * 1.5);
    const count = Math.floor(n) + (rnd() < n - Math.floor(n) ? 1 : 0);
    const ck = Math.floor(cx / CHUNK) + '_' + Math.floor(cz / CHUNK);
    for (let i = 0; i < count; i++) {
      const x = cx + rnd(), z = cz + rnd();
      const p = spot(x, z);
      if (!p) continue;
      const tall = (0.6 + Math.min(1, mw * 1.6) * 0.95 + p.lush * 0.3) * (0.45 + p.edge * 0.55);
      (chunks[ck + '_' + (i % 3)] ||= []).push([x, z, p.h0, tall, 0]);
    }
    // wildflowers grow in drifts, each drift mostly one kind
    const fn = map.noise.noise(cx * 0.11 - 7.3, cz * 0.11 + 2.9);
    if (fn > 0.22 && rnd() < (fn - 0.22) * flowerRate) {
      const x = cx + rnd(), z = cz + rnd();
      const p = spot(x, z);
      if (p && p.edge > 0.6) {
        const kn = map.noise2.noise(cx * 0.045 + 3.1, cz * 0.045 - 8.2) * 0.5 + 0.5 + (rnd() - 0.5) * 0.25;
        const kind = Math.max(0, Math.min(3, Math.floor(kn * 4)));
        (chunks[ck + '_3'] ||= []).push([x, z, p.h0, 0.85 + rnd() * 0.3, 0.15 + kind * 0.25]);
      }
    }
  }
  const out = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  for (const key in chunks) {
    const list = chunks[key];
    const vi = +key.split('_')[2];
    const mesh = new THREE.InstancedMesh(variants[vi], material, list.length);
    mesh.receiveShadow = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
    list.forEach(([x, z, y, tall, flower], i) => {
      q.setFromAxisAngle(up, rnd() * Math.PI * 2);
      const s = 0.8 + rnd() * 0.45;
      sc.set(s, s * tall * (0.8 + rnd() * 0.4), s);
      v.set(x, y - 0.03, z);
      m4.compose(v, q, sc);
      mesh.setMatrixAt(i, m4);
      col.setRGB(0.86 + rnd() * 0.28, rnd() < 0.18 ? 0.35 + rnd() * 0.65 : rnd() * 0.2, flower);
      mesh.setColorAt(i, col);
    });
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
    mesh.userData.list = list;
    group.add(mesh);
    out.push(mesh);
  }
  return out;
}
