import { describe, expect, it } from 'vitest';
import {
  ADMISSION_ALLERGY_PRESETS,
  admitPatientAndSortWard,
  createAdmittedPatientRecord,
} from '../admissionEngine';
import { evaluateCpoeOrder } from '../drugInteractionEngine';
import { INITIAL_PATIENTS } from '../../data/patients';

describe('New Inpatient Admission Wizard Engine (NEWS2 + CrCl + Ward Sort + FHIR R4)', () => {
  it('computes exact Cockcroft-Gault CrCl, RCP NEWS2 score, and validated HL7 FHIR R4 Bundle for a critical septic admission', () => {
    const result = createAdmittedPatientRecord(
      {
        fullName: 'Arthur Pendelton',
        ageYears: 71,
        sex: 'male',
        weightKg: 76,
        serumCreatinineMgDl: 2.2,
        primaryDiagnosis: 'Septic Shock Secondary to Bacteremia',
        icd10Code: 'R65.21',
        allergies: [ADMISSION_ALLERGY_PRESETS[0]], // Penicillin
        vitals: {
          respirationRate: 28, // 3
          spo2: 89, // 3
          spo2Scale: 1,
          supplementalO2: true, // 2
          systolicBp: 82, // 3
          diastolicBp: 48,
          heartRate: 138, // 3
          etco2MmHg: 29,
          consciousness: 'C', // 3
          temperatureC: 39.4, // 2
        },
      },
      { nowIso: '2026-11-27T14:00:00Z', mrnSeed: 90123 }
    );

    // NEWS2 = 3+3+2+3+3+3+2 = 19 (High Urgent Response)
    expect(result.news2.totalScore).toBe(19);
    expect(result.news2.riskLevel).toBe('high');
    // CrCl = ((140-71)*76)/(72*2.2) = 5244 / 158.4 = 33.1 mL/min
    expect(result.renal.creatinineClearanceMlMin).toBeCloseTo(33.1, 1);
    expect(result.renal.ckdStage).toContain('Stage 3b');
    expect(result.patient.mrn).toBe('MC-90123');

    expect(result.fhirValidation.valid).toBe(true);
    expect(result.fhirValidation.errors).toEqual([]);
    const json = JSON.stringify(result.fhirBundle);
    expect(json).toContain('"19889-5"'); // LOINC EtCO2
    expect(json).toContain('MC-90123');
    expect(json).toContain('R65.21');
  });

  it('inserts a newly admitted high-acuity patient at Rank #1 in the sorted Ward Queue', () => {
    const { admitted, rankedQueue } = admitPatientAndSortWard(
      INITIAL_PATIENTS,
      {
        fullName: 'Arthur Pendelton',
        ageYears: 71,
        sex: 'male',
        weightKg: 76,
        serumCreatinineMgDl: 2.2,
        allergies: [],
        vitals: {
          respirationRate: 28,
          spo2: 89,
          spo2Scale: 1,
          supplementalO2: true,
          systolicBp: 82,
          diastolicBp: 48,
          heartRate: 138,
          etco2MmHg: 29,
          consciousness: 'C',
          temperatureC: 39.4,
        },
      },
      { nowIso: '2026-11-27T14:00:00Z', mrnSeed: 90124 }
    );

    expect(rankedQueue).toHaveLength(INITIAL_PATIENTS.length + 1);
    expect(rankedQueue[0].patient.id).toBe(admitted.patient.id);
    expect(rankedQueue[0].news2.totalScore).toBe(19);
    expect(rankedQueue[1].patient.fullName).toBe('Elena Vance');
  });

  it('places a newly admitted stable patient at the bottom of the sorted Ward Queue with NKDA', () => {
    const { admitted, rankedQueue } = admitPatientAndSortWard(
      INITIAL_PATIENTS,
      {
        fullName: 'Zara Stable',
        ageYears: 34,
        sex: 'female',
        weightKg: 60,
        serumCreatinineMgDl: 0.75,
        allergies: [],
        vitals: {
          respirationRate: 14,
          spo2: 99,
          spo2Scale: 1,
          supplementalO2: false,
          systolicBp: 118,
          diastolicBp: 74,
          heartRate: 70,
          etco2MmHg: 38,
          consciousness: 'A',
          temperatureC: 36.8,
        },
      },
      { nowIso: '2026-11-27T14:05:00Z', mrnSeed: 90125 }
    );

    expect(admitted.news2.totalScore).toBe(0);
    expect(admitted.news2.riskLevel).toBe('low');
    expect(admitted.patient.allergies).toHaveLength(0);
    expect(rankedQueue[rankedQueue.length - 1].patient.id).toBe(admitted.patient.id);
  });

  it('supports COPD SpO2 Scale 2 and hypercapnic EtCO2 observation serialization in FHIR R4', () => {
    const result = createAdmittedPatientRecord(
      {
        fullName: 'Linh Tran',
        ageYears: 64,
        sex: 'female',
        weightKg: 58,
        serumCreatinineMgDl: 1.0,
        allergies: [],
        vitals: {
          respirationRate: 23, // 2
          spo2: 90, // 0 on Scale 2 (88-92 target)
          spo2Scale: 2,
          supplementalO2: true, // 2
          systolicBp: 134, // 0
          diastolicBp: 80,
          heartRate: 106, // 1
          etco2MmHg: 54,
          consciousness: 'A', // 0
          temperatureC: 37.8, // 0
        },
      },
      { nowIso: '2026-11-27T14:10:00Z', mrnSeed: 90126 }
    );

    expect(result.news2.breakdown.spo2).toBe(0);
    expect(result.news2.totalScore).toBe(5);
    expect(result.news2.riskLevel).toBe('medium');

    const etco2Obs = result.fhirBundle.entry.find(
      (e) => e.resource.id === `obs-etco2-${result.patient.id}`
    );
    expect(etco2Obs).toBeDefined();
    expect((etco2Obs?.resource.valueQuantity as { value: number }).value).toBe(54);
  });

  it('immediately enables CPOE Penicillin allergy hard-stop and Azithromycin auto-substitute on newly admitted patient', () => {
    const { patient, fhirBundle } = createAdmittedPatientRecord(
      {
        fullName: 'Clara Morales',
        ageYears: 66,
        sex: 'female',
        weightKg: 65,
        serumCreatinineMgDl: 1.6,
        allergies: [ADMISSION_ALLERGY_PRESETS[0]], // Penicillin
        vitals: {
          respirationRate: 22,
          spo2: 94,
          spo2Scale: 1,
          supplementalO2: false,
          systolicBp: 112,
          diastolicBp: 70,
          heartRate: 96,
          etco2MmHg: 36,
          consciousness: 'A',
          temperatureC: 38.2,
        },
      },
      { nowIso: '2026-11-27T14:15:00Z', mrnSeed: 90127 }
    );

    const allergyEntries = fhirBundle.entry.filter(
      (e) => e.resource.resourceType === 'AllergyIntolerance'
    );
    expect(allergyEntries).toHaveLength(1);

    const cpoeReport = evaluateCpoeOrder(patient, 'amoxicillin');
    expect(cpoeReport.hasBlockingAlert).toBe(true);
    expect(cpoeReport.allergyAlerts).toHaveLength(1);
    expect(cpoeReport.safeSubstitute?.targetDrugId).toBe('azithromycin');
    expect(cpoeReport.safeSubstitute?.verifiedSeverity).toBe('clear');
  });

  it('rejects invalid admission demographics or non-physiological renal inputs', () => {
    const validVitals = {
      respirationRate: 16,
      spo2: 98,
      spo2Scale: 1 as const,
      supplementalO2: false,
      systolicBp: 120,
      diastolicBp: 76,
      heartRate: 72,
      etco2MmHg: 38,
      consciousness: 'A' as const,
      temperatureC: 37.0,
    };

    expect(() =>
      createAdmittedPatientRecord({
        fullName: ' ',
        ageYears: 50,
        sex: 'male',
        weightKg: 75,
        serumCreatinineMgDl: 1.0,
        allergies: [],
        vitals: validVitals,
      })
    ).toThrow(/name/i);

    expect(() =>
      createAdmittedPatientRecord({
        fullName: 'Invalid Renal',
        ageYears: 50,
        sex: 'male',
        weightKg: 75,
        serumCreatinineMgDl: 0,
        allergies: [],
        vitals: validVitals,
      })
    ).toThrow(RangeError);
  });

  it('applies exact 0.85 biological female multiplier on newly admitted patient CrCl and embeds it into SOAP Objective', () => {
    const result = createAdmittedPatientRecord(
      {
        fullName: 'Nadia Kowalski',
        ageYears: 60,
        sex: 'female',
        weightKg: 60,
        serumCreatinineMgDl: 1.0,
        allergies: [],
        vitals: {
          respirationRate: 16,
          spo2: 98,
          spo2Scale: 1,
          supplementalO2: false,
          systolicBp: 120,
          diastolicBp: 76,
          heartRate: 72,
          etco2MmHg: 37,
          consciousness: 'A',
          temperatureC: 36.9,
        },
      },
      { nowIso: '2026-11-27T14:20:00Z', mrnSeed: 90128 }
    );

    // ((140-60)*60)/(72*1.0) * 0.85 = 56.666... -> 56.7 mL/min
    expect(result.renal.creatinineClearanceMlMin).toBeCloseTo(56.7, 1);
    expect(result.patient.soapNote.objective).toContain('56.7 mL/min');
  });
});
