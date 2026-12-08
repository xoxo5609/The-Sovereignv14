import { Prefs } from './prefs';

export enum SfxId {
  CLICK = 'CLICK',
  TICK = 'TICK',
  SELECT = 'SELECT',
  SLIDE = 'SLIDE',
  LAND = 'LAND',
  CAPTURE = 'CAPTURE',
  PROMOTE = 'PROMOTE',
  START = 'START',
  WHOOSH = 'WHOOSH',
  INTRO = 'INTRO',
  LOSE = 'LOSE',
  DRAW = 'DRAW',
  TRANSFORM = 'TRANSFORM',
  THUNDER_SELECT = 'THUNDER_SELECT',
  THUNDER_MOVE = 'THUNDER_MOVE',
  THUNDER_LAND = 'THUNDER_LAND',
  THUNDER_CAPTURE = 'THUNDER_CAPTURE',
  MAGIC_SELECT = 'MAGIC_SELECT',
  MAGIC_MOVE = 'MAGIC_MOVE',
  MAGIC_LAND = 'MAGIC_LAND',
  MAGIC_CAPTURE = 'MAGIC_CAPTURE',
  INFERNO_SELECT = 'INFERNO_SELECT',
  INFERNO_MOVE = 'INFERNO_MOVE',
  INFERNO_LAND = 'INFERNO_LAND',
  INFERNO_CAPTURE = 'INFERNO_CAPTURE',
  GALAXY_SELECT = 'GALAXY_SELECT',
  GALAXY_MOVE = 'GALAXY_MOVE',
  GALAXY_LAND = 'GALAXY_LAND',
  GALAXY_CAPTURE = 'GALAXY_CAPTURE',
}

interface ManifestVariant {
  ogg: string;
  mp3: string;
}

interface ManifestSoundEntry {
  files: ManifestVariant[];
  roundRobin?: boolean;
  pitchJitter?: number;
}

interface AudioManifest {
  version: number;
  format: string[];
  sounds: Record<string, ManifestSoundEntry>;
}

interface ActiveVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

const SR = 22050;
const MAX_VOICES_PER_ID = 4;

const PRIORITY_PRELOAD: SfxId[] = [
  SfxId.CLICK,
  SfxId.SELECT,
  SfxId.SLIDE,
  SfxId.LAND,
  SfxId.CAPTURE,
  SfxId.WHOOSH,
  SfxId.START,
  SfxId.PROMOTE,
  SfxId.TICK,
  SfxId.TRANSFORM,
  SfxId.LOSE,
  SfxId.DRAW,
  SfxId.INTRO,
];

const EFFECT_STYLE_IDS: Record<number, SfxId[]> = {
  0: [SfxId.SELECT, SfxId.SLIDE, SfxId.LAND, SfxId.CAPTURE],
  1: [SfxId.THUNDER_SELECT, SfxId.THUNDER_MOVE, SfxId.THUNDER_LAND, SfxId.THUNDER_CAPTURE],
  2: [SfxId.MAGIC_SELECT, SfxId.MAGIC_MOVE, SfxId.MAGIC_LAND, SfxId.MAGIC_CAPTURE],
  3: [SfxId.INFERNO_SELECT, SfxId.INFERNO_MOVE, SfxId.INFERNO_LAND, SfxId.INFERNO_CAPTURE],
  4: [SfxId.GALAXY_SELECT, SfxId.GALAXY_MOVE, SfxId.GALAXY_LAND, SfxId.GALAXY_CAPTURE],
};

function probeOggSupport(): boolean {
  if (typeof Audio === 'undefined') return true;
  try {
    const a = new Audio();
    const res = a.canPlayType('audio/ogg; codecs="vorbis"');
    return res === 'probably' || res === 'maybe';
  } catch {
    return true;
  }
}

class SfxEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private synthBuffers = new Map<SfxId, AudioBuffer>();
  private remoteBuffers = new Map<string, AudioBuffer>();
  private loadingKeys = new Map<string, Promise<AudioBuffer | null>>();
  private loadingIds = new Set<SfxId>();
  private failedIds = new Set<SfxId>();
  private rrCursor = new Map<SfxId, number>();
  private manifest: AudioManifest | null = null;
  private manifestPromise: Promise<AudioManifest | null> | null = null;
  private preloadedOnce = false;
  private backgroundPreloadStarted = false;
  private lastPlayedAt = new Map<SfxId, number>();
  private active = new Map<SfxId, ActiveVoice[]>();
  private hooksInstalled = false;
  private prefsSubscribed = false;
  private oggSupported: boolean | null = null;

  private installGlobalHooks() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!this.prefsSubscribed) {
      this.prefsSubscribed = true;
      Prefs.subscribe(() => {
        const p = Prefs.get();
        this.syncMasterGain();
        if (!p.sound) {
          this.stopAll();
        } else {
          this.preloadEffectStyle(p.effectStyleWhite);
          if (p.effectStyleBlack !== p.effectStyleWhite) {
            this.preloadEffectStyle(p.effectStyleBlack);
          }
        }
      });
    }
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;

    const onGesture = () => {
      const ctx = this.ensureContext(true);
      if (ctx && !this.preloadedOnce) {
        this.preloadInitial();
      }
    };
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onGesture, { capture: true, passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopAll();
      } else if (this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  private syncMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const prefs = Prefs.get();
    const target = prefs.sound ? Math.max(0, Math.min(1, prefs.volume / 100)) : 0;
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.012);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  private ensureContext(tryResume = true): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.installGlobalHooks();

    if (this.ctx && (this.ctx.state as string) === 'closed') {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.synthBuffers.clear();
      this.remoteBuffers.clear();
      this.loadingKeys.clear();
      this.loadingIds.clear();
    }

    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -8;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.002;
      this.compressor.release.value = 0.12;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.syncMasterGain();
    }

    if (tryResume && this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this.ensureContext(true);
    this.preloadInitial();
  }

  private loadManifest(): Promise<AudioManifest | null> {
    if (typeof fetch === 'undefined' || typeof window === 'undefined') {
      return Promise.resolve(null);
    }
    if (this.manifest) return Promise.resolve(this.manifest);
    if (this.manifestPromise) return this.manifestPromise;

    this.manifestPromise = fetch('/assets/audio/manifest.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AudioManifest>;
      })
      .then((json) => {
        this.manifest = json;
        return json;
      })
      .catch(() => {
        this.manifestPromise = null;
        return null;
      });
    return this.manifestPromise;
  }

  private async fetchAndDecodeUrl(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  private loadVariant(ctx: AudioContext, id: SfxId, idx: number, variant: ManifestVariant): Promise<AudioBuffer | null> {
    const cacheKey = `${id}#${idx}`;
    const existing = this.remoteBuffers.get(cacheKey);
    if (existing) return Promise.resolve(existing);
    const pending = this.loadingKeys.get(cacheKey);
    if (pending) return pending;

    if (this.oggSupported === null) {
      this.oggSupported = probeOggSupport();
    }

    const task = (async () => {
      let buf: AudioBuffer | null = null;
      if (this.oggSupported && variant.ogg) {
        buf = await this.fetchAndDecodeUrl(ctx, variant.ogg);
      }
      if (!buf && variant.mp3) {
        buf = await this.fetchAndDecodeUrl(ctx, variant.mp3);
      }
      if (!buf && !this.oggSupported && variant.ogg) {
        buf = await this.fetchAndDecodeUrl(ctx, variant.ogg);
      }
      if (buf) {
        this.remoteBuffers.set(cacheKey, buf);
        this.failedIds.delete(id);
        return buf;
      }
      return null;
    })().finally(() => {
      this.loadingKeys.delete(cacheKey);
    });

    this.loadingKeys.set(cacheKey, task);
    return task;
  }

  private ensureLoaded(id: SfxId): Promise<void> {
    if (this.loadingIds.has(id)) return Promise.resolve();
    const ctx = this.ensureContext(false);
    if (!ctx) return Promise.resolve();

    const entryKnown = this.manifest?.sounds?.[id];
    if (entryKnown) {
      const allReady = entryKnown.files.every((_, idx) => this.remoteBuffers.has(`${id}#${idx}`));
      if (allReady) return Promise.resolve();
    }

    this.loadingIds.add(id);
    return this.loadManifest()
      .then(async (m) => {
        if (!m || !m.sounds[id]) return;
        const entry = m.sounds[id];
        const results = await Promise.all(
          entry.files.map((v, idx) => this.loadVariant(ctx, id, idx, v))
        );
        if (results.every((b) => b === null)) {
          this.failedIds.add(id);
        }
      })
      .finally(() => {
        this.loadingIds.delete(id);
      });
  }

  private scheduleRemainingPreload() {
    if (this.backgroundPreloadStarted || typeof window === 'undefined') return;
    this.backgroundPreloadStarted = true;
    window.setTimeout(async () => {
      const m = await this.loadManifest();
      if (!m) return;
      const allIds = Object.values(SfxId);
      const batchSize = 4;
      for (let i = 0; i < allIds.length; i += batchSize) {
        const chunk = allIds.slice(i, i + batchSize);
        await Promise.all(chunk.map((id) => this.ensureLoaded(id)));
      }
    }, 350);
  }

  preloadInitial() {
    if (typeof window === 'undefined') return;
    this.ensureContext(false);
    if (!this.preloadedOnce) {
      this.preloadedOnce = true;
      for (const id of PRIORITY_PRELOAD) {
        void this.ensureLoaded(id);
      }
      this.scheduleRemainingPreload();
    }
    const prefs = Prefs.get();
    this.preloadEffectStyle(prefs.effectStyleWhite);
    if (prefs.effectStyleBlack !== prefs.effectStyleWhite) {
      this.preloadEffectStyle(prefs.effectStyleBlack);
    }
  }

  preloadEffectStyle(styleId: number) {
    const ids = EFFECT_STYLE_IDS[styleId];
    if (!ids) return;
    for (const id of ids) {
      void this.ensureLoaded(id);
    }
  }

  private buf(sec: number): Float32Array {
    return new Float32Array(Math.floor(sec * SR));
  }

  private tone(
    b: Float32Array,
    start: number,
    dur: number,
    f0: number,
    f1: number,
    amp: number,
    decay: number,
    harm = 0
  ) {
    const s0 = Math.floor(start * SR);
    const n = Math.floor(dur * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const idx = s0 + i;
      if (idx < 0 || idx >= b.length) continue;
      const k = i / n;
      const f = f0 + (f1 - f0) * k;
      ph += (2 * Math.PI * f) / SR;
      let env = decay >= 0 ? Math.exp(-decay * k) : Math.exp(decay * (1 - k));
      env *= Math.min(1, i / (0.004 * SR));
      if (decay >= 0) env *= Math.min(1, (1 - k) * 20);
      const v = Math.sin(ph) + harm * Math.sin(2 * ph);
      b[idx] += amp * env * v;
    }
  }

  private seededRand(seedInit: number): () => number {
    let s = seedInit >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  private noise(
    b: Float32Array,
    start: number,
    dur: number,
    amp: number,
    decay: number,
    lp0: number,
    lp1: number,
    shape: number
  ) {
    const rand = this.seededRand(7 + Math.floor(start * 1000));
    const s0 = Math.floor(start * SR);
    const n = Math.floor(dur * SR);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const idx = s0 + i;
      if (idx < 0 || idx >= b.length) continue;
      const k = i / n;
      const a = lp0 + (lp1 - lp0) * k;
      y += a * (rand() * 2 - 1 - y);
      const env = shape === 0 ? Math.exp(-decay * k) : shape === 1 ? Math.sin(Math.PI * k) : k * k;
      b[idx] += amp * env * y * 2.2 * Math.min(1, (1 - k) * 20);
    }
  }

  private thud(b: Float32Array, at: number, amp: number, f: number) {
    this.tone(b, at, 0.2, f * 2.2, f, amp, 6);
    this.noise(b, at, 0.02, amp * 0.6, 3, 0.6, 0.6, 0);
  }

  private finish(b: Float32Array): Float32Array {
    let peak = 0.0001;
    for (let i = 0; i < b.length; i++) {
      const av = Math.abs(b[i]);
      if (av > peak) peak = av;
    }
    const g = peak > 0.92 ? 0.92 / peak : 1;
    if (g < 1) {
      for (let i = 0; i < b.length; i++) b[i] *= g;
    }
    return b;
  }

  private renderFallbackSamples(id: SfxId): Float32Array {
    switch (id) {
      case SfxId.CLICK: {
        const b = this.buf(0.08);
        this.tone(b, 0, 0.07, 1500, 2200, 0.45, 5);
        this.tone(b, 0, 0.05, 3000, 3000, 0.12, 8);
        return this.finish(b);
      }
      case SfxId.TICK: {
        const b = this.buf(0.07);
        this.tone(b, 0, 0.06, 1800, 1700, 0.4, 6);
        this.tone(b, 0, 0.04, 900, 900, 0.15, 8);
        return this.finish(b);
      }
      case SfxId.SELECT: {
        const b = this.buf(0.14);
        this.tone(b, 0, 0.12, 620, 1000, 0.45, 4, 0.2);
        return this.finish(b);
      }
      case SfxId.SLIDE: {
        const b = this.buf(0.32);
        this.noise(b, 0, 0.3, 0.3, 0, 0.05, 0.35, 1);
        this.tone(b, 0, 0.3, 220, 420, 0.1, 2);
        return this.finish(b);
      }
      case SfxId.LAND: {
        const b = this.buf(0.24);
        this.tone(b, 0, 0.2, 190, 80, 0.8, 6);
        this.noise(b, 0, 0.02, 0.5, 3, 0.6, 0.6, 0);
        this.tone(b, 0, 0.15, 950, 900, 0.1, 7);
        return this.finish(b);
      }
      case SfxId.CAPTURE: {
        const b = this.buf(0.75);
        this.tone(b, 0, 0.45, 140, 45, 0.9, 5);
        this.noise(b, 0, 0.5, 0.55, 4.5, 0.7, 0.25, 0);
        this.tone(b, 0.01, 0.5, 1850, 1800, 0.13, 5);
        this.tone(b, 0.01, 0.45, 2650, 2600, 0.09, 6);
        this.tone(b, 0.08, 0.35, 900, 500, 0.18, 5, 0.5);
        return this.finish(b);
      }
      case SfxId.PROMOTE: {
        const b = this.buf(0.8);
        const notes = [523, 659, 784, 1047];
        for (let i = 0; i < notes.length; i++) {
          this.tone(b, i * 0.09, 0.35, notes[i], notes[i], 0.32, 3, 0.3);
        }
        this.tone(b, 0.27, 0.45, 2093, 2093, 0.1, 3);
        return this.finish(b);
      }
      case SfxId.START: {
        const b = this.buf(1.7);
        this.noise(b, 0, 0.7, 0.28, 0, 0.03, 0.5, 1);
        this.tone(b, 0, 0.7, 150, 700, 0.15, 0);
        const at = [0.55, 0.75, 0.9, 1.05, 1.2];
        const ff = [110, 130, 120, 140, 125];
        for (let i = 0; i < at.length; i++) {
          this.thud(b, at[i], 0.42 - i * 0.04, ff[i]);
        }
        return this.finish(b);
      }
      case SfxId.WHOOSH: {
        const b = this.buf(0.5);
        this.noise(b, 0, 0.48, 0.42, 0, 0.04, 0.45, 1);
        this.tone(b, 0, 0.48, 300, 900, 0.07, 1);
        return this.finish(b);
      }
      case SfxId.INTRO: {
        const b = this.buf(3.8);
        this.tone(b, 0, 1.5, 90, 1000, 0.3, -3.5, 0.4);
        this.noise(b, 0, 1.5, 0.2, 0, 0.04, 0.5, 2);
        this.thud(b, 1.5, 0.9, 70);
        this.tone(b, 1.5, 0.9, 60, 40, 0.6, 3);
        this.noise(b, 1.5, 0.4, 0.45, 5, 0.5, 0.2, 0);
        this.tone(b, 1.5, 1.2, 880, 880, 0.16, 3);
        this.tone(b, 1.5, 1.2, 1320, 1320, 0.12, 3);
        this.tone(b, 2.75, 0.9, 1320, 1320, 0.2, 4);
        this.tone(b, 2.8, 0.9, 1760, 1760, 0.16, 4);
        this.tone(b, 2.75, 0.9, 660, 660, 0.14, 4);
        return this.finish(b);
      }
      case SfxId.LOSE: {
        const b = this.buf(1.5);
        const notes = [392, 330, 262, 196];
        for (let i = 0; i < notes.length; i++) {
          this.tone(b, i * 0.28, 0.5, notes[i], notes[i], 0.38, 3, 0.5);
        }
        this.tone(b, 0.84, 0.6, 110, 50, 0.6, 4);
        return this.finish(b);
      }
      case SfxId.DRAW: {
        const b = this.buf(1.1);
        this.tone(b, 0, 0.5, 440, 440, 0.32, 3, 0.2);
        this.tone(b, 0, 0.5, 660, 660, 0.14, 3);
        this.tone(b, 0.35, 0.6, 392, 370, 0.32, 3.5, 0.2);
        return this.finish(b);
      }
      case SfxId.TRANSFORM: {
        const b = this.buf(0.55);
        this.tone(b, 0, 0.42, 240, 960, 0.34, -2.6, 0.45);
        this.tone(b, 0.08, 0.36, 480, 1440, 0.22, -2.0, 0.25);
        this.noise(b, 0, 0.44, 0.24, 0, 0.06, 0.55, 2);
        this.tone(b, 0.32, 0.22, 1320, 1760, 0.24, 4);
        return this.finish(b);
      }
      case SfxId.THUNDER_SELECT: {
        const b = this.buf(0.14);
        this.noise(b, 0, 0.09, 0.42, 12, 0.85, 0.45, 0);
        this.tone(b, 0, 0.1, 1450, 2600, 0.32, 9, 0.4);
        return this.finish(b);
      }
      case SfxId.THUNDER_MOVE: {
        const b = this.buf(0.28);
        this.noise(b, 0, 0.22, 0.38, 5, 0.9, 0.35, 0);
        this.tone(b, 0, 0.2, 820, 2400, 0.24, 6, 0.35);
        return this.finish(b);
      }
      case SfxId.THUNDER_LAND: {
        const b = this.buf(0.22);
        this.noise(b, 0, 0.11, 0.48, 9, 0.85, 0.3, 0);
        this.tone(b, 0, 0.16, 460, 140, 0.5, 8, 0.3);
        return this.finish(b);
      }
      case SfxId.THUNDER_CAPTURE: {
        const b = this.buf(0.68);
        this.noise(b, 0, 0.16, 0.75, 8, 0.95, 0.5, 0);
        this.tone(b, 0, 0.25, 190, 52, 0.85, 6, 0.45);
        return this.finish(b);
      }
      case SfxId.MAGIC_SELECT: {
        const b = this.buf(0.32);
        this.tone(b, 0, 0.28, 528, 528, 0.34, 4.5, 0.18);
        this.tone(b, 0.01, 0.28, 792, 792, 0.24, 5, 0.1);
        return this.finish(b);
      }
      case SfxId.MAGIC_MOVE: {
        const b = this.buf(0.42);
        this.tone(b, 0, 0.36, 396, 594, 0.26, 3.5, 0.22);
        this.tone(b, 0.05, 0.34, 594, 891, 0.2, 4);
        return this.finish(b);
      }
      case SfxId.MAGIC_LAND: {
        const b = this.buf(0.38);
        this.tone(b, 0, 0.34, 440, 440, 0.36, 4, 0.2);
        this.tone(b, 0, 0.34, 660, 660, 0.22, 4.5);
        return this.finish(b);
      }
      case SfxId.MAGIC_CAPTURE: {
        const b = this.buf(0.88);
        this.tone(b, 0, 0.78, 220, 218, 0.55, 3, 0.3);
        this.tone(b, 0, 0.75, 330, 330, 0.36, 3.5, 0.15);
        return this.finish(b);
      }
      case SfxId.INFERNO_SELECT: {
        const b = this.buf(0.2);
        this.noise(b, 0, 0.18, 0.42, 4, 0.22, 0.08, 1);
        this.tone(b, 0, 0.16, 155, 220, 0.3, 5, 0.35);
        return this.finish(b);
      }
      case SfxId.INFERNO_MOVE: {
        const b = this.buf(0.38);
        this.noise(b, 0, 0.36, 0.52, 2.2, 0.34, 0.1, 1);
        this.tone(b, 0, 0.32, 140, 260, 0.28, 3.5, 0.4);
        return this.finish(b);
      }
      case SfxId.INFERNO_LAND: {
        const b = this.buf(0.3);
        this.tone(b, 0, 0.24, 150, 68, 0.72, 5, 0.35);
        this.noise(b, 0, 0.26, 0.46, 4.5, 0.4, 0.1, 0);
        return this.finish(b);
      }
      case SfxId.INFERNO_CAPTURE: {
        const b = this.buf(0.82);
        this.tone(b, 0, 0.5, 130, 42, 0.85, 4.2, 0.45);
        this.noise(b, 0, 0.72, 0.68, 2.8, 0.5, 0.08, 0);
        return this.finish(b);
      }
      case SfxId.GALAXY_SELECT: {
        const b = this.buf(0.28);
        const notes = [880, 1175, 1568];
        for (let i = 0; i < notes.length; i++) {
          this.tone(b, i * 0.032, 0.2, notes[i], notes[i] * 1.03, 0.2, 5.5);
        }
        return this.finish(b);
      }
      case SfxId.GALAXY_MOVE: {
        const b = this.buf(0.4);
        const notes = [659, 880, 1175, 1568, 1975];
        for (let i = 0; i < notes.length; i++) {
          this.tone(b, i * 0.04, 0.22, notes[i], notes[i] * 1.02, 0.16, 4.5);
        }
        return this.finish(b);
      }
      case SfxId.GALAXY_LAND: {
        const b = this.buf(0.32);
        this.tone(b, 0, 0.26, 784, 784, 0.24, 4.5);
        this.tone(b, 0.025, 0.24, 1175, 1175, 0.18, 5);
        return this.finish(b);
      }
      case SfxId.GALAXY_CAPTURE: {
        const b = this.buf(0.85);
        const notes = [523, 659, 784, 1047, 1319, 1568, 2093];
        for (let i = 0; i < notes.length; i++) {
          this.tone(b, i * 0.038, 0.56 - i * 0.03, notes[i], notes[i] * 1.01, 0.22, 3.6);
        }
        return this.finish(b);
      }
    }
  }

  private getSynthBuffer(ctx: AudioContext, id: SfxId): AudioBuffer {
    const existing = this.synthBuffers.get(id);
    if (existing) return existing;
    const samples = this.renderFallbackSamples(id);
    const buffer = ctx.createBuffer(1, samples.length, SR);
    buffer.getChannelData(0).set(samples);
    this.synthBuffers.set(id, buffer);
    return buffer;
  }

  private pickBufferAndRate(ctx: AudioContext, id: SfxId): { buffer: AudioBuffer; rate: number } {
    if (!this.failedIds.has(id)) {
      const entry = this.manifest?.sounds?.[id];
      if (entry && entry.files.length > 0) {
        let idx = 0;
        if (entry.roundRobin && entry.files.length > 1) {
          idx = (this.rrCursor.get(id) ?? 0) % entry.files.length;
          this.rrCursor.set(id, idx + 1);
        }
        let loaded = this.remoteBuffers.get(`${id}#${idx}`);
        if (!loaded) {
          for (let j = 0; j < entry.files.length; j++) {
            const candidate = this.remoteBuffers.get(`${id}#${j}`);
            if (candidate) {
              loaded = candidate;
              break;
            }
          }
        }
        if (loaded) {
          const jitter = entry.pitchJitter ?? 0;
          const rate = jitter > 0 ? 1 + (Math.random() * 2 - 1) * jitter : 1;
          return { buffer: loaded, rate };
        }
      }
      void this.ensureLoaded(id);
    }
    return { buffer: this.getSynthBuffer(ctx, id), rate: 1 };
  }

  private startVoice(ctx: AudioContext, id: SfxId) {
    if (!this.masterGain || (ctx.state as string) !== 'running') return;
    try {
      const { buffer, rate } = this.pickBufferAndRate(ctx, id);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (rate !== 1) {
        src.playbackRate.value = rate;
      }
      const gain = ctx.createGain();
      gain.gain.value = 1;
      src.connect(gain);
      gain.connect(this.masterGain);

      const list = this.active.get(id) ?? [];
      while (list.length >= MAX_VOICES_PER_ID) {
        const oldest = list.shift();
        if (oldest) this.stopVoiceImmediate(oldest);
      }
      const voice: ActiveVoice = { src, gain };
      list.push(voice);
      this.active.set(id, list);

      src.onended = () => {
        const arr = this.active.get(id);
        if (arr) {
          const idx = arr.indexOf(voice);
          if (idx >= 0) arr.splice(idx, 1);
          if (arr.length === 0) this.active.delete(id);
        }
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore disconnect errors
        }
      };
      src.start();
    } catch {
      // ignore audio errors
    }
  }

  private stopVoiceImmediate(voice: ActiveVoice) {
    try {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
        voice.gain.gain.linearRampToValueAtTime(0, now + 0.015);
        voice.src.stop(now + 0.018);
      } else {
        voice.src.stop();
      }
    } catch {
      // ignore already stopped
    }
  }

  play(id: SfxId) {
    const prefs = Prefs.get();
    if (!prefs.sound || prefs.volume <= 0) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const minGap = id === SfxId.CLICK || id === SfxId.SELECT || id === SfxId.TICK ? 42 : 28;
    const prevT = this.lastPlayedAt.get(id) ?? 0;
    if (now - prevT < minGap) return;
    this.lastPlayedAt.set(id, now);

    const ctx = this.ensureContext(true);
    if (!ctx) return;
    this.syncMasterGain();

    if (ctx.state === 'running') {
      this.startVoice(ctx, id);
      return;
    }

    // Never fire src.start() into a suspended AudioContext (that chops short SFX starts).
    // Wait briefly for resume() to complete inside the gesture/focus window.
    const startedAt = now;
    ctx
      .resume()
      .then(() => {
        if ((ctx.state as string) !== 'running') return;
        const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
        if (elapsed > 260) return;
        this.startVoice(ctx, id);
      })
      .catch(() => {});
  }

  stop(id: SfxId) {
    const list = this.active.get(id);
    if (!list) return;
    this.active.delete(id);
    for (const v of list) {
      this.stopVoiceImmediate(v);
    }
  }

  playEffect(event: 'select' | 'move' | 'land' | 'capture', styleId?: number) {
    const style = styleId ?? Prefs.get().effectStyleWhite ?? Prefs.get().effectStyle ?? 0;
    const map: Record<number, Record<'select' | 'move' | 'land' | 'capture', SfxId>> = {
      0: {
        select: SfxId.SELECT,
        move: SfxId.SLIDE,
        land: SfxId.LAND,
        capture: SfxId.CAPTURE,
      },
      1: {
        select: SfxId.THUNDER_SELECT,
        move: SfxId.THUNDER_MOVE,
        land: SfxId.THUNDER_LAND,
        capture: SfxId.THUNDER_CAPTURE,
      },
      2: {
        select: SfxId.MAGIC_SELECT,
        move: SfxId.MAGIC_MOVE,
        land: SfxId.MAGIC_LAND,
        capture: SfxId.MAGIC_CAPTURE,
      },
      3: {
        select: SfxId.INFERNO_SELECT,
        move: SfxId.INFERNO_MOVE,
        land: SfxId.INFERNO_LAND,
        capture: SfxId.INFERNO_CAPTURE,
      },
      4: {
        select: SfxId.GALAXY_SELECT,
        move: SfxId.GALAXY_MOVE,
        land: SfxId.GALAXY_LAND,
        capture: SfxId.GALAXY_CAPTURE,
      },
    };
    const row = map[style] ?? map[0];
    this.play(row[event]);
  }

  stopAll() {
    const keys = Array.from(this.active.keys());
    for (const id of keys) {
      this.stop(id);
    }
  }
}

export const Sfx = new SfxEngine();
