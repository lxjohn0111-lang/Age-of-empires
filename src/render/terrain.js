// Terrain mesh with texture splatting, painted control map (dirt/rock/sand), and animated water.
import * as THREE from 'three';
import { globalUniforms, GRASS_GLSL } from './materials.js';
import { smoothstep, clamp } from '../util.js';

export const MARGIN = 28;
const SPLAT_RES = 2; // splat pixels per world unit

export class Terrain {
  constructor(map, T, scene) {
    this.map = map;
    this.T = T;
    this.scene = scene;
    const S = map.size;
    this.S = S;
    // ---- splat control texture
    const R = S * SPLAT_RES;
    this.splatRes = R;
    this.splat = new Uint8Array(R * R * 4);
    this.splatTex = new THREE.DataTexture(this.splat, R, R, THREE.RGBAFormat);
    this.splatTex.magFilter = THREE.LinearFilter; this.splatTex.minFilter = THREE.LinearFilter;
    this.splatTex.wrapS = this.splatTex.wrapT = THREE.ClampToEdgeWrapping;
    this.paintBase();
    // ---- height texture for water
    const n = S + 1;
    this.hdata = new Uint8Array(n * n);
    this.heightTex = new THREE.DataTexture(this.hdata, n, n, THREE.RedFormat);
    this.heightTex.magFilter = this.heightTex.minFilter = THREE.LinearFilter;
    this.updateHeightTex();
    this.buildMesh();
    this.buildWater();
  }

  // extended height (including margin outside the playable map)
  extHeight(x, z) {
    const S = this.S;
    const cx = clamp(x, 0, S), cz = clamp(z, 0, S);
    const out = Math.max(cx - x, x - cx, cz - z, z - cz, 0);
    let h = this.map.heightAt(cx, cz);
    if (out > 0) {
      const n = this.map.noise.fbm(x * 0.04 + 31, z * 0.04 - 7, 3);
      h = Math.max(h, 0.3) + out * 0.12 + n * 2.0 * smoothstep(0, 12, out) + smoothstep(4, 28, out) * 3;
    }
    return h;
  }

