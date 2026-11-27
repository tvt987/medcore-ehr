from __future__ import annotations

import copy
import math
import re
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from .models import (
    ActiveMedicationOrderModel,
    AllergyAlertModel,
    AllergyRecordModel,
    BiologicalSex,
    CdsSafetyReportResponse,
    ConsciousnessLevel,
    DrugInteractionAlertModel,
    FhirDiagnosticIssueModel,
    FhirValidateResponse,
    Hour1BundleStepModel,
    News2Assessment,
    News2Breakdown,
    News2RiskLevel,
    PatientAdmissionRequest,
    PatientRecordModel,
    QsofaCriteriaModel,
    RenalDoseAlertModel,
    RenalFunctionAssessment,
    RouteType,
    SafeSubstituteModel,
    SepsisAssessmentRequest,
    SepsisAssessmentResponse,
    SepsisMortalityTier,
    SofaBreakdownModel,
    SpO2Scale,
    VasopressorTier,
    VitalSignsInput,
    WeightBasedDoseCheckModel,
)

BASE_FHIR_URN = "https://medcore-ehr.local/fhir"
LOINC_SYSTEM = "http://loinc.org"
UCUM_SYSTEM = "http://unitsofmeasure.org"
RXNORM_SYSTEM = "http://www.nlm.nih.gov/research/umls/rxnorm"
SNOMED_SYSTEM = "http://snomed.info/sct"
ICD10_SYSTEM = "http://hl7.org/fhir/sid/icd-10-cm"


@dataclass(frozen=True)
class FormularyDrug:
    id: str
    generic_name: str
    brand_example: str
    rxnorm_code: str
    drug_class: str
    route: RouteType
    default_single_dose_mg: float
    default_doses_per_day: int
    default_frequency_label: str
    max_daily_dose_mg: float
    indication: str
    therapeutic_mg_per_kg_day_min: float | None = None
    therapeutic_mg_per_kg_day_max: float | None = None
    renal_threshold_crcl: float | None = None
    renal_contraindicated_below_crcl: float | None = None
    renal_guidance: str | None = None


@dataclass(frozen=True)
class DrugInteractionRule:
    id: str
    drug_a_id: str
    drug_b_id: str
    severity: str  # major | moderate | minor
    clinical_effect: str
    mechanism: str
    recommendation: str
    safer_alternative: str


# 30-drug RxNorm-coded clinical hospital formulary (24 core + 6 verified safe substitutes)
CLINICAL_FORMULARY: tuple[FormularyDrug, ...] = (
    FormularyDrug(
        id="warfarin",
        generic_name="Warfarin",
        brand_example="Coumadin",
        rxnorm_code="11289",
        drug_class="anticoagulant",
        route="PO",
        default_single_dose_mg=5.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily (evening)",
        therapeutic_mg_per_kg_day_min=0.03,
        therapeutic_mg_per_kg_day_max=0.15,
        max_daily_dose_mg=15.0,
        indication="Anticoagulation (AFib / VTE)",
    ),
    FormularyDrug(
        id="aspirin",
        generic_name="Aspirin",
        brand_example="Bayer / Ecotrin",
        rxnorm_code="1191",
        drug_class="antiplatelet",
        route="PO",
        default_single_dose_mg=81.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily",
        therapeutic_mg_per_kg_day_min=0.8,
        therapeutic_mg_per_kg_day_max=5.0,
        max_daily_dose_mg=325.0,
        indication="Antiplatelet / Acute Coronary Syndrome",
    ),
    FormularyDrug(
        id="sildenafil",
        generic_name="Sildenafil",
        brand_example="Revatio / Viagra",
        rxnorm_code="136411",
        drug_class="pde5_inhibitor",
        route="PO",
        default_single_dose_mg=50.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily PRN",
        therapeutic_mg_per_kg_day_min=0.3,
        therapeutic_mg_per_kg_day_max=1.5,
        max_daily_dose_mg=100.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Initiate at 25 mg due to reduced clearance.",
        indication="Pulmonary Arterial Hypertension / PDE-5",
    ),
    FormularyDrug(
        id="nitroglycerin",
        generic_name="Nitroglycerin",
        brand_example="Nitrostat",
        rxnorm_code="4917",
        drug_class="nitrate",
        route="SL",
        default_single_dose_mg=0.4,
        default_doses_per_day=3,
        default_frequency_label="q5min PRN chest pain (max 3 doses)",
        max_daily_dose_mg=2.4,
        indication="Acute Angina / Coronary Vasodilation",
    ),
    FormularyDrug(
        id="metformin",
        generic_name="Metformin",
        brand_example="Glucophage",
        rxnorm_code="6809",
        drug_class="biguanide",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=2,
        default_frequency_label="BID with meals",
        therapeutic_mg_per_kg_day_min=7.0,
        therapeutic_mg_per_kg_day_max=35.0,
        max_daily_dose_mg=2000.0,
        renal_threshold_crcl=45.0,
        renal_contraindicated_below_crcl=30.0,
        renal_guidance="Contraindicated if CrCl < 30 mL/min (fatal lactic acidosis). For CrCl 30-45 mL/min, cap max dose at 1000 mg/day.",
        indication="Type 2 Diabetes Mellitus",
    ),
    FormularyDrug(
        id="iv_contrast_iohexol",
        generic_name="Iohexol (IV Contrast)",
        brand_example="Omnipaque 350",
        rxnorm_code="5956",
        drug_class="iodinated_contrast",
        route="IV",
        default_single_dose_mg=35000.0,
        default_doses_per_day=1,
        default_frequency_label="Single CT Angiography bolus",
        max_daily_dose_mg=52500.0,
        renal_threshold_crcl=45.0,
        renal_guidance="CrCl < 45 mL/min: High contrast-associated AKI risk. Pre-hydrate with 0.9% NaCl isotonic crystalloid.",
        indication="Contrast-Enhanced CT / Coronary Angiography",
    ),
    FormularyDrug(
        id="clarithromycin",
        generic_name="Clarithromycin",
        brand_example="Biaxin",
        rxnorm_code="21212",
        drug_class="macrolide",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=2,
        default_frequency_label="q12h",
        therapeutic_mg_per_kg_day_min=7.5,
        therapeutic_mg_per_kg_day_max=15.0,
        max_daily_dose_mg=1000.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Reduce dose by 50% (250 mg q12h or 500 mg q24h).",
        indication="Atypical Respiratory / Macrolide Antibiotic",
    ),
    FormularyDrug(
        id="simvastatin",
        generic_name="Simvastatin",
        brand_example="Zocor",
        rxnorm_code="36567",
        drug_class="statin",
        route="PO",
        default_single_dose_mg=40.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily at bedtime",
        max_daily_dose_mg=40.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Initiate cautiously at 5 mg/day; monitor CK for myopathy.",
        indication="Hyperlipidemia / Secondary CV Prevention",
    ),
    FormularyDrug(
        id="atorvastatin",
        generic_name="Atorvastatin",
        brand_example="Lipitor",
        rxnorm_code="83367",
        drug_class="statin",
        route="PO",
        default_single_dose_mg=40.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily",
        max_daily_dose_mg=80.0,
        indication="High-Intensity Statin Therapy",
    ),
    FormularyDrug(
        id="lisinopril",
        generic_name="Lisinopril",
        brand_example="Prinivil / Zestril",
        rxnorm_code="29046",
        drug_class="ace_inhibitor",
        route="PO",
        default_single_dose_mg=10.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily",
        max_daily_dose_mg=40.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Start at 2.5-5 mg/day; monitor serum K+ and SCr within 5 days.",
        indication="Hypertension / Heart Failure / Post-MI",
    ),
    FormularyDrug(
        id="spironolactone",
        generic_name="Spironolactone",
        brand_example="Aldactone",
        rxnorm_code="9997",
        drug_class="potassium_sparing_diuretic",
        route="PO",
        default_single_dose_mg=25.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily",
        max_daily_dose_mg=100.0,
        renal_threshold_crcl=45.0,
        renal_contraindicated_below_crcl=30.0,
        renal_guidance="Contraindicated if CrCl < 30 mL/min due to severe hyperkalemia. CrCl 30-45 mL/min: reduce to 12.5 mg every other day.",
        indication="HFrEF Aldosterone Antagonist / Edema",
    ),
    FormularyDrug(
        id="amoxicillin",
        generic_name="Amoxicillin",
        brand_example="Amoxil",
        rxnorm_code="723",
        drug_class="penicillin",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=3,
        default_frequency_label="q8h",
        therapeutic_mg_per_kg_day_min=20.0,
        therapeutic_mg_per_kg_day_max=45.0,
        max_daily_dose_mg=3000.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Extend dosing interval to 500 mg q12h.",
        indication="Beta-Lactam Community-Acquired Infection",
    ),
    FormularyDrug(
        id="piperacillin_tazobactam",
        generic_name="Piperacillin-Tazobactam",
        brand_example="Zosyn",
        rxnorm_code="152834",
        drug_class="penicillin",
        route="IV",
        default_single_dose_mg=4500.0,
        default_doses_per_day=3,
        default_frequency_label="q8h extended infusion",
        therapeutic_mg_per_kg_day_min=120.0,
        therapeutic_mg_per_kg_day_max=240.0,
        max_daily_dose_mg=18000.0,
        renal_threshold_crcl=40.0,
        renal_guidance="CrCl 20-40 mL/min: Reduce to 2.25 g IV q6h.",
        indication="Broad-Spectrum Antipseudomonal Coverage",
    ),
    FormularyDrug(
        id="cephalexin",
        generic_name="Cephalexin",
        brand_example="Keflex",
        rxnorm_code="2231",
        drug_class="cephalosporin_1st_gen",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=4,
        default_frequency_label="q6h",
        therapeutic_mg_per_kg_day_min=25.0,
        therapeutic_mg_per_kg_day_max=50.0,
        max_daily_dose_mg=4000.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Reduce to 250-500 mg q12h.",
        indication="1st-Gen Cephalosporin (Skin/Soft Tissue)",
    ),
    FormularyDrug(
        id="ibuprofen",
        generic_name="Ibuprofen",
        brand_example="Advil / Motrin",
        rxnorm_code="5640",
        drug_class="nsaid",
        route="PO",
        default_single_dose_mg=400.0,
        default_doses_per_day=3,
        default_frequency_label="q8h PRN pain",
        therapeutic_mg_per_kg_day_min=10.0,
        therapeutic_mg_per_kg_day_max=30.0,
        max_daily_dose_mg=2400.0,
        renal_threshold_crcl=45.0,
        renal_contraindicated_below_crcl=30.0,
        renal_guidance="Avoid NSAIDs if CrCl < 30 mL/min (afferent arteriolar vasoconstriction & AKI).",
        indication="Anti-inflammatory Analgesic",
    ),
    FormularyDrug(
        id="metoprolol",
        generic_name="Metoprolol Tartrate",
        brand_example="Lopressor",
        rxnorm_code="6918",
        drug_class="beta_blocker",
        route="PO",
        default_single_dose_mg=25.0,
        default_doses_per_day=2,
        default_frequency_label="BID",
        max_daily_dose_mg=200.0,
        indication="Rate Control / Post-MI Beta Blockade",
    ),
    FormularyDrug(
        id="diltiazem",
        generic_name="Diltiazem",
        brand_example="Cardizem",
        rxnorm_code="3443",
        drug_class="calcium_channel_blocker",
        route="PO",
        default_single_dose_mg=60.0,
        default_doses_per_day=2,
        default_frequency_label="q12h",
        max_daily_dose_mg=360.0,
        indication="Rate Control (AFib) / Vasospastic Angina",
    ),
    FormularyDrug(
        id="ciprofloxacin",
        generic_name="Ciprofloxacin",
        brand_example="Cipro",
        rxnorm_code="2551",
        drug_class="fluoroquinolone",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=2,
        default_frequency_label="q12h",
        therapeutic_mg_per_kg_day_min=10.0,
        therapeutic_mg_per_kg_day_max=20.0,
        max_daily_dose_mg=1500.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl < 30 mL/min: Reduce frequency to 500 mg q24h.",
        indication="Gram-Negative / Urinary & Pulmonary Coverage",
    ),
    FormularyDrug(
        id="omeprazole",
        generic_name="Omeprazole",
        brand_example="Prilosec",
        rxnorm_code="7646",
        drug_class="ppi",
        route="PO",
        default_single_dose_mg=20.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily before breakfast",
        max_daily_dose_mg=40.0,
        indication="GI Stress Ulcer Prophylaxis / GERD",
    ),
    FormularyDrug(
        id="clopidogrel",
        generic_name="Clopidogrel",
        brand_example="Plavix",
        rxnorm_code="32968",
        drug_class="antiplatelet",
        route="PO",
        default_single_dose_mg=75.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily",
        max_daily_dose_mg=75.0,
        indication="P2Y12 Inhibitor / Dual Antiplatelet Therapy",
    ),
    FormularyDrug(
        id="morphine",
        generic_name="Morphine Sulfate",
        brand_example="MS Contin",
        rxnorm_code="7052",
        drug_class="opioid",
        route="IV",
        default_single_dose_mg=4.0,
        default_doses_per_day=4,
        default_frequency_label="q6h PRN severe pain",
        therapeutic_mg_per_kg_day_min=0.1,
        therapeutic_mg_per_kg_day_max=0.6,
        max_daily_dose_mg=40.0,
        renal_threshold_crcl=45.0,
        renal_guidance="CrCl < 45 mL/min: Active M6G metabolite accumulates causing neurotoxicity/respiratory depression.",
        indication="Acute Severe Pain / Refractory Angina",
    ),
    FormularyDrug(
        id="lorazepam",
        generic_name="Lorazepam",
        brand_example="Ativan",
        rxnorm_code="6470",
        drug_class="benzodiazepine",
        route="IV",
        default_single_dose_mg=1.0,
        default_doses_per_day=2,
        default_frequency_label="q12h PRN severe agitation",
        max_daily_dose_mg=6.0,
        indication="Acute Anxiolysis / Seizure Control",
    ),
    FormularyDrug(
        id="tmp_smx",
        generic_name="Trimethoprim-Sulfamethoxazole",
        brand_example="Bactrim DS",
        rxnorm_code="10831",
        drug_class="sulfonamide",
        route="PO",
        default_single_dose_mg=800.0,
        default_doses_per_day=2,
        default_frequency_label="q12h",
        max_daily_dose_mg=3200.0,
        renal_threshold_crcl=30.0,
        renal_guidance="CrCl 15-30 mL/min: Reduce dose by 50%; avoid if CrCl < 15 mL/min.",
        indication="MRSA / UTI / Pneumocystis Coverage",
    ),
    FormularyDrug(
        id="acetaminophen",
        generic_name="Acetaminophen",
        brand_example="Tylenol",
        rxnorm_code="161",
        drug_class="analgesic",
        route="PO",
        default_single_dose_mg=650.0,
        default_doses_per_day=4,
        default_frequency_label="q6h PRN fever/pain",
        therapeutic_mg_per_kg_day_min=20.0,
        therapeutic_mg_per_kg_day_max=60.0,
        max_daily_dose_mg=3000.0,
        indication="Non-NSAID Antipyretic / Mild-Moderate Analgesia",
    ),
    FormularyDrug(
        id="azithromycin",
        generic_name="Azithromycin",
        brand_example="Zithromax",
        rxnorm_code="18631",
        drug_class="macrolide",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily (Day 1 load, then 250 mg q24h)",
        therapeutic_mg_per_kg_day_min=4.0,
        therapeutic_mg_per_kg_day_max=12.0,
        max_daily_dose_mg=500.0,
        indication="Penicillin-Safe / Non-CYP3A4 Macrolide Antibiotic",
    ),
    FormularyDrug(
        id="doxycycline",
        generic_name="Doxycycline",
        brand_example="Vibramycin",
        rxnorm_code="3640",
        drug_class="tetracycline",
        route="PO",
        default_single_dose_mg=100.0,
        default_doses_per_day=2,
        default_frequency_label="q12h with full glass of water",
        therapeutic_mg_per_kg_day_min=1.5,
        therapeutic_mg_per_kg_day_max=4.5,
        max_daily_dose_mg=200.0,
        indication="Sulfa-Safe / Beta-Lactam-Safe Broad-Spectrum Antimicrobial",
    ),
    FormularyDrug(
        id="pantoprazole",
        generic_name="Pantoprazole",
        brand_example="Protonix",
        rxnorm_code="40790",
        drug_class="ppi",
        route="PO",
        default_single_dose_mg=40.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily before breakfast",
        max_daily_dose_mg=80.0,
        indication="Clopidogrel-Safe PPI (Minimal CYP2C19 Inhibition)",
    ),
    FormularyDrug(
        id="ranolazine",
        generic_name="Ranolazine",
        brand_example="Ranexa",
        rxnorm_code="35829",
        drug_class="antianginal",
        route="PO",
        default_single_dose_mg=500.0,
        default_doses_per_day=2,
        default_frequency_label="q12h extended-release",
        max_daily_dose_mg=2000.0,
        indication="Non-Nitrate / Hemodynamically Neutral Antianginal",
    ),
    FormularyDrug(
        id="linagliptin",
        generic_name="Linagliptin",
        brand_example="Tradjenta",
        rxnorm_code="1100699",
        drug_class="dpp4_inhibitor",
        route="PO",
        default_single_dose_mg=5.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily (no renal dose adjustment required)",
        max_daily_dose_mg=5.0,
        indication="CKD-Safe Glycemic Therapy (Biliary Elimination)",
    ),
    FormularyDrug(
        id="furosemide",
        generic_name="Furosemide",
        brand_example="Lasix",
        rxnorm_code="4603",
        drug_class="loop_diuretic",
        route="PO",
        default_single_dose_mg=40.0,
        default_doses_per_day=1,
        default_frequency_label="Once daily in morning",
        max_daily_dose_mg=160.0,
        indication="Potassium-Wasting Loop Diuretic (Volume Overload / HF)",
    ),
)

