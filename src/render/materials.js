// Shader patching for standard materials: fog of war, drifting cloud shadows,
// skeletal-free part animation for instanced units, team colors, foliage sway, flag waving.
import * as THREE from 'three';

export const globalUniforms = {
  uFogTex: { value: null },
  uFogInfo: { value: new THREE.Vector4(1 / 160, 1, 0, 0) }, // x: 1/mapSize, y: fog enabled
  uTime: { value: 0 },
  uCloudTex: { value: null },
  // grass biome: x dryness, y depth (darker, cooler greens), z wind strength, w golden warmth
  uBiome: { value: new THREE.Vector4(0, 0, 1, 0) },
};

// Shared meadow colour and wind field, used by the terrain and the grass blades so they always match.
export const GRASS_GLSL = /* glsl */`
uniform vec4 uBiome;
vec3 grassPalette(vec2 xz) {
  float m1 = texture2D(uCloudTex, xz * 0.0105 + vec2(0.37, 0.11)).r;
  float m2 = texture2D(uCloudTex, xz * 0.034 + vec2(0.71, 0.53)).r;
  float m3 = texture2D(uCloudTex, xz * 0.083 + vec2(0.13, 0.91)).r;
  vec3 deep  = vec3(0.040, 0.125, 0.020);
  vec3 lush  = vec3(0.085, 0.230, 0.026);
  vec3 sunny = vec3(0.190, 0.315, 0.036);
  vec3 dry   = vec3(0.270, 0.250, 0.075);
  vec3 c = mix(deep, lush, smoothstep(0.18, 0.62, m2 + uBiome.x * 0.25 - uBiome.y * 0.35));
  c = mix(c, sunny, smoothstep(0.42, 0.86, m1 + m3 * 0.18 + uBiome.w * 0.3) * (0.62 - uBiome.y * 0.4));
  c = mix(c, dry, clamp(smoothstep(0.58, 0.94, m1 * 0.55 + m3 * 0.6) * 0.42 + uBiome.x * 0.45, 0.0, 0.85));
  c *= 1.0 - uBiome.y * 0.18;
  return c;
}
const vec2 WIND_DIR = vec2(0.8402, 0.5422);
float windGust(vec2 xz) {
  float a = texture2D(uCloudTex, xz * 0.016 - WIND_DIR * uTime * 0.028).r;
  float b = texture2D(uCloudTex, xz * 0.041 - WIND_DIR * uTime * 0.05 + 0.5).r;
  return smoothstep(0.38, 0.92, a * 0.75 + b * 0.35);
}
`;

export const FOG_PARS = /* glsl */`
uniform sampler2D uFogTex;
uniform sampler2D uCloudTex;
uniform vec4 uFogInfo;
uniform float uTime;
varying vec2 vFogXZ;
float fogVisibility(vec2 xz) {
  vec2 uv = xz * uFogInfo.x;
  float v = texture2D(uFogTex, uv).r;
  vec2 o = max(vec2(0.0), max(-uv, uv - 1.0));
  float outside = clamp(length(o) * 5.0, 0.0, 1.0);
  v = mix(v, 0.22, outside);
  float b = v < 0.5 ? mix(0.035, 0.5, v * 2.0) : mix(0.5, 1.0, (v - 0.5) * 2.0);
  return mix(1.0, b, uFogInfo.y);
}
vec3 applyWorldFx(vec3 c) {
  float cloud = texture2D(uCloudTex, vFogXZ * 0.0065 + vec2(uTime * 0.0042, uTime * 0.0019)).r;
  c *= 1.0 - smoothstep(0.45, 0.85, cloud) * 0.28;
  float vis = fogVisibility(vFogXZ);
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 desat = mix(vec3(lum) * vec3(0.85, 0.9, 1.05), c, smoothstep(0.45, 0.95, vis));
  return desat * vis;
}
`;

