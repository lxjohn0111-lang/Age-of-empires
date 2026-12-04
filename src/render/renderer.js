// Main 3D renderer: scene setup, lighting, instanced units/trees, buildings, effects, camera, picking, icons.
import * as THREE from 'three';
import { buildTextures, emblemCanvas } from './textures.js';
import { patchMaterial, unitDepthMaterial, globalUniforms, makeCloudTexture } from './materials.js';
import { buildUnitGeometries, buildCarryGeometries, buildProjectileGeometries } from './unitModels.js';
import { buildBuildingModels, buildNatureGeometries, buildScaffold, buildRubble } from './buildingModels.js';
import { Terrain, MARGIN } from './terrain.js';
import { Particles } from './particles.js';
import { FACTIONS } from '../game/defs.js';
import { clamp, lerp, dist } from '../util.js';

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ instanced pool
class InstPool {
  constructor(parent, geo, mat, cap, opts = {}) {
    this.parent = parent; this.geo = geo; this.mat = mat; this.opts = opts;
    this.create(cap);
  }
  create(cap) {
    if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); }
    this.cap = cap;
    const geo = this.geo;
    if (this.opts.anim) {
      this.anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      this.anim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', this.anim);
    }
    const m = new THREE.InstancedMesh(geo, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.opts.color) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = !!this.opts.shadow;
    m.receiveShadow = !!this.opts.receive;
    if (this.opts.depth) m.customDepthMaterial = this.opts.depth;
    m.renderOrder = this.opts.order || 0;
    this.mesh = m;
    this.parent.add(m);
    this.n = 0;
  }
  begin() { this.n = 0; }
  push(el, r = 1, g = 1, b = 1, a0 = 0, a1 = 0, a2 = 0, a3 = 0) {
    if (this.n >= this.cap) {
      const old = { m: this.mesh.instanceMatrix.array.slice(0, this.n * 16), c: this.mesh.instanceColor ? this.mesh.instanceColor.array.slice(0, this.n * 3) : null, a: this.anim ? this.anim.array.slice(0, this.n * 4) : null };
      const n = this.n;
      this.create(this.cap * 2);
      this.mesh.instanceMatrix.array.set(old.m);
      if (old.c) this.mesh.instanceColor.array.set(old.c);
      if (old.a) this.anim.array.set(old.a);
      this.n = n;
    }
    const i = this.n++;
    this.mesh.instanceMatrix.array.set(el, i * 16);
    if (this.mesh.instanceColor) { const c = this.mesh.instanceColor.array; c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }
    if (this.anim) { const a = this.anim.array; a[i * 4] = a0; a[i * 4 + 1] = a1; a[i * 4 + 2] = a2; a[i * 4 + 3] = a3; }
  }
  end() {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (!this.n) return;
    m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, this.n * 16); m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, this.n * 3); m.instanceColor.needsUpdate = true; }
    if (this.anim) { this.anim.clearUpdateRanges(); this.anim.addUpdateRange(0, this.n * 4); this.anim.needsUpdate = true; }
  }
  dispose() { this.parent.remove(this.mesh); this.mesh.dispose(); }
}

function yawMatrix(out, x, y, z, ang, s = 1) {
  const c = Math.cos(ang) * s, sn = Math.sin(ang) * s;
  const e = out;
  e[0] = c; e[1] = 0; e[2] = -sn; e[3] = 0;
  e[4] = 0; e[5] = s; e[6] = 0; e[7] = 0;
  e[8] = sn; e[9] = 0; e[10] = c; e[11] = 0;
  e[12] = x; e[13] = y; e[14] = z; e[15] = 1;
  return e;
}
const EL = new Float32Array(16);

