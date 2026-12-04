// CrazyGames SDK v3 wrapper. Every call is guarded so the game runs identically
// outside CrazyGames (local dev, other hosts, ad blockers).
//
// CONFIG — check these against the current CrazyGames developer documentation before release.
export const SDK_CONFIG = {
  // Keep a banner in the bottom HUD bar while playing. The bar never overlaps the playfield.
  // Set to false if CrazyGames QA asks for banners only on menus/pause/end screens.
  SHOW_BANNER_DURING_GAMEPLAY: true,
  // Minimum seconds between banner refreshes (CrazyGames: no more often than every 60 s).
  BANNER_REFRESH_SECONDS: 75,
  // Minimum seconds between two midgame (interstitial) ads.
  MIDGAME_MIN_INTERVAL: 180,
  // Show a visible placeholder in the banner slot when not running on CrazyGames (dev aid).
  SHOW_DEV_PLACEHOLDER: true,
};

const BANNER_SIZES = [
  [728, 90],
  [468, 60],
  [320, 50],
];

export class CrazySDK {
  constructor() {
    this.sdk = null;
    this.env = 'disabled';
    this.ready = false;
    this.adPlaying = false;
    this.lastMidgame = -1e9;
    this.banner = { id: 'banner-container', size: null, lastT: -1e9, pending: null, visible: false, timer: null };
    this.listeners = { mute: [] };
    this.gameplayOn = false;
  }

  async init() {
    try {
      const CG = window.CrazyGames && window.CrazyGames.SDK;
      if (!CG) throw new Error('SDK script not present');
      await CG.init();
      this.sdk = CG;
      this.env = CG.environment || 'disabled';
      this.ready = this.env !== 'disabled';
      try {
        if (CG.game && CG.game.addSettingsChangeListener) {
          CG.game.addSettingsChangeListener(s => { if (s && 'muteAudio' in s) this.emitMute(!!s.muteAudio); });
        }
      } catch (e) { /* ignore */ }
    } catch (e) {
      this.sdk = null; this.env = 'disabled'; this.ready = false;
      console.info('[sdk] CrazyGames SDK unavailable, running standalone:', e.message);
    }
    return this.ready;
  }
  get muted() {
    try { return !!(this.sdk && this.sdk.game && this.sdk.game.settings && this.sdk.game.settings.muteAudio); } catch (e) { return false; }
  }
  onMute(fn) { this.listeners.mute.push(fn); }
  emitMute(m) { for (const f of this.listeners.mute) f(m); }

  call(path, ...args) {
    if (!this.sdk) return undefined;
    try {
      let o = this.sdk;
      const parts = path.split('.');
      const fn = parts.pop();
      for (const p of parts) { o = o[p]; if (!o) return undefined; }
      if (typeof o[fn] !== 'function') return undefined;
      return o[fn](...args);
    } catch (e) { console.warn('[sdk]', path, e); return undefined; }
  }

  loadingStart() { this.call('game.loadingStart'); }
  loadingStop() { this.call('game.loadingStop'); }
  gameplayStart() { if (this.gameplayOn) return; this.gameplayOn = true; this.call('game.gameplayStart'); }
  gameplayStop() { if (!this.gameplayOn) return; this.gameplayOn = false; this.call('game.gameplayStop'); }
  happytime() { this.call('game.happytime'); }

  // ------------------------------------------------------------------ ads
  // type: 'midgame' | 'rewarded'. Resolves true when the ad completed (reward granted).
  requestAd(type, hooks = {}) {
    return new Promise(resolve => {
      if (this.adPlaying) { resolve(false); return; }
      if (type === 'midgame') {
        const now = performance.now() / 1000;
        if (now - this.lastMidgame < SDK_CONFIG.MIDGAME_MIN_INTERVAL) { resolve(false); return; }
      }
      if (!this.sdk || !this.sdk.ad) {
        // standalone: rewarded ads grant immediately so the feature is testable; midgame is skipped
        resolve(type === 'rewarded');
        return;
      }
      const wasGameplay = this.gameplayOn;
      let done = false;
      const finish = ok => {
        if (done) return; done = true;
        this.adPlaying = false;
        if (hooks.after) hooks.after(ok);
        if (wasGameplay) this.gameplayStart();
        this.restoreBanner();
        resolve(ok);
      };
      try {
        this.sdk.ad.requestAd(type, {
          adStarted: () => {
            this.adPlaying = true;
            if (type === 'midgame') this.lastMidgame = performance.now() / 1000;
            if (wasGameplay) this.gameplayStop();
            this.hideBanner(true);
            if (hooks.before) hooks.before();
          },
          adFinished: () => finish(true),
          adError: (err) => { console.info('[sdk] ad error', err); finish(false); },
        });
      } catch (e) { finish(false); }
    });
  }
  async hasAdblock() {
    try { if (this.sdk && this.sdk.ad && this.sdk.ad.hasAdblock) return await this.sdk.ad.hasAdblock(); } catch (e) { /* ignore */ }
    return false;
  }

