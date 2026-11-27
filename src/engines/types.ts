export type BiologicalSex = 'male' | 'female';

export type ConsciousnessLevel = 'A' | 'C' | 'V' | 'P' | 'U';

export type SpO2Scale = 1 | 2;

export type RhythmPreset =
  | 'normal_sinus'
  | 'sinus_tachycardia'
  | 'atrial_fibrillation'
  | 'st_elevation';

export type News2RiskLevel =
  | 'low'
  | 'low_medium'
  | 'medium'
  | 'high';

export interface VitalSigns {
  respirationRate: number; // breaths per minute
  spo2: number; // percentage 50-100
  spo2Scale: SpO2Scale; // 1 = standard, 2 = confirmed hypercapnic respiratory failure (e.g. COPD)
  supplementalO2: boolean; // true = on oxygen, false = room air
  systolicBp: number; // mmHg
  diastolicBp: number; // mmHg
  heartRate: number; // beats per minute
  etco2MmHg?: number; // End-Tidal CO2 capnography peak (mmHg, normal 35-45)
  consciousness: ConsciousnessLevel; // ACVPU
  temperatureC: number; // Celsius
}

export interface TelemetryAlarmThresholds {
  hrHighBpm: number;
  spo2LowPercent: number;
  etco2HighMmHg: number;
}

export interface TelemetryAlarmAlert {
  id: 'hr_high' | 'spo2_low' | 'etco2_high';
  parameter: 'HR' | 'SpO2' | 'EtCO2';
  currentValue: number;
  thresholdValue: number;
  unit: string;
  severity: 'critical' | 'warning';
  message: string;
}

export interface News2ParameterBreakdown {
  respirationRate: number;
  spo2: number;
  supplementalO2: number;
  systolicBp: number;
  heartRate: number;
  consciousness: number;
  temperatureC: number;
}

export interface News2Assessment {
  totalScore: number; // 0 to 20
  breakdown: News2ParameterBreakdown;
  hasSingleRedScore: boolean; // true if any individual parameter scores 3
  redScoreParameters: (keyof News2ParameterBreakdown)[];
  riskLevel: News2RiskLevel;
  riskLabel: string;
  monitoringFrequency: string;
  clinicalResponse: string;
  meanArterialPressure: number;
}

export type AllergySeverity = 'mild' | 'moderate' | 'severe_anaphylaxis';

export type DrugClass =
  | 'penicillin'
  | 'cephalosporin_1st_gen'
  | 'nsaid'
  | 'antiplatelet'
  | 'anticoagulant'
  | 'nitrate'
  | 'pde5_inhibitor'
  | 'biguanide'
  | 'iodinated_contrast'
  | 'macrolide'
  | 'statin'
  | 'ace_inhibitor'
  | 'potassium_sparing_diuretic'
  | 'beta_blocker'
  | 'calcium_channel_blocker'
  | 'fluoroquinolone'
  | 'antiarrhythmic'
  | 'opioid'
  | 'benzodiazepine'
  | 'ppi'
  | 'sulfonamide'
  | 'analgesic'
  | 'tetracycline'
  | 'antianginal'
  | 'dpp4_inhibitor'
  | 'loop_diuretic';

export interface AllergyRecord {
  id: string;
  substance: string;
  allergenClass: DrugClass | 'sulfa';
  reaction: string;
  severity: AllergySeverity;
  recordedDate: string;
  snomedCode: string;
}

export interface FormularyDrug {
  id: string;
  genericName: string;
  brandExample: string;
  rxNormCode: string;
  drugClass: DrugClass;
  route: 'PO' | 'IV' | 'SL' | 'SC';
  defaultSingleDoseMg: number;
  defaultDosesPerDay: number;
  defaultFrequencyLabel: string;
  therapeuticMgPerKgDayMin?: number;
  therapeuticMgPerKgDayMax?: number;
  maxDailyDoseMg: number;
  renalThresholdCrCl?: number; // CrCl mL/min below which adjustment/contraindication applies
  renalContraindicatedBelowCrCl?: number; // CrCl below which drug is contraindicated
  renalGuidance?: string;
  indication: string;
}