FORMULARY_BY_ID: dict[str, FormularyDrug] = {d.id: d for d in CLINICAL_FORMULARY}

DRUG_INTERACTION_RULES: tuple[DrugInteractionRule, ...] = (
    DrugInteractionRule(
        id="ddi-warfarin-aspirin",
        drug_a_id="warfarin",
        drug_b_id="aspirin",
        severity="major",
        clinical_effect="Severe gastrointestinal & intracranial hemorrhage risk (2.5-3x increase).",
        mechanism="Synergistic antithrombotic blockade: Vitamin K antagonist anticoagulation combined with irreversible COX-1 antiplatelet aggregation.",
        recommendation="Avoid dual therapy unless strict mechanical valve or recent PCI indication; check INR within 48h.",
        safer_alternative="Acetaminophen (for analgesia) or discontinue aspirin per cardiology.",
    ),
    DrugInteractionRule(
        id="ddi-sildenafil-nitroglycerin",
        drug_a_id="sildenafil",
        drug_b_id="nitroglycerin",
        severity="major",
        clinical_effect="Life-threatening refractory hypotension, syncope, and coronary hypoperfusion.",
        mechanism="Nitrates stimulate NO/cGMP synthesis while PDE-5 inhibitors block cGMP breakdown, causing profound vasodilation.",
        recommendation="STRICTLY CONTRAINDICATED within 24 hours of sildenafil administration.",
        safer_alternative="Ranolazine or beta-blocker titration under telemetry.",
    ),
    DrugInteractionRule(
        id="ddi-metformin-contrast",
        drug_a_id="metformin",
        drug_b_id="iv_contrast_iohexol",
        severity="major",
        clinical_effect="Contrast-associated AKI precipitating fatal Metformin-Associated Lactic Acidosis (MALA).",
        mechanism="Iodinated IV contrast reduces renal perfusion, causing accumulation of renally cleared metformin.",
        recommendation="Hold Metformin at time of procedure and for 48 hours post-contrast.",
        safer_alternative="Linagliptin or inpatient insulin protocol during peri-contrast window.",
    ),
    DrugInteractionRule(
        id="ddi-clarithromycin-simvastatin",
        drug_a_id="clarithromycin",
        drug_b_id="simvastatin",
        severity="major",
        clinical_effect="Severe statin toxicity, Rhabdomyolysis, myoglobinuria, and acute kidney injury.",
        mechanism="Clarithromycin potently inhibits CYP3A4 and OATP1B1, elevating simvastatin AUC up to 10-fold.",
        recommendation="CONTRAINDICATED combination. Select non-CYP3A4 macrolide or suspend simvastatin.",
        safer_alternative="Azithromycin (minimal CYP3A4 inhibition).",
    ),
    DrugInteractionRule(
        id="ddi-lisinopril-spironolactone",
        drug_a_id="lisinopril",
        drug_b_id="spironolactone",
        severity="major",
        clinical_effect="Severe Hyperkalemia (K+ > 6.0 mEq/L) risking lethal ventricular arrhythmias.",
        mechanism="Additive suppression of aldosterone secretion and mineralocorticoid receptor blockade impairs renal K+ excretion.",
        recommendation="Avoid if K+ > 5.0 mEq/L or CrCl < 30 mL/min; monitor electrolytes within 72h.",
        safer_alternative="Furosemide (potassium-wasting loop diuretic).",
    ),
    DrugInteractionRule(
        id="ddi-warfarin-clarithromycin",
        drug_a_id="warfarin",
        drug_b_id="clarithromycin",
        severity="major",
        clinical_effect="Markedly supratherapeutic INR and major spontaneous bleeding.",
        mechanism="CYP3A4/CYP2C9 inhibition combined with reduction of Vitamin K-producing gut flora.",
        recommendation="Avoid if possible; otherwise reduce empiric warfarin dose 25-35% and monitor INR.",
        safer_alternative="Azithromycin or Doxycycline based on susceptibility.",
    ),
    DrugInteractionRule(
        id="ddi-morphine-lorazepam",
        drug_a_id="morphine",
        drug_b_id="lorazepam",
        severity="major",
        clinical_effect="FDA Boxed Warning: Profound sedation, respiratory arrest, and coma.",
        mechanism="Synergistic mu-opioid and GABA-A CNS depression of medullary respiratory drive.",
        recommendation="Avoid concurrent IV opioid + benzodiazepine without continuous pulse oximetry & capnography.",
        safer_alternative="Non-opioid multimodal analgesia (Acetaminophen).",
    ),
    DrugInteractionRule(
        id="ddi-warfarin-tmp-smx",
        drug_a_id="warfarin",
        drug_b_id="tmp_smx",
        severity="major",
        clinical_effect="Acute INR elevation (often > 5.0) and severe hemorrhage risk.",
        mechanism="Sulfamethoxazole potently inhibits CYP2C9-mediated metabolism of active S-warfarin.",
        recommendation="Select alternative antibiotic or lower warfarin dose with serial INR checks.",
        safer_alternative="Doxycycline or Azithromycin based on culture.",
    ),
    DrugInteractionRule(
        id="ddi-lisinopril-ibuprofen",
        drug_a_id="lisinopril",
        drug_b_id="ibuprofen",
        severity="moderate",
        clinical_effect="Acute kidney injury ('nephrotoxic synergy') and blunted antihypertensive control.",
        mechanism="NSAID afferent arteriolar vasoconstriction plus ACEi efferent vasodilation collapses GFR.",
        recommendation="Avoid NSAIDs in patients on ACE inhibitors.",
        safer_alternative="Acetaminophen 650 mg PO q6h PRN (max 3 g/day).",
    ),
    DrugInteractionRule(
        id="ddi-metoprolol-diltiazem",
        drug_a_id="metoprolol",
        drug_b_id="diltiazem",
        severity="moderate",
        clinical_effect="Symptomatic bradycardia, high-grade AV block, and worsened hypotension.",
        mechanism="Additive negative chronotropic and dromotropic blockade at SA and AV nodes.",
        recommendation="Monitor PR interval and heart rate continuously on ECG telemetry.",
        safer_alternative="Optimize single rate-control monotherapy.",
    ),
    DrugInteractionRule(
        id="ddi-omeprazole-clopidogrel",
        drug_a_id="omeprazole",
        drug_b_id="clopidogrel",
        severity="moderate",
        clinical_effect="Reduced antiplatelet efficacy and heightened stent thrombosis / MACE risk.",
        mechanism="Omeprazole inhibits CYP2C19 conversion of clopidogrel prodrug into its active thiol metabolite.",
        recommendation="Replace omeprazole with a PPI having minimal CYP2C19 inhibition.",
        safer_alternative="Pantoprazole 40 mg PO once daily.",
    ),
    DrugInteractionRule(
        id="ddi-aspirin-ibuprofen",
        drug_a_id="aspirin",
        drug_b_id="ibuprofen",
        severity="moderate",
        clinical_effect="Loss of cardioprotective aspirin antiplatelet effect and increased GI ulceration.",
        mechanism="Ibuprofen competitively blocks irreversible COX-1 acetylation by aspirin.",
        recommendation="Avoid regular NSAID co-administration.",
        safer_alternative="Acetaminophen.",
    ),
    DrugInteractionRule(
        id="ddi-atorvastatin-omeprazole",
        drug_a_id="atorvastatin",
        drug_b_id="omeprazole",
        severity="minor",
        clinical_effect="Mildly elevated statin plasma exposure; low clinical risk of myalgia.",
        mechanism="Weak P-glycoprotein / CYP3A4 competitive interaction.",
        recommendation="No empiric dose change required; monitor for muscle pain.",
        safer_alternative="Pantoprazole if symptomatic.",
    ),
)


# ---------------------------------------------------------------------------
# RCP NEWS2 Scoring Engine (0-20 + Scale 1/2)
# ---------------------------------------------------------------------------


def score_respiration_rate(rr: float) -> int:
    if not math.isfinite(rr):
        raise ValueError("Respiration rate must be finite.")
    if rr <= 8:
        return 3
    if rr <= 11:
        return 1
    if rr <= 20:
        return 0
    if rr <= 24:
        return 2
    return 3


