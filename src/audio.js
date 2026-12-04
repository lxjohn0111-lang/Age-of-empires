// Procedural audio: synthesized sound effects and a generative medieval soundtrack (no audio files).
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sdkMuted = false;
    this.sfxVol = 0.8;
    this.musicVol = 0.45;
    this.listener = { x: 0, z: 0, d: 40 };
    this.last = {};
    this.intensity = 0;
    this.plucks = new Map();
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.comp.connect(this.master);
    this.sfx = c.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.comp);
    this.music = c.createGain(); this.music.gain.value = this.musicVol; this.music.connect(this.comp);
    // reverb for music & ambience
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.2);
    this.verbGain = c.createGain(); this.verbGain.gain.value = 0.35; this.verb.connect(this.verbGain); this.verbGain.connect(this.comp);
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyMute();
    this.startMusic();
    this.startAmbience();
  }
  impulse(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec);
    const b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    return b;
  }
  setMuted(m) { this.muted = m; this.applyMute(); }
  setSdkMuted(m) { this.sdkMuted = m; this.applyMute(); }
  applyMute() { if (this.master) this.master.gain.setTargetAtTime(this.muted || this.sdkMuted || this.paused ? 0 : 1, this.ctx.currentTime, 0.05); }
  pauseAll(p) { this.paused = p; if (this.ctx) this.applyMute(); }
  setVolumes(sfx, music) { this.sfxVol = sfx; this.musicVol = music; if (this.ctx) { this.sfx.gain.value = sfx; this.music.gain.value = music; } }

  // positional volume
  volAt(x, z) {
    if (x === undefined) return 1;
    const d = Math.hypot(x - this.listener.x, z - this.listener.z);
    const r = this.listener.d * 0.9;
    return Math.max(0, 1 - d / (r + 10)) ** 1.5;
  }
  throttle(name, ms) {
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < ms) return false;
    this.last[name] = now; return true;
  }

  // -------- primitives
  env(g, t, a, peak, dec, end = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(end, t + a + dec);
  }
  tone(freq, type, t, dur, vol, out = this.sfx, glide = null) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    this.env(g, t, 0.005, vol, dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
    return { o, g };
  }
  noiseHit(t, dur, vol, ftype, freq, q = 1, out = this.sfx, attack = 0.002) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = ftype; f.frequency.value = freq; f.Q.value = q;
    this.env(g, t, attack, vol, dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + attack + 0.05);
    return { s, f, g };
  }

  play(name, x, z, vol = 1) {
    if (!this.ctx || this.muted || this.sdkMuted) return;
    const v = this.volAt(x, z) * vol;
    if (v < 0.02) return;
    const t = this.ctx.currentTime + 0.005;
    const fn = this['s_' + name];
    if (fn) fn.call(this, t, v);
  }

  // -------- sound designs
  s_click(t, v) { this.tone(820, 'triangle', t, 0.05, 0.25 * v); this.noiseHit(t, 0.03, 0.15 * v, 'bandpass', 2500, 2); }
  s_select(t, v) { this.tone(420, 'sine', t, 0.12, 0.25 * v); this.tone(630, 'sine', t + 0.03, 0.12, 0.15 * v); this.noiseHit(t, 0.04, 0.1 * v, 'bandpass', 1800, 3); }
  s_selectMil(t, v) { this.noiseHit(t, 0.12, 0.25 * v, 'bandpass', 3200, 6); this.tone(180, 'triangle', t, 0.15, 0.25 * v); this.noiseHit(t + 0.05, 0.1, 0.12 * v, 'highpass', 5000, 1); }
  s_selectBuilding(t, v) { this.tone(160, 'sine', t, 0.25, 0.35 * v, this.sfx, 120); this.noiseHit(t, 0.08, 0.2 * v, 'lowpass', 600, 1); }
  s_command(t, v) { this.tone(520, 'triangle', t, 0.07, 0.2 * v); this.tone(700, 'triangle', t + 0.06, 0.09, 0.18 * v); }
  s_attackCmd(t, v) { this.noiseHit(t, 0.15, 0.3 * v, 'bandpass', 2800, 8); this.tone(240, 'sawtooth', t, 0.12, 0.08 * v); this.tone(300, 'sawtooth', t + 0.08, 0.14, 0.08 * v); }
  s_error(t, v) { this.tone(150, 'square', t, 0.12, 0.12 * v); this.tone(110, 'square', t + 0.1, 0.16, 0.12 * v); }
  s_chop(t, v) {
    this.noiseHit(t, 0.07, 0.45 * v, 'bandpass', 900 + Math.random() * 300, 3);
    this.tone(140 + Math.random() * 30, 'triangle', t, 0.08, 0.3 * v, this.sfx, 90);
  }
  s_mine(t, v) {
    this.tone(1900 + Math.random() * 500, 'sine', t, 0.18, 0.18 * v); this.tone(3100 + Math.random() * 400, 'sine', t, 0.1, 0.08 * v);
    this.noiseHit(t, 0.05, 0.3 * v, 'highpass', 3000, 1);
  }
  s_hammer(t, v) { this.noiseHit(t, 0.05, 0.35 * v, 'bandpass', 1400, 2); this.tone(260 + Math.random() * 40, 'triangle', t, 0.06, 0.25 * v, this.sfx, 180); }
  s_forage(t, v) { this.noiseHit(t, 0.18, 0.12 * v, 'bandpass', 4000, 1, this.sfx, 0.04); }
  s_sword(t, v) {
    const f = 2200 + Math.random() * 1500;
    this.noiseHit(t, 0.12, 0.35 * v, 'bandpass', f, 12);
    this.tone(f * 0.5, 'sine', t, 0.25, 0.08 * v); this.tone(f * 0.73, 'sine', t, 0.2, 0.05 * v);
    this.noiseHit(t, 0.04, 0.3 * v, 'highpass', 6000, 1);
  }
  s_thud(t, v) { this.tone(90, 'sine', t, 0.15, 0.4 * v, this.sfx, 50); this.noiseHit(t, 0.06, 0.2 * v, 'lowpass', 500, 1); }
  s_bow(t, v) { this.noiseHit(t, 0.25, 0.18 * v, 'bandpass', 1200, 2, this.sfx, 0.03); this.tone(110, 'triangle', t, 0.08, 0.12 * v, this.sfx, 70); }
  s_arrowHit(t, v) { this.noiseHit(t, 0.05, 0.25 * v, 'bandpass', 700, 2); }
  s_catapult(t, v) { this.tone(70, 'sine', t, 0.3, 0.5 * v, this.sfx, 40); this.noiseHit(t, 0.4, 0.3 * v, 'lowpass', 400, 1, this.sfx, 0.02); this.noiseHit(t + 0.05, 0.1, 0.25 * v, 'bandpass', 900, 4); }
  s_crash(t, v) { this.tone(55, 'sine', t, 0.6, 0.6 * v, this.sfx, 30); this.noiseHit(t, 0.7, 0.45 * v, 'lowpass', 700, 0.7, this.sfx, 0.01); this.noiseHit(t + 0.05, 0.3, 0.2 * v, 'bandpass', 2200, 2); }
  s_collapse(t, v) {
    for (let i = 0; i < 6; i++) this.noiseHit(t + i * 0.12 + Math.random() * 0.05, 0.6, 0.35 * v, 'lowpass', 300 + Math.random() * 500, 0.8, this.sfx, 0.02);
    this.tone(45, 'sine', t, 1.4, 0.6 * v, this.sfx, 25);
  }
  s_death(t, v) { this.tone(180, 'sawtooth', t, 0.25, 0.06 * v, this.sfx, 90); this.noiseHit(t + 0.05, 0.15, 0.2 * v, 'lowpass', 400, 1); }
  s_place(t, v) { this.tone(110, 'sine', t, 0.2, 0.45 * v, this.sfx, 70); this.noiseHit(t, 0.12, 0.25 * v, 'lowpass', 900, 1); this.noiseHit(t + 0.06, 0.06, 0.15 * v, 'bandpass', 2000, 3); }
  s_built(t, v) { [523, 659, 784].forEach((f, i) => this.tone(f, 'triangle', t + i * 0.09, 0.4, 0.18 * v)); this.noiseHit(t, 0.1, 0.1 * v, 'highpass', 5000, 1); }
  s_trained(t, v) { this.tone(880, 'sine', t, 0.5, 0.15 * v); this.tone(1320, 'sine', t, 0.4, 0.06 * v); this.tone(660, 'triangle', t + 0.08, 0.4, 0.1 * v); }
  s_research(t, v) { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 'triangle', t + i * 0.08, 0.5, 0.15 * v)); }
  s_coin(t, v) { this.tone(1600, 'square', t, 0.06, 0.06 * v); this.tone(2400, 'square', t + 0.06, 0.18, 0.06 * v); }
  s_drop(t, v) { this.noiseHit(t, 0.08, 0.15 * v, 'bandpass', 1500, 2); this.tone(600 + Math.random() * 200, 'sine', t, 0.08, 0.08 * v); }
  s_sheep(t, v) { const o = this.tone(320, 'sawtooth', t, 0.45, 0.06 * v, this.sfx, 300); const lfo = this.ctx.createOscillator(); const lg = this.ctx.createGain(); lfo.frequency.value = 22; lg.gain.value = 25; lfo.connect(lg); lg.connect(o.o.frequency); lfo.start(t); lfo.stop(t + 0.5); }
  s_horn(t, v) {
    const out = this.ctx.createGain(); out.gain.value = 1; out.connect(this.sfx); out.connect(this.verb);
    for (const [f, d, s] of [[196, 0.35, 0], [196, 0.7, 0.4]]) {
      const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 1.005;
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(400, t + s); lp.frequency.linearRampToValueAtTime(1600, t + s + 0.1);
      g.gain.setValueAtTime(0.0001, t + s); g.gain.exponentialRampToValueAtTime(0.18 * v, t + s + 0.06); g.gain.setValueAtTime(0.18 * v, t + s + d - 0.1); g.gain.exponentialRampToValueAtTime(0.0001, t + s + d);
      o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(out);
      o.start(t + s); o2.start(t + s); o.stop(t + s + d + 0.05); o2.stop(t + s + d + 0.05);
    }
  }
  s_bell(t, v) {
    const out = this.ctx.createGain(); out.connect(this.sfx); out.connect(this.verb);
    for (let k = 0; k < 3; k++) for (const [r, a] of [[1, 0.3], [2.76, 0.12], [5.4, 0.06], [0.5, 0.15]]) this.tone(392 * r, 'sine', t + k * 0.6, 1.6, a * v, out);
  }
  s_fanfare(t, v) {
    const out = this.ctx.createGain(); out.connect(this.sfx); out.connect(this.verb);
    const notes = [[392, 0, 0.18], [392, 0.2, 0.12], [523, 0.34, 0.25], [659, 0.62, 0.25], [784, 0.9, 0.7]];
    for (const [f, s, d] of notes) {
      for (const det of [1, 1.004, 0.5]) {
        const c = this.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
        o.type = 'sawtooth'; o.frequency.value = f * det;
        lp.type = 'lowpass'; lp.frequency.value = 1800;
        g.gain.setValueAtTime(0.0001, t + s); g.gain.exponentialRampToValueAtTime(0.09 * v, t + s + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + s + d + 0.2);
        o.connect(lp); lp.connect(g); g.connect(out); o.start(t + s); o.stop(t + s + d + 0.3);
      }
    }
    this.drum(t, 0.5 * v); this.drum(t + 0.34, 0.4 * v); this.drum(t + 0.9, 0.6 * v);
  }
  s_victory(t, v) { this.s_fanfare(t, v); this.s_fanfare(t + 1.4, v * 0.8); this.s_bell(t + 1.2, v * 0.6); }
  s_defeat(t, v) {
    const out = this.ctx.createGain(); out.connect(this.sfx); out.connect(this.verb);
    [[294, 0], [262, 0.5], [233, 1.0], [220, 1.6]].forEach(([f, s]) => { this.tone(f, 'triangle', t + s, 1.0, 0.18 * v, out); this.tone(f / 2, 'sine', t + s, 1.2, 0.15 * v, out); });
  }
  s_capture(t, v) { [523, 784, 1046].forEach((f, i) => this.tone(f, 'sine', t + i * 0.12, 0.8, 0.12 * v, this.verb)); }
  s_levelup(t, v) { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 'triangle', t + i * 0.07, 0.6, 0.14 * v)); }

  drum(t, v, out = this.sfx, f0 = 140) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.4, t + 0.25);
    this.env(g, t, 0.003, v, 0.35);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.4);
    this.noiseHit(t, 0.05, v * 0.25, 'lowpass', 1200, 1, out);
  }

  // -------- music: generative lute + drone + frame drum
  pluckBuffer(freq) {
    const key = Math.round(freq);
    if (this.plucks.has(key)) return this.plucks.get(key);
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * 2.2);
    const buf = c.createBuffer(1, len, sr), d = buf.getChannelData(0);
    const N = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = (Math.random() * 2 - 1) * 0.6 + Math.sin((i / N) * Math.PI * 2) * 0.3;
    let idx = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const cur = ring[idx];
      const nxt = 0.5 * (cur + prev) * 0.996;
      prev = cur; ring[idx] = nxt;
      d[i] = cur;
      idx = (idx + 1) % N;
    }
    this.plucks.set(key, buf);
    return buf;
  }
  pluck(freq, t, vol) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    s.buffer = this.pluckBuffer(freq);
    f.type = 'lowpass'; f.frequency.value = 2600;
    g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.music); g.connect(this.verb);
    s.start(t); s.stop(t + 2.2);
  }
  startMusic() {
    const c = this.ctx;
    // drone
    this.drone = [];
    for (const [f, type, vol] of [[73.42, 'sawtooth', 0.05], [110, 'sawtooth', 0.035], [146.83, 'triangle', 0.03]]) {
      const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = type; o.frequency.value = f;
      lp.type = 'lowpass'; lp.frequency.value = 380;
      lfo.frequency.value = 0.07 + Math.random() * 0.05; lg.gain.value = 150; lfo.connect(lg); lg.connect(lp.frequency);
      g.gain.value = vol;
      o.connect(lp); lp.connect(g); g.connect(this.music); g.connect(this.verb);
      o.start(); lfo.start();
      this.drone.push({ o, g, base: vol });
    }
    // D dorian scale
    const D = 293.66;
    const ratios = [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 5 / 3, 16 / 9, 2];
    this.scale = ratios.map(r => D * r).concat(ratios.slice(1).map(r => D * 2 * r));
    this.beat = 0;
    this.nextT = c.currentTime + 0.5;
    this.phraseNote = 3;
    this.tempo = 0.36;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 120);
  }
  scheduleMusic() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    while (this.nextT < c.currentTime + 0.4) {
      const t = this.nextT, b = this.beat;
      const bar = b % 16;
      // lute melody: random walk on the scale with phrase structure
      const play = bar % 2 === 0 ? Math.random() < 0.85 : Math.random() < 0.35;
      if (play) {
        this.phraseNote += Math.round((Math.random() - 0.5) * 3.2);
        if (bar === 0 || bar === 8) this.phraseNote = [0, 4, 7][Math.floor(Math.random() * 3)];
        this.phraseNote = Math.max(0, Math.min(this.scale.length - 1, this.phraseNote));
        this.pluck(this.scale[this.phraseNote], t, 0.22);
        if (bar % 4 === 0) this.pluck(this.scale[Math.max(0, this.phraseNote - 4)] / 2, t, 0.14);
      }
      // drums with intensity
      const I = this.intensity;
      if (bar % 4 === 0) this.drum(t, 0.12 + I * 0.25, this.music, 110);
      if (I > 0.3 && bar % 2 === 1) this.drum(t, 0.07 + I * 0.15, this.music, 180);
      if (I > 0.6 && bar % 8 === 6) { this.drum(t, 0.2, this.music, 90); this.drum(t + this.tempo / 2, 0.18, this.music, 90); }
      if (bar % 2 === 0) this.noiseHit(t, 0.04, 0.02 + I * 0.04, 'highpass', 7000, 1, this.music);
      this.beat++;
      this.nextT += this.tempo * (I > 0.5 ? 0.85 : 1);
    }
    this.intensity = Math.max(0, this.intensity - 0.004);
  }
  battle() { this.intensity = Math.min(1, this.intensity + 0.08); }

  startAmbience() {
    // occasional birdsong and wind gusts
    this.ambTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.sdkMuted || this.paused) return;
      const t = this.ctx.currentTime;
      if (Math.random() < 0.45) {
        const base = 2200 + Math.random() * 1800;
        const n = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) this.tone(base * (1 + Math.random() * 0.3), 'sine', t + i * 0.11, 0.07, 0.025, this.sfx, base * 1.4);
      }
      if (Math.random() < 0.2) this.noiseHit(t, 2.5, 0.025, 'bandpass', 400 + Math.random() * 300, 0.6, this.sfx, 1.0);
    }, 2200);
  }
}