const ANIM_PARS = /* glsl */`
attribute float aPart;
attribute vec3 aPivot;
attribute float aTeam;
attribute vec2 aMatRM;
attribute vec4 aAnim;
varying vec2 vMatRM;
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
float swingA(float t) {
  if (t < 0.5) return mix(-0.3, -2.8, smoothstep(0.0, 0.5, t));
  if (t < 0.68) return mix(-2.8, -0.35, smoothstep(0.5, 0.68, t));
  return mix(-0.35, -0.3, (t - 0.68) / 0.32);
}
float partAngle() {
  float p = aPart;
  float ph = aAnim.x, amp = aAnim.y, t = aAnim.z, act = aAnim.w;
  if (p < 0.5) return 0.0;
  if (p < 1.5) return sin(ph) * 0.62 * amp;
  if (p < 2.5) return -sin(ph) * 0.62 * amp;
  if (p < 3.5) {
    if (act > 5.5) return 0.75 + sin(t * 6.2832) * 0.08;
    if (act < 0.5) return -sin(ph) * 0.42 * amp;
    if (act < 1.5) return swingA(t);
    if (act < 2.5) return mix(-1.45, -1.62, smoothstep(0.1, 0.7, t)) ;
    if (act < 3.5) return -0.25;
    if (act < 4.5) return -0.95 + sin(t * 6.2832) * 0.3;
    return -2.9 + sin(t * 12.566) * 0.15;
  }
  if (p < 4.5) {
    if (act > 1.5 && act < 2.5) return -1.55;
    if (act > 3.5 && act < 4.5) return -0.85 - sin(t * 6.2832) * 0.3;
    if (act > 0.5 && act < 1.5) return -0.45;
    return sin(ph) * 0.42 * amp;
  }
  if (p < 5.5) return 0.0;
  if (p < 6.5) return sin(ph) * 0.75 * amp;
  if (p < 7.5) return sin(ph + 0.9) * 0.75 * amp;
  if (p < 8.5) return sin(ph + 3.14159) * 0.7 * amp;
  if (p < 9.5) return sin(ph + 4.04) * 0.7 * amp;
  if (p < 10.5) return 0.0;
  if (p < 11.5) return -ph * 0.9;
  if (p < 12.5) {
    if (act < 0.5) return 0.0;
    return t < 0.18 ? mix(0.0, 2.2, t / 0.18) : mix(2.2, 0.0, smoothstep(0.25, 1.0, t));
  }
  if (p < 13.5) return sin(ph * 0.5) * 0.12 * amp + sin(uTime * 2.0 + aPivot.x) * 0.05;
  return 0.0;
}
`;

export function bindUniforms(shader) {
  shader.uniforms.uFogTex = globalUniforms.uFogTex;
  shader.uniforms.uFogInfo = globalUniforms.uFogInfo;
  shader.uniforms.uTime = globalUniforms.uTime;
  shader.uniforms.uCloudTex = globalUniforms.uCloudTex;
  shader.uniforms.uBiome = globalUniforms.uBiome;
}

/**
 * Patch a standard material.
 * opts: { fog, units, sway: {start, amount}, flag }
 */