def score_spo2(spo2: float, scale: SpO2Scale, supplemental_o2: bool) -> int:
    if not math.isfinite(spo2):
        raise ValueError("SpO2 must be finite.")
    if scale == 1:
        if spo2 <= 91:
            return 3
        if spo2 <= 93:
            return 2
        if spo2 <= 95:
            return 1
        return 0
    # Scale 2 (Confirmed Hypercapnic Respiratory Failure / COPD target 88-92%)
    if spo2 <= 83:
        return 3
    if spo2 <= 85:
        return 2
    if spo2 <= 87:
        return 1
    if spo2 <= 92:
        return 0
    if not supplemental_o2:
        return 0
    if spo2 <= 94:
        return 1
    if spo2 <= 96:
        return 2
    return 3


def score_systolic_bp(sbp: float) -> int:
    if not math.isfinite(sbp):
        raise ValueError("Systolic BP must be finite.")
    if sbp <= 90:
        return 3
    if sbp <= 100:
        return 2
    if sbp <= 110:
        return 1
    if sbp <= 219:
        return 0
    return 3


def score_heart_rate(hr: float) -> int:
    if not math.isfinite(hr):
        raise ValueError("Heart rate must be finite.")
    if hr <= 40:
        return 3
    if hr <= 50:
        return 1
    if hr <= 90:
        return 0
    if hr <= 110:
        return 1
    if hr <= 130:
        return 2
    return 3


def score_consciousness(level: ConsciousnessLevel) -> int:
    return 0 if level == "A" else 3


def score_temperature(temp_c: float) -> int:
    if not math.isfinite(temp_c):
        raise ValueError("Temperature must be finite.")
    t = round(temp_c, 1)
    if t <= 35.0:
        return 3
    if t <= 36.0:
        return 1
    if t <= 38.0:
        return 0
    if t <= 39.0:
        return 1
    return 2


def calculate_news2(vitals: VitalSignsInput) -> News2Assessment:
    breakdown = News2Breakdown(
        respiration_rate=score_respiration_rate(vitals.respiration_rate),
        spo2=score_spo2(vitals.spo2, vitals.spo2_scale, vitals.supplemental_o2),
        supplemental_o2=2 if vitals.supplemental_o2 else 0,
        systolic_bp=score_systolic_bp(vitals.systolic_bp),
        heart_rate=score_heart_rate(vitals.heart_rate),
        consciousness=score_consciousness(vitals.consciousness),
        temperature_c=score_temperature(vitals.temperature_c),
    )
    breakdown_dict = breakdown.model_dump()
    total_score = sum(breakdown_dict.values())
    red_params = [k for k, v in breakdown_dict.items() if v == 3]
    has_single_red = len(red_params) > 0

    risk_level: News2RiskLevel
    if total_score >= 7:
        risk_level = "high"
        risk_label = "High Urgent Response"
        monitoring_frequency = "Continuous telemetry & vital signs"
        clinical_response = (
            "Emergency assessment by clinical team / critical care outreach "
            "(ICU/HDU transfer evaluation)."
        )
    elif total_score >= 5:
        risk_level = "medium"
        risk_label = "Medium"
        monitoring_frequency = "Minimum every 1 hour"
        clinical_response = (
            "Urgent review by ward-based clinician with acute illness competencies; "
            "consider escalation."
        )
    elif has_single_red:
        risk_level = "low_medium"
        risk_label = "Low-Medium"
        monitoring_frequency = "Minimum every 1 hour"
        clinical_response = (
            "Urgent ward-based clinical review triggered by extreme single-parameter "
            "variation (score of 3)."
        )
    else:
        risk_level = "low"
        risk_label = "Low"
        monitoring_frequency = (
            "Minimum every 12 hours" if total_score == 0 else "Minimum every 4-6 hours"
        )
        clinical_response = (
            "Continue routine ward monitoring and baseline care plan."
            if total_score == 0
            else "Assessment by registered nurse to determine if escalation is required."
        )

    map_mmhg = int(round((vitals.systolic_bp + 2 * vitals.diastolic_bp) / 3))
    return News2Assessment(
        total_score=total_score,
        breakdown=breakdown,
        has_single_red_score=has_single_red,
        red_score_parameters=red_params,
        risk_level=risk_level,
        risk_label=risk_label,
        monitoring_frequency=monitoring_frequency,
        clinical_response=clinical_response,
        mean_arterial_pressure=map_mmhg,
    )


# ---------------------------------------------------------------------------
# Cockcroft-Gault Creatinine Clearance & CPOE Safety Engine
# ---------------------------------------------------------------------------


def calculate_cockcroft_gault_crcl(
    age_years: int,
    weight_kg: float,
    serum_creatinine_mg_dl: float,
    sex: BiologicalSex,
) -> RenalFunctionAssessment:
    if age_years <= 0 or age_years >= 140:
        raise ValueError("Age must be between 1 and 139 years.")
    if weight_kg <= 0:
        raise ValueError("Weight must be positive.")
    if serum_creatinine_mg_dl <= 0:
        raise ValueError("Serum creatinine must be positive.")

    sex_factor = 0.85 if sex == "female" else 1.0
    raw = (((140 - age_years) * weight_kg) / (72.0 * serum_creatinine_mg_dl)) * sex_factor
    crcl = round(raw, 1)

    if crcl >= 90:
        stage = "Stage 1 (Normal >= 90)"
    elif crcl >= 60:
        stage = "Stage 2 (Mild 60-89)"
    elif crcl >= 45:
        stage = "Stage 3a (Mild-Mod 45-59)"
    elif crcl >= 30:
        stage = "Stage 3b (Mod-Severe 30-44)"
    elif crcl >= 15:
        stage = "Stage 4 (Severe 15-29)"
    else:
        stage = "Stage 5 (Kidney Failure < 15)"

    return RenalFunctionAssessment(
        creatinine_clearance_ml_min=crcl,
        ckd_stage=stage,
        is_renally_impaired=crcl < 60.0,
        is_severe_impairment=crcl < 30.0,
    )


def _check_ddi(
    candidate: FormularyDrug, active_meds: list[ActiveMedicationOrderModel]
) -> list[DrugInteractionAlertModel]:
    alerts: list[DrugInteractionAlertModel] = []
    seen_rules: set[str] = set()
    for med in active_meds:
        for rule in DRUG_INTERACTION_RULES:
            forward = rule.drug_a_id == candidate.id and rule.drug_b_id == med.drug_id
            reverse = rule.drug_b_id == candidate.id and rule.drug_a_id == med.drug_id
            if (forward or reverse) and rule.id not in seen_rules:
                seen_rules.add(rule.id)
                alerts.append(
                    DrugInteractionAlertModel(
                        rule_id=rule.id,
                        severity=rule.severity,  # type: ignore[arg-type]
                        offending_drug_id=candidate.id,
                        offending_drug_name=candidate.generic_name,
                        interacting_with_drug_id=med.drug_id,
                        interacting_with_drug_name=med.generic_name,
                        clinical_effect=rule.clinical_effect,
                        mechanism=rule.mechanism,
                        recommendation=rule.recommendation,
                        safer_alternative=rule.safer_alternative,
                    )
                )
    order = {"major": 0, "moderate": 1, "minor": 2}
    alerts.sort(key=lambda a: order[a.severity])
    return alerts


def _check_allergies(
    candidate: FormularyDrug, allergies: list[AllergyRecordModel]
) -> list[AllergyAlertModel]:
    alerts: list[AllergyAlertModel] = []
    for alg in allergies:
        if alg.allergen_class == candidate.drug_class:
            alerts.append(
                AllergyAlertModel(
                    allergy_id=alg.id,
                    allergen_substance=alg.substance,
                    candidate_drug_id=candidate.id,
                    candidate_drug_name=candidate.generic_name,
                    match_type="direct_class",
                    severity="critical",
                    reaction_risk=f"{alg.reaction} (Documented {alg.substance} allergy)",
                    clinical_guidance=(
                        f"CONTRAINDICATED: {candidate.generic_name} belongs directly "
                        f"to the {alg.substance} class."
                    ),
                )
            )
            continue

        if alg.allergen_class == "penicillin" and candidate.drug_class == "cephalosporin_1st_gen":
            is_severe = alg.severity == "severe_anaphylaxis"
            alerts.append(
                AllergyAlertModel(
                    allergy_id=alg.id,
                    allergen_substance=alg.substance,
                    candidate_drug_id=candidate.id,
                    candidate_drug_name=candidate.generic_name,
                    match_type="cross_reactivity",
                    severity="critical" if is_severe else "moderate",
                    reaction_risk=(
                        f"Beta-lactam R1 side-chain cross-reactivity with documented "
                        f"{alg.substance} ({alg.reaction})."
                    ),
                    clinical_guidance=(
                        "Avoid 1st-gen cephalosporins in IgE-mediated anaphylaxis; use Macrolide or non-beta-lactam."
                        if is_severe
                        else "Use with caution due to beta-lactam cross-reactivity."
                    ),
                )
            )
            continue

        if (
            alg.allergen_class == "nsaid"
            and candidate.drug_class == "antiplatelet"
            and candidate.id == "aspirin"
        ) or (alg.allergen_class == "antiplatelet" and candidate.drug_class == "nsaid"):
            alerts.append(
                AllergyAlertModel(
                    allergy_id=alg.id,
                    allergen_substance=alg.substance,
                    candidate_drug_id=candidate.id,
                    candidate_drug_name=candidate.generic_name,
                    match_type="cross_reactivity",
                    severity="critical",
                    reaction_risk=f"COX-1 cross-reactive hypersensitivity ({alg.reaction}).",
                    clinical_guidance="Avoid aspirin/NSAID cross-exposure; select Acetaminophen.",
                )
            )
            continue

        if alg.allergen_class == "sulfa" and candidate.drug_class == "sulfonamide":
            alerts.append(
                AllergyAlertModel(
                    allergy_id=alg.id,
                    allergen_substance=alg.substance,
                    candidate_drug_id=candidate.id,
                    candidate_drug_name=candidate.generic_name,
                    match_type="direct_class",
                    severity="critical",
                    reaction_risk=f"Severe sulfonamide hypersensitivity ({alg.reaction}).",
                    clinical_guidance="CONTRAINDICATED: Do not administer sulfonamide antimicrobials.",
                )
            )
    return alerts


def _check_renal(
    candidate: FormularyDrug, renal: RenalFunctionAssessment
) -> RenalDoseAlertModel | None:
    crcl = renal.creatinine_clearance_ml_min
    if (
        candidate.renal_contraindicated_below_crcl is not None
        and crcl < candidate.renal_contraindicated_below_crcl
    ):
        return RenalDoseAlertModel(
            drug_id=candidate.id,
            drug_name=candidate.generic_name,
            severity="contraindicated",
            patient_crcl=crcl,
            threshold_crcl=candidate.renal_contraindicated_below_crcl,
            guidance=candidate.renal_guidance
            or f"Contraindicated when CrCl < {candidate.renal_contraindicated_below_crcl} mL/min.",
        )
    if (
        candidate.renal_threshold_crcl is not None
        and crcl < candidate.renal_threshold_crcl
    ):
        return RenalDoseAlertModel(
            drug_id=candidate.id,
            drug_name=candidate.generic_name,
            severity="dose_adjust",
            patient_crcl=crcl,
            threshold_crcl=candidate.renal_threshold_crcl,
            guidance=candidate.renal_guidance
            or f"Adjust dose when CrCl < {candidate.renal_threshold_crcl} mL/min.",
        )
    return None


def _evaluate_weight_dose(
    candidate: FormularyDrug,
    weight_kg: float,
    single_dose_mg: float,
    doses_per_day: int,
) -> WeightBasedDoseCheckModel:
    total_daily = round(single_dose_mg * doses_per_day, 2)
    single_per_kg = round(single_dose_mg / weight_kg, 2)
    daily_per_kg = round(total_daily / weight_kg, 2)

    if total_daily > candidate.max_daily_dose_mg:
        status = "exceeds_max_daily"
        message = (
            f"Total daily dose ({total_daily} mg/day) exceeds adult ceiling "
            f"({candidate.max_daily_dose_mg} mg/day)."
        )
    elif (
        candidate.therapeutic_mg_per_kg_day_max is not None
        and daily_per_kg > candidate.therapeutic_mg_per_kg_day_max
    ):
        status = "supratherapeutic"
        message = (
            f"Weight-adjusted dose ({daily_per_kg} mg/kg/day) exceeds upper bound "
            f"({candidate.therapeutic_mg_per_kg_day_max} mg/kg/day)."
        )
    elif (
        candidate.therapeutic_mg_per_kg_day_min is not None
        and daily_per_kg < candidate.therapeutic_mg_per_kg_day_min
    ):
        status = "subtherapeutic"
        message = (
            f"Weight-adjusted dose ({daily_per_kg} mg/kg/day) below target range "
            f"({candidate.therapeutic_mg_per_kg_day_min}-{candidate.therapeutic_mg_per_kg_day_max} mg/kg/day)."
        )
    else:
        status = "therapeutic"
        message = (
            f"Within safe clinical weight-based bounds ({daily_per_kg} mg/kg/day; "
            f"max {candidate.max_daily_dose_mg} mg/day)."
        )

    return WeightBasedDoseCheckModel(
        drug_id=candidate.id,
        drug_name=candidate.generic_name,
        patient_weight_kg=weight_kg,
        single_dose_mg=single_dose_mg,
        doses_per_day=doses_per_day,
        total_daily_dose_mg=total_daily,
        single_dose_mg_per_kg=single_per_kg,
        daily_dose_mg_per_kg=daily_per_kg,
        status=status,  # type: ignore[arg-type]
        max_daily_dose_mg=candidate.max_daily_dose_mg,
        message=message,
    )


