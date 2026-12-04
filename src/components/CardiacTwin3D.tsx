import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ACLS_DRUG_CATALOG,
  ANATOMY_HOTSPOTS,
  DEFIB_TARGET_JOULES,
  RHYTHM_BASELINES,
  administerAclsDrug,
  advanceCardiacSimulation,
  createInitialCardiacState,
  deliverDefibShock,
  evaluateCardiacCycle,
  startDefibCharge,
  triggerCardiacRhythm,
  type AclsDrugId,
  type AnatomyHotspotId,
  type CardiacPhaseName,
  type CardiacRhythmId,
  type CardiacSimulatorState,
} from '../engines/cardiacCodeBlueEngine';
import type { PatientRecord } from '../engines/types';
import {
  computeDampFactor,
  createFpsTelemetryTracker,
  formatFpsTelemetry,
  shouldRunRafLoop,
} from '../engines/studioMotion';
import {
  buildCardiacSceneRig,
  buildClinicalStudioEnvironment,
  type CardiacSceneRig,
} from './cardiacHeartGeometry';
import {
  AlertTriangleIcon,
  BoltIcon,
  CheckIcon,
  CrosshairPinIcon,
  HeartPulseIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  ScanXrayIcon,
  SyringeIcon,
  VolumeOffIcon,
  VolumeOnIcon,
  XIcon,
} from './Icons';

interface CardiacTwin3DProps {
  patient: PatientRecord;
  darkMode: boolean;
  isPaused?: boolean;
  onTogglePause?: () => void;
  resetSignal?: number;
}

type CameraPreset = 'anterior' | 'aortic' | 'lateral';

const CAMERA_PRESETS: Record<
  CameraPreset,
  { theta: number; phi: number; targetY: number; radiusScale: number }
> = {
  anterior: { theta: 0.14, phi: 1.46, targetY: 0.22, radiusScale: 1.0 },
  aortic: { theta: -0.35, phi: 1.18, targetY: 0.62, radiusScale: 0.9 },
  lateral: { theta: 1.12, phi: 1.48, targetY: 0.16, radiusScale: 0.96 },
};

const HOTSPOT_CAMERA_ANGLES: Record<
  AnatomyHotspotId,
  { theta: number; phi: number; targetY: number }
> = {
  left_ventricle: { theta: 0.56, phi: 1.54, targetY: -0.1 },
  aortic_arch: { theta: -0.18, phi: 1.18, targetY: 0.68 },
  sa_node: { theta: -0.68, phi: 1.38, targetY: 0.36 },
  coronary_lad: { theta: 0.16, phi: 1.48, targetY: 0.08 },
};

const PHASE_LABELS: Record<CardiacPhaseName, string> = {
  DIASTOLE: 'DIASTOLE FILLING',
  P_WAVE_ATRIAL: 'P-WAVE ATRIAL',
  QRS_SYSTOLE: 'QRS SYSTOLE',
  T_WAVE_REPOL: 'T-WAVE REPOL',
  CHAOTIC_FIBRILLATION: 'CHAOTIC V-FIB',
};

const RHYTHM_BUTTONS: Array<{ id: CardiacRhythmId; label: string }> = [
  { id: 'NSR', label: 'Sinus 72 BPM' },
  { id: 'V_FIB', label: 'TRIGGER V-FIB (CODE BLUE)' },
  { id: 'V_TACH', label: 'V-Tach 188' },
  { id: 'BRADYCARDIA', label: 'Bradycardia 36' },
  { id: 'SEPTIC_SHOCK', label: 'Septic Shock' },
];

const ACLS_DRUG_BUTTONS: Array<{
  id: AclsDrugId;
  shortLabel: string;
  tag: string;
}> = [
  { id: 'EPINEPHRINE', shortLabel: 'Epinephrine 1mg', tag: 'Perfusion / Arrest' },
  { id: 'AMIODARONE', shortLabel: 'Amiodarone 300mg', tag: 'Stabilize V-Tach' },
  { id: 'ATROPINE', shortLabel: 'Atropine 1mg', tag: 'Rescue Brady' },
  { id: 'NOREPINEPHRINE', shortLabel: 'Norepinephrine', tag: 'Restore MAP >= 65' },
];

