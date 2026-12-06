import type { BiologicalSex, RenalFunctionAssessment } from './types';

/**
 * Cockcroft-Gault Creatinine Clearance (mL/min)
 * Formula: ((140 - age) * weightKg) / (72 * SCr) * (0.85 if female)
 * Kept in a dedicated zero-dependency micro-module so T=0 clinical shell
 * does not pull the full CPOE formulary & DDI rule catalog eagerly.
 */
export function calculateCockcroftGaultCrCl(
  ageYears: number,
  weightKg: number,
  serumCreatinineMgDl: number,
  sex: BiologicalSex,
): RenalFunctionAssessment {
  if (ageYears <= 0 || ageYears >= 140) {
    throw new RangeError('Patient age must be between 1 and 139 years.');
  }
  if (weightKg <= 0) {
    throw new RangeError('Patient weight must be positive.');
  }
  if (serumCreatinineMgDl <= 0) {
    throw new RangeError('Serum creatinine must be positive.');
  }

  const sexMultiplier = sex === 'female' ? 0.85 : 1.0;
  const rawCrCl =
    (((140 - ageYears) * weightKg) / (72 * serumCreatinineMgDl)) * sexMultiplier;
  const creatinineClearanceMlMin = Math.round(rawCrCl * 10) / 10;

  let ckdStage: string;
  if (creatinineClearanceMlMin >= 90) {
    ckdStage = 'Stage 1 (Normal >= 90)';
  } else if (creatinineClearanceMlMin >= 60) {
    ckdStage = 'Stage 2 (Mild 60–89)';
  } else if (creatinineClearanceMlMin >= 45) {
    ckdStage = 'Stage 3a (Mild-Mod 45–59)';
  } else if (creatinineClearanceMlMin >= 30) {
    ckdStage = 'Stage 3b (Mod-Severe 30–44)';
  } else if (creatinineClearanceMlMin >= 15) {
    ckdStage = 'Stage 4 (Severe 15–29)';
  } else {
    ckdStage = 'Stage 5 (Kidney Failure < 15)';
  }

  return {
    creatinineClearanceMlMin,
    ckdStage,
    isRenallyImpaired: creatinineClearanceMlMin < 60,
    isSevereImpairment: creatinineClearanceMlMin < 30,
  };
}