def _evaluate_order_core(
    *,
    age_years: int,
    sex: BiologicalSex,
    weight_kg: float,
    serum_creatinine_mg_dl: float,
    allergies: list[AllergyRecordModel],
    medications: list[ActiveMedicationOrderModel],
    drug_id: str,
    single_dose_mg: float | None = None,
    doses_per_day: int | None = None,
) -> CdsSafetyReportResponse:
    candidate = FORMULARY_BY_ID.get(drug_id)
    if candidate is None:
        raise KeyError(f"Unknown formulary drug_id: {drug_id}")

    dose = single_dose_mg if single_dose_mg is not None else candidate.default_single_dose_mg
    freq = doses_per_day if doses_per_day is not None else candidate.default_doses_per_day

    renal_fn = calculate_cockcroft_gault_crcl(
        age_years=age_years,
        weight_kg=weight_kg,
        serum_creatinine_mg_dl=serum_creatinine_mg_dl,
        sex=sex,
    )
    ddis = _check_ddi(candidate, medications)
    allergy_alerts = _check_allergies(candidate, allergies)
    renal_alert = _check_renal(candidate, renal_fn)
    weight_check = _evaluate_weight_dose(candidate, weight_kg, dose, freq)

    has_crit_allergy = any(a.severity == "critical" for a in allergy_alerts)
    has_major_ddi = any(d.severity == "major" for d in ddis)
    has_renal_contra = renal_alert is not None and renal_alert.severity == "contraindicated"
    has_overdose = weight_check.status == "exceeds_max_daily"

    if has_crit_allergy or has_renal_contra:
        highest = "critical"
    elif has_major_ddi or has_overdose:
        highest = "major"
    elif (
        len(allergy_alerts) > 0
        or any(d.severity == "moderate" for d in ddis)
        or renal_alert is not None
        or weight_check.status in ("supratherapeutic", "subtherapeutic")
    ):
        highest = "moderate"
    elif any(d.severity == "minor" for d in ddis):
        highest = "minor"
    else:
        highest = "clear"

    return CdsSafetyReportResponse(
        candidate_drug_id=candidate.id,
        candidate_drug_name=candidate.generic_name,
        rxnorm_code=candidate.rxnorm_code,
        has_blocking_alert=highest in ("critical", "major"),
        highest_severity=highest,  # type: ignore[arg-type]
        drug_interactions=ddis,
        allergy_alerts=allergy_alerts,
        renal_alert=renal_alert,
        weight_dose_check=weight_check,
        renal_function=renal_fn,
        safe_substitute=None,
    )


_SEVERITY_RANK = {"clear": 0, "minor": 1, "moderate": 2, "major": 3, "critical": 4}


def _find_safe_substitute(
    *,
    report: CdsSafetyReportResponse,
    age_years: int,
    sex: BiologicalSex,
    weight_kg: float,
    serum_creatinine_mg_dl: float,
    allergies: list[AllergyRecordModel],
    medications: list[ActiveMedicationOrderModel],
) -> SafeSubstituteModel | None:
    candidate = FORMULARY_BY_ID[report.candidate_drug_id]
    proposals: list[tuple[str, str, str]] = []  # (drug_id, trigger_type, rationale)

    for alg in report.allergy_alerts:
        if candidate.drug_class in ("penicillin", "cephalosporin_1st_gen"):
            proposals.append(
                (
                    "azithromycin",
                    "allergy",
                    f"Non-beta-lactam macrolide safe for documented {alg.allergen_substance} allergy.",
                )
            )
            proposals.append(
                (
                    "doxycycline",
                    "allergy",
                    f"Tetracycline alternative avoiding {alg.allergen_substance} hypersensitivity.",
                )
            )
        elif candidate.drug_class == "nsaid" or candidate.id == "aspirin":
            proposals.append(
                (
                    "acetaminophen",
                    "allergy",
                    f"Non-COX-1 analgesic avoiding {alg.allergen_substance} cross-reactivity.",
                )
            )
        elif candidate.drug_class == "sulfonamide":
            proposals.append(
                (
                    "doxycycline",
                    "allergy",
                    f"Sulfa-free antimicrobial avoiding {alg.allergen_substance} hypersensitivity.",
                )
            )

    for ddi in report.drug_interactions:
        if ddi.rule_id in (
            "ddi-warfarin-aspirin",
            "ddi-lisinopril-ibuprofen",
            "ddi-aspirin-ibuprofen",
            "ddi-morphine-lorazepam",
        ):
            proposals.append(
                (
                    "acetaminophen",
                    "ddi",
                    f"Non-NSAID Acetaminophen eliminates {ddi.severity} DDI with {ddi.interacting_with_drug_name}.",
                )
            )
        elif ddi.rule_id == "ddi-sildenafil-nitroglycerin":
            proposals.append(
                (
                    "ranolazine",
                    "ddi",
                    f"Hemodynamically neutral antianginal avoiding NO/cGMP collapse with {ddi.interacting_with_drug_name}.",
                )
            )
            proposals.append(
                (
                    "metoprolol",
                    "ddi",
                    "Non-nitrate beta-blocker antianginal therapy.",
                )
            )
        elif ddi.rule_id in ("ddi-clarithromycin-simvastatin", "ddi-warfarin-clarithromycin"):
            proposals.append(
                (
                    "azithromycin",
                    "ddi",
                    f"Minimal CYP3A4/CYP2C9 inhibition vs Clarithromycin with {ddi.interacting_with_drug_name}.",
                )
            )
        elif ddi.rule_id == "ddi-lisinopril-spironolactone":
            proposals.append(
                (
                    "furosemide",
                    "ddi",
                    f"Potassium-wasting loop diuretic eliminating severe hyperkalemia risk with {ddi.interacting_with_drug_name}.",
                )
            )
        elif ddi.rule_id == "ddi-warfarin-tmp-smx":
            proposals.append(
                (
                    "doxycycline",
                    "ddi",
                    "Avoids CYP2C9 S-warfarin inhibition and INR spike.",
                )
            )
        elif ddi.rule_id == "ddi-metformin-contrast":
            proposals.append(
                (
                    "linagliptin",
                    "ddi",
                    "Renally neutral glycemic option avoiding peri-contrast MALA.",
                )
            )
        elif ddi.rule_id == "ddi-omeprazole-clopidogrel":
            proposals.append(
                (
                    "pantoprazole",
                    "ddi",
                    "Minimal CYP2C19 inhibition preserves Clopidogrel activation.",
                )
            )

    if report.renal_alert is not None:
        if candidate.id == "metformin":
            proposals.append(
                (
                    "linagliptin",
                    "renal",
                    f"Biliary-excreted DPP-4 inhibitor safe at CrCl {report.renal_alert.patient_crcl} mL/min.",
                )
            )
        elif candidate.id == "spironolactone":
            proposals.append(
                (
                    "furosemide",
                    "renal",
                    f"Loop diuretic avoiding CKD hyperkalemia at CrCl {report.renal_alert.patient_crcl} mL/min.",
                )
            )
        elif candidate.id in ("ibuprofen", "morphine"):
            proposals.append(
                (
                    "acetaminophen",
                    "renal",
                    f"Renally safe analgesia at CrCl {report.renal_alert.patient_crcl} mL/min.",
                )
            )

    verified: list[tuple[int, SafeSubstituteModel]] = []
    seen: set[str] = set()
    for alt_id, trigger, rationale in proposals:
        if alt_id in seen or alt_id == candidate.id or alt_id not in FORMULARY_BY_ID:
            continue
        seen.add(alt_id)
        alt_drug = FORMULARY_BY_ID[alt_id]
        alt_report = _evaluate_order_core(
            age_years=age_years,
            sex=sex,
            weight_kg=weight_kg,
            serum_creatinine_mg_dl=serum_creatinine_mg_dl,
            allergies=allergies,
            medications=medications,
            drug_id=alt_id,
        )
        if not alt_report.has_blocking_alert:
            verified.append(
                (
                    _SEVERITY_RANK[alt_report.highest_severity],
                    SafeSubstituteModel(
                        target_drug_id=alt_drug.id,
                        target_drug_name=alt_drug.generic_name,
                        rxnorm_code=alt_drug.rxnorm_code,
                        route=alt_drug.route,
                        single_dose_mg=alt_drug.default_single_dose_mg,
                        doses_per_day=alt_drug.default_doses_per_day,
                        frequency_label=alt_drug.default_frequency_label,
                        trigger_type=trigger,  # type: ignore[arg-type]
                        rationale=rationale,
                        verified_severity=alt_report.highest_severity,
                        has_blocking_alert=alt_report.has_blocking_alert,
                    ),
                )
            )

    if not verified:
        return None
    verified.sort(key=lambda item: item[0])
    return verified[0][1]


def evaluate_cpoe_order(
    *,
    age_years: int,
    sex: BiologicalSex,
    weight_kg: float,
    serum_creatinine_mg_dl: float,
    allergies: list[AllergyRecordModel],
    medications: list[ActiveMedicationOrderModel],
    drug_id: str,
    single_dose_mg: float | None = None,
    doses_per_day: int | None = None,
) -> CdsSafetyReportResponse:
    core = _evaluate_order_core(
        age_years=age_years,
        sex=sex,
        weight_kg=weight_kg,
        serum_creatinine_mg_dl=serum_creatinine_mg_dl,
        allergies=allergies,
        medications=medications,
        drug_id=drug_id,
        single_dose_mg=single_dose_mg,
        doses_per_day=doses_per_day,
    )
    if core.has_blocking_alert or core.highest_severity == "moderate":
        core.safe_substitute = _find_safe_substitute(
            report=core,
            age_years=age_years,
            sex=sex,
            weight_kg=weight_kg,
            serum_creatinine_mg_dl=serum_creatinine_mg_dl,
            allergies=allergies,
            medications=medications,
        )
    return core


# ---------------------------------------------------------------------------
# HL7 FHIR R4 Bundle Serializer (LOINC / RxNorm / SNOMED-CT / ICD-10-CM)
# ---------------------------------------------------------------------------


def _build_observation(
    *,
    obs_id: str,
    patient_ref: str,
    encounter_ref: str,
    loinc_code: str,
    display: str,
    value: float,
    unit: str,
    ucum_code: str,
    timestamp_iso: str,
    category_code: str = "vital-signs",
    interpretation_code: str | None = None,
) -> dict[str, Any]:
    resource: dict[str, Any] = {
        "resourceType": "Observation",
        "id": obs_id,
        "status": "final",
        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                        "code": category_code,
                        "display": "Vital Signs"
                        if category_code == "vital-signs"
                        else "Laboratory",
                    }
                ]
            }
        ],
        "code": {
            "coding": [{"system": LOINC_SYSTEM, "code": loinc_code, "display": display}],
            "text": display,
        },
        "subject": {"reference": patient_ref},
        "encounter": {"reference": encounter_ref},
        "effectiveDateTime": timestamp_iso,
        "valueQuantity": {
            "value": value,
            "unit": unit,
            "system": UCUM_SYSTEM,
            "code": ucum_code,
        },
    }
    if interpretation_code:
        resource["interpretation"] = [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation",
                        "code": interpretation_code,
                    }
                ]
            }
        ]
    return resource


def build_fhir_patient_resource(
    patient: PatientRecordModel,
    news2: News2Assessment | None = None,
    renal: RenalFunctionAssessment | None = None,
) -> dict[str, Any]:
    parts = patient.full_name.strip().split()
    family = parts[-1] if len(parts) > 1 else patient.full_name
    given = parts[:-1] if len(parts) > 1 else [patient.full_name]

    resource: dict[str, Any] = {
        "resourceType": "Patient",
        "id": patient.id,
        "meta": {"profile": ["http://hl7.org/fhir/StructureDefinition/Patient"]},
        "identifier": [
            {
                "use": "official",
                "type": {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/v2-0203",
                            "code": "MR",
                            "display": "Medical Record Number",
                        }
                    ]
                },
                "system": "https://medcore-ehr.local/mrn",
                "value": patient.mrn,
            }
        ],
        "active": True,
        "name": [
            {
                "use": "official",
                "text": patient.full_name,
                "family": family,
                "given": given,
            }
        ],
        "gender": patient.sex,
        "birthDate": patient.birth_date,
    }
    if news2 is not None and renal is not None:
        resource["extension"] = [
            {
                "url": "https://medcore-ehr.local/fhir/StructureDefinition/rcp-news2-score",
                "valueInteger": news2.total_score,
            },
            {
                "url": "https://medcore-ehr.local/fhir/StructureDefinition/rcp-news2-risk",
                "valueString": news2.risk_level,
            },
            {
                "url": "https://medcore-ehr.local/fhir/StructureDefinition/cockcroft-gault-crcl",
                "valueQuantity": {
                    "value": renal.creatinine_clearance_ml_min,
                    "unit": "mL/min",
                    "system": UCUM_SYSTEM,
                    "code": "mL/min",
                },
            },
        ]
    return resource


