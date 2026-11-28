import {
  calculateMeanArterialPressure,
  calculateNews2,
} from './triageNews2Engine';
import type {
  ConsciousnessLevel,
  News2RiskLevel,
  VitalSigns,
} from './types';

export type CardiacRhythmId =
  | 'NSR'
  | 'V_FIB'
  | 'V_TACH'
  | 'BRADYCARDIA'
  | 'SEPTIC_SHOCK';

export type DefibState =
  | 'STANDBY'
  | 'CHARGING'
  | 'READY_200J'
  | 'SHOCK_DELIVERED';

export type AclsDrugId =
  | 'EPINEPHRINE'
  | 'AMIODARONE'
  | 'ATROPINE'
  | 'NOREPINEPHRINE';

export type CardiacPhaseName =
  | 'DIASTOLE'
  | 'P_WAVE_ATRIAL'
  | 'QRS_SYSTOLE'
  | 'T_WAVE_REPOL'
  | 'CHAOTIC_FIBRILLATION';

export type AnatomyHotspotId =
  | 'left_ventricle'
  | 'aortic_arch'
  | 'sa_node'
  | 'coronary_lad';

export interface RhythmClinicalBaseline {
  id: CardiacRhythmId;
  label: string;
  shortLabel: string;
  clinicalSummary: string;
  heartRateBpm: number;
  systolicBp: number;
  diastolicBp: number;
  spo2Percent: number;
  ejectionFractionPct: number;
  cardiacOutputLMin: number;
  respirationRate: number;
  temperatureC: number;
  consciousness: ConsciousnessLevel;
  supplementalO2: boolean;
  isCodeBlue: boolean;
  isShockable: boolean;
  basePerfusionNorm: number;
}

export interface CardiacHemodynamics {
  heartRateBpm: number;
  systolicBp: number;
  diastolicBp: number;
  mapMmHg: number;
  spo2Percent: number;
  ejectionFractionPct: number;
  cardiacOutputLMin: number;
  respirationRate: number;
  temperatureC: number;
  consciousness: ConsciousnessLevel;
  supplementalO2: boolean;
  news2Score: number;
  news2RiskLevel: News2RiskLevel;
  perfusionNorm: number; // 0..1 oxygenation / coronary perfusion index
}

export interface DefibrillatorTelemetry {
  state: DefibState;
  targetJoules: number;
  currentJoules: number;
  chargeProgress: number; // 0..1
  shockCount: number;
  lastShockTimeSec: number | null;
  shockArcIntensity: number; // 0..1 decaying 3D lightning discharge envelope
  roscActive: boolean;
  roscProgress: number; // 0..1 post-shock ROSC recovery trajectory
  roscBannerText: string | null;
}

export interface AclsDrugSpec {
  id: AclsDrugId;
  name: string;
  doseLabel: string;
  drugClass: string;
  primaryIndication: string;
}

export interface AclsAuditEvent {
  id: string;
  timeSec: number;
  category: 'rhythm' | 'defib' | 'rosc' | 'drug' | 'warning';
  title: string;
  detail: string;
}

export interface CardiacSimulatorState {
  rhythm: CardiacRhythmId;
  hemodynamics: CardiacHemodynamics;
  roscStartHemodynamics: CardiacHemodynamics | null;
  targetHemodynamics: CardiacHemodynamics;
  defib: DefibrillatorTelemetry;
  pushedDrugs: AclsDrugId[];
  eventLog: AclsAuditEvent[];
  simTimeSec: number;
}

export interface CardiacCycleSample {
  timeSec: number;
  cyclePhase: number; // 0..1 within current cardiac cycle
  phaseName: CardiacPhaseName;
  atrialContraction: number; // 0..1 P-wave atrial systole
  ventricularSystole: number; // 0..1 QRS-driven ventricular mechanical squeeze
  repolarizationNorm: number; // 0..1 T-wave ventricular relaxation
  fibrillationQuiver: number; // 0..1 chaotic myocardial wall quiver
  purkinjeWaveProgress: number; // 0..1 SA -> AV -> Bundle of His -> Purkinje sweep
  saNodeGlow: number; // 0..1
  avNodeGlow: number; // 0..1
  hisBundleGlow: number; // 0..1
  purkinjeGlow: number; // 0..1
  coronaryFlush: number; // 0..1 diastolic coronary arterial filling pulse
  ecgMv: number; // Synchronized Lead-II ECG sample in millivolts
}

export interface AnatomyHotspotMetadata {
  id: AnatomyHotspotId;
  name: string;
  code: string;
  role: string;
  clinicalMetricLabel: string;
  position: [number, number, number];
}

export const DEFIB_TARGET_JOULES = 200;
export const DEFIB_CHARGE_DURATION_SEC = 1.6;
export const DEFIB_ARC_DURATION_SEC = 2.2;
export const ROSC_RECOVERY_DURATION_SEC = 4.5;

