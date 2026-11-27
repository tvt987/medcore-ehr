import type {
  ActiveMedicationOrder,
  AllergyCrossReactivityAlert,
  AllergyRecord,
  BiologicalSex,
  CpoeSafetyReport,
  DrugInteractionAlert,
  DrugInteractionRule,
  FormularyDrug,
  PatientRecord,
  RenalDoseAlert,
  RenalFunctionAssessment,
  SafeSubstituteRecommendation,
  WeightBasedDoseCheck,
} from './types';

/**
 * Clinical Hospital Formulary with authentic RxNorm CUIs, weight-based bounds & renal thresholds
 */
export const CLINICAL_FORMULARY: FormularyDrug[] = [
  {
    id: 'warfarin',
    genericName: 'Warfarin',
    brandExample: 'Coumadin',
    rxNormCode: '11289',
    drugClass: 'anticoagulant',
    route: 'PO',
    defaultSingleDoseMg: 5,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily (evening)',
    therapeuticMgPerKgDayMin: 0.03,
    therapeuticMgPerKgDayMax: 0.15,
    maxDailyDoseMg: 15,
    indication: 'Anticoagulation (AFib / VTE)',
  },
  {
    id: 'aspirin',
    genericName: 'Aspirin',
    brandExample: 'Bayer / Ecotrin',
    rxNormCode: '1191',
    drugClass: 'antiplatelet',
    route: 'PO',
    defaultSingleDoseMg: 81,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily',
    therapeuticMgPerKgDayMin: 0.8,
    therapeuticMgPerKgDayMax: 5.0,
    maxDailyDoseMg: 325,
    indication: 'Antiplatelet / Acute Coronary Syndrome',
  },
  {
    id: 'sildenafil',
    genericName: 'Sildenafil',
    brandExample: 'Revatio / Viagra',
    rxNormCode: '136411',
    drugClass: 'pde5_inhibitor',
    route: 'PO',
    defaultSingleDoseMg: 50,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily PRN',
    therapeuticMgPerKgDayMin: 0.3,
    therapeuticMgPerKgDayMax: 1.5,
    maxDailyDoseMg: 100,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Initiate at 25 mg due to reduced hepatic/renal clearance.',
    indication: 'Pulmonary Arterial Hypertension / PDE-5',
  },
  {
    id: 'nitroglycerin',
    genericName: 'Nitroglycerin',
    brandExample: 'Nitrostat',
    rxNormCode: '4917',
    drugClass: 'nitrate',
    route: 'SL',
    defaultSingleDoseMg: 0.4,
    defaultDosesPerDay: 3,
    defaultFrequencyLabel: 'q5min PRN chest pain (max 3 doses)',
    maxDailyDoseMg: 2.4,
    indication: 'Acute Angina / Coronary Vasodilation',
  },
  {
    id: 'metformin',
    genericName: 'Metformin',
    brandExample: 'Glucophage',
    rxNormCode: '6809',
    drugClass: 'biguanide',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'BID with meals',
    therapeuticMgPerKgDayMin: 7,
    therapeuticMgPerKgDayMax: 35,
    maxDailyDoseMg: 2000,
    renalThresholdCrCl: 45,
    renalContraindicatedBelowCrCl: 30,
    renalGuidance:
      'Contraindicated if CrCl < 30 mL/min (fatal lactic acidosis). For CrCl 30–45 mL/min, cap max dose at 1000 mg/day and avoid initiation.',
    indication: 'Type 2 Diabetes Mellitus',
  },
  {
    id: 'iv_contrast_iohexol',
    genericName: 'Iohexol (IV Contrast)',
    brandExample: 'Omnipaque 350',
    rxNormCode: '5956',
    drugClass: 'iodinated_contrast',
    route: 'IV',
    defaultSingleDoseMg: 35000,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Single CT Angiography bolus',
    maxDailyDoseMg: 52500,
    renalThresholdCrCl: 45,
    renalGuidance:
      'CrCl < 45 mL/min: High contrast-associated AKI risk. Pre-hydrate with 0.9% NaCl isotonic crystalloid and hold nephrotoxins.',
    indication: 'Contrast-Enhanced CT / Coronary Angiography',
  },
  {
    id: 'clarithromycin',
    genericName: 'Clarithromycin',
    brandExample: 'Biaxin',
    rxNormCode: '21212',
    drugClass: 'macrolide',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h',
    therapeuticMgPerKgDayMin: 7.5,
    therapeuticMgPerKgDayMax: 15,
    maxDailyDoseMg: 1000,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Reduce dose by 50% (250 mg q12h or 500 mg q24h).',
    indication: 'Atypical Respiratory / Macrolide Antibiotic',
  },
  {
    id: 'simvastatin',
    genericName: 'Simvastatin',
    brandExample: 'Zocor',
    rxNormCode: '36567',
    drugClass: 'statin',
    route: 'PO',
    defaultSingleDoseMg: 40,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily at bedtime',
    maxDailyDoseMg: 40,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Initiate cautiously at 5 mg/day; monitor CK for myopathy.',
    indication: 'Hyperlipidemia / Secondary CV Prevention',
  },
  {
    id: 'atorvastatin',
    genericName: 'Atorvastatin',
    brandExample: 'Lipitor',
    rxNormCode: '83367',
    drugClass: 'statin',
    route: 'PO',
    defaultSingleDoseMg: 40,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily',
    maxDailyDoseMg: 80,
    indication: 'High-Intensity Statin Therapy',
  },
  {
    id: 'lisinopril',
    genericName: 'Lisinopril',
    brandExample: 'Prinivil / Zestril',
    rxNormCode: '29046',
    drugClass: 'ace_inhibitor',
    route: 'PO',
    defaultSingleDoseMg: 10,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily',
    maxDailyDoseMg: 40,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Start at 2.5–5 mg/day; monitor serum K+ and SCr within 5 days.',
    indication: 'Hypertension / Heart Failure / Post-MI',
  },
  {
    id: 'spironolactone',
    genericName: 'Spironolactone',
    brandExample: 'Aldactone',
    rxNormCode: '9997',
    drugClass: 'potassium_sparing_diuretic',
    route: 'PO',
    defaultSingleDoseMg: 25,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily',
    maxDailyDoseMg: 100,
    renalThresholdCrCl: 45,
    renalContraindicatedBelowCrCl: 30,
    renalGuidance:
      'Contraindicated if CrCl < 30 mL/min due to severe hyperkalemia. CrCl 30–45 mL/min: reduce to 12.5 mg every other day.',
    indication: 'HFrEF Aldosterone Antagonist / Edema',
  },
  {
    id: 'amoxicillin',
    genericName: 'Amoxicillin',
    brandExample: 'Amoxil',
    rxNormCode: '723',
    drugClass: 'penicillin',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 3,
    defaultFrequencyLabel: 'q8h',
    therapeuticMgPerKgDayMin: 20,
    therapeuticMgPerKgDayMax: 45,
    maxDailyDoseMg: 3000,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Extend dosing interval to 500 mg q12h.',
    indication: 'Beta-Lactam Community-Acquired Infection',
  },
  {
    id: 'piperacillin_tazobactam',
    genericName: 'Piperacillin-Tazobactam',
    brandExample: 'Zosyn',
    rxNormCode: '152834',
    drugClass: 'penicillin',
    route: 'IV',
    defaultSingleDoseMg: 4500,
    defaultDosesPerDay: 3,
    defaultFrequencyLabel: 'q8h extended infusion',
    therapeuticMgPerKgDayMin: 120,
    therapeuticMgPerKgDayMax: 240,
    maxDailyDoseMg: 18000,
    renalThresholdCrCl: 40,
    renalGuidance: 'CrCl 20–40 mL/min: Reduce to 2.25 g IV q6h (or 3.375 g q8h for nosocomial pneumonia).',
    indication: 'Broad-Spectrum Antipseudomonal Coverage',
  },
  {
    id: 'cephalexin',
    genericName: 'Cephalexin',
    brandExample: 'Keflex',
    rxNormCode: '2231',
    drugClass: 'cephalosporin_1st_gen',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 4,
    defaultFrequencyLabel: 'q6h',
    therapeuticMgPerKgDayMin: 25,
    therapeuticMgPerKgDayMax: 50,
    maxDailyDoseMg: 4000,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Reduce to 250–500 mg q12h.',
    indication: '1st-Gen Cephalosporin (Skin/Soft Tissue)',
  },
  {
    id: 'ibuprofen',
    genericName: 'Ibuprofen',
    brandExample: 'Advil / Motrin',
    rxNormCode: '5640',
    drugClass: 'nsaid',
    route: 'PO',
    defaultSingleDoseMg: 400,
    defaultDosesPerDay: 3,
    defaultFrequencyLabel: 'q8h PRN pain',
    therapeuticMgPerKgDayMin: 10,
    therapeuticMgPerKgDayMax: 30,
    maxDailyDoseMg: 2400,
    renalThresholdCrCl: 45,
    renalContraindicatedBelowCrCl: 30,
    renalGuidance: 'Avoid NSAIDs if CrCl < 30 mL/min (afferent arteriolar vasoconstriction & AKI).',
    indication: 'Anti-inflammatory Analgesic',
  },
  {
    id: 'metoprolol',
    genericName: 'Metoprolol Tartrate',
    brandExample: 'Lopressor',
    rxNormCode: '6918',
    drugClass: 'beta_blocker',
    route: 'PO',
    defaultSingleDoseMg: 25,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'BID',
    maxDailyDoseMg: 200,
    indication: 'Rate Control / Post-MI Beta Blockade',
  },
  {
    id: 'diltiazem',
    genericName: 'Diltiazem',
    brandExample: 'Cardizem',
    rxNormCode: '3443',
    drugClass: 'calcium_channel_blocker',
    route: 'PO',
    defaultSingleDoseMg: 60,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h',
    maxDailyDoseMg: 360,
    indication: 'Rate Control (AFib) / Vasospastic Angina',
  },
  {
    id: 'ciprofloxacin',
    genericName: 'Ciprofloxacin',
    brandExample: 'Cipro',
    rxNormCode: '2551',
    drugClass: 'fluoroquinolone',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h',
    therapeuticMgPerKgDayMin: 10,
    therapeuticMgPerKgDayMax: 20,
    maxDailyDoseMg: 1500,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl < 30 mL/min: Reduce frequency to 500 mg q24h.',
    indication: 'Gram-Negative / Urinary & Pulmonary Coverage',
  },
  {
    id: 'omeprazole',
    genericName: 'Omeprazole',
    brandExample: 'Prilosec',
    rxNormCode: '7646',
    drugClass: 'ppi',
    route: 'PO',
    defaultSingleDoseMg: 20,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily before breakfast',
    maxDailyDoseMg: 40,
    indication: 'GI Stress Ulcer Prophylaxis / GERD',
  },
  {
    id: 'clopidogrel',
    genericName: 'Clopidogrel',
    brandExample: 'Plavix',
    rxNormCode: '32968',
    drugClass: 'antiplatelet',
    route: 'PO',
    defaultSingleDoseMg: 75,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily',
    maxDailyDoseMg: 75,
    indication: 'P2Y12 Inhibitor / Dual Antiplatelet Therapy',
  },
  {
    id: 'morphine',
    genericName: 'Morphine Sulfate',
    brandExample: 'MS Contin',
    rxNormCode: '7052',
    drugClass: 'opioid',
    route: 'IV',
    defaultSingleDoseMg: 4,
    defaultDosesPerDay: 4,
    defaultFrequencyLabel: 'q6h PRN severe pain',
    therapeuticMgPerKgDayMin: 0.1,
    therapeuticMgPerKgDayMax: 0.6,
    maxDailyDoseMg: 40,
    renalThresholdCrCl: 45,
    renalGuidance:
      'CrCl < 45 mL/min: Active M6G metabolite accumulates causing neurotoxicity/respiratory depression. Prefer Hydromorphone or Fentanyl.',
    indication: 'Acute Severe Pain / Refractory Angina',
  },
  {
    id: 'lorazepam',
    genericName: 'Lorazepam',
    brandExample: 'Ativan',
    rxNormCode: '6470',
    drugClass: 'benzodiazepine',
    route: 'IV',
    defaultSingleDoseMg: 1,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h PRN severe agitation',
    maxDailyDoseMg: 6,
    indication: 'Acute Anxiolysis / Seizure Control',
  },
  {
    id: 'tmp_smx',
    genericName: 'Trimethoprim-Sulfamethoxazole',
    brandExample: 'Bactrim DS',
    rxNormCode: '10831',
    drugClass: 'sulfonamide',
    route: 'PO',
    defaultSingleDoseMg: 800,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h',
    maxDailyDoseMg: 3200,
    renalThresholdCrCl: 30,
    renalGuidance: 'CrCl 15–30 mL/min: Reduce dose by 50%; avoid if CrCl < 15 mL/min.',
    indication: 'MRSA / UTI / Pneumocystis Coverage',
  },
  {
    id: 'acetaminophen',
    genericName: 'Acetaminophen',
    brandExample: 'Tylenol',
    rxNormCode: '161',
    drugClass: 'analgesic',
    route: 'PO',
    defaultSingleDoseMg: 650,
    defaultDosesPerDay: 4,
    defaultFrequencyLabel: 'q6h PRN fever/pain',
    therapeuticMgPerKgDayMin: 20,
    therapeuticMgPerKgDayMax: 60,
    maxDailyDoseMg: 3000,
    indication: 'Non-NSAID Antipyretic / Mild-Moderate Analgesia',
  },
  {
    id: 'azithromycin',
    genericName: 'Azithromycin',
    brandExample: 'Zithromax',
    rxNormCode: '18631',
    drugClass: 'macrolide',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily (Day 1 load, then 250 mg q24h)',
    therapeuticMgPerKgDayMin: 4,
    therapeuticMgPerKgDayMax: 12,
    maxDailyDoseMg: 500,
    indication: 'Penicillin-Safe / Non-CYP3A4 Macrolide Antibiotic',
  },
  {
    id: 'doxycycline',
    genericName: 'Doxycycline',
    brandExample: 'Vibramycin',
    rxNormCode: '3640',
    drugClass: 'tetracycline',
    route: 'PO',
    defaultSingleDoseMg: 100,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h with full glass of water',
    therapeuticMgPerKgDayMin: 1.5,
    therapeuticMgPerKgDayMax: 4.5,
    maxDailyDoseMg: 200,
    indication: 'Sulfa-Safe / Beta-Lactam-Safe Broad-Spectrum Antimicrobial',
  },
  {
    id: 'pantoprazole',
    genericName: 'Pantoprazole',
    brandExample: 'Protonix',
    rxNormCode: '40790',
    drugClass: 'ppi',
    route: 'PO',
    defaultSingleDoseMg: 40,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily before breakfast',
    maxDailyDoseMg: 80,
    indication: 'Clopidogrel-Safe PPI (Minimal CYP2C19 Inhibition)',
  },
  {
    id: 'ranolazine',
    genericName: 'Ranolazine',
    brandExample: 'Ranexa',
    rxNormCode: '35829',
    drugClass: 'antianginal',
    route: 'PO',
    defaultSingleDoseMg: 500,
    defaultDosesPerDay: 2,
    defaultFrequencyLabel: 'q12h extended-release',
    maxDailyDoseMg: 2000,
    indication: 'Non-Nitrate / Hemodynamically Neutral Antianginal',
  },
  {
    id: 'linagliptin',
    genericName: 'Linagliptin',
    brandExample: 'Tradjenta',
    rxNormCode: '1100699',
    drugClass: 'dpp4_inhibitor',
    route: 'PO',
    defaultSingleDoseMg: 5,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily (no renal dose adjustment required)',
    maxDailyDoseMg: 5,
    indication: 'CKD-Safe Glycemic Therapy (Biliary Elimination)',
  },
  {
    id: 'furosemide',
    genericName: 'Furosemide',
    brandExample: 'Lasix',
    rxNormCode: '4603',
    drugClass: 'loop_diuretic',
    route: 'PO',
    defaultSingleDoseMg: 40,
    defaultDosesPerDay: 1,
    defaultFrequencyLabel: 'Once daily in morning',
    maxDailyDoseMg: 160,
    indication: 'Potassium-Wasting Loop Diuretic (Volume Overload / HF)',
  },
];

