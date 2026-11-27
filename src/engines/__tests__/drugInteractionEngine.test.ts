import { describe, expect, it } from 'vitest';
import {
  auditActiveMedicationRegimen,
  calculateCockcroftGaultCrCl,
  checkAllergyCrossReactivity,
  checkDrugInteractions,
  checkRenalDosing,
  evaluateCpoeOrder,
  evaluateWeightBasedDose,
  getFormularyDrug,
} from '../drugInteractionEngine';
import { INITIAL_PATIENTS } from '../../data/patients';

const elenaVance = INITIAL_PATIENTS[0]; // Penicillin + Contrast allergy, CKD4 CrCl 28.6, on Nitroglycerin + Aspirin + Metoprolol
const marcusChen = INITIAL_PATIENTS[1]; // Sulfa allergy, CrCl 51.1, on Warfarin + Lisinopril + Simvastatin
const tuanNguyen = INITIAL_PATIENTS[2]; // Penicillin allergy (moderate), CrCl 67.1, on Metformin + Atorvastatin
const sofiaLindqvist = INITIAL_PATIENTS[3]; // NSAID allergy, on Omeprazole + Lisinopril
const davidOkafor = INITIAL_PATIENTS[4]; // NKDA, CrCl 135.9, on Atorvastatin

describe('Cockcroft-Gault Creatinine Clearance & Renal Staging', () => {
  it('computes exact Cockcroft-Gault CrCl for male patients', () => {
    // ((140 - 74) * 78) / (72 * 1.4) = 5148 / 100.8 = 51.07 -> 51.1 mL/min
    const res = calculateCockcroftGaultCrCl(74, 78, 1.4, 'male');
    expect(res.creatinineClearanceMlMin).toBeCloseTo(51.1, 1);
    expect(res.ckdStage).toContain('Stage 3a');
    expect(res.isRenallyImpaired).toBe(true);
    expect(res.isSevereImpairment).toBe(false);
  });

  it('applies exact 0.85 biological female multiplier in Cockcroft-Gault formula', () => {
    // ((140 - 68) * 64) / (72 * 1.9) * 0.85 = 28.63 -> 28.6 mL/min
    const res = calculateCockcroftGaultCrCl(68, 64, 1.9, 'female');
    expect(res.creatinineClearanceMlMin).toBeCloseTo(28.6, 1);
    expect(res.ckdStage).toContain('Stage 4');
    expect(res.isRenallyImpaired).toBe(true);
    expect(res.isSevereImpairment).toBe(true);
  });

  it('classifies Stage 1 Normal renal clearance for young healthy adult', () => {
    const res = calculateCockcroftGaultCrCl(41, 84, 0.85, 'male');
    expect(res.creatinineClearanceMlMin).toBeCloseTo(135.9, 1);
    expect(res.ckdStage).toContain('Stage 1');
    expect(res.isRenallyImpaired).toBe(false);
  });

  it('classifies Stage 5 kidney failure when CrCl < 15 mL/min', () => {
    const res = calculateCockcroftGaultCrCl(80, 55, 3.8, 'female');
    expect(res.creatinineClearanceMlMin).toBeLessThan(15);
    expect(res.ckdStage).toContain('Stage 5');
    expect(res.isSevereImpairment).toBe(true);
  });

  it('rejects non-physiological age, weight, or creatinine inputs', () => {
    expect(() => calculateCockcroftGaultCrCl(0, 70, 1.0, 'male')).toThrow(RangeError);
    expect(() => calculateCockcroftGaultCrCl(145, 70, 1.0, 'male')).toThrow(RangeError);
    expect(() => calculateCockcroftGaultCrCl(50, -10, 1.0, 'male')).toThrow(RangeError);
    expect(() => calculateCockcroftGaultCrCl(50, 70, 0, 'male')).toThrow(RangeError);
  });
});

