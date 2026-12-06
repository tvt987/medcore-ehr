import { afterEach, describe, expect, it, vi } from 'vitest';
import viteConfigSource from '../../../vite.config.ts?raw';
import appSource from '../../App.tsx?raw';
import cardiacTwinSource from '../../components/CardiacTwin3D.tsx?raw';
import indexCssSource from '../../index.css?raw';
import {
  CARDIAC_TOUR_STOPS,
  MAX_TOUR_DT_SEC,
  advanceGuidedTour,
  createInitialGuidedTourState,
  evaluateGuidedTourCamera,
  selectGuidedTourStop,
  smootherstep,
  stepGuidedTour,
  stopGuidedTour,
  toggleGuidedTour,
} from '../cardiacGuidedTour';
import { ExtendedProceduralAudioFoley } from '../../graphics/aetherAnechoicFoley';
import { detectRenderTier } from '../../graphics/cardiacPbrAndIbl';

const FORBIDDEN_EMOJI_OR_DINGBAT_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function createMockAudioContext(state: AudioContextState = 'running') {
  let currentState: AudioContextState = state;
  const makeParam = () => ({
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const makeGain = () => ({
    gain: makeParam(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const makeOsc = () => ({
    type: 'sine' as OscillatorType,
    frequency: makeParam(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });
  const makeFilter = () => ({
    type: 'bandpass' as BiquadFilterType,
    frequency: makeParam(),
    Q: makeParam(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const makeBufferSrc = () => ({
    buffer: null as AudioBuffer | null,
    loop: false,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  });

  const suspendSpy = vi.fn(async () => {
    currentState = 'suspended';
  });
  const resumeSpy = vi.fn(async () => {
    currentState = 'running';
  });
  const closeSpy = vi.fn(async () => {
    currentState = 'closed';
  });

  const ctx = {
    get state() {
      return currentState;
    },
    currentTime: 1.25,
    sampleRate: 44100,
    destination: {},
    createGain: vi.fn(() => makeGain()),
    createOscillator: vi.fn(() => makeOsc()),
    createBiquadFilter: vi.fn(() => makeFilter()),
    createBuffer: vi.fn((_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: vi.fn(() => makeBufferSrc()),
    resume: resumeSpy,
    suspend: suspendSpy,
    close: closeSpy,
  };

  return { ctx, suspendSpy, resumeSpy, closeSpy };
}

describe('Wave 19A+C Bundle/Preload Hygiene & Zero-Lag Hardening', () => {
  it('excludes heavy 3D, CPOE, deep EHR & Docs chunks from modulePreload and lazy-loads them in App.tsx', () => {
    expect(viteConfigSource).toContain('modulePreload');
    expect(viteConfigSource).toContain('resolveDependencies');
    expect(viteConfigSource).toContain('vendor-three');
    expect(viteConfigSource).toContain('cardiac-stage-3d');
    expect(viteConfigSource).toContain('cpoe-workbench');
    expect(viteConfigSource).toContain('workbench-deep');
    expect(viteConfigSource).toContain('ProjectDocsDrawer');

    expect(appSource).toContain("import('./components/CardiacTwin3D')");
    expect(appSource).toContain("import('./components/CpoeAndFhirPanel')");
    expect(appSource).toContain("import('./components/WorkbenchDeep')");
    expect(appSource).toContain("import('./components/ProjectDocsDrawer')");
    expect(appSource).toContain('startTransition');
    expect(appSource).toContain('useDeferredValue');
    expect(appSource).toContain('tvt:pause-bg-webgl');
  });

  it('downscales SwiftShader shadow maps to 512 + BasicShadowMap while preserving 2048 + PCFSoft on hardware GPU', () => {
    const swTier = detectRenderTier(null);
    expect(swTier.tier).toBe('balanced-swiftshader');
    expect(swTier.shadowMapSize).toBe(512);
    expect(swTier.shadowMapType).toBe('basic');

    const mockSwGl = {
      getExtension: () => ({
        UNMASKED_RENDERER_WEBGL: 0x9246,
        UNMASKED_VENDOR_WEBGL: 0x9245,
      }),
      getParameter: (param: number) =>
        param === 0x9246
          ? 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'
          : 'Google Inc.',
    } as unknown as WebGL2RenderingContext;
    const swExplicit = detectRenderTier(mockSwGl);
    expect(swExplicit.tier).toBe('balanced-swiftshader');
    expect(swExplicit.shadowMapSize).toBe(512);
    expect(swExplicit.shadowMapType).toBe('basic');

    const mockGpuGl = {
      getExtension: () => ({
        UNMASKED_RENDERER_WEBGL: 0x9246,
        UNMASKED_VENDOR_WEBGL: 0x9245,
      }),
      getParameter: (param: number) =>
        param === 0x9246 ? 'NVIDIA GeForce RTX 4080' : 'NVIDIA Corporation',
    } as unknown as WebGL2RenderingContext;
    const gpuTier = detectRenderTier(mockGpuGl);
    expect(gpuTier.tier).toBe('high-gpu');
    expect(gpuTier.shadowMapSize).toBe(2048);
    expect(gpuTier.shadowMapType).toBe('pcf-soft');

    expect(cardiacTwinSource).toContain('THREE.BasicShadowMap');
    expect(cardiacTwinSource).toContain('attachAutoSilenceGuards');
    expect(cardiacTwinSource).toContain('data-testid="cardiac-tour-toggle"');
    expect(cardiacTwinSource).toContain('data-testid="cardiac-audio-toggle"');
    expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(cardiacTwinSource)).toBe(false);
    expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(appSource)).toBe(false);
    expect(/backdrop-filter\s*:(?!\s*none)/i.test(indexCssSource)).toBe(false);
    expect(/backdrop-blur/i.test(cardiacTwinSource)).toBe(false);
  });
});

describe('Wave 19C 4-Stop Guided Cinematic Camera Tour Kinematics', () => {
  it('defines 4 distinct bilingual surgical cardiology tour stops with valid finite anchors', () => {
    expect(CARDIAC_TOUR_STOPS).toHaveLength(4);
    expect(CARDIAC_TOUR_STOPS.map((s) => s.id)).toEqual([
      'cardiac_twin',
      'cardiologist_console',
      'coronary_stenosis',
      'telemetry_bay',
    ]);
    for (const stop of CARDIAC_TOUR_STOPS) {
      expect(stop.enTitle.length).toBeGreaterThan(6);
      expect(stop.viTitle.length).toBeGreaterThan(6);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(stop.enTitle)).toBe(false);
      expect(FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(stop.viTitle)).toBe(false);
      expect(Number.isFinite(stop.camera.theta)).toBe(true);
      expect(stop.camera.phi).toBeGreaterThanOrEqual(0.58);
      expect(stop.camera.phi).toBeLessThanOrEqual(2.26);
      expect(stop.camera.radiusScale).toBeGreaterThanOrEqual(0.54);
      expect(stop.camera.radiusScale).toBeLessThanOrEqual(1.42);
    }
  });

  it('glides smoothly with quintic smootherstep, clamps dt <= 0.05s, and wraps across all 4 stops', () => {
    expect(smootherstep(-1)).toBe(0);
    expect(smootherstep(0)).toBe(0);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 6);
    expect(smootherstep(1)).toBe(1);
    expect(smootherstep(Number.NaN)).toBe(0);

    let tour = createInitialGuidedTourState(false);
    expect(tour.active).toBe(false);

    // Inactive tour never advances
    const idleStep = advanceGuidedTour(tour, 0.05);
    expect(idleStep.stopChanged).toBe(false);
    expect(idleStep.state.totalElapsedSec).toBe(0);

    // Toggle on -> stop 0 active
    tour = toggleGuidedTour(tour);
    expect(tour.active).toBe(true);
    expect(tour.stopIndex).toBe(0);

    // dt clamping rejects NaN/negative and caps oversized frames at MAX_TOUR_DT_SEC (0.05s)
    expect(advanceGuidedTour(tour, Number.NaN).state.totalElapsedSec).toBe(0);
    expect(advanceGuidedTour(tour, -2).state.totalElapsedSec).toBe(0);
    const clamped = advanceGuidedTour(tour, 10.0);
    expect(clamped.state.totalElapsedSec).toBeCloseTo(MAX_TOUR_DT_SEC, 6);

    // Advance across full 4-stop loop and verify smooth wraparound 0 -> 1 -> 2 -> 3 -> 0
    const visitedStops = new Set<number>([tour.stopIndex]);
    for (let i = 0; i < 600; i++) {
      const next = advanceGuidedTour(tour, 0.05);
      tour = next.state;
      visitedStops.add(tour.stopIndex);
      const pose = evaluateGuidedTourCamera(tour);
      expect(Number.isFinite(pose.theta)).toBe(true);
      expect(Number.isFinite(pose.phi)).toBe(true);
      expect(Number.isFinite(pose.targetX)).toBe(true);
      expect(Number.isFinite(pose.targetY)).toBe(true);
      expect(Number.isFinite(pose.targetZ)).toBe(true);
      expect(pose.phi).toBeGreaterThanOrEqual(0.58);
      expect(pose.phi).toBeLessThanOrEqual(2.26);
    }
    expect([...visitedStops].sort()).toEqual([0, 1, 2, 3]);

    // Direct jump + midpoint blend check (Cardiologist & Console -> Coronary Artery Stenosis)
    const fromCardiologist = selectGuidedTourStop(tour, 1, true);
    const toCoronary = selectGuidedTourStop(fromCardiologist, 2, true);
    const midState = { ...toCoronary, stopElapsedSec: 0.5 }; // half of 1.0s transition
    const midPose = evaluateGuidedTourCamera(midState);
    expect(midPose.blendProgress).toBeCloseTo(0.5, 4);
    expect(midPose.targetX).toBeGreaterThan(-1.78);
    expect(midPose.targetX).toBeLessThan(0.1);

    const stepped = stepGuidedTour(toCoronary, 1);
    expect(stepped.stopIndex).toBe(3);

    const stopped = stopGuidedTour(stepped);
    expect(stopped.active).toBe(false);
  });
});

describe('Wave 19C ECG Web Audio Auto-Silence & Fallback Guard', () => {
  const origAudioCtx = (globalThis as Record<string, unknown>).AudioContext;
  const origWebkitAudioCtx = (globalThis as Record<string, unknown>).webkitAudioContext;
  const origDoc = (globalThis as Record<string, unknown>).document;
  const origWin = (globalThis as Record<string, unknown>).window;

  afterEach(() => {
    (globalThis as Record<string, unknown>).AudioContext = origAudioCtx;
    (globalThis as Record<string, unknown>).webkitAudioContext = origWebkitAudioCtx;
    (globalThis as Record<string, unknown>).document = origDoc;
    (globalThis as Record<string, unknown>).window = origWin;
  });

  it('falls back cleanly with false when AudioContext is absent or constructor throws', async () => {
    (globalThis as Record<string, unknown>).AudioContext = undefined;
    (globalThis as Record<string, unknown>).webkitAudioContext = undefined;

    const foleyMissing = new ExtendedProceduralAudioFoley('medcore-ecg');
    expect(foleyMissing.isMuted).toBe(true);
    expect(await foleyMissing.unlockFromGesture()).toBe(false);
    expect(foleyMissing.isMuted).toBe(true);
    await foleyMissing.dispose();

    (globalThis as Record<string, unknown>).AudioContext = class ThrowingAudioContext {
      constructor() {
        throw new Error('Autoplay policy blocked');
      }
    };
    const foleyBlocked = new ExtendedProceduralAudioFoley('medcore-ecg');
    expect(await foleyBlocked.unlockFromGesture()).toBe(false);
    expect(foleyBlocked.isMuted).toBe(true);
    await foleyBlocked.dispose();
  });

  it('auto-silences immediately on tvt:pause-bg-webgl (Docs open) and document.hidden', async () => {
    const mock = createMockAudioContext('running');
    (globalThis as Record<string, unknown>).AudioContext = vi.fn(() => mock.ctx);

    const docListeners = new Map<string, Set<() => void>>();
    let hiddenFlag = false;
    (globalThis as Record<string, unknown>).document = {
      get hidden() {
        return hiddenFlag;
      },
      addEventListener: (type: string, fn: () => void) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: () => void) => {
        docListeners.get(type)?.delete(fn);
      },
    };

    const winListeners = new Map<string, Set<(ev: unknown) => void>>();
    (globalThis as Record<string, unknown>).window = {
      addEventListener: (type: string, fn: (ev: unknown) => void) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: unknown) => void) => {
        winListeners.get(type)?.delete(fn);
      },
    };

    const foley = new ExtendedProceduralAudioFoley('medcore-ecg');
    const onSilenced = vi.fn();
    const detach = foley.attachAutoSilenceGuards(onSilenced);

    // 1. Unlock on user gesture -> active
    expect(await foley.unlockFromGesture()).toBe(true);
    expect(foley.isMuted).toBe(false);

    // 2. Docs open dispatches tvt:pause-bg-webgl { paused: true } -> immediate silence!
    for (const fn of winListeners.get('tvt:pause-bg-webgl') ?? []) {
      fn({ detail: { paused: true } });
    }
    expect(foley.isMuted).toBe(true);
    expect(onSilenced).toHaveBeenCalledTimes(1);
    expect(mock.suspendSpy).toHaveBeenCalledTimes(1);

    // 3. User re-enables sound -> tab hides (`document.hidden = true`) -> immediate silence!
    expect(await foley.unlockFromGesture()).toBe(true);
    expect(foley.isMuted).toBe(false);
    hiddenFlag = true;
    for (const fn of docListeners.get('visibilitychange') ?? []) {
      fn();
    }
    expect(foley.isMuted).toBe(true);
    expect(onSilenced).toHaveBeenCalledTimes(2);
    expect(mock.suspendSpy).toHaveBeenCalledTimes(2);

    detach();
    await foley.dispose();
    expect(foley.isDisposed).toBe(true);
  });
});
