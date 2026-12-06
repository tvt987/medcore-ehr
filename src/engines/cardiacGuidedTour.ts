import type { AnatomyHotspotId } from './cardiacCodeBlueEngine';
import type { ClinicalActivityPhaseId } from './clinicalActivityDirector';

export type CardiacTourStopId =
  | 'cardiac_twin'
  | 'cardiologist_console'
  | 'coronary_stenosis'
  | 'telemetry_bay';

export interface GuidedTourCameraAnchor {
  readonly theta: number;
  readonly phi: number;
  readonly radiusScale: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly driftTheta: number;
  readonly driftPhi: number;
}

export interface CardiacTourStopSpec {
  readonly id: CardiacTourStopId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly enTitle: string;
  readonly viTitle: string;
  readonly enCaption: string;
  readonly viCaption: string;
  readonly durationSec: number;
  readonly transitionSec: number;
  readonly recommendedPhase: ClinicalActivityPhaseId;
  readonly highlightHotspot: AnatomyHotspotId | null;
  readonly camera: GuidedTourCameraAnchor;
}

export const MAX_TOUR_DT_SEC = 0.05;
export const DEFAULT_TOUR_STOP_DURATION_SEC = 6.5;
export const DEFAULT_TOUR_TRANSITION_SEC = 1.0;

export const CARDIAC_TOUR_STOPS: readonly CardiacTourStopSpec[] = [
  {
    id: 'cardiac_twin',
    stepNumber: 1,
    enTitle: 'Beating 3D Cardiac Twin',
    viTitle: 'Mô Hình Tim Đập 3D',
    enCaption: 'Phase-locked biventricular myocardium & great vessels',
    viCaption: 'Cơ tim hai thất đập đồng bộ điện tim & các mạch máu lớn',
    durationSec: DEFAULT_TOUR_STOP_DURATION_SEC,
    transitionSec: DEFAULT_TOUR_TRANSITION_SEC,
    recommendedPhase: 'ward_rounds',
    highlightHotspot: null,
    camera: {
      theta: 0.04,
      phi: 1.44,
      radiusScale: 0.9,
      targetX: 0.0,
      targetY: 0.04,
      targetZ: 0.04,
      driftTheta: 0.07,
      driftPhi: 0.02,
    },
  },
  {
    id: 'cardiologist_console',
    stepNumber: 2,
    enTitle: 'Attending Cardiologist & Console',
    viTitle: 'Bác Sĩ Tim Mạch & Bảng Sinh Hiệu',
    enCaption: 'Clinician reviewing live vitals console & stylus lock',
    viCaption: 'Bác sĩ điều trị theo dõi bảng sinh hiệu & bút định vị',
    durationSec: DEFAULT_TOUR_STOP_DURATION_SEC,
    transitionSec: DEFAULT_TOUR_TRANSITION_SEC,
    recommendedPhase: 'ward_rounds',
    highlightHotspot: null,
    camera: {
      theta: 0.24,
      phi: 1.43,
      radiusScale: 0.66,
      targetX: -1.78,
      targetY: -0.22,
      targetZ: 0.92,
      driftTheta: 0.045,
      driftPhi: 0.015,
    },
  },
  {
    id: 'coronary_stenosis',
    stepNumber: 3,
    enTitle: 'Coronary Artery Stenosis',
    viTitle: 'Hẹp Động Mạch Vành LAD',
    enCaption: 'Anterior LAD coronary perfusion & CT laser slice sweep',
    viCaption: 'Tưới máu động mạch liên thất trước LAD & quét laser CT 3D',
    durationSec: DEFAULT_TOUR_STOP_DURATION_SEC,
    transitionSec: DEFAULT_TOUR_TRANSITION_SEC,
    recommendedPhase: 'ct_scan',
    highlightHotspot: 'coronary_lad',
    camera: {
      theta: 0.2,
      phi: 1.46,
      radiusScale: 0.66,
      targetX: 0.1,
      targetY: 0.02,
      targetZ: 0.24,
      driftTheta: 0.05,
      driftPhi: 0.014,
    },
  },
  {
    id: 'telemetry_bay',
    stepNumber: 4,
    enTitle: 'Full Clinical Telemetry Bay',
    viTitle: 'Toàn Cảnh Phòng Hồi Sức Tim Mạch',
    enCaption: 'Care team, robotic overhead wing & hemodynamic suite',
    viCaption: 'Toàn bộ ê-kíp tim mạch, tay robot màn hình & trạm theo dõi',
    durationSec: DEFAULT_TOUR_STOP_DURATION_SEC,
    transitionSec: DEFAULT_TOUR_TRANSITION_SEC,
    recommendedPhase: 'sinus_restored',
    highlightHotspot: null,
    camera: {
      theta: -0.06,
      phi: 1.35,
      radiusScale: 1.08,
      targetX: 0.0,
      targetY: -0.14,
      targetZ: 0.14,
      driftTheta: 0.08,
      driftPhi: 0.02,
    },
  },
] as const;

export interface GuidedTourState {
  readonly active: boolean;
  readonly stopIndex: number;
  readonly fromStopIndex: number;
  readonly stopElapsedSec: number;
  readonly totalElapsedSec: number;
  readonly stopTransitionCount: number;
}