def build_fhir_everything_bundle(
    patient: PatientRecordModel, timestamp_iso: str | None = None
) -> dict[str, Any]:
    ts = timestamp_iso or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    news2 = calculate_news2(patient.vitals)
    renal = calculate_cockcroft_gault_crcl(
        age_years=patient.age_years,
        weight_kg=patient.weight_kg,
        serum_creatinine_mg_dl=patient.serum_creatinine_mg_dl,
        sex=patient.sex,
    )

    patient_ref = f"Patient/{patient.id}"
    encounter_ref = f"Encounter/{patient.encounter_id}"
    entries: list[dict[str, Any]] = []

    # 1. Patient
    pat_res = build_fhir_patient_resource(patient, news2=news2, renal=renal)
    entries.append({"fullUrl": f"{BASE_FHIR_URN}/{patient_ref}", "resource": pat_res})

    # 2. Encounter
    enc_res: dict[str, Any] = {
        "resourceType": "Encounter",
        "id": patient.encounter_id,
        "status": "in-progress",
        "class": {
            "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
            "code": "IMP",
            "display": "inpatient encounter",
        },
        "subject": {"reference": patient_ref, "display": patient.full_name},
        "period": {"start": patient.admission_date},
        "location": [
            {
                "location": {"display": f"{patient.ward} — Bed {patient.bed}"},
                "status": "active",
            }
        ],
        "reasonCode": [
            {
                "coding": [
                    {
                        "system": ICD10_SYSTEM,
                        "code": patient.icd10_code,
                        "display": patient.primary_diagnosis,
                    }
                ],
                "text": patient.primary_diagnosis,
            }
        ],
    }
    entries.append({"fullUrl": f"{BASE_FHIR_URN}/{encounter_ref}", "resource": enc_res})

    # 3. LOINC Vital Signs, Capnography EtCO2, Renal PK & SNOMED NEWS2 Observations
    observations: list[dict[str, Any]] = [
        _build_observation(
            obs_id=f"obs-hr-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="8867-4",
            display="Heart rate",
            value=patient.vitals.heart_rate,
            unit="beats/minute",
            ucum_code="/min",
            timestamp_iso=ts,
            interpretation_code="HH"
            if news2.breakdown.heart_rate >= 3
            else "H"
            if news2.breakdown.heart_rate > 0
            else "N",
        ),
        _build_observation(
            obs_id=f"obs-spo2-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="59408-5",
            display="Oxygen saturation in Arterial blood by Pulse oximetry",
            value=patient.vitals.spo2,
            unit="%",
            ucum_code="%",
            timestamp_iso=ts,
            interpretation_code="L" if news2.breakdown.spo2 >= 3 else "N",
        ),
        {
            "resourceType": "Observation",
            "id": f"obs-bp-{patient.id}",
            "status": "final",
            "category": [
                {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                            "code": "vital-signs",
                            "display": "Vital Signs",
                        }
                    ]
                }
            ],
            "code": {
                "coding": [
                    {
                        "system": LOINC_SYSTEM,
                        "code": "85354-9",
                        "display": "Blood pressure panel with all children optional",
                    }
                ],
                "text": "Blood Pressure",
            },
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": ts,
            "component": [
                {
                    "code": {
                        "coding": [
                            {
                                "system": LOINC_SYSTEM,
                                "code": "8480-6",
                                "display": "Systolic blood pressure",
                            }
                        ]
                    },
                    "valueQuantity": {
                        "value": patient.vitals.systolic_bp,
                        "unit": "mmHg",
                        "system": UCUM_SYSTEM,
                        "code": "mm[Hg]",
                    },
                },
                {
                    "code": {
                        "coding": [
                            {
                                "system": LOINC_SYSTEM,
                                "code": "8462-4",
                                "display": "Diastolic blood pressure",
                            }
                        ]
                    },
                    "valueQuantity": {
                        "value": patient.vitals.diastolic_bp,
                        "unit": "mmHg",
                        "system": UCUM_SYSTEM,
                        "code": "mm[Hg]",
                    },
                },
            ],
        },
        _build_observation(
            obs_id=f"obs-rr-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="9279-1",
            display="Respiratory rate",
            value=patient.vitals.respiration_rate,
            unit="breaths/minute",
            ucum_code="/min",
            timestamp_iso=ts,
        ),
        _build_observation(
            obs_id=f"obs-etco2-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="19889-5",
            display="Carbon dioxide [Partial pressure] in Exhaled gas --at end expiration (EtCO2)",
            value=patient.vitals.etco2_mmhg,
            unit="mmHg",
            ucum_code="mm[Hg]",
            timestamp_iso=ts,
            interpretation_code="H"
            if patient.vitals.etco2_mmhg > 45
            else "L"
            if patient.vitals.etco2_mmhg < 35
            else "N",
        ),
        _build_observation(
            obs_id=f"obs-temp-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="8310-5",
            display="Body temperature",
            value=patient.vitals.temperature_c,
            unit="C",
            ucum_code="Cel",
            timestamp_iso=ts,
        ),
        _build_observation(
            obs_id=f"obs-scr-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="2160-0",
            display="Creatinine [Mass/volume] in Serum or Plasma",
            value=patient.serum_creatinine_mg_dl,
            unit="mg/dL",
            ucum_code="mg/dL",
            timestamp_iso=ts,
            category_code="laboratory",
        ),
        _build_observation(
            obs_id=f"obs-crcl-{patient.id}",
            patient_ref=patient_ref,
            encounter_ref=encounter_ref,
            loinc_code="35591-7",
            display="Creatinine renal clearance (Cockcroft-Gault)",
            value=renal.creatinine_clearance_ml_min,
            unit="mL/min",
            ucum_code="mL/min",
            timestamp_iso=ts,
            category_code="laboratory",
        ),
        {
            "resourceType": "Observation",
            "id": f"obs-news2-{patient.id}",
            "status": "final",
            "category": [
                {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                            "code": "survey",
                            "display": "Survey",
                        }
                    ]
                }
            ],
            "code": {
                "coding": [
                    {
                        "system": SNOMED_SYSTEM,
                        "code": "1104051000000101",
                        "display": "Royal College of Physicians NEWS2 total score",
                    }
                ],
                "text": f"RCP NEWS2 Triage Score ({news2.risk_label})",
            },
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": ts,
            "valueInteger": news2.total_score,
            "note": [{"text": news2.clinical_response}],
        },
    ]

    for obs in observations:
        entries.append(
            {"fullUrl": f"{BASE_FHIR_URN}/Observation/{obs['id']}", "resource": obs}
        )

    # 4. AllergyIntolerance Resources
    for alg in patient.allergies:
        alg_res: dict[str, Any] = {
            "resourceType": "AllergyIntolerance",
            "id": alg.id,
            "clinicalStatus": {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical",
                        "code": "active",
                        "display": "Active",
                    }
                ]
            },
            "verificationStatus": {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification",
                        "code": "confirmed",
                        "display": "Confirmed",
                    }
                ]
            },
            "type": "allergy",
            "category": ["medication"],
            "criticality": "high" if alg.severity == "severe_anaphylaxis" else "low",
            "code": {
                "coding": [
                    {
                        "system": SNOMED_SYSTEM,
                        "code": alg.snomed_code,
                        "display": alg.substance,
                    }
                ],
                "text": alg.substance,
            },
            "patient": {"reference": patient_ref},
            "recordedDate": alg.recorded_date,
            "reaction": [
                {
                    "manifestation": [{"text": alg.reaction}],
                    "severity": "severe"
                    if alg.severity == "severe_anaphylaxis"
                    else alg.severity,
                }
            ],
        }
        entries.append(
            {
                "fullUrl": f"{BASE_FHIR_URN}/AllergyIntolerance/{alg.id}",
                "resource": alg_res,
            }
        )

    # 5. RxNorm MedicationRequest Resources
    for med in patient.medications:
        med_res: dict[str, Any] = {
            "resourceType": "MedicationRequest",
            "id": med.order_id,
            "status": "active",
            "intent": "order",
            "medicationCodeableConcept": {
                "coding": [
                    {
                        "system": RXNORM_SYSTEM,
                        "code": med.rxnorm_code,
                        "display": med.generic_name,
                    }
                ],
                "text": f"{med.generic_name} {med.dose_mg} mg {med.route}",
            },
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "authoredOn": med.ordered_at,
            "requester": {"display": med.prescriber},
            "dosageInstruction": [
                {
                    "text": f"{med.dose_mg} mg {med.route} — {med.frequency_label}",
                    "route": {"text": med.route},
                    "doseAndRate": [
                        {
                            "doseQuantity": {
                                "value": med.dose_mg,
                                "unit": "mg",
                                "system": UCUM_SYSTEM,
                                "code": "mg",
                            }
                        }
                    ],
                }
            ],
        }
        if med.override_reason:
            med_res["note"] = [
                {"text": f"Clinical Override Reason: {med.override_reason}"}
            ]
        entries.append(
            {
                "fullUrl": f"{BASE_FHIR_URN}/MedicationRequest/{med.order_id}",
                "resource": med_res,
            }
        )

    return {
        "resourceType": "Bundle",
        "id": f"medcore-bundle-{patient.id}",
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Bundle"],
            "lastUpdated": ts,
        },
        "type": "collection",
        "timestamp": ts,
        "entry": entries,
    }


# ---------------------------------------------------------------------------
# Seeded Synthetic Inpatient Cohort Repository (Zero Real PHI)
# ---------------------------------------------------------------------------

_RISK_PRIORITY = {"high": 0, "medium": 1, "low_medium": 2, "low": 3}


