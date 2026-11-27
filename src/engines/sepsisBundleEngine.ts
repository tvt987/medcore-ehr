import type { PatientRecord } from './types';

export type VasopressorTier =
  | 'none'
  | 'dopamine_low_or_dobutamine'
  | 'dopamine_mid_or_epi_norepi_low'
  | 'dopamine_high_or_epi_norepi_high';

export type SepsisMortalityTier =
  | 'low'
  | 'moderate'
  | 'high'
  | 'critical'
  | 'extreme';

export interface SepsisAssessmentInput {
  respirationRate: number; // breaths/min
  systolicBp: number; // mmHg
  diastolicBp: number; // mmHg
  mapMmHg?: number; // optional explicit MAP override
  gcs: number; // Glasgow Coma Scale 3-15
  pao2Fio2Ratio: number; // PaO2/FiO2 ratio mmHg
  onRespiratorySupport: boolean;
  plateletsKUl: number; // x10^3/uL (equivalent to x10^9/L)
  bilirubinMgDl: number; // total bilirubin mg/dL
  vasopressor: VasopressorTier;
  creatinineMgDl: number; // serum creatinine mg/dL
  urineOutputMlDay?: number; // optional 24h urine output mL/day
  serumLactateMmolL: number; // arterial/venous lactate mmol/L
  weightKg: number; // kg for 30 mL/kg crystalloid bolus
  baselineSofa?: number; // pre-illness baseline SOFA (default 0)
}

export interface QsofaCriteria {
  tachypneaRrGe22: boolean;
  hypotensionSbpLe100: boolean;
  alteredMentationGcsLt15: boolean;
}

export interface SofaBreakdown {
  respiration: number; // 0-4
  coagulation: number; // 0-4
  liver: number; // 0-4
  cardiovascular: number; // 0-4
  cns: number; // 0-4
  renal: number; // 0-4
}

export interface Hour1BundleStep {
  id:
    | 'measure_lactate'
    | 'blood_cultures'
    | 'broad_spectrum_abx'
    | 'crystalloid_30ml_kg'
    | 'vasopressors_map_65';
  order: 1 | 2 | 3 | 4 | 5;
  title: string;
  detail: string;
  requiredNow: boolean;
  completed: boolean;
  completedAt: string | null;
}

export interface Hour1BundleCompliance {
  completedCount: number;
  totalCount: number;
  compliancePercent: number;
  allCompleted: boolean;
  remainingStepIds: Hour1BundleStep['id'][];
}