export function getFormularyDrug(drugId: string): FormularyDrug | undefined {
  return CLINICAL_FORMULARY.find((d) => d.id === drugId);
}

/**
 * Curated high-alert clinical Drug-Drug Interaction knowledge base (bidirectional)
 */
export const DRUG_INTERACTION_RULES: DrugInteractionRule[] = [
  {
    id: 'ddi-warfarin-aspirin',
    drugAId: 'warfarin',
    drugBId: 'aspirin',
    severity: 'major',
    clinicalEffect: 'Severe gastrointestinal & intracranial hemorrhage risk (2.5–3x increase).',
    mechanism:
      'Synergistic antithrombotic blockade: Vitamin K antagonist anticoagulation combined with irreversible COX-1 antiplatelet aggregation and gastric mucosal injury.',
    recommendation:
      'Avoid dual therapy unless strict mechanical valve or recent PCI indication; check INR within 48h and add PPI gastroprotection if unavoidable.',
    saferAlternative: 'Acetaminophen (for analgesia) or discontinue aspirin once stabilized per cardiology.',
  },
  {
    id: 'ddi-sildenafil-nitroglycerin',
    drugAId: 'sildenafil',
    drugBId: 'nitroglycerin',
    severity: 'major',
    clinicalEffect: 'Life-threatening refractory hypotension, syncope, and coronary hypoperfusion.',
    mechanism:
      'Nitrates stimulate nitric oxide/cGMP synthesis while PDE-5 inhibitors block cGMP breakdown, producing profound synergistic systemic vasodilation.',
    recommendation:
      'STRICTLY CONTRAINDICATED within 24 hours of sildenafil administration. Use non-nitrate antianginal therapy.',
    saferAlternative: 'Beta-blocker titration (Metoprolol) or non-nitrate vasodilator under telemetry.',
  },
  {
    id: 'ddi-metformin-contrast',
    drugAId: 'metformin',
    drugBId: 'iv_contrast_iohexol',
    severity: 'major',
    clinicalEffect: 'Contrast-associated AKI precipitating fatal Metformin-Associated Lactic Acidosis (MALA).',
    mechanism:
      'Iodinated IV contrast reduces renal tubular perfusion, causing rapid accumulation of renally cleared metformin and impaired hepatic lactate metabolism.',
    recommendation:
      'Hold Metformin at time of procedure and for 48 hours post-contrast; resume only after confirming stable eGFR/CrCl.',
    saferAlternative: 'Temporary basal-bolus inpatient insulin protocol during peri-contrast window.',
  },
  {
    id: 'ddi-clarithromycin-simvastatin',
    drugAId: 'clarithromycin',
    drugBId: 'simvastatin',
    severity: 'major',
    clinicalEffect: 'Severe statin toxicity, Rhabdomyolysis, myoglobinuria, and acute kidney injury.',
    mechanism:
      'Clarithromycin is a potent CYP3A4 and OATP1B1 inhibitor, elevating simvastatin AUC by up to 10-fold.',
    recommendation:
      'CONTRAINDICATED combination. Suspend simvastatin during macrolide course or select a non-CYP3A4 macrolide.',
    saferAlternative: 'Azithromycin (minimal CYP3A4 inhibition) or switch statin to Pravastatin/Rosuvastatin.',
  },
  {
    id: 'ddi-lisinopril-spironolactone',
    drugAId: 'lisinopril',
    drugBId: 'spironolactone',
    severity: 'major',
    clinicalEffect: 'Severe Hyperkalemia (K+ > 6.0 mEq/L) risking lethal ventricular arrhythmias.',
    mechanism:
      'Additive suppression of aldosterone secretion (ACE inhibition) and mineralocorticoid receptor blockade markedly impairs renal potassium excretion.',
    recommendation:
      'Check baseline serum K+ and renal panel; recheck within 72 hours and 1 week. Avoid if K+ > 5.0 mEq/L or CrCl < 30 mL/min.',
    saferAlternative: 'Loop or thiazide diuretic (if edema management) or close electrolyte titration.',
  },
  {
    id: 'ddi-warfarin-clarithromycin',
    drugAId: 'warfarin',
    drugBId: 'clarithromycin',
    severity: 'major',
    clinicalEffect: 'Markedly supratherapeutic INR and major spontaneous bleeding.',
    mechanism:
      'CYP3A4/CYP2C9 inhibition combined with reduction of Vitamin K-producing gut flora potentiates warfarin clearance reduction.',
    recommendation:
      'Avoid if possible; otherwise reduce empiric warfarin dose 25–35% and check INR in 48–72 hours.',
    saferAlternative: 'Doxycycline or non-interacting targeted antimicrobial based on culture.',
  },
  {
    id: 'ddi-morphine-lorazepam',
    drugAId: 'morphine',
    drugBId: 'lorazepam',
    severity: 'major',
    clinicalEffect: 'FDA Boxed Warning: Profound sedation, respiratory arrest, and coma.',
    mechanism:
      'Synergistic mu-opioid and GABA-A central nervous system depression of medullary respiratory drive.',
    recommendation:
      'Avoid concurrent IV opioid + benzodiazepine unless continuously monitored with pulse oximetry, capnography, and bedside naloxone.',
    saferAlternative: 'Non-opioid multimodal analgesia (Acetaminophen) and non-pharmacologic delirium protocol.',
  },
  {
    id: 'ddi-warfarin-tmp-smx',
    drugAId: 'warfarin',
    drugBId: 'tmp_smx',
    severity: 'major',
    clinicalEffect: 'Acute INR elevation (often > 5.0) and severe hemorrhage risk.',
    mechanism: 'Sulfamethoxazole potently inhibits CYP2C9-mediated metabolism of active S-warfarin.',
    recommendation: 'Select alternative antibiotic or proactively lower warfarin dose with serial INR checks.',
    saferAlternative: 'Nitrofurantoin (if CrCl > 30) or Cephalexin based on susceptibility.',
  },
  {
    id: 'ddi-lisinopril-ibuprofen',
    drugAId: 'lisinopril',
    drugBId: 'ibuprofen',
    severity: 'moderate',
    clinicalEffect: 'Acute kidney injury ("nephrotoxic synergy") and blunted antihypertensive control.',
    mechanism:
      'NSAID-mediated afferent arteriolar vasoconstriction combined with ACEi efferent vasodilation collapses glomerular filtration pressure.',
    recommendation:
      'Avoid NSAIDs in patients on ACE inhibitors, especially with volume depletion or CKD.',
    saferAlternative: 'Acetaminophen 650 mg PO q6h PRN (max 3 g/day).',
  },
  {
    id: 'ddi-metoprolol-diltiazem',
    drugAId: 'metoprolol',
    drugBId: 'diltiazem',
    severity: 'moderate',
    clinicalEffect: 'Symptomatic bradycardia, high-grade AV block, and worsened hypotension.',
    mechanism:
      'Additive negative chronotropic and dromotropic blockade at SA and AV nodes.',
    recommendation:
      'Monitor PR interval and heart rate continuously on ECG telemetry; avoid IV co-administration.',
    saferAlternative: 'Optimize single rate-control agent monotherapy before dual AV nodal blockade.',
  },
  {
    id: 'ddi-omeprazole-clopidogrel',
    drugAId: 'omeprazole',
    drugBId: 'clopidogrel',
    severity: 'moderate',
    clinicalEffect: 'Reduced antiplatelet efficacy and heightened stent thrombosis / MACE risk.',
    mechanism:
      'Omeprazole inhibits CYP2C19 conversion of clopidogrel prodrug into its active thiol metabolite.',
    recommendation: 'Replace omeprazole with a PPI that has minimal CYP2C19 inhibition.',
    saferAlternative: 'Pantoprazole 40 mg PO once daily.',
  },
  {
    id: 'ddi-aspirin-ibuprofen',
    drugAId: 'aspirin',
    drugBId: 'ibuprofen',
    severity: 'moderate',
    clinicalEffect: 'Loss of cardioprotective aspirin antiplatelet effect and increased GI ulceration.',
    mechanism:
      'Ibuprofen competitively occupies the COX-1 acetylation binding site, blocking irreversible platelet inhibition by aspirin.',
    recommendation: 'Avoid regular NSAID co-administration or dose aspirin at least 2 hours prior.',
    saferAlternative: 'Acetaminophen or topical analgesic.',
  },
  {
    id: 'ddi-atorvastatin-omeprazole',
    drugAId: 'atorvastatin',
    drugBId: 'omeprazole',
    severity: 'minor',
    clinicalEffect: 'Mildly elevated statin plasma exposure; low clinical risk of myalgia.',
    mechanism: 'Weak P-glycoprotein / CYP3A4 competitive interaction.',
    recommendation: 'No empiric dose change required; advise reporting unexplained muscle pain.',
    saferAlternative: 'Continue current regimen or use Pantoprazole if symptomatic.',
  },
];