export interface GuidedTourCameraPose {
  readonly stop: CardiacTourStopSpec;
  readonly theta: number;
  readonly phi: number;
  readonly radiusScale: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly blendProgress: number;
  readonly stopProgress: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smootherstep(t: number): number {
  const x = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function normalizeStopIndex(index: number): number {
  const n = CARDIAC_TOUR_STOPS.length;
  if (!Number.isFinite(index)) return 0;
  return ((Math.trunc(index) % n) + n) % n;
}

export function createInitialGuidedTourState(active = false): GuidedTourState {
  return {
    active,
    stopIndex: 0,
    fromStopIndex: 0,
    stopElapsedSec: 0,
    totalElapsedSec: 0,
    stopTransitionCount: 0,
  };
}

export function toggleGuidedTour(state: GuidedTourState): GuidedTourState {
  if (state.active) {
    return {
      ...state,
      active: false,
    };
  }
  return {
    active: true,
    stopIndex: 0,
    fromStopIndex: state.stopIndex,
    stopElapsedSec: 0,
    totalElapsedSec: 0,
    stopTransitionCount: state.stopTransitionCount + 1,
  };
}

export function stopGuidedTour(state: GuidedTourState): GuidedTourState {
  if (!state.active) return state;
  return {
    ...state,
    active: false,
  };
}

export function selectGuidedTourStop(
  state: GuidedTourState,
  stopIndex: number,
  activate = true,
): GuidedTourState {
  const targetIdx = normalizeStopIndex(stopIndex);
  const changed = targetIdx !== state.stopIndex || (activate && !state.active);
  return {
    ...state,
    active: activate ? true : state.active,
    fromStopIndex: state.stopIndex,
    stopIndex: targetIdx,
    stopElapsedSec: 0,
    stopTransitionCount: changed
      ? state.stopTransitionCount + 1
      : state.stopTransitionCount,
  };
}

export function stepGuidedTour(
  state: GuidedTourState,
  delta: 1 | -1,
): GuidedTourState {
  return selectGuidedTourStop(state, state.stopIndex + delta, true);
}

export function advanceGuidedTour(
  state: GuidedTourState,
  rawDtSec: number,
): { state: GuidedTourState; stopChanged: boolean } {
  if (!state.active) {
    return { state, stopChanged: false };
  }
  const dt = Number.isFinite(rawDtSec)
    ? clamp(rawDtSec, 0, MAX_TOUR_DT_SEC)
    : 0;
  if (dt <= 0) {
    return { state, stopChanged: false };
  }

  const currentStop = CARDIAC_TOUR_STOPS[normalizeStopIndex(state.stopIndex)];
  const nextElapsed = state.stopElapsedSec + dt;
  const nextTotal = state.totalElapsedSec + dt;

  if (nextElapsed >= currentStop.durationSec) {
    const nextIdx = normalizeStopIndex(state.stopIndex + 1);
    return {
      state: {
        ...state,
        fromStopIndex: state.stopIndex,
        stopIndex: nextIdx,
        stopElapsedSec: nextElapsed - currentStop.durationSec,
        totalElapsedSec: nextTotal,
        stopTransitionCount: state.stopTransitionCount + 1,
      },
      stopChanged: true,
    };
  }

  return {
    state: {
      ...state,
      stopElapsedSec: nextElapsed,
      totalElapsedSec: nextTotal,
    },
    stopChanged: false,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function evaluateGuidedTourCamera(
  state: GuidedTourState,
): GuidedTourCameraPose {
  const toIdx = normalizeStopIndex(state.stopIndex);
  const fromIdx = normalizeStopIndex(state.fromStopIndex);
  const toStop = CARDIAC_TOUR_STOPS[toIdx];
  const fromStop = CARDIAC_TOUR_STOPS[fromIdx];

  const blendRaw =
    toIdx === fromIdx || toStop.transitionSec <= 0
      ? 1
      : clamp(state.stopElapsedSec / toStop.transitionSec, 0, 1);
  const blend = smootherstep(blendRaw);

  const dwellPhase = state.totalElapsedSec * 0.55;
  const driftWeight = blend;
  const driftTheta = Math.sin(dwellPhase) * toStop.camera.driftTheta * driftWeight;
  const driftPhi = Math.cos(dwellPhase * 0.72) * toStop.camera.driftPhi * driftWeight;

  const theta = lerp(fromStop.camera.theta, toStop.camera.theta, blend) + driftTheta;
  const phi = clamp(
    lerp(fromStop.camera.phi, toStop.camera.phi, blend) + driftPhi,
    0.58,
    2.26,
  );
  const radiusScale = clamp(
    lerp(fromStop.camera.radiusScale, toStop.camera.radiusScale, blend),
    0.54,
    1.42,
  );

  return {
    stop: toStop,
    theta,
    phi,
    radiusScale,
    targetX: lerp(fromStop.camera.targetX, toStop.camera.targetX, blend),
    targetY: lerp(fromStop.camera.targetY, toStop.camera.targetY, blend),
    targetZ: lerp(fromStop.camera.targetZ, toStop.camera.targetZ, blend),
    blendProgress: blend,
    stopProgress: clamp(state.stopElapsedSec / Math.max(0.1, toStop.durationSec), 0, 1),
  };
}
