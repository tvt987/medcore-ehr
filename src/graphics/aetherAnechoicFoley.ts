/**
 * TVT Wave 12/13 Drop-In — Procedural WebAudio Physical Foley Engine (Extended v2.1)
 *
 * Zero-dependency, pooled 9-node AudioGraph (<= 6 kB raw gz, <= 4 kB compact gz).
 * Configured for MedCore EHR (`medcore-ecg` ICU QRS beep, Code-Blue alarm, pooled
 * 200J biphasic capacitor charge ramp & discharge chirp).
 *
 * Hard Safety Guarantees:
 *  - Muted by default; AudioContext NEVER instantiated until `unlockFromGesture()`.
 *  - `muteEpoch` + post-await `disposed`/`!graph` guard eliminates async resume races.
 *  - Every numeric input & `ctx.currentTime` passes `clampFinite()` (0 non-finite AudioParams).
 *  - Pooled 9-node graph: 0 AudioNode allocations across 10,000+ ticks & defib cycles.
 *  - V-Fib cardioversion (`alarmActive: true -> false`) silences cleanly w/o same-tick beep.
 */

export type ExtendedFoleyProfileId =
  | 'chronos-escapement'
  | 'medcore-ecg'
  | 'aether-anechoic-sweep'
  | 'vortex-wind'
  | 'pyro-fireline'
  | 'echo-sonar';

export interface ExtendedFoleyState {
  rateHz?: number;
  beatErrorMs?: number;
  intensity?: number;
  alarmActive?: boolean;
  dopplerVelocityMs?: number;
  rt60Sec?: number;
  masterVolume?: number;
}

interface PooledGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  toneOsc: OscillatorNode;
  toneGain: GainNode;
  clickOsc: OscillatorNode;
  clickFilter: BiquadFilterNode;
  clickGain: GainNode;
  noiseSrc: AudioBufferSourceNode;
  noiseFilter: BiquadFilterNode;
  noiseGain: GainNode;
}

const EPS_GAIN = 0.00001;

function clampFinite(v: unknown, fallback: number, lo: number, hi: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < lo ? lo : v > hi ? hi : v;
}

function resolveAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function buildPooledPinkNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const sampleRate = clampFinite(ctx.sampleRate, 44100, 8000, 192000);
  const length = Math.max(1024, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let s = 0x20261205;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const white = ((s >>> 0) / 4294967296) * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.96300 * b1 + white * 0.2965164;
    b2 = 0.57000 * b2 + white * 1.0526913;
    const sample = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    data[i] = sample < -1 ? -1 : sample > 1 ? 1 : sample;
  }
  return buffer;
}

export class ExtendedProceduralAudioFoley {
  private graph: PooledGraph | null = null;
  private enabled = false;
  private disposed = false;
  private profile: ExtendedFoleyProfileId;
  private volume = 0.32;
  private lastPulseAtSec = -1;
  private beatParity = 0;
  private wasAlarmActive = false;
  private muteEpoch = 0;
  private toneLockedUntilSec = -1;
  private noiseLockedUntilSec = -1;
  private clickLockedUntilSec = -1;
  private detachVisibility: (() => void) | null = null;
  private detachAutoSilence: (() => void) | null = null;

  constructor(profile: ExtendedFoleyProfileId = 'medcore-ecg') {
    this.profile = profile;
  }

  private safeNow(ctx: AudioContext): number {
    return clampFinite(ctx.currentTime, 0, 0, 1e9);
  }

