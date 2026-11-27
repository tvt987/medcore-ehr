import type {
  AllergyRecord,
  AllergySeverity,
  BiologicalSex,
  DrugClass,
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
  RhythmPreset,
  VitalSigns,
} from './types';
import { calculateNews2, sortPatientsByAcuity, type RankedPatient } from './triageNews2Engine';
import { calculateCockcroftGaultCrCl } from './drugInteractionEngine';
import {
  buildFhirR4Bundle,
  validateFhirR4Bundle,
  type FhirR4Bundle,
  type FhirValidationResult,
} from './fhirExportEngine';

export interface AdmissionAllergyInput {
  substance: string;
  allergenClass: DrugClass | 'sulfa';
  reaction: string;
  severity: AllergySeverity;
  snomedCode: string;
}

export interface NewPatientAdmissionInput {
  fullName: string;
  ageYears: number;
  sex: BiologicalSex;
  weightKg: number;
  heightCm?: number;
  serumCreatinineMgDl: number;
  ward?: string;
  bed?: string;
  primaryDiagnosis?: string;
  icd10Code?: string;
  attendingPhysician?: string;
  codeStatus?: 'Full Code' | 'DNR / DNI';
  rhythmPreset?: RhythmPreset;
  allergies: AdmissionAllergyInput[];
  vitals: VitalSigns;
}

export interface AdmittedPatientPipelineResult {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  fhirBundle: FhirR4Bundle;
  fhirValidation: FhirValidationResult;
}

export const ADMISSION_ALLERGY_PRESETS: AdmissionAllergyInput[] = [
  {
    substance: 'Penicillin',
    allergenClass: 'penicillin',
    reaction: 'Anaphylaxis & diffuse urticaria',
    severity: 'severe_anaphylaxis',
    snomedCode: '764146007',
  },
  {
    substance: 'NSAIDs (Ibuprofen / Aspirin)',
    allergenClass: 'nsaid',
    reaction: 'COX-1 bronchospasm & angioedema',
    severity: 'severe_anaphylaxis',
    snomedCode: '293618001',
  },
  {
    substance: 'Sulfonamides (Sulfa)',
    allergenClass: 'sulfa',
    reaction: 'Severe mucocutaneous rash (SJS risk)',
    severity: 'severe_anaphylaxis',
    snomedCode: '91939003',
  },
  {
    substance: 'Iodinated Contrast Media',
    allergenClass: 'iodinated_contrast',
    reaction: 'Laryngeal edema & hypotension',
    severity: 'severe_anaphylaxis',
    snomedCode: '385420005',
  },
];

function slugifyName(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'inpatient';
}

