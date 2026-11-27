import { describe, expect, it } from 'vitest';
import {
  assessSepsis3,
  calculateQsofa,
  computeHour1BundleCompliance,
  createHour1BundleSteps,
  deriveSepsisInputForPatient,
  scoreSofaCardiovascular,
  scoreSofaCns,
  scoreSofaCoagulation,
  scoreSofaLiver,
  scoreSofaRenal,
  scoreSofaRespiration,
  toggleHour1BundleStep,
} from '../sepsisBundleEngine';
import { INITIAL_PATIENTS } from '../../data/patients';

describe('Sepsis-3 Early-Warning Engine — qSOFA, SOFA & SSC Hour-1 Bundle', () => {
  it('computes exact qSOFA boundary thresholds (RR >= 22, SBP <= 100, GCS < 15)', () => {
    const neg = calculateQsofa({ respirationRate: 21, systolicBp: 101, gcs: 15 });
    expect(neg.score).toBe(0);
    expect(neg.positive).toBe(false);

    const single = calculateQsofa({ respirationRate: 22, systolicBp: 101, gcs: 15 });
    expect(single.score).toBe(1);
    expect(single.criteria.tachypneaRrGe22).toBe(true);
    expect(single.positive).toBe(false);

    const pos = calculateQsofa({ respirationRate: 22, systolicBp: 100, gcs: 15 });
    expect(pos.score).toBe(2);
    expect(pos.positive).toBe(true);

    const max = calculateQsofa({ respirationRate: 28, systolicBp: 84, gcs: 13 });
    expect(max.score).toBe(3);
    expect(max.criteria.alteredMentationGcsLt15).toBe(true);
    expect(max.positive).toBe(true);
  });

  it('rejects out-of-range GCS values (< 3 or > 15)', () => {
    expect(() =>
      calculateQsofa({ respirationRate: 18, systolicBp: 120, gcs: 2 })
    ).toThrow(RangeError);
    expect(() => scoreSofaCns(16)).toThrow(RangeError);
  });

  it('scores all 6 SOFA organ systems across every clinical severity tier (0-4)', () => {
    // Respiration PaO2/FiO2
    expect(scoreSofaRespiration(420, false)).toBe(0);
    expect(scoreSofaRespiration(350, false)).toBe(1);
    expect(scoreSofaRespiration(240, false)).toBe(2);
    expect(scoreSofaRespiration(150, false)).toBe(2); // capped at 2 without respiratory support
    expect(scoreSofaRespiration(150, true)).toBe(3);
    expect(scoreSofaRespiration(85, true)).toBe(4);

    // Coagulation Platelets
    expect(scoreSofaCoagulation(180)).toBe(0);
    expect(scoreSofaCoagulation(125)).toBe(1);
    expect(scoreSofaCoagulation(75)).toBe(2);
    expect(scoreSofaCoagulation(35)).toBe(3);
    expect(scoreSofaCoagulation(15)).toBe(4);

    // Liver Bilirubin
    expect(scoreSofaLiver(0.9)).toBe(0);
    expect(scoreSofaLiver(1.5)).toBe(1);
    expect(scoreSofaLiver(3.2)).toBe(2);
    expect(scoreSofaLiver(8.5)).toBe(3);
    expect(scoreSofaLiver(14.0)).toBe(4);

    // Cardiovascular MAP / Vasopressors
    expect(scoreSofaCardiovascular(78, 'none')).toBe(0);
    expect(scoreSofaCardiovascular(66, 'none')).toBe(1);
    expect(scoreSofaCardiovascular(72, 'dopamine_low_or_dobutamine')).toBe(2);
    expect(scoreSofaCardiovascular(72, 'dopamine_mid_or_epi_norepi_low')).toBe(3);
    expect(scoreSofaCardiovascular(62, 'dopamine_high_or_epi_norepi_high')).toBe(4);

    // CNS GCS
    expect(scoreSofaCns(15)).toBe(0);
    expect(scoreSofaCns(14)).toBe(1);
    expect(scoreSofaCns(11)).toBe(2);
    expect(scoreSofaCns(8)).toBe(3);
    expect(scoreSofaCns(5)).toBe(4);

    // Renal Creatinine & Urine Output
    expect(scoreSofaRenal(0.9)).toBe(0);
    expect(scoreSofaRenal(1.6)).toBe(1);
    expect(scoreSofaRenal(2.8)).toBe(2);
    expect(scoreSofaRenal(4.1)).toBe(3);
    expect(scoreSofaRenal(5.5)).toBe(4);
    expect(scoreSofaRenal(1.0, 420)).toBe(3);
    expect(scoreSofaRenal(1.0, 150)).toBe(4);
  });

  it('reaches exact theoretical maximum SOFA = 24 and flags Septic Shock + Extreme Mortality', () => {
    const res = assessSepsis3({
      respirationRate: 34,
      systolicBp: 76,
      diastolicBp: 44,
      gcs: 4,
      pao2Fio2Ratio: 72,
      onRespiratorySupport: true,
      plateletsKUl: 14,
      bilirubinMgDl: 15.2,
      vasopressor: 'dopamine_high_or_epi_norepi_high',
      creatinineMgDl: 6.2,
      serumLactateMmolL: 7.4,
      weightKg: 70,
      baselineSofa: 0,
    });

    expect(res.qsofaScore).toBe(3);
    expect(res.sofaTotal).toBe(24);
    expect(res.sofaDelta).toBe(24);
    expect(res.sepsisAlert).toBe(true);
    expect(res.septicShockAlert).toBe(true);
    expect(res.mortalityRiskTier).toBe('extreme');
    expect(res.crystalloidBolusMl).toBe(2100);
  });

  it('evaluates healthy baseline patient as SOFA 0, qSOFA 0, no Sepsis-3 alert', () => {
    const davidInput = deriveSepsisInputForPatient(INITIAL_PATIENTS[4]);
    const res = assessSepsis3(davidInput);

    expect(res.qsofaScore).toBe(0);
    expect(res.sofaTotal).toBe(0);
    expect(res.sofaDelta).toBe(0);
    expect(res.sepsisAlert).toBe(false);
    expect(res.septicShockAlert).toBe(false);
    expect(res.mortalityRiskTier).toBe('low');
  });

  it('flags Sepsis-3 & Septic Shock alert for Cardiac ICU patient Elena Vance', () => {
    const elenaInput = deriveSepsisInputForPatient(INITIAL_PATIENTS[0]);
    const res = assessSepsis3(elenaInput);

    expect(res.qsofaScore).toBe(3);
    expect(res.qsofaPositive).toBe(true);
    expect(res.sofaTotal).toBeGreaterThanOrEqual(8);
    expect(res.sepsisAlert).toBe(true);
    expect(res.septicShockAlert).toBe(true);
    expect(res.crystalloidBolusMl).toBe(Math.round(64 * 30));
  });

  it('respects baseline SOFA subtraction for SOFA delta >= 2 threshold', () => {
    const chronic = assessSepsis3({
      respirationRate: 18,
      systolicBp: 122,
      diastolicBp: 76,
      gcs: 15,
      pao2Fio2Ratio: 260, // +2
      onRespiratorySupport: false,
      plateletsKUl: 120, // +1 -> total 3
      bilirubinMgDl: 0.8,
      vasopressor: 'none',
      creatinineMgDl: 0.9,
      serumLactateMmolL: 1.1,
      weightKg: 70,
      baselineSofa: 2, // delta = 1 (< 2)
    });
    expect(chronic.sofaTotal).toBe(3);
    expect(chronic.sofaDelta).toBe(1);
    expect(chronic.qsofaScore).toBe(0);
    expect(chronic.sepsisAlert).toBe(false);

    const acute = assessSepsis3({
      respirationRate: 18,
      systolicBp: 122,
      diastolicBp: 76,
      gcs: 15,
      pao2Fio2Ratio: 260,
      onRespiratorySupport: false,
      plateletsKUl: 120,
      bilirubinMgDl: 0.8,
      vasopressor: 'none',
      creatinineMgDl: 0.9,
      serumLactateMmolL: 1.1,
      weightKg: 70,
      baselineSofa: 1, // delta = 2 (>= 2)
    });
    expect(acute.sofaDelta).toBe(2);
    expect(acute.sepsisAlert).toBe(true);
  });

  it('triggers Sepsis-3 alert when qSOFA >= 2 even if SOFA delta < 2', () => {
    const res = assessSepsis3({
      respirationRate: 24, // qSOFA +1
      systolicBp: 96, // qSOFA +1
      diastolicBp: 68, // MAP = 77 -> CV SOFA 0
      gcs: 15,
      pao2Fio2Ratio: 430,
      onRespiratorySupport: false,
      plateletsKUl: 240,
      bilirubinMgDl: 0.7,
      vasopressor: 'none',
      creatinineMgDl: 0.9,
      serumLactateMmolL: 1.5,
      weightKg: 70,
      baselineSofa: 0,
    });
    expect(res.qsofaScore).toBe(2);
    expect(res.sofaDelta).toBe(0);
    expect(res.sepsisAlert).toBe(true);
    expect(res.mortalityRiskTier).toBe('moderate');
  });

  it('creates 5 SSC Hour-1 Bundle interventions with patient-specific 30 mL/kg crystalloid volume', () => {
    const elenaInput = deriveSepsisInputForPatient(INITIAL_PATIENTS[0]);
    const steps = createHour1BundleSteps(elenaInput);

    expect(steps).toHaveLength(5);
    expect(steps.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    expect(steps[3].title).toContain('1920 mL');
    expect(steps[3].requiredNow).toBe(true);
    expect(steps[4].requiredNow).toBe(true);
  });

  it('toggles Hour-1 Bundle steps with ISO timestamps and computes exact compliance %', () => {
    const elenaInput = deriveSepsisInputForPatient(INITIAL_PATIENTS[0]);
    let steps = createHour1BundleSteps(elenaInput);

    expect(computeHour1BundleCompliance(steps)).toEqual({
      completedCount: 0,
      totalCount: 5,
      compliancePercent: 0,
      allCompleted: false,
      remainingStepIds: [
        'measure_lactate',
        'blood_cultures',
        'broad_spectrum_abx',
        'crystalloid_30ml_kg',
        'vasopressors_map_65',
      ],
    });

    steps = toggleHour1BundleStep(steps, 'measure_lactate', '2026-11-27T09:05:00Z');
    steps = toggleHour1BundleStep(steps, 'blood_cultures', '2026-11-27T09:12:00Z');
    steps = toggleHour1BundleStep(steps, 'broad_spectrum_abx', '2026-11-27T09:20:00Z');

    const partial = computeHour1BundleCompliance(steps);
    expect(partial.completedCount).toBe(3);
    expect(partial.compliancePercent).toBe(60);
    expect(partial.allCompleted).toBe(false);
    expect(steps[0].completedAt).toBe('2026-11-27T09:05:00Z');

    // Toggle off clears timestamp
    steps = toggleHour1BundleStep(steps, 'measure_lactate');
    expect(steps[0].completed).toBe(false);
    expect(steps[0].completedAt).toBeNull();
    expect(computeHour1BundleCompliance(steps).compliancePercent).toBe(40);
  });

  it('reaches 100% Hour-1 Bundle compliance when all 5 interventions are signed', () => {
    const steps0 = createHour1BundleSteps(
      deriveSepsisInputForPatient(INITIAL_PATIENTS[0])
    );
    const allDone = steps0.reduce(
      (acc, st) => toggleHour1BundleStep(acc, st.id, '2026-11-27T09:30:00Z'),
      steps0
    );
    const comp = computeHour1BundleCompliance(allDone);
    expect(comp.compliancePercent).toBe(100);
    expect(comp.allCompleted).toBe(true);
    expect(comp.remainingStepIds).toEqual([]);
  });
});