describe('Drug-Drug Interaction Engine (Bidirectional Clinical Matrix)', () => {
  it('flags Warfarin + Aspirin as Major GI hemorrhage risk', () => {
    const report = evaluateCpoeOrder(marcusChen, 'aspirin');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.drugInteractions).toHaveLength(1);
    expect(report.drugInteractions[0].severity).toBe('major');
    expect(report.drugInteractions[0].clinicalEffect).toMatch(/hemorrhage/i);
    expect(report.drugInteractions[0].saferAlternative.length).toBeGreaterThan(5);
  });

  it('flags Warfarin + Aspirin symmetrically in reverse direction (Warfarin added to Aspirin)', () => {
    const report = evaluateCpoeOrder(elenaVance, 'warfarin');
    const warfAsa = report.drugInteractions.find(
      (i) => i.ruleId === 'ddi-warfarin-aspirin'
    );
    expect(warfAsa).toBeDefined();
    expect(warfAsa?.severity).toBe('major');
  });

  it('flags Sildenafil + Nitroglycerin as Major life-threatening hypotension', () => {
    const report = evaluateCpoeOrder(elenaVance, 'sildenafil');
    expect(report.hasBlockingAlert).toBe(true);
    const alert = report.drugInteractions.find(
      (i) => i.ruleId === 'ddi-sildenafil-nitroglycerin'
    );
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe('major');
    expect(alert?.clinicalEffect).toMatch(/hypotension/i);
  });

  it('flags Metformin + IV Contrast (Iohexol) as Major lactic acidosis risk', () => {
    const report = evaluateCpoeOrder(tuanNguyen, 'iv_contrast_iohexol');
    expect(report.hasBlockingAlert).toBe(true);
    const alert = report.drugInteractions.find(
      (i) => i.ruleId === 'ddi-metformin-contrast'
    );
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe('major');
    expect(alert?.clinicalEffect).toMatch(/lactic acidosis/i);
  });

  it('flags Clarithromycin + Simvastatin (Rhabdomyolysis) AND Warfarin (INR spike) simultaneously', () => {
    const report = evaluateCpoeOrder(marcusChen, 'clarithromycin');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.drugInteractions.length).toBeGreaterThanOrEqual(2);
    expect(
      report.drugInteractions.some((i) => i.ruleId === 'ddi-clarithromycin-simvastatin')
    ).toBe(true);
    expect(
      report.drugInteractions.some((i) => i.ruleId === 'ddi-warfarin-clarithromycin')
    ).toBe(true);
  });

  it('flags Lisinopril + Spironolactone as Major Hyperkalemia risk', () => {
    const report = evaluateCpoeOrder(marcusChen, 'spironolactone');
    expect(report.hasBlockingAlert).toBe(true);
    const alert = report.drugInteractions.find(
      (i) => i.ruleId === 'ddi-lisinopril-spironolactone'
    );
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe('major');
    expect(alert?.clinicalEffect).toMatch(/hyperkalemia/i);
  });

  it('flags Moderate DDI (Omeprazole + Clopidogrel CYP2C19 inhibition)', () => {
    const report = evaluateCpoeOrder(sofiaLindqvist, 'clopidogrel');
    expect(report.hasBlockingAlert).toBe(false);
    expect(report.highestSeverity).toBe('moderate');
    expect(report.drugInteractions[0].ruleId).toBe('ddi-omeprazole-clopidogrel');
  });

  it('flags Minor DDI (Atorvastatin + Omeprazole) cleanly without blocking order', () => {
    const report = evaluateCpoeOrder(davidOkafor, 'omeprazole');
    expect(report.hasBlockingAlert).toBe(false);
    expect(report.highestSeverity).toBe('minor');
    expect(report.drugInteractions[0].severity).toBe('minor');
  });

  it('returns clear safety report for Acetaminophen on healthy NKDA patient', () => {
    const report = evaluateCpoeOrder(davidOkafor, 'acetaminophen');
    expect(report.hasBlockingAlert).toBe(false);
    expect(report.highestSeverity).toBe('clear');
    expect(report.drugInteractions).toHaveLength(0);
    expect(report.allergyAlerts).toHaveLength(0);
    expect(report.renalAlert).toBeNull();
  });

  it('audits existing active regimen cleanly and detects pair interactions if present', () => {
    expect(auditActiveMedicationRegimen(marcusChen.medications)).toHaveLength(0);
    const riskyRegimen = [
      ...marcusChen.medications,
      {
        orderId: 'ord-test',
        drugId: 'aspirin',
        genericName: 'Aspirin',
        rxNormCode: '1191',
        doseMg: 81,
        dosesPerDay: 1,
        route: 'PO' as const,
        frequencyLabel: 'QD',
        prescriber: 'Dr. Test',
        orderedAt: '2026-11-27T09:00:00Z',
      },
    ];
    const audit = auditActiveMedicationRegimen(riskyRegimen);
    expect(audit.some((a) => a.ruleId === 'ddi-warfarin-aspirin')).toBe(true);
  });
});