def _seed_patients() -> list[PatientRecordModel]:
    return [
        PatientRecordModel(
            id="pat-elena-vance",
            mrn="MC-88421",
            full_name="Elena Vance",
            birth_date="1958-04-19",
            age_years=68,
            sex="female",
            weight_kg=64.0,
            height_cm=163.0,
            serum_creatinine_mg_dl=1.9,
            ward="Cardiac ICU",
            bed="ICU-04",
            encounter_id="enc-icu-88421",
            admission_date="2026-11-26T06:40:00Z",
            attending_physician="Dr. Truong Van Tinh, MD (Cardiology / Critical Care)",
            primary_diagnosis="Acute Anterior STEMI with Cardiogenic Hypotension & CKD Stage 4",
            icd10_code="I21.09",
            code_status="Full Code",
            rhythm_preset="st_elevation",
            vitals=VitalSignsInput(
                respiration_rate=26,
                spo2=90,
                spo2_scale=1,
                supplemental_o2=True,
                systolic_bp=88,
                diastolic_bp=54,
                heart_rate=128,
                etco2_mmhg=42,
                consciousness="C",
                temperature_c=36.4,
            ),
            allergies=[
                AllergyRecordModel(
                    id="alg-pen-ev",
                    substance="Penicillin",
                    allergen_class="penicillin",
                    reaction="Anaphylaxis, laryngeal edema & hypotension",
                    severity="severe_anaphylaxis",
                    recorded_date="2019-08-14",
                    snomed_code="764146007",
                ),
                AllergyRecordModel(
                    id="alg-contrast-ev",
                    substance="Iodinated Contrast Media",
                    allergen_class="iodinated_contrast",
                    reaction="Severe bronchospasm & diffuse urticaria",
                    severity="severe_anaphylaxis",
                    recorded_date="2023-02-09",
                    snomed_code="385420005",
                ),
            ],
            medications=[
                ActiveMedicationOrderModel(
                    order_id="ord-ntg-01",
                    drug_id="nitroglycerin",
                    generic_name="Nitroglycerin",
                    rxnorm_code="4917",
                    dose_mg=0.4,
                    doses_per_day=3,
                    route="SL",
                    frequency_label="q5min PRN ischemic pain",
                ),
                ActiveMedicationOrderModel(
                    order_id="ord-asa-02",
                    drug_id="aspirin",
                    generic_name="Aspirin",
                    rxnorm_code="1191",
                    dose_mg=81,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily",
                ),
                ActiveMedicationOrderModel(
                    order_id="ord-meto-03",
                    drug_id="metoprolol",
                    generic_name="Metoprolol Tartrate",
                    rxnorm_code="6918",
                    dose_mg=25,
                    doses_per_day=2,
                    route="PO",
                    frequency_label="BID",
                ),
            ],
        ),
        PatientRecordModel(
            id="pat-marcus-chen",
            mrn="MC-72109",
            full_name="Marcus Chen",
            birth_date="1952-09-03",
            age_years=74,
            sex="male",
            weight_kg=78.0,
            height_cm=174.0,
            serum_creatinine_mg_dl=1.4,
            ward="Coronary Care",
            bed="CCU-11",
            encounter_id="enc-ccu-72109",
            admission_date="2026-11-25T15:20:00Z",
            attending_physician="Dr. Sarah Jenkins, MD",
            primary_diagnosis="Atrial Fibrillation with Rapid Ventricular Response",
            icd10_code="I48.91",
            code_status="Full Code",
            rhythm_preset="atrial_fibrillation",
            vitals=VitalSignsInput(
                respiration_rate=23,
                spo2=92,
                spo2_scale=1,
                supplemental_o2=True,
                systolic_bp=106,
                diastolic_bp=68,
                heart_rate=134,
                etco2_mmhg=39,
                consciousness="A",
                temperature_c=37.1,
            ),
            allergies=[
                AllergyRecordModel(
                    id="alg-sulfa-mc",
                    substance="Sulfonamides (Sulfa)",
                    allergen_class="sulfa",
                    reaction="Severe mucocutaneous blistering rash (SJS risk)",
                    severity="severe_anaphylaxis",
                    recorded_date="2016-11-21",
                    snomed_code="91939003",
                )
            ],
            medications=[
                ActiveMedicationOrderModel(
                    order_id="ord-warf-01",
                    drug_id="warfarin",
                    generic_name="Warfarin",
                    rxnorm_code="11289",
                    dose_mg=5,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily",
                ),
                ActiveMedicationOrderModel(
                    order_id="ord-lisin-02",
                    drug_id="lisinopril",
                    generic_name="Lisinopril",
                    rxnorm_code="29046",
                    dose_mg=10,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily",
                ),
                ActiveMedicationOrderModel(
                    order_id="ord-simva-03",
                    drug_id="simvastatin",
                    generic_name="Simvastatin",
                    rxnorm_code="36567",
                    dose_mg=40,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily at bedtime",
                ),
            ],
        ),
        PatientRecordModel(
            id="pat-nguyen-minh-tuan",
            mrn="MC-65043",
            full_name="Nguyen Minh Tuan",
            birth_date="1963-06-12",
            age_years=63,
            sex="male",
            weight_kg=69.0,
            height_cm=168.0,
            serum_creatinine_mg_dl=1.1,
            ward="Pulmonary Step-Down",
            bed="PULM-07",
            encounter_id="enc-pulm-65043",
            admission_date="2026-11-26T10:15:00Z",
            attending_physician="Dr. Truong Van Tinh, MD",
            primary_diagnosis="Acute Exacerbation of COPD (SpO2 Scale 2)",
            icd10_code="J44.1",
            code_status="Full Code",
            rhythm_preset="sinus_tachycardia",
            vitals=VitalSignsInput(
                respiration_rate=22,
                spo2=91,
                spo2_scale=2,
                supplemental_o2=True,
                systolic_bp=138,
                diastolic_bp=82,
                heart_rate=108,
                etco2_mmhg=51,
                consciousness="A",
                temperature_c=38.4,
            ),
            allergies=[
                AllergyRecordModel(
                    id="alg-pen-nmt",
                    substance="Penicillin",
                    allergen_class="penicillin",
                    reaction="Generalized urticaria & periorbital angioedema",
                    severity="moderate",
                    recorded_date="2021-05-10",
                    snomed_code="764146007",
                )
            ],
            medications=[
                ActiveMedicationOrderModel(
                    order_id="ord-metf-01",
                    drug_id="metformin",
                    generic_name="Metformin",
                    rxnorm_code="6809",
                    dose_mg=500,
                    doses_per_day=2,
                    route="PO",
                    frequency_label="BID with meals",
                ),
                ActiveMedicationOrderModel(
                    order_id="ord-ator-02",
                    drug_id="atorvastatin",
                    generic_name="Atorvastatin",
                    rxnorm_code="83367",
                    dose_mg=40,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily",
                ),
            ],
        ),
        PatientRecordModel(
            id="pat-sofia-lindqvist",
            mrn="MC-59318",
            full_name="Sofia Lindqvist",
            birth_date="1974-01-27",
            age_years=52,
            sex="female",
            weight_kg=62.0,
            height_cm=169.0,
            serum_creatinine_mg_dl=0.9,
            ward="General Medicine",
            bed="MED-14",
            encounter_id="enc-med-59318",
            admission_date="2026-11-26T19:00:00Z",
            attending_physician="Dr. Hannah Lindholm, MD",
            primary_diagnosis="Community-Acquired Pneumonia — Isolated Hypoxemia",
            icd10_code="J18.9",
            code_status="Full Code",
            rhythm_preset="normal_sinus",
            vitals=VitalSignsInput(
                respiration_rate=19,
                spo2=91,
                spo2_scale=1,
                supplemental_o2=False,
                systolic_bp=118,
                diastolic_bp=74,
                heart_rate=88,
                etco2_mmhg=35,
                consciousness="A",
                temperature_c=37.9,
            ),
            allergies=[
                AllergyRecordModel(
                    id="alg-nsaid-sl",
                    substance="NSAIDs (Ibuprofen / Naproxen)",
                    allergen_class="nsaid",
                    reaction="Acute bronchospasm & facial flushing",
                    severity="severe_anaphylaxis",
                    recorded_date="2018-03-11",
                    snomed_code="293618001",
                )
            ],
            medications=[
                ActiveMedicationOrderModel(
                    order_id="ord-omep-01",
                    drug_id="omeprazole",
                    generic_name="Omeprazole",
                    rxnorm_code="7646",
                    dose_mg=20,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily before breakfast",
                ),
                ActiveMedicationOrderModel(
                    order_id="ord-lisin-sl",
                    drug_id="lisinopril",
                    generic_name="Lisinopril",
                    rxnorm_code="29046",
                    dose_mg=10,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily",
                ),
            ],
        ),
        PatientRecordModel(
            id="pat-david-okafor",
            mrn="MC-41902",
            full_name="David Okafor",
            birth_date="1985-11-08",
            age_years=41,
            sex="male",
            weight_kg=84.0,
            height_cm=182.0,
            serum_creatinine_mg_dl=0.85,
            ward="Telemetry Observation",
            bed="OBS-02",
            encounter_id="enc-obs-41902",
            admission_date="2026-11-26T14:00:00Z",
            attending_physician="Dr. Hannah Lindholm, MD",
            primary_diagnosis="Post-Catheter Ablation Telemetry Observation",
            icd10_code="Z48.812",
            code_status="Full Code",
            rhythm_preset="normal_sinus",
            vitals=VitalSignsInput(
                respiration_rate=14,
                spo2=99,
                spo2_scale=1,
                supplemental_o2=False,
                systolic_bp=122,
                diastolic_bp=76,
                heart_rate=68,
                etco2_mmhg=38,
                consciousness="A",
                temperature_c=36.8,
            ),
            allergies=[],
            medications=[
                ActiveMedicationOrderModel(
                    order_id="ord-ator-do",
                    drug_id="atorvastatin",
                    generic_name="Atorvastatin",
                    rxnorm_code="83367",
                    dose_mg=40,
                    doses_per_day=1,
                    route="PO",
                    frequency_label="Once daily",
                )
            ],
        ),
    ]


