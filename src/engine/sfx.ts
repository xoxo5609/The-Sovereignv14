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

const SR = 22050;

class SfxEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SfxId, AudioBuffer>();
  private active = new Map<SfxId, AudioBufferSourceNode[]>();

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this.ensureContext();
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

  private renderSamples(id: SfxId): Float32Array {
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
      // EFFECT 2: THUNDER STORM (electric crackle, sharp zap, discharge)
      case SfxId.THUNDER_SELECT: {
        const b = this.buf(0.14);
        this.noise(b, 0, 0.09, 0.42, 12, 0.85, 0.45, 0);
        this.tone(b, 0, 0.1, 1450, 2600, 0.32, 9, 0.4);
        this.tone(b, 0.025, 0.07, 980, 1950, 0.22, 10);
        return this.finish(b);
      }
      case SfxId.THUNDER_MOVE: {
        const b = this.buf(0.28);
        this.noise(b, 0, 0.22, 0.38, 5, 0.9, 0.35, 0);
        this.tone(b, 0, 0.2, 820, 2400, 0.24, 6, 0.35);
        this.tone(b, 0.06, 0.14, 1900, 920, 0.18, 7);
        return this.finish(b);
      }
      case SfxId.THUNDER_LAND: {
        const b = this.buf(0.22);
        this.noise(b, 0, 0.11, 0.48, 9, 0.85, 0.3, 0);
        this.tone(b, 0, 0.16, 460, 140, 0.5, 8, 0.3);
        this.tone(b, 0, 0.09, 2100, 1200, 0.2, 9);
        return this.finish(b);
      }
      case SfxId.THUNDER_CAPTURE: {
        const b = this.buf(0.68);
        this.noise(b, 0, 0.16, 0.75, 8, 0.95, 0.5, 0);
        this.tone(b, 0, 0.25, 190, 52, 0.85, 6, 0.45);
        this.tone(b, 0.01, 0.18, 2200, 740, 0.36, 7, 0.4);
        this.noise(b, 0.09, 0.35, 0.45, 5, 0.75, 0.2, 0);
        this.tone(b, 0.14, 0.12, 1650, 2900, 0.18, 9);
        return this.finish(b);
      }
      // EFFECT 3: MYSTIC MAGIC (soft deep bell chime, arcane resonance)
      case SfxId.MAGIC_SELECT: {
        const b = this.buf(0.32);
        this.tone(b, 0, 0.28, 528, 528, 0.34, 4.5, 0.18);
        this.tone(b, 0.01, 0.28, 792, 792, 0.24, 5, 0.1);
        this.tone(b, 0.04, 0.24, 1056, 1056, 0.14, 5.5);
        return this.finish(b);
      }
      case SfxId.MAGIC_MOVE: {
        const b = this.buf(0.42);
        this.tone(b, 0, 0.36, 396, 594, 0.26, 3.5, 0.22);
        this.tone(b, 0.05, 0.34, 594, 891, 0.2, 4);
        this.tone(b, 0.1, 0.3, 1188, 1188, 0.12, 4.5);
        return this.finish(b);
      }
      case SfxId.MAGIC_LAND: {
        const b = this.buf(0.38);
        this.tone(b, 0, 0.34, 440, 440, 0.36, 4, 0.2);
        this.tone(b, 0, 0.34, 660, 660, 0.22, 4.5);
        this.tone(b, 0.02, 0.3, 1320, 1320, 0.12, 5);
        return this.finish(b);
      }
      case SfxId.MAGIC_CAPTURE: {
        const b = this.buf(0.88);
        this.tone(b, 0, 0.78, 220, 218, 0.55, 3, 0.3);
        this.tone(b, 0, 0.75, 330, 330, 0.36, 3.5, 0.15);
        this.tone(b, 0.02, 0.72, 660, 660, 0.28, 3.8);
        this.tone(b, 0.06, 0.68, 990, 990, 0.2, 4.2);
        this.tone(b, 0.11, 0.62, 1320, 1320, 0.14, 4.5);
        return this.finish(b);
      }
      // EFFECT 4: INFERNO FLAME (warm roar, crackle, ember eruption)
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
        this.noise(b, 0.05, 0.16, 0.28, 7, 0.8, 0.3, 0);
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
        this.noise(b, 0.08, 0.42, 0.32, 4, 0.85, 0.28, 0);
        this.tone(b, 0.04, 0.3, 210, 95, 0.3, 4.5);
        return this.finish(b);
      }
      // EFFECT 5: RAINBOW GALAXY (crystalline space shimmer & cosmic chord)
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
        this.noise(b, 0, 0.32, 0.14, 2, 0.12, 0.45, 1);
        return this.finish(b);
      }
      case SfxId.GALAXY_LAND: {
        const b = this.buf(0.32);
        this.tone(b, 0, 0.26, 784, 784, 0.24, 4.5);
        this.tone(b, 0.025, 0.24, 1175, 1175, 0.18, 5);
        this.tone(b, 0.05, 0.22, 1568, 1568, 0.14, 5.5);
        return this.finish(b);
      }
      case SfxId.GALAXY_CAPTURE: {
        const b = this.buf(0.85);
        const notes = [523, 659, 784, 1047, 1319, 1568, 2093];
        for (let i = 0; i < notes.length; i++) {
          this.tone(b, i * 0.038, 0.56 - i * 0.03, notes[i], notes[i] * 1.01, 0.22, 3.6);
        }
        this.tone(b, 0, 0.4, 261, 130, 0.38, 4.5);
        this.noise(b, 0, 0.45, 0.16, 3.5, 0.25, 0.55, 1);
        return this.finish(b);
      }
    }
  }

  private getBuffer(ctx: AudioContext, id: SfxId): AudioBuffer {
    const existing = this.buffers.get(id);
    if (existing) return existing;
    const samples = this.renderSamples(id);
    const buffer = ctx.createBuffer(1, samples.length, SR);
    buffer.getChannelData(0).set(samples);
    this.buffers.set(id, buffer);
    return buffer;
  }

  play(id: SfxId) {
    const prefs = Prefs.get();
    if (!prefs.sound) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const buffer = this.getBuffer(ctx, id);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, prefs.volume / 100));
      src.connect(gain);
      gain.connect(ctx.destination);
      const list = this.active.get(id) ?? [];
      list.push(src);
      this.active.set(id, list);
      src.onended = () => {
        const arr = this.active.get(id);
        if (arr) {
          const idx = arr.indexOf(src);
          if (idx >= 0) arr.splice(idx, 1);
        }
      };
      src.start();
    } catch {
      // ignore audio errors
    }
  }

  stop(id: SfxId) {
    const list = this.active.get(id);
    if (!list) return;
    for (const s of list) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.active.delete(id);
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
    for (const id of this.active.keys()) {
      this.stop(id);
    }
  }
}

export const Sfx = new SfxEngine();
