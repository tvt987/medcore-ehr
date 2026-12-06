import type { CardiacRhythmId } from './cardiacCodeBlueEngine';

export type ClinicalActivityPhaseId =
  | 'ward_rounds'
  | 'ct_scan'
  | 'arrhythmia_alert'
  | 'sinus_restored';

export interface ClinicalActivityPhaseSpec {
  readonly id: ClinicalActivityPhaseId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly enLabel: string;
  readonly viLabel: string;
  readonly enShortTag: string;
  readonly viShortTag: string;
  readonly enRoleNote: string;
  readonly viRoleNote: string;
  readonly accentHex: string;
  readonly recommendedRhythm: CardiacRhythmId;
  readonly durationSec: number;
}

export const CLINICAL_ACTIVITY_PHASE_ORDER: readonly ClinicalActivityPhaseId[] = [
  'ward_rounds',
  'ct_scan',
  'arrhythmia_alert',
  'sinus_restored',
] as const;

export const CLINICAL_ACTIVITY_PHASES: Record<
  ClinicalActivityPhaseId,
  ClinicalActivityPhaseSpec
> = {
  ward_rounds: {
    id: 'ward_rounds',
    stepNumber: 1,
    enLabel: 'Ward Rounds',
    viLabel: 'Bác Sĩ Khám Nhịp',
    enShortTag: 'NSR 72 BPM',
    viShortTag: 'XOANG 72 BPM',
    enRoleNote:
      'Attending cardiologist & ICU nurse reviewing 72 BPM sinus baseline on vitals console',
    viRoleNote:
      'Bác sĩ tim mạch & điều dưỡng ICU kiểm tra nhịp xoang 72 BPM trên màn hình sinh hiệu',
    accentHex: '#22D3EE',
    recommendedRhythm: 'NSR',
    durationSec: 10.0,
  },
  ct_scan: {
    id: 'ct_scan',
    stepNumber: 2,
    enLabel: '3D CT Scan',
    viLabel: 'Quét Chụp 3D CT',
    enShortTag: 'CT LASER',
    viShortTag: 'QUÉT CT 3D',
    enRoleNote:
      'Cyan volumetric CT laser ring sweeping beating heart · stylus locked on LAD coronary artery',
    viRoleNote:
      'Vòng tia CT 3D màu xanh quét ngang quả tim · bút định vị động mạch vành LAD',
    accentHex: '#38BDF8',
    recommendedRhythm: 'NSR',
    durationSec: 10.0,
  },
  arrhythmia_alert: {
    id: 'arrhythmia_alert',
    stepNumber: 3,
    enLabel: 'Arrhythmia Alert',
    viLabel: 'Xử Lý Loạn Nhịp',
    enShortTag: 'CODE ALERT',
    viShortTag: 'LOẠN NHỊP',
    enRoleNote:
      'Amber warning beacon active · care team leaning in to execute stabilization protocol',
    viRoleNote:
      'Đèn cảnh báo vàng nhấp nháy · ê-kíp áp sát kích hoạt phác đồ ổn định nhịp tim',
    accentHex: '#F59E0B',
    recommendedRhythm: 'V_TACH',
    durationSec: 10.0,
  },
  sinus_restored: {
    id: 'sinus_restored',
    stepNumber: 4,
    enLabel: 'Sinus Restored',
    viLabel: 'Ổn Định Nhịp Xoang',
    enShortTag: 'ROSC OK',
    viShortTag: 'NHỊP ỔN ĐỊNH',
    enRoleNote:
      'Emerald stabilization halo radiating cleanly · attending logging EHR ROSC sign-off',
    viRoleNote:
      'Vòng hồi phục xanh ngọc lan tỏa · bác sĩ ký xác nhận ổn định nhịp trên hồ sơ EHR',
    accentHex: '#10B981',
    recommendedRhythm: 'NSR',
    durationSec: 10.0,
  },
};

export const DEFAULT_PHASE_CYCLE_SEC = 10.0;
export const MAX_DIRECTOR_DT_SEC = 0.05;

export interface ClinicalDirectorState {
  readonly phase: ClinicalActivityPhaseId;
  readonly phaseElapsedSec: number;
  readonly totalElapsedSec: number;
  readonly autoCycle: boolean;
  readonly cycleDurationSec: number;
  readonly transitionCount: number;
}