export function patchMaterial(mat, opts = {}) {
  const o = Object.assign({ fog: true, units: false, sway: null, flag: false }, opts);
  const key = `p${o.fog ? 1 : 0}${o.units ? 1 : 0}${o.sway ? 's' + o.sway.start + '_' + o.sway.amount : ''}${o.flag ? 'f' : ''}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = shader => {
    bindUniforms(shader);
    let vHead = 'uniform float uTime;\n';
    let fHead = '';
    if (o.fog) { vHead += 'varying vec2 vFogXZ;\n'; fHead += FOG_PARS; }
    if (o.units) { vHead += ANIM_PARS; fHead += 'varying vec2 vMatRM;\n'; }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + vHead);
    if (fHead) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + fHead);
    if (o.fog) {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fogWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fogWP = instanceMatrix * fogWP;
        #endif
        fogWP = modelMatrix * fogWP;
        vFogXZ = fogWP.xz;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.rgb = applyWorldFx(gl_FragColor.rgb);\n#include <dithering_fragment>');
    }
    if (o.units) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <color_vertex>', `
          vColor = vec4(1.0);
          #ifdef USE_INSTANCING_COLOR
            vColor.rgb = mix(color.rgb, instanceColor.rgb * color.rgb, aTeam);
          #else
            vColor.rgb = color.rgb;
          #endif
          vMatRM = aMatRM;`)
        .replace('#include <beginnormal_vertex>', `
          float pAng = partAngle();
          mat3 pRot = rotX(pAng);
          vec3 objectNormal = pRot * vec3(normal);`)
        .replace('#include <begin_vertex>', `
          vec3 transformed = aPivot + pRot * (position - aPivot);
          if (aPart > 9.5 && aPart < 10.5 && aAnim.w > 0.5) {
            float tt = aAnim.z;
            transformed.z += tt < 0.35 ? mix(0.0, -0.45, tt / 0.35) : (tt < 0.48 ? mix(-0.45, 0.35, (tt - 0.35) / 0.13) : mix(0.35, 0.0, (tt - 0.48) / 0.52));
          }
          if (aPart > 2.5 && aPart < 3.5 && aAnim.w > 2.5 && aAnim.w < 3.5) {
            float tt = aAnim.z;
            transformed.z += tt < 0.4 ? mix(0.0, -0.15, tt / 0.4) : (tt < 0.55 ? mix(-0.15, 0.42, (tt - 0.4) / 0.15) : mix(0.42, 0.0, (tt - 0.55) / 0.45));
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMatRM.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMatRM.y;');
    }
    if (o.sway) {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            vec2 ip = instanceMatrix[3].xz;
          #else
            vec2 ip = vec2(modelMatrix[3].x, modelMatrix[3].z);
          #endif
          float sw = max(0.0, position.y - ${o.sway.start.toFixed(2)}) * ${o.sway.amount.toFixed(3)};
          transformed.x += sin(uTime * 1.3 + ip.x * 0.37 + ip.y * 0.21) * sw;
          transformed.z += cos(uTime * 1.1 + ip.x * 0.29 - ip.y * 0.33) * sw * 0.7;
        }`);
    }
    if (o.flag) {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float fw = uv.x;
          float ph = modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.3;
          transformed.z += sin(uTime * 4.5 + uv.x * 7.0 + ph) * 0.14 * fw;
          transformed.y += sin(uTime * 3.1 + uv.x * 5.0 + ph) * 0.04 * fw;
        }`);
    }
  };
  return mat;
}

// Depth material for animated units (so swinging limbs cast correct shadows)
export function unitDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.customProgramCacheKey = () => 'unitdepth';
  m.onBeforeCompile = shader => {
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\n' + ANIM_PARS)
      .replace('#include <begin_vertex>', `
        float pAng = partAngle();
        mat3 pRot = rotX(pAng);
        vec3 transformed = aPivot + pRot * (position - aPivot);`);
  };
  return m;
}

export function makeCloudTexture() {
  const w = 128;
  const c = document.createElement('canvas'); c.width = c.height = w;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, w);
  // value noise, tileable
  const grid = 8; const vals = [];
  const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < grid * grid; i++) vals.push(rnd());
  const g2 = 16; const vals2 = []; for (let i = 0; i < g2 * g2; i++) vals2.push(rnd());
  const sample = (arr, g, x, y) => {
    const fx = (x / w) * g, fy = (y / w) * g;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const v = (i, j) => arr[((j % g) + g) % g * g + (((i % g) + g) % g)];
    return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
  };
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const v = sample(vals, grid, x, y) * 0.65 + sample(vals2, g2, x, y) * 0.35;
    const i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