export const RHYTHM_BASELINES: Record<CardiacRhythmId, RhythmClinicalBaseline> = {
  NSR: {
    id: 'NSR',
    label: 'Normal Sinus Rhythm',
    shortLabel: 'Sinus 72 BPM',
    clinicalSummary: 'Organized SA-to-Purkinje depolarization with optimal systemic perfusion.',
    heartRateBpm: 72,
    systolicBp: 120,
    diastolicBp: 76,
    spo2Percent: 98,
    ejectionFractionPct: 62,
    cardiacOutputLMin: 5.2,
    respirationRate: 16,
    temperatureC: 36.8,
    consciousness: 'A',
    supplementalO2: false,
    isCodeBlue: false,
    isShockable: false,
    basePerfusionNorm: 1.0,
  },
  V_FIB: {
    id: 'V_FIB',
    label: 'Ventricular Fibrillation (CODE BLUE)',
    shortLabel: 'V-FIB (CODE BLUE)',
    clinicalSummary: 'Chaotic re-entrant ventricular quivering; zero mechanical output. Immediate 200J biphasic shock indicated.',
    heartRateBpm: 0,
    systolicBp: 0,
    diastolicBp: 0,
    spo2Percent: 68,
    ejectionFractionPct: 4,
    cardiacOutputLMin: 0.0,
    respirationRate: 6,
    temperatureC: 36.2,
    consciousness: 'U',
    supplementalO2: true,
    isCodeBlue: true,
    isShockable: true,
    basePerfusionNorm: 0.1,
  },
  V_TACH: {
    id: 'V_TACH',
    label: 'Pulseless Ventricular Tachycardia',
    shortLabel: 'V-Tach 188',
    clinicalSummary: 'Rapid wide-complex ventricular tachycardia with critical loss of diastolic filling. Shockable ACLS rhythm.',
    heartRateBpm: 188,
    systolicBp: 62,
    diastolicBp: 38,
    spo2Percent: 82,
    ejectionFractionPct: 18,
    cardiacOutputLMin: 1.4,
    respirationRate: 28,
    temperatureC: 36.5,
    consciousness: 'P',
    supplementalO2: true,
    isCodeBlue: true,
    isShockable: true,
    basePerfusionNorm: 0.34,
  },
  BRADYCARDIA: {
    id: 'BRADYCARDIA',
    label: 'Symptomatic Sinus Bradycardia',
    shortLabel: 'Bradycardia 36',
    clinicalSummary: 'Profound SA nodal slowing causing hypotension and hypoperfusion. First-line rescue: Atropine 1mg IV.',
    heartRateBpm: 36,
    systolicBp: 84,
    diastolicBp: 50,
    spo2Percent: 91,
    ejectionFractionPct: 48,
    cardiacOutputLMin: 2.5,
    respirationRate: 14,
    temperatureC: 36.4,
    consciousness: 'V',
    supplementalO2: true,
    isCodeBlue: false,
    isShockable: false,
    basePerfusionNorm: 0.56,
  },
  SEPTIC_SHOCK: {
    id: 'SEPTIC_SHOCK',
    label: 'Hyperdynamic Septic Shock',
    shortLabel: 'Septic Shock',
    clinicalSummary: 'Compensatory tachycardia (134 BPM) with refractory vasodilatory hypotension (MAP 52 mmHg). First-line: Norepinephrine.',
    heartRateBpm: 134,
    systolicBp: 76,
    diastolicBp: 40,
    spo2Percent: 89,
    ejectionFractionPct: 54,
    cardiacOutputLMin: 3.6,
    respirationRate: 28,
    temperatureC: 39.4,
    consciousness: 'C',
    supplementalO2: true,
    isCodeBlue: false,
    isShockable: false,
    basePerfusionNorm: 0.46,
  },
};

export const ACLS_DRUG_CATALOG: Record<AclsDrugId, AclsDrugSpec> = {
  EPINEPHRINE: {
    id: 'EPINEPHRINE',
    name: 'Epinephrine',
    doseLabel: '1mg IV Push',
    drugClass: 'Alpha/Beta-1 Agonist',
    primaryIndication: 'Cardiac arrest perfusion & profound inotropic/chronotropic support',
  },
  AMIODARONE: {
    id: 'AMIODARONE',
    name: 'Amiodarone',
    doseLabel: '300mg IV Bolus',
    drugClass: 'Class III Antiarrhythmic',
    primaryIndication: 'Stabilizes V-Tach & refractory shockable V-Fib myocardium',
  },
  ATROPINE: {
    id: 'ATROPINE',
    name: 'Atropine',
    doseLabel: '1mg IV Push',
    drugClass: 'Antimuscarinic Vagolytic',
    primaryIndication: 'First-line ACLS rescue for symptomatic Bradycardia',
  },
  NOREPINEPHRINE: {
    id: 'NOREPINEPHRINE',
    name: 'Norepinephrine',
    doseLabel: '0.1 mcg/kg/min IV',
    drugClass: 'Alpha-1 Vasopressor',
    primaryIndication: 'First-line vasopressor restoring MAP >= 65 mmHg in Septic Shock',
  },
};