describe('Allergy & Cross-Reactivity Safety Guard', () => {
  it('flags Amoxicillin & Piperacillin-Tazobactam as CRITICAL for Penicillin-allergic patient', () => {
    const amoxReport = evaluateCpoeOrder(elenaVance, 'amoxicillin');
    const zosynReport = evaluateCpoeOrder(elenaVance, 'piperacillin_tazobactam');

    expect(amoxReport.hasBlockingAlert).toBe(true);
    expect(amoxReport.highestSeverity).toBe('critical');
    expect(amoxReport.allergyAlerts[0].matchType).toBe('direct_class');

    expect(zosynReport.hasBlockingAlert).toBe(true);
    expect(zosynReport.allergyAlerts[0].matchType).toBe('direct_class');
  });

  it('flags 1st-gen Cephalosporin (Cephalexin) cross-reactivity according to Penicillin anaphylaxis severity', () => {
    const severeCross = checkAllergyCrossReactivity(
      getFormularyDrug('cephalexin')!,
      elenaVance.allergies
    );
    const moderateCross = checkAllergyCrossReactivity(
      getFormularyDrug('cephalexin')!,
      tuanNguyen.allergies
    );

    expect(severeCross[0].matchType).toBe('cross_reactivity');
    expect(severeCross[0].severity).toBe('critical');
    expect(moderateCross[0].matchType).toBe('cross_reactivity');
    expect(moderateCross[0].severity).toBe('moderate');
  });

  it('flags Aspirin cross-reactivity for patient with NSAID bronchospasm allergy', () => {
    const report = evaluateCpoeOrder(sofiaLindqvist, 'aspirin');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.allergyAlerts[0].matchType).toBe('cross_reactivity');
    expect(report.allergyAlerts[0].severity).toBe('critical');
  });

  it('flags Sulfonamide antibiotic (TMP-SMX) for patient with Sulfa allergy', () => {
    const report = evaluateCpoeOrder(marcusChen, 'tmp_smx');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.allergyAlerts).toHaveLength(1);
    expect(report.allergyAlerts[0].severity).toBe('critical');
  });
});