function deriveBirthDate(ageYears: number, referenceIso: string): string {
  const refDate = new Date(referenceIso);
  const year = refDate.getUTCFullYear() - Math.round(ageYears);
  const month = String(refDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(Math.min(28, refDate.getUTCDate())).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function inferDefaultRhythm(vitals: VitalSigns): RhythmPreset {
  if (vitals.heartRate >= 115) return 'sinus_tachycardia';
  return 'normal_sinus';
}

/**
 * Validates admission demographics & vitals, computes Cockcroft-Gault CrCl & RCP NEWS2,
 * builds a complete inpatient PatientRecord, and immediately generates a validated HL7 FHIR R4 Bundle.
 */
export function createAdmittedPatientRecord(
  input: NewPatientAdmissionInput,
  options?: { nowIso?: string; mrnSeed?: number }
): AdmittedPatientPipelineResult {
  const fullName = input.fullName.trim();
  if (fullName.length < 2) {
    throw new Error('Patient full name must be at least 2 characters.');
  }

  // Validate renal parameters via Cockcroft-Gault (throws RangeError on invalid age/weight/SCr)
  const renal = calculateCockcroftGaultCrCl(
    input.ageYears,
    input.weightKg,
    input.serumCreatinineMgDl,
    input.sex
  );

  // Normalize EtCO2 default if omitted
  const normalizedVitals: VitalSigns = {
    ...input.vitals,
    etco2MmHg: input.vitals.etco2MmHg ?? 38,
  };

  // Validate vitals & compute RCP NEWS2
  const news2 = calculateNews2(normalizedVitals);

  const nowIso = options?.nowIso ?? new Date().toISOString();
  const suffixNum =
    options?.mrnSeed ?? Math.floor(10000 + (Date.now() % 89999));
  const mrn = `MC-${suffixNum}`;
  const slug = slugifyName(fullName);
  const id = `pat-${slug}-${suffixNum}`;
  const encounterId = `enc-adm-${suffixNum}`;

  const defaultWard =
    news2.riskLevel === 'high'
      ? 'Acute Critical Care ICU'
      : news2.riskLevel === 'medium'
        ? 'Medical Step-Down'
        : 'General Medicine';
  const defaultBed =
    news2.riskLevel === 'high'
      ? `ICU-${(suffixNum % 18) + 1}`
      : news2.riskLevel === 'medium'
        ? `SDU-${(suffixNum % 20) + 1}`
        : `MED-${(suffixNum % 30) + 1}`;

  const ward = input.ward?.trim() || defaultWard;
  const bed = input.bed?.trim() || defaultBed;
  const primaryDiagnosis =
    input.primaryDiagnosis?.trim() ||
    (news2.riskLevel === 'high'
      ? 'Acute Hemodynamic / Respiratory Instability — New Inpatient Admission'
      : 'Acute Medical Evaluation — Inpatient Admission');
  const icd10Code = input.icd10Code?.trim() || 'R69';
  const attendingPhysician =
    input.attendingPhysician?.trim() || 'Dr. Truong Van Tinh, MD (Attending)';

  const allergies: AllergyRecord[] = input.allergies.map((alg, idx) => ({
    id: `alg-${slug}-${idx + 1}-${suffixNum}`,
    substance: alg.substance.trim(),
    allergenClass: alg.allergenClass,
    reaction: alg.reaction.trim() || 'Documented drug hypersensitivity',
    severity: alg.severity,
    recordedDate: nowIso.slice(0, 10),
    snomedCode: alg.snomedCode || '419199007',
  }));

  const rhythmPreset = input.rhythmPreset ?? inferDefaultRhythm(normalizedVitals);
  const timeLabel = nowIso.slice(11, 16);

  const patient: PatientRecord = {
    id,
    mrn,
    fullName,
    birthDate: deriveBirthDate(input.ageYears, nowIso),
    ageYears: Math.round(input.ageYears),
    sex: input.sex,
    weightKg: Math.round(input.weightKg * 10) / 10,
    heightCm: Math.round(input.heightCm ?? (input.sex === 'female' ? 164 : 175)),
    serumCreatinineMgDl: Math.round(input.serumCreatinineMgDl * 100) / 100,
    ward,
    bed,
    encounterId,
    admissionDate: nowIso,
    attendingPhysician,
    primaryDiagnosis,
    icd10Code,
    codeStatus: input.codeStatus ?? 'Full Code',
    rhythmPreset,
    vitals: normalizedVitals,
    allergies,
    medications: [],
    labTrends: [
      {
        id: `lab-scr-${id}`,
        name: 'Serum Creatinine',
        loincCode: '2160-0',
        unit: 'mg/dL',
        referenceLow: input.sex === 'female' ? 0.6 : 0.7,
        referenceHigh: input.sex === 'female' ? 1.1 : 1.3,
        points: [
          {
            timestamp: nowIso,
            label: timeLabel,
            value: Math.round(input.serumCreatinineMgDl * 100) / 100,
          },
        ],
      },
      {
        id: `lab-etco2-${id}`,
        name: 'End-Tidal CO2 (EtCO2)',
        loincCode: '19889-5',
        unit: 'mmHg',
        referenceLow: 35,
        referenceHigh: 45,
        points: [
          {
            timestamp: nowIso,
            label: timeLabel,
            value: normalizedVitals.etco2MmHg ?? 38,
          },
        ],
      },
    ],
    soapNote: {
      subjective: `Newly admitted to ${ward} (${bed}) for ${primaryDiagnosis}. Intake assessment completed at ${nowIso.slice(0, 16).replace('T', ' ')} UTC.`,
      objective: `Initial vitals: HR ${normalizedVitals.heartRate} bpm, SpO2 ${normalizedVitals.spo2}% (Scale ${normalizedVitals.spo2Scale}, ${normalizedVitals.supplementalO2 ? 'Supp O2' : 'Room Air'}), BP ${normalizedVitals.systolicBp}/${normalizedVitals.diastolicBp} mmHg (MAP ${news2.meanArterialPressure}), RR ${normalizedVitals.respirationRate}/min, EtCO2 ${normalizedVitals.etco2MmHg} mmHg, Temp ${normalizedVitals.temperatureC.toFixed(1)} C, ACVPU ${normalizedVitals.consciousness}. Cockcroft-Gault CrCl ${renal.creatinineClearanceMlMin} mL/min (${renal.ckdStage}).`,
      assessment: `RCP NEWS2 ${news2.totalScore}/20 (${news2.riskLabel}). ${allergies.length > 0 ? `Documented allergies: ${allergies.map((a) => a.substance).join(', ')}.` : 'NKDA.'}`,
      plan: `1. ${news2.clinicalResponse} 2. Monitoring cadence: ${news2.monitoringFrequency}. 3. Verify CPOE orders against Cockcroft-Gault renal clearance (${renal.creatinineClearanceMlMin} mL/min) and allergy profile.`,
      author: attendingPhysician,
      updatedAt: nowIso,
    },
  };

  const fhirBundle = buildFhirR4Bundle(patient, {
    news2,
    renal,
    timestampIso: nowIso,
  });
  const fhirValidation = validateFhirR4Bundle(fhirBundle);

  return {
    patient,
    news2,
    renal,
    fhirBundle,
    fhirValidation,
  };
}

/**
 * Admits a new patient into an existing ward census and returns the acuity-sorted ward queue.
 */
export function admitPatientAndSortWard(
  existingPatients: PatientRecord[],
  input: NewPatientAdmissionInput,
  options?: { nowIso?: string; mrnSeed?: number }
): {
  admitted: AdmittedPatientPipelineResult;
  updatedPatients: PatientRecord[];
  rankedQueue: RankedPatient[];
} {
  const admitted = createAdmittedPatientRecord(input, options);
  const updatedPatients = [admitted.patient, ...existingPatients];
  const rankedQueue = sortPatientsByAcuity(updatedPatients);
  return { admitted, updatedPatients, rankedQueue };
}