export const ANATOMY_HOTSPOTS: AnatomyHotspotMetadata[] = [
  {
    id: 'left_ventricle',
    name: 'Left Ventricle (LV Myocardium)',
    code: 'SNOMED 87878005',
    role: 'Primary high-pressure systemic pump ejecting oxygenated blood through the aortic valve (wall thickness 10–12 mm).',
    clinicalMetricLabel: 'Drives Ejection Fraction (%) & Systolic BP',
    position: [0.42, -0.35, 0.56],
  },
  {
    id: 'aortic_arch',
    name: 'Aortic Arch & Great Vessels',
    code: 'SNOMED 57034009',
    role: 'Elastic arterial trunk distributing cardiac output via Brachiocephalic, Left Common Carotid & Left Subclavian branches.',
    clinicalMetricLabel: 'Sustains Mean Arterial Pressure (MAP)',
    position: [0.08, 1.32, 0.08],
  },
  {
    id: 'sa_node',
    name: 'SA / AV Conduction System',
    code: 'SNOMED 2777001',
    role: 'Intrinsic cardiac pacemaker initiating P-wave atrial systole and firing down Bundle of His & Purkinje fibers.',
    clinicalMetricLabel: 'Sets Intrinsic Sinus Rate (60–100 BPM)',
    position: [-0.62, 0.56, 0.32],
  },
  {
    id: 'coronary_lad',
    name: 'Left Anterior Descending (LAD)',
    code: 'SNOMED 59438005',
    role: 'Epicardial coronary artery supplying ~50% of left ventricular myocardium; peak perfusion occurs during diastole.',
    clinicalMetricLabel: 'Myocardial O2 Supply / Perfusion Index',
    position: [0.06, -0.05, 0.72],
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export function buildHemodynamics(params: {
  heartRateBpm: number;
  systolicBp: number;
  diastolicBp: number;
  spo2Percent: number;
  ejectionFractionPct: number;
  cardiacOutputLMin: number;
  respirationRate: number;
  temperatureC: number;
  consciousness: ConsciousnessLevel;
  supplementalO2: boolean;
  perfusionNorm: number;
}): CardiacHemodynamics {
  const heartRateBpm = Math.round(clamp(params.heartRateBpm, 0, 240));
  const systolicBp = Math.round(clamp(params.systolicBp, 0, 240));
  const diastolicBp = Math.round(clamp(params.diastolicBp, 0, 150));
  const mapMmHg =
    systolicBp === 0 && diastolicBp === 0
      ? 0
      : calculateMeanArterialPressure(systolicBp, diastolicBp);
  const spo2Percent = Math.round(clamp(params.spo2Percent, 50, 100));
  const ejectionFractionPct = Math.round(clamp(params.ejectionFractionPct, 0, 80));
  const cardiacOutputLMin = round1(clamp(params.cardiacOutputLMin, 0, 11));
  const respirationRate = Math.round(clamp(params.respirationRate, 4, 48));
  const temperatureC = round1(clamp(params.temperatureC, 34.0, 41.5));

  const vitalsForNews2: VitalSigns = {
    respirationRate,
    spo2: spo2Percent,
    spo2Scale: 1,
    supplementalO2: params.supplementalO2,
    systolicBp,
    diastolicBp,
    heartRate: heartRateBpm,
    consciousness: params.consciousness,
    temperatureC,
  };
  const news2 = calculateNews2(vitalsForNews2);

  return {
    heartRateBpm,
    systolicBp,
    diastolicBp,
    mapMmHg,
    spo2Percent,
    ejectionFractionPct,
    cardiacOutputLMin,
    respirationRate,
    temperatureC,
    consciousness: params.consciousness,
    supplementalO2: params.supplementalO2,
    news2Score: news2.totalScore,
    news2RiskLevel: news2.riskLevel,
    perfusionNorm: round1(clamp(params.perfusionNorm, 0.05, 1.0)),
  };
}

export function hemodynamicsFromBaseline(
  rhythm: CardiacRhythmId
): CardiacHemodynamics {
  const b = RHYTHM_BASELINES[rhythm];
  return buildHemodynamics({
    heartRateBpm: b.heartRateBpm,
    systolicBp: b.systolicBp,
    diastolicBp: b.diastolicBp,
    spo2Percent: b.spo2Percent,
    ejectionFractionPct: b.ejectionFractionPct,
    cardiacOutputLMin: b.cardiacOutputLMin,
    respirationRate: b.respirationRate,
    temperatureC: b.temperatureC,
    consciousness: b.consciousness,
    supplementalO2: b.supplementalO2,
    perfusionNorm: b.basePerfusionNorm,
  });
}

function formatEventId(prefix: string, simTimeSec: number, count: number): string {
  return `${prefix}-${Math.round(simTimeSec * 100)}-${count}`;
}

function prependEvent(
  log: AclsAuditEvent[],
  event: AclsAuditEvent
): AclsAuditEvent[] {
  return [event, ...log].slice(0, 12);
}

export function createInitialCardiacState(): CardiacSimulatorState {
  const initialHemo = hemodynamicsFromBaseline('NSR');
  return {
    rhythm: 'NSR',
    hemodynamics: initialHemo,
    roscStartHemodynamics: null,
    targetHemodynamics: initialHemo,
    defib: {
      state: 'STANDBY',
      targetJoules: DEFIB_TARGET_JOULES,
      currentJoules: 0,
      chargeProgress: 0,
      shockCount: 0,
      lastShockTimeSec: null,
      shockArcIntensity: 0,
      roscActive: false,
      roscProgress: 0,
      roscBannerText: null,
    },
    pushedDrugs: [],
    eventLog: [
      {
        id: 'init-0-0',
        timeSec: 0,
        category: 'rhythm',
        title: 'Digital Twin Online — Normal Sinus Rhythm',
        detail: '72 BPM • BP 120/76 (MAP 91) • SpO2 98% • EF 62% • CO 5.2 L/min',
      },
    ],
    simTimeSec: 0,
  };
}

export function triggerCardiacRhythm(
  state: CardiacSimulatorState,
  rhythm: CardiacRhythmId,
  simTimeSec = state.simTimeSec
): CardiacSimulatorState {
  const baseline = RHYTHM_BASELINES[rhythm];
  const nextHemo = hemodynamicsFromBaseline(rhythm);

  const nextLog = prependEvent(state.eventLog, {
    id: formatEventId('rhythm', simTimeSec, state.eventLog.length),
    timeSec: simTimeSec,
    category: 'rhythm',
    title: baseline.isCodeBlue
      ? `CODE BLUE TRIGGERED: ${baseline.label}`
      : `Rhythm Changed: ${baseline.label}`,
    detail: `HR ${nextHemo.heartRateBpm} bpm • MAP ${nextHemo.mapMmHg} mmHg • SpO2 ${nextHemo.spo2Percent}% • CO ${nextHemo.cardiacOutputLMin.toFixed(1)} L/min`,
  });

  return {
    ...state,
    rhythm,
    hemodynamics: nextHemo,
    roscStartHemodynamics: null,
    targetHemodynamics: nextHemo,
    defib: {
      ...state.defib,
      roscActive: false,
      roscProgress: 0,
      roscBannerText: null,
      shockArcIntensity: 0,
      state:
        state.defib.state === 'SHOCK_DELIVERED' ? 'STANDBY' : state.defib.state,
    },
    eventLog: nextLog,
    simTimeSec,
  };
}

export function startDefibCharge(
  state: CardiacSimulatorState,
  simTimeSec = state.simTimeSec
): CardiacSimulatorState {
  if (state.defib.state === 'CHARGING' || state.defib.state === 'READY_200J') {
    return state;
  }

  const nextLog = prependEvent(state.eventLog, {
    id: formatEventId('charge', simTimeSec, state.eventLog.length),
    timeSec: simTimeSec,
    category: 'defib',
    title: `Defibrillator Charging -> ${DEFIB_TARGET_JOULES}J Biphasic`,
    detail: RHYTHM_BASELINES[state.rhythm].isShockable
      ? 'Shockable arrest rhythm verified. Stand clear of patient bed.'
      : `Non-shockable rhythm (${RHYTHM_BASELINES[state.rhythm].shortLabel}) — verify ACLS indication before discharge.`,
  });

  return {
    ...state,
    defib: {
      ...state.defib,
      state: 'CHARGING',
      currentJoules: 0,
      chargeProgress: 0,
      shockArcIntensity: 0,
    },
    eventLog: nextLog,
    simTimeSec,
  };
}

export function deliverDefibShock(
  state: CardiacSimulatorState,
  simTimeSec = state.simTimeSec
): CardiacSimulatorState {
  if (state.defib.state !== 'READY_200J') {
    return state;
  }

  const nextShockCount = state.defib.shockCount + 1;
  const wasShockable = RHYTHM_BASELINES[state.rhythm].isShockable;

  if (wasShockable) {
    // Immediate post-shock ROSC initial hemodynamic state -> smoothly recovers to stable NSR (HR 78, MAP 78, SpO2 98%)
    const immediateRoscHemo = buildHemodynamics({
      heartRateBpm: 76,
      systolicBp: 108,
      diastolicBp: 63,
      spo2Percent: 95,
      ejectionFractionPct: 55,
      cardiacOutputLMin: 4.6,
      respirationRate: 18,
      temperatureC: 36.6,
      consciousness: 'A',
      supplementalO2: true,
      perfusionNorm: 0.85,
    });

    const settledRoscHemo = buildHemodynamics({
      heartRateBpm: 78,
      systolicBp: 112,
      diastolicBp: 61, // MAP = round((112 + 122)/3) = 78 mmHg
      spo2Percent: 98,
      ejectionFractionPct: 58,
      cardiacOutputLMin: 4.9,
      respirationRate: 16,
      temperatureC: 36.7,
      consciousness: 'A',
      supplementalO2: false,
      perfusionNorm: 0.96,
    });

    const nextLog = prependEvent(state.eventLog, {
      id: formatEventId('rosc', simTimeSec, state.eventLog.length + 1),
      timeSec: simTimeSec,
      category: 'rosc',
      title: `ROSC ACHIEVED — Sinus Rhythm Restored (Shock #${nextShockCount})`,
      detail: `200J biphasic discharge reset ${state.rhythm} -> NSR 78 BPM • MAP 78 mmHg • SpO2 98%`,
    });

    return {
      ...state,
      rhythm: 'NSR',
      hemodynamics: immediateRoscHemo,
      roscStartHemodynamics: immediateRoscHemo,
      targetHemodynamics: settledRoscHemo,
      defib: {
        ...state.defib,
        state: 'SHOCK_DELIVERED',
        currentJoules: 0,
        chargeProgress: 0,
        shockCount: nextShockCount,
        lastShockTimeSec: simTimeSec,
        shockArcIntensity: 1.0,
        roscActive: true,
        roscProgress: 0.0,
        roscBannerText: `ROSC RESTORED — 200J BIPHASIC SHOCK #${nextShockCount} SUCCESSFUL`,
      },
      eventLog: nextLog,
      simTimeSec,
    };
  }

  // Non-shockable discharge: logs clinical safety warning, preserves rhythm with brief shock arc
  const nextLog = prependEvent(state.eventLog, {
    id: formatEventId('warn', simTimeSec, state.eventLog.length),
    timeSec: simTimeSec,
    category: 'warning',
    title: `Shock #${nextShockCount} Delivered on Non-Shockable Rhythm (${state.rhythm})`,
    detail: 'ACLS Advisory: Defibrillation is indicated for V-Fib / Pulseless V-Tach. Use IV pharmacotherapy for Bradycardia / Septic Shock.',
  });

  return {
    ...state,
    defib: {
      ...state.defib,
      state: 'SHOCK_DELIVERED',
      currentJoules: 0,
      chargeProgress: 0,
      shockCount: nextShockCount,
      lastShockTimeSec: simTimeSec,
      shockArcIntensity: 1.0,
    },
    eventLog: nextLog,
    simTimeSec,
  };
}

export function administerAclsDrug(
  state: CardiacSimulatorState,
  drugId: AclsDrugId,
  simTimeSec = state.simTimeSec
): CardiacSimulatorState {
  const spec = ACLS_DRUG_CATALOG[drugId];
  const h = state.hemodynamics;
  let nextRhythm: CardiacRhythmId = state.rhythm;
  let nextHemo: CardiacHemodynamics = h;
  let roscBannerText = state.defib.roscBannerText;
  let roscActive = state.defib.roscActive;
  let detail = '';

  switch (drugId) {
    case 'EPINEPHRINE': {
      if (state.rhythm === 'V_FIB') {
        nextHemo = buildHemodynamics({
          ...h,
          spo2Percent: clamp(h.spo2Percent + 4, 50, 100),
          ejectionFractionPct: clamp(h.ejectionFractionPct + 3, 0, 80),
          perfusionNorm: clamp(h.perfusionNorm + 0.14, 0.05, 1.0),
        });
        detail =
          'Alpha-1 vasoconstriction increased coronary perfusion pressure; coarse V-Fib primed for 200J defibrillation.';
      } else if (state.rhythm === 'BRADYCARDIA') {
        nextHemo = buildHemodynamics({
          ...h,
          heartRateBpm: clamp(h.heartRateBpm + 24, 30, 150),
          systolicBp: clamp(h.systolicBp + 18, 60, 190),
          diastolicBp: clamp(h.diastolicBp + 10, 40, 120),
          spo2Percent: clamp(h.spo2Percent + 3, 50, 100),
          ejectionFractionPct: clamp(h.ejectionFractionPct + 6, 10, 75),
          cardiacOutputLMin: clamp(h.cardiacOutputLMin + 1.1, 0, 9.5),
          consciousness: 'A',
          perfusionNorm: clamp(h.perfusionNorm + 0.22, 0.1, 1.0),
        });
        detail = `Beta-1 chronotropy raised HR to ${nextHemo.heartRateBpm} bpm, MAP ${nextHemo.mapMmHg} mmHg, CO ${nextHemo.cardiacOutputLMin.toFixed(1)} L/min.`;
      } else if (state.rhythm === 'SEPTIC_SHOCK') {
        nextHemo = buildHemodynamics({
          ...h,
          heartRateBpm: clamp(h.heartRateBpm + 10, 40, 175),
          systolicBp: clamp(h.systolicBp + 18, 50, 185),
          diastolicBp: clamp(h.diastolicBp + 11, 30, 115),
          spo2Percent: clamp(h.spo2Percent + 3, 50, 100),
          ejectionFractionPct: clamp(h.ejectionFractionPct + 5, 10, 75),
          cardiacOutputLMin: clamp(h.cardiacOutputLMin + 0.9, 0, 9.5),
          perfusionNorm: clamp(h.perfusionNorm + 0.2, 0.1, 1.0),
        });
        detail = `Inopressor push elevated MAP to ${nextHemo.mapMmHg} mmHg & CO to ${nextHemo.cardiacOutputLMin.toFixed(1)} L/min.`;
      } else {
        nextHemo = buildHemodynamics({
          ...h,
          heartRateBpm: clamp(h.heartRateBpm + 16, 40, 210),
          systolicBp: clamp(h.systolicBp + 16, 50, 190),
          diastolicBp: clamp(h.diastolicBp + 8, 35, 120),
          ejectionFractionPct: clamp(h.ejectionFractionPct + 5, 10, 75),
          cardiacOutputLMin: clamp(h.cardiacOutputLMin + 0.8, 0, 9.5),
          perfusionNorm: clamp(h.perfusionNorm + 0.08, 0.1, 1.0),
        });
        detail = `Adrenergic surge: HR ${nextHemo.heartRateBpm} bpm • MAP ${nextHemo.mapMmHg} mmHg • EF ${nextHemo.ejectionFractionPct}%.`;
      }
      break;
    }

    case 'AMIODARONE': {
      if (state.rhythm === 'V_TACH') {
        // Class III antiarrhythmic stabilizes ventricular ectopy -> converts V-Tach to organized NSR
        nextRhythm = 'NSR';
        nextHemo = buildHemodynamics({
          heartRateBpm: 82,
          systolicBp: 112,
          diastolicBp: 68,
          spo2Percent: 96,
          ejectionFractionPct: 55,
          cardiacOutputLMin: 4.7,
          respirationRate: 18,
          temperatureC: h.temperatureC,
          consciousness: 'A',
          supplementalO2: false,
          perfusionNorm: 0.92,
        });
        roscActive = true;
        roscBannerText = 'V-TACH STABILIZED — AMIODARONE 300mg CHEMICAL CARDIOVERSION TO NSR';
        detail =
          'Prolonged myocardial refractory period; V-Tach 188 BPM converted to organized Sinus Rhythm (82 BPM, MAP 83 mmHg).';
      } else if (state.rhythm === 'V_FIB') {
        nextHemo = buildHemodynamics({
          ...h,
          spo2Percent: clamp(h.spo2Percent + 2, 50, 100),
          perfusionNorm: clamp(h.perfusionNorm + 0.08, 0.05, 1.0),
        });
        detail =
          'Membrane-stabilizing antiarrhythmic loaded for shock-refractory V-Fib; deliver 200J biphasic shock.';
      } else {
        nextHemo = buildHemodynamics({
          ...h,
          heartRateBpm: clamp(h.heartRateBpm - 14, 48, 180),
          systolicBp: clamp(h.systolicBp - 4, 60, 180),
          diastolicBp: clamp(h.diastolicBp - 2, 40, 115),
          perfusionNorm: clamp(h.perfusionNorm + 0.04, 0.1, 1.0),
        });
        detail = `Class III rate moderation: HR slowed to ${nextHemo.heartRateBpm} bpm with preserved ventricular stability.`;
      }
      break;
    }

    case 'ATROPINE': {
      if (state.rhythm === 'BRADYCARDIA') {
        // First-line vagolytic rescue restores NSR from symptomatic bradycardia
        nextRhythm = 'NSR';
        nextHemo = buildHemodynamics({
          heartRateBpm: 74,
          systolicBp: 116,
          diastolicBp: 72,
          spo2Percent: 97,
          ejectionFractionPct: 60,
          cardiacOutputLMin: 5.0,
          respirationRate: 16,
          temperatureC: h.temperatureC,
          consciousness: 'A',
          supplementalO2: false,
          perfusionNorm: 0.96,
        });
        roscActive = true;
        roscBannerText = 'BRADYCARDIA RESCUED — ATROPINE 1mg IV RESTORED SINUS 74 BPM';
        detail =
          'Vagal blockade restored SA nodal firing: HR 36 -> 74 BPM • MAP 87 mmHg • SpO2 97% • CO 5.0 L/min.';
      } else if (state.rhythm === 'NSR') {
        nextHemo = buildHemodynamics({
          ...h,
          heartRateBpm: clamp(h.heartRateBpm + 14, 50, 150),
          cardiacOutputLMin: clamp(h.cardiacOutputLMin + 0.4, 0, 9.0),
        });
        detail = `Vagolytic acceleration: Sinus HR elevated to ${nextHemo.heartRateBpm} bpm.`;
      } else {
        detail =
          'Minimal chronotropic utility outside vagally mediated bradycardia; continue primary ACLS pathway.';
      }
      break;
    }

    case 'NOREPINEPHRINE': {
      if (state.rhythm === 'SEPTIC_SHOCK') {
        // First-line SSC vasopressor restores MAP >= 65 mmHg (target ~79 mmHg) and stabilizes baroreceptor tachycardia
        nextHemo = buildHemodynamics({
          heartRateBpm: 102,
          systolicBp: 110,
          diastolicBp: 64, // MAP = round((110 + 128)/3) = 79 mmHg
          spo2Percent: 96,
          ejectionFractionPct: 59,
          cardiacOutputLMin: 4.9,
          respirationRate: 20,
          temperatureC: 38.4,
          consciousness: 'A',
          supplementalO2: true,
          perfusionNorm: 0.9,
        });
        roscActive = true;
        roscBannerText = 'SEPTIC SHOCK HEMODYNAMICS RESTORED — NOREPINEPHRINE MAP 79 mmHg';
        detail =
          'Alpha-1 systemic vasoconstriction restored MAP 52 -> 79 mmHg (>=65 target), SpO2 96%, CO 4.9 L/min, reflex HR 102 BPM.';
      } else if (state.rhythm === 'V_FIB') {
        nextHemo = buildHemodynamics({
          ...h,
          perfusionNorm: clamp(h.perfusionNorm + 0.08, 0.05, 1.0),
        });
        detail =
          'Vasopressor infusion initiated; defibrillation remains mandatory to restore cardiac output in V-Fib.';
      } else {
        nextHemo = buildHemodynamics({
          ...h,
          systolicBp: clamp(h.systolicBp + 22, 60, 195),
          diastolicBp: clamp(h.diastolicBp + 14, 40, 120),
          spo2Percent: clamp(h.spo2Percent + 3, 50, 100),
          ejectionFractionPct: clamp(h.ejectionFractionPct + 4, 10, 76),
          cardiacOutputLMin: clamp(h.cardiacOutputLMin + 0.7, 0, 9.5),
          perfusionNorm: clamp(h.perfusionNorm + 0.16, 0.1, 1.0),
        });
        detail = `Vasopressor support increased MAP to ${nextHemo.mapMmHg} mmHg (BP ${nextHemo.systolicBp}/${nextHemo.diastolicBp}) & CO ${nextHemo.cardiacOutputLMin.toFixed(1)} L/min.`;
      }
      break;
    }
  }

  const nextLog = prependEvent(state.eventLog, {
    id: formatEventId('drug', simTimeSec, state.eventLog.length),
    timeSec: simTimeSec,
    category: 'drug',
    title: `IV Push: ${spec.name} ${spec.doseLabel}`,
    detail,
  });

  return {
    ...state,
    rhythm: nextRhythm,
    hemodynamics: nextHemo,
    roscStartHemodynamics: null,
    targetHemodynamics: nextHemo,
    defib: {
      ...state.defib,
      roscActive,
      roscBannerText,
    },
    pushedDrugs: [drugId, ...state.pushedDrugs.filter((d) => d !== drugId)].slice(
      0,
      4
    ),
    eventLog: nextLog,
    simTimeSec,
  };
}

export function advanceCardiacSimulation(
  state: CardiacSimulatorState,
  dtSec: number
): CardiacSimulatorState {
  const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dtSec) ? dtSec : 0));
  const nextSimTime = state.simTimeSec + safeDt;
  let defib = state.defib;
  let hemodynamics = state.hemodynamics;

  if (defib.state === 'CHARGING') {
    const nextProgress = clamp(
      defib.chargeProgress + safeDt / DEFIB_CHARGE_DURATION_SEC,
      0,
      1
    );
    const nextJoules = Math.round(nextProgress * defib.targetJoules);
    defib = {
      ...defib,
      chargeProgress: nextProgress,
      currentJoules: nextJoules,
      state: nextProgress >= 1 ? 'READY_200J' : 'CHARGING',
    };
  } else if (defib.state === 'SHOCK_DELIVERED') {
    const rawArc = clamp(
      defib.shockArcIntensity - safeDt / DEFIB_ARC_DURATION_SEC,
      0,
      1
    );
    const done = rawArc <= 0.001;
    defib = {
      ...defib,
      shockArcIntensity: done ? 0 : rawArc,
      state: done ? 'STANDBY' : 'SHOCK_DELIVERED',
    };
  }

  // Smooth frame-rate-independent ROSC recovery curve toward targetHemodynamics
  if (defib.roscActive && defib.roscProgress < 1 && state.roscStartHemodynamics) {
    const nextRoscProgress = clamp(
      defib.roscProgress + safeDt / ROSC_RECOVERY_DURATION_SEC,
      0,
      1
    );
    defib = { ...defib, roscProgress: nextRoscProgress };

    const eased = 1 - Math.pow(1 - nextRoscProgress, 3);
    const s = state.roscStartHemodynamics;
    const t = state.targetHemodynamics;
    hemodynamics = buildHemodynamics({
      heartRateBpm: lerp(s.heartRateBpm, t.heartRateBpm, eased),
      systolicBp: lerp(s.systolicBp, t.systolicBp, eased),
      diastolicBp: lerp(s.diastolicBp, t.diastolicBp, eased),
      spo2Percent: lerp(s.spo2Percent, t.spo2Percent, eased),
      ejectionFractionPct: lerp(
        s.ejectionFractionPct,
        t.ejectionFractionPct,
        eased
      ),
      cardiacOutputLMin: lerp(s.cardiacOutputLMin, t.cardiacOutputLMin, eased),
      respirationRate: lerp(s.respirationRate, t.respirationRate, eased),
      temperatureC: lerp(s.temperatureC, t.temperatureC, eased),
      consciousness: nextRoscProgress > 0.35 ? t.consciousness : s.consciousness,
      supplementalO2: nextRoscProgress > 0.7 ? t.supplementalO2 : s.supplementalO2,
      perfusionNorm: lerp(s.perfusionNorm, t.perfusionNorm, eased),
    });
  }

  if (
    defib === state.defib &&
    hemodynamics === state.hemodynamics &&
    safeDt === 0
  ) {
    return state;
  }

  return {
    ...state,
    defib,
    hemodynamics,
    simTimeSec: nextSimTime,
  };
}