/**
 * Cockcroft-Gault Creatinine Clearance (mL/min)
 * Formula: ((140 - age) * weightKg) / (72 * SCr) * (0.85 if female)
 */
export function calculateCockcroftGaultCrCl(
  ageYears: number,
  weightKg: number,
  serumCreatinineMgDl: number,
  sex: BiologicalSex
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

/**
 * Weight-based dosing calculator (mg/kg single dose & mg/kg/day)
 */
export function evaluateWeightBasedDose(
  drug: FormularyDrug,
  patientWeightKg: number,
  singleDoseMg: number,
  dosesPerDay: number
): WeightBasedDoseCheck {
  if (patientWeightKg <= 0) {
    throw new RangeError('Patient weight must be positive.');
  }
  const safeSingle = Math.max(0, singleDoseMg);
  const safeFreq = Math.max(1, dosesPerDay);
  const totalDailyDoseMg = Math.round(safeSingle * safeFreq * 100) / 100;
  const singleDoseMgPerKg = Math.round((safeSingle / patientWeightKg) * 100) / 100;
  const dailyDoseMgPerKg =
    Math.round((totalDailyDoseMg / patientWeightKg) * 100) / 100;

  if (totalDailyDoseMg > drug.maxDailyDoseMg) {
    return {
      drugId: drug.id,
      drugName: drug.genericName,
      patientWeightKg,
      singleDoseMg: safeSingle,
      dosesPerDay: safeFreq,
      totalDailyDoseMg,
      singleDoseMgPerKg,
      dailyDoseMgPerKg,
      status: 'exceeds_max_daily',
      maxDailyDoseMg: drug.maxDailyDoseMg,
      message: `Total daily dose (${totalDailyDoseMg} mg/day) exceeds maximum adult daily ceiling (${drug.maxDailyDoseMg} mg/day).`,
    };
  }

  if (
    drug.therapeuticMgPerKgDayMax !== undefined &&
    dailyDoseMgPerKg > drug.therapeuticMgPerKgDayMax
  ) {
    return {
      drugId: drug.id,
      drugName: drug.genericName,
      patientWeightKg,
      singleDoseMg: safeSingle,
      dosesPerDay: safeFreq,
      totalDailyDoseMg,
      singleDoseMgPerKg,
      dailyDoseMgPerKg,
      status: 'supratherapeutic',
      maxDailyDoseMg: drug.maxDailyDoseMg,
      message: `Weight-adjusted dose (${dailyDoseMgPerKg} mg/kg/day) exceeds therapeutic upper bound (${drug.therapeuticMgPerKgDayMax} mg/kg/day).`,
    };
  }

  if (
    drug.therapeuticMgPerKgDayMin !== undefined &&
    dailyDoseMgPerKg < drug.therapeuticMgPerKgDayMin
  ) {
    return {
      drugId: drug.id,
      drugName: drug.genericName,
      patientWeightKg,
      singleDoseMg: safeSingle,
      dosesPerDay: safeFreq,
      totalDailyDoseMg,
      singleDoseMgPerKg,
      dailyDoseMgPerKg,
      status: 'subtherapeutic',
      maxDailyDoseMg: drug.maxDailyDoseMg,
      message: `Weight-adjusted dose (${dailyDoseMgPerKg} mg/kg/day) is below target range (${drug.therapeuticMgPerKgDayMin}–${drug.therapeuticMgPerKgDayMax} mg/kg/day).`,
    };
  }

  return {
    drugId: drug.id,
    drugName: drug.genericName,
    patientWeightKg,
    singleDoseMg: safeSingle,
    dosesPerDay: safeFreq,
    totalDailyDoseMg,
    singleDoseMgPerKg,
    dailyDoseMgPerKg,
    status: 'therapeutic',
    maxDailyDoseMg: drug.maxDailyDoseMg,
    message: `Within safe clinical weight-based parameters (${dailyDoseMgPerKg} mg/kg/day; max ${drug.maxDailyDoseMg} mg/day).`,
  };
}

/**
 * Bidirectional Drug-Drug Interaction detection against active patient orders
 */
export function checkDrugInteractions(
  candidateDrug: FormularyDrug,
  activeMedications: ActiveMedicationOrder[]
): DrugInteractionAlert[] {
  const alerts: DrugInteractionAlert[] = [];
  const seenRuleIds = new Set<string>();

  for (const activeOrder of activeMedications) {
    for (const rule of DRUG_INTERACTION_RULES) {
      const forwardMatch =
        rule.drugAId === candidateDrug.id && rule.drugBId === activeOrder.drugId;
      const reverseMatch =
        rule.drugBId === candidateDrug.id && rule.drugAId === activeOrder.drugId;

      if ((forwardMatch || reverseMatch) && !seenRuleIds.has(rule.id)) {
        seenRuleIds.add(rule.id);
        alerts.push({
          ruleId: rule.id,
          severity: rule.severity,
          offendingDrugId: candidateDrug.id,
          offendingDrugName: candidateDrug.genericName,
          interactingWithDrugId: activeOrder.drugId,
          interactingWithDrugName: activeOrder.genericName,
          clinicalEffect: rule.clinicalEffect,
          mechanism: rule.mechanism,
          recommendation: rule.recommendation,
          saferAlternative: rule.saferAlternative,
        });
      }
    }
  }

  const order: Record<'major' | 'moderate' | 'minor', number> = {
    major: 0,
    moderate: 1,
    minor: 2,
  };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

/**
 * Evaluates Patient Allergy & Beta-Lactam / Class Cross-Reactivity
 */
export function checkAllergyCrossReactivity(
  candidateDrug: FormularyDrug,
  allergies: AllergyRecord[]
): AllergyCrossReactivityAlert[] {
  const alerts: AllergyCrossReactivityAlert[] = [];

  for (const allergy of allergies) {
    // Direct class match (e.g. Penicillin allergy -> Amoxicillin / Piperacillin-Tazobactam)
    if (allergy.allergenClass === candidateDrug.drugClass) {
      alerts.push({
        allergyId: allergy.id,
        allergenSubstance: allergy.substance,
        candidateDrugId: candidateDrug.id,
        candidateDrugName: candidateDrug.genericName,
        matchType: 'direct_class',
        severity: 'critical',
        reactionRisk: `${allergy.reaction} (Documented ${allergy.substance} allergy)`,
        clinicalGuidance: `CONTRAINDICATED: ${candidateDrug.genericName} belongs directly to the ${allergy.substance} class. Select a structurally unrelated therapeutic alternative.`,
      });
      continue;
    }

    // Penicillin -> 1st-Generation Cephalosporin R1 side-chain cross-reactivity
    if (
      allergy.allergenClass === 'penicillin' &&
      candidateDrug.drugClass === 'cephalosporin_1st_gen'
    ) {
      alerts.push({
        allergyId: allergy.id,
        allergenSubstance: allergy.substance,
        candidateDrugId: candidateDrug.id,
        candidateDrugName: candidateDrug.genericName,
        matchType: 'cross_reactivity',
        severity:
          allergy.severity === 'severe_anaphylaxis' ? 'critical' : 'moderate',
        reactionRisk: `Beta-lactam R1 side-chain cross-reactivity with documented ${allergy.substance} (${allergy.reaction}).`,
        clinicalGuidance:
          allergy.severity === 'severe_anaphylaxis'
            ? 'Avoid 1st-gen cephalosporins in IgE-mediated anaphylaxis; use Macrolide, Aztreonam, or dissimilar 3rd-gen cephalosporin.'
            : 'Use with caution under observation due to shared beta-lactam ring cross-reactivity (~1–2%).',
      });
      continue;
    }

    // NSAID / Aspirin cross-reactivity (COX-1 mediated bronchospasm / urticaria)
    if (
      (allergy.allergenClass === 'nsaid' &&
        candidateDrug.drugClass === 'antiplatelet' &&
        candidateDrug.id === 'aspirin') ||
      (allergy.allergenClass === 'antiplatelet' &&
        candidateDrug.drugClass === 'nsaid')
    ) {
      alerts.push({
        allergyId: allergy.id,
        allergenSubstance: allergy.substance,
        candidateDrugId: candidateDrug.id,
        candidateDrugName: candidateDrug.genericName,
        matchType: 'cross_reactivity',
        severity: 'critical',
        reactionRisk: `COX-1 cross-reactive hypersensitivity (${allergy.reaction}).`,
        clinicalGuidance:
          'Avoid aspirin/NSAID cross-exposure; consider Acetaminophen or allergy-guided desensitization if ACS indication.',
      });
      continue;
    }

    // Sulfa allergy -> Sulfonamide antibiotics
    if (
      allergy.allergenClass === 'sulfa' &&
      candidateDrug.drugClass === 'sulfonamide'
    ) {
      alerts.push({
        allergyId: allergy.id,
        allergenSubstance: allergy.substance,
        candidateDrugId: candidateDrug.id,
        candidateDrugName: candidateDrug.genericName,
        matchType: 'direct_class',
        severity: 'critical',
        reactionRisk: `Severe sulfonamide hypersensitivity (${allergy.reaction}).`,
        clinicalGuidance:
          'CONTRAINDICATED: Do not administer sulfonamide antimicrobials to patients with documented Sulfa allergy.',
      });
    }
  }

  return alerts;
}

/**
 * Renal dose adjustment check using Cockcroft-Gault CrCl
 */
export function checkRenalDosing(
  candidateDrug: FormularyDrug,
  renalFunction: RenalFunctionAssessment
): RenalDoseAlert | null {
  const crCl = renalFunction.creatinineClearanceMlMin;

  if (
    candidateDrug.renalContraindicatedBelowCrCl !== undefined &&
    crCl < candidateDrug.renalContraindicatedBelowCrCl
  ) {
    return {
      drugId: candidateDrug.id,
      drugName: candidateDrug.genericName,
      severity: 'contraindicated',
      patientCrCl: crCl,
      thresholdCrCl: candidateDrug.renalContraindicatedBelowCrCl,
      guidance:
        candidateDrug.renalGuidance ??
        `Contraindicated when CrCl < ${candidateDrug.renalContraindicatedBelowCrCl} mL/min.`,
    };
  }

  if (
    candidateDrug.renalThresholdCrCl !== undefined &&
    crCl < candidateDrug.renalThresholdCrCl
  ) {
    return {
      drugId: candidateDrug.id,
      drugName: candidateDrug.genericName,
      severity: 'dose_adjust',
      patientCrCl: crCl,
      thresholdCrCl: candidateDrug.renalThresholdCrCl,
      guidance:
        candidateDrug.renalGuidance ??
        `Adjust dose or extend interval when CrCl < ${candidateDrug.renalThresholdCrCl} mL/min.`,
    };
  }

  return null;
}

interface SubstituteCandidate {
  drugId: string;
  triggerType: 'allergy' | 'ddi' | 'renal';
  rationale: string;
}

const SEVERITY_RANK: Record<CpoeSafetyReport['highestSeverity'], number> = {
  clear: 0,
  minor: 1,
  moderate: 2,
  major: 3,
  critical: 4,
};

function buildCandidateSubstitutes(report: CpoeSafetyReport): SubstituteCandidate[] {
  const candidates: SubstituteCandidate[] = [];
  const drug = report.candidateDrug;

  // 1. Allergy-driven substitutions (highest safety priority)
  for (const alg of report.allergyAlerts) {
    if (
      drug.drugClass === 'penicillin' ||
      drug.drugClass === 'cephalosporin_1st_gen'
    ) {
      candidates.push(
        {
          drugId: 'azithromycin',
          triggerType: 'allergy',
          rationale: `Non-beta-lactam macrolide safe for documented ${alg.allergenSubstance} allergy (zero beta-lactam cross-reactivity).`,
        },
        {
          drugId: 'doxycycline',
          triggerType: 'allergy',
          rationale: `Tetracycline alternative avoiding ${alg.allergenSubstance} hypersensitivity.`,
        },
        {
          drugId: 'ciprofloxacin',
          triggerType: 'allergy',
          rationale: `Fluoroquinolone antimicrobial avoiding ${alg.allergenSubstance} cross-reactivity.`,
        }
      );
    } else if (
      drug.drugClass === 'nsaid' ||
      drug.id === 'aspirin'
    ) {
      candidates.push({
        drugId: 'acetaminophen',
        triggerType: 'allergy',
        rationale: `Non-COX-1 analgesic/antipyretic avoiding ${alg.allergenSubstance} cross-reactive bronchospasm.`,
      });
    } else if (drug.drugClass === 'sulfonamide') {
      candidates.push(
        {
          drugId: 'doxycycline',
          triggerType: 'allergy',
          rationale: `Sulfa-free broad-spectrum antimicrobial safe in documented ${alg.allergenSubstance} hypersensitivity.`,
        },
        {
          drugId: 'azithromycin',
          triggerType: 'allergy',
          rationale: `Macrolide alternative avoiding sulfonamide SJS/allergy risk.`,
        }
      );
    }
  }

  // 2. Drug-Drug Interaction-driven substitutions
  for (const ddi of report.drugInteractions) {
    switch (ddi.ruleId) {
      case 'ddi-warfarin-aspirin':
      case 'ddi-lisinopril-ibuprofen':
      case 'ddi-aspirin-ibuprofen':
        candidates.push({
          drugId: 'acetaminophen',
          triggerType: 'ddi',
          rationale: `Replaces ${drug.genericName} with non-NSAID Acetaminophen to eliminate synergistic GI bleeding / nephrotoxicity with ${ddi.interactingWithDrugName}.`,
        });
        break;
      case 'ddi-sildenafil-nitroglycerin':
        candidates.push(
          {
            drugId: 'ranolazine',
            triggerType: 'ddi',
            rationale: `Hemodynamically neutral antianginal without nitric-oxide/cGMP vasodilation collapse with ${ddi.interactingWithDrugName}.`,
          },
          {
            drugId: 'metoprolol',
            triggerType: 'ddi',
            rationale: `Non-nitrate beta-blocker rate/demand control avoiding PDE-5 + Nitrate hypotension.`,
          }
        );
        break;
      case 'ddi-clarithromycin-simvastatin':
      case 'ddi-warfarin-clarithromycin':
        candidates.push(
          {
            drugId: 'azithromycin',
            triggerType: 'ddi',
            rationale: `Minimal CYP3A4/CYP2C9 inhibition compared to Clarithromycin — eliminates rhabdomyolysis & INR surge risk with ${ddi.interactingWithDrugName}.`,
          },
          {
            drugId: 'doxycycline',
            triggerType: 'ddi',
            rationale: `Non-CYP3A4 antimicrobial safe alongside statin/warfarin therapy.`,
          }
        );
        break;
      case 'ddi-lisinopril-spironolactone':
        candidates.push({
          drugId: 'furosemide',
          triggerType: 'ddi',
          rationale: `Potassium-wasting loop diuretic avoiding severe hyperkalemia (K+ > 6.0 mEq/L) with ${ddi.interactingWithDrugName}.`,
        });
        break;
      case 'ddi-warfarin-tmp-smx':
        candidates.push(
          {
            drugId: 'doxycycline',
            triggerType: 'ddi',
            rationale: `Avoids CYP2C9 S-warfarin inhibition and acute INR elevation triggered by TMP-SMX.`,
          },
          {
            drugId: 'azithromycin',
            triggerType: 'ddi',
            rationale: `Low-interaction antimicrobial alternative for patients on Warfarin.`,
          }
        );
        break;
      case 'ddi-metformin-contrast':
        candidates.push({
          drugId: 'linagliptin',
          triggerType: 'ddi',
          rationale: `Renally neutral glycemic agent avoiding peri-contrast Metformin-Associated Lactic Acidosis (MALA).`,
        });
        break;
      case 'ddi-morphine-lorazepam':
        candidates.push({
          drugId: 'acetaminophen',
          triggerType: 'ddi',
          rationale: `Non-opioid multimodal analgesia eliminating FDA Boxed Warning respiratory depression with ${ddi.interactingWithDrugName}.`,
        });
        break;
      case 'ddi-omeprazole-clopidogrel':
        candidates.push({
          drugId: 'pantoprazole',
          triggerType: 'ddi',
          rationale: `Minimal CYP2C19 inhibition — preserves active Clopidogrel antiplatelet conversion.`,
        });
        break;
      default:
        break;
    }
  }

  // 3. Renal Contraindication-driven substitutions (Cockcroft-Gault CrCl < threshold)
  if (report.renalAlert) {
    if (drug.id === 'metformin') {
      candidates.push({
        drugId: 'linagliptin',
        triggerType: 'renal',
        rationale: `Biliary-excreted DPP-4 inhibitor requiring zero renal dose adjustment at CrCl ${report.renalAlert.patientCrCl} mL/min (eliminates MALA risk).`,
      });
    } else if (drug.id === 'spironolactone') {
      candidates.push({
        drugId: 'furosemide',
        triggerType: 'renal',
        rationale: `Potassium-wasting loop diuretic safer than Spironolactone in CKD (CrCl ${report.renalAlert.patientCrCl} mL/min).`,
      });
    } else if (drug.id === 'ibuprofen') {
      candidates.push({
        drugId: 'acetaminophen',
        triggerType: 'renal',
        rationale: `Renally safe non-NSAID analgesic avoiding prostaglandin-mediated AKI at CrCl ${report.renalAlert.patientCrCl} mL/min.`,
      });
    } else if (drug.id === 'morphine') {
      candidates.push({
        drugId: 'acetaminophen',
        triggerType: 'renal',
        rationale: `Avoids renally cleared neurotoxic M6G metabolite accumulation at CrCl ${report.renalAlert.patientCrCl} mL/min.`,
      });
    }
  }

  return candidates;
}

function evaluateCpoeOrderCore(
  patient: PatientRecord,
  drugId: string,
  customSingleDoseMg?: number,
  customDosesPerDay?: number
): CpoeSafetyReport {
  const candidateDrug = getFormularyDrug(drugId);
  if (!candidateDrug) {
    throw new Error(`Unknown formulary drug id: ${drugId}`);
  }

  const singleDose = customSingleDoseMg ?? candidateDrug.defaultSingleDoseMg;
  const dosesPerDay = customDosesPerDay ?? candidateDrug.defaultDosesPerDay;

  const renalFunction = calculateCockcroftGaultCrCl(
    patient.ageYears,
    patient.weightKg,
    patient.serumCreatinineMgDl,
    patient.sex
  );

  const drugInteractions = checkDrugInteractions(candidateDrug, patient.medications);
  const allergyAlerts = checkAllergyCrossReactivity(candidateDrug, patient.allergies);
  const renalAlert = checkRenalDosing(candidateDrug, renalFunction);
  const weightDoseCheck = evaluateWeightBasedDose(
    candidateDrug,
    patient.weightKg,
    singleDose,
    dosesPerDay
  );

  const hasCriticalAllergy = allergyAlerts.some((a) => a.severity === 'critical');
  const hasMajorDdi = drugInteractions.some((d) => d.severity === 'major');
  const hasRenalContra = renalAlert?.severity === 'contraindicated';
  const hasOverdose = weightDoseCheck.status === 'exceeds_max_daily';

  let highestSeverity: CpoeSafetyReport['highestSeverity'] = 'clear';
  if (hasCriticalAllergy || hasRenalContra) {
    highestSeverity = 'critical';
  } else if (hasMajorDdi || hasOverdose) {
    highestSeverity = 'major';
  } else if (
    allergyAlerts.length > 0 ||
    drugInteractions.some((d) => d.severity === 'moderate') ||
    renalAlert !== null ||
    weightDoseCheck.status === 'supratherapeutic' ||
    weightDoseCheck.status === 'subtherapeutic'
  ) {
    highestSeverity = 'moderate';
  } else if (drugInteractions.some((d) => d.severity === 'minor')) {
    highestSeverity = 'minor';
  }

  const hasBlockingAlert =
    highestSeverity === 'critical' || highestSeverity === 'major';

  return {
    candidateDrug,
    hasBlockingAlert,
    highestSeverity,
    drugInteractions,
    allergyAlerts,
    renalAlert,
    weightDoseCheck,
    renalFunction,
  };
}

/**
 * Evaluates prioritized clinically indicated safe RxNorm substitute candidates against
 * the patient's active medications, allergies, and Cockcroft-Gault renal clearance.
 * Returns the highest-safety verified non-blocking substitute, or null if none applies.
 */
export function findSafeClinicalSubstitute(
  patient: PatientRecord,
  safetyReport: CpoeSafetyReport
): SafeSubstituteRecommendation | null {
  const candidates = buildCandidateSubstitutes(safetyReport);
  if (candidates.length === 0) return null;

  const seen = new Set<string>();
  const verifiedOptions: Array<{
    candidate: SubstituteCandidate;
    drug: FormularyDrug;
    report: CpoeSafetyReport;
  }> = [];

  for (const candidate of candidates) {
    if (seen.has(candidate.drugId) || candidate.drugId === safetyReport.candidateDrug.id) {
      continue;
    }
    seen.add(candidate.drugId);

    const drug = getFormularyDrug(candidate.drugId);
    if (!drug) continue;

    // Re-run full DDI + Allergy + Renal + Weight PK evaluation on the candidate substitute
    const verifiedReport = evaluateCpoeOrderCore(
      patient,
      drug.id,
      drug.defaultSingleDoseMg,
      drug.defaultDosesPerDay
    );

    if (!verifiedReport.hasBlockingAlert) {
      verifiedOptions.push({ candidate, drug, report: verifiedReport });
    }
  }

  if (verifiedOptions.length === 0) return null;

  verifiedOptions.sort(
    (a, b) =>
      SEVERITY_RANK[a.report.highestSeverity] - SEVERITY_RANK[b.report.highestSeverity]
  );

  const best = verifiedOptions[0];
  return {
    targetDrugId: best.drug.id,
    targetDrugName: best.drug.genericName,
    rxNormCode: best.drug.rxNormCode,
    route: best.drug.route,
    singleDoseMg: best.drug.defaultSingleDoseMg,
    dosesPerDay: best.drug.defaultDosesPerDay,
    frequencyLabel: best.drug.defaultFrequencyLabel,
    triggerType: best.candidate.triggerType,
    rationale: best.candidate.rationale,
    verifiedSeverity: best.report.highestSeverity,
    hasBlockingAlert: best.report.hasBlockingAlert,
  };
}

/**
 * Master CPOE Safety Evaluation combining Drug-Drug, Allergy Cross-Reactivity,
 * Cockcroft-Gault Renal Dosing, Weight-Based Pharmacokinetics, and Verified Safe Auto-Substitute.
 */
export function evaluateCpoeOrder(
  patient: PatientRecord,
  drugId: string,
  customSingleDoseMg?: number,
  customDosesPerDay?: number
): CpoeSafetyReport {
  const coreReport = evaluateCpoeOrderCore(
    patient,
    drugId,
    customSingleDoseMg,
    customDosesPerDay
  );

  const safeSubstitute =
    coreReport.hasBlockingAlert || coreReport.highestSeverity === 'moderate'
      ? findSafeClinicalSubstitute(patient, coreReport)
      : null;

  return {
    ...coreReport,
    safeSubstitute,
  };
}

/**
 * Scans all currently active medications on a patient's chart for existing pair interactions.
 */
export function auditActiveMedicationRegimen(
  medications: ActiveMedicationOrder[]
): DrugInteractionAlert[] {
  const alerts: DrugInteractionAlert[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < medications.length; i++) {
    const drugA = getFormularyDrug(medications[i].drugId);
    if (!drugA) continue;
    const remaining = medications.slice(i + 1);
    const pairAlerts = checkDrugInteractions(drugA, remaining);
    for (const alert of pairAlerts) {
      if (!seen.has(alert.ruleId)) {
        seen.add(alert.ruleId);
        alerts.push(alert);
      }
    }
  }
  return alerts;
}