describe('Renal Dose Adjustment & Weight-Based Dosing Engine', () => {
  it('flags Metformin as CONTRAINDICATED when Cockcroft-Gault CrCl < 30 mL/min', () => {
    const report = evaluateCpoeOrder(elenaVance, 'metformin'); // CrCl 28.6 mL/min
    expect(report.renalAlert).not.toBeNull();
    expect(report.renalAlert?.severity).toBe('contraindicated');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.highestSeverity).toBe('critical');
  });

  it('flags Metformin as dose_adjust when CrCl is between 30 and 45 mL/min', () => {
    const modRenal = calculateCockcroftGaultCrCl(72, 60, 1.5, 'male'); // 37.8 mL/min
    const alert = checkRenalDosing(getFormularyDrug('metformin')!, modRenal);
    expect(alert).not.toBeNull();
    expect(alert?.severity).toBe('dose_adjust');
  });

  it('calculates exact weight-based mg/kg/day and classifies therapeutic, subtherapeutic, supratherapeutic, and max daily overdose', () => {
    const amox = getFormularyDrug('amoxicillin')!;
    // 60 kg patient: therapeutic range 20-45 mg/kg/day -> 1200 to 2700 mg/day, max 3000 mg/day
    const therapeutic = evaluateWeightBasedDose(amox, 60, 500, 3); // 1500 mg/day = 25 mg/kg/day
    expect(therapeutic.dailyDoseMgPerKg).toBe(25);
    expect(therapeutic.status).toBe('therapeutic');

    const sub = evaluateWeightBasedDose(amox, 60, 250, 2); // 500 mg/day = 8.33 mg/kg/day
    expect(sub.status).toBe('subtherapeutic');

    const supra = evaluateWeightBasedDose(amox, 50, 1000, 3); // 3000 mg/day = 60 mg/kg/day (> 45)
    expect(supra.status).toBe('supratherapeutic');

    const overdose = evaluateWeightBasedDose(amox, 80, 1500, 3); // 4500 mg/day (> 3000 max)
    expect(overdose.status).toBe('exceeds_max_daily');
  });

  it('throws error when evaluating unknown drug id', () => {
    expect(() => evaluateCpoeOrder(davidOkafor, 'non_existent_drug')).toThrow();
    expect(checkDrugInteractions(getFormularyDrug('acetaminophen')!, [])).toEqual([]);
  });

  it('flags FDA Boxed Warning Morphine + Lorazepam CNS/respiratory depression as Major', () => {
    const patientOnMorphine = {
      ...davidOkafor,
      medications: [
        {
          orderId: 'ord-morph-1',
          drugId: 'morphine',
          genericName: 'Morphine Sulfate',
          rxNormCode: '7052',
          doseMg: 4,
          dosesPerDay: 4,
          route: 'IV' as const,
          frequencyLabel: 'q6h PRN',
          prescriber: 'Dr. Test',
          orderedAt: '2026-11-27T09:00:00Z',
        },
      ],
    };
    const report = evaluateCpoeOrder(patientOnMorphine, 'lorazepam');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.drugInteractions[0].ruleId).toBe('ddi-morphine-lorazepam');
    expect(report.drugInteractions[0].severity).toBe('major');
  });

  it('flags Lisinopril + Ibuprofen moderate nephrotoxic synergy alongside NSAID allergy', () => {
    const report = evaluateCpoeOrder(sofiaLindqvist, 'ibuprofen');
    expect(report.hasBlockingAlert).toBe(true);
    expect(report.allergyAlerts.length).toBeGreaterThan(0);
    expect(report.drugInteractions.some((d) => d.ruleId === 'ddi-lisinopril-ibuprofen')).toBe(
      true
    );
  });

  it('flags Morphine M6G metabolite accumulation renal caution when CrCl < 45 mL/min', () => {
    const report = evaluateCpoeOrder(elenaVance, 'morphine');
    expect(report.renalAlert).not.toBeNull();
    expect(report.renalAlert?.severity).toBe('dose_adjust');
    expect(report.renalAlert?.guidance).toMatch(/M6G/i);
  });

  it('flags Metoprolol + Diltiazem additive AV nodal blockade as Moderate DDI', () => {
    const report = evaluateCpoeOrder(elenaVance, 'diltiazem');
    expect(report.drugInteractions.some((d) => d.ruleId === 'ddi-metoprolol-diltiazem')).toBe(
      true
    );
  });
});