function wrappedDelta(phase: number, center: number): number {
  let d = phase - center;
  if (d > 0.5) d -= 1.0;
  if (d < -0.5) d += 1.0;
  return d;
}

function gaussian(phase: number, center: number, width: number): number {
  const d = wrappedDelta(phase, center);
  return Math.exp(-(d * d) / (2 * width * width));
}

/**
 * Computes exact phase-locked electromechanical cardiac cycle & Lead-II ECG mV sample
 * at timestamp `timeSec`. Guarantees 3D chamber systole, Purkinje conduction wave,
 * and Lead-II ECG waveform stay mathematically synchronized to the millisecond.
 */
export function evaluateCardiacCycle(
  timeSec: number,
  rhythm: CardiacRhythmId,
  heartRateBpm: number,
  shockArcIntensity = 0
): CardiacCycleSample {
  const safeTime = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
  const clampedShock = clamp(shockArcIntensity, 0, 1);

  // Biphasic defibrillation discharge artifact overrides ECG during peak discharge
  if (clampedShock > 0.78) {
    const dischargePhase = (1 - clampedShock) / 0.22; // 0..1 across first ~300ms of shock
    const biphasicMv =
      dischargePhase < 0.45
        ? 2.15 * Math.sin((dischargePhase / 0.45) * Math.PI)
        : -1.35 * Math.sin(((dischargePhase - 0.45) / 0.55) * Math.PI);
    return {
      timeSec: safeTime,
      cyclePhase: 0,
      phaseName: 'QRS_SYSTOLE',
      atrialContraction: 0.9,
      ventricularSystole: 1.0,
      repolarizationNorm: 0,
      fibrillationQuiver: 0.2,
      purkinjeWaveProgress: 1.0,
      saNodeGlow: 1.0,
      avNodeGlow: 1.0,
      hisBundleGlow: 1.0,
      purkinjeGlow: 1.0,
      coronaryFlush: 0.95,
      ecgMv: biphasicMv,
    };
  }

  // Ventricular Fibrillation: chaotic high-frequency electrical waves, zero coordinated contraction
  if (rhythm === 'V_FIB') {
    const envelope = 0.68 + 0.32 * Math.sin(2 * Math.PI * 0.48 * safeTime + 0.5);
    const ecgMv =
      envelope *
      (0.36 * Math.sin(2 * Math.PI * 4.7 * safeTime) +
        0.27 * Math.sin(2 * Math.PI * 7.3 * safeTime + 1.1) +
        0.21 * Math.cos(2 * Math.PI * 10.6 * safeTime + 2.4) +
        0.14 * Math.sin(2 * Math.PI * 14.2 * safeTime + 0.3));
    const chaosPhase = (safeTime * 6.5) % 1;
    const quiver = 0.78 + 0.22 * Math.sin(2 * Math.PI * 11.4 * safeTime);

    return {
      timeSec: safeTime,
      cyclePhase: chaosPhase,
      phaseName: 'CHAOTIC_FIBRILLATION',
      atrialContraction: 0.14 + 0.08 * Math.sin(2 * Math.PI * 9.2 * safeTime),
      ventricularSystole: 0.06 + 0.07 * Math.abs(Math.sin(2 * Math.PI * 13.5 * safeTime)),
      repolarizationNorm: 0.05,
      fibrillationQuiver: clamp(quiver, 0, 1),
      purkinjeWaveProgress: chaosPhase,
      saNodeGlow: 0.15 + 0.15 * Math.abs(Math.sin(2 * Math.PI * 5.2 * safeTime)),
      avNodeGlow: 0.12 + 0.18 * Math.abs(Math.cos(2 * Math.PI * 7.9 * safeTime)),
      hisBundleGlow: 0.15 + 0.25 * Math.abs(Math.sin(2 * Math.PI * 11.1 * safeTime)),
      purkinjeGlow: 0.35 + 0.45 * Math.abs(Math.sin(2 * Math.PI * 14.3 * safeTime + 1.0)),
      coronaryFlush: 0.12,
      ecgMv,
    };
  }

  const effectiveBpm = clamp(heartRateBpm || RHYTHM_BASELINES[rhythm].heartRateBpm, 25, 220);
  const periodSec = 60 / effectiveBpm;
  const cyclePhase = (safeTime / periodSec) % 1;

  // Ventricular Tachycardia: wide monomorphic ventricular complexes, absent P waves
  if (rhythm === 'V_TACH') {
    const ecgMv =
      1.32 * gaussian(cyclePhase, 0.36, 0.088) -
      0.92 * gaussian(cyclePhase, 0.56, 0.082) +
      0.06 * Math.sin(2 * Math.PI * 2.1 * safeTime);

    const ventricularSystole = clamp(
      0.68 * gaussian(cyclePhase, 0.46, 0.12),
      0,
      1
    );
    const repolarizationNorm = gaussian(cyclePhase, 0.68, 0.09);

    return {
      timeSec: safeTime,
      cyclePhase,
      phaseName:
        cyclePhase >= 0.25 && cyclePhase < 0.6 ? 'QRS_SYSTOLE' : 'T_WAVE_REPOL',
      atrialContraction: 0.12,
      ventricularSystole,
      repolarizationNorm,
      fibrillationQuiver: 0.28,
      purkinjeWaveProgress: clamp((cyclePhase - 0.18) / 0.46, 0, 1),
      saNodeGlow: 0.18,
      avNodeGlow: 0.28,
      hisBundleGlow: gaussian(cyclePhase, 0.32, 0.09),
      purkinjeGlow: gaussian(cyclePhase, 0.44, 0.12),
      coronaryFlush: 0.28 + 0.14 * (1 - ventricularSystole),
      ecgMv,
    };
  }

  // Organized Supraventricular Rhythms: NSR, BRADYCARDIA, SEPTIC_SHOCK
  const pCenter = rhythm === 'SEPTIC_SHOCK' ? 0.235 : 0.205;
  const pWidth = rhythm === 'BRADYCARDIA' ? 0.024 : 0.028;
  const qCenter = 0.362;
  const rCenter = 0.39;
  const sCenter = 0.418;
  const tCenter = rhythm === 'SEPTIC_SHOCK' ? 0.595 : 0.62;
  const tWidth = rhythm === 'SEPTIC_SHOCK' ? 0.048 : 0.055;

  const pWave = (rhythm === 'SEPTIC_SHOCK' ? 0.21 : 0.17) * gaussian(cyclePhase, pCenter, pWidth);
  const qWave = -0.12 * gaussian(cyclePhase, qCenter, 0.0085);
  const rWave = (rhythm === 'SEPTIC_SHOCK' ? 1.14 : 1.24) * gaussian(cyclePhase, rCenter, 0.0115);
  const sWave = -0.25 * gaussian(cyclePhase, sCenter, 0.0105);
  const tWave = 0.31 * gaussian(cyclePhase, tCenter, tWidth);
  const baselineWander = 0.018 * Math.sin(2 * Math.PI * 0.25 * safeTime);
  const ecgMv = pWave + qWave + rWave + sWave + tWave + baselineWander;

  // Electromechanical coupling: atrial squeeze follows P wave; ventricular squeeze follows QRS R-spike
  const atrialContraction = clamp(gaussian(cyclePhase, pCenter + 0.045, 0.046), 0, 1);
  const ventricularSystole = clamp(
    gaussian(cyclePhase, 0.47, 0.072) * (rhythm === 'BRADYCARDIA' ? 0.85 : 1.0),
    0,
    1
  );
  const repolarizationNorm = clamp(gaussian(cyclePhase, tCenter, 0.068), 0, 1);

  // SA -> AV -> Bundle of His -> Purkinje Fibers electrical wave progress (0..1)
  const purkinjeWaveProgress =
    cyclePhase < 0.14
      ? 0
      : cyclePhase <= 0.52
        ? clamp((cyclePhase - 0.14) / 0.38, 0, 1)
        : Math.max(0, 1 - (cyclePhase - 0.52) / 0.16);

  const saNodeGlow = clamp(gaussian(cyclePhase, pCenter - 0.02, 0.045), 0, 1);
  const avNodeGlow = clamp(gaussian(cyclePhase, 0.31, 0.045), 0, 1);
  const hisBundleGlow = clamp(gaussian(cyclePhase, 0.38, 0.04), 0, 1);
  const purkinjeGlow = clamp(gaussian(cyclePhase, 0.45, 0.062), 0, 1);

  // Coronary perfusion peaks during ventricular diastole (aortic valve closed)
  const coronaryFlush = clamp(
    0.45 + 0.55 * gaussian(cyclePhase, 0.78, 0.16) * (1 - ventricularSystole * 0.55),
    0.15,
    1.0
  );

  let phaseName: CardiacPhaseName = 'DIASTOLE';
  if (cyclePhase >= 0.15 && cyclePhase < 0.32) {
    phaseName = 'P_WAVE_ATRIAL';
  } else if (cyclePhase >= 0.32 && cyclePhase < 0.53) {
    phaseName = 'QRS_SYSTOLE';
  } else if (cyclePhase >= 0.53 && cyclePhase < 0.72) {
    phaseName = 'T_WAVE_REPOL';
  }

  return {
    timeSec: safeTime,
    cyclePhase,
    phaseName,
    atrialContraction,
    ventricularSystole,
    repolarizationNorm,
    fibrillationQuiver: 0,
    purkinjeWaveProgress,
    saNodeGlow,
    avNodeGlow,
    hisBundleGlow,
    purkinjeGlow,
    coronaryFlush,
    ecgMv,
  };
}