export interface ActiveMedicationOrder {
  orderId: string;
  drugId: string;
  genericName: string;
  rxNormCode: string;
  doseMg: number;
  dosesPerDay: number;
  route: 'PO' | 'IV' | 'SL' | 'SC';
  frequencyLabel: string;
  prescriber: string;
  orderedAt: string;
  overrideReason?: string;
}

export type InteractionSeverity = 'major' | 'moderate' | 'minor';

export interface DrugInteractionRule {
  id: string;
  drugAId: string;
  drugBId: string;
  severity: InteractionSeverity;
  clinicalEffect: string;
  mechanism: string;
  recommendation: string;
  saferAlternative: string;
}

export interface DrugInteractionAlert {
  ruleId: string;
  severity: InteractionSeverity;
  offendingDrugId: string;
  offendingDrugName: string;
  interactingWithDrugId: string;
  interactingWithDrugName: string;
  clinicalEffect: string;
  mechanism: string;
  recommendation: string;
  saferAlternative: string;
}

export interface AllergyCrossReactivityAlert {
  allergyId: string;
  allergenSubstance: string;
  candidateDrugId: string;
  candidateDrugName: string;
  matchType: 'direct_class' | 'cross_reactivity';
  severity: 'critical' | 'moderate';
  reactionRisk: string;
  clinicalGuidance: string;
}

export interface RenalFunctionAssessment {
  creatinineClearanceMlMin: number;
  ckdStage: string;
  isRenallyImpaired: boolean;
  isSevereImpairment: boolean;
}

export interface RenalDoseAlert {
  drugId: string;
  drugName: string;
  severity: 'contraindicated' | 'dose_adjust';
  patientCrCl: number;
  thresholdCrCl: number;
  guidance: string;
}

export interface WeightBasedDoseCheck {
  drugId: string;
  drugName: string;
  patientWeightKg: number;
  singleDoseMg: number;
  dosesPerDay: number;
  totalDailyDoseMg: number;
  singleDoseMgPerKg: number;
  dailyDoseMgPerKg: number;
  status: 'subtherapeutic' | 'therapeutic' | 'supratherapeutic' | 'exceeds_max_daily';
  maxDailyDoseMg: number;
  message: string;
}

export interface SafeSubstituteRecommendation {
  targetDrugId: string;
  targetDrugName: string;
  rxNormCode: string;
  route: FormularyDrug['route'];
  singleDoseMg: number;
  dosesPerDay: number;
  frequencyLabel: string;
  triggerType: 'allergy' | 'ddi' | 'renal';
  rationale: string;
  verifiedSeverity: CpoeSafetyReport['highestSeverity'];
  hasBlockingAlert: boolean;
}

export interface CpoeSafetyReport {
  candidateDrug: FormularyDrug;
  hasBlockingAlert: boolean;
  highestSeverity: 'critical' | 'major' | 'moderate' | 'minor' | 'clear';
  drugInteractions: DrugInteractionAlert[];
  allergyAlerts: AllergyCrossReactivityAlert[];
  renalAlert: RenalDoseAlert | null;
  weightDoseCheck: WeightBasedDoseCheck;
  renalFunction: RenalFunctionAssessment;
  safeSubstitute?: SafeSubstituteRecommendation | null;
}

export interface LabPoint {
  timestamp: string;
  label: string;
  value: number;
}

export interface LabTrendSeries {
  id: string;
  name: string;
  loincCode: string;
  unit: string;
  referenceLow: number;
  referenceHigh: number;
  points: LabPoint[];
}

export interface SoapNote {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  author: string;
  updatedAt: string;
}

export interface PatientRecord {
  id: string;
  mrn: string;
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  ageYears: number;
  sex: BiologicalSex;
  weightKg: number;
  heightCm: number;
  serumCreatinineMgDl: number;
  ward: string;
  bed: string;
  encounterId: string;
  admissionDate: string;
  attendingPhysician: string;
  primaryDiagnosis: string;
  icd10Code: string;
  codeStatus: 'Full Code' | 'DNR / DNI';
  rhythmPreset: RhythmPreset;
  vitals: VitalSigns;
  allergies: AllergyRecord[];
  medications: ActiveMedicationOrder[];
  labTrends: LabTrendSeries[];
  soapNote: SoapNote;
}
