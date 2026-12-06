import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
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
  type DefibState,
} from '../engines/cardiacCodeBlueEngine';
import {
  CARDIAC_TOUR_STOPS,
  advanceGuidedTour,
  createInitialGuidedTourState,
  evaluateGuidedTourCamera,
  selectGuidedTourStop,
  stopGuidedTour,
  toggleGuidedTour,
  type GuidedTourState,
} from '../engines/cardiacGuidedTour';
import {
  CLINICAL_ACTIVITY_PHASES,
  CLINICAL_ACTIVITY_PHASE_ORDER,
  advanceClinicalDirector,
  createInitialClinicalDirectorState,
  evaluateClinicalChoreography,
  selectClinicalPhase,
  toggleClinicalAutoCycle,
  type ClinicalActivityPhaseId,
  type ClinicalDirectorState,
} from '../engines/clinicalActivityDirector';
import type { PatientRecord } from '../engines/types';
import { computeDampFactor, shouldRunRafLoop } from '../engines/studioMotion';
import { ExtendedProceduralAudioFoley } from '../graphics/aetherAnechoicFoley';
import { ClientPerfTelemetryGuard } from '../graphics/clientPerfTelemetryGuard';
import {
  NonBlockingFenceQueue,
  SurgicalDualPmremController,
  detectRenderTier,
  inspectAndPublishCardiacStageMetrics,
  type SurgicalLightingPreset,
} from '../graphics/cardiacPbrAndIbl';
import {
  buildLivingCardiacCareActors,
  type LivingCardiacCareRig,
} from '../graphics/livingCardiacCareActors';
import { buildCardiacSceneRig, type CardiacSceneRig } from './cardiacHeartGeometry';
import {
  AlertTriangleIcon,
  BoltIcon,
  CheckIcon,
  CompassTourIcon,
  CrosshairPinIcon,
  HeartPulseIcon,
  MoonIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  ScanXrayIcon,
  SunIcon,
  SyringeIcon,
  VolumeOffIcon,
  VolumeOnIcon,
  XIcon,
} from './Icons';

export interface CardiacTwin3DProps {
  patient: PatientRecord;
  darkMode: boolean;
  onToggleLighting?: () => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onOpenDeepWorkbench?: () => void;
  resetSignal?: number;
  locale?: 'en' | 'vi';
}

type CameraPreset = 'anterior' | 'cutaway' | 'aortic' | 'lateral';

const CAMERA_PRESETS: Record<
  CameraPreset,
  { theta: number; phi: number; targetY: number; radiusScale: number }
> = {
  anterior: { theta: 0.04, phi: 1.44, targetY: 0.02, radiusScale: 1.0 },
  cutaway: { theta: 0.34, phi: 1.32, targetY: 0.14, radiusScale: 0.86 },
  aortic: { theta: -0.26, phi: 1.18, targetY: 0.42, radiusScale: 0.88 },
  lateral: { theta: 0.92, phi: 1.44, targetY: 0.12, radiusScale: 0.94 },
};

const HOTSPOT_CAMERA_ANGLES: Record<
  AnatomyHotspotId,
  { theta: number; phi: number; targetY: number; radiusScale: number }
> = {
  left_ventricle: { theta: 0.48, phi: 1.5, targetY: -0.06, radiusScale: 0.88 },
  aortic_arch: { theta: -0.18, phi: 1.18, targetY: 0.62, radiusScale: 0.88 },
  sa_node: { theta: -0.62, phi: 1.36, targetY: 0.34, radiusScale: 0.88 },
  coronary_lad: { theta: 0.16, phi: 1.46, targetY: 0.06, radiusScale: 0.86 },
};

const PHASE_LABELS_EN: Record<CardiacPhaseName, string> = {
  DIASTOLE: 'DIASTOLE FILL',
  P_WAVE_ATRIAL: 'P-WAVE ATRIAL',
  QRS_SYSTOLE: 'QRS SYSTOLE',
  T_WAVE_REPOL: 'T-WAVE REPOL',
  CHAOTIC_FIBRILLATION: 'CHAOTIC V-FIB',
};

const PHASE_LABELS_VI: Record<CardiacPhaseName, string> = {
  DIASTOLE: 'TÂM TRƯƠNG ĐỔ ĐẦY',
  P_WAVE_ATRIAL: 'SÓNG P NHĨ THU',
  QRS_SYSTOLE: 'QRS TÂM THU',
  T_WAVE_REPOL: 'SÓNG T TÁI CỰC',
  CHAOTIC_FIBRILLATION: 'RUNG THẤT HỖN LOẠN',
};

const RHYTHM_BUTTONS: Array<{
  id: CardiacRhythmId;
  en: string;
  vi: string;
}> = [
  { id: 'NSR', en: 'Sinus 72', vi: 'Nhịp xoang 72' },
  { id: 'V_FIB', en: 'Trigger V-Fib', vi: 'Kích hoạt Rung thất' },
  { id: 'V_TACH', en: 'V-Tach 188', vi: 'Nhanh thất 188' },
  { id: 'BRADYCARDIA', en: 'Brady 36', vi: 'Nhịp chậm 36' },
  { id: 'SEPTIC_SHOCK', en: 'Septic Shock', vi: 'Sốc nhiễm khuẩn' },
];

const ACLS_DRUG_BUTTONS: Array<{
  id: AclsDrugId;
  en: string;
  vi: string;
}> = [
  { id: 'EPINEPHRINE', en: 'Epinephrine 1mg', vi: 'Epinephrine 1mg' },
  { id: 'AMIODARONE', en: 'Amiodarone 300mg', vi: 'Amiodarone 300mg' },
  { id: 'ATROPINE', en: 'Atropine 1mg', vi: 'Atropine 1mg' },
  { id: 'NOREPINEPHRINE', en: 'Norepinephrine', vi: 'Norepinephrine' },
];

const HOTSPOT_SHORT_PILLS: Array<{
  id: AnatomyHotspotId;
  en: string;
  vi: string;
}> = [
  { id: 'left_ventricle', en: 'LV Chamber', vi: 'Thất trái' },
  { id: 'aortic_arch', en: 'Aortic Arch', vi: 'Quai ĐMC' },
  { id: 'sa_node', en: 'SA-AV Node', vi: 'Nút Xoang-NT' },
  { id: 'coronary_lad', en: 'LAD Artery', vi: 'ĐM Vành LAD' },
];

const RHYTHM_SHORT_VI: Record<CardiacRhythmId, string> = {
  NSR: 'Nhịp xoang 72',
  V_FIB: 'Rung thất',
  V_TACH: 'Nhanh thất 188',
  BRADYCARDIA: 'Nhịp chậm 36',
  SEPTIC_SHOCK: 'Sốc nhiễm khuẩn',
};

function translateAuditTitleVi(title: string): string {
  if (title.includes('Pulseless Ventricular Tachycardia')) {
    return 'BÁO ĐỘNG ĐỎ: Nhanh thất vô mạch (188 chu kỳ/phút)';
  }
  if (title.includes('Ventricular Fibrillation')) {
    return 'BÁO ĐỘNG ĐỎ: Rung thất ngưng tuần hoàn';
  }
  if (title.startsWith('ROSC ACHIEVED')) {
    return 'PHỤC HỒI TUẦN HOÀN TỰ NHIÊN (ROSC) — Khôi phục nhịp xoang';
  }
  if (title.startsWith('Defibrillator Charging')) {
    return 'Đang nạp tụ máy sốc điện hai pha -> 200J';
  }
  if (title.startsWith('Rhythm Changed:')) {
    return title
      .replace('Rhythm Changed:', 'Chuyển nhịp:')
      .replace('Normal Sinus Rhythm', 'Nhịp xoang bình thường')
      .replace('Severe Bradycardia', 'Nhịp chậm nặng')
      .replace('Septic Shock Tachycardia', 'Nhịp nhanh do sốc nhiễm khuẩn');
  }
  if (title.startsWith('IV Bolus:')) {
    return title.replace('IV Bolus:', 'Tiêm tĩnh mạch:');
  }
  return title;
}