export interface ClinicalChoreographyPose {
  readonly phase: ClinicalActivityPhaseId;
  readonly cardiologist: {
    readonly leanForward: number;
    readonly headYaw: number;
    readonly headPitch: number;
    readonly stylusAimWeight: number;
    readonly stylusLift: number;
    readonly consoleTapWeight: number;
    readonly nodWeight: number;
    readonly breathing: number;
  };
  readonly nurse: {
    readonly leanForward: number;
    readonly headYaw: number;
    readonly headPitch: number;
    readonly tabletRaise: number;
    readonly scanCheckWeight: number;
    readonly breathing: number;
  };
  readonly ctScanHalo: {
    readonly activeWeight: number;
    readonly sweepY: number;
    readonly ringSpinAngle: number;
    readonly laserIntensity: number;
  };
  readonly ecgOrbit: {
    readonly colorMode: 'cyan' | 'scan' | 'amber' | 'emerald';
    readonly orbitAngle: number;
    readonly pulsePhase: number;
    readonly glowIntensity: number;
  };
  readonly consoleBeacon: {
    readonly alertPulse: number;
    readonly emeraldConfirm: number;
    readonly screenMode: 'baseline' | 'ct_slice' | 'alert' | 'signoff';
  };
  readonly stabilizationHalo: {
    readonly activeWeight: number;
    readonly wavePhase: number;
    readonly opacity: number;
  };
  readonly overheadArm: {
    readonly pitchOffset: number;
    readonly yawOffset: number;
    readonly sensorGlow: number;
  };
}

export function createInitialClinicalDirectorState(
  autoCycle = true,
  cycleDurationSec = DEFAULT_PHASE_CYCLE_SEC,
): ClinicalDirectorState {
  const safeDuration = Number.isFinite(cycleDurationSec) && cycleDurationSec >= 2
    ? cycleDurationSec
    : DEFAULT_PHASE_CYCLE_SEC;

  return {
    phase: 'ward_rounds',
    phaseElapsedSec: 0,
    totalElapsedSec: 0,
    autoCycle,
    cycleDurationSec: safeDuration,
    transitionCount: 0,
  };
}

export function getNextClinicalPhase(
  current: ClinicalActivityPhaseId,
): ClinicalActivityPhaseId {
  const idx = CLINICAL_ACTIVITY_PHASE_ORDER.indexOf(current);
  const nextIdx = (idx + 1) % CLINICAL_ACTIVITY_PHASE_ORDER.length;
  return CLINICAL_ACTIVITY_PHASE_ORDER[nextIdx];
}

export function selectClinicalPhase(
  state: ClinicalDirectorState,
  phase: ClinicalActivityPhaseId,
  disableAutoCycle = true,
): ClinicalDirectorState {
  const changed = state.phase !== phase;
  return {
    ...state,
    phase,
    phaseElapsedSec: changed ? 0 : state.phaseElapsedSec,
    autoCycle: disableAutoCycle ? false : state.autoCycle,
    transitionCount: changed ? state.transitionCount + 1 : state.transitionCount,
  };
}

export function toggleClinicalAutoCycle(
  state: ClinicalDirectorState,
): ClinicalDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
    phaseElapsedSec: !state.autoCycle ? 0 : state.phaseElapsedSec,
  };
}

export function stepNextClinicalPhase(
  state: ClinicalDirectorState,
): ClinicalDirectorState {
  const next = getNextClinicalPhase(state.phase);
  return {
    ...state,
    phase: next,
    phaseElapsedSec: 0,
    transitionCount: state.transitionCount + 1,
  };
}

export function advanceClinicalDirector(
  state: ClinicalDirectorState,
  rawDtSec: number,
): { state: ClinicalDirectorState; phaseChanged: boolean } {
  const dt = Number.isFinite(rawDtSec)
    ? Math.max(0, Math.min(MAX_DIRECTOR_DT_SEC, rawDtSec))
    : 0;

  if (dt <= 0) {
    return { state, phaseChanged: false };
  }

  const nextTotal = state.totalElapsedSec + dt;
  const nextPhaseElapsed = state.phaseElapsedSec + dt;

  if (state.autoCycle && nextPhaseElapsed >= state.cycleDurationSec) {
    const nextPhase = getNextClinicalPhase(state.phase);
    return {
      state: {
        ...state,
        phase: nextPhase,
        phaseElapsedSec: nextPhaseElapsed - state.cycleDurationSec,
        totalElapsedSec: nextTotal,
        transitionCount: state.transitionCount + 1,
      },
      phaseChanged: true,
    };
  }

  return {
    state: {
      ...state,
      phaseElapsedSec: nextPhaseElapsed,
      totalElapsedSec: nextTotal,
    },
    phaseChanged: false,
  };
}