export interface SepsisAssessmentResult {
  qsofaScore: number; // 0-3
  qsofaCriteria: QsofaCriteria;
  qsofaPositive: boolean;
  sofaTotal: number; // 0-24
  baselineSofa: number;
  sofaDelta: number;
  sofaBreakdown: SofaBreakdown;
  mapMmHg: number;
  sepsisAlert: boolean; // SOFA delta >= 2 OR qSOFA >= 2
  septicShockAlert: boolean; // Sepsis-3 + vasopressor + lactate > 2.0
  mortalityRiskTier: SepsisMortalityTier;
  estimatedMortalityRange: string;
  crystalloidBolusMl: number;
  hour1BundleRequired: boolean;
  clinicalSummary: string;
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number.`);
  }
}

/**
 * Computes qSOFA (Quick Sequential Organ Failure Assessment, 0-3) per Sepsis-3 (JAMA 2016).
 */
export function calculateQsofa(params: {
  respirationRate: number;
  systolicBp: number;
  gcs: number;
}): { score: number; criteria: QsofaCriteria; positive: boolean } {
  assertFinite(params.respirationRate, 'Respiration rate');
  assertFinite(params.systolicBp, 'Systolic BP');
  assertFinite(params.gcs, 'GCS');

  if (params.gcs < 3 || params.gcs > 15) {
    throw new RangeError('Glasgow Coma Scale (GCS) must be between 3 and 15.');
  }

  const criteria: QsofaCriteria = {
    tachypneaRrGe22: params.respirationRate >= 22,
    hypotensionSbpLe100: params.systolicBp <= 100,
    alteredMentationGcsLt15: params.gcs < 15,
  };

  const score =
    (criteria.tachypneaRrGe22 ? 1 : 0) +
    (criteria.hypotensionSbpLe100 ? 1 : 0) +
    (criteria.alteredMentationGcsLt15 ? 1 : 0);

  return {
    score,
    criteria,
    positive: score >= 2,
  };
}

export function scoreSofaRespiration(
  pao2Fio2Ratio: number,
  onRespiratorySupport: boolean
): number {
  assertFinite(pao2Fio2Ratio, 'PaO2/FiO2 ratio');
  if (pao2Fio2Ratio >= 400) return 0;
  if (pao2Fio2Ratio >= 300) return 1;
  if (pao2Fio2Ratio >= 200) return 2;
  if (!onRespiratorySupport) return 2;
  if (pao2Fio2Ratio >= 100) return 3;
  return 4;
}

export function scoreSofaCoagulation(plateletsKUl: number): number {
  assertFinite(plateletsKUl, 'Platelets');
  if (plateletsKUl >= 150) return 0;
  if (plateletsKUl >= 100) return 1;
  if (plateletsKUl >= 50) return 2;
  if (plateletsKUl >= 20) return 3;
  return 4;
}

export function scoreSofaLiver(bilirubinMgDl: number): number {
  assertFinite(bilirubinMgDl, 'Bilirubin');
  if (bilirubinMgDl < 1.2) return 0;
  if (bilirubinMgDl < 2.0) return 1;
  if (bilirubinMgDl < 6.0) return 2;
  if (bilirubinMgDl < 12.0) return 3;
  return 4;
}

export function scoreSofaCardiovascular(
  mapMmHg: number,
  vasopressor: VasopressorTier
): number {
  assertFinite(mapMmHg, 'MAP');
  if (vasopressor === 'dopamine_high_or_epi_norepi_high') return 4;
  if (vasopressor === 'dopamine_mid_or_epi_norepi_low') return 3;
  if (vasopressor === 'dopamine_low_or_dobutamine') return 2;
  return mapMmHg < 70 ? 1 : 0;
}

export function scoreSofaCns(gcs: number): number {
  assertFinite(gcs, 'GCS');
  if (gcs < 3 || gcs > 15) {
    throw new RangeError('Glasgow Coma Scale (GCS) must be between 3 and 15.');
  }
  if (gcs >= 15) return 0;
  if (gcs >= 13) return 1;
  if (gcs >= 10) return 2;
  if (gcs >= 6) return 3;
  return 4;
}

export function scoreSofaRenal(
  creatinineMgDl: number,
  urineOutputMlDay?: number
): number {
  assertFinite(creatinineMgDl, 'Serum creatinine');
  let score = 0;
  if (creatinineMgDl >= 5.0) score = 4;
  else if (creatinineMgDl >= 3.5) score = 3;
  else if (creatinineMgDl >= 2.0) score = 2;
  else if (creatinineMgDl >= 1.2) score = 1;

  if (urineOutputMlDay !== undefined) {
    assertFinite(urineOutputMlDay, 'Urine output');
    if (urineOutputMlDay < 200) score = Math.max(score, 4);
    else if (urineOutputMlDay < 500) score = Math.max(score, 3);
  }
  return score;
}

/**
 * Evaluates full Sepsis-3 criteria (qSOFA 0-3 + SOFA 0-24 + Delta + Mortality Tier + Hour-1 Bundle triggers).
 */
export function assessSepsis3(
  input: SepsisAssessmentInput
): SepsisAssessmentResult {
  assertFinite(input.weightKg, 'Weight');
  assertFinite(input.serumLactateMmolL, 'Serum lactate');
  if (input.weightKg <= 0) {
    throw new RangeError('Patient weight must be positive.');
  }

  const mapMmHg =
    input.mapMmHg !== undefined
      ? Math.round(input.mapMmHg)
      : Math.round((input.systolicBp + 2 * input.diastolicBp) / 3);

  const qsofa = calculateQsofa({
    respirationRate: input.respirationRate,
    systolicBp: input.systolicBp,
    gcs: input.gcs,
  });

  const sofaBreakdown: SofaBreakdown = {
    respiration: scoreSofaRespiration(
      input.pao2Fio2Ratio,
      input.onRespiratorySupport
    ),
    coagulation: scoreSofaCoagulation(input.plateletsKUl),
    liver: scoreSofaLiver(input.bilirubinMgDl),
    cardiovascular: scoreSofaCardiovascular(mapMmHg, input.vasopressor),
    cns: scoreSofaCns(input.gcs),
    renal: scoreSofaRenal(input.creatinineMgDl, input.urineOutputMlDay),
  };

  const sofaTotal =
    sofaBreakdown.respiration +
    sofaBreakdown.coagulation +
    sofaBreakdown.liver +
    sofaBreakdown.cardiovascular +
    sofaBreakdown.cns +
    sofaBreakdown.renal;

  const baselineSofa = Math.max(0, Math.min(24, Math.round(input.baselineSofa ?? 0)));
  const sofaDelta = Math.max(0, sofaTotal - baselineSofa);

  const sepsisAlert = sofaDelta >= 2 || qsofa.positive;
  const septicShockAlert =
    sepsisAlert &&
    input.vasopressor !== 'none' &&
    input.serumLactateMmolL > 2.0;

  let mortalityRiskTier: SepsisMortalityTier;
  let estimatedMortalityRange: string;
  if (sofaTotal >= 15) {
    mortalityRiskTier = 'extreme';
    estimatedMortalityRange = '> 80% ICU Mortality';
  } else if (sofaTotal >= 10) {
    mortalityRiskTier = 'critical';
    estimatedMortalityRange = '40–60% ICU Mortality';
  } else if (sofaTotal >= 6) {
    mortalityRiskTier = 'high';
    estimatedMortalityRange = '15–33% ICU Mortality';
  } else if (sofaTotal >= 2 || qsofa.positive) {
    mortalityRiskTier = 'moderate';
    estimatedMortalityRange = '~10% Hospital Mortality';
  } else {
    mortalityRiskTier = 'low';
    estimatedMortalityRange = '< 5% Baseline Risk';
  }

  const crystalloidBolusMl = Math.round(input.weightKg * 30);
  const hour1BundleRequired = sepsisAlert || input.serumLactateMmolL >= 4.0;

  const clinicalSummary = septicShockAlert
    ? `SEPTIC SHOCK ALERT: SOFA ${sofaTotal} (delta +${sofaDelta}), qSOFA ${qsofa.score}/3, Lactate ${input.serumLactateMmolL.toFixed(1)} mmol/L on vasopressors. Execute Surviving Sepsis Hour-1 Bundle immediately.`
    : sepsisAlert
      ? `SEPSIS-3 ALERT: Acute organ dysfunction detected (SOFA ${sofaTotal}, delta +${sofaDelta}; qSOFA ${qsofa.score}/3). Initiate Hour-1 Bundle (cultures, broad-spectrum IV antimicrobials, ${crystalloidBolusMl} mL crystalloid if hypotensive).`
      : `Low Sepsis-3 Probability: SOFA ${sofaTotal} (delta +${sofaDelta}), qSOFA ${qsofa.score}/3. Maintain routine NEWS2 surveillance and re-screen if hemodynamics change.`;

  return {
    qsofaScore: qsofa.score,
    qsofaCriteria: qsofa.criteria,
    qsofaPositive: qsofa.positive,
    sofaTotal,
    baselineSofa,
    sofaDelta,
    sofaBreakdown,
    mapMmHg,
    sepsisAlert,
    septicShockAlert,
    mortalityRiskTier,
    estimatedMortalityRange,
    crystalloidBolusMl,
    hour1BundleRequired,
    clinicalSummary,
  };
}

/**
 * Generates the 5-step Surviving Sepsis Campaign (SSC) Hour-1 Clinical Bundle checklist.
 */
export function createHour1BundleSteps(
  input: Pick<
    SepsisAssessmentInput,
    'weightKg' | 'systolicBp' | 'diastolicBp' | 'mapMmHg' | 'serumLactateMmolL' | 'vasopressor'
  >,
  completedMap?: Record<string, string>
): Hour1BundleStep[] {
  const mapMmHg =
    input.mapMmHg !== undefined
      ? Math.round(input.mapMmHg)
      : Math.round((input.systolicBp + 2 * input.diastolicBp) / 3);
  const bolusMl = Math.round(Math.max(1, input.weightKg) * 30);
  const fluidIndicated =
    mapMmHg < 65 || input.systolicBp <= 90 || input.serumLactateMmolL >= 4.0;
  const vasopressorIndicated = mapMmHg < 65 || input.vasopressor !== 'none';

  const makeStep = (
    id: Hour1BundleStep['id'],
    order: Hour1BundleStep['order'],
    title: string,
    detail: string,
    requiredNow: boolean
  ): Hour1BundleStep => {
    const completedAt = completedMap?.[id] ?? null;
    return {
      id,
      order,
      title,
      detail,
      requiredNow,
      completed: Boolean(completedAt),
      completedAt,
    };
  };

  return [
    makeStep(
      'measure_lactate',
      1,
      'Measure Serum Lactate',
      input.serumLactateMmolL > 2.0
        ? `Current ${input.serumLactateMmolL.toFixed(1)} mmol/L (> 2.0) — mandatory repeat measurement within 2–4 hours.`
        : 'Draw initial arterial/venous lactate; repeat within 2–4h if > 2.0 mmol/L.',
      true
    ),
    makeStep(
      'blood_cultures',
      2,
      'Obtain 2 Sets Blood Cultures Prior to Antibiotics',
      'Draw aerobic + anaerobic sets (2 peripheral / line sites) without delaying antimicrobial start > 45 min.',
      true
    ),
    makeStep(
      'broad_spectrum_abx',
      3,
      'Administer Broad-Spectrum IV Antibiotics',
      'Initiate empiric IV antipseudomonal + anti-MRSA coverage (verify patient allergies in CPOE) within 60 min.',
      true
    ),
    makeStep(
      'crystalloid_30ml_kg',
      4,
      `Begin 30 mL/kg Crystalloid (${bolusMl} mL)`,
      fluidIndicated
        ? `INDICATED NOW: ${input.weightKg} kg x 30 mL/kg = ${bolusMl} mL balanced crystalloid (Hypotension / Lactate >= 4).`
        : `Target ${bolusMl} mL (${input.weightKg} kg x 30 mL/kg) if hypotension or lactate >= 4.0 mmol/L develops.`,
      fluidIndicated
    ),
    makeStep(
      'vasopressors_map_65',
      5,
      'Initiate Vasopressors for MAP >= 65 mmHg',
      vasopressorIndicated
        ? `INDICATED NOW: Current MAP ${mapMmHg} mmHg — titrate Norepinephrine first-line to sustain MAP >= 65 mmHg.`
        : `Current MAP ${mapMmHg} mmHg — prepare Norepinephrine infusion if MAP drops < 65 mmHg despite fluids.`,
      vasopressorIndicated
    ),
  ];
}

export function toggleHour1BundleStep(
  steps: Hour1BundleStep[],
  stepId: Hour1BundleStep['id'],
  timestampIso?: string
): Hour1BundleStep[] {
  const ts = timestampIso ?? new Date().toISOString();
  return steps.map((step) => {
    if (step.id !== stepId) return step;
    const nextCompleted = !step.completed;
    return {
      ...step,
      completed: nextCompleted,
      completedAt: nextCompleted ? ts : null,
    };
  });
}

export function computeHour1BundleCompliance(
  steps: Hour1BundleStep[]
): Hour1BundleCompliance {
  const totalCount = steps.length;
  const completedCount = steps.filter((s) => s.completed).length;
  const compliancePercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const remainingStepIds = steps.filter((s) => !s.completed).map((s) => s.id);
  return {
    completedCount,
    totalCount,
    compliancePercent,
    allCompleted: totalCount > 0 && completedCount === totalCount,
    remainingStepIds,
  };
}

/**
 * Derives realistic patient-specific Sepsis-3 baseline clinical inputs from a ward PatientRecord.
 */
export function deriveSepsisInputForPatient(
  patient: PatientRecord
): SepsisAssessmentInput {
  const acvpuToGcs: Record<PatientRecord['vitals']['consciousness'], number> = {
    A: 15,
    C: 13,
    V: 11,
    P: 7,
    U: 4,
  };

  const baseGcs = acvpuToGcs[patient.vitals.consciousness];

  switch (patient.id) {
    case 'pat-elena-vance':
      return {
        respirationRate: patient.vitals.respirationRate,
        systolicBp: patient.vitals.systolicBp,
        diastolicBp: patient.vitals.diastolicBp,
        gcs: baseGcs,
        pao2Fio2Ratio: 235,
        onRespiratorySupport: patient.vitals.supplementalO2,
        plateletsKUl: 124,
        bilirubinMgDl: 1.8,
        vasopressor: 'dopamine_mid_or_epi_norepi_low',
        creatinineMgDl: patient.serumCreatinineMgDl,
        serumLactateMmolL: 4.3,
        weightKg: patient.weightKg,
        baselineSofa: 0,
      };
    case 'pat-marcus-chen':
      return {
        respirationRate: patient.vitals.respirationRate,
        systolicBp: patient.vitals.systolicBp,
        diastolicBp: patient.vitals.diastolicBp,
        gcs: baseGcs,
        pao2Fio2Ratio: 285,
        onRespiratorySupport: patient.vitals.supplementalO2,
        plateletsKUl: 162,
        bilirubinMgDl: 1.3,
        vasopressor: 'none',
        creatinineMgDl: patient.serumCreatinineMgDl,
        serumLactateMmolL: 2.3,
        weightKg: patient.weightKg,
        baselineSofa: 0,
      };
    case 'pat-nguyen-minh-tuan':
      return {
        respirationRate: patient.vitals.respirationRate,
        systolicBp: patient.vitals.systolicBp,
        diastolicBp: patient.vitals.diastolicBp,
        gcs: baseGcs,
        pao2Fio2Ratio: 265,
        onRespiratorySupport: patient.vitals.supplementalO2,
        plateletsKUl: 198,
        bilirubinMgDl: 0.9,
        vasopressor: 'none',
        creatinineMgDl: patient.serumCreatinineMgDl,
        serumLactateMmolL: 1.8,
        weightKg: patient.weightKg,
        baselineSofa: 1,
      };
    case 'pat-sofia-lindqvist':
      return {
        respirationRate: patient.vitals.respirationRate,
        systolicBp: patient.vitals.systolicBp,
        diastolicBp: patient.vitals.diastolicBp,
        gcs: baseGcs,
        pao2Fio2Ratio: 315,
        onRespiratorySupport: patient.vitals.supplementalO2,
        plateletsKUl: 245,
        bilirubinMgDl: 0.7,
        vasopressor: 'none',
        creatinineMgDl: patient.serumCreatinineMgDl,
        serumLactateMmolL: 1.6,
        weightKg: patient.weightKg,
        baselineSofa: 0,
      };
    case 'pat-david-okafor':
      return {
        respirationRate: patient.vitals.respirationRate,
        systolicBp: patient.vitals.systolicBp,
        diastolicBp: patient.vitals.diastolicBp,
        gcs: baseGcs,
        pao2Fio2Ratio: 460,
        onRespiratorySupport: false,
        plateletsKUl: 268,
        bilirubinMgDl: 0.6,
        vasopressor: 'none',
        creatinineMgDl: patient.serumCreatinineMgDl,
        serumLactateMmolL: 0.9,
        weightKg: patient.weightKg,
        baselineSofa: 0,
      };
    default: {
      const mapEst = Math.round(
        (patient.vitals.systolicBp + 2 * patient.vitals.diastolicBp) / 3
      );
      const estimatedPf =
        patient.vitals.spo2 <= 88
          ? 175
          : patient.vitals.spo2 <= 92
            ? 250
            : patient.vitals.spo2 <= 95
              ? 340
              : 430;
      const estimatedLactate =
        mapEst < 65 || patient.vitals.systolicBp <= 90
          ? 4.1
          : patient.vitals.heartRate >= 120
            ? 2.6
            : 1.2;
      return {
        respirationRate: patient.vitals.respirationRate,
        systolicBp: patient.vitals.systolicBp,
        diastolicBp: patient.vitals.diastolicBp,
        gcs: baseGcs,
        pao2Fio2Ratio: estimatedPf,
        onRespiratorySupport: patient.vitals.supplementalO2,
        plateletsKUl: estimatedLactate >= 4 ? 112 : 215,
        bilirubinMgDl: estimatedLactate >= 4 ? 1.7 : 0.8,
        vasopressor: mapEst < 65 ? 'dopamine_mid_or_epi_norepi_low' : 'none',
        creatinineMgDl: patient.serumCreatinineMgDl,
        serumLactateMmolL: estimatedLactate,
        weightKg: patient.weightKg,
        baselineSofa: 0,
      };
    }
  }
}