  get isMuted(): boolean {
    return !this.enabled;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get activeProfile(): ExtendedFoleyProfileId {
    return this.profile;
  }

  setProfile(profile: ExtendedFoleyProfileId): void {
    this.profile = profile;
    this.lastPulseAtSec = -1;
    this.beatParity = 0;
    this.wasAlarmActive = false;
    this.toneLockedUntilSec = -1;
    this.noiseLockedUntilSec = -1;
    this.clickLockedUntilSec = -1;
    if (this.graph) {
      const t = this.safeNow(this.graph.ctx);
      this.graph.noiseGain.gain.cancelScheduledValues(t);
      this.graph.toneGain.gain.cancelScheduledValues(t);
      this.graph.clickGain.gain.cancelScheduledValues(t);
      this.graph.noiseGain.gain.setTargetAtTime(EPS_GAIN, t, 0.04);
      this.graph.toneGain.gain.setTargetAtTime(EPS_GAIN, t, 0.03);
      this.graph.clickGain.gain.setTargetAtTime(EPS_GAIN, t, 0.02);
    }
  }

  setMasterVolume(vol: number): void {
    this.volume = clampFinite(vol, this.volume, 0, 1);
    if (this.graph && this.enabled) {
      this.graph.masterGain.gain.setTargetAtTime(
        Math.max(EPS_GAIN, this.volume),
        this.safeNow(this.graph.ctx),
        0.03,
      );
    }
  }

  attachVisibilityGuard(): () => void {
    if (this.detachVisibility) return this.detachVisibility;
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
      return () => {};
    }
    const onVisChange = () => {
      if (document.hidden) this.mute();
    };
    document.addEventListener('visibilitychange', onVisChange);
    this.detachVisibility = () => {
      document.removeEventListener('visibilitychange', onVisChange);
      this.detachVisibility = null;
    };
    return this.detachVisibility;
  }