class WardRepository:
    """Thread-safe in-memory inpatient census store for FastAPI FHIR R4 endpoints."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._patients: dict[str, PatientRecordModel] = {}
        self._seq = 90000
        self.reset()

    def reset(self) -> None:
        with self._lock:
            self._patients = {p.id: copy.deepcopy(p) for p in _seed_patients()}
            self._seq = 90000

    def count(self) -> int:
        with self._lock:
            return len(self._patients)

    def get(self, patient_id: str) -> PatientRecordModel | None:
        with self._lock:
            pat = self._patients.get(patient_id)
            return copy.deepcopy(pat) if pat else None

    def list_sorted_by_acuity(self) -> list[tuple[PatientRecordModel, News2Assessment, RenalFunctionAssessment]]:
        with self._lock:
            records = [copy.deepcopy(p) for p in self._patients.values()]

        enriched = [
            (
                p,
                calculate_news2(p.vitals),
                calculate_cockcroft_gault_crcl(
                    p.age_years, p.weight_kg, p.serum_creatinine_mg_dl, p.sex
                ),
            )
            for p in records
        ]
        enriched.sort(
            key=lambda item: (
                _RISK_PRIORITY[item[1].risk_level],
                -item[1].total_score,
                -len(item[1].red_score_parameters),
                item[0].full_name,
            )
        )
        return enriched

    def admit(self, req: PatientAdmissionRequest) -> tuple[PatientRecordModel, dict[str, Any]]:
        now = datetime.now(timezone.utc)
        now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        news2 = calculate_news2(req.vitals)
        slug = re.sub(r"[^a-z0-9]+", "-", req.full_name.strip().lower()).strip("-") or "patient"

        with self._lock:
            self._seq += 1
            seq = self._seq
            pat_id = f"pat-{slug}-{seq}"
            mrn = f"MC-{seq}"
            enc_id = f"enc-adm-{seq}"

            ward = req.ward or (
                "Acute Critical Care ICU"
                if news2.risk_level == "high"
                else "Medical Step-Down"
                if news2.risk_level == "medium"
                else "General Medicine"
            )
            bed = req.bed or (
                f"ICU-{(seq % 18) + 1}"
                if news2.risk_level == "high"
                else f"MED-{(seq % 30) + 1}"
            )
            birth_year = now.year - req.age_years
            birth_date = f"{birth_year:04d}-{now.month:02d}-{min(28, now.day):02d}"
            rhythm = req.rhythm_preset or (
                "sinus_tachycardia" if req.vitals.heart_rate >= 115 else "normal_sinus"
            )

            patient = PatientRecordModel(
                id=pat_id,
                mrn=mrn,
                full_name=req.full_name.strip(),
                birth_date=birth_date,
                age_years=req.age_years,
                sex=req.sex,
                weight_kg=req.weight_kg,
                height_cm=req.height_cm,
                serum_creatinine_mg_dl=req.serum_creatinine_mg_dl,
                ward=ward,
                bed=bed,
                encounter_id=enc_id,
                admission_date=now_iso,
                attending_physician=req.attending_physician,
                primary_diagnosis=req.primary_diagnosis,
                icd10_code=req.icd10_code,
                code_status=req.code_status,
                rhythm_preset=rhythm,
                vitals=req.vitals,
                allergies=req.allergies,
                medications=req.medications,
            )
            self._patients[pat_id] = copy.deepcopy(patient)

        bundle = build_fhir_everything_bundle(patient, timestamp_iso=now_iso)
        return patient, bundle


ward_repository = WardRepository()


# ---------------------------------------------------------------------------
# v3.0 Sepsis-3 Early-Warning (qSOFA 0-3, SOFA 0-24) & SSC Hour-1 Bundle
# ---------------------------------------------------------------------------


def _score_sofa_respiration(pao2_fio2: float, on_respiratory_support: bool) -> int:
    if pao2_fio2 >= 400:
        return 0
    if pao2_fio2 >= 300:
        return 1
    if pao2_fio2 >= 200:
        return 2
    if not on_respiratory_support:
        return 2
    if pao2_fio2 >= 100:
        return 3
    return 4


def _score_sofa_coagulation(platelets_k_ul: float) -> int:
    if platelets_k_ul >= 150:
        return 0
    if platelets_k_ul >= 100:
        return 1
    if platelets_k_ul >= 50:
        return 2
    if platelets_k_ul >= 20:
        return 3
    return 4


def _score_sofa_liver(bilirubin_mg_dl: float) -> int:
    if bilirubin_mg_dl < 1.2:
        return 0
    if bilirubin_mg_dl < 2.0:
        return 1
    if bilirubin_mg_dl < 6.0:
        return 2
    if bilirubin_mg_dl < 12.0:
        return 3
    return 4


def _score_sofa_cardiovascular(map_mmhg: int, vasopressor: VasopressorTier) -> int:
    if vasopressor == "dopamine_high_or_epi_norepi_high":
        return 4
    if vasopressor == "dopamine_mid_or_epi_norepi_low":
        return 3
    if vasopressor == "dopamine_low_or_dobutamine":
        return 2
    return 1 if map_mmhg < 70 else 0


def _score_sofa_cns(gcs: int) -> int:
    if gcs >= 15:
        return 0
    if gcs >= 13:
        return 1
    if gcs >= 10:
        return 2
    if gcs >= 6:
        return 3
    return 4


def _score_sofa_renal(creatinine_mg_dl: float, urine_output_ml_day: float | None) -> int:
    if creatinine_mg_dl >= 5.0:
        score = 4
    elif creatinine_mg_dl >= 3.5:
        score = 3
    elif creatinine_mg_dl >= 2.0:
        score = 2
    elif creatinine_mg_dl >= 1.2:
        score = 1
    else:
        score = 0

    if urine_output_ml_day is not None:
        if urine_output_ml_day < 200:
            score = max(score, 4)
        elif urine_output_ml_day < 500:
            score = max(score, 3)
    return score


def assess_sepsis3(req: SepsisAssessmentRequest) -> SepsisAssessmentResponse:
    """Computes Sepsis-3 qSOFA (0-3), 6-organ SOFA (0-24), mortality tier & Hour-1 Bundle requirements."""
    map_mmhg = (
        int(round(req.map_mmhg))
        if req.map_mmhg is not None
        else int(round((req.systolic_bp + 2.0 * req.diastolic_bp) / 3.0))
    )

    qsofa_criteria = QsofaCriteriaModel(
        tachypnea_rr_ge_22=req.respiration_rate >= 22,
        hypotension_sbp_le_100=req.systolic_bp <= 100,
        altered_mentation_gcs_lt_15=req.gcs < 15,
    )
    qsofa_score = (
        int(qsofa_criteria.tachypnea_rr_ge_22)
        + int(qsofa_criteria.hypotension_sbp_le_100)
        + int(qsofa_criteria.altered_mentation_gcs_lt_15)
    )
    qsofa_positive = qsofa_score >= 2

    sofa_breakdown = SofaBreakdownModel(
        respiration=_score_sofa_respiration(
            req.pao2_fio2_ratio, req.on_respiratory_support
        ),
        coagulation=_score_sofa_coagulation(req.platelets_k_ul),
        liver=_score_sofa_liver(req.bilirubin_mg_dl),
        cardiovascular=_score_sofa_cardiovascular(map_mmhg, req.vasopressor),
        cns=_score_sofa_cns(req.gcs),
        renal=_score_sofa_renal(req.creatinine_mg_dl, req.urine_output_ml_day),
    )
    sofa_total = (
        sofa_breakdown.respiration
        + sofa_breakdown.coagulation
        + sofa_breakdown.liver
        + sofa_breakdown.cardiovascular
        + sofa_breakdown.cns
        + sofa_breakdown.renal
    )
    sofa_delta = max(0, sofa_total - req.baseline_sofa)

    sepsis_alert = sofa_delta >= 2 or qsofa_positive
    septic_shock_alert = (
        sepsis_alert and req.vasopressor != "none" and req.serum_lactate_mmol_l > 2.0
    )

    mortality_risk_tier: SepsisMortalityTier
    if sofa_total >= 15:
        mortality_risk_tier = "extreme"
        estimated_mortality_range = "> 80% ICU Mortality"
    elif sofa_total >= 10:
        mortality_risk_tier = "critical"
        estimated_mortality_range = "40-60% ICU Mortality"
    elif sofa_total >= 6:
        mortality_risk_tier = "high"
        estimated_mortality_range = "15-33% ICU Mortality"
    elif sofa_total >= 2 or qsofa_positive:
        mortality_risk_tier = "moderate"
        estimated_mortality_range = "~10% Hospital Mortality"
    else:
        mortality_risk_tier = "low"
        estimated_mortality_range = "< 5% Baseline Risk"

    bolus_ml = int(round(req.weight_kg * 30.0))
    fluid_indicated = (
        map_mmhg < 65 or req.systolic_bp <= 90 or req.serum_lactate_mmol_l >= 4.0
    )
    vaso_indicated = map_mmhg < 65 or req.vasopressor != "none"
    done_set = set(req.completed_bundle_steps)

    bundle_steps = [
        Hour1BundleStepModel(
            id="measure_lactate",
            order=1,
            title="Measure Serum Lactate",
            detail=(
                f"Lactate {req.serum_lactate_mmol_l:.1f} mmol/L (> 2.0) — repeat within 2-4h."
                if req.serum_lactate_mmol_l > 2.0
                else "Obtain initial serum lactate; repeat if > 2.0 mmol/L."
            ),
            required_now=True,
            completed="measure_lactate" in done_set,
        ),
        Hour1BundleStepModel(
            id="blood_cultures",
            order=2,
            title="Obtain 2 Sets Blood Cultures Prior to Antibiotics",
            detail="Draw aerobic + anaerobic blood cultures prior to antimicrobial administration.",
            required_now=True,
            completed="blood_cultures" in done_set,
        ),
        Hour1BundleStepModel(
            id="broad_spectrum_abx",
            order=3,
            title="Administer Broad-Spectrum IV Antibiotics",
            detail="Initiate empiric broad-spectrum IV antimicrobials within 60 minutes.",
            required_now=True,
            completed="broad_spectrum_abx" in done_set,
        ),
        Hour1BundleStepModel(
            id="crystalloid_30ml_kg",
            order=4,
            title=f"Begin 30 mL/kg Crystalloid ({bolus_ml} mL)",
            detail=f"Weight-adjusted {bolus_ml} mL balanced crystalloid for hypotension or lactate >= 4.0 mmol/L.",
            required_now=fluid_indicated,
            completed="crystalloid_30ml_kg" in done_set,
        ),
        Hour1BundleStepModel(
            id="vasopressors_map_65",
            order=5,
            title="Initiate Vasopressors for MAP >= 65 mmHg",
            detail=f"Titrate Norepinephrine to maintain MAP >= 65 mmHg (current MAP {map_mmhg} mmHg).",
            required_now=vaso_indicated,
            completed="vasopressors_map_65" in done_set,
        ),
    ]

    completed_count = sum(1 for st in bundle_steps if st.completed)
    compliance_pct = int(round((completed_count / len(bundle_steps)) * 100))

    if septic_shock_alert:
        summary = (
            f"SEPTIC SHOCK ALERT: SOFA {sofa_total} (delta +{sofa_delta}), "
            f"qSOFA {qsofa_score}/3, Lactate {req.serum_lactate_mmol_l:.1f} mmol/L on vasopressors."
        )
    elif sepsis_alert:
        summary = (
            f"SEPSIS-3 ALERT: Acute organ dysfunction (SOFA {sofa_total}, delta +{sofa_delta}; "
            f"qSOFA {qsofa_score}/3). Execute Surviving Sepsis Hour-1 Bundle ({bolus_ml} mL crystalloid target)."
        )
    else:
        summary = (
            f"Low Sepsis-3 Probability: SOFA {sofa_total} (delta +{sofa_delta}), "
            f"qSOFA {qsofa_score}/3. Maintain routine NEWS2 surveillance."
        )

    return SepsisAssessmentResponse(
        qsofa_score=qsofa_score,
        qsofa_criteria=qsofa_criteria,
        qsofa_positive=qsofa_positive,
        sofa_total=sofa_total,
        baseline_sofa=req.baseline_sofa,
        sofa_delta=sofa_delta,
        sofa_breakdown=sofa_breakdown,
        map_mmhg=map_mmhg,
        sepsis_alert=sepsis_alert,
        septic_shock_alert=septic_shock_alert,
        mortality_risk_tier=mortality_risk_tier,
        estimated_mortality_range=estimated_mortality_range,
        crystalloid_bolus_ml=bolus_ml,
        hour1_bundle_required=sepsis_alert or req.serum_lactate_mmol_l >= 4.0,
        hour1_bundle_steps=bundle_steps,
        bundle_compliance_percent=compliance_pct,
        clinical_summary=summary,
    )


# ---------------------------------------------------------------------------
# v3.0 Strict HL7 FHIR R4 Bundle Validator & Deterministic Auto-Repair
# ---------------------------------------------------------------------------

_VALID_BUNDLE_TYPES = {
    "document",
    "message",
    "transaction",
    "transaction-response",
    "batch",
    "batch-response",
    "history",
    "searchset",
    "collection",
}
_VALID_OBS_STATUS = {
    "registered",
    "preliminary",
    "final",
    "amended",
    "corrected",
    "cancelled",
    "entered-in-error",
    "unknown",
}
_VALID_MEDREQ_STATUS = {
    "active",
    "on-hold",
    "cancelled",
    "completed",
    "entered-in-error",
    "stopped",
    "draft",
    "unknown",
}
_VALID_MEDREQ_INTENT = {
    "proposal",
    "plan",
    "order",
    "original-order",
    "reflex-order",
    "filler-order",
    "instance-order",
    "option",
}
_VALID_GENDERS = {"male", "female", "other", "unknown"}


def _coding0(concept: Any) -> dict[str, Any] | None:
    if not isinstance(concept, dict):
        return None
    coding = concept.get("coding")
    if not isinstance(coding, list) or not coding or not isinstance(coding[0], dict):
        return None
    return coding[0]


def _is_snomed_survey_obs(res: dict[str, Any]) -> bool:
    c0 = _coding0(res.get("code"))
    if not c0 or c0.get("system") != SNOMED_SYSTEM:
        return False
    cat = res.get("category")
    if isinstance(cat, list) and cat:
        cat_c0 = _coding0(cat[0])
        if cat_c0 and cat_c0.get("code") == "survey":
            return True
    return c0.get("code") == "1104051000000101"


def _repair_fhir_bundle_dict(raw: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    repaired = copy.deepcopy(raw)
    fixes: list[str] = []
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if repaired.get("resourceType") != "Bundle":
        fixes.append(
            f"Bundle.resourceType: '{repaired.get('resourceType')}' -> 'Bundle'"
        )
        repaired["resourceType"] = "Bundle"

    if not isinstance(repaired.get("id"), str) or not repaired["id"].strip():
        repaired["id"] = "medcore-bundle-repaired"
        fixes.append("Bundle.id assigned -> 'medcore-bundle-repaired'")

    if repaired.get("type") not in _VALID_BUNDLE_TYPES:
        fixes.append(f"Bundle.type: '{repaired.get('type')}' -> 'collection'")
        repaired["type"] = "collection"

    if not isinstance(repaired.get("timestamp"), str) or not repaired["timestamp"].strip():
        repaired["timestamp"] = now_iso
        fixes.append("Bundle.timestamp populated with UTC ISO-8601 instant")

    meta = repaired.get("meta") if isinstance(repaired.get("meta"), dict) else {}
    profiles = list(meta.get("profile")) if isinstance(meta.get("profile"), list) else []
    if "http://hl7.org/fhir/StructureDefinition/Bundle" not in profiles:
        profiles.append("http://hl7.org/fhir/StructureDefinition/Bundle")
        fixes.append("Bundle.meta.profile restored canonical HL7 R4 Bundle URL")
    meta["profile"] = profiles
    meta.setdefault("lastUpdated", now_iso)
    repaired["meta"] = meta

    raw_entries = repaired.get("entry")
    entries: list[dict[str, Any]] = (
        [e for e in raw_entries if isinstance(e, dict)]
        if isinstance(raw_entries, list)
        else []
    )

    pat_entry = next(
        (
            e
            for e in entries
            if isinstance(e.get("resource"), dict)
            and e["resource"].get("resourceType") == "Patient"
        ),
        None,
    )
    if pat_entry is None:
        pat_entry = {
            "fullUrl": f"{BASE_FHIR_URN}/Patient/pat-repaired-001",
            "resource": {
                "resourceType": "Patient",
                "id": "pat-repaired-001",
                "active": True,
                "name": [{"use": "official", "text": "Repaired Inpatient"}],
                "gender": "unknown",
            },
        }
        entries.insert(0, pat_entry)
        fixes.append("Inserted missing Patient resource ('Patient/pat-repaired-001')")

    pat_res = pat_entry["resource"]
    if not isinstance(pat_res.get("id"), str) or not pat_res["id"].strip():
        pat_res["id"] = "pat-repaired-001"
        fixes.append("Patient.id restored -> 'pat-repaired-001'")
    canonical_pat_ref = f"Patient/{pat_res['id']}"

    if pat_res.get("gender") not in _VALID_GENDERS:
        pat_res["gender"] = "unknown"
        fixes.append("Patient.gender normalized -> 'unknown'")
    if not isinstance(pat_res.get("name"), list) or not pat_res["name"]:
        pat_res["name"] = [{"use": "official", "text": "Clinical Inpatient"}]
        fixes.append("Patient.name populated")

    enc_entry = next(
        (
            e
            for e in entries
            if isinstance(e.get("resource"), dict)
            and e["resource"].get("resourceType") == "Encounter"
        ),
        None,
    )
    canonical_enc_ref: str | None = None
    if enc_entry is not None:
        enc_res = enc_entry["resource"]
        if not isinstance(enc_res.get("id"), str) or not enc_res["id"].strip():
            enc_res["id"] = "enc-repaired-001"
            fixes.append("Encounter.id restored -> 'enc-repaired-001'")
        canonical_enc_ref = f"Encounter/{enc_res['id']}"

    defined_refs: set[str] = set()
    for idx, entry in enumerate(entries):
        res = entry.get("resource")
        if not isinstance(res, dict):
            continue
        r_type = res.get("resourceType")
        if not isinstance(r_type, str) or not r_type.strip():
            r_type = "Observation"
            res["resourceType"] = r_type
            fixes.append(f"Bundle.entry[{idx}].resource.resourceType -> 'Observation'")
        r_id = res.get("id")
        if not isinstance(r_id, str) or not r_id.strip():
            r_id = f"{r_type.lower()}-repaired-{idx + 1}"
            res["id"] = r_id
            fixes.append(f"Bundle.entry[{idx}].resource.id -> '{r_id}'")
        defined_refs.add(f"{r_type}/{r_id}")

        full_url = entry.get("fullUrl")
        if not isinstance(full_url, str) or not full_url.startswith(
            ("https://", "http://", "urn:uuid:")
        ):
            entry["fullUrl"] = f"{BASE_FHIR_URN}/{r_type}/{r_id}"
            fixes.append(f"Bundle.entry[{idx}].fullUrl normalized")

        if r_type == "Observation":
            if res.get("status") not in _VALID_OBS_STATUS:
                fixes.append(f"Observation/{r_id}.status -> 'final'")
                res["status"] = "final"
            if not _is_snomed_survey_obs(res):
                code_obj = res.get("code") if isinstance(res.get("code"), dict) else {}
                codings = code_obj.get("coding")
                if not isinstance(codings, list) or not codings or not isinstance(codings[0], dict):
                    codings = [{"system": LOINC_SYSTEM, "code": "8867-4", "display": "Heart rate"}]
                    fixes.append(f"Observation/{r_id}.code.coding[0] restored LOINC coding")
                else:
                    if codings[0].get("system") != LOINC_SYSTEM:
                        fixes.append(
                            f"Observation/{r_id}.code.coding[0].system -> '{LOINC_SYSTEM}'"
                        )
                        codings[0]["system"] = LOINC_SYSTEM
                    if not isinstance(codings[0].get("code"), str) or not codings[0]["code"].strip():
                        codings[0]["code"] = "8867-4"
                        fixes.append(f"Observation/{r_id}.code.coding[0].code -> '8867-4'")
                code_obj["coding"] = codings
                res["code"] = code_obj
            if not isinstance(res.get("effectiveDateTime"), str) or not res["effectiveDateTime"].strip():
                res["effectiveDateTime"] = now_iso
                fixes.append(f"Observation/{r_id}.effectiveDateTime populated")
            if not isinstance(res.get("subject"), dict) or not res["subject"].get("reference"):
                res["subject"] = {"reference": canonical_pat_ref}
                fixes.append(f"Observation/{r_id}.subject.reference -> '{canonical_pat_ref}'")

        if r_type == "MedicationRequest":
            if res.get("status") not in _VALID_MEDREQ_STATUS:
                fixes.append(f"MedicationRequest/{r_id}.status -> 'active'")
                res["status"] = "active"
            if res.get("intent") not in _VALID_MEDREQ_INTENT:
                fixes.append(f"MedicationRequest/{r_id}.intent -> 'order'")
                res["intent"] = "order"
            med_concept = (
                res.get("medicationCodeableConcept")
                if isinstance(res.get("medicationCodeableConcept"), dict)
                else {}
            )
            med_codings = med_concept.get("coding")
            if not isinstance(med_codings, list) or not med_codings or not isinstance(med_codings[0], dict):
                med_codings = [{"system": RXNORM_SYSTEM, "code": "161", "display": "Acetaminophen"}]
                fixes.append(f"MedicationRequest/{r_id} restored RxNorm coding")
            elif med_codings[0].get("system") != RXNORM_SYSTEM:
                med_codings[0]["system"] = RXNORM_SYSTEM
                fixes.append(
                    f"MedicationRequest/{r_id}.medicationCodeableConcept.coding[0].system -> '{RXNORM_SYSTEM}'"
                )
            med_concept["coding"] = med_codings
            res["medicationCodeableConcept"] = med_concept
            if not isinstance(res.get("subject"), dict) or not res["subject"].get("reference"):
                res["subject"] = {"reference": canonical_pat_ref}
                fixes.append(f"MedicationRequest/{r_id}.subject.reference -> '{canonical_pat_ref}'")

    # Repair internal references
    for entry in entries:
        res = entry.get("resource")
        if not isinstance(res, dict):
            continue
        r_label = f"{res.get('resourceType')}/{res.get('id')}"
        for field in ("subject", "patient"):
            ref_obj = res.get(field)
            if isinstance(ref_obj, dict) and isinstance(ref_obj.get("reference"), str):
                if ref_obj["reference"] not in defined_refs:
                    fixes.append(
                        f"{r_label}.{field}.reference: '{ref_obj['reference']}' -> '{canonical_pat_ref}'"
                    )
                    ref_obj["reference"] = canonical_pat_ref
        enc_obj = res.get("encounter")
        if isinstance(enc_obj, dict) and isinstance(enc_obj.get("reference"), str):
            if enc_obj["reference"] not in defined_refs:
                if canonical_enc_ref:
                    fixes.append(
                        f"{r_label}.encounter.reference: '{enc_obj['reference']}' -> '{canonical_enc_ref}'"
                    )
                    enc_obj["reference"] = canonical_enc_ref
                else:
                    del res["encounter"]
                    fixes.append(f"{r_label}.encounter removed unresolvable reference")

    repaired["entry"] = entries
    return repaired, fixes


def validate_fhir_r4_bundle_strict(
    bundle_input: dict[str, Any], *, auto_repair: bool = False
) -> FhirValidateResponse:
    """Strict HL7 FHIR R4 structural, LOINC/RxNorm coding & referential integrity validator."""
    issues: list[FhirDiagnosticIssueModel] = []
    resource_counts: dict[str, int] = {}

    def add_issue(
        severity: str, code: str, fhir_path: str, message: str, suggested_fix: str
    ) -> None:
        issues.append(
            FhirDiagnosticIssueModel(
                severity=severity,  # type: ignore[arg-type]
                code=code,
                fhir_path=fhir_path,
                message=message,
                suggested_fix=suggested_fix,
            )
        )

    if bundle_input.get("resourceType") != "Bundle":
        add_issue(
            "error",
            "invalid-resource-type",
            "Bundle.resourceType",
            f"Root resourceType must be 'Bundle', found '{bundle_input.get('resourceType')}'.",
            "Set root resourceType to 'Bundle'.",
        )

    if not isinstance(bundle_input.get("id"), str) or not bundle_input["id"].strip():
        add_issue(
            "error",
            "missing-bundle-id",
            "Bundle.id",
            "Bundle.id must be a non-empty string.",
            "Assign a canonical Bundle.id.",
        )

    if bundle_input.get("type") not in _VALID_BUNDLE_TYPES:
        add_issue(
            "error",
            "invalid-bundle-type",
            "Bundle.type",
            f"Invalid Bundle.type '{bundle_input.get('type')}'.",
            "Set Bundle.type to 'collection'.",
        )

    if not isinstance(bundle_input.get("timestamp"), str) or not bundle_input["timestamp"].strip():
        add_issue(
            "warning",
            "missing-timestamp",
            "Bundle.timestamp",
            "Bundle.timestamp is recommended for clinical provenance.",
            "Populate Bundle.timestamp with UTC ISO-8601 instant.",
        )

    meta = bundle_input.get("meta")
    profiles = meta.get("profile") if isinstance(meta, dict) else None
    if not isinstance(profiles, list) or "http://hl7.org/fhir/StructureDefinition/Bundle" not in profiles:
        add_issue(
            "warning",
            "missing-profile",
            "Bundle.meta.profile",
            "Missing canonical HL7 FHIR R4 Bundle StructureDefinition profile URL.",
            "Include 'http://hl7.org/fhir/StructureDefinition/Bundle' in Bundle.meta.profile.",
        )

    entries = bundle_input.get("entry")
    if not isinstance(entries, list) or len(entries) == 0:
        add_issue(
            "error",
            "empty-entries",
            "Bundle.entry",
            "Bundle.entry must be a non-empty list of FHIR resources.",
            "Add at least one Patient resource entry.",
        )
        entries = []

    defined_refs: set[str] = set()
    for idx, entry in enumerate(entries):
        base_path = f"Bundle.entry[{idx}]"
        if not isinstance(entry, dict):
            add_issue(
                "error",
                "invalid-entry",
                base_path,
                "Bundle entry must be a JSON object.",
                "Provide a valid { fullUrl, resource } object.",
            )
            continue

        full_url = entry.get("fullUrl")
        if not isinstance(full_url, str) or not full_url.startswith(
            ("https://", "http://", "urn:uuid:")
        ):
            add_issue(
                "warning",
                "invalid-full-url",
                f"{base_path}.fullUrl",
                f"Entry fullUrl '{full_url}' should be an absolute URI or urn:uuid.",
                "Normalize fullUrl to https://medcore-ehr.local/fhir/{resourceType}/{id}.",
            )

        res = entry.get("resource")
        if not isinstance(res, dict):
            add_issue(
                "error",
                "missing-resource",
                f"{base_path}.resource",
                "Bundle entry missing resource object.",
                "Include a valid FHIR R4 resource object.",
            )
            continue

        r_type = res.get("resourceType") if isinstance(res.get("resourceType"), str) else ""
        r_id = res.get("id") if isinstance(res.get("id"), str) else ""

        if not r_type.strip():
            add_issue(
                "error",
                "missing-resource-type",
                f"{base_path}.resource.resourceType",
                "Resource missing required resourceType.",
                "Set a valid FHIR R4 resourceType.",
            )
        else:
            resource_counts[r_type] = resource_counts.get(r_type, 0) + 1

        if not r_id.strip():
            add_issue(
                "error",
                "missing-resource-id",
                f"{base_path}.resource.id",
                f"{r_type or 'Resource'} missing required non-empty 'id'.",
                "Assign a non-empty logical resource id.",
            )
        elif r_type.strip():
            defined_refs.add(f"{r_type}/{r_id}")

    if entries and not resource_counts.get("Patient"):
        add_issue(
            "error",
            "missing-patient-resource",
            "Bundle.entry.resource.ofType(Patient)",
            "Clinical Bundle must contain at least one Patient resource.",
            "Include a FHIR R4 Patient resource.",
        )

    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict) or not isinstance(entry.get("resource"), dict):
            continue
        res = entry["resource"]
        r_type = res.get("resourceType") if isinstance(res.get("resourceType"), str) else ""
        r_path = f"Bundle.entry[{idx}].resource"

        if r_type == "Patient":
            if res.get("gender") not in _VALID_GENDERS:
                add_issue(
                    "warning",
                    "invalid-patient-gender",
                    f"{r_path}.gender",
                    f"Patient.gender '{res.get('gender')}' should be male | female | other | unknown.",
                    "Normalize Patient.gender.",
                )

        elif r_type == "Observation":
            if res.get("status") not in _VALID_OBS_STATUS:
                add_issue(
                    "error",
                    "invalid-observation-status",
                    f"{r_path}.status",
                    f"Invalid Observation.status '{res.get('status')}'.",
                    "Set Observation.status to 'final'.",
                )
            c0 = _coding0(res.get("code"))
            if c0 is None:
                add_issue(
                    "error",
                    "missing-observation-coding",
                    f"{r_path}.code.coding[0]",
                    "Observation.code.coding[0] is required.",
                    "Provide a LOINC coding object.",
                )
            else:
                if not _is_snomed_survey_obs(res) and c0.get("system") != LOINC_SYSTEM:
                    add_issue(
                        "error",
                        "invalid-loinc-system",
                        f"{r_path}.code.coding[0].system",
                        f"Observation.code.coding[0].system must be '{LOINC_SYSTEM}', found '{c0.get('system')}'.",
                        f"Set system to '{LOINC_SYSTEM}'.",
                    )
                if not isinstance(c0.get("code"), str) or not c0["code"].strip():
                    add_issue(
                        "error",
                        "missing-loinc-code",
                        f"{r_path}.code.coding[0].code",
                        "Observation.code.coding[0].code must be non-empty.",
                        "Assign a valid LOINC code.",
                    )
            if not isinstance(res.get("effectiveDateTime"), str) or not res["effectiveDateTime"].strip():
                add_issue(
                    "warning",
                    "missing-effective-datetime",
                    f"{r_path}.effectiveDateTime",
                    "Observation.effectiveDateTime is missing.",
                    "Populate effectiveDateTime with UTC ISO-8601 timestamp.",
                )
            subj = res.get("subject")
            if not isinstance(subj, dict) or not isinstance(subj.get("reference"), str) or not subj["reference"].strip():
                add_issue(
                    "error",
                    "missing-subject-reference",
                    f"{r_path}.subject.reference",
                    "Observation.subject.reference is required.",
                    "Link subject.reference to Patient/{id}.",
                )

        elif r_type == "MedicationRequest":
            if res.get("status") not in _VALID_MEDREQ_STATUS:
                add_issue(
                    "error",
                    "invalid-medication-request-status",
                    f"{r_path}.status",
                    f"Invalid MedicationRequest.status '{res.get('status')}'.",
                    "Set MedicationRequest.status to 'active'.",
                )
            if res.get("intent") not in _VALID_MEDREQ_INTENT:
                add_issue(
                    "error",
                    "invalid-medication-request-intent",
                    f"{r_path}.intent",
                    f"Invalid MedicationRequest.intent '{res.get('intent')}'.",
                    "Set MedicationRequest.intent to 'order'.",
                )
            mc0 = _coding0(res.get("medicationCodeableConcept"))
            if mc0 is None or mc0.get("system") != RXNORM_SYSTEM:
                add_issue(
                    "error",
                    "invalid-rxnorm-system",
                    f"{r_path}.medicationCodeableConcept.coding[0].system",
                    f"MedicationRequest coding system must be '{RXNORM_SYSTEM}', found '{mc0.get('system') if mc0 else None}'.",
                    f"Set system to '{RXNORM_SYSTEM}'.",
                )

        # Referential integrity
        for field in ("subject", "patient", "encounter"):
            ref_obj = res.get(field)
            if isinstance(ref_obj, dict) and isinstance(ref_obj.get("reference"), str) and ref_obj["reference"].strip():
                if ref_obj["reference"] not in defined_refs:
                    add_issue(
                        "error",
                        "broken-reference",
                        f"{r_path}.{field}.reference",
                        f"Broken reference '{ref_obj['reference']}' does not resolve in Bundle.",
                        f"Update {field}.reference to a valid in-bundle resource.",
                    )

    error_count = sum(1 for i in issues if i.severity == "error")
    warning_count = sum(1 for i in issues if i.severity == "warning")

    repaired_bundle: dict[str, Any] | None = None
    applied_fixes: list[str] = []
    if auto_repair and (error_count > 0 or warning_count > 0):
        repaired_bundle, applied_fixes = _repair_fhir_bundle_dict(bundle_input)

    return FhirValidateResponse(
        valid=error_count == 0,
        error_count=error_count,
        warning_count=warning_count,
        checked_resource_count=len(entries),
        resource_counts=resource_counts,
        issues=issues,
        repaired_bundle=repaired_bundle,
        applied_fixes=applied_fixes,
    )