  // ------------------------------------------------------------------ banners
  // Pick the largest standard banner that fits the available slot.
  pickBannerSize(maxW, maxH) {
    for (const [w, h] of BANNER_SIZES) if (w <= maxW && h <= maxH) return [w, h];
    return null;
  }
  // Show a banner in the slot element. Respects the refresh interval.
  showBanner(slotEl, maxW, maxH, force = false) {
    const size = this.pickBannerSize(maxW, maxH);
    const b = this.banner;
    const el = document.getElementById(b.id);
    if (!el) return null;
    if (!size) { this.hideBanner(); return null; }
    const sameSize = b.size && b.size[0] === size[0] && b.size[1] === size[1];
    el.style.width = size[0] + 'px'; el.style.height = size[1] + 'px';
    el.style.display = 'block';
    slotEl.classList.add('has-banner');
    b.visible = true;
    const now = performance.now() / 1000;
    const wait = SDK_CONFIG.BANNER_REFRESH_SECONDS - (now - b.lastT);
    if (sameSize && !force && b.loaded) return size;
    if (wait > 0 && b.loaded) {
      // size changed too soon after the last request: queue the refresh
      clearTimeout(b.pending);
      b.pending = setTimeout(() => this.requestBanner(size), wait * 1000);
      b.size = size;
      return size;
    }
    b.size = size;
    this.requestBanner(size);
    return size;
  }
  requestBanner(size) {
    const b = this.banner;
    b.lastT = performance.now() / 1000;
    b.loaded = true;
    const el = document.getElementById(b.id);
    if (!el) return;
    if (this.sdk && this.sdk.banner && this.env !== 'disabled') {
      el.innerHTML = '';
      el.classList.remove('dev-placeholder');
      try {
        const r = this.sdk.banner.requestBanner({ id: b.id, width: size[0], height: size[1] });
        if (r && r.catch) r.catch(e => console.info('[sdk] banner error', e));
      } catch (e) { console.info('[sdk] banner error', e); }
    } else if (SDK_CONFIG.SHOW_DEV_PLACEHOLDER) {
      el.classList.add('dev-placeholder');
      el.innerHTML = `<span>Banner ad slot · ${size[0]}×${size[1]}</span>`;
    }
    // periodic refresh
    clearInterval(b.timer);
    b.timer = setInterval(() => { if (b.visible && !this.adPlaying) this.requestBanner(b.size); }, SDK_CONFIG.BANNER_REFRESH_SECONDS * 1000);
  }
  hideBanner(temporary = false) {
    const b = this.banner;
    const el = document.getElementById(b.id);
    if (temporary) { if (el) el.style.visibility = 'hidden'; return; }
    b.visible = false;
    clearInterval(b.timer); clearTimeout(b.pending);
    b.loaded = false; b.size = null;
    try { if (this.sdk && this.sdk.banner) this.sdk.banner.clearBanner(b.id); } catch (e) { /* ignore */ }
    if (el) { el.style.display = 'none'; el.innerHTML = ''; }
  }
  restoreBanner() {
    const el = document.getElementById(this.banner.id);
    if (el) el.style.visibility = '';
  }

  // ------------------------------------------------------------------ data
  getItem(key) {
    try { if (this.sdk && this.sdk.data && this.env !== 'disabled') { const v = this.sdk.data.getItem(key); if (v !== undefined && v !== null) return v; } } catch (e) { /* fall through */ }
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  setItem(key, value) {
    try { if (this.sdk && this.sdk.data && this.env !== 'disabled') this.sdk.data.setItem(key, value); } catch (e) { /* ignore */ }
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }
}