  /**
   * Auto-silences Web Audio immediately when the tab hides (`document.hidden`),
   * when `tvt:pause-bg-webgl` pauses background simulation (e.g. Docs open),
   * or on `pagehide`, invoking `onSilenced` so UI pills stay cleanly synchronized.
   */
  attachAutoSilenceGuards(onSilenced?: () => void): () => void {
    if (this.detachAutoSilence) return this.detachAutoSilence;
    const cleanups: Array<() => void> = [];

    const silenceNow = () => {
      const wasEnabled = this.enabled;
      this.mute();
      if (wasEnabled) {
        onSilenced?.();
      }
    };

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      const onVisChange = () => {
        if (document.hidden) silenceNow();
      };
      document.addEventListener('visibilitychange', onVisChange);
      cleanups.push(() => document.removeEventListener('visibilitychange', onVisChange));
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onPauseBgWebgl = (ev: Event) => {
        const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
        if (detail?.paused) silenceNow();
      };
      const onPageHide = () => silenceNow();
      window.addEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);
      window.addEventListener('pagehide', onPageHide);
      cleanups.push(() => {
        window.removeEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);
        window.removeEventListener('pagehide', onPageHide);
      });
    }

    this.detachAutoSilence = () => {
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      this.detachAutoSilence = null;
    };
    return this.detachAutoSilence;
  }

  /**
   * Allocates the 9-node AudioGraph pool ONCE inside a user pointer/key gesture.
   * Safe against `mute()` or `dispose()` executing while `ctx.resume()` is pending,
   * and returns `false` cleanly if Web Audio is unavailable or blocked.
   */
  async unlockFromGesture(): Promise<boolean> {
    if (this.disposed) return false;
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) return false;
    const epoch = this.muteEpoch;

    if (!this.graph) {
      let ctx: AudioContext;
      try {
        ctx = new Ctor();
      } catch {
        this.enabled = false;
        return false;
      }
      const now = this.safeNow(ctx);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(EPS_GAIN, now);
      masterGain.connect(ctx.destination);

      const toneOsc = ctx.createOscillator();
      toneOsc.type = 'sine';
      toneOsc.frequency.setValueAtTime(880, now);
      const toneGain = ctx.createGain();
      toneGain.gain.setValueAtTime(EPS_GAIN, now);
      toneOsc.connect(toneGain);
      toneGain.connect(masterGain);
      toneOsc.start(now);

      const clickOsc = ctx.createOscillator();
      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(3200, now);
      const clickFilter = ctx.createBiquadFilter();
      clickFilter.type = 'bandpass';
      clickFilter.frequency.setValueAtTime(3600, now);
      clickFilter.Q.setValueAtTime(3.2, now);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(EPS_GAIN, now);
      clickOsc.connect(clickFilter);
      clickFilter.connect(clickGain);
      clickGain.connect(masterGain);
      clickOsc.start(now);

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buildPooledPinkNoiseBuffer(ctx, 2);
      noiseSrc.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(420, now);
      noiseFilter.Q.setValueAtTime(0.9, now);
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(EPS_GAIN, now);
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);
      noiseSrc.start(now);

      this.graph = {
        ctx,
        masterGain,
        toneOsc,
        toneGain,
        clickOsc,
        clickFilter,
        clickGain,
        noiseSrc,
        noiseFilter,
        noiseGain,
      };
    }

    const g = this.graph;
    if (g.ctx.state === 'suspended') {
      try {
        await g.ctx.resume();
      } catch {
        if (this.muteEpoch === epoch && !this.disposed) this.enabled = false;
        return false;
      }
    }
    if (this.disposed || !this.graph || this.graph !== g || this.muteEpoch !== epoch) {
      return false;
    }
    if (g.ctx.state !== 'running') {
      this.enabled = false;
      return false;
    }
    this.enabled = true;
    g.masterGain.gain.setTargetAtTime(Math.max(EPS_GAIN, this.volume), this.safeNow(g.ctx), 0.025);
    return true;
  }

  mute(): void {
    this.muteEpoch++;
    this.enabled = false;
    this.wasAlarmActive = false;
    this.toneLockedUntilSec = -1;
    this.noiseLockedUntilSec = -1;
    this.clickLockedUntilSec = -1;
    if (this.graph) {
      const g = this.graph;
      const now = this.safeNow(g.ctx);
      g.masterGain.gain.cancelScheduledValues(now);
      g.masterGain.gain.setTargetAtTime(EPS_GAIN, now, 0.015);
      g.toneGain.gain.cancelScheduledValues(now);
      g.toneGain.gain.setTargetAtTime(EPS_GAIN, now, 0.012);
      g.clickGain.gain.cancelScheduledValues(now);
      g.clickGain.gain.setTargetAtTime(EPS_GAIN, now, 0.01);
      g.noiseGain.gain.cancelScheduledValues(now);
      g.noiseGain.gain.setTargetAtTime(EPS_GAIN, now, 0.015);
      if (g.ctx.state === 'running' && typeof g.ctx.suspend === 'function') {
        try {
          const maybePromise = g.ctx.suspend();
          if (maybePromise && typeof maybePromise.catch === 'function') {
            void maybePromise.catch(() => {});
          }
        } catch {
          // Ignore mock or restricted suspend errors
        }
      }
    }
  }

  /** Drives physical acoustics via AudioParam scheduling on the 9-node pool (0 allocs/tick). */
  update(state: ExtendedFoleyState): void {
    if (this.disposed || !this.enabled || !this.graph) return;
    const g = this.graph;
    const now = this.safeNow(g.ctx);
    if (state.masterVolume !== undefined) {
      this.setMasterVolume(state.masterVolume);
    }

    switch (this.profile) {
      case 'chronos-escapement': {
        if (now < this.clickLockedUntilSec) break;
        const hz = clampFinite(state.rateHz, 4.0, 2.0, 6.0);
        const beatsPerSec = clampFinite(hz * 2, 8, 4, 12);
        const period = 1 / beatsPerSec;
        if (this.lastPulseAtSec < 0 || now < this.lastPulseAtSec || now - this.lastPulseAtSec >= period * 0.92) {
          this.lastPulseAtSec = now;
          const isTick = (this.beatParity++ & 1) === 0;
          const beatErrorSec = isTick ? 0 : clampFinite(state.beatErrorMs, 0, 0, 2.0) / 1000;
          this.scheduleSwissImpulse(g, now + beatErrorSec, isTick);
        }
        break;
      }
      case 'medcore-ecg': {
        if (now < this.toneLockedUntilSec) break;
        const isAlarm = Boolean(state.alarmActive);
        if (isAlarm) {
          this.wasAlarmActive = true;
          g.toneOsc.type = 'sine';
          g.toneOsc.frequency.setTargetAtTime(1046.5, now, 0.015);
          g.toneGain.gain.setTargetAtTime(0.24, now, 0.02);
        } else {
          if (this.wasAlarmActive) {
            // Cardioversion: immediately ramp Code-Blue alarm to silence and hold off QRS beep for 1 full beat
            this.wasAlarmActive = false;
            this.lastPulseAtSec = now;
            g.toneGain.gain.cancelScheduledValues(now);
            g.toneGain.gain.setTargetAtTime(EPS_GAIN, now, 0.015);
            break;
          }
          const bpm = clampFinite(state.rateHz, 72, 35, 210);
          const period = 60 / bpm;
          if (this.lastPulseAtSec < 0 || now < this.lastPulseAtSec || now - this.lastPulseAtSec >= period) {
            this.lastPulseAtSec = now;
            g.toneOsc.type = 'sine';
            g.toneOsc.frequency.setValueAtTime(880, now);
            g.toneGain.gain.cancelScheduledValues(now);
            g.toneGain.gain.setValueAtTime(EPS_GAIN, now);
            g.toneGain.gain.linearRampToValueAtTime(0.22, now + 0.008);
            g.toneGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.09);
          }
        }
        break;
      }
      case 'aether-anechoic-sweep': {
        if (now >= this.noiseLockedUntilSec) {
          const rt60 = clampFinite(state.rt60Sec, 0.35, 0.15, 2.5);
          g.noiseFilter.type = 'lowpass';
          g.noiseFilter.frequency.setTargetAtTime(600 + rt60 * 1200, now, 0.08);
        }
        break;
      }
      case 'vortex-wind': {
        const qNorm = clampFinite(state.intensity, 1.5, 0, 6.0) / 6.0;
        g.noiseFilter.type = 'bandpass';
        g.noiseFilter.frequency.setTargetAtTime(180 + qNorm * 1450, now, 0.06);
        g.noiseFilter.Q.setTargetAtTime(0.7 + qNorm * 1.4, now, 0.06);
        g.noiseGain.gain.setTargetAtTime(0.04 + qNorm * 0.34, now, 0.06);
        break;
      }
      case 'pyro-fireline': {
        const ibNorm = clampFinite(state.intensity, 2500, 0, 12000) / 12000;
        g.noiseFilter.type = 'lowpass';
        g.noiseFilter.frequency.setTargetAtTime(220 + ibNorm * 780, now, 0.08);
        g.noiseGain.gain.setTargetAtTime(0.05 + ibNorm * 0.32, now, 0.08);
        const crackleInterval = 0.24 - ibNorm * 0.16;
        if (this.lastPulseAtSec < 0 || now < this.lastPulseAtSec || now - this.lastPulseAtSec >= crackleInterval) {
          this.lastPulseAtSec = now;
          g.clickFilter.frequency.setValueAtTime(2200 + ((now * 997) % 1800), now);
          g.clickOsc.frequency.setValueAtTime(1400 + ((now * 613) % 1200), now);
          g.clickGain.gain.cancelScheduledValues(now);
          g.clickGain.gain.setValueAtTime(0.06 + ibNorm * 0.18, now);
          g.clickGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.014);
        }
        break;
      }
      case 'echo-sonar': {
        const period = 1.6;
        if (this.lastPulseAtSec < 0 || now < this.lastPulseAtSec || now - this.lastPulseAtSec >= period) {
          this.lastPulseAtSec = now;
          const v = clampFinite(state.dopplerVelocityMs, 0, -25, 25);
          const baseFreq = 1850;
          const echoFreq = baseFreq * ((1500 + v) / (1500 - v));
          g.toneOsc.frequency.cancelScheduledValues(now);
          g.toneOsc.frequency.setValueAtTime(baseFreq, now);
          g.toneOsc.frequency.setValueAtTime(echoFreq, now + 0.36);
          g.toneGain.gain.cancelScheduledValues(now);
          g.toneGain.gain.setValueAtTime(EPS_GAIN, now);
          g.toneGain.gain.linearRampToValueAtTime(0.3, now + 0.01);
          g.toneGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.18);
          g.toneGain.gain.setValueAtTime(EPS_GAIN, now + 0.36);
          g.toneGain.gain.linearRampToValueAtTime(0.14, now + 0.38);
          g.toneGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.68);
        }
        break;
      }
    }
  }

  /** Pooled MedCore 200J biphasic capacitor charge whine (0 new AudioNodes allocated). */
  triggerDefibChargeRamp(durationSec = 1.6): void {
    if (this.disposed || !this.enabled || !this.graph) return;
    const dur = clampFinite(durationSec, 1.6, 0.3, 4.0);
    const g = this.graph;
    const now = this.safeNow(g.ctx);
    this.toneLockedUntilSec = now + dur + 0.05;
    g.toneOsc.type = 'triangle';
    g.toneOsc.frequency.cancelScheduledValues(now);
    g.toneOsc.frequency.setValueAtTime(420, now);
    g.toneOsc.frequency.exponentialRampToValueAtTime(2080, now + dur);

    g.toneGain.gain.cancelScheduledValues(now);
    g.toneGain.gain.setValueAtTime(EPS_GAIN, now);
    g.toneGain.gain.linearRampToValueAtTime(0.16, now + 0.1);
    g.toneGain.gain.setValueAtTime(0.2, now + Math.max(0.12, dur - 0.06));
    g.toneGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + dur + 0.03);
  }

  /** MedCore 200J defibrillation discharge chirp (locked for 220ms against `update()` clobber). */
  triggerDefibDischarge(): void {
    if (this.disposed || !this.enabled || !this.graph) return;
    const g = this.graph;
    const now = this.safeNow(g.ctx);
    this.toneLockedUntilSec = now + 0.22;
    this.lastPulseAtSec = now + 0.22;
    g.toneOsc.type = 'sine';
    g.toneOsc.frequency.cancelScheduledValues(now);
    g.toneOsc.frequency.setValueAtTime(1600, now);
    g.toneOsc.frequency.exponentialRampToValueAtTime(220, now + 0.16);
    g.toneGain.gain.cancelScheduledValues(now);
    g.toneGain.gain.setValueAtTime(0.36, now);
    g.toneGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.18);

    // Crisp pooled paddle contact snap via click channel
    this.clickLockedUntilSec = now + 0.08;
    g.clickFilter.frequency.setValueAtTime(2800, now);
    g.clickOsc.frequency.cancelScheduledValues(now);
    g.clickOsc.frequency.setValueAtTime(1950, now);
    g.clickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    g.clickGain.gain.cancelScheduledValues(now);
    g.clickGain.gain.setValueAtTime(0.22, now);
    g.clickGain.gain.exponentialRampToValueAtTime(EPS_GAIN, now + 0.055);
  }

  private scheduleSwissImpulse(g: PooledGraph, t0: number, isTick: boolean): void {
    const pitchScale = isTick ? 1.0 : 0.92;
    g.clickFilter.frequency.setValueAtTime(3600, t0);
    g.clickGain.gain.cancelScheduledValues(t0);
    g.clickOsc.frequency.setValueAtTime(3400 * pitchScale, t0);
    g.clickGain.gain.setValueAtTime(0.11, t0);
    g.clickGain.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + 0.003);

    g.clickOsc.frequency.setValueAtTime(4200 * pitchScale, t0 + 0.004);
    g.clickGain.gain.setValueAtTime(0.24, t0 + 0.004);
    g.clickGain.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + 0.008);

    g.clickOsc.frequency.setValueAtTime(2900 * pitchScale, t0 + 0.009);
    g.clickGain.gain.setValueAtTime(0.14, t0 + 0.009);
    g.clickGain.gain.exponentialRampToValueAtTime(EPS_GAIN, t0 + 0.013);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.muteEpoch++;
    this.disposed = true;
    this.enabled = false;
    this.wasAlarmActive = false;
    if (this.detachVisibility) this.detachVisibility();
    if (this.detachAutoSilence) this.detachAutoSilence();
    const g = this.graph;
    this.graph = null;
    if (!g) return;
    try {
      g.toneOsc.stop();
      g.clickOsc.stop();
      g.noiseSrc.stop();
    } catch {
      // ignore if already stopped
    }
    g.toneOsc.disconnect();
    g.toneGain.disconnect();
    g.clickOsc.disconnect();
    g.clickFilter.disconnect();
    g.clickGain.disconnect();
    g.noiseSrc.disconnect();
    g.noiseFilter.disconnect();
    g.noiseGain.disconnect();
    g.masterGain.disconnect();
    if (g.ctx.state !== 'closed') {
      await g.ctx.close();
    }
  }
}