export function evaluateClinicalChoreography(
  state: ClinicalDirectorState,
): ClinicalChoreographyPose {
  const t = state.totalElapsedSec;
  const pt = state.phaseElapsedSec;
  const breatheDoctor = Math.sin(t * 1.95) * 0.5 + 0.5;
  const breatheNurse = Math.sin(t * 2.15 + 1.1) * 0.5 + 0.5;

  switch (state.phase) {
    case 'ward_rounds': {
      return {
        phase: 'ward_rounds',
        cardiologist: {
          leanForward: 0.08 + 0.03 * Math.sin(t * 1.1),
          headYaw: -0.08 + 0.14 * Math.sin(t * 0.72),
          headPitch: -0.06 + 0.05 * Math.sin(t * 0.9),
          stylusAimWeight: 0.22,
          stylusLift: 0.24 + 0.05 * Math.sin(t * 1.4),
          consoleTapWeight: 0.55 + 0.25 * Math.sin(t * 2.2),
          nodWeight: 0.15 * Math.sin(t * 1.6),
          breathing: breatheDoctor,
        },
        nurse: {
          leanForward: 0.06,
          headYaw: 0.10 + 0.12 * Math.sin(t * 0.65 + 0.8),
          headPitch: -0.08 + 0.05 * Math.cos(t * 0.85),
          tabletRaise: 0.42 + 0.04 * Math.sin(t * 1.3),
          scanCheckWeight: 0.18,
          breathing: breatheNurse,
        },
        ctScanHalo: {
          activeWeight: 0.16,
          sweepY: 0.15 + 0.16 * Math.sin(t * 0.6),
          ringSpinAngle: t * 0.35,
          laserIntensity: 0.14,
        },
        ecgOrbit: {
          colorMode: 'cyan',
          orbitAngle: t * 0.48,
          pulsePhase: (t * 0.72) % 1,
          glowIntensity: 0.72,
        },
        consoleBeacon: {
          alertPulse: 0,
          emeraldConfirm: 0.22,
          screenMode: 'baseline',
        },
        stabilizationHalo: {
          activeWeight: 0,
          wavePhase: 0,
          opacity: 0,
        },
        overheadArm: {
          pitchOffset: 0.04 * Math.sin(t * 0.6),
          yawOffset: 0.06 * Math.sin(t * 0.45),
          sensorGlow: 0.48,
        },
      };
    }

    case 'ct_scan': {
      // Smooth continuous vertical MRI/CT laser sweep across beating heart (-1.05 .. +1.55)
      const sweepWave = Math.sin(pt * 1.55 - Math.PI * 0.25);
      const sweepY = 0.24 + sweepWave * 1.24;
      return {
        phase: 'ct_scan',
        cardiologist: {
          leanForward: 0.16,
          headYaw: -0.18 + 0.06 * Math.sin(t * 1.1),
          headPitch: 0.04 + 0.08 * sweepWave,
          stylusAimWeight: 1.0,
          stylusLift: 0.86 + 0.08 * Math.sin(t * 2.1),
          consoleTapWeight: 0.28,
          nodWeight: 0.08 * Math.sin(t * 1.4),
          breathing: breatheDoctor,
        },
        nurse: {
          leanForward: 0.12,
          headYaw: 0.22 + 0.06 * Math.sin(t * 0.9),
          headPitch: 0.12 + 0.08 * sweepWave,
          tabletRaise: 0.62,
          scanCheckWeight: 0.95,
          breathing: breatheNurse,
        },
        ctScanHalo: {
          activeWeight: 1.0,
          sweepY,
          ringSpinAngle: t * 1.45,
          laserIntensity: 0.95 + 0.05 * Math.sin(t * 8.0),
        },
        ecgOrbit: {
          colorMode: 'scan',
          orbitAngle: t * 0.85,
          pulsePhase: (t * 0.95) % 1,
          glowIntensity: 0.96,
        },
        consoleBeacon: {
          alertPulse: 0,
          emeraldConfirm: 0.12,
          screenMode: 'ct_slice',
        },
        stabilizationHalo: {
          activeWeight: 0,
          wavePhase: 0,
          opacity: 0,
        },
        overheadArm: {
          pitchOffset: 0.22 + 0.06 * sweepWave,
          yawOffset: -0.14,
          sensorGlow: 1.0,
        },
      };
    }

    case 'arrhythmia_alert': {
      const alertPulse = 0.5 + 0.5 * Math.sin(t * 8.4);
      return {
        phase: 'arrhythmia_alert',
        cardiologist: {
          leanForward: 0.28 + 0.04 * Math.sin(t * 3.2),
          headYaw: -0.14 + 0.10 * Math.sin(t * 2.0),
          headPitch: -0.12,
          stylusAimWeight: 0.45,
          stylusLift: 0.52 + 0.08 * Math.sin(t * 4.5),
          consoleTapWeight: 0.95,
          nodWeight: 0.04 * Math.sin(t * 4.0),
          breathing: Math.sin(t * 3.1) * 0.5 + 0.5,
        },
        nurse: {
          leanForward: 0.26 + 0.03 * Math.cos(t * 3.0),
          headYaw: 0.18 + 0.08 * Math.sin(t * 2.2),
          headPitch: -0.05,
          tabletRaise: 0.78 + 0.06 * Math.sin(t * 3.8),
          scanCheckWeight: 0.65,
          breathing: Math.sin(t * 3.3 + 0.7) * 0.5 + 0.5,
        },
        ctScanHalo: {
          activeWeight: 0.34,
          sweepY: 0.08 + 0.18 * Math.sin(t * 3.6),
          ringSpinAngle: t * 2.2,
          laserIntensity: 0.42 + 0.25 * alertPulse,
        },
        ecgOrbit: {
          colorMode: 'amber',
          orbitAngle: t * 1.45,
          pulsePhase: (t * 1.95) % 1,
          glowIntensity: 0.85 + 0.15 * alertPulse,
        },
        consoleBeacon: {
          alertPulse,
          emeraldConfirm: 0,
          screenMode: 'alert',
        },
        stabilizationHalo: {
          activeWeight: 0,
          wavePhase: 0,
          opacity: 0,
        },
        overheadArm: {
          pitchOffset: 0.14 + 0.05 * alertPulse,
          yawOffset: -0.08,
          sensorGlow: 0.75 + 0.25 * alertPulse,
        },
      };
    }

    case 'sinus_restored': {
      const wavePhase = (pt * 0.68) % 1;
      return {
        phase: 'sinus_restored',
        cardiologist: {
          leanForward: 0.10,
          headYaw: -0.04 + 0.08 * Math.sin(t * 0.8),
          headPitch: -0.08 + 0.10 * Math.sin(t * 2.4),
          stylusAimWeight: 0.12,
          stylusLift: 0.34,
          consoleTapWeight: 0.82,
          nodWeight: 0.55 + 0.45 * Math.sin(t * 2.6),
          breathing: breatheDoctor,
        },
        nurse: {
          leanForward: 0.08,
          headYaw: 0.08 + 0.08 * Math.sin(t * 0.75 + 0.5),
          headPitch: -0.04 + 0.08 * Math.sin(t * 2.2),
          tabletRaise: 0.56,
          scanCheckWeight: 0.32,
          breathing: breatheNurse,
        },
        ctScanHalo: {
          activeWeight: 0.22,
          sweepY: 0.12,
          ringSpinAngle: t * 0.45,
          laserIntensity: 0.22,
        },
        ecgOrbit: {
          colorMode: 'emerald',
          orbitAngle: t * 0.62,
          pulsePhase: (t * 0.85) % 1,
          glowIntensity: 0.94,
        },
        consoleBeacon: {
          alertPulse: 0,
          emeraldConfirm: 0.92 + 0.08 * Math.sin(t * 3.0),
          screenMode: 'signoff',
        },
        stabilizationHalo: {
          activeWeight: 1.0,
          wavePhase,
          opacity: Math.max(0.08, (1 - wavePhase) * 0.72),
        },
        overheadArm: {
          pitchOffset: -0.04,
          yawOffset: 0.04 * Math.sin(t * 0.5),
          sensorGlow: 0.82,
        },
      };
    }
  }
}