function formatSimTimestamp(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatHotspotLiveMetric(
  hotspotId: AnatomyHotspotId,
  sim: CardiacSimulatorState,
  isVi: boolean,
): string {
  const h = sim.hemodynamics;
  switch (hotspotId) {
    case 'left_ventricle':
      return isVi
        ? `EF ${h.ejectionFractionPct}% · HA ${h.systolicBp}/${h.diastolicBp} mmHg · CO ${h.cardiacOutputLMin.toFixed(1)} L/ph`
        : `EF ${h.ejectionFractionPct}% · BP ${h.systolicBp}/${h.diastolicBp} mmHg · CO ${h.cardiacOutputLMin.toFixed(1)} L/min`;
    case 'aortic_arch':
      return isVi
        ? `MAP ${h.mapMmHg} mmHg · Cung lượng ${h.cardiacOutputLMin.toFixed(1)} L/ph · SpO2 ${h.spo2Percent}%`
        : `MAP ${h.mapMmHg} mmHg · Output ${h.cardiacOutputLMin.toFixed(1)} L/min · SpO2 ${h.spo2Percent}%`;
    case 'sa_node':
      return isVi
        ? `Nhịp ${h.heartRateBpm} BPM · ${RHYTHM_BASELINES[sim.rhythm].shortLabel} · NEWS2 ${h.news2Score}`
        : `Rate ${h.heartRateBpm} BPM · ${RHYTHM_BASELINES[sim.rhythm].shortLabel} · NEWS2 ${h.news2Score}`;
    case 'coronary_lad':
      return isVi
        ? `Tưới máu vành ${Math.round(h.perfusionNorm * 100)}% · SpO2 ${h.spo2Percent}% · MAP ${h.mapMmHg} mmHg`
        : `Coronary Perfusion ${Math.round(h.perfusionNorm * 100)}% · SpO2 ${h.spo2Percent}% · MAP ${h.mapMmHg} mmHg`;
  }
}

export function CardiacTwin3D({
  patient,
  darkMode,
  onToggleLighting,
  isPaused: externalPaused,
  onTogglePause,
  onOpenDeepWorkbench,
  resetSignal = 0,
  locale = 'en',
}: CardiacTwin3DProps) {
  const isVi = locale === 'vi';
  const lightingPreset: SurgicalLightingPreset = darkMode ? 'obsidian' : 'daylight';

  const [simState, setSimState] = useState<CardiacSimulatorState>(() =>
    createInitialCardiacState(),
  );
  const [directorState, setDirectorState] = useState<ClinicalDirectorState>(() =>
    createInitialClinicalDirectorState(true),
  );
  const [tourState, setTourState] = useState<GuidedTourState>(() =>
    createInitialGuidedTourState(false),
  );
  const [internalPaused, setInternalPaused] = useState(false);
  const isPaused = externalPaused ?? internalPaused;

  const [xrayMode, setXrayMode] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState<AnatomyHotspotId | null>(null);
  // Wave 13/19 Audio Foley starts opt-in muted by default and unlocks strictly on user gesture
  const [audioUnmuted, setAudioUnmuted] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const ecgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);

  // Direct DOM refs for 60 FPS readouts — strictly ZERO React setState inside rAF (Rule 9)
  const hrDomRef = useRef<HTMLSpanElement | null>(null);
  const bpDomRef = useRef<HTMLSpanElement | null>(null);
  const spo2DomRef = useRef<HTMLSpanElement | null>(null);
  const coDomRef = useRef<HTMLSpanElement | null>(null);
  const news2DomRef = useRef<HTMLSpanElement | null>(null);
  const phaseDomRef = useRef<HTMLSpanElement | null>(null);
  const clockDomRef = useRef<HTMLSpanElement | null>(null);
  const chargeJoulesDomRef = useRef<HTMLSpanElement | null>(null);
  const chargeFillDomRef = useRef<HTMLDivElement | null>(null);
  const hotspotLiveMetricDomRef = useRef<HTMLDivElement | null>(null);

  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const lightingPresetRef = useRef<SurgicalLightingPreset>(lightingPreset);
  lightingPresetRef.current = lightingPreset;

  const syncLoopRef = useRef<(() => void) | null>(null);
  const requestBurstFramesRef = useRef<((frames?: number) => void) | null>(null);
  const foleyRef = useRef<ExtendedProceduralAudioFoley | null>(null);
  const telemetryGuardRef = useRef<ClientPerfTelemetryGuard | null>(null);

  const simRef = useRef<CardiacSimulatorState>(simState);
  const directorRef = useRef<ClinicalDirectorState>(directorState);
  const tourRef = useRef<GuidedTourState>(tourState);
  const prevPatientIdRef = useRef<string>(patient.id);
  const uiSyncRef = useRef({
    xrayMode,
    selectedHotspot,
  });

  useEffect(() => {
    uiSyncRef.current = { xrayMode, selectedHotspot };
    requestBurstFramesRef.current?.(20);
  }, [xrayMode, selectedHotspot]);

  useEffect(() => {
    requestBurstFramesRef.current?.(16);
  }, [darkMode]);

  const orbitRef = useRef({
    theta: CAMERA_PRESETS.anterior.theta,
    phi: CAMERA_PRESETS.anterior.phi,
    targetTheta: CAMERA_PRESETS.anterior.theta,
    targetPhi: CAMERA_PRESETS.anterior.phi,
    targetX: 0,
    desiredTargetX: 0,
    targetY: CAMERA_PRESETS.anterior.targetY,
    desiredTargetY: CAMERA_PRESETS.anterior.targetY,
    targetZ: 0.04,
    desiredTargetZ: 0.04,
    radiusScale: CAMERA_PRESETS.anterior.radiusScale,
    desiredRadiusScale: CAMERA_PRESETS.anterior.radiusScale,
    isDragging: false,
    userInteracted: false,
    lastX: 0,
    lastY: 0,
    movedPx: 0,
  });

  // Sync baseline rhythm when clinician selects a different ward patient
  useEffect(() => {
    if (prevPatientIdRef.current === patient.id) {
      return;
    }
    prevPatientIdRef.current = patient.id;
    let mappedRhythm: CardiacRhythmId = 'NSR';
    if (patient.rhythmPreset === 'st_elevation') {
      mappedRhythm = 'V_TACH';
    } else if (patient.rhythmPreset === 'sinus_tachycardia') {
      mappedRhythm =
        patient.vitals.systolicBp < 95 ? 'SEPTIC_SHOCK' : 'NSR';
    } else if (patient.vitals.heartRate < 50) {
      mappedRhythm = 'BRADYCARDIA';
    }
    const next = triggerCardiacRhythm(createInitialCardiacState(), mappedRhythm, 0);
    simRef.current = next;
    setSimState(next);
    requestBurstFramesRef.current?.(14);
  }, [patient.id, patient.rhythmPreset, patient.vitals.systolicBp, patient.vitals.heartRate]);

  const syncPhaseRhythmAndCamera = useCallback((phaseId: ClinicalActivityPhaseId) => {
    const spec = CLINICAL_ACTIVITY_PHASES[phaseId];
    if (simRef.current.rhythm !== spec.recommendedRhythm) {
      const nextSim = triggerCardiacRhythm(
        simRef.current,
        spec.recommendedRhythm,
        simRef.current.simTimeSec,
      );
      simRef.current = nextSim;
      setSimState(nextSim);
    }
  }, []);

  const handleSelectClinicalPhase = useCallback(
    (phaseId: ClinicalActivityPhaseId) => {
      const nextDirector = selectClinicalPhase(directorRef.current, phaseId, true);
      directorRef.current = nextDirector;
      setDirectorState(nextDirector);
      syncPhaseRhythmAndCamera(phaseId);
      requestBurstFramesRef.current?.(28);
    },
    [syncPhaseRhythmAndCamera],
  );

  const handleToggleClinicalAutoCycle = useCallback(() => {
    const nextDirector = toggleClinicalAutoCycle(directorRef.current);
    directorRef.current = nextDirector;
    setDirectorState(nextDirector);
    requestBurstFramesRef.current?.(18);
  }, []);

  const handleTogglePause = useCallback(() => {
    if (onTogglePause) {
      onTogglePause();
    } else {
      setInternalPaused((p) => !p);
    }
  }, [onTogglePause]);

  const cancelTourIfActive = useCallback(() => {
    if (!tourRef.current.active) return;
    const stopped = stopGuidedTour(tourRef.current);
    tourRef.current = stopped;
    startTransition(() => {
      setTourState(stopped);
    });
  }, []);

  const syncTourStopScene = useCallback((stopIdx: number) => {
    const stop = CARDIAC_TOUR_STOPS[stopIdx];
    if (!stop) return;
    const o = orbitRef.current;
    o.userInteracted = false;
    o.targetTheta = stop.camera.theta;
    o.targetPhi = stop.camera.phi;
    o.desiredTargetX = stop.camera.targetX;
    o.desiredTargetY = stop.camera.targetY;
    o.desiredTargetZ = stop.camera.targetZ;
    o.desiredRadiusScale = stop.camera.radiusScale;
    setSelectedHotspot(stop.highlightHotspot);
    if (directorRef.current.phase !== stop.recommendedPhase) {
      const nextDir = selectClinicalPhase(
        directorRef.current,
        stop.recommendedPhase,
        false,
      );
      directorRef.current = nextDir;
      startTransition(() => {
        setDirectorState(nextDir);
      });
    }
  }, []);

  const handleToggleGuidedTour = useCallback(() => {
    const nextTour = toggleGuidedTour(tourRef.current);
    tourRef.current = nextTour;
    startTransition(() => {
      setTourState(nextTour);
    });
    if (nextTour.active) {
      syncTourStopScene(nextTour.stopIndex);
      requestBurstFramesRef.current?.(32);
    } else {
      requestBurstFramesRef.current?.(16);
    }
  }, [syncTourStopScene]);

  const handleSelectTourStop = useCallback(
    (stopIndex: number) => {
      const nextTour = selectGuidedTourStop(tourRef.current, stopIndex, true);
      tourRef.current = nextTour;
      startTransition(() => {
        setTourState(nextTour);
      });
      syncTourStopScene(nextTour.stopIndex);
      requestBurstFramesRef.current?.(32);
    },
    [syncTourStopScene],
  );

  const handleToggleAudioFoley = useCallback(() => {
    const foley = foleyRef.current;
    if (!foley) return;
    if (!audioUnmuted) {
      void foley.unlockFromGesture().then((unlocked) => {
        if (foleyRef.current === foley) {
          setAudioUnmuted(unlocked);
        }
      });
    } else {
      foley.mute();
      setAudioUnmuted(false);
    }
  }, [audioUnmuted]);

  const handleResetCamera = useCallback(() => {
    cancelTourIfActive();
    const o = orbitRef.current;
    const preset = uiSyncRef.current.xrayMode ? CAMERA_PRESETS.cutaway : CAMERA_PRESETS.anterior;
    o.targetTheta = preset.theta;
    o.targetPhi = preset.phi;
    o.desiredTargetX = 0;
    o.desiredTargetY = preset.targetY;
    o.desiredTargetZ = 0.04;
    o.desiredRadiusScale = preset.radiusScale;
    o.userInteracted = false;
    setSelectedHotspot(null);
    requestBurstFramesRef.current?.(20);
  }, [cancelTourIfActive]);

  useEffect(() => {
    if (resetSignal > 0) {
      handleResetCamera();
    }
  }, [resetSignal, handleResetCamera]);

  const handleZoomStep = useCallback(
    (deltaScale: number) => {
      cancelTourIfActive();
      const o = orbitRef.current;
      o.userInteracted = true;
      o.desiredRadiusScale = Math.max(0.66, Math.min(1.42, o.desiredRadiusScale + deltaScale));
      requestBurstFramesRef.current?.(16);
    },
    [cancelTourIfActive],
  );

  const handleToggleXrayCutaway = useCallback(() => {
    cancelTourIfActive();
    telemetryGuardRef.current?.skipNextFrames(2);
    setXrayMode((prev) => {
      const nextXray = !prev;
      const o = orbitRef.current;
      const preset = nextXray ? CAMERA_PRESETS.cutaway : CAMERA_PRESETS.anterior;
      o.targetTheta = preset.theta;
      o.targetPhi = preset.phi;
      o.desiredTargetX = 0;
      o.desiredTargetY = preset.targetY;
      o.desiredTargetZ = 0.04;
      o.desiredRadiusScale = preset.radiusScale;
      o.userInteracted = true;
      requestBurstFramesRef.current?.(22);
      return nextXray;
    });
  }, [cancelTourIfActive]);

  const handleSelectHotspot = useCallback(
    (id: AnatomyHotspotId) => {
      cancelTourIfActive();
      setSelectedHotspot((prev) => {
        const next = prev === id ? null : id;
        const o = orbitRef.current;
        if (next) {
          const angle = HOTSPOT_CAMERA_ANGLES[next];
          o.targetTheta = angle.theta;
          o.targetPhi = angle.phi;
          o.desiredTargetX = 0;
          o.desiredTargetY = angle.targetY;
          o.desiredTargetZ = 0.04;
          o.desiredRadiusScale = angle.radiusScale;
          o.userInteracted = true;
        } else {
          o.desiredRadiusScale = uiSyncRef.current.xrayMode ? 0.84 : 1.0;
        }
        requestBurstFramesRef.current?.(20);
        return next;
      });
    },
    [cancelTourIfActive],
  );

  const handleTriggerRhythm = useCallback((rhythm: CardiacRhythmId) => {
    const next = triggerCardiacRhythm(simRef.current, rhythm, simRef.current.simTimeSec);
    simRef.current = next;
    setSimState(next);
    requestBurstFramesRef.current?.(20);
  }, []);

  const handleChargeDefib = useCallback(() => {
    const next = startDefibCharge(simRef.current, simRef.current.simTimeSec);
    if (next !== simRef.current) {
      simRef.current = next;
      setSimState(next);
      foleyRef.current?.triggerDefibChargeRamp(1.55);
      requestBurstFramesRef.current?.(28);
    }
  }, []);

  const handleDeliverShock = useCallback(() => {
    if (simRef.current.defib.state !== 'READY_200J') return;
    const next = deliverDefibShock(simRef.current, simRef.current.simTimeSec);
    simRef.current = next;
    setSimState(next);
    foleyRef.current?.triggerDefibDischarge();
    requestBurstFramesRef.current?.(28);
  }, []);

  // 1-Click 200J Biphasic Shock Simulator + Deep Clinical Workbench launcher
  const handleRun200JShockSimulator = useCallback(() => {
    telemetryGuardRef.current?.skipNextFrames(2);
    let next = simRef.current;
    if (!RHYTHM_BASELINES[next.rhythm].isShockable) {
      next = triggerCardiacRhythm(next, 'V_FIB', next.simTimeSec);
    }
    if (next.defib.state !== 'READY_200J') {
      next = startDefibCharge(next, next.simTimeSec);
      // Step across 0.1s simulation quanta so capacitor reaches full 200J READY_200J deterministically
      for (let step = 0; step < 20; step++) {
        next = advanceCardiacSimulation(next, 0.1);
      }
    }
    next = deliverDefibShock(next, next.simTimeSec);
    simRef.current = next;
    setSimState(next);

    cancelTourIfActive();
    const o = orbitRef.current;
    o.targetTheta = 0.08;
    o.targetPhi = 1.45;
    o.desiredTargetX = 0;
    o.desiredTargetY = 0.30;
    o.desiredTargetZ = 0.04;
    o.desiredRadiusScale = 0.95;
    o.userInteracted = true;

    foleyRef.current?.triggerDefibDischarge();
    requestBurstFramesRef.current?.(24);
    onOpenDeepWorkbench?.();
  }, [cancelTourIfActive, onOpenDeepWorkbench]);

  const handlePushAclsDrug = useCallback((drugId: AclsDrugId) => {
    const next = administerAclsDrug(simRef.current, drugId, simRef.current.simTimeSec);
    simRef.current = next;
    setSimState(next);
    requestBurstFramesRef.current?.(18);
  }, []);

  // Core Three.js WebGL2 Surgical Cardiology Theater Lifecycle
  useEffect(() => {
    const container = stageRef.current;
    if (!container) return;

    const foley = new ExtendedProceduralAudioFoley('medcore-ecg');
    foleyRef.current = foley;
    const detachAudioGuards = foley.attachAutoSilenceGuards(() => {
      setAudioUnmuted(false);
    });

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        // Rule 2: strictly false so GPU swapchain never stalls on readback copies
        preserveDrawingBuffer: false,
      });
    } catch {
      setWebglUnavailable(true);
      detachAudioGuards();
      foley.dispose();
      foleyRef.current = null;
      return;
    }

    const gl = renderer.getContext();
    const tierProfile = detectRenderTier(gl);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type =
      tierProfile.shadowMapType === 'basic'
        ? THREE.BasicShadowMap
        : THREE.PCFSoftShadowMap;
    // Dirty-guarded shadow map updates — bake on mount & lighting change, never every rAF
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'cardiac-3d-canvas');
    container.replaceChildren(renderer.domElement);

    const telemetryGuard = new ClientPerfTelemetryGuard({
      skipFirstN: 5,
      windowSize: 16,
      domUpdateStride: 1,
      tierLabel: tierProfile.tierLabel,
    });
    if (fpsPillRef.current) {
      telemetryGuard.bindElement(fpsPillRef.current);
    }
    telemetryGuardRef.current = telemetryGuard;

    const fenceQueue = new NonBlockingFenceQueue();
    const pmremCtrl = new SurgicalDualPmremController(renderer);

    const scene = new THREE.Scene();
    pmremCtrl.applyIfDirty(scene, lightingPresetRef.current);

    const camera = new THREE.PerspectiveCamera(37, 16 / 10, 0.1, 48);
    const cameraTarget = new THREE.Vector3(0, CAMERA_PRESETS.anterior.targetY, 0.04);

    // Surgical Theater 3-Point Directional + Hemisphere Rig — strictly ZERO PointLights
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 2.25);
    keyLight.position.set(3.4, 5.4, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(tierProfile.shadowMapSize, tierProfile.shadowMapSize);
    keyLight.shadow.camera.near = 0.8;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 3.4;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const cyanRimLight = new THREE.DirectionalLight(0x38bdf8, 1.35);
    cyanRimLight.position.set(-4.2, 2.2, -3.4);
    scene.add(cyanRimLight);

    const arterialFillLight = new THREE.DirectionalLight(0xfda4af, 0.78);
    arterialFillLight.position.set(2.8, -1.8, 2.6);
    scene.add(arterialFillLight);

    let appliedLighting: SurgicalLightingPreset | null = null;
    const syncLightingRigIfDirty = (preset: SurgicalLightingPreset) => {
      const envChanged = pmremCtrl.applyIfDirty(scene, preset);
      if (appliedLighting === preset && !envChanged) return;
      appliedLighting = preset;
      if (preset === 'daylight') {
        renderer.toneMappingExposure = 1.06;
        hemiLight.color.setHex(0xf8fafc);
        hemiLight.groundColor.setHex(0xcbd5e1);
        hemiLight.intensity = 1.05;
        keyLight.intensity = 2.45;
        cyanRimLight.intensity = 0.82;
        arterialFillLight.intensity = 0.65;
      } else {
        renderer.toneMappingExposure = 1.14;
        hemiLight.color.setHex(0xdbeafe);
        hemiLight.groundColor.setHex(0x09111f);
        hemiLight.intensity = 0.72;
        keyLight.intensity = 2.25;
        cyanRimLight.intensity = 1.38;
        arterialFillLight.intensity = 0.78;
      }
      renderer.shadowMap.needsUpdate = true;
      if (telemetryGuard.getSnapshot().sampleCount > 0) {
        telemetryGuard.skipNextFrames(2);
      }
    };
    syncLightingRigIfDirty(lightingPresetRef.current);

    const rig: CardiacSceneRig = buildCardiacSceneRig();
    scene.add(rig.rootGroup);

    const livingActors: LivingCardiacCareRig = buildLivingCardiacCareActors();
    scene.add(livingActors.group);

    // Dirty-guarded resize observer — never reallocates WebGL backbuffer unless w/h/dpr changed
    let lastW = 0;
    let lastH = 0;
    let lastDpr = 0;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      const dpr = Math.min(tierProfile.maxDpr, window.devicePixelRatio || 1);
      if (w === lastW && h === lastH && dpr === lastDpr) return;
      lastW = w;
      lastH = h;
      lastDpr = dpr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
      if (telemetryGuard.getSnapshot().sampleCount > 0) {
        telemetryGuard.skipNextFrames(2);
      }
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    // Pointer Orbit + Direct 3D Anatomy Raycast Picking
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const domEl = renderer.domElement;

    const onPointerDown = (ev: PointerEvent) => {
      if (tourRef.current.active) {
        const stopped = stopGuidedTour(tourRef.current);
        tourRef.current = stopped;
        startTransition(() => setTourState(stopped));
      }
      const o = orbitRef.current;
      o.isDragging = true;
      o.userInteracted = true;
      o.lastX = ev.clientX;
      o.lastY = ev.clientY;
      o.movedPx = 0;
      try {
        domEl.setPointerCapture(ev.pointerId);
      } catch {
        // Synthetic pointer safe
      }
      requestBurstFramesRef.current?.(24);
    };

    const onPointerMove = (ev: PointerEvent) => {
      const o = orbitRef.current;
      if (!o.isDragging) return;
      const dx = ev.clientX - o.lastX;
      const dy = ev.clientY - o.lastY;
      o.lastX = ev.clientX;
      o.lastY = ev.clientY;
      o.movedPx += Math.hypot(dx, dy);
      o.targetTheta -= dx * 0.0068;
      o.targetPhi = Math.max(0.58, Math.min(2.26, o.targetPhi - dy * 0.0062));
      requestBurstFramesRef.current?.(12);
    };

    const onPointerUp = (ev: PointerEvent) => {
      const o = orbitRef.current;
      if (!o.isDragging) return;
      o.isDragging = false;
      try {
        domEl.releasePointerCapture(ev.pointerId);
      } catch {
        // Ignore
      }

      if (o.movedPx < 6) {
        const rect = domEl.getBoundingClientRect();
        pointerNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        pointerNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(rig.raycastTargets, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          let foundId: AnatomyHotspotId | null = null;
          while (obj) {
            if (obj.userData?.hotspotId) {
              foundId = obj.userData.hotspotId as AnatomyHotspotId;
              break;
            }
            obj = obj.parent;
          }
          if (foundId) {
            const angle = HOTSPOT_CAMERA_ANGLES[foundId];
            o.targetTheta = angle.theta;
            o.targetPhi = angle.phi;
            o.desiredTargetX = 0;
            o.desiredTargetY = angle.targetY;
            o.desiredTargetZ = 0.04;
            o.desiredRadiusScale = angle.radiusScale;
            setSelectedHotspot((prev) => (prev === foundId ? null : foundId));
            requestBurstFramesRef.current?.(20);
          }
        }
      }
    };

    // Rule 12: ONLY capture Ctrl / Meta / Alt + Wheel for 3D zoom; bare wheel scrolls page naturally
    const onWheel = (ev: WheelEvent) => {
      if (!(ev.ctrlKey || ev.metaKey || ev.altKey)) {
        return;
      }
      ev.preventDefault();
      const o = orbitRef.current;
      o.userInteracted = true;
      o.desiredRadiusScale = Math.max(
        0.66,
        Math.min(1.42, o.desiredRadiusScale + ev.deltaY * 0.0008),
      );
      requestBurstFramesRef.current?.(14);
    };

    // Rule 12: Attach non-passive wheel ONLY while Ctrl / Meta / Alt is held so bare wheel
    // scrolls 100% natively on Chromium's compositor thread with zero main-thread latency
    let modifierWheelAttached = false;
    const setModifierWheel = (active: boolean) => {
      if (active === modifierWheelAttached) return;
      modifierWheelAttached = active;
      if (active) {
        domEl.addEventListener('wheel', onWheel, { passive: false });
      } else {
        domEl.removeEventListener('wheel', onWheel);
      }
    };
    const onModifierKeyDown = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) {
        setModifierWheel(true);
      }
    };
    const onModifierKeyUp = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey || ev.altKey)) {
        setModifierWheel(false);
      }
    };
    const onModifierBlur = () => setModifierWheel(false);

    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onModifierKeyDown);
    window.addEventListener('keyup', onModifierKeyUp);
    window.addEventListener('blur', onModifierBlur);

    // Synchronized Lead-II ECG mini-oscilloscope buffer
    const ECG_SAMPLES = 156;
    const ecgRing = new Float32Array(ECG_SAMPLES);
    let ecgWriteIdx = 0;

    const paintSynchronizedEcgStrip = (ecgMv: number, rhythm: CardiacRhythmId) => {
      ecgRing[ecgWriteIdx] = ecgMv;
      ecgWriteIdx = (ecgWriteIdx + 1) % ECG_SAMPLES;

      const ecgCanvas = ecgCanvasRef.current;
      if (!ecgCanvas) return;
      const ctx = ecgCanvas.getContext('2d');
      if (!ctx) return;

      const w = ecgCanvas.width;
      const h = ecgCanvas.height;
      ctx.fillStyle = '#040B16';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < w; x += 24) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      ctx.moveTo(0, Math.floor(h * 0.58) + 0.5);
      ctx.lineTo(w, Math.floor(h * 0.58) + 0.5);
      ctx.stroke();

      const strokeColor =
        rhythm === 'V_FIB' || rhythm === 'V_TACH'
          ? '#FB7185'
          : rhythm === 'SEPTIC_SHOCK' || rhythm === 'BRADYCARDIA'
            ? '#FBBF24'
            : '#22D3EE';
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.85;
      ctx.lineJoin = 'round';
      ctx.beginPath();

      const baseY = h * 0.62;
      const ampY = h * 0.29;
      for (let i = 0; i < ECG_SAMPLES; i++) {
        const sampleIdx = (ecgWriteIdx + i) % ECG_SAMPLES;
        const x = (i / (ECG_SAMPLES - 1)) * (w - 6) + 2;
        const y = baseY - ecgRing[sampleIdx] * ampY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const headMv = ecgRing[(ecgWriteIdx - 1 + ECG_SAMPLES) % ECG_SAMPLES];
      const headY = baseY - headMv * ampY;
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(w - 4, headY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    };

    const setDomTextIfChanged = (el: HTMLElement | null, text: string) => {
      if (el && el.textContent !== text) {
        el.textContent = text;
      }
    };

    let rafId = 0;
    let paceTimerId = 0;
    let lastTickMs = 0;
    let renderedFrameCount = 0;
    let burstFramesRemaining = 0;
    let scrollingUntilMs = 0;
    let lastSyncedDefibState: DefibState = simRef.current.defib.state;
    let lastSyncedRosc = simRef.current.defib.roscActive;
    let isDocHidden = typeof document !== 'undefined' ? document.hidden : false;
    let isInViewport = true;
    let isBgPausedByEvent = false;
    const isEffectivelyPaused = () => pausedRef.current || isBgPausedByEvent;

    const onScrollBurst = () => {
      scrollingUntilMs = performance.now() + 240;
      const warmedUpNow =
        telemetryGuard.getSnapshot().sampleCount >= 2 && Boolean(window.__TVT_STAGE_METRICS__);
      if (warmedUpNow && (rafId || paceTimerId)) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (paceTimerId) {
          window.clearTimeout(paceTimerId);
          paceTimerId = 0;
        }
        if (shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused())) {
          paceTimerId = window.setTimeout(() => {
            paceTimerId = 0;
            if (shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused()) && !rafId) {
              rafId = requestAnimationFrame(tickFrame);
            }
          }, 252);
        }
      }
    };
    window.addEventListener('wheel', onScrollBurst, { passive: true });
    window.addEventListener('scroll', onScrollBurst, { passive: true });

    requestBurstFramesRef.current = (frames = 18) => {
      burstFramesRemaining = Math.max(burstFramesRemaining, frames);
      if (
        paceTimerId &&
        shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused())
      ) {
        window.clearTimeout(paceTimerId);
        paceTimerId = 0;
        if (!rafId) {
          rafId = requestAnimationFrame(tickFrame);
        }
      }
    };

    const executeRenderStep = (nowMs: number, advanceSim: boolean) => {
      const workStartMs = performance.now();
      if (advanceSim) {
        telemetryGuard.beginFrame(workStartMs);
      }

      const dtMs =
        !advanceSim || lastTickMs === 0 ? 16.67 : Math.min(220, Math.max(1, nowMs - lastTickMs));
      lastTickMs = nowMs;
      const dtSec = advanceSim ? Math.min(0.18, dtMs / 1000) : 0;
      const clampedActorDt = advanceSim ? Math.min(0.05, dtSec) : 0;

      if (dtSec > 0) {
        const prevSim = simRef.current;
        let nextSim = advanceCardiacSimulation(prevSim, dtSec);
        simRef.current = nextSim;

        // Advance Wave 18 Living World clinical choreography director (clamped dt <= 0.05s)
        const dirStep = advanceClinicalDirector(directorRef.current, clampedActorDt);
        directorRef.current = dirStep.state;

        // Advance Wave 19 4-Stop Guided Cinematic Camera Tour (clamped dt <= 0.05s)
        if (tourRef.current.active && clampedActorDt > 0) {
          const tourStep = advanceGuidedTour(tourRef.current, clampedActorDt);
          tourRef.current = tourStep.state;
          if (tourStep.stopChanged) {
            startTransition(() => {
              setTourState(tourStep.state);
            });
            const nextStop = CARDIAC_TOUR_STOPS[tourStep.state.stopIndex];
            if (nextStop) {
              setSelectedHotspot(nextStop.highlightHotspot);
              if (directorRef.current.phase !== nextStop.recommendedPhase) {
                const syncedDir = selectClinicalPhase(
                  directorRef.current,
                  nextStop.recommendedPhase,
                  false,
                );
                directorRef.current = syncedDir;
                startTransition(() => {
                  setDirectorState(syncedDir);
                });
              }
            }
          }
        }

        let shouldSyncReactSim =
          nextSim.defib.state !== lastSyncedDefibState ||
          nextSim.defib.roscActive !== lastSyncedRosc;

        if (dirStep.phaseChanged) {
          startTransition(() => {
            setDirectorState(dirStep.state);
          });
          const nextSpec = CLINICAL_ACTIVITY_PHASES[dirStep.state.phase];
          if (nextSim.rhythm !== nextSpec.recommendedRhythm) {
            nextSim = triggerCardiacRhythm(
              nextSim,
              nextSpec.recommendedRhythm,
              nextSim.simTimeSec,
            );
            simRef.current = nextSim;
            shouldSyncReactSim = true;
          }
        }

        // Only trigger discrete React re-render on discrete state-machine transitions, NEVER 60fps
        if (shouldSyncReactSim) {
          lastSyncedDefibState = nextSim.defib.state;
          lastSyncedRosc = nextSim.defib.roscActive;
          startTransition(() => {
            setSimState(nextSim);
          });
        }
      }

      const sim = simRef.current;
      const cycle = evaluateCardiacCycle(
        sim.simTimeSec,
        sim.rhythm,
        sim.hemodynamics.heartRateBpm,
      );

      syncLightingRigIfDirty(lightingPresetRef.current);

      // Smooth exponential camera damping (Guided Tour or User/Idle Orbit — 0 allocations)
      const o = orbitRef.current;
      if (tourRef.current.active && !o.isDragging) {
        const tourPose = evaluateGuidedTourCamera(tourRef.current);
        o.targetTheta = tourPose.theta;
        o.targetPhi = tourPose.phi;
        o.desiredTargetX = tourPose.targetX;
        o.desiredTargetY = tourPose.targetY;
        o.desiredTargetZ = tourPose.targetZ;
        o.desiredRadiusScale = tourPose.radiusScale;
      } else if (!o.isDragging && !o.userInteracted && dtSec > 0) {
        o.targetTheta =
          CAMERA_PRESETS.anterior.theta + Math.sin(sim.simTimeSec * 0.28) * 0.06;
      }
      const damp = computeDampFactor(11, Math.min(60, dtMs));
      o.theta += (o.targetTheta - o.theta) * damp;
      o.phi += (o.targetPhi - o.phi) * damp;
      o.targetX += (o.desiredTargetX - o.targetX) * damp;
      o.targetY += (o.desiredTargetY - o.targetY) * damp;
      o.targetZ += (o.desiredTargetZ - o.targetZ) * damp;
      o.radiusScale += (o.desiredRadiusScale - o.radiusScale) * damp;

      const baseRadius = lastW < 520 ? 7.85 : 7.45;
      const r = baseRadius * o.radiusScale;
      cameraTarget.set(o.targetX, o.targetY, o.targetZ);
      camera.position.set(
        cameraTarget.x + r * Math.sin(o.phi) * Math.sin(o.theta),
        cameraTarget.y + r * Math.cos(o.phi),
        cameraTarget.z + r * Math.sin(o.phi) * Math.cos(o.theta),
      );
      camera.lookAt(cameraTarget);

      // Update sculpted cardiac rig uniforms & organic vertex-displaced myocardium
      const boostedShockArc =
        sim.defib.shockArcIntensity > 0
          ? Math.pow(sim.defib.shockArcIntensity, 0.55)
          : 0;

      rig.updateFrame({
        cycle,
        rhythm: sim.rhythm,
        heartRateBpm: sim.hemodynamics.heartRateBpm,
        defibState: sim.defib.state,
        chargeProgress: sim.defib.chargeProgress,
        shockArcIntensity: boostedShockArc,
        perfusionNorm: sim.hemodynamics.perfusionNorm,
        xrayMode: uiSyncRef.current.xrayMode,
        selectedHotspot: uiSyncRef.current.selectedHotspot,
        roscActive: sim.defib.roscActive,
        lightingPreset: lightingPresetRef.current,
        timeSec: sim.simTimeSec,
      });

      // Update Wave 18 Living World care team actors, vitals console, overhead arm & CT/ROSC halos
      const choreographyPose = evaluateClinicalChoreography(directorRef.current);
      livingActors.updateFrame({
        pose: choreographyPose,
        lightingPreset: lightingPresetRef.current,
        heartRateBpm: sim.hemodynamics.heartRateBpm,
        timeSec: sim.simTimeSec,
        dtSec: clampedActorDt,
      });

      // Wave 13 pooled audio foley update (no-op while muted)
      const baseline = RHYTHM_BASELINES[sim.rhythm];
      foley.update({
        rateHz: sim.hemodynamics.heartRateBpm,
        alarmActive: baseline.isCodeBlue,
        intensity: sim.hemodynamics.perfusionNorm,
      });

      renderer.render(scene, camera);

      const workEndMs = performance.now();
      if (advanceSim) {
        telemetryGuard.endFrame(workEndMs);
        renderedFrameCount += 1;
      }

      fenceQueue.pollAndEnqueue(gl, workEndMs, 180);

      // Update DOM telemetry nodes directly — ZERO React setState in rAF!
      const h = sim.hemodynamics;
      setDomTextIfChanged(hrDomRef.current, String(h.heartRateBpm));
      setDomTextIfChanged(
        bpDomRef.current,
        `${h.systolicBp}/${h.diastolicBp} (${h.mapMmHg})`,
      );
      setDomTextIfChanged(spo2DomRef.current, `${h.spo2Percent}%`);
      const isViNow = localeRef.current === 'vi';
      setDomTextIfChanged(
        coDomRef.current,
        `${h.cardiacOutputLMin.toFixed(1)} ${isViNow ? 'L/ph' : 'L/m'}`,
      );
      setDomTextIfChanged(news2DomRef.current, `NEWS2 ${h.news2Score}`);
      const phaseMap = isViNow ? PHASE_LABELS_VI : PHASE_LABELS_EN;
      setDomTextIfChanged(phaseDomRef.current, phaseMap[cycle.phaseName]);
      setDomTextIfChanged(clockDomRef.current, `T+${formatSimTimestamp(sim.simTimeSec)}`);

      if (chargeJoulesDomRef.current) {
        setDomTextIfChanged(
          chargeJoulesDomRef.current,
          `${sim.defib.currentJoules}/${DEFIB_TARGET_JOULES}J`,
        );
      }
      if (chargeFillDomRef.current) {
        const pct = `${Math.round(sim.defib.chargeProgress * 100)}%`;
        if (chargeFillDomRef.current.style.width !== pct) {
          chargeFillDomRef.current.style.width = pct;
        }
      }
      if (uiSyncRef.current.selectedHotspot && hotspotLiveMetricDomRef.current) {
        setDomTextIfChanged(
          hotspotLiveMetricDomRef.current,
          formatHotspotLiveMetric(
            uiSyncRef.current.selectedHotspot,
            sim,
            localeRef.current === 'vi',
          ),
        );
      }

      paintSynchronizedEcgStrip(cycle.ecgMv, sim.rhythm);

      // Publish __TVT_STAGE_METRICS__ immediately once warmup completes (sampleCount >= 1) and refresh every 18 frames
      if (
        telemetryGuard.getSnapshot().sampleCount >= 1 &&
        (!window.__TVT_STAGE_METRICS__ || renderedFrameCount === 8 || renderedFrameCount % 18 === 0)
      ) {
        inspectAndPublishCardiacStageMetrics({
          scene,
          renderer,
          camera,
          telemetryGuard,
          renderTier: tierProfile.tier,
          lightingPreset: lightingPresetRef.current,
          fenceCompletedCount: fenceQueue.completedCount,
          heroAnchor: rig.heroAnchor,
          heroRadius: rig.heroRadius,
        });
      }
    };

    const scheduleNextTick = (overrideDelayMs?: number) => {
      if (!shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused())) {
        rafId = 0;
        paceTimerId = 0;
        return;
      }
      if (rafId || paceTimerId) return;

      const snap = telemetryGuard.getSnapshot();
      const warmedUp = snap.sampleCount >= 2 && Boolean(window.__TVT_STAGE_METRICS__);
      const isSw = tierProfile.minFrameIntervalMs > 0;

      if (overrideDelayMs !== undefined && overrideDelayMs > 0) {
        paceTimerId = window.setTimeout(() => {
          paceTimerId = 0;
          if (shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused()) && !rafId) {
            rafId = requestAnimationFrame(tickFrame);
          }
        }, overrideDelayMs);
        return;
      }

      // On hardware GPU run uncapped 60 FPS; on SwiftShader finish telemetry warmup fast (<1s),
      // then enforce a real setTimeout(130ms) quiet gap so CPU/compositor stay completely unpegged.
      const interactiveBurst =
        burstFramesRemaining > 0 ||
        tourRef.current.active ||
        simRef.current.defib.state === 'CHARGING' ||
        simRef.current.defib.shockArcIntensity > 0.05;

      if (burstFramesRemaining > 0) {
        burstFramesRemaining -= 1;
      }

      if (!isSw) {
        rafId = requestAnimationFrame(tickFrame);
        return;
      }

      if (!warmedUp) {
        // Space SwiftShader warmup frames (6 * 55ms < 400ms) so telemetry publishes "60 FPS | SW"
        // within <1s WITHOUT piling unpaced frames into the software rasterizer queue.
        paceTimerId = window.setTimeout(() => {
          paceTimerId = 0;
          if (shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused()) && !rafId) {
            rafId = requestAnimationFrame(tickFrame);
          }
        }, 55);
        return;
      }

      const tourTransitioning =
        tourRef.current.active && tourRef.current.stopElapsedSec < 1.1;
      const waitMs = tourTransitioning
        ? 36
        : interactiveBurst
          ? Math.min(72, tierProfile.minFrameIntervalMs)
          : Math.max(130, tierProfile.minFrameIntervalMs);
      paceTimerId = window.setTimeout(() => {
        paceTimerId = 0;
        if (shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused()) && !rafId) {
          rafId = requestAnimationFrame(tickFrame);
        }
      }, waitMs);
    };

    const tickFrame = (nowMs: number) => {
      rafId = 0;
      if (paceTimerId) {
        window.clearTimeout(paceTimerId);
        paceTimerId = 0;
      }
      if (!shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused())) {
        return;
      }

      const warmedUp =
        telemetryGuard.getSnapshot().sampleCount >= 2 && Boolean(window.__TVT_STAGE_METRICS__);

      // Wave 14 Anti-Lag: 240ms scroll-burst GPU yield skips renderer.render() during active scroll
      if (warmedUp && nowMs < scrollingUntilMs) {
        lastTickMs = nowMs;
        const remainMs = Math.max(48, Math.ceil(scrollingUntilMs - nowMs) + 12);
        scheduleNextTick(remainMs);
        return;
      }

      // Wave 14 Anti-Lag: non-blocking WebGL2 fenceSync skips renderer.render() while TIMEOUT_EXPIRED (180ms expiry)
      if (warmedUp && fenceQueue.shouldSkipRender(gl, nowMs, 180)) {
        scheduleNextTick(tierProfile.minFrameIntervalMs > 0 ? Math.max(130, tierProfile.minFrameIntervalMs) : undefined);
        return;
      }

      executeRenderStep(nowMs, true);
      scheduleNextTick();
    };

    const syncLoopState = () => {
      const active = shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused());
      telemetryGuard.setPaused(!active);
      if (active) {
        if (!rafId && !paceTimerId) {
          lastTickMs = 0;
          rafId = requestAnimationFrame(tickFrame);
        }
      } else {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (paceTimerId) {
          window.clearTimeout(paceTimerId);
          paceTimerId = 0;
        }
        lastTickMs = 0;
        // Truly pause GPU rendering when scrolled off-screen or tab-hidden (0 draw calls);
        // only paint a crisp static frame when user pauses while the stage is still visible.
        if (isInViewport && !isDocHidden) {
          executeRenderStep(performance.now(), false);
          inspectAndPublishCardiacStageMetrics({
            scene,
            renderer,
            camera,
            telemetryGuard,
            renderTier: tierProfile.tier,
            lightingPreset: lightingPresetRef.current,
            fenceCompletedCount: fenceQueue.completedCount,
            heroAnchor: rig.heroAnchor,
            heroRadius: rig.heroRadius,
          });
        } else if (window.__TVT_STAGE_METRICS__) {
          window.__TVT_STAGE_METRICS__ = {
            ...window.__TVT_STAGE_METRICS__,
            paused: true,
            fpsRolling: 0,
          };
        }
      }
    };

    syncLoopRef.current = syncLoopState;

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      syncLoopState();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onPauseBgWebgl = (ev: Event) => {
      const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
      isBgPausedByEvent = Boolean(detail?.paused);
      syncLoopState();
    };
    window.addEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isInViewport = entries[0]?.isIntersecting ?? true;
              syncLoopState();
            },
            { threshold: 0.05 },
          )
        : null;
    intersectionObserver?.observe(container);

    // On software SwiftShader, use fast bilinear mip sampling instead of trilinear across 20 PBR maps
    // (real hardware high-gpu keeps full LinearMipmapLinearFilter untouched).
    if (tierProfile.tier === 'balanced-swiftshader') {
      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const rec = mat as unknown as Record<string, unknown>;
          for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'aoMap']) {
            const tex = rec[slot];
            if (tex instanceof THREE.Texture && (tex.anisotropy > 1 || tex.minFilter === THREE.LinearMipmapLinearFilter)) {
              tex.anisotropy = 1;
              tex.minFilter = THREE.LinearMipmapNearestFilter;
              tex.needsUpdate = true;
            }
          }
        }
      });
    }

    // Pre-compile all 5 custom GLSL shaders + shadow depth programs once on mount before steady sampling
    cameraTarget.set(0, CAMERA_PRESETS.anterior.targetY, 0.04);
    camera.position.set(0.28, 0.96, 7.42);
    camera.lookAt(cameraTarget);
    livingActors.updateFrame({
      pose: evaluateClinicalChoreography(directorRef.current),
      lightingPreset: lightingPresetRef.current,
      heartRateBpm: simRef.current.hemodynamics.heartRateBpm,
      timeSec: 0,
      dtSec: 0,
    });
    renderer.compile(scene, camera);
    const bootT0 = performance.now();
    telemetryGuard.beginFrame(bootT0);
    renderer.render(scene, camera);
    telemetryGuard.endFrame(performance.now());
    renderedFrameCount += 1;
    fenceQueue.pollAndEnqueue(gl, performance.now(), 180);

    syncLoopState();

    return () => {
      syncLoopRef.current = null;
      requestBurstFramesRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      if (paceTimerId) window.clearTimeout(paceTimerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);
      window.removeEventListener('wheel', onScrollBurst);
      window.removeEventListener('scroll', onScrollBurst);
      window.removeEventListener('keydown', onModifierKeyDown);
      window.removeEventListener('keyup', onModifierKeyUp);
      window.removeEventListener('blur', onModifierBlur);
      setModifierWheel(false);
      intersectionObserver?.disconnect();
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onPointerUp);

      detachAudioGuards();
      foley.dispose();
      foleyRef.current = null;
      fenceQueue.dispose(gl);
      telemetryGuard.dispose();
      telemetryGuardRef.current = null;

      if (window.__TVT_STAGE_METRICS__) {
        window.__TVT_STAGE_METRICS__ = {
          ...window.__TVT_STAGE_METRICS__,
          disposed: true,
        };
      }

      livingActors.dispose();
      rig.dispose();
      pmremCtrl.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    if (isPaused) {
      foleyRef.current?.mute();
      setAudioUnmuted(false);
    }
    syncLoopRef.current?.();
  }, [isPaused]);

  const activeBaseline = RHYTHM_BASELINES[simState.rhythm];
  const activePhaseSpec = CLINICAL_ACTIVITY_PHASES[directorState.phase];
  const activeTourStop = CARDIAC_TOUR_STOPS[tourState.stopIndex] ?? CARDIAC_TOUR_STOPS[0];
  const defib = simState.defib;
  const activeHotspotMeta = selectedHotspot
    ? ANATOMY_HOTSPOTS.find((item) => item.id === selectedHotspot) ?? null
    : null;

  const shellSurface = darkMode
    ? 'bg-[#091222] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const barSurface = darkMode
    ? 'bg-[#070E1B] border-slate-800/90'
    : 'bg-[#F1F6FB] border-slate-200';
  const hudPillSurface = darkMode
    ? 'bg-[#070E1B]/92 border-slate-700/80 text-slate-100'
    : 'bg-white/94 border-slate-300 text-slate-900';

  return (
    <section
      aria-label={
        isVi
          ? 'Phòng mổ Tim mạch 3D & Máy sốc điện hai pha 200J'
          : '3D Surgical Cardiology Theater and 200J Biphasic Defibrillator'
      }
      data-testid="cardiac-twin-3d-panel"
      className={`rounded-xl border shadow-xs overflow-hidden ${shellSurface}`}
    >
      {/* Surgical Theater Command Header (strictly zero glass blur) */}
      <div
        className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${barSurface}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              activeBaseline.isCodeBlue ? 'bg-[#FB7185] ring-2 ring-[#FB7185]/45' : 'bg-[#22D3EE]'
            }`}
          />
          <h2 className="text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap">
            <span className="sm:hidden">
              {isVi ? 'Phòng mổ Tim 3D' : '3D Cardiology Theater'}
            </span>
            <span className="hidden sm:inline">
              {isVi
                ? 'Mô hình Tim Đập 3D & Sốc điện Hai pha 200J'
                : '3D Surgical Cardiology Theater · 200J Biphasic ACLS'}
            </span>
          </h2>
          <span
            data-testid="cardiac-rhythm-badge"
            className={`hidden md:inline-flex items-center px-2 py-0.5 rounded font-mono text-[10px] font-bold border shrink-0 ${
              activeBaseline.isCodeBlue
                ? 'bg-[#E11D48] border-rose-400 text-white'
                : darkMode
                  ? 'bg-cyan-950/80 border-cyan-700/70 text-cyan-300'
                  : 'bg-sky-50 border-sky-300 text-[#0369A1]'
            }`}
          >
            {isVi ? RHYTHM_SHORT_VI[simState.rhythm] : activeBaseline.shortLabel}
          </span>
          <span
            data-testid="cardiac-fps-pill"
            aria-live="off"
            className={`inline-flex items-center font-mono text-[10px] font-semibold tabular-nums px-2 py-0.5 rounded border shrink-0 ${
              darkMode
                ? 'border-slate-700 bg-[#0B1526] text-cyan-300'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <span ref={fpsPillRef}>WARMUP | SW</span>
          </span>
        </div>

        {/* Theater Primary Interactive Controls (Auto-Discovery semantic labels) */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {onToggleLighting && (
            <button
              type="button"
              data-testid="cardiac-lighting-toggle-btn"
              onClick={onToggleLighting}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-[#101E36] border-amber-500/50 text-amber-300 hover:bg-[#162846]'
                  : 'bg-slate-900 border-slate-800 text-cyan-200 hover:bg-slate-800'
              }`}
            >
              {darkMode ? (
                <SunIcon className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <MoonIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {darkMode
                  ? isVi
                    ? 'Chế độ Sáng OR'
                    : 'Light Mode: Daylight OR'
                  : isVi
                    ? 'Chế độ Tối Lab'
                    : 'Dark Mode: Obsidian Lab'}
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="cardiac-xray-toggle"
            onClick={handleToggleXrayCutaway}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
              xrayMode
                ? 'bg-[#0284C7] border-cyan-300 text-white'
                : darkMode
                  ? 'bg-[#0F1B31] border-slate-700 text-cyan-200 hover:bg-slate-800'
                  : 'bg-white border-slate-300 text-[#0369A1] hover:bg-sky-50'
            }`}
          >
            <ScanXrayIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{isVi ? 'Cắt lớp X-Ray' : 'X-Ray Cutaway'}</span>
          </button>

          <button
            type="button"
            data-testid="cardiac-shock-simulator-btn"
            onClick={handleRun200JShockSimulator}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0369A1] hover:bg-[#0284C7] border border-cyan-400/50 text-white text-[11px] font-bold transition-colors cursor-pointer"
          >
            <BoltIcon className="w-3.5 h-3.5 shrink-0 text-cyan-200" />
            <span>{isVi ? 'Mô phỏng Sốc 200J' : '200J Shock Simulator'}</span>
          </button>

          {/* Explicit +/- 3D Zoom Controls (Rule 12) */}
          <div className="inline-flex items-center rounded-lg border border-slate-700/70 overflow-hidden">
            <button
              type="button"
              data-testid="cardiac-zoom-out"
              onClick={() => handleZoomStep(0.14)}
              aria-label={isVi ? 'Thu nhỏ 3D' : 'Zoom out 3D stage'}
              title={isVi ? 'Thu nhỏ (-)' : 'Zoom out (-)'}
              className={`px-2 py-1 font-mono text-xs font-bold cursor-pointer ${
                darkMode
                  ? 'bg-[#0F1B31] text-slate-200 hover:bg-slate-800'
                  : 'bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              -
            </button>
            <button
              type="button"
              data-testid="cardiac-zoom-in"
              onClick={() => handleZoomStep(-0.14)}
              aria-label={isVi ? 'Phóng to 3D' : 'Zoom in 3D stage'}
              title={isVi ? 'Phóng to (+)' : 'Zoom in (+)'}
              className={`px-2 py-1 font-mono text-xs font-bold border-l border-slate-700/60 cursor-pointer ${
                darkMode
                  ? 'bg-[#0F1B31] text-slate-200 hover:bg-slate-800'
                  : 'bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              +
            </button>
          </div>

          {/* Wave 19 Compact 4-Stop Guided Cinematic Camera Tour Pill */}
          <button
            type="button"
            data-testid="cardiac-tour-toggle"
            aria-pressed={tourState.active}
            onClick={handleToggleGuidedTour}
            title={
              tourState.active
                ? isVi
                  ? 'Dừng Tham quan Camera 4 điểm'
                  : 'Stop 4-Stop Guided Camera Tour'
                : isVi
                  ? 'Bắt đầu Tham quan Camera 4 điểm'
                  : 'Start 4-Stop Guided Camera Tour'
            }
            aria-label={
              tourState.active
                ? isVi
                  ? 'Dừng tham quan 3D'
                  : 'Stop guided camera tour'
                : isVi
                  ? 'Tham quan 3D 4 điểm'
                  : 'Start guided camera tour'
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
              tourState.active
                ? 'bg-[#0284C7] border-cyan-300 text-white'
                : darkMode
                  ? 'bg-[#0F1B31] border-slate-700 text-cyan-200 hover:bg-slate-800'
                  : 'bg-white border-slate-300 text-[#0369A1] hover:bg-sky-50'
            }`}
          >
            <CompassTourIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              {tourState.active
                ? isVi
                  ? `Tour ${tourState.stopIndex + 1}/4`
                  : `Tour ${tourState.stopIndex + 1}/4`
                : isVi
                  ? 'Tham quan'
                  : 'Tour'}
            </span>
          </button>

          {/* Compact Opt-In Bilingual ECG Web Audio Pill (Muted by Default) */}
          <button
            type="button"
            data-testid="cardiac-audio-toggle"
            aria-pressed={audioUnmuted}
            onClick={handleToggleAudioFoley}
            title={
              audioUnmuted
                ? isVi
                  ? 'Tắt âm thanh điện tim ECG'
                  : 'Mute ECG Web Audio'
                : isVi
                  ? 'Bật âm thanh điện tim ECG'
                  : 'Enable ECG Web Audio'
            }
            aria-label={audioUnmuted ? 'Mute ECG Web Audio' : 'Enable ECG Web Audio'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
              audioUnmuted
                ? 'bg-emerald-600 border-emerald-400 text-white'
                : darkMode
                  ? 'bg-[#0F1B31] border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {audioUnmuted ? (
              <VolumeOnIcon className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <VolumeOffIcon className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {audioUnmuted
                ? isVi
                  ? 'Âm Bật'
                  : 'Sound On'
                : isVi
                  ? 'Âm thanh'
                  : 'Sound'}
            </span>
          </button>

          <button
            type="button"
            data-testid="cardiac-pause-toggle"
            onClick={handleTogglePause}
            aria-label={isPaused ? 'Resume 3D Heart' : 'Pause 3D Heart'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              darkMode
                ? 'bg-[#0F1B31] border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isPaused ? (
              <PlayIcon className="w-3.5 h-3.5" />
            ) : (
              <PauseIcon className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            data-testid="cardiac-reset-camera"
            onClick={handleResetCamera}
            aria-label={isVi ? 'Đặt lại góc nhìn 3D' : 'Reset 3D camera'}
            title={isVi ? 'Đặt lại góc nhìn (R)' : 'Reset 3D View (R)'}
            className={`inline-flex items-center justify-center p-1.5 rounded-lg border cursor-pointer ${
              darkMode
                ? 'bg-[#0F1B31] border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <RefreshIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Primary 3D Surgical Cardiology Viewport + Living World Care Team Scenario Bar */}
      <div className="relative">
        <div
          className={`relative w-full h-[360px] sm:h-[588px] xl:h-[596px] select-none ${
            darkMode ? 'bg-[#070E1B]' : 'bg-[#E6EFF7]'
          }`}
        >
          <div
            ref={stageRef}
            className="w-full h-full cursor-grab active:cursor-grabbing"
          />

          {webglUnavailable && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center font-mono text-xs text-slate-300 bg-[#070E1B]">
              WebGL2 Surgical Cardiology Stage unavailable in current graphics context; deterministic ACLS hemodynamic engine remains active.
            </div>
          )}

          {/* Top-Left Compact Live Hemodynamic Strip (Ref-updated, 0 rAF setState, unobstructed on mobile) */}
          <div
            className={`pointer-events-none hidden sm:flex absolute top-2.5 left-2.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10.5px] flex-wrap items-center gap-x-2.5 gap-y-1 max-w-[62%] ${hudPillSurface}`}
          >
            <span className="inline-flex items-center gap-1 font-bold text-[#10B981]">
              <HeartPulseIcon className="w-3.5 h-3.5" />
              <span>{isVi ? 'Mạch' : 'HR'}</span>
              <span ref={hrDomRef}>{simState.hemodynamics.heartRateBpm}</span>
            </span>
            <span>
              {isVi ? 'HA' : 'BP'}{' '}
              <strong ref={bpDomRef} className="font-bold">
                {simState.hemodynamics.systolicBp}/{simState.hemodynamics.diastolicBp} (
                {simState.hemodynamics.mapMmHg})
              </strong>
            </span>
            <span>
              SpO2{' '}
              <strong ref={spo2DomRef} className="text-sky-400">
                {simState.hemodynamics.spo2Percent}%
              </strong>
            </span>
            <span className="hidden sm:inline">
              {isVi ? 'CLT' : 'CO'}{' '}
              <strong ref={coDomRef}>
                {simState.hemodynamics.cardiacOutputLMin.toFixed(1)} L/m
              </strong>
            </span>
            <span
              ref={news2DomRef}
              className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 font-bold"
            >
              NEWS2 {simState.hemodynamics.news2Score}
            </span>
            <span ref={clockDomRef} className="hidden md:inline opacity-75">
              T+00:00
            </span>
          </div>

          {/* Wave 19 Active 4-Stop Guided Camera Tour Pill Strip (strictly zero backdrop-filter) */}
          {tourState.active && (
            <div
              data-testid="cardiac-tour-hud"
              className={`absolute top-2.5 sm:top-[44px] left-2.5 z-10 rounded-lg border px-2.5 py-1.5 flex flex-wrap items-center gap-2 max-w-[calc(100%-20px)] sm:max-w-[54%] ${hudPillSurface}`}
            >
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-cyan-400 shrink-0">
                <CompassTourIcon className="w-3.5 h-3.5 shrink-0" />
                <span>0{activeTourStop.stepNumber}/04</span>
              </span>
              <span className="text-[11px] font-bold truncate">
                {isVi ? activeTourStop.viTitle : activeTourStop.enTitle}
              </span>
              <div className="inline-flex items-center gap-1 ml-auto">
                {CARDIAC_TOUR_STOPS.map((stop, idx) => {
                  const selected = idx === tourState.stopIndex;
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      data-testid={`cardiac-tour-stop-${idx}`}
                      aria-pressed={selected}
                      title={isVi ? stop.viTitle : stop.enTitle}
                      onClick={() => handleSelectTourStop(idx)}
                      className={`w-5 h-5 rounded font-mono text-[10px] font-bold border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0284C7] border-cyan-300 text-white'
                          : darkMode
                            ? 'bg-[#0F1B31] border-slate-700 text-slate-300 hover:border-cyan-400'
                            : 'bg-slate-100 border-slate-300 text-slate-700 hover:border-[#0369A1]'
                      }`}
                    >
                      {stop.stepNumber}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="cardiac-tour-stop-close"
                  onClick={handleToggleGuidedTour}
                  aria-label={isVi ? 'Dừng tham quan' : 'Stop guided tour'}
                  className="p-0.5 rounded hover:bg-slate-700/40 cursor-pointer"
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Top-Right Compact IBL Mode + Conduction Phase + Anatomy Target Pills */}
          <div className="hidden sm:flex absolute top-2.5 right-2.5 flex-col items-end gap-1.5 max-w-[46%]">
            <div
              data-testid="cardiac-lighting-mode-pill"
              className={`pointer-events-none rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold flex items-center gap-2 ${hudPillSurface}`}
            >
              <span className="text-cyan-400">
                {darkMode
                  ? isVi
                    ? 'PHÒNG TỐI LAB'
                    : 'OBSIDIAN LAB IBL'
                  : isVi
                    ? 'PHÒNG MỔ SÁNG'
                    : 'DAYLIGHT OR IBL'}
              </span>
              <span>·</span>
              <span ref={phaseDomRef}>
                {isVi ? PHASE_LABELS_VI.DIASTOLE : PHASE_LABELS_EN.DIASTOLE}
              </span>
              {xrayMode && (
                <span className="px-1.5 py-0.5 rounded bg-[#0284C7] text-white text-[9.5px]">
                  {isVi ? 'CẮT LỚP' : 'CUTAWAY'}
                </span>
              )}
            </div>

            <div className="hidden sm:flex flex-wrap justify-end gap-1">
              {HOTSPOT_SHORT_PILLS.map((h) => {
                const active = selectedHotspot === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    data-testid={`anatomy-pill-${h.id}`}
                    onClick={() => handleSelectHotspot(h.id)}
                    className={`px-2 py-0.5 rounded border font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#0284C7] border-cyan-300 text-white'
                        : darkMode
                          ? 'bg-[#070E1B]/90 border-slate-700 text-slate-200 hover:border-cyan-400'
                          : 'bg-white/92 border-slate-300 text-slate-700 hover:border-[#0369A1]'
                    }`}
                  >
                    {isVi ? h.vi : h.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom-Left Synchronized Lead-II ECG Oscilloscope */}
          <div
            className={`pointer-events-none hidden sm:block absolute bottom-2.5 left-2.5 rounded-lg border p-1.5 ${hudPillSurface}`}
          >
            <div className="flex items-center justify-between gap-2 px-1 pb-0.5 font-mono text-[9.5px]">
              <span className="font-bold text-cyan-400">
                {isVi ? 'ECG CHUYỂN ĐẠO II · ĐỒNG BỘ 3D' : 'LEAD-II ECG · 3D PHASE-LOCK'}
              </span>
              <span className="opacity-70">{isVi ? 'Ctrl+Lăn để Zoom' : 'Ctrl+Wheel Zoom'}</span>
            </div>
            <canvas
              ref={ecgCanvasRef}
              width={192}
              height={46}
              className="block rounded border border-slate-800"
            />
          </div>

          {/* Bottom-Right Dynamic Anatomy Callout OR Post-Shock ROSC Recovery Banner (stacks above Scenario Bar) */}
          {(activeHotspotMeta || defib.roscBannerText) && (
            <div
              data-testid={
                activeHotspotMeta ? 'cardiac-hotspot-callout' : 'cardiac-rosc-banner'
              }
              className={`absolute bottom-2.5 sm:bottom-[86px] right-2.5 max-w-[320px] rounded-lg border p-2.5 text-xs ${
                defib.roscBannerText && !activeHotspotMeta
                  ? 'bg-emerald-950/95 border-emerald-500 text-emerald-100'
                  : hudPillSurface
              }`}
            >
              {activeHotspotMeta ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-[11px] text-cyan-400">
                      <CrosshairPinIcon className="w-3.5 h-3.5 shrink-0" />
                      {activeHotspotMeta.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedHotspot(null)}
                      aria-label="Close anatomy inspector"
                      className="p-0.5 rounded hover:bg-slate-700/40 cursor-pointer"
                    >
                      <XIcon className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="font-mono text-[10px] opacity-80">
                    {activeHotspotMeta.code} · {activeHotspotMeta.clinicalMetricLabel}
                  </div>
                  <div
                    ref={hotspotLiveMetricDomRef}
                    className="font-mono text-[10.5px] font-bold text-emerald-400"
                  >
                    {formatHotspotLiveMetric(activeHotspotMeta.id, simState, isVi)}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <CheckIcon className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-mono text-[10.5px] font-bold uppercase text-emerald-300">
                      {isVi
                        ? 'PHỤC HỒI TUẦN HOÀN TỰ NHIÊN (ROSC · 200J)'
                        : '200J BIPHASIC ROSC ACHIEVED'}
                    </div>
                    <div className="text-[11px] leading-snug mt-0.5">
                      {defib.roscBannerText}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Wave 18 Living World — Compact Bilingual Cardiac Care Team Scenario Bar */}
        <div
          data-testid="clinical-activity-director-bar"
          aria-label={isVi ? 'Kịch bản Ê-kíp Tim mạch 3D' : 'Cardiac Care Team Scenario Bar'}
          className={`px-2.5 py-1.5 border-t sm:border sm:rounded-lg sm:absolute sm:bottom-2.5 sm:right-2.5 sm:max-w-[calc(100%-228px)] z-10 ${
            darkMode
              ? 'bg-[#070E1B]/94 border-slate-700/85 text-slate-100'
              : 'bg-white/95 border-slate-300 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activePhaseSpec.accentHex }}
              />
              <span className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-cyan-400 shrink-0">
                {isVi ? 'Ê-KÍP TIM MẠCH' : 'CARE TEAM'}
              </span>
              <span
                data-testid="clinical-phase-role-note"
                className={`text-[10px] truncate ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {isVi ? activePhaseSpec.viRoleNote : activePhaseSpec.enRoleNote}
              </span>
            </div>
            <span className="hidden md:inline-flex font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-800/80 text-cyan-300 shrink-0">
              {isVi ? activePhaseSpec.viShortTag : activePhaseSpec.enShortTag}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {CLINICAL_ACTIVITY_PHASE_ORDER.map((phaseId) => {
              const spec = CLINICAL_ACTIVITY_PHASES[phaseId];
              const isActive = directorState.phase === phaseId;
              const activeClass =
                phaseId === 'arrhythmia_alert'
                  ? 'bg-amber-600 border-amber-300 text-white'
                  : phaseId === 'sinus_restored'
                    ? 'bg-emerald-600 border-emerald-300 text-white'
                    : 'bg-[#0284C7] border-cyan-300 text-white';

              return (
                <button
                  key={phaseId}
                  type="button"
                  data-testid={`care-phase-${phaseId}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectClinicalPhase(phaseId)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? activeClass
                      : darkMode
                        ? 'bg-[#0F1B31] border-slate-700 text-slate-200 hover:border-cyan-400'
                        : 'bg-slate-50 border-slate-300 text-slate-700 hover:border-[#0369A1]'
                  }`}
                >
                  <span className="font-mono text-[9px] opacity-75">
                    0{spec.stepNumber}
                  </span>
                  <span>{isVi ? spec.viLabel : spec.enLabel}</span>
                </button>
              );
            })}

            <button
              type="button"
              data-testid="care-phase-autocycle-toggle"
              aria-pressed={directorState.autoCycle}
              onClick={handleToggleClinicalAutoCycle}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold transition-colors cursor-pointer ${
                directorState.autoCycle
                  ? darkMode
                    ? 'bg-emerald-950/90 border-emerald-500/80 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-500 text-emerald-700'
                  : darkMode
                    ? 'bg-[#0F1B31] border-slate-700 text-slate-400 hover:text-slate-200'
                    : 'bg-slate-100 border-slate-300 text-slate-600 hover:text-slate-900'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  directorState.autoCycle ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
              />
              <span>{isVi ? 'Tự động' : 'Auto'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact ACLS Rhythm, Biphasic Defibrillator & IV Pharmacology Dock (below canvas — 0 occlusion) */}
      <div className={`px-3 py-2 border-t space-y-2 ${barSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Rhythm Triggers */}
          <div className="flex flex-wrap items-center gap-1">
            {RHYTHM_BUTTONS.map((btn) => {
              const active = simState.rhythm === btn.id;
              const isArrest = btn.id === 'V_FIB';
              return (
                <button
                  key={btn.id}
                  type="button"
                  data-testid={`rhythm-btn-${btn.id.toLowerCase()}`}
                  onClick={() => handleTriggerRhythm(btn.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? isArrest
                        ? 'bg-[#E11D48] border-rose-400 text-white'
                        : 'bg-[#0369A1] border-sky-400 text-white'
                      : isArrest
                        ? darkMode
                          ? 'bg-rose-950/60 border-rose-700/80 text-rose-200 hover:bg-rose-900/70'
                          : 'bg-rose-50 border-rose-300 text-[#BE123C] hover:bg-rose-100'
                        : darkMode
                          ? 'bg-[#0F1B31] border-slate-700 text-slate-200 hover:bg-slate-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isArrest && (
                    <AlertTriangleIcon className="w-3 h-3 inline mr-1 -mt-0.5" />
                  )}
                  {isVi ? btn.vi : btn.en}
                </button>
              );
            })}
          </div>

          {/* Manual Two-Step 200J Biphasic Defibrillator Controls */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-700/70 bg-[#050C18] text-cyan-300 font-mono text-[10px]">
              <span ref={chargeJoulesDomRef}>
                {defib.currentJoules}/{DEFIB_TARGET_JOULES}J
              </span>
              <div className="w-12 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  ref={chargeFillDomRef}
                  className="h-full bg-cyan-400 transition-none"
                  style={{ width: `${Math.round(defib.chargeProgress * 100)}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              data-testid="defib-charge-btn"
              disabled={defib.state === 'CHARGING' || defib.state === 'READY_200J'}
              onClick={handleChargeDefib}
              className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-45 text-white text-[11px] font-bold cursor-pointer transition-colors"
            >
              {isVi ? 'Nạp 200J' : 'Charge 200J'}
            </button>

            <button
              type="button"
              data-testid="defib-shock-btn"
              disabled={defib.state !== 'READY_200J'}
              onClick={handleDeliverShock}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E11D48] hover:bg-rose-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer transition-colors"
            >
              <BoltIcon className="w-3.5 h-3.5" />
              <span>{isVi ? 'Phóng Sốc' : 'Deliver Shock'}</span>
            </button>
          </div>
        </div>

        {/* ACLS IV Pharmacology Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/50">
          <div className="flex flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              <SyringeIcon className="w-3 h-3 text-cyan-400" />
              {isVi ? 'Thuốc ACLS:' : 'ACLS IV:'}
            </span>
            {ACLS_DRUG_BUTTONS.map((drug) => {
              const spec = ACLS_DRUG_CATALOG[drug.id];
              return (
                <button
                  key={drug.id}
                  type="button"
                  data-testid={`acls-drug-${drug.id.toLowerCase()}`}
                  title={`${spec.name} (${spec.doseLabel}) — ${spec.primaryIndication}`}
                  onClick={() => handlePushAclsDrug(drug.id)}
                  className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer transition-colors ${
                    darkMode
                      ? 'bg-[#0F1B31] border-slate-700 text-slate-200 hover:border-cyan-500'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-[#0369A1]'
                  }`}
                >
                  {isVi ? drug.vi : drug.en}
                </button>
              );
            })}
          </div>

          {simState.eventLog[0] && (
            <span
              data-testid="cardiac-latest-audit-event"
              className="font-mono text-[10px] text-slate-400 leading-tight"
            >
              {isVi
                ? translateAuditTitleVi(simState.eventLog[0].title)
                : simState.eventLog[0].title}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

export default CardiacTwin3D;