function formatSimTimestamp(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function CardiacTwin3D({
  patient,
  darkMode,
  isPaused: externalPaused,
  onTogglePause,
  resetSignal = 0,
}: CardiacTwin3DProps) {
  const [simState, setSimState] = useState<CardiacSimulatorState>(() =>
    createInitialCardiacState()
  );
  const [internalPaused, setInternalPaused] = useState(false);
  const isPaused = externalPaused ?? internalPaused;
  const handleTogglePause = useCallback(() => {
    if (onTogglePause) {
      onTogglePause();
    } else {
      setInternalPaused((p) => !p);
    }
  }, [onTogglePause]);

  const [xrayMode, setXrayMode] = useState(false);
  const [showHotspots, setShowHotspots] = useState(false);
  const [selectedHotspot, setSelectedHotspot] =
    useState<AnatomyHotspotId | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [livePhaseName, setLivePhaseName] =
    useState<CardiacPhaseName>('DIASTOLE');
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const ecgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;
  const syncLoopRef = useRef<(() => void) | null>(null);

  // Mutable simulation ref driven directly inside the 60fps rAF loop for zero-lag phase lock
  const simRef = useRef<CardiacSimulatorState>(simState);
  const uiStateSyncRef = useRef({
    xrayMode,
    showHotspots,
    selectedHotspot,
    audioEnabled,
  });

  useEffect(() => {
    uiStateSyncRef.current = {
      xrayMode,
      showHotspots,
      selectedHotspot,
      audioEnabled,
    };
  }, [xrayMode, showHotspots, selectedHotspot, audioEnabled]);

  // Camera spherical orbit state (ref-backed for silky 60fps pointer drag & preset glides)
  const orbitRef = useRef({
    theta: CAMERA_PRESETS.anterior.theta,
    phi: CAMERA_PRESETS.anterior.phi,
    targetTheta: CAMERA_PRESETS.anterior.theta,
    targetPhi: CAMERA_PRESETS.anterior.phi,
    targetY: CAMERA_PRESETS.anterior.targetY,
    desiredTargetY: CAMERA_PRESETS.anterior.targetY,
    radiusScale: 1.0,
    desiredRadiusScale: 1.0,
    isDragging: false,
    userInteracted: false,
    dragStartX: 0,
    dragStartY: 0,
    lastX: 0,
    lastY: 0,
    movedPx: 0,
  });

  // Web Audio synthesizer for realistic biphasic defibrillator whine & shock discharge
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chargeOscRef = useRef<{
    osc: OscillatorNode;
    gain: GainNode;
  } | null>(null);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (!uiStateSyncRef.current.audioEnabled) return null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const stopChargeTone = useCallback(() => {
    if (!chargeOscRef.current) return;
    try {
      const { osc, gain } = chargeOscRef.current;
      const ctx = audioCtxRef.current;
      if (ctx) {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
      }
      osc.stop(ctx ? ctx.currentTime + 0.08 : 0);
    } catch {
      // Ignore audio teardown errors in headless browsers
    }
    chargeOscRef.current = null;
  }, []);

  const playDefibChargeWhine = useCallback(() => {
    stopChargeTone();
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(2150, now + 1.6);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.12);
      gain.gain.linearRampToValueAtTime(0.075, now + 1.55);
      gain.gain.linearRampToValueAtTime(0.0001, now + 1.72);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.75);
      chargeOscRef.current = { osc, gain };
    } catch {
      // Headless safe
    }
  }, [ensureAudioContext, stopChargeTone]);

  const playDefibReadyChime = useCallback(() => {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    } catch {
      // Headless safe
    }
  }, [ensureAudioContext]);

  const playDefibShockDischarge = useCallback(() => {
    stopChargeTone();
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Low biphasic thump
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.24);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);

      // Crisp electrical arc snap
      const snapOsc = ctx.createOscillator();
      const snapGain = ctx.createGain();
      snapOsc.type = 'square';
      snapOsc.frequency.setValueAtTime(1280, now);
      snapOsc.frequency.exponentialRampToValueAtTime(320, now + 0.09);
      snapGain.gain.setValueAtTime(0.08, now);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      snapOsc.connect(snapGain);
      snapGain.connect(ctx.destination);
      snapOsc.start(now);
      snapOsc.stop(now + 0.12);
    } catch {
      // Headless safe
    }
  }, [ensureAudioContext, stopChargeTone]);

  // Action handlers mutating simRef immediately and syncing React UI state
  const handleTriggerRhythm = (rhythm: CardiacRhythmId) => {
    stopChargeTone();
    const next = triggerCardiacRhythm(simRef.current, rhythm, simRef.current.simTimeSec);
    simRef.current = next;
    setSimState(next);
  };

  const handleChargeDefib = () => {
    const next = startDefibCharge(simRef.current, simRef.current.simTimeSec);
    simRef.current = next;
    setSimState(next);
    if (next.defib.state === 'CHARGING') {
      playDefibChargeWhine();
    }
  };

  const handleDeliverShock = () => {
    const next = deliverDefibShock(simRef.current, simRef.current.simTimeSec);
    if (next !== simRef.current) {
      simRef.current = next;
      setSimState(next);
      playDefibShockDischarge();
    }
  };

  const handlePushAclsDrug = (drugId: AclsDrugId) => {
    const next = administerAclsDrug(simRef.current, drugId, simRef.current.simTimeSec);
    simRef.current = next;
    setSimState(next);
  };

  const applyCameraPreset = useCallback((preset: CameraPreset) => {
    const cfg = CAMERA_PRESETS[preset];
    orbitRef.current.targetTheta = cfg.theta;
    orbitRef.current.targetPhi = cfg.phi;
    orbitRef.current.desiredTargetY = cfg.targetY;
    orbitRef.current.desiredRadiusScale = cfg.radiusScale;
    orbitRef.current.userInteracted = preset !== 'anterior';
  }, []);

  useEffect(() => {
    if (resetSignal > 0) {
      applyCameraPreset('anterior');
    }
  }, [resetSignal, applyCameraPreset]);

  useEffect(() => {
    syncLoopRef.current?.();
  }, [isPaused]);

  const focusAnatomyHotspot = (id: AnatomyHotspotId) => {
    setShowHotspots(true);
    setSelectedHotspot(id);
    const view = HOTSPOT_CAMERA_ANGLES[id];
    orbitRef.current.targetTheta = view.theta;
    orbitRef.current.targetPhi = view.phi;
    orbitRef.current.desiredTargetY = view.targetY;
    orbitRef.current.desiredRadiusScale = 0.88;
    orbitRef.current.userInteracted = true;
  };

  const handleToggleHotspots = () => {
    setShowHotspots((prev) => {
      const next = !prev;
      if (!next) setSelectedHotspot(null);
      return next;
    });
  };

  // Main 60fps Three.js PBR Heart + Synchronized Lead-II ECG Strip Loop
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'block w-full h-full touch-none cursor-grab active:cursor-grabbing';
    renderer.domElement.setAttribute('data-testid', 'cardiac-twin-webgl-canvas');
    renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D Beating Anatomical Heart Digital Twin — Drag to orbit 360 degrees'
    );

    stageEl.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060f1d);
    const studioEnv = buildClinicalStudioEnvironment(renderer);
    scene.environment = studioEnv;

    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 40);

    // 3-Point Studio Biomedical Lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e1b4b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5f5, 2.15);
    keyLight.position.set(4.2, 5.5, 5.2);
    scene.add(keyLight);

    const cyanRimLight = new THREE.DirectionalLight(0x38bdf8, 1.85);
    cyanRimLight.position.set(-5.2, 3.4, -3.6);
    scene.add(cyanRimLight);

    const warmFillLight = new THREE.DirectionalLight(0xfb7185, 0.85);
    warmFillLight.position.set(1.5, -4.2, 3.2);
    scene.add(warmFillLight);

    const rig: CardiacSceneRig = buildCardiacSceneRig();
    scene.add(rig.rootGroup);

    // Resize Observer keeping 3D viewport & compact ECG canvas razor sharp
    let stageWidth = Math.max(280, stageEl.clientWidth);
    let stageHeight = Math.max(260, stageEl.clientHeight);

    const handleResize = () => {
      const rect = stageEl.getBoundingClientRect();
      stageWidth = Math.max(260, Math.floor(rect.width));
      stageHeight = Math.max(240, Math.floor(rect.height));
      renderer.setSize(stageWidth, stageHeight, false);
      camera.aspect = stageWidth / stageHeight;
      camera.updateProjectionMatrix();
    };
    handleResize();

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(stageEl);

    // Pointer Drag Orbit + 3D Raycast Hotspot Inspection
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      orbitRef.current.isDragging = true;
      orbitRef.current.dragStartX = e.clientX;
      orbitRef.current.dragStartY = e.clientY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.movedPx = 0;
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!orbitRef.current.isDragging) return;
      const dx = e.clientX - orbitRef.current.lastX;
      const dy = e.clientY - orbitRef.current.lastY;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      orbitRef.current.movedPx += Math.hypot(dx, dy);

      orbitRef.current.targetTheta -= dx * 0.0085;
      orbitRef.current.targetPhi = Math.max(
        0.55,
        Math.min(2.35, orbitRef.current.targetPhi - dy * 0.0075)
      );
      orbitRef.current.userInteracted = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (orbitRef.current.isDragging) {
        orbitRef.current.isDragging = false;
        try {
          renderer.domElement.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore if capture already released
        }
      }

      // Short tap/click -> Raycast 3D Anatomy Hotspots
      if (orbitRef.current.movedPx < 6 && uiStateSyncRef.current.showHotspots) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(rig.hotspotHitTargets, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData?.hotspotId) {
            obj = obj.parent;
          }
          const hitId = obj?.userData?.hotspotId as AnatomyHotspotId | undefined;
          if (hitId) {
            setSelectedHotspot(hitId);
            const view = HOTSPOT_CAMERA_ANGLES[hitId];
            orbitRef.current.targetTheta = view.theta;
            orbitRef.current.targetPhi = view.phi;
            orbitRef.current.desiredTargetY = view.targetY;
            orbitRef.current.desiredRadiusScale = 0.88;
            orbitRef.current.userInteracted = true;
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    // Compact Synchronized Lead-II ECG Strip Buffer (3.6 seconds sweep locked to 3D heart clock)
    const ECG_COLS = 220;
    const ECG_SWEEP_SEC = 3.6;
    const ECG_EPOCH_SEC = 120.0;
    const ecgBuffer = new Float32Array(ECG_COLS);
    let ecgHead = Math.floor(ECG_COLS * 0.78);
    let ecgLastRhythm: CardiacRhythmId = simRef.current.rhythm;

    const prefillEcgBuffer = (simTime: number, rhythm: CardiacRhythmId, hr: number) => {
      for (let i = 0; i < ECG_COLS; i++) {
        const t =
          ECG_EPOCH_SEC +
          simTime -
          ECG_SWEEP_SEC +
          (i / ECG_COLS) * ECG_SWEEP_SEC;
        ecgBuffer[i] = evaluateCardiacCycle(t, rhythm, hr, 0).ecgMv;
      }
      ecgHead = Math.floor(ECG_COLS * 0.84);
    };
    prefillEcgBuffer(0, simRef.current.rhythm, simRef.current.hemodynamics.heartRateBpm);

    const drawSyncedEcg = (
      rhythm: CardiacRhythmId,
      shockArc: number
    ) => {
      const ecgCanvas = ecgCanvasRef.current;
      if (!ecgCanvas) return;
      const ctx = ecgCanvas.getContext('2d');
      if (!ctx) return;

      const cssW = Math.max(180, Math.floor(ecgCanvas.clientWidth || 240));
      const cssH = Math.max(52, Math.floor(ecgCanvas.clientHeight || 60));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (ecgCanvas.width !== Math.floor(cssW * dpr) || ecgCanvas.height !== Math.floor(cssH * dpr)) {
        ecgCanvas.width = Math.floor(cssW * dpr);
        ecgCanvas.height = Math.floor(cssH * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      ctx.fillStyle = 'rgba(5, 13, 25, 0.92)';
      ctx.fillRect(0, 0, cssW, cssH);

      // Subtle millimeter calibration grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < cssW; x += 16) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, cssH);
      }
      for (let y = 0; y < cssH; y += 16) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(cssW, y + 0.5);
      }
      ctx.stroke();

      const strokeColor =
        shockArc > 0.25
          ? '#67E8F9'
          : rhythm === 'V_FIB' || rhythm === 'V_TACH'
            ? '#FB7185'
            : rhythm === 'SEPTIC_SHOCK'
              ? '#FBBF24'
              : rhythm === 'BRADYCARDIA'
                ? '#38BDF8'
                : '#10B981';

      const baseY = cssH * 0.68;
      const ampScale = cssH * 0.36;
      const gapCols = 14;

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.9;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let penDown = false;

      for (let c = 0; c < ECG_COLS; c++) {
        const distAhead = (c - ecgHead + ECG_COLS) % ECG_COLS;
        if (distAhead > 0 && distAhead < gapCols) {
          penDown = false;
          continue;
        }
        const x = (c / (ECG_COLS - 1)) * cssW;
        const y = Math.max(4, Math.min(cssH - 4, baseY - ecgBuffer[c] * ampScale));
        if (!penDown) {
          ctx.moveTo(x, y);
          penDown = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      // Glowing leading cursor dot synced to exact heartbeat phase
      const hx = (ecgHead / (ECG_COLS - 1)) * cssW;
      const hy = Math.max(4, Math.min(cssH - 4, baseY - ecgBuffer[ecgHead] * ampScale));
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(hx, hy, 3.1, 0, Math.PI * 2);
      ctx.fill();
    };

    let rafId = 0;
    let lastMs = 0;
    let lastUiSyncMs = performance.now();
    let lastReportedPhase: CardiacPhaseName = 'DIASTOLE';
    let ecgColAccumulator = 0;
    let isDocHidden = typeof document !== 'undefined' ? document.hidden : false;
    let isStageVisible = true;
    const reducedMotionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = reducedMotionQuery?.matches ?? false;
    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      reducedMotion = ev.matches;
    };
    reducedMotionQuery?.addEventListener?.('change', onReducedMotionChange);

    const fpsTracker = createFpsTelemetryTracker(500);

    const setFpsPillText = (text: string) => {
      if (fpsPillRef.current && fpsPillRef.current.textContent !== text) {
        fpsPillRef.current.textContent = text;
      }
    };

    const renderSingleFrame = (nowMs: number, advanceClock: boolean) => {
      const dtSec = !advanceClock || lastMs === 0
        ? 0
        : Math.min((nowMs - lastMs) / 1000, 0.05);
      lastMs = nowMs;

      const prevState = simRef.current;
      const nextState =
        dtSec > 0 ? advanceCardiacSimulation(prevState, dtSec) : prevState;
      simRef.current = nextState;

      // Play ready chime exactly once when defibrillator reaches 200J READY
      if (
        prevState.defib.state === 'CHARGING' &&
        nextState.defib.state === 'READY_200J'
      ) {
        playDefibReadyChime();
      }

      // Sync React HUD at ~15Hz during active transitions (charging / shock arc / ROSC recovery)
      const isActiveTransition =
        nextState.defib.state !== 'STANDBY' ||
        (nextState.defib.roscActive && nextState.defib.roscProgress < 1);
      if (
        (isActiveTransition && nowMs - lastUiSyncMs > 65) ||
        prevState.defib.state !== nextState.defib.state
      ) {
        lastUiSyncMs = nowMs;
        setSimState(nextState);
      }

      // Evaluate phase-locked cardiac cycle at exact simulation clock
      const cycle = evaluateCardiacCycle(
        ECG_EPOCH_SEC + nextState.simTimeSec,
        nextState.rhythm,
        nextState.hemodynamics.heartRateBpm,
        nextState.defib.shockArcIntensity
      );

      if (cycle.phaseName !== lastReportedPhase) {
        lastReportedPhase = cycle.phaseName;
        setLivePhaseName(cycle.phaseName);
      }

      // Advance synced ECG strip columns
      if (ecgLastRhythm !== nextState.rhythm) {
        ecgLastRhythm = nextState.rhythm;
        prefillEcgBuffer(
          nextState.simTimeSec,
          nextState.rhythm,
          nextState.hemodynamics.heartRateBpm
        );
      } else if (dtSec > 0) {
        ecgColAccumulator += (dtSec / ECG_SWEEP_SEC) * ECG_COLS;
        const steps = Math.floor(ecgColAccumulator);
        if (steps > 0) {
          ecgColAccumulator -= steps;
          for (let s = 1; s <= steps; s++) {
            const sampleT =
              ECG_EPOCH_SEC +
              nextState.simTimeSec -
              (steps - s) * (dtSec / steps);
            const sCycle = evaluateCardiacCycle(
              sampleT,
              nextState.rhythm,
              nextState.hemodynamics.heartRateBpm,
              nextState.defib.shockArcIntensity
            );
            ecgHead = (ecgHead + 1) % ECG_COLS;
            ecgBuffer[ecgHead] = sCycle.ecgMv;
          }
        }
      }
      drawSyncedEcg(nextState.rhythm, nextState.defib.shockArcIntensity);

      // Update 3D Anatomical Heart Rig
      const ui = uiStateSyncRef.current;
      rig.updateFrame({
        cycle,
        rhythm: nextState.rhythm,
        defibState: nextState.defib.state,
        chargeProgress: nextState.defib.chargeProgress,
        shockArcIntensity: nextState.defib.shockArcIntensity,
        perfusionNorm: nextState.hemodynamics.perfusionNorm,
        xrayMode: ui.xrayMode,
        showHotspots: ui.showHotspots,
        selectedHotspot: ui.selectedHotspot,
        roscActive: nextState.defib.roscActive,
        timeSec: nextState.simTimeSec,
      });

      // Frame-rate-independent smooth damped camera orbit (60Hz / 120Hz consistent)
      const orb = orbitRef.current;
      const damp = computeDampFactor(5.2, Math.max(dtSec, 1 / 120));
      const idleSway =
        orb.userInteracted || reducedMotion
          ? 0
          : Math.sin(nextState.simTimeSec * 0.42) * 0.14;
      orb.theta += (orb.targetTheta + idleSway - orb.theta) * damp;
      orb.phi += (orb.targetPhi - orb.phi) * damp;
      orb.targetY += (orb.desiredTargetY - orb.targetY) * damp;
      orb.radiusScale += (orb.desiredRadiusScale - orb.radiusScale) * damp;

      const aspect = stageWidth / Math.max(1, stageHeight);
      const baseRadius = aspect < 1.35 ? 6.85 : 5.95;
      const radius = baseRadius * orb.radiusScale;

      camera.position.set(
        radius * Math.sin(orb.phi) * Math.sin(orb.theta),
        orb.targetY + radius * Math.cos(orb.phi),
        radius * Math.sin(orb.phi) * Math.cos(orb.theta)
      );
      camera.lookAt(0, orb.targetY, 0);

      renderer.render(scene, camera);

      if (advanceClock) {
        const sample = fpsTracker.sample(nowMs);
        if (sample) {
          setFpsPillText(sample.label);
        }
      }
    };

    const animate = (nowMs: number) => {
      if (!shouldRunRafLoop(isDocHidden, isStageVisible, pausedRef.current)) {
        rafId = 0;
        return;
      }
      renderSingleFrame(nowMs, true);
      rafId = requestAnimationFrame(animate);
    };

    const syncLoopState = () => {
      if (shouldRunRafLoop(isDocHidden, isStageVisible, pausedRef.current)) {
        if (!rafId) {
          // Reset frame clock & FPS window on resume to avoid delta spikes
          lastMs = 0;
          fpsTracker.reset();
          rafId = requestAnimationFrame(animate);
        }
      } else {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        lastMs = 0;
        fpsTracker.reset();
        setFpsPillText(formatFpsTelemetry(0, 0, true));
      }
    };

    syncLoopRef.current = syncLoopState;

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      syncLoopState();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isStageVisible = entries[0]?.isIntersecting ?? true;
              syncLoopState();
            },
            { threshold: 0.05 }
          )
        : null;
    intersectionObserver?.observe(stageEl);

    // Paint frame 0 synchronously so first load never shows a blank canvas
    renderSingleFrame(performance.now(), false);
    syncLoopState();

    return () => {
      syncLoopRef.current = null;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      intersectionObserver?.disconnect();
      reducedMotionQuery?.removeEventListener?.('change', onReducedMotionChange);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      stopChargeTone();
      rig.dispose();
      studioEnv.dispose();
      renderer.dispose();
    };
  }, [playDefibReadyChime, stopChargeTone]);

  const { rhythm, hemodynamics: hemo, defib, eventLog, pushedDrugs } = simState;
  const baseline = RHYTHM_BASELINES[rhythm];
  const isCodeBlue = baseline.isCodeBlue;
  const activeHotspotMeta = selectedHotspot
    ? ANATOMY_HOTSPOTS.find((h) => h.id === selectedHotspot) ?? null
    : null;

  const getHotspotLiveMetric = (id: AnatomyHotspotId): string => {
    switch (id) {
      case 'left_ventricle':
        return `EF ${hemo.ejectionFractionPct}% • CO ${hemo.cardiacOutputLMin.toFixed(1)} L/min`;
      case 'aortic_arch':
        return `BP ${hemo.systolicBp}/${hemo.diastolicBp} • MAP ${hemo.mapMmHg} mmHg`;
      case 'sa_node':
        return `${hemo.heartRateBpm} BPM • ${PHASE_LABELS[livePhaseName]}`;
      case 'coronary_lad':
        return `Perfusion ${Math.round(hemo.perfusionNorm * 100)}% • SpO2 ${hemo.spo2Percent}%`;
    }
  };

  const cardSurface = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';

  const dockSubCard = darkMode
    ? 'bg-[#0D1627] border-slate-800'
    : 'bg-slate-50/90 border-slate-200';

  return (
    <section
      aria-label="Live 3D Beating Anatomical Heart Digital Twin & Code-Blue Biphasic Defibrillator"
      data-testid="cardiac-twin-section"
      className={`rounded-xl border shadow-xs overflow-hidden transition-colors ${
        isCodeBlue
          ? 'border-[#E11D48] ring-1 ring-[#E11D48]/40 ' +
            (darkMode ? 'bg-[#111B2E] text-slate-100' : 'bg-white text-[#0F172A]')
          : cardSurface
      }`}
    >
      {/* Top Clinical Workstation Stage Header */}
      <div
        className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
          isCodeBlue
            ? darkMode
              ? 'bg-rose-950/80 border-rose-800'
              : 'bg-[#FFF1F2] border-[#FECDD3]'
            : darkMode
              ? 'bg-[#0D1627] border-slate-800'
              : 'bg-slate-50/80 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div
            className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
              isCodeBlue
                ? 'bg-[#E11D48] text-white'
                : 'bg-[#0369A1] text-white'
            }`}
          >
            <HeartPulseIcon className="w-4 h-4" />
          </div>
          <h2 className="text-[13px] font-bold tracking-tight truncate">
            3D Cardiac Twin
          </h2>
          <span
            data-testid="cardiac-rhythm-status-badge"
            className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
              isCodeBlue
                ? 'bg-[#E11D48] text-white animate-pulse'
                : defib.roscActive
                  ? 'bg-[#059669] text-white'
                  : rhythm === 'SEPTIC_SHOCK'
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    : rhythm === 'BRADYCARDIA'
                      ? 'bg-sky-500/20 text-[#0369A1] dark:text-sky-300'
                      : 'bg-emerald-500/15 text-[#059669] dark:text-emerald-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isCodeBlue
                  ? 'bg-white'
                  : defib.roscActive
                    ? 'bg-emerald-200'
                    : 'bg-current'
              }`}
            />
            {isCodeBlue
              ? `CODE BLUE • ${baseline.shortLabel}`
              : defib.roscActive
                ? 'ROSC RESTORED • NSR'
                : baseline.label}
          </span>
          <span
            data-testid="cardiac-fps-pill"
            aria-live="off"
            className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold tabular-nums px-2 py-0.5 rounded-full border ${
              darkMode
                ? 'border-slate-700/80 bg-slate-900/90 text-cyan-300'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPaused ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
            />
            <span ref={fpsPillRef}>60 FPS · 16.7ms</span>
          </span>
        </div>

        {/* 3D Interactive Mode & Camera Controls */}
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            data-testid="toggle-3d-play-pause"
            onClick={handleTogglePause}
            aria-label={isPaused ? 'Resume 3D Cardiac Twin' : 'Pause 3D Cardiac Twin'}
            title={isPaused ? 'Resume (Space)' : 'Pause (Space)'}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[10.5px] font-semibold border transition-colors cursor-pointer ${
              isPaused
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-600 dark:text-amber-300'
                : darkMode
                  ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isPaused ? (
              <PlayIcon className="w-3.5 h-3.5" />
            ) : (
              <PauseIcon className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">{isPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            data-testid="toggle-conduction-xray"
            onClick={() => setXrayMode((v) => !v)}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[10.5px] font-semibold border transition-colors cursor-pointer ${
              xrayMode
                ? 'bg-[#0891B2] border-[#06B6D4] text-white shadow-xs'
                : darkMode
                  ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ScanXrayIcon className="w-3.5 h-3.5" />
            <span>CONDUCTION X-RAY</span>
          </button>

          <button
            type="button"
            data-testid="toggle-anatomy-hotspots"
            onClick={handleToggleHotspots}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[10.5px] font-semibold border transition-colors cursor-pointer ${
              showHotspots
                ? 'bg-[#0369A1] border-[#0284C7] text-white'
                : darkMode
                  ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <CrosshairPinIcon className="w-3.5 h-3.5" />
            <span>HOTSPOTS</span>
          </button>

          <button
            type="button"
            data-testid="toggle-defib-audio"
            onClick={() => setAudioEnabled((a) => !a)}
            aria-label={audioEnabled ? 'Mute defibrillator audio' : 'Unmute defibrillator audio'}
            title={audioEnabled ? 'Defib Audio On' : 'Defib Audio Muted'}
            className={`inline-flex items-center justify-center p-1 sm:p-1.5 rounded-lg border transition-colors cursor-pointer ${
              darkMode
                ? 'border-slate-700 bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {audioEnabled ? (
              <VolumeOnIcon className="w-3.5 h-3.5 text-[#0369A1] dark:text-sky-400" />
            ) : (
              <VolumeOffIcon className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            data-testid="reset-3d-camera-btn"
            onClick={() => applyCameraPreset('anterior')}
            title="Reset 3D Camera"
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[10.5px] font-medium border transition-colors cursor-pointer ${
              darkMode
                ? 'border-slate-700 bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <RefreshIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* Zero-Overlap Clinical Emergency Code-Blue or ROSC Confirmation Ribbon */}
      {isCodeBlue && (
        <div
          role="alert"
          data-testid="code-blue-alarm-banner"
          className="px-3.5 py-1.5 bg-[#E11D48] text-white flex items-center justify-between gap-2 text-[11px] font-bold tracking-wide"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangleIcon className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {defib.state === 'READY_200J'
                ? 'DEFIBRILLATOR ARMED 200J — STAND CLEAR & DELIVER SHOCK!'
                : `CODE BLUE: ${baseline.label.toUpperCase()} — CHARGE 200J BIPHASIC`}
            </span>
          </div>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/25 shrink-0">
            {defib.state === 'READY_200J' ? '200J READY' : 'ARREST'}
          </span>
        </div>
      )}

      {!isCodeBlue && defib.roscActive && defib.roscBannerText && (
        <div
          role="status"
          data-testid="rosc-confirmation-banner"
          className="px-3.5 py-1.5 bg-[#059669] text-white flex items-center justify-between gap-2 text-[11px] font-bold tracking-wide"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckIcon className="w-4 h-4 shrink-0" />
            <span className="truncate">{defib.roscBannerText}</span>
          </div>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-black/20 shrink-0">
            ROSC {Math.round(defib.roscProgress * 100)}%
          </span>
        </div>
      )}

      {/* Primary 60fps 3D Sculptural Heart Viewport (Dark Obsidian Clinical Stage) */}
      <div className="relative bg-[#060F1D] overflow-hidden">

        {/* Top-Left Minimal Phase & Mode Telemetry Chip */}
        <div className="pointer-events-none absolute top-2.5 left-3 z-10 hidden sm:flex flex-col gap-1">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-950/75 border border-slate-700/80 font-mono text-[10px] text-sky-300 backdrop-blur-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            <span>{xrayMode ? 'CONDUCTION X-RAY' : 'BIOMEDICAL PBR 3D'}</span>
          </div>
          <div
            data-testid="cardiac-cycle-phase-badge"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-950/75 border border-slate-800 font-mono text-[10px] text-slate-300"
          >
            <span className="text-slate-400">PHASE</span>
            <span
              className={
                isCodeBlue
                  ? 'text-rose-400 font-bold'
                  : livePhaseName === 'QRS_SYSTOLE'
                    ? 'text-cyan-300 font-bold'
                    : 'text-emerald-300 font-semibold'
              }
            >
              {PHASE_LABELS[livePhaseName]}
            </span>
          </div>
        </div>

        {/* Top-Right Compact Camera View Presets & Active Patient Context */}
        <div className="absolute top-2.5 right-3 z-10 flex items-center gap-1">
          <button
            type="button"
            onClick={() => applyCameraPreset('anterior')}
            className="px-2 py-0.5 rounded bg-slate-950/75 border border-slate-700/80 font-mono text-[10px] text-slate-200 hover:border-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
          >
            Anterior
          </button>
          <button
            type="button"
            onClick={() => applyCameraPreset('aortic')}
            className="px-2 py-0.5 rounded bg-slate-950/75 border border-slate-700/80 font-mono text-[10px] text-slate-200 hover:border-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
          >
            Aortic
          </button>
          <button
            type="button"
            onClick={() => applyCameraPreset('lateral')}
            className="hidden sm:inline-block px-2 py-0.5 rounded bg-slate-950/75 border border-slate-700/80 font-mono text-[10px] text-slate-200 hover:border-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
          >
            Lateral
          </button>
        </div>

        {/* 3D WebGL Canvas Mount */}
        <div
          ref={stageRef}
          className="w-full h-[278px] sm:h-[346px] relative select-none"
        >
          {webglUnavailable && (
            <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs font-mono">
              WebGL context unavailable — telemetry engine active below.
            </div>
          )}
        </div>

        {/* Synced Lead-II ECG Strip HUD (Floating bottom-left on Desktop, crisp docked strip on Mobile) */}
        <div className="sm:absolute sm:bottom-3 sm:left-3 z-10 sm:w-[252px] w-full sm:rounded-lg border-t sm:border border-slate-700/85 bg-[#050D19]/92 shadow-md overflow-hidden backdrop-blur-xs">
          <div className="px-2.5 sm:px-2 py-1 border-b border-slate-800/90 flex items-center justify-between font-mono text-[9.5px]">
            <span
              className={
                isCodeBlue
                  ? 'text-rose-400 font-bold'
                  : 'text-emerald-400 font-semibold'
              }
            >
              SYNCED LEAD-II ECG
            </span>
            <span className="text-slate-400">
              {hemo.heartRateBpm > 0 ? `${hemo.heartRateBpm} BPM` : 'NO PULSE'}
            </span>
          </div>
          <canvas
            ref={ecgCanvasRef}
            data-testid="cardiac-twin-ecg-canvas"
            className="block w-full h-[54px] sm:h-[58px]"
          />
        </div>

        {/* Bottom-Right Subtle Legend OR Active 3D Anatomy Hotspot Inspector Card */}
        {activeHotspotMeta ? (
          <div
            data-testid="anatomy-hotspot-card"
            className="absolute bottom-3 right-3 z-20 w-[250px] max-w-[calc(100%-24px)] rounded-lg border border-sky-400/60 bg-slate-950/92 p-2.5 text-slate-100 shadow-lg backdrop-blur-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-[9.5px] font-semibold text-sky-400">
                  {activeHotspotMeta.code}
                </div>
                <div className="text-xs font-bold leading-snug text-white">
                  {activeHotspotMeta.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHotspot(null)}
                aria-label="Close anatomy card"
                className="p-0.5 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-slate-300">
              {activeHotspotMeta.role}
            </p>
            <div className="mt-1.5 pt-1.5 border-t border-slate-800 flex items-center justify-between font-mono text-[10px]">
              <span className="text-slate-400">LIVE</span>
              <span className="text-cyan-300 font-bold">
                {getHotspotLiveMetric(activeHotspotMeta.id)}
              </span>
            </div>
          </div>
        ) : (
          <div className="pointer-events-none hidden md:flex absolute bottom-3 right-3 z-10 flex-col items-end gap-1 font-mono text-[9.5px] text-slate-300/90">
            <div className="px-2 py-0.5 rounded bg-slate-950/70 border border-slate-800/90 flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                SA Node
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                Purkinje
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                LAD
              </span>
            </div>
            <span className="text-[9px] text-slate-400 pr-0.5">
              Drag 360° to orbit • Twin synced to {patient.bed} ({patient.mrn})
            </span>
          </div>
        )}
      </div>

      {/* Interactive Anatomy Hotspot Quick Selector Bar (visible when ANATOMY HOTSPOTS is toggled on) */}
      {showHotspots && (
        <div
          data-testid="anatomy-hotspot-bar"
          className={`px-3.5 py-2 border-t flex flex-wrap items-center gap-1.5 text-[11px] ${
            darkMode
              ? 'bg-[#0A1322] border-slate-800'
              : 'bg-sky-50/70 border-sky-100'
          }`}
        >
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-400 mr-1">
            Inspect 3D Region:
          </span>
          {ANATOMY_HOTSPOTS.map((spot) => {
            const active = selectedHotspot === spot.id;
            return (
              <button
                key={spot.id}
                type="button"
                data-testid={`hotspot-btn-${spot.id}`}
                onClick={() => focusAnatomyHotspot(spot.id)}
                className={`px-2 py-0.5 rounded-md font-semibold text-[11px] border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0369A1] border-[#0369A1] text-white'
                    : darkMode
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-500'
                      : 'border-sky-200 bg-white text-slate-700 hover:border-[#0369A1]'
                }`}
              >
                {spot.name.split(' (')[0]}
              </button>
            );
          })}
        </div>
      )}

      {/* Live 6-Metric Hemodynamic Telemetry Strip */}
      <div className="px-3.5 py-2.5 bg-[#081322] border-t border-slate-800 grid grid-cols-3 sm:grid-cols-6 gap-2">
        <div className="rounded-lg bg-[#050C17] border border-slate-800/90 px-2.5 py-1.5">
          <div className="font-mono text-[9.5px] font-semibold text-emerald-400">
            HR (bpm)
          </div>
          <div
            data-testid="twin-metric-hr"
            className={`font-mono text-lg font-bold leading-tight ${
              isCodeBlue || hemo.heartRateBpm < 45 || hemo.heartRateBpm > 125
                ? 'text-rose-400'
                : 'text-emerald-400'
            }`}
          >
            {hemo.heartRateBpm}
          </div>
        </div>

        <div className="rounded-lg bg-[#050C17] border border-slate-800/90 px-2.5 py-1.5">
          <div className="font-mono text-[9.5px] font-semibold text-amber-400">
            BP (MAP)
          </div>
          <div
            data-testid="twin-metric-bp"
            className={`font-mono text-sm sm:text-base font-bold leading-tight mt-0.5 ${
              hemo.mapMmHg < 65 ? 'text-rose-400' : 'text-amber-300'
            }`}
          >
            {hemo.systolicBp}/{hemo.diastolicBp}{' '}
            <span className="text-[11px] opacity-85">({hemo.mapMmHg})</span>
          </div>
        </div>

        <div className="rounded-lg bg-[#050C17] border border-slate-800/90 px-2.5 py-1.5">
          <div className="font-mono text-[9.5px] font-semibold text-sky-400">
            SpO2
          </div>
          <div
            data-testid="twin-metric-spo2"
            className={`font-mono text-lg font-bold leading-tight ${
              hemo.spo2Percent < 92 ? 'text-rose-400' : 'text-sky-400'
            }`}
          >
            {hemo.spo2Percent}%
          </div>
        </div>

        <div className="rounded-lg bg-[#050C17] border border-slate-800/90 px-2.5 py-1.5">
          <div className="font-mono text-[9.5px] font-semibold text-rose-300">
            EF %
          </div>
          <div
            data-testid="twin-metric-ef"
            className={`font-mono text-lg font-bold leading-tight ${
              hemo.ejectionFractionPct < 40 ? 'text-rose-400' : 'text-rose-200'
            }`}
          >
            {hemo.ejectionFractionPct}%
          </div>
        </div>

        <div className="rounded-lg bg-[#050C17] border border-slate-800/90 px-2.5 py-1.5">
          <div className="font-mono text-[9.5px] font-semibold text-cyan-400">
            CO L/min
          </div>
          <div
            data-testid="twin-metric-co"
            className={`font-mono text-lg font-bold leading-tight ${
              hemo.cardiacOutputLMin < 3.0 ? 'text-rose-400' : 'text-cyan-300'
            }`}
          >
            {hemo.cardiacOutputLMin.toFixed(1)}
          </div>
        </div>

        <div className="rounded-lg bg-[#050C17] border border-slate-800/90 px-2.5 py-1.5">
          <div className="font-mono text-[9.5px] font-semibold text-slate-400">
            NEWS2
          </div>
          <div
            data-testid="twin-metric-news2"
            className={`font-mono text-lg font-bold leading-tight ${
              hemo.news2Score >= 7
                ? 'text-rose-400'
                : hemo.news2Score >= 5
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {hemo.news2Score}
          </div>
        </div>
      </div>

      {/* Code-Blue Control Dock: Rhythm Triggers + 200J Biphasic Defib + IV ACLS Drugs */}
      <div className="p-3.5 flex flex-col gap-3">
        {/* Row 1: 5 Clinical Rhythm Trigger Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-0.5">
            Rhythm:
          </span>
          {RHYTHM_BUTTONS.map((btn) => {
            const active = rhythm === btn.id;
            const isVfib = btn.id === 'V_FIB';
            const isVtach = btn.id === 'V_TACH';
            return (
              <button
                key={btn.id}
                type="button"
                data-testid={`rhythm-btn-${btn.id}`}
                onClick={() => handleTriggerRhythm(btn.id)}
                className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? isVfib || isVtach
                      ? 'bg-[#E11D48] border-[#E11D48] text-white shadow-xs'
                      : btn.id === 'SEPTIC_SHOCK'
                        ? 'bg-[#D97706] border-[#D97706] text-white'
                        : 'bg-[#0369A1] border-[#0369A1] text-white'
                    : isVfib
                      ? darkMode
                        ? 'border-rose-600/80 bg-rose-950/50 text-rose-300 hover:bg-rose-900/70'
                        : 'border-rose-300 bg-rose-50 text-[#BE123C] hover:bg-rose-100'
                      : darkMode
                        ? 'border-slate-700 bg-slate-900/80 text-slate-200 hover:bg-slate-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        {/* Row 2: Biphasic 200J Defibrillator Console + 1-Click IV ACLS Push Deck */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Biphasic Defibrillator Bar */}
          <div
            className={`lg:col-span-6 rounded-lg border p-3 flex flex-col justify-between gap-2.5 ${
              defib.state === 'READY_200J'
                ? darkMode
                  ? 'bg-amber-950/40 border-amber-500/80'
                  : 'bg-[#FFFBEB] border-amber-400'
                : dockSubCard
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <BoltIcon className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
                <span className="text-xs font-bold tracking-tight">
                  Biphasic Defibrillator (200J)
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px]">
                <span
                  data-testid="defib-state-label"
                  className={`font-bold px-1.5 py-0.5 rounded ${
                    defib.state === 'READY_200J'
                      ? 'bg-amber-500 text-slate-950'
                      : defib.state === 'CHARGING'
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        : defib.state === 'SHOCK_DELIVERED'
                          ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {defib.state === 'READY_200J'
                    ? 'READY 200J'
                    : defib.state === 'CHARGING'
                      ? `CHARGING ${defib.currentJoules}J`
                      : defib.state === 'SHOCK_DELIVERED'
                        ? 'DISCHARGED'
                        : 'STANDBY'}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Shocks: {defib.shockCount}
                </span>
              </div>
            </div>

            {/* Capacitor Charge Progress Bar */}
            <div className="space-y-1">
              <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  data-testid="defib-charge-bar"
                  className={`h-full transition-all duration-75 ${
                    defib.state === 'READY_200J'
                      ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500'
                      : 'bg-gradient-to-r from-sky-500 to-amber-400'
                  }`}
                  style={{
                    width: `${Math.round(
                      (defib.currentJoules / DEFIB_TARGET_JOULES) * 100
                    )}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <span>0J</span>
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {defib.currentJoules}J / {DEFIB_TARGET_JOULES}J
                </span>
                <span>200J BIPHASIC</span>
              </div>
            </div>

            {/* Primary Charge / Shock CTA Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="defib-charge-btn"
                onClick={handleChargeDefib}
                disabled={
                  defib.state === 'CHARGING' || defib.state === 'READY_200J'
                }
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  defib.state === 'CHARGING'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#0369A1] hover:bg-[#0284C7] text-white'
                }`}
              >
                <BoltIcon className="w-3.5 h-3.5" />
                <span>
                  {defib.state === 'CHARGING'
                    ? `CHARGING ${defib.currentJoules}J`
                    : defib.state === 'READY_200J'
                      ? 'CHARGED 200J'
                      : 'CHARGE 200J'}
                </span>
              </button>

              <button
                type="button"
                data-testid="defib-shock-btn"
                onClick={handleDeliverShock}
                disabled={defib.state !== 'READY_200J'}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  defib.state === 'READY_200J'
                    ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white shadow-md ring-2 ring-amber-400/80 animate-pulse'
                    : darkMode
                      ? 'bg-slate-800 text-slate-400 border border-slate-700'
                      : 'bg-slate-200 text-slate-500'
                }`}
              >
                <BoltIcon className="w-3.5 h-3.5" />
                <span>SHOCK 200J (CLEAR!)</span>
              </button>
            </div>
          </div>

          {/* 1-Click IV ACLS Drug Bolus Console */}
          <div className={`lg:col-span-6 rounded-lg border p-3 flex flex-col justify-between gap-2 ${dockSubCard}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <SyringeIcon className="w-4 h-4 text-[#059669] dark:text-emerald-400" />
                <span className="text-xs font-bold tracking-tight">
                  1-Click IV ACLS Drug Boluses
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                IV PUSH / INFUSION
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {ACLS_DRUG_BUTTONS.map((drug) => {
                const wasPushed = pushedDrugs.includes(drug.id);
                const spec = ACLS_DRUG_CATALOG[drug.id];
                return (
                  <button
                    key={drug.id}
                    type="button"
                    data-testid={`acls-drug-${drug.id}`}
                    title={`${spec.name} ${spec.doseLabel} — ${spec.primaryIndication}`}
                    onClick={() => handlePushAclsDrug(drug.id)}
                    className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      wasPushed
                        ? darkMode
                          ? 'bg-emerald-950/60 border-emerald-600/80 text-emerald-100'
                          : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
                        : darkMode
                          ? 'bg-slate-900/90 border-slate-700 text-slate-100 hover:border-sky-500'
                          : 'bg-white border-slate-200 text-slate-800 hover:border-[#0369A1]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">
                        {drug.shortLabel}
                      </span>
                      {wasPushed && (
                        <CheckIcon className="w-3 h-3 text-[#059669] dark:text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <div className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {drug.tag}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 3: Compact Live ACLS Event & ROSC Audit Trail */}
        <div
          data-testid="acls-audit-trail"
          className={`rounded-lg border px-3 py-2 flex flex-col gap-1 ${dockSubCard}`}
        >
          <div className="flex items-center justify-between font-mono text-[10px]">
            <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              ACLS Code &amp; Hemodynamic Audit Log
            </span>
            {defib.roscActive && (
              <span className="text-[#059669] dark:text-emerald-400 font-bold">
                ROSC Recovery {Math.round(defib.roscProgress * 100)}%
              </span>
            )}
          </div>
          {eventLog.slice(0, 2).map((evt) => (
            <div
              key={evt.id}
              className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px] leading-snug"
            >
              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                [{formatSimTimestamp(evt.timeSec)}]
              </span>
              <span
                className={`font-semibold ${
                  evt.category === 'rosc'
                    ? 'text-[#059669] dark:text-emerald-300'
                    : evt.category === 'rhythm' && evt.title.includes('CODE BLUE')
                      ? 'text-[#E11D48] dark:text-rose-300'
                      : evt.category === 'warning'
                        ? 'text-[#D97706] dark:text-amber-300'
                        : 'text-[#0369A1] dark:text-sky-300'
                }`}
              >
                {evt.title}
              </span>
              <span className="text-slate-500 dark:text-slate-400 text-[10.5px] truncate">
                — {evt.detail}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default CardiacTwin3D;
