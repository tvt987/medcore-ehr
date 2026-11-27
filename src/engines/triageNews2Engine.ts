import type {
  ConsciousnessLevel,
  News2Assessment,
  News2ParameterBreakdown,
  News2RiskLevel,
  PatientRecord,
  SpO2Scale,
  VitalSigns,
} from './types';

/**
 * Royal College of Physicians (RCP) NEWS2 Scoring Engine
 * Reference: RCP National Early Warning Score (NEWS) 2 (2017 / updated 2020)
 */

export function scoreRespirationRate(rr: number): number {
  if (!Number.isFinite(rr)) {
    throw new RangeError('Respiration rate must be a finite number.');
  }
  if (rr <= 8) return 3;
  if (rr <= 11) return 1;
  if (rr <= 20) return 0;
  if (rr <= 24) return 2;
  return 3; // >= 25
}

export function scoreSpO2(
  spo2: number,
  scale: SpO2Scale,
  supplementalO2: boolean
): number {
  if (!Number.isFinite(spo2)) {
    throw new RangeError('SpO2 must be a finite number.');
  }

  if (scale === 1) {
    if (spo2 <= 91) return 3;
    if (spo2 <= 93) return 2;
    if (spo2 <= 95) return 1;
    return 0; // >= 96
  }

  // Scale 2: Confirmed hypercapnic respiratory failure (e.g., COPD target 88-92%)
  if (spo2 <= 83) return 3;
  if (spo2 <= 85) return 2;
  if (spo2 <= 87) return 1;
  if (spo2 <= 92) return 0;

  // >= 93 on Scale 2 depends on whether supplemental oxygen is administered
  if (!supplementalO2) {
    return 0; // >= 93 on Room Air scores 0
  }
  if (spo2 <= 94) return 1; // 93-94 on O2
  if (spo2 <= 96) return 2; // 95-96 on O2
  return 3; // >= 97 on O2
}

export function scoreSupplementalO2(supplementalO2: boolean): number {
  return supplementalO2 ? 2 : 0;
}

export function scoreSystolicBp(sbp: number): number {
  if (!Number.isFinite(sbp)) {
    throw new RangeError('Systolic BP must be a finite number.');
  }
  if (sbp <= 90) return 3;
  if (sbp <= 100) return 2;
  if (sbp <= 110) return 1;
  if (sbp <= 219) return 0;
  return 3; // >= 220
}

export function scoreHeartRate(hr: number): number {
  if (!Number.isFinite(hr)) {
    throw new RangeError('Heart rate must be a finite number.');
  }
  if (hr <= 40) return 3;
  if (hr <= 50) return 1;
  if (hr <= 90) return 0;
  if (hr <= 110) return 1;
  if (hr <= 130) return 2;
  return 3; // >= 131
}

export function scoreConsciousness(level: ConsciousnessLevel): number {
  return level === 'A' ? 0 : 3;
}

export function scoreTemperature(tempC: number): number {
  if (!Number.isFinite(tempC)) {
    throw new RangeError('Temperature must be a finite number.');
  }
  // Round to 1 decimal place to avoid IEEE-754 boundary artifacts (e.g., 35.09999999)
  const t = Math.round(tempC * 10) / 10;
  if (t <= 35.0) return 3;
  if (t <= 36.0) return 1;
  if (t <= 38.0) return 0;
  if (t <= 39.0) return 1;
  return 2; // >= 39.1
}

export function calculateMeanArterialPressure(
  systolicBp: number,
  diastolicBp: number
): number {
  return Math.round((systolicBp + 2 * diastolicBp) / 3);
}

export function calculateNews2(vitals: VitalSigns): News2Assessment {
  const breakdown: News2ParameterBreakdown = {
    respirationRate: scoreRespirationRate(vitals.respirationRate),
    spo2: scoreSpO2(vitals.spo2, vitals.spo2Scale, vitals.supplementalO2),
    supplementalO2: scoreSupplementalO2(vitals.supplementalO2),
    systolicBp: scoreSystolicBp(vitals.systolicBp),
    heartRate: scoreHeartRate(vitals.heartRate),
    consciousness: scoreConsciousness(vitals.consciousness),
    temperatureC: scoreTemperature(vitals.temperatureC),
  };

  const totalScore =
    breakdown.respirationRate +
    breakdown.spo2 +
    breakdown.supplementalO2 +
    breakdown.systolicBp +
    breakdown.heartRate +
    breakdown.consciousness +
    breakdown.temperatureC;

  const redScoreParameters = (
    Object.keys(breakdown) as (keyof News2ParameterBreakdown)[]
  ).filter((key) => breakdown[key] === 3);

  const hasSingleRedScore = redScoreParameters.length > 0;

  let riskLevel: News2RiskLevel;
  let riskLabel: string;
  let monitoringFrequency: string;
  let clinicalResponse: string;

  if (totalScore >= 7) {
    riskLevel = 'high';
    riskLabel = 'High Urgent Response';
    monitoringFrequency = 'Continuous telemetry & vital signs';
    clinicalResponse =
      'Emergency assessment by clinical team / critical care outreach (ICU/HDU transfer evaluation).';
  } else if (totalScore >= 5) {
    riskLevel = 'medium';
    riskLabel = 'Medium';
    monitoringFrequency = 'Minimum every 1 hour';
    clinicalResponse =
      'Urgent review by ward-based clinician with acute illness competencies; consider escalation.';
  } else if (hasSingleRedScore) {
    riskLevel = 'low_medium';
    riskLabel = 'Low-Medium';
    monitoringFrequency = 'Minimum every 1 hour';
    clinicalResponse =
      'Urgent ward-based clinical review triggered by extreme single-parameter variation (score of 3).';
  } else {
    riskLevel = 'low';
    riskLabel = 'Low';
    monitoringFrequency =
      totalScore === 0 ? 'Minimum every 12 hours' : 'Minimum every 4–6 hours';
    clinicalResponse =
      totalScore === 0
        ? 'Continue routine ward monitoring and baseline care plan.'
        : 'Assessment by registered nurse to determine if escalation or increased frequency is required.';
  }

  return {
    totalScore,
    breakdown,
    hasSingleRedScore,
    redScoreParameters,
    riskLevel,
    riskLabel,
    monitoringFrequency,
    clinicalResponse,
    meanArterialPressure: calculateMeanArterialPressure(
      vitals.systolicBp,
      vitals.diastolicBp
    ),
  };
}

const RISK_PRIORITY: Record<News2RiskLevel, number> = {
  high: 0,
  medium: 1,
  low_medium: 2,
  low: 3,
};

export interface RankedPatient {
  patient: PatientRecord;
  news2: News2Assessment;
}

/**
 * Sorts ward patients strictly from Critical -> Stable using RCP NEWS2 acuity rules.
 */
export function sortPatientsByAcuity(patients: PatientRecord[]): RankedPatient[] {
  return patients
    .map((patient) => ({
      patient,
      news2: calculateNews2(patient.vitals),
    }))
    .sort((a, b) => {
      const rankDiff =
        RISK_PRIORITY[a.news2.riskLevel] - RISK_PRIORITY[b.news2.riskLevel];
      if (rankDiff !== 0) return rankDiff;

      const scoreDiff = b.news2.totalScore - a.news2.totalScore;
      if (scoreDiff !== 0) return scoreDiff;

      const redCountDiff =
        b.news2.redScoreParameters.length - a.news2.redScoreParameters.length;
      if (redCountDiff !== 0) return redCountDiff;

      return a.patient.fullName.localeCompare(b.patient.fullName);
    });
}
