/**
 * Looping background music for the menu / settings screens.
 * Streams a single file through an <audio> element (no big decode in memory),
 * fades in/out, pauses while the app is in the background, and retries after the
 * first touch because Android WebView blocks autoplay until the user interacts.
 */
const MUSIC_SRC = '/assets/audio/music/menu_theme.mp3';
/** Music sits below the sound effects: final level = master volume * this. */
const MUSIC_GAIN = 0.55;
const FADE_IN_MS = 1200;
const FADE_OUT_MS = 600;

class MusicEngine {
  private el: HTMLAudioElement | null = null;
  private wantPlay = false;
  private level = 0; // target element volume, 0..1
  private fadeTimer: number | null = null;
  private hooked = false;

  private ensure(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.el) {
      const el = new Audio(MUSIC_SRC);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.el = el;
    }
    if (!this.hooked) {
      this.hooked = true;
      const retry = () => {
        if (this.wantPlay && this.el && this.el.paused && !document.hidden) this.tryPlay();
      };
      // Autoplay is refused until the first touch; keep retrying on any interaction.
      document.addEventListener('pointerdown', retry, true);
      document.addEventListener('keydown', retry, true);
      document.addEventListener('visibilitychange', () => {
        const e = this.el;
        if (!e) return;
        if (document.hidden) {
          e.pause();
        } else if (this.wantPlay) {
          this.tryPlay();
        }
      });
    }
    return this.el;
  }

  private tryPlay() {
    const el = this.el;
    if (!el) return;
    try {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      // ignore: will retry on the next interaction
    }
  }

  private fadeTo(target: number, ms: number, onDone?: () => void) {
    const el = this.el;
    if (!el) return;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const from = el.volume;
    const t0 = performance.now();
    if (ms <= 0 || Math.abs(target - from) < 0.005) {
      el.volume = Math.max(0, Math.min(1, target));
      onDone?.();
      return;
    }
    this.fadeTimer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k >= 1) {
        if (this.fadeTimer !== null) window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
        onDone?.();
      }
    }, 40);
  }

  /**
   * Call whenever the screen or the sound settings change.
   * @param play      true while the menu / settings screens are shown and sound is on
   * @param volumePct master volume 0..100 from the settings
   */
  sync(play: boolean, volumePct: number) {
    this.level = Math.max(0, Math.min(1, volumePct / 100)) * MUSIC_GAIN;
    if (play === this.wantPlay) {
      // Same state: just follow a volume change from the settings slider.
      if (play && this.el && this.fadeTimer === null) this.el.volume = this.level;
      return;
    }
    this.wantPlay = play;
    if (play) {
      const el = this.ensure();
      if (!el) return;
      if (!document.hidden) this.tryPlay();
      this.fadeTo(this.level, FADE_IN_MS);
    } else if (this.el) {
      const el = this.el;
      this.fadeTo(0, FADE_OUT_MS, () => {
        if (!this.wantPlay) el.pause();
      });
    }
  }
}

export const Music = new MusicEngine();