export class GameRenderer {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas;
    this.quality = quality;
    const r = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = quality !== 'low';
    r.shadowMap.type = THREE.PCFShadowMap;
    this.r = r;
    this.scene = new THREE.Scene();
    this.skyColor = new THREE.Color('#a9c6dc');
    this.scene.background = this.skyColor.clone();
    this.scene.fog = new THREE.Fog(this.skyColor.clone(), 80, 260);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 600);
    this.cam = { x: 80, z: 80, dist: 46, tdist: 46, min: 18, max: 92, yaw: 0, shake: 0 };
    // lights
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a4a30, 0.75);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
    this.sun.castShadow = quality !== 'low';
    const ss = quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(ss, ss);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 220;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.sunDir = new THREE.Vector3(-0.42, 0.78, -0.46).normalize();
    // textures, env, models
    this.T = buildTextures();
    globalUniforms.uCloudTex.value = makeCloudTexture();
    this.makeEnvironment();
    this.makeMaterials();
    this.unitGeos = buildUnitGeometries();
    this.carryGeos = buildCarryGeometries();
    this.projGeos = buildProjectileGeometries();
    this.bmodels = buildBuildingModels();
    this.nature = buildNatureGeometries();
    this.scaffolds = {}; this.rubbles = {};
    for (const s of [2, 3, 4, 5, 7]) { this.scaffolds[s] = buildScaffold(s); this.rubbles[s] = buildRubble(s); }
    this.particles = new Particles(this.scene, this.T.particle);
    this.raycaster = new THREE.Raycaster();
    this.frustum = new THREE.Frustum();
    this.projScreen = new THREE.Matrix4();
    this.overlay = null;
    this.floaters = [];
    this.markers = [];
    this.iconCache = {};
    this.time = 0;
    this.makeMarkers();
  }

  makeEnvironment() {
    const pm = new THREE.PMREMGenerator(this.r);
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; void main(){ vec3 d = normalize(vP); float h = d.y;
        vec3 sky = mix(vec3(0.75,0.82,0.9), vec3(0.32,0.52,0.82), smoothstep(0.0,0.8,h));
        vec3 ground = mix(vec3(0.42,0.38,0.3), vec3(0.25,0.22,0.17), smoothstep(0.0,-0.6,h));
        vec3 c = h > 0.0 ? sky : ground;
        float sun = pow(max(dot(d, normalize(vec3(-0.42,0.78,-0.46))),0.0), 200.0);
        c += vec3(1.0,0.9,0.7) * sun * 6.0;
        gl_FragColor = vec4(c,1.0); }`,
    });
    env.add(new THREE.Mesh(geo, mat));
    this.envTex = pm.fromScene(env, 0.02).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.55;
    pm.dispose();
  }

  makeMaterials() {
    const T = this.T;
    const std = (o, patch = {}) => patchMaterial(new THREE.MeshStandardMaterial(o), patch);
    this.unitMat = std({ vertexColors: true, roughness: 0.8, metalness: 0 }, { units: true });
    this.unitDepth = unitDepthMaterial();
    this.treeMat = std({ vertexColors: true, roughness: 0.92 }, { sway: { start: 1.1, amount: 0.035 } });
    this.grassMat = std({ map: T.grassCard, alphaTest: 0.4, side: THREE.FrontSide, roughness: 1 }, { sway: { start: 0.05, amount: 0.12 } });
    this.decorMat = std({ vertexColors: true, roughness: 0.95 }, {});
    const tex = (t, o = {}) => std({ map: t.map || t, normalMap: t.normal || null, roughness: 0.88, ...o });
    this.bm = {
      stone: tex(T.stone), wood: tex(T.wood), darkWood: tex(T.darkWood), plaster: tex(T.plaster),
      roof: tex(T.roof, { roughness: 0.75 }), roofBlue: tex(T.roofBlue, { roughness: 0.7 }), thatch: tex(T.thatch, { roughness: 1 }),
      shingle: tex(T.shingle, { roughness: 0.8 }), cobble: tex(T.cobble),
      metal: std({ color: 0x8f969e, metalness: 0.85, roughness: 0.35 }), gold: std({ color: 0xd8aa3a, metalness: 1, roughness: 0.28 }),
      dark: std({ color: 0x241d17, roughness: 1 }),
      glow: std({ color: 0x3a2a10, emissive: 0xffb44a, emissiveIntensity: 1.6 }),
      glowHot: std({ color: 0x401808, emissive: 0xff6a1a, emissiveIntensity: 3 }),
      glowBlue: std({ color: 0x203050, emissive: 0x6fa8ff, emissiveIntensity: 1.6 }),
      glowRune: std({ color: 0x103040, emissive: 0x7fe0ff, emissiveIntensity: 2.2 }),
      hay: std({ map: T.thatch.map, color: 0xe6c870, roughness: 1 }),
      white: std({ map: T.cloth, color: 0xf0e8d8, roughness: 0.95 }),
      rope: std({ color: 0x8a7a5a, roughness: 1 }),
      water: std({ color: 0x2a5a6a, roughness: 0.1, metalness: 0.2 }),
      crop: std({ map: T.farm, roughness: 1 }),
      dirtpad: std({ map: T.dirt, roughness: 1 }),
      leaf: std({ color: 0x4e7a2e, roughness: 0.9 }),
    };
    this.teamMats = [];
  }

  teamMaterials(pid) {
    if (this.teamMats[pid]) return this.teamMats[pid];
    const p = this.world.players[pid];
    const col = new THREE.Color(p.color);
    const team = patchMaterial(new THREE.MeshStandardMaterial({ color: col, map: this.T.cloth, roughness: 0.9 }));
    // banner texture: team field + gold emblem
    const c = document.createElement('canvas'); c.width = 128; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = p.color; ctx.fillRect(0, 0, 128, 96);
    const grd = ctx.createLinearGradient(0, 0, 128, 0); grd.addColorStop(0, 'rgba(0,0,0,0.25)'); grd.addColorStop(1, 'rgba(255,255,255,0.08)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = '#e8c35a'; ctx.fillRect(0, 0, 128, 6); ctx.fillRect(0, 90, 128, 6); ctx.fillRect(0, 0, 6, 96);
    const sig = FACTIONS[p.faction] ? FACTIONS[p.faction].sigil : 'crown';
    ctx.drawImage(emblemCanvas(sig, '#f2d27a', null, 80), 30, 8);
    const ft = new THREE.CanvasTexture(c); ft.colorSpace = THREE.SRGBColorSpace;
    const flag = patchMaterial(new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.9 }), { flag: true });
    const rune = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x102030, emissive: col, emissiveIntensity: 2.4 }));
    this.teamMats[pid] = { team, flag, rune, col };
    return this.teamMats[pid];
  }

  makeMarkers() {
    const ring = new THREE.RingGeometry(0.82, 1.0, 32); ring.rotateX(-Math.PI / 2);
    this.ringGeo = ring;
    const sq = new THREE.BufferGeometry();
    const pts = [];
    const add = (x0, z0, x1, z1) => { pts.push(x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z0, x1, 0, z1, x0, 0, z1); };
    const t = 0.06;
    add(-0.5, -0.5, 0.5, -0.5 + t); add(-0.5, 0.5 - t, 0.5, 0.5); add(-0.5, -0.5, -0.5 + t, 0.5); add(0.5 - t, -0.5, 0.5, 0.5);
    sq.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    sq.computeVertexNormals();
    this.squareGeo = sq;
    this.markerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }

  // ------------------------------------------------------------------ world setup
  setWorld(world, fog, humanPid) {
    if (this.worldGroup) this.disposeWorld();
    this.world = world; this.fog = fog; this.human = humanPid;
    this.teamMats = [];
    const g = new THREE.Group();
    this.worldGroup = g;
    this.scene.add(g);
    const S = world.map.size;
    this.terrain = new Terrain(world.map, this.T, g);
    // fog texture
    this.fogTex = new THREE.DataTexture(fog.display, S, S, THREE.RedFormat);
    this.fogTex.magFilter = this.fogTex.minFilter = THREE.LinearFilter;
    this.fogTex.needsUpdate = true;
    globalUniforms.uFogTex.value = this.fogTex;
    globalUniforms.uFogInfo.value.set(1 / S, 1, 0, 0);
    // pools
    this.unitPools = {};
    for (const k in this.unitGeos) this.unitPools[k] = new InstPool(g, this.unitGeos[k].clone(), this.unitMat, k.startsWith('villager') ? 64 : 32, { anim: true, color: true, shadow: true, depth: this.unitDepth });
    this.carryPools = {};
    for (const k in this.carryGeos) this.carryPools[k] = new InstPool(g, this.carryGeos[k].clone(), this.unitMat, 64, { anim: true, shadow: true });
    this.projPools = {};
    for (const k in this.projGeos) this.projPools[k] = new InstPool(g, this.projGeos[k].clone(), this.unitMat, 64, { anim: true, shadow: false });
    this.ringPool = new InstPool(g, this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }), 128, { color: true, order: 3 });
    this.squarePool = new InstPool(g, this.squareGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }), 16, { color: true, order: 3 });
    // resources
    this.buildResourceVisuals();
    this.buildDecor();
    // buildings
    this.bmeshes = new Map();
    this.rubbleList = [];
    this.shrineMeshes = [];
    for (const s of world.shrines) this.makeShrine(s);
    // listen to world events
    world.on('buildingAdded', b => this.onBuildingAdded(b));
    world.on('buildingDestroyed', b => this.onBuildingDestroyed(b));
    world.on('resourceDepleted', r => this.onResourceDepleted(r));
    world.on('treeFell', r => { this.particles.leaves(r.x, this.world.map.groundAt(r.x, r.z) + 2.4, r.z, 12); });
    for (const b of world.buildings) this.onBuildingAdded(b);
    // ghost
    this.ghost = null;
    this.selectionIds = new Set();
    this.fogTimer = 0;
    this.smokeT = 0;
    this.pathT = 0;
  }

  disposeWorld() {
    this.scene.remove(this.worldGroup);
    this.worldGroup.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    if (this.terrain) { this.terrain.geo.dispose(); this.terrain.splatTex.dispose(); }
    this.worldGroup = null;
    for (const m of this.markers) m.mesh.visible = false;
    this.particles.smoke.alive = 0; this.particles.glow.alive = 0;
    this.floaters = [];
  }

  buildResourceVisuals() {
    const W = this.world, g = this.worldGroup;
    const S = W.map.size;
    // trees: chunked instanced meshes
    const CH = 32;
    this.treeChunks = new Map();
    const bySp = {};
    for (const r of W.resources) if (r.rkind === 'tree') {
      const key = `${r.species}_${Math.floor(r.x / CH)}_${Math.floor(r.z / CH)}`;
      (bySp[key] ||= []).push(r);
    }
    for (const key in bySp) {
      const sp = key.split('_')[0];
      const list = bySp[key];
      const mesh = new THREE.InstancedMesh(this.nature[sp], this.treeMat, list.length);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      list.forEach((r, i) => {
        r._chunk = mesh; r._idx = i;
        this.writeTree(r);
        const v = 0.85 + Math.random() * 0.3;
        _c.setRGB(v * (0.95 + Math.random() * 0.1), v, v * (0.9 + Math.random() * 0.15));
        mesh.setColorAt(i, _c);
      });
      mesh.computeBoundingSphere();
      g.add(mesh);
    }
    this.stumpPool = new InstPool(g, this.nature.stump, this.decorMat, 256, { shadow: true });
    this.stumps = [];
    // berries
    const berries = W.resources.filter(r => r.rkind === 'berry');
    this.berryMesh = new THREE.InstancedMesh(this.nature.berry, this.unitMat, Math.max(1, berries.length));
    this.berryMesh.castShadow = true;
    berries.forEach((r, i) => { r._idx = i; r._chunk = this.berryMesh; this.writeStatic(this.berryMesh, i, r.x, r.z, r.angle, 1); });
    g.add(this.berryMesh);
    // deposits
    this.depositMeshes = new Map();
    for (const r of W.resources) if (r.rkind === 'gold' || r.rkind === 'stone') {
      const m = new THREE.Mesh(this.nature[r.rkind], this.unitMat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(r.x, W.map.groundAt(r.x, r.z) - 0.05, r.z);
      m.rotation.y = r.angle;
      m.scale.setScalar(1.25);
      g.add(m);
      this.depositMeshes.set(r, m);
      this.terrain.paint(r.x, r.z, 2.4, 1, 140);
      this.terrain.paint(r.x, r.z, 2.8, 0, 90);
    }
    // berry soil + start area dirt
    for (const r of berries) this.terrain.paint(r.x, r.z, 1.2, 0, 50);
    for (const p of W.players) if (p.start) this.terrain.paint(p.start.x, p.start.z, 7, 0, 120);
    this.terrain.flushSplat();
  }

  writeTree(r) {
    const W = this.world;
    const y = W.map.groundAt(r.x, r.z) - 0.05;
    const s = r.scale;
    if (!r.alive) { _m.makeScale(0, 0, 0); r._chunk.setMatrixAt(r._idx, _m); r._chunk.instanceMatrix.needsUpdate = true; return; }
    if (r.felled) {
      const t = r.fallT;
      const fall = Math.min(1, t * t) * (Math.PI / 2 - 0.08);
      _m.makeRotationY(r.fallAngle + Math.PI);
      _m2.makeRotationX(fall);
      _m.multiply(_m2);
      // shrink as it is chopped
      const k = 0.45 + 0.55 * (r.amount / r.maxAmount);
      _m2.makeScale(s * k, s * k, s * k);
      _m.multiply(_m2);
      _m.setPosition(r.x, y + 0.05, r.z);
    } else {
      _m.makeRotationY(r.angle);
      _m2.makeScale(s, s * (0.9 + (r.id % 7) * 0.04), s);
      _m.multiply(_m2);
      _m.setPosition(r.x, y, r.z);
    }
    r._chunk.setMatrixAt(r._idx, _m);
    r._chunk.instanceMatrix.needsUpdate = true;
  }
  writeStatic(mesh, i, x, z, ang, s) {
    const y = this.world.map.groundAt(x, z) - 0.02;
    yawMatrix(EL, x, y, z, ang, s);
    _m.fromArray(EL);
    mesh.setMatrixAt(i, _m);
    mesh.instanceMatrix.needsUpdate = true;
  }

  buildDecor() {
    const W = this.world, g = this.worldGroup, map = W.map;
    const kinds = { rock: [], bush: [], flowers: [] };
    for (const d of W.decor) kinds[d.kind].push(d);
    for (const k in kinds) {
      const list = kinds[k];
      if (!list.length) continue;
      const m = new THREE.InstancedMesh(this.nature[k], this.decorMat, list.length);
      m.receiveShadow = true; m.castShadow = k !== 'flowers';
      list.forEach((d, i) => { yawMatrix(EL, d.x, map.groundAt(d.x, d.z) - 0.03, d.z, d.rot, d.s); _m.fromArray(EL); m.setMatrixAt(i, _m); });
      m.computeBoundingSphere();
      g.add(m);
    }
    // grass tufts: chunked
    if (this.quality === 'low') return;
    const card = new THREE.PlaneGeometry(0.9, 0.55, 1, 1);
    card.translate(0, 0.27, 0);
    const card2 = card.clone(); card2.rotateY(Math.PI / 2);
    const card3 = card.clone(); card3.rotateY(Math.PI / 4);
    const geo = mergeSimple([card, card2, card3]);
    const S = map.size;
    const CH = 40;
    const count = this.quality === 'high' ? 26000 : 12000;
    const chunks = {};
    for (let i = 0; i < count; i++) {
      const x = 1 + Math.random() * (S - 2), z = 1 + Math.random() * (S - 2);
      const cx = Math.floor(x), cz = Math.floor(z);
      if (map.water[cz * S + cx] !== 0) continue;
      if (W.grid.flags[cz * S + cx]) continue;
      const n = map.noise2.noise(x * 0.08, z * 0.08);
      if (n < -0.25 && Math.random() < 0.7) continue;
      const key = Math.floor(x / CH) + '_' + Math.floor(z / CH);
      (chunks[key] ||= []).push([x, z]);
    }
    this.grassChunks = [];
    for (const key in chunks) {
      const list = chunks[key];
      const m = new THREE.InstancedMesh(geo, this.grassMat, list.length);
      m.receiveShadow = true;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      list.forEach(([x, z], i) => {
        const s = 0.7 + Math.random() * 0.7;
        yawMatrix(EL, x, map.heightAt(x, z) - 0.02, z, Math.random() * 6.28, s);
        _m.fromArray(EL); m.setMatrixAt(i, _m);
        const v = 0.75 + Math.random() * 0.4; _c.setRGB(v, v * (0.95 + Math.random() * 0.1), v * 0.8); m.setColorAt(i, _c);
      });
      m.computeBoundingSphere();
      m.userData.list = list;
      g.add(m);
      this.grassChunks.push(m);
    }
  }

  hideGrassRect(x0, z0, x1, z1) {
    if (!this.grassChunks) return;
    for (const m of this.grassChunks) {
      const list = m.userData.list;
      let dirty = false;
      for (let i = 0; i < list.length; i++) {
        const [x, z] = list[i];
        if (x > x0 - 0.3 && x < x1 + 0.3 && z > z0 - 0.3 && z < z1 + 0.3) { _m.makeScale(0, 0, 0); m.setMatrixAt(i, _m); dirty = true; }
      }
      if (dirty) m.instanceMatrix.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ buildings
  onBuildingAdded(b) {
    const W = this.world;
    const tm = this.teamMaterials(b.owner);
    const models = this.bmodels[b.type];
    const model = models[b.variant % models.length];
    const grp = new THREE.Group();
    const body = new THREE.Group();
    for (const key in model.geo) {
      let mat = this.bm[key];
      if (key === 'team') mat = tm.team;
      if (!mat) mat = this.bm.wood;
      const mesh = new THREE.Mesh(model.geo[key], mat);
      mesh.castShadow = !key.startsWith('glow') && key !== 'crop' && key !== 'dirtpad';
      mesh.receiveShadow = true;
      body.add(mesh);
    }
    // flags
    const flagGeo = this._flagGeo || (this._flagGeo = (() => { const fg = new THREE.PlaneGeometry(0.95, 0.62, 8, 3); fg.translate(0.475, -0.31, 0); return fg; })());
    for (const f of model.flags || []) {
      const fm = new THREE.Mesh(flagGeo, tm.flag);
      fm.position.set(f.x + 0.04, f.y, f.z);
      fm.castShadow = true;
      body.add(fm);
    }
    if (model.sails) {
      const sg = new THREE.Group();
      for (const key in model.sails.geo) { const m = new THREE.Mesh(model.sails.geo[key], this.bm[key]); m.castShadow = true; sg.add(m); }
      sg.position.set(...model.sails.pos);
      body.add(sg);
      grp.userData.sails = sg;
    }
    grp.add(body);
    grp.userData.body = body;
    const scaffold = new THREE.Group();
    const sgeo = this.scaffolds[b.size] || this.scaffolds[4];
    for (const key in sgeo) { const m = new THREE.Mesh(sgeo[key], this.bm[key]); m.castShadow = true; m.receiveShadow = true; scaffold.add(m); }
    grp.add(scaffold);
    grp.userData.scaffold = scaffold;
    grp.userData.model = model;
    // flatten ground & paint dirt
    let y;
    if (!b.def.walkable) y = this.terrain.flattenRect(b.tx, b.tz, b.size);
    else y = this.terrain.flattenRect(b.tx, b.tz, b.size);
    this.terrain.paintRect(b.tx, b.tz, b.size, 0, b.def.isFarm ? 40 : 170);
    this.terrain.flushSplat();
    this.hideGrassRect(b.tx, b.tz, b.tx + b.size, b.tz + b.size);
    const rot = b.type === 'house' || b.type === 'farm' ? [0, Math.PI / 2, Math.PI, -Math.PI / 2][b.id % 4] : 0;
    grp.position.set(b.x, y, b.z);
    body.rotation.y = rot;
    this.worldGroup.add(grp);
    this.bmeshes.set(b, grp);
    // units standing on flattened ground keep their y from heightAt, so nothing else to do
  }

  onBuildingDestroyed(b) {
    const grp = this.bmeshes.get(b);
    if (!grp) return;
    this.bmeshes.delete(b);
    grp.userData.dying = 0;
    this.rubbleList.push({ grp, b, t: 0 });
    const y = grp.position.y;
    this.particles.collapse(b.x, y, b.z, b.size);
    this.addShake(Math.min(1, b.size / 5));
    // rubble
    const rg = new THREE.Group();
    const rgeo = this.rubbles[b.size] || this.rubbles[4];
    for (const key in rgeo) { const m = new THREE.Mesh(rgeo[key], this.bm[key]); m.receiveShadow = true; m.castShadow = true; rg.add(m); }
    rg.position.set(b.x, y, b.z);
    this.worldGroup.add(rg);
    this.rubbleList.push({ grp: rg, rubble: true, t: 0 });
    if (b.def.isFarm) this.terrain.paintRect(b.tx, b.tz, b.size, 0, 60);
  }

  makeShrine(s) {
    const model = this.bmodels.shrine[0];
    const grp = new THREE.Group();
    const runeMat = this.bm.glowRune.clone();
    patchMaterial(runeMat);
    for (const key in model.geo) {
      const m = new THREE.Mesh(model.geo[key], key === 'glowRune' ? runeMat : this.bm[key]);
      m.castShadow = true; m.receiveShadow = true;
      grp.add(m);
    }
    const y = this.terrain.flattenRect(s.tx, s.tz, 3);
    grp.position.set(s.x, y, s.z);
    // capture ring
    const ringGeo = new THREE.RingGeometry(5.1, 5.4, 64, 1, 0, Math.PI * 2);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.12;
    grp.add(ring);
    const progGeo = new THREE.RingGeometry(5.1, 5.5, 64, 1, 0, 0.01);
    const prog = new THREE.Mesh(progGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
    prog.rotation.x = -Math.PI / 2; prog.position.y = 0.14;
    grp.add(prog);
    this.terrain.paint(s.x, s.z, 2.6, 0, 80);
    this.hideGrassRect(s.tx - 1, s.tz - 1, s.tx + 4, s.tz + 4);
    this.worldGroup.add(grp);
    this.shrineMeshes.push({ s, grp, runeMat, ringMat, prog, lastP: -1 });
  }

  onResourceDepleted(r) {
    if (r.rkind === 'tree') {
      this.writeTree(r);
      this.stumps.push({ x: r.x, z: r.z, a: r.angle, s: r.scale });
      this.particles.chips(r.x, this.world.map.groundAt(r.x, r.z) + 0.4, r.z, [0.6, 0.42, 0.25], 6);
    } else if (r.rkind === 'berry') {
      _m.makeScale(0, 0, 0); r._chunk.setMatrixAt(r._idx, _m); r._chunk.instanceMatrix.needsUpdate = true;
    } else if (this.depositMeshes && this.depositMeshes.has(r)) {
      const m = this.depositMeshes.get(r);
      this.worldGroup.remove(m);
      this.depositMeshes.delete(r);
      this.particles.dust(r.x, this.world.map.groundAt(r.x, r.z), r.z, 14, [0.6, 0.56, 0.5], 1.5, 1);
    }
  }

  // ------------------------------------------------------------------ camera
  resize(w, h) {
    this.r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.w = w; this.h = h;
    if (this.overlay) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.overlay.width = w * dpr; this.overlay.height = h * dpr;
      this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  setOverlay(canvas) { this.overlay = canvas; this.overlayCtx = canvas.getContext('2d'); }
  addShake(s) { this.cam.shake = Math.min(1.2, this.cam.shake + s); }

  updateCamera(dt) {
    const c = this.cam, map = this.world ? this.world.map : null;
    c.dist = lerp(c.dist, c.tdist, Math.min(1, dt * 8));
    if (map) { c.x = clamp(c.x, 4, map.size - 4); c.z = clamp(c.z, 6, map.size + 2); }
    const k = (c.dist - c.min) / (c.max - c.min);
    const pitch = lerp(0.88, 1.08, k);
    const gy = map ? Math.max(0, map.heightAt(c.x, c.z)) : 0;
    c.gy = lerp(c.gy ?? gy, gy, Math.min(1, dt * 3));
    let sx = 0, sz = 0;
    if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 2); sx = (Math.random() - 0.5) * c.shake * 0.6; sz = (Math.random() - 0.5) * c.shake * 0.6; }
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const back = c.dist * Math.cos(pitch);
    this.camera.position.set(c.x + sy * back + sx, c.gy + c.dist * Math.sin(pitch), c.z + cy * back + sz);
    this.camera.lookAt(c.x + sx, c.gy, c.z + sz);
    this.camera.updateMatrixWorld();
    // sun shadow follows the view
    const sd = this.sunDir;
    const ext = clamp(c.dist * 1.05, 34, 80);
    this.sun.position.set(c.x + sd.x * 90, c.gy + sd.y * 90, c.z - 6 + sd.z * 90);
    this.sun.target.position.set(c.x, c.gy, c.z - 6);
    const sc = this.sun.shadow.camera;
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    this.scene.fog.near = c.dist * 1.6; this.scene.fog.far = c.dist * 4.2 + 40;
    this.particles.setScale(this.h * 0.9);
    if (this.terrain) this.terrain.waterMat.uniforms.uCamPos.value.copy(this.camera.position);
  }
  centerOn(x, z) { this.cam.x = x; this.cam.z = z + this.cam.dist * 0.015; }

  // screen -> ground
  screenToGround(sx, sy) {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const ray = this.raycaster.ray;
    const map = this.world.map;
    let t = 0, prevT = 0;
    const o = ray.origin, d = ray.direction;
    for (let i = 0; i < 600; i++) {
      t += 0.6;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const h = Math.max(map.heightAt(x, z), -0.1);
      if (y <= h) {
        let a = prevT, b = t;
        for (let k = 0; k < 8; k++) {
          const m = (a + b) / 2;
          const mx = o.x + d.x * m, my = o.y + d.y * m, mz = o.z + d.z * m;
          if (my <= Math.max(map.heightAt(mx, mz), -0.1)) b = m; else a = m;
        }
        return { x: o.x + d.x * b, z: o.z + d.z * b, y: o.y + d.y * b };
      }
      prevT = t;
    }
    // fallback: plane y=0
    const tt = -o.y / d.y;
    return { x: o.x + d.x * tt, z: o.z + d.z * tt, y: 0 };
  }
  project(x, y, z) {
    _v.set(x, y, z).project(this.camera);
    return { x: (_v.x * 0.5 + 0.5) * this.w, y: (-_v.y * 0.5 + 0.5) * this.h, z: _v.z };
  }
  rayHitsBox(sx, sy, x0, y0, z0, x1, y1, z1) {
    const ndc = new THREE.Vector2((sx / this.w) * 2 - 1, -(sy / this.h) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const box = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    const p = this.raycaster.ray.intersectBox(box, _v);
    return p ? p.distanceTo(this.camera.position) : null;
  }
  // ground quad seen by the camera (for minimap)
  viewQuad() {
    const pts = [[0, 46], [this.w, 46], [this.w, this.h], [0, this.h]];
    return pts.map(([x, y]) => this.screenToGround(x, y));
  }

  // ------------------------------------------------------------------ per frame
  visibleToHuman(e) {
    if (e.owner === this.human) return true;
    if (e.kind === 'building') return this.fog.isExplored(e.x, e.z);
    return this.fog.isVisible(e.x, e.z);
  }
  modelKey(u) {
    if (u.isVillager) {
      let tool = u.tool || 'none';
      if (u.carry.amt > 0 && u.moving) tool = 'none';
      if (u.order.type === 'build') tool = 'hammer';
      return `villager_${u.female ? 'f' : 'm'}_${tool}`;
    }
    return u.type;
  }

  render(dt, ui) {
    const W = this.world;
    this.time += dt;
    globalUniforms.uTime.value = this.time;
    this.updateCamera(dt);
    if (!W) { this.r.render(this.scene, this.camera); return; }
    this.projScreen.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    // fog texture
    this.fogTex.needsUpdate = true;
    const map = W.map;
    const sphere = new THREE.Sphere(new THREE.Vector3(), 2);
    const inView = (x, y, z, r = 2) => { sphere.center.set(x, y, z); sphere.radius = r; return this.frustum.intersectsSphere(sphere); };
    // ---------------- units
    for (const k in this.unitPools) this.unitPools[k].begin();
    for (const k in this.carryPools) this.carryPools[k].begin();
    this.ringPool.begin(); this.squarePool.begin();
    const humanTeam = W.players[this.human].team;
    this.visibleUnits = [];
    for (const u of W.units) {
      if (!u.alive || u.garrison) continue;
      const y = map.groundAt(u.x, u.z);
      if (!inView(u.x, y + 0.8, u.z, 2.5)) continue;
      if (!this.visibleToHuman(u)) continue;
      this.visibleUnits.push(u);
      const key = this.modelKey(u);
      const pool = this.unitPools[key];
      if (!pool) continue;
      const A = u.anim;
      const bob = A.amp * Math.abs(Math.sin(A.walk)) * (u.isCav ? 0.06 : 0.04);
      yawMatrix(EL, u.x, y + bob, u.z, u.angle, 1);
      let r = 1, g = 1, b = 1;
      if (u.owner >= 0) { const tc = this.teamMaterials(u.owner).col; r = tc.r; g = tc.g; b = tc.b; }
      if (u.hitFlash > 0) { r = Math.min(1, r + 0.6); g = Math.min(1, g + 0.6); b = Math.min(1, b + 0.6); }
      let act = A.act, t = A.t;
      if (u.isAnimal && u.def.herdable && act === 6) act = 6;
      pool.push(EL, r, g, b, A.walk, A.amp, t, act);
      if (u.isVillager && u.carry.amt > 0.5 && (u.moving || u.task === 'drop')) {
        const cp = this.carryPools[u.carry.type];
        if (cp) cp.push(EL, 1, 1, 1, A.walk, A.amp, 0, 0);
      }
      if (u.selected || u === this.hoverEnt) {
        const rad = u.radius * 1.25 + 0.15;
        yawMatrix(EL, u.x, y + 0.06, u.z, 0, rad);
        let cr = 0.3, cg = 1, cb = 0.45;
        if (u.owner !== this.human) { if (u.owner < 0) { cr = 0.95; cg = 0.95; cb = 0.8; } else if (W.players[u.owner].team === humanTeam) { cr = 1; cg = 0.85; cb = 0.2; } else { cr = 1; cg = 0.25; cb = 0.2; } }
        if (!u.selected) { cr = cr * 0.6 + 0.4; cg = cg * 0.6 + 0.4; cb = cb * 0.6 + 0.4; }
        this.ringPool.push(EL, cr, cg, cb);
      }
    }
    // corpses
    for (const u of W.corpses) {
      if (!this.fog.isExplored(u.x, u.z)) continue;
      const y = map.groundAt(u.x, u.z);
      if (!inView(u.x, y, u.z, 2.5)) continue;
      let key = this.modelKey(u);
      const pool = this.unitPools[key] || this.unitPools[u.type];
      if (!pool) continue;
      const t = u.deathT;
      const isCarcass = u.carcassRef && u.carcassRef.alive;
      const fall = Math.min(1, t / 0.55);
      const sink = isCarcass ? 0 : Math.max(0, (t - 5) / 4) * 1.2;
      _m.makeRotationY(u.angle);
      _m2.makeRotationZ((Math.PI / 2) * fall * fall);
      _m.multiply(_m2);
      let sc = 1;
      if (isCarcass) sc = 0.7 + 0.3 * (u.carcassRef.amount / u.carcassRef.maxAmount);
      _m2.makeScale(sc, sc, sc); _m.multiply(_m2);
      _m.setPosition(u.x, y - sink + (u.isCav ? 0.15 : 0.08) * fall, u.z);
      let r = 1, g = 1, b = 1;
      if (u.owner >= 0) { const tc = this.teamMaterials(u.owner).col; r = tc.r * 0.8; g = tc.g * 0.8; b = tc.b * 0.8; }
      pool.push(_m.elements, r, g, b, 0, 0, 0, 0);
    }
    for (const k in this.unitPools) this.unitPools[k].end();
    for (const k in this.carryPools) this.carryPools[k].end();
    // ---------------- projectiles
    for (const k in this.projPools) this.projPools[k].begin();
    for (const p of W.projectiles) {
      if (p.t < 0) continue;
      if (!inView(p.x, p.y, p.z, 1)) continue;
      if (!this.fog.isVisible(p.x, p.z) && !this.fog.isVisible(p.sx, p.sz)) continue;
      const pool = this.projPools[p.type] || this.projPools.arrow;
      const yaw = Math.atan2(p.vx, p.vz), hz = Math.hypot(p.vx, p.vz);
      const pitch = -Math.atan2(p.vy, hz || 0.0001);
      _e.set(pitch, yaw, 0, 'YXZ');
      _q.setFromEuler(_e);
      _m.compose(_v.set(p.x, p.y, p.z), _q, _s.set(1, 1, 1));
      if (p.type === 'stone' || p.type === 'boulder') { _m2.makeRotationX(this.time * 8); _m.multiply(_m2); }
      pool.push(_m.elements, 1, 1, 1, 0, 0, 0, 0);
      if ((p.type === 'stone' || p.type === 'boulder') && Math.random() < 0.5) this.particles.smoke.emit(p.x, p.y, p.z, 0, 0.2, 0, 0.8, p.type === 'boulder' ? 0.6 : 0.4, 0.6, 0.56, 0.5, 0.35, 0.8, 0.5);
    }
    for (const k in this.projPools) this.projPools[k].end();
    // ---------------- trees (falling animation)
    for (const r of W.resources) if (r.renderDirty) {
      r.renderDirty = false;
      if (r.rkind === 'tree' && r._chunk) this.writeTree(r);
      else if (this.depositMeshes.has(r)) { const m = this.depositMeshes.get(r); m.scale.setScalar(1.25 * (0.45 + 0.55 * (r.amount / r.maxAmount))); }
    }
    this.stumpPool.begin();
    for (const s of this.stumps) { yawMatrix(EL, s.x, map.groundAt(s.x, s.z) - 0.04, s.z, s.a, s.s); this.stumpPool.push(EL); }
    this.stumpPool.end();
    // ---------------- buildings
    this.smokeT -= dt;
    const doSmoke = this.smokeT <= 0;
    if (doSmoke) this.smokeT = 0.35;
    for (const [b, grp] of this.bmeshes) {
      const vis = this.visibleToHuman(b);
      grp.visible = vis;
      if (!vis) continue;
      const ud = grp.userData;
      const k = b.built ? 1 : b.progress;
      ud.body.scale.y = b.def.isFarm ? 1 : 0.06 + 0.94 * k;
      ud.scaffold.visible = !b.built;
      if (ud.sails) ud.sails.rotation.z -= dt * 0.9;
      const inv = inView(b.x, grp.position.y + 2, b.z, b.size + 3);
      if (doSmoke && b.built && inv && ud.model.smoke) for (const s of ud.model.smoke) {
        const v = new THREE.Vector3(s[0], s[1], s[2]).applyAxisAngle(UP, ud.body.rotation.y);
        this.particles.chimney(b.x + v.x, grp.position.y + v.y, b.z + v.z);
      }
      if (b.built && ud.model.forge && inv && Math.random() < dt * 3) this.particles.sparks(b.x + ud.model.forge[0], grp.position.y + ud.model.forge[1], b.z + ud.model.forge[2], 2, [1, 0.6, 0.2]);
      // fire when damaged
      const hpk = b.hp / b.maxHp;
      if (b.built && hpk < 0.66 && inv && !b.def.isFarm) {
        const rate = (1 - hpk) * b.size * 3;
        if (Math.random() < rate * dt * 6) {
          const fx = b.x + (Math.random() - 0.5) * b.size * 0.7, fz = b.z + (Math.random() - 0.5) * b.size * 0.7;
          this.particles.fire(fx, grp.position.y + (ud.model.height || 3) * (0.35 + Math.random() * 0.4), fz, b.size / 3);
        }
      }
      if (b.selected || b === this.hoverEnt) {
        yawMatrix(EL, b.x, grp.position.y + 0.1, b.z, 0, b.size + 0.3);
        let cr = 0.3, cg = 1, cb = 0.45;
        if (b.owner !== this.human) { if (W.players[b.owner].team === humanTeam) { cr = 1; cg = 0.85; cb = 0.2; } else { cr = 1; cg = 0.25; cb = 0.2; } }
        if (!b.selected) { cr = cr * 0.6 + 0.4; cg = cg * 0.6 + 0.4; cb = cb * 0.6 + 0.4; }
        this.squarePool.push(EL, cr, cg, cb);
      }
    }
    // resource hover/selection
    if (this.hoverEnt && this.hoverEnt.kind === 'resource' && this.hoverEnt.alive) {
      const r = this.hoverEnt;
      yawMatrix(EL, r.x, map.groundAt(r.x, r.z) + 0.08, r.z, 0, (r.size || 1) * 0.75 + 0.3);
      this.ringPool.push(EL, 1, 0.92, 0.55);
    }
    this.ringPool.end(); this.squarePool.end();
    // rubble & dying buildings
    for (const rb of this.rubbleList) {
      rb.t += dt;
      if (rb.rubble) { if (rb.t > 40) rb.grp.position.y -= dt * 0.1; if (rb.t > 50) { this.worldGroup.remove(rb.grp); rb.dead = true; } continue; }
      const body = rb.grp.userData.body;
      rb.grp.position.y -= dt * (1.5 + rb.t * 2.5);
      body.rotation.z = Math.sin(rb.t * 20) * 0.02;
      if (rb.t > 1.6) { this.worldGroup.remove(rb.grp); rb.dead = true; }
      else if (Math.random() < 0.6) this.particles.dust(rb.b.x, rb.grp.position.y + 1, rb.b.z, 2, [0.55, 0.5, 0.44], rb.b.size * 0.5, 1.2);
    }
    if (this.rubbleList.some(r => r.dead)) this.rubbleList = this.rubbleList.filter(r => !r.dead);
    // shrines
    for (const sm of this.shrineMeshes) {
      const s = sm.s;
      const col = s.owner >= 0 ? this.teamMaterials(s.owner).col : new THREE.Color(0x7fe0ff);
      sm.runeMat.emissive.copy(col);
      sm.runeMat.emissiveIntensity = 1.6 + Math.sin(this.time * 2.2) * 0.6;
      sm.ringMat.color.copy(col);
      if (Math.abs(sm.lastP - s.progress) > 0.005) {
        sm.lastP = s.progress;
        sm.prog.geometry.dispose();
        sm.prog.geometry = new THREE.RingGeometry(5.1, 5.55, 64, 1, Math.PI / 2, Math.max(0.01, s.progress * Math.PI * 2));
        const capP = s.capTeam >= 0 ? W.players.find(p => p.team === s.capTeam) : null;
        sm.prog.material.color.set(capP ? capP.color : '#ffffff');
      }
      sm.prog.visible = s.progress > 0.01;
      if (Math.random() < dt * 4 && this.fog.isVisible(s.x, s.z)) this.particles.magic(s.x, sm.grp.position.y + 0.4, s.z, [col.r, col.g, col.b], 1);
    }
    // markers
    for (const mk of this.markers) {
      if (!mk.mesh.visible) continue;
      mk.t += dt;
      const k = mk.t / 0.7;
      if (k >= 1) { mk.mesh.visible = false; continue; }
      mk.mesh.scale.setScalar(1.3 - k * 0.9);
      mk.mesh.material.opacity = 1 - k;
    }
    // placement ghost
    if (this.ghost) this.updateGhost();
    // splat flush (paths)
    this.pathT -= dt;
    if (this.pathT <= 0) {
      this.pathT = 1.0;
      for (const u of W.units) if (u.alive && u.moving && u.owner >= 0 && !u.isAnimal && Math.random() < 0.5) this.terrain.paint(u.x, u.z, 0.7, 0, 3, 150);
      this.terrain.flushSplat();
    }
    this.particles.update(dt);
    this.r.render(this.scene, this.camera);
    this.drawOverlay(dt, ui);
  }

  marker(x, z, color) {
    let mk = this.markers.find(m => !m.mesh.visible);
    if (!mk) {
      if (this.markers.length > 10) mk = this.markers[0];
      else {
        const mesh = new THREE.Mesh(this.ringGeo, this.markerMat.clone());
        mesh.renderOrder = 4;
        this.scene.add(mesh);
        mk = { mesh, t: 0 };
        this.markers.push(mk);
      }
    }
    mk.t = 0;
    mk.mesh.visible = true;
    mk.mesh.material.color.set(color);
    mk.mesh.position.set(x, this.world.map.groundAt(x, z) + 0.1, z);
  }

  // ------------------------------------------------------------------ ghost
  setGhost(type, pid) {
    if (this.ghost) { this.scene.remove(this.ghost.grp); this.ghost = null; }
    if (!type) return;
    const models = this.bmodels[type];
    const model = models[0];
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: 0.42, depthWrite: false });
    for (const key in model.geo) grp.add(new THREE.Mesh(model.geo[key], mat));
    const size = this.world.cfg ? null : null;
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x66ff88, transparent: true, opacity: 0.35, depthWrite: false }));
    grp.add(fp);
    this.scene.add(grp);
    this.ghost = { grp, mat, fp, type, tx: 0, tz: 0, ok: false, pid };
  }
  moveGhost(tx, tz, ok, size) {
    if (!this.ghost) return;
    const g = this.ghost;
    g.tx = tx; g.tz = tz; g.ok = ok;
    const map = this.world.map;
    let h = 0, n = 0;
    for (let z = tz; z <= tz + size; z++) for (let x = tx; x <= tx + size; x++) { h += map.heightAt(x, z); n++; }
    g.grp.position.set(tx + size / 2, Math.max(0.1, h / n) + 0.02, tz + size / 2);
    g.fp.scale.set(size, 1, size);
    g.mat.color.set(ok ? 0x66ff88 : 0xff5544);
    g.fp.material.color.set(ok ? 0x66ff88 : 0xff5544);
  }
  updateGhost() { this.ghost.mat.opacity = 0.35 + Math.sin(this.time * 5) * 0.08; }

  // ------------------------------------------------------------------ overlay (health bars, floaters)
  floatText(x, y, z, text, color = '#fff', icon = null) {
    this.floaters.push({ x, y, z, text, color, t: 0, icon });
  }
  drawOverlay(dt, ui) {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.w, this.h);
    const W = this.world, map = W.map;
    const zoomK = clamp(46 / this.cam.dist, 0.6, 1.6);
    // health bars
    const drawBar = (x, y, w, k, col, border) => {
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
      ctx.fillStyle = col; ctx.fillRect(x - w / 2, y, w * k, 4);
      if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 - 1.5, y - 1.5, w + 3, 7); }
    };
    const humanTeam = W.players[this.human].team;
    const barCol = e => {
      if (e.owner === this.human) return '#56e06a';
      if (e.owner < 0) return '#e8e0c0';
      return W.players[e.owner].team === humanTeam ? '#f0d040' : '#f04a3a';
    };
    for (const u of this.visibleUnits || []) {
      if (!(u.selected || u.hp < u.maxHp || u === this.hoverEnt)) continue;
      if (u.isAnimal && !u.selected && u !== this.hoverEnt && u.hp >= u.maxHp) continue;
      const y = map.groundAt(u.x, u.z) + (u.def.height || 1.2) + 0.35;
      const p = this.project(u.x, y, u.z);
      if (p.z > 1) continue;
      const w = (u.isCav || u.isSiege ? 30 : 22) * zoomK;
      drawBar(p.x, p.y, w, Math.max(0, u.hp / u.maxHp), barCol(u), u.selected ? 'rgba(255,240,200,0.5)' : null);
    }
    for (const [b, grp] of this.bmeshes) {
      if (!grp.visible) continue;
      if (!(b.selected || b.hp < b.maxHp || !b.built || b === this.hoverEnt)) continue;
      const top = grp.position.y + (grp.userData.model.height || 3) * (b.built ? 1 : Math.max(0.3, b.progress)) + 0.4;
      const p = this.project(b.x, top, b.z);
      if (p.z > 1 || p.x < -50 || p.x > this.w + 50) continue;
      const w = (30 + b.size * 10) * zoomK;
      drawBar(p.x, p.y, w, Math.max(0, b.hp / b.maxHp), barCol(b), b.selected ? 'rgba(255,240,200,0.5)' : null);
      if (!b.built) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(p.x - w / 2 - 1, p.y + 6, w + 2, 4);
        ctx.fillStyle = '#e8c35a'; ctx.fillRect(p.x - w / 2, p.y + 7, w * b.progress, 2);
      } else if (b.owner === this.human && b.queue.length && b.selected === false) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(p.x - w / 2 - 1, p.y + 6, w + 2, 4);
        ctx.fillStyle = '#7fc8ff'; ctx.fillRect(p.x - w / 2, p.y + 7, w * Math.min(1, b.queue[0].progress), 2);
      }
    }
    // floating texts
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(13 * clamp(zoomK, 0.85, 1.3))}px Georgia, serif`;
    const keep = [];
    for (const f of this.floaters) {
      f.t += dt;
      if (f.t > 1.6) continue;
      keep.push(f);
      const p = this.project(f.x, f.y + f.t * 1.2, f.z);
      if (p.z > 1) continue;
      const a = f.t < 1.1 ? 1 : 1 - (f.t - 1.1) / 0.5;
      ctx.globalAlpha = a;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(f.text, p.x, p.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, p.x, p.y);
      ctx.globalAlpha = 1;
    }
    this.floaters = keep;
    if (ui && ui.drawOverlayExtras) ui.drawOverlayExtras(ctx);
  }

  // ------------------------------------------------------------------ icons (3D portraits)
  renderIcon(kind, key, color = '#2d6fe0', size = 128) {
    const ck = `${kind}:${key}:${color}`;
    if (this.iconCache[ck]) return this.iconCache[ck];
    const scene = new THREE.Scene();
    scene.environment = this.envTex;
    scene.environmentIntensity = 0.7;
    scene.add(new THREE.HemisphereLight(0xdfefff, 0x6a5a40, 1.1));
    const dl = new THREE.DirectionalLight(0xfff2dc, 2.4); dl.position.set(-2, 4, 3); scene.add(dl);
    const rim = new THREE.DirectionalLight(0xbcd8ff, 1.2); rim.position.set(3, 2, -3); scene.add(rim);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    let obj, h = 1.2, radius = 1;
    const iconMat = this._iconMat || (this._iconMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { units: true, fog: false }));
    if (kind === 'unit') {
      const geo = (this.unitGeos[key] || this.unitGeos.villager_m_none).clone();
      geo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 0]), 4));
      const m = new THREE.InstancedMesh(geo, iconMat, 1);
      m.setMatrixAt(0, new THREE.Matrix4().makeRotationY(0.55));
      m.setColorAt(0, new THREE.Color(color));
      obj = m;
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      h = bb.max.y; radius = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z, h) * 0.5;
    } else {
      const models = this.bmodels[key];
      const model = models[0];
      const grp = new THREE.Group();
      const tm = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
      const plain = {};
      for (const k in model.geo) {
        let mat = this.bm[k];
        if (k === 'team') mat = tm;
        if (!plain[k]) { plain[k] = mat ? mat.clone() : new THREE.MeshStandardMaterial(); plain[k].onBeforeCompile = () => {}; plain[k].customProgramCacheKey = () => 'icon' + k; }
        grp.add(new THREE.Mesh(model.geo[k], plain[k]));
      }
      grp.rotation.y = 0.6;
      obj = grp;
      h = model.height || 3;
      radius = Math.max(BUILDING_SIZE(key) * 0.75, h * 0.55);
    }
    scene.add(obj);
    const d = radius * 3.3 + 0.5;
    cam.position.set(0, h * 0.55 + d * 0.32, d);
    cam.lookAt(0, h * 0.45, 0);
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const prevTone = this.r.toneMapping;
    this.r.setRenderTarget(rt);
    this.r.setClearColor(0x000000, 0);
    this.r.clear();
    this.r.render(scene, cam);
    const px = new Uint8Array(size * size * 4);
    this.r.readRenderTargetPixels(rt, 0, 0, size, size, px);
    this.r.setRenderTarget(null);
    this.r.toneMapping = prevTone;
    rt.dispose();
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    ctx.putImageData(img, 0, 0);
    const url = c.toDataURL();
    this.iconCache[ck] = url;
    if (obj.geometry) obj.geometry.dispose();
    return url;
  }
}

function BUILDING_SIZE(k) {
  return { townCenter: 5, house: 2, mill: 3, lumberCamp: 3, miningCamp: 3, farm: 4, barracks: 4, archeryRange: 4, stable: 4, blacksmith: 3, siegeWorkshop: 4, market: 4, tower: 2, keep: 5, wonder: 7 }[k] || 3;
}

function mergeSimple(geos) {
  let total = 0;
  for (const g of geos) total += g.index ? g.index.count : g.attributes.position.count;
  const pos = [], nor = [], uv = [];
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
  }
  // duplicate every triangle with reversed winding so both sides keep the up-facing normal (no dark backfaces)
  const n0 = pos.length / 9;
  for (let t = 0; t < n0; t++) {
    const o = t * 9, u = t * 6;
    pos.push(pos[o], pos[o + 1], pos[o + 2], pos[o + 6], pos[o + 7], pos[o + 8], pos[o + 3], pos[o + 4], pos[o + 5]);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(uv[u], uv[u + 1], uv[u + 4], uv[u + 5], uv[u + 2], uv[u + 3]);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // point normals up for soft grass lighting
  const n = out.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return out;
}
