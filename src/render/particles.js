// GPU point-sprite particle systems (smoke, dust, fire, sparks, debris, magic).
import * as THREE from 'three';
import { globalUniforms } from './materials.js';

class ParticleSystem {
  constructor(scene, tex, max, additive) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.base = new Float32Array(max * 4);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.alive = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uTex: { value: tex }, uScale: { value: 600 }, uFogTex: globalUniforms.uFogTex, uFogInfo: globalUniforms.uFogInfo },
      vertexShader: `
        attribute float size; attribute vec4 color; varying vec4 vC; varying float vVis;
        uniform float uScale; uniform sampler2D uFogTex; uniform vec4 uFogInfo;
        void main() {
          vC = color;
          vec2 uv = position.xz * uFogInfo.x;
          float v = texture2D(uFogTex, uv).r;
          vVis = mix(1.0, smoothstep(0.55, 0.95, v), uFogInfo.y);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uTex; varying vec4 vC; varying float vVis;
        void main() {
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vC.rgb, vC.a * t.a * vVis);
          if (gl_FragColor.a < 0.01) discard;
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    this.geo = g;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a, grow = 1, drag = 0.5, grav = 0) {
    if (this.alive >= this.max) return;
    const i = this.alive++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size[i] = size; this.grow[i] = grow;
    this.base[i * 4] = r; this.base[i * 4 + 1] = g; this.base[i * 4 + 2] = b; this.base[i * 4 + 3] = a;
    this.drag[i] = drag; this.grav[i] = grav;
  }
  update(dt) {
    let i = 0;
    while (i < this.alive) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const last = --this.alive;
        if (i !== last) this.copy(last, i);
        continue;
      }
      const k = 1 - this.life[i] / this.maxLife[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const fadeIn = Math.min(1, k * 8);
      const a = this.base[i * 4 + 3] * fadeIn * (1 - k);
      this.col[i * 4] = this.base[i * 4]; this.col[i * 4 + 1] = this.base[i * 4 + 1]; this.col[i * 4 + 2] = this.base[i * 4 + 2]; this.col[i * 4 + 3] = a;
      i++;
    }
    this.geo.setDrawRange(0, this.alive);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
  copy(a, b) {
    for (let k = 0; k < 3; k++) { this.pos[b * 3 + k] = this.pos[a * 3 + k]; this.vel[b * 3 + k] = this.vel[a * 3 + k]; }
    for (let k = 0; k < 4; k++) { this.base[b * 4 + k] = this.base[a * 4 + k]; this.col[b * 4 + k] = this.col[a * 4 + k]; }
    this.life[b] = this.life[a]; this.maxLife[b] = this.maxLife[a]; this.size[b] = this.size[a]; this.grow[b] = this.grow[a]; this.drag[b] = this.drag[a]; this.grav[b] = this.grav[a];
  }
}

export class Particles {
  constructor(scene, tex) {
    this.smoke = new ParticleSystem(scene, tex, 4000, false);
    this.glow = new ParticleSystem(scene, tex, 3000, true);
  }
  setScale(s) { this.smoke.points.material.uniforms.uScale.value = s; this.glow.points.material.uniforms.uScale.value = s; }
  update(dt) { this.smoke.update(dt); this.glow.update(dt); }
  r(a = 1) { return (Math.random() - 0.5) * a; }

  chimney(x, y, z) {
    const g = 0.55 + Math.random() * 0.15;
    this.smoke.emit(x + this.r(0.1), y, z + this.r(0.1), 0.25 + this.r(0.1), 0.7 + Math.random() * 0.3, 0.1 + this.r(0.1), 4.5, 0.5, g, g, g * 1.02, 0.35, 0.55, 0.15);
  }
  fire(x, y, z, s = 1) {
    this.glow.emit(x + this.r(0.6 * s), y, z + this.r(0.6 * s), this.r(0.3), 1.4 + Math.random(), this.r(0.3), 0.7 + Math.random() * 0.4, 0.7 * s, 1, 0.45 + Math.random() * 0.25, 0.1, 0.9, -0.5, 0.3);
    if (Math.random() < 0.5) this.smoke.emit(x + this.r(0.5 * s), y + 0.5, z + this.r(0.5 * s), 0.2, 1.4, 0.1, 3, 0.8 * s, 0.18, 0.16, 0.15, 0.55, 0.9, 0.2);
    if (Math.random() < 0.15) this.glow.emit(x, y + 0.3, z, this.r(1.5), 2 + Math.random() * 2, this.r(1.5), 1.2, 0.12, 1, 0.7, 0.3, 1, 0, 0.3, 1.5);
  }
  dust(x, y, z, n = 6, col = [0.62, 0.55, 0.42], spread = 1, size = 0.6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (0.5 + Math.random()) * spread;
      this.smoke.emit(x + this.r(spread * 0.5), y + 0.1, z + this.r(spread * 0.5), Math.cos(a) * s, 0.3 + Math.random() * 0.6, Math.sin(a) * s, 1.2 + Math.random() * 0.8, size, col[0], col[1], col[2], 0.45, 1.2, 1.5);
    }
  }
  collapse(x, y, z, size) {
    for (let i = 0; i < size * 14; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * size * 0.9;
      this.smoke.emit(x + Math.cos(a) * s * 0.5, y + Math.random() * size * 0.6, z + Math.sin(a) * s * 0.5, Math.cos(a) * s * 0.8, 0.5 + Math.random() * 1.5, Math.sin(a) * s * 0.8, 2.5 + Math.random() * 2, 1.2 + Math.random() * size * 0.3, 0.5, 0.46, 0.4, 0.6, 1.2, 0.8);
    }
    for (let i = 0; i < size * 6; i++) this.glow.emit(x + this.r(size), y + Math.random() * size * 0.5, z + this.r(size), this.r(4), 2 + Math.random() * 4, this.r(4), 0.8 + Math.random(), 0.15, 1, 0.6, 0.2, 1, 0, 0.2, 6);
  }
  sparks(x, y, z, n = 5, col = [1, 0.85, 0.4]) {
    for (let i = 0; i < n; i++) this.glow.emit(x, y, z, this.r(3), 1 + Math.random() * 2.5, this.r(3), 0.3 + Math.random() * 0.3, 0.09, col[0], col[1], col[2], 1, 0, 1, 9);
  }
  chips(x, y, z, col = [0.6, 0.42, 0.25], n = 4) {
    for (let i = 0; i < n; i++) this.smoke.emit(x + this.r(0.3), y, z + this.r(0.3), this.r(2.5), 1.5 + Math.random() * 2, this.r(2.5), 0.6 + Math.random() * 0.3, 0.12, col[0], col[1], col[2], 1, -0.05, 0.5, 9);
  }
  leaves(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) this.smoke.emit(x + this.r(1.5), y + Math.random() * 2, z + this.r(1.5), this.r(1.5), Math.random() * 0.5, this.r(1.5), 1.5 + Math.random(), 0.16, 0.3 + Math.random() * 0.2, 0.5 + Math.random() * 0.2, 0.15, 1, 0, 0.6, 1.2);
  }
  magic(x, y, z, col, n = 2) {
    for (let i = 0; i < n; i++) this.glow.emit(x + this.r(2.4), y, z + this.r(2.4), this.r(0.2), 0.8 + Math.random() * 0.8, this.r(0.2), 1.8 + Math.random(), 0.25, col[0], col[1], col[2], 0.9, -0.05, 0.3, 0);
  }
  blood(x, y, z) {
    for (let i = 0; i < 4; i++) this.smoke.emit(x + this.r(0.2), y, z + this.r(0.2), this.r(1.5), 0.8 + Math.random(), this.r(1.5), 0.45, 0.14, 0.55, 0.08, 0.06, 0.9, 0, 0.5, 6);
  }
  splash(x, z) {
    for (let i = 0; i < 6; i++) this.smoke.emit(x + this.r(0.3), 0.05, z + this.r(0.3), this.r(1.6), 1.5 + Math.random() * 1.5, this.r(1.6), 0.6, 0.2, 0.75, 0.85, 0.9, 0.8, 0.3, 0.4, 6);
  }
  levelUp(x, y, z, col) {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      this.glow.emit(x + Math.cos(a) * 1.5, y, z + Math.sin(a) * 1.5, Math.cos(a) * 0.4, 2 + Math.random() * 2, Math.sin(a) * 0.4, 1.5 + Math.random(), 0.3, col[0], col[1], col[2], 1, -0.1, 0.4, 0);
    }
  }
}