  buildMesh() {
    const S = this.S, M = MARGIN;
    const W = S + M * 2;
    const seg = W;
    const geo = new THREE.PlaneGeometry(W, W, seg, seg);
    geo.rotateX(-Math.PI / 2);
    geo.translate(S / 2, 0, S / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.extHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    this.geo = geo;
    this.seg = seg;
    const T = this.T;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, color: 0xffffff });
    const uniforms = {
      tGrassD: { value: T.grassDetail.map }, tGrassN: { value: T.grassDetail.normal }, tDirt: { value: T.dirt }, tRock: { value: T.rock }, tSand: { value: T.sand },
      tSplat: { value: this.splatTex }, uMapSize: { value: S },
    };
    mat.customProgramCacheKey = () => 'terrain';
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.uniforms.uFogTex = globalUniforms.uFogTex;
      shader.uniforms.uFogInfo = globalUniforms.uFogInfo;
      shader.uniforms.uTime = globalUniforms.uTime;
      shader.uniforms.uCloudTex = globalUniforms.uCloudTex;
      shader.uniforms.uBiome = globalUniforms.uBiome;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTW;\nvarying vec3 vTN;\nvarying vec2 vFogXZ;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTN = normalize(mat3(modelMatrix) * objectNormal);\nvFogXZ = vTW.xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vTW; varying vec3 vTN;
          uniform sampler2D tGrassD, tGrassN, tDirt, tRock, tSand, tSplat;
          uniform float uMapSize;
          uniform sampler2D uFogTex; uniform sampler2D uCloudTex; uniform vec4 uFogInfo; uniform float uTime; varying vec2 vFogXZ;
          ${GRASS_GLSL}
          float fogVisibility(vec2 xz) {
            vec2 uv = xz * uFogInfo.x;
            float v = texture2D(uFogTex, uv).r;
            vec2 o = max(vec2(0.0), max(-uv, uv - 1.0));
            float outside = clamp(length(o) * 5.0, 0.0, 1.0);
            v = mix(v, 0.22, outside);
            float b = v < 0.5 ? mix(0.035, 0.5, v * 2.0) : mix(0.5, 1.0, (v - 0.5) * 2.0);
            return mix(1.0, b, uFogInfo.y);
          }`)
        .replace('#include <map_fragment>', `
          vec2 uvA = vTW.xz * 0.17;
          vec2 uvB = vTW.xz * 0.047;
          float macro2 = texture2D(uCloudTex, vTW.xz * 0.031 + vec2(0.71, 0.53)).r;
          // meadow: detail strokes + mottling, tinted by the shared palette (same as the grass blades)
          vec2 gUV = vTW.xz * 0.16;
          vec2 gUV2 = mat2(0.8, -0.6, 0.6, 0.8) * vTW.xz * 0.057 + vec2(0.31, 0.17);
          vec4 gd = texture2D(tGrassD, gUV);
          vec4 gd2 = texture2D(tGrassD, gUV2);
          float strokes = mix(gd.r, gd2.r, 0.35);
          float mott = gd.g * 0.45 + gd2.g * 0.55;
          vec3 pal = grassPalette(vTW.xz);
          vec3 grass = pal * (0.5 + strokes * 0.9) * (0.72 + mott * 0.56);
          grass = mix(grass, pal * vec3(0.82, 1.1, 0.86) * 1.12, gd.b * 0.55);
          float gust = windGust(vTW.xz);
          grass *= 1.0 + gust * 0.08 * uBiome.z;
          vec2 suv = vTW.xz / uMapSize;
          vec4 sp = texture2D(tSplat, suv);
          if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) sp = vec4(0.0);
          vec3 dirt = texture2D(tDirt, uvA * 1.15).rgb;
          vec3 dirt2 = texture2D(tDirt, uvB * 2.3).rgb;
          dirt = mix(dirt, dirt2, 0.4);
          vec3 rock = texture2D(tRock, uvA * 0.7).rgb;
          vec3 sand = texture2D(tSand, uvA * 1.2).rgb;
          float slope = 1.0 - clamp(vTN.y, 0.0, 1.0);
          float rockW = max(sp.g, smoothstep(0.22, 0.42, slope));
          float dirtW = smoothstep(0.05, 0.65, sp.r + (macro2 - 0.5) * 0.25 * sp.r);
          // height-aware blend: dirt shows through the gaps between tufts first, giving a crisp natural edge
          dirtW = smoothstep(0.28, 0.72, dirtW + (0.5 - strokes) * 0.75 * min(dirtW, 1.0 - dirtW) * 2.0);
          float grassW = (1.0 - dirtW) * (1.0 - smoothstep(0.1, 0.8, sp.b)) * (1.0 - rockW);
          vec3 col = grass;
          col = mix(col, dirt, dirtW);
          col = mix(col, sand, smoothstep(0.1, 0.8, sp.b));
          col = mix(col, rock, rockW);
          col = mix(col, col * vec3(0.8, 0.95, 0.75), sp.a);
          float wet = smoothstep(0.35, -0.05, vTW.y);
          col *= mix(1.0, 0.72, wet);
          col = mix(col, col * vec3(0.5, 0.62, 0.62), smoothstep(-0.2, -1.6, vTW.y));
          diffuseColor.rgb *= col;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec3 gn = texture2D(tGrassN, gUV).xyz * 2.0 - 1.0;
            vec3 wn = normalize(normalize(vTN) + vec3(gn.x, 0.0, gn.y) * 0.75 * grassW);
            normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
          }`)
        .replace('#include <dithering_fragment>', `
          float cloud = texture2D(uCloudTex, vFogXZ * 0.0065 + vec2(uTime * 0.0042, uTime * 0.0019)).r;
          gl_FragColor.rgb *= 1.0 - smoothstep(0.45, 0.85, cloud) * 0.28;
          float vis = fogVisibility(vFogXZ);
          float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          gl_FragColor.rgb = mix(vec3(lum) * vec3(0.85, 0.9, 1.05), gl_FragColor.rgb, smoothstep(0.45, 0.95, vis)) * vis;
          #include <dithering_fragment>`);
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);
  }

  buildWater() {
    const S = this.S, M = MARGIN;
    const geo = new THREE.PlaneGeometry(S + M * 2, S + M * 2, 1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(S / 2, 0, S / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: globalUniforms.uTime, uFogTex: globalUniforms.uFogTex, uFogInfo: globalUniforms.uFogInfo, uCloudTex: globalUniforms.uCloudTex,
        uHeight: { value: this.heightTex }, uSize: { value: S },
        uSun: { value: new THREE.Vector3(-0.45, 0.75, -0.35).normalize() },
        uCamPos: { value: new THREE.Vector3() },
      },
      vertexShader: `
        varying vec3 vW;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        uniform float uTime; uniform sampler2D uHeight; uniform float uSize; uniform vec3 uSun; uniform vec3 uCamPos;
        uniform sampler2D uFogTex; uniform sampler2D uCloudTex; uniform vec4 uFogInfo;
        varying vec3 vW;
        float fogVisibility(vec2 xz) {
          vec2 uv = xz * uFogInfo.x;
          float v = texture2D(uFogTex, uv).r;
          vec2 o = max(vec2(0.0), max(-uv, uv - 1.0));
          v = mix(v, 0.22, clamp(length(o) * 5.0, 0.0, 1.0));
          float b = v < 0.5 ? mix(0.035, 0.5, v * 2.0) : mix(0.5, 1.0, (v - 0.5) * 2.0);
          return mix(1.0, b, uFogInfo.y);
        }
        void main() {
          vec2 uv = vW.xz / uSize;
          float th = texture2D(uHeight, (vW.xz + 0.5) / (uSize + 1.0)).r * 4.0 - 3.0;
          if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) th = 1.0;
          float depth = -th;
          if (depth < -0.02) discard;
          vec2 p = vW.xz;
          float t = uTime;
          vec3 n = normalize(vec3(
            sin(p.x * 1.3 + t * 1.1) * 0.06 + sin(p.y * 2.1 - t * 1.7 + p.x * 0.6) * 0.05 + sin((p.x + p.y) * 3.7 + t * 2.3) * 0.03,
            1.0,
            cos(p.y * 1.5 + t * 0.9) * 0.06 + cos(p.x * 2.4 + t * 1.5 - p.y * 0.4) * 0.05 + cos((p.x - p.y) * 4.1 - t * 2.1) * 0.03));
          vec3 V = normalize(uCamPos - vW);
          float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
          vec3 deep = vec3(0.04, 0.17, 0.26), shallow = vec3(0.13, 0.42, 0.45);
          vec3 col = mix(shallow, deep, smoothstep(0.0, 1.8, depth));
          vec3 sky = vec3(0.62, 0.76, 0.9);
          col = mix(col, sky, fres * 0.7 + 0.08);
          vec3 H = normalize(uSun + V);
          float spec = pow(max(dot(n, H), 0.0), 180.0) * 2.2;
          col += vec3(1.0, 0.92, 0.75) * spec;
          // shore foam
          float fn = texture2D(uCloudTex, p * 0.21 + vec2(t * 0.02, -t * 0.015)).r;
          float foamBand = smoothstep(0.32, 0.0, depth + sin(t * 1.6 + p.x * 0.8 + p.y * 0.5) * 0.05);
          col = mix(col, vec3(0.92, 0.96, 0.95), foamBand * smoothstep(0.35, 0.65, fn + foamBand * 0.4) * 0.85);
          float cloud = texture2D(uCloudTex, p * 0.0065 + vec2(t * 0.0042, t * 0.0019)).r;
          col *= 1.0 - smoothstep(0.45, 0.85, cloud) * 0.25;
          float vis = fogVisibility(p);
          col *= vis;
          float a = clamp(0.55 + depth * 0.35 + fres * 0.3, 0.0, 0.93) * smoothstep(-0.02, 0.08, depth);
          gl_FragColor = vec4(col, a);
          #include <colorspace_fragment>
        }`,
    });
    this.waterMat = mat;
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = 0;
    this.water.renderOrder = 2;
    this.scene.add(this.water);
  }

  updateHeightTex() {
    const n = this.S + 1;
    for (let i = 0; i < n * n; i++) this.hdata[i] = clamp(Math.round(((this.map.heights[i] + 3) / 4) * 255), 0, 255);
    this.heightTex.needsUpdate = true;
  }

  paintBase() {
    const S = this.S, R = this.splatRes, map = this.map;
    const sp = this.splat;
    for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
      const wx = (x + 0.5) / SPLAT_RES, wz = (y + 0.5) / SPLAT_RES;
      const h = map.heightAt(wx, wz);
      const n = map.noise2.fbm(wx * 0.06, wz * 0.06, 3);
      const n2 = map.noise.noise(wx * 0.2, wz * 0.2);
      const i = (y * R + x) * 4;
      let dirt = smoothstep(0.35, 0.65, n) * 0.55 + smoothstep(0.55, 0.9, n2) * 0.25;
      const sand = smoothstep(0.75, 0.1, h);
      let rock = smoothstep(4.2, 5.2, h) * 0.8;
      const lush = smoothstep(-0.2, -0.6, n) * 0.6;
      sp[i] = clamp(dirt * 255, 0, 255); sp[i + 1] = rock * 255; sp[i + 2] = sand * 255; sp[i + 3] = lush * 255;
    }
    this.splatTex.needsUpdate = true;
  }

  // paint a soft blob on a channel (0 dirt,1 rock,2 sand,3 lush)
  paint(wx, wz, radius, ch, amount, max = 255, rx = null, rz = null) {
    const R = this.splatRes, sp = this.splat;
    const ex = (rx ?? radius) * SPLAT_RES, ez = (rz ?? radius) * SPLAT_RES;
    const cx = wx * SPLAT_RES, cz = wz * SPLAT_RES;
    for (let y = Math.max(0, Math.floor(cz - ez - 1)); y <= Math.min(R - 1, cz + ez + 1); y++)
      for (let x = Math.max(0, Math.floor(cx - ex - 1)); x <= Math.min(R - 1, cx + ex + 1); x++) {
        const dx = (x + 0.5 - cx) / ex, dz = (y + 0.5 - cz) / ez;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > 1) continue;
        const k = 1 - smoothstep(0.55, 1, d);
        const i = (y * R + x) * 4 + ch;
        sp[i] = Math.min(max, sp[i] + amount * k);
      }
    this.splatDirty = true;
  }
  paintRect(tx, tz, s, ch, amount) {
    this.paint(tx + s / 2, tz + s / 2, s / 2 + 0.8, ch, amount, 255, s / 2 + 0.9, s / 2 + 0.9);
  }
  flushSplat() { if (this.splatDirty) { this.splatTex.needsUpdate = true; this.splatDirty = false; } }

  // flatten terrain under a footprint (blending the border)
  flattenRect(tx, tz, s) {
    const map = this.map, n = this.S + 1;
    let sum = 0, cnt = 0;
    for (let z = tz; z <= tz + s; z++) for (let x = tx; x <= tx + s; x++) { sum += map.h(x, z); cnt++; }
    const target = Math.max(0.15, sum / cnt);
    for (let z = tz - 2; z <= tz + s + 2; z++) for (let x = tx - 2; x <= tx + s + 2; x++) {
      if (x < 0 || z < 0 || x > this.S || z > this.S) continue;
      const dx = Math.max(tx - x, 0, x - (tx + s)), dz = Math.max(tz - z, 0, z - (tz + s));
      const d = Math.max(dx, dz);
      const k = d === 0 ? 1 : d === 1 ? 0.55 : 0.2;
      const i = z * n + x;
      map.heights[i] = map.heights[i] * (1 - k) + target * k;
    }
    // update mesh vertices
    const pos = this.geo.attributes.position;
    const W = this.seg + 1;
    for (let z = tz - 2; z <= tz + s + 2; z++) for (let x = tx - 2; x <= tx + s + 2; x++) {
      const vx = x + MARGIN, vz = z + MARGIN;
      if (vx < 0 || vz < 0 || vx >= W || vz >= W) continue;
      pos.setY(vz * W + vx, this.extHeight(x, z));
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.updateHeightTex();
    return target;
  }
}