describe('1-Click Smart Clinical Auto-Substitute Engine (CDS Verified Alternatives)', () => {
  it('auto-substitutes Azithromycin (RxNorm 18631) for Amoxicillin in Penicillin-allergic patient and verifies clear safety', () => {
    const blocked = evaluateCpoeOrder(elenaVance, 'amoxicillin');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute).not.toBeNull();
    expect(blocked.safeSubstitute?.targetDrugId).toBe('azithromycin');
    expect(blocked.safeSubstitute?.rxNormCode).toBe('18631');
    expect(blocked.safeSubstitute?.hasBlockingAlert).toBe(false);

    const recheck = evaluateCpoeOrder(elenaVance, blocked.safeSubstitute!.targetDrugId);
    expect(recheck.hasBlockingAlert).toBe(false);
    expect(recheck.highestSeverity).toBe('clear');
  });

  it('auto-substitutes Acetaminophen (RxNorm 161) when Warfarin + Aspirin Major DDI fires', () => {
    const blocked = evaluateCpoeOrder(marcusChen, 'aspirin');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute?.targetDrugId).toBe('acetaminophen');
    expect(blocked.safeSubstitute?.rxNormCode).toBe('161');
    expect(blocked.safeSubstitute?.verifiedSeverity).toBe('clear');

    const recheck = evaluateCpoeOrder(marcusChen, 'acetaminophen');
    expect(recheck.hasBlockingAlert).toBe(false);
    expect(recheck.drugInteractions).toHaveLength(0);
  });

  it('auto-substitutes Ranolazine (non-nitrate antianginal) when Sildenafil + Nitroglycerin Major DDI fires', () => {
    const blocked = evaluateCpoeOrder(elenaVance, 'sildenafil');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute?.targetDrugId).toBe('ranolazine');
    expect(blocked.safeSubstitute?.rxNormCode).toBe('35829');
    expect(blocked.safeSubstitute?.hasBlockingAlert).toBe(false);

    const recheck = evaluateCpoeOrder(elenaVance, 'ranolazine');
    expect(recheck.hasBlockingAlert).toBe(false);
  });

  it('auto-substitutes Linagliptin (renal-neutral DPP-4i) when Metformin is contraindicated at CrCl < 30 mL/min', () => {
    const blocked = evaluateCpoeOrder(elenaVance, 'metformin');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute?.targetDrugId).toBe('linagliptin');
    expect(blocked.safeSubstitute?.triggerType).toBe('renal');
    expect(blocked.safeSubstitute?.verifiedSeverity).toBe('clear');

    const recheck = evaluateCpoeOrder(elenaVance, 'linagliptin');
    expect(recheck.hasBlockingAlert).toBe(false);
    expect(recheck.renalAlert).toBeNull();
  });

  it('auto-substitutes Azithromycin for Clarithromycin on Simvastatin + Warfarin regimen to avoid CYP3A4 toxicity', () => {
    const blocked = evaluateCpoeOrder(marcusChen, 'clarithromycin');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute?.targetDrugId).toBe('azithromycin');
    expect(blocked.safeSubstitute?.verifiedSeverity).toBe('clear');
  });

  it('auto-substitutes Doxycycline for TMP-SMX in Sulfa-allergic patient on Warfarin', () => {
    const blocked = evaluateCpoeOrder(marcusChen, 'tmp_smx');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute?.targetDrugId).toBe('doxycycline');
    expect(blocked.safeSubstitute?.rxNormCode).toBe('3640');
    expect(blocked.safeSubstitute?.verifiedSeverity).toBe('clear');
  });

  it('auto-substitutes Furosemide for Spironolactone when Lisinopril hyperkalemia DDI fires', () => {
    const blocked = evaluateCpoeOrder(marcusChen, 'spironolactone');
    expect(blocked.hasBlockingAlert).toBe(true);
    expect(blocked.safeSubstitute?.targetDrugId).toBe('furosemide');
    expect(blocked.safeSubstitute?.verifiedSeverity).toBe('clear');
  });
});
