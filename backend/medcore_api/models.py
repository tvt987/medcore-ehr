from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

BiologicalSex = Literal["male", "female"]
ConsciousnessLevel = Literal["A", "C", "V", "P", "U"]
SpO2Scale = Literal[1, 2]
RhythmPreset = Literal[
    "normal_sinus",
    "sinus_tachycardia",
    "atrial_fibrillation",
    "st_elevation",
]
News2RiskLevel = Literal["low", "low_medium", "medium", "high"]
AllergySeverity = Literal["mild", "moderate", "severe_anaphylaxis"]
RouteType = Literal["PO", "IV", "SL", "SC"]
InteractionSeverity = Literal["major", "moderate", "minor"]
HighestSafetySeverity = Literal["critical", "major", "moderate", "minor", "clear"]


class VitalSignsInput(BaseModel):
    respiration_rate: float = Field(..., ge=4, le=60, description="Breaths per minute")
    spo2: float = Field(..., ge=50, le=100, description="Arterial SpO2 percentage")
    spo2_scale: SpO2Scale = Field(1, description="1 = standard, 2 = hypercapnic COPD")
    supplemental_o2: bool = Field(False, description="True if receiving supplemental oxygen")
    systolic_bp: float = Field(..., ge=40, le=280, description="Systolic BP in mmHg")
    diastolic_bp: float = Field(..., ge=20, le=180, description="Diastolic BP in mmHg")
    heart_rate: float = Field(..., ge=20, le=250, description="Heart rate in bpm")
    etco2_mmhg: float = Field(38.0, ge=10, le=80, description="End-Tidal CO2 in mmHg")
    consciousness: ConsciousnessLevel = Field("A", description="ACVPU score")
    temperature_c: float = Field(..., ge=30.0, le=43.0, description="Body temperature in Celsius")


class News2Breakdown(BaseModel):
    respiration_rate: int
    spo2: int
    supplemental_o2: int
    systolic_bp: int
    heart_rate: int
    consciousness: int
    temperature_c: int


class News2Assessment(BaseModel):
    total_score: int = Field(..., ge=0, le=20)
    breakdown: News2Breakdown
    has_single_red_score: bool
    red_score_parameters: list[str]
    risk_level: News2RiskLevel
    risk_label: str
    monitoring_frequency: str
    clinical_response: str
    mean_arterial_pressure: int


class RenalFunctionAssessment(BaseModel):
    creatinine_clearance_ml_min: float
    ckd_stage: str
    is_renally_impaired: bool
    is_severe_impairment: bool


class AllergyRecordModel(BaseModel):
    id: str = Field(..., min_length=1)
    substance: str = Field(..., min_length=1)
    allergen_class: str = Field(..., min_length=1)
    reaction: str = Field(default="Documented drug hypersensitivity")
    severity: AllergySeverity = Field(default="severe_anaphylaxis")
    recorded_date: str = Field(default="2026-11-27")
    snomed_code: str = Field(default="419199007")


class ActiveMedicationOrderModel(BaseModel):
    order_id: str
    drug_id: str
    generic_name: str
    rxnorm_code: str
    dose_mg: float = Field(..., gt=0)
    doses_per_day: int = Field(..., ge=1, le=24)
    route: RouteType
    frequency_label: str
    prescriber: str = "Dr. Truong Van Tinh, MD"
    ordered_at: str = "2026-11-27T08:00:00Z"
    override_reason: str | None = None


class PatientRecordModel(BaseModel):
    id: str
    mrn: str
    full_name: str
    birth_date: str
    age_years: int = Field(..., ge=1, le=139)
    sex: BiologicalSex
    weight_kg: float = Field(..., gt=0)
    height_cm: float = Field(170.0, gt=0)
    serum_creatinine_mg_dl: float = Field(..., gt=0)
    ward: str
    bed: str
    encounter_id: str
    admission_date: str
    attending_physician: str
    primary_diagnosis: str
    icd10_code: str
    code_status: Literal["Full Code", "DNR / DNI"] = "Full Code"
    rhythm_preset: RhythmPreset = "normal_sinus"
    vitals: VitalSignsInput
    allergies: list[AllergyRecordModel] = Field(default_factory=list)
    medications: list[ActiveMedicationOrderModel] = Field(default_factory=list)


class PatientAdmissionRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    age_years: int = Field(..., ge=1, le=139)
    sex: BiologicalSex
    weight_kg: float = Field(..., gt=0, le=350)
    height_cm: float = Field(170.0, gt=30, le=260)
    serum_creatinine_mg_dl: float = Field(..., gt=0, le=25)
    ward: str | None = None
    bed: str | None = None
    primary_diagnosis: str = "Acute Inpatient Medical Admission"
    icd10_code: str = "R69"
    attending_physician: str = "Dr. Truong Van Tinh, MD"
    code_status: Literal["Full Code", "DNR / DNI"] = "Full Code"
    rhythm_preset: RhythmPreset | None = None
    vitals: VitalSignsInput
    allergies: list[AllergyRecordModel] = Field(default_factory=list)
    medications: list[ActiveMedicationOrderModel] = Field(default_factory=list)


class InlinePatientContext(BaseModel):
    age_years: int = Field(..., ge=1, le=139)
    sex: BiologicalSex
    weight_kg: float = Field(..., gt=0)
    serum_creatinine_mg_dl: float = Field(..., gt=0)
    allergies: list[AllergyRecordModel] = Field(default_factory=list)
    medications: list[ActiveMedicationOrderModel] = Field(default_factory=list)


class CdsCheckOrderRequest(BaseModel):
    patient_id: str | None = Field(
        default=None,
        description="Existing ward patient ID; omit if supplying inline patient_context",
    )
    patient_context: InlinePatientContext | None = None
    drug_id: str = Field(..., min_length=1)
    single_dose_mg: float | None = Field(default=None, gt=0)
    doses_per_day: int | None = Field(default=None, ge=1, le=24)


class DrugInteractionAlertModel(BaseModel):
    rule_id: str
    severity: InteractionSeverity
    offending_drug_id: str
    offending_drug_name: str
    interacting_with_drug_id: str
    interacting_with_drug_name: str
    clinical_effect: str
    mechanism: str
    recommendation: str
    safer_alternative: str


class AllergyAlertModel(BaseModel):
    allergy_id: str
    allergen_substance: str
    candidate_drug_id: str
    candidate_drug_name: str
    match_type: Literal["direct_class", "cross_reactivity"]
    severity: Literal["critical", "moderate"]
    reaction_risk: str
    clinical_guidance: str


class RenalDoseAlertModel(BaseModel):
    drug_id: str
    drug_name: str
    severity: Literal["contraindicated", "dose_adjust"]
    patient_crcl: float
    threshold_crcl: float
    guidance: str


class WeightBasedDoseCheckModel(BaseModel):
    drug_id: str
    drug_name: str
    patient_weight_kg: float
    single_dose_mg: float
    doses_per_day: int
    total_daily_dose_mg: float
    single_dose_mg_per_kg: float
    daily_dose_mg_per_kg: float
    status: Literal[
        "subtherapeutic", "therapeutic", "supratherapeutic", "exceeds_max_daily"
    ]
    max_daily_dose_mg: float
    message: str


class SafeSubstituteModel(BaseModel):
    target_drug_id: str
    target_drug_name: str
    rxnorm_code: str
    route: RouteType
    single_dose_mg: float
    doses_per_day: int
    frequency_label: str
    trigger_type: Literal["allergy", "ddi", "renal"]
    rationale: str
    verified_severity: HighestSafetySeverity
    has_blocking_alert: bool


class CdsSafetyReportResponse(BaseModel):
    candidate_drug_id: str
    candidate_drug_name: str
    rxnorm_code: str
    has_blocking_alert: bool
    highest_severity: HighestSafetySeverity
    drug_interactions: list[DrugInteractionAlertModel]
    allergy_alerts: list[AllergyAlertModel]
    renal_alert: RenalDoseAlertModel | None
    weight_dose_check: WeightBasedDoseCheckModel
    renal_function: RenalFunctionAssessment
    safe_substitute: SafeSubstituteModel | None = None


class HealthResponse(BaseModel):
    status: Literal["healthy"]
    service: str
    version: str
    fhir_version: str
    formulary_drug_count: int
    active_inpatient_count: int
    timestamp: str


class FhirBundleResponse(BaseModel):
    resourceType: Literal["Bundle"] = "Bundle"
    id: str
    meta: dict[str, Any]
    type: Literal["collection", "searchset"]
    timestamp: str
    total: int | None = None
    entry: list[dict[str, Any]]


# ---------------------------------------------------------------------------
# v3.0 Sepsis-3 Early-Warning & Hour-1 Bundle Models
# ---------------------------------------------------------------------------

VasopressorTier = Literal[
    "none",
    "dopamine_low_or_dobutamine",
    "dopamine_mid_or_epi_norepi_low",
    "dopamine_high_or_epi_norepi_high",
]

SepsisMortalityTier = Literal["low", "moderate", "high", "critical", "extreme"]


class SepsisAssessmentRequest(BaseModel):
    respiration_rate: float = Field(..., ge=4, le=60, description="Breaths per minute")
    systolic_bp: float = Field(..., ge=40, le=280, description="Systolic BP in mmHg")
    diastolic_bp: float = Field(70.0, ge=20, le=180, description="Diastolic BP in mmHg")
    map_mmhg: float | None = Field(
        default=None, ge=25, le=200, description="Optional direct MAP override in mmHg"
    )
    gcs: int = Field(15, ge=3, le=15, description="Glasgow Coma Scale (3-15)")
    pao2_fio2_ratio: float = Field(
        420.0, ge=20, le=700, description="PaO2/FiO2 oxygenation ratio (mmHg)"
    )
    on_respiratory_support: bool = Field(
        True, description="True if receiving mechanical/non-invasive respiratory support"
    )
    platelets_k_ul: float = Field(
        220.0, ge=1, le=1500, description="Platelet count (x10^3/uL)"
    )
    bilirubin_mg_dl: float = Field(
        0.8, ge=0.1, le=40.0, description="Total bilirubin (mg/dL)"
    )
    vasopressor: VasopressorTier = Field(
        "none", description="Cardiovascular vasopressor requirement tier"
    )
    creatinine_mg_dl: float = Field(
        0.9, ge=0.1, le=25.0, description="Serum creatinine (mg/dL)"
    )
    urine_output_ml_day: float | None = Field(
        default=None, ge=0, le=10000, description="Optional 24h urine output (mL/day)"
    )
    serum_lactate_mmol_l: float = Field(
        1.2, ge=0.1, le=30.0, description="Serum lactate (mmol/L)"
    )
    weight_kg: float = Field(70.0, gt=0, le=350, description="Weight in kg for 30 mL/kg bolus")
    baseline_sofa: int = Field(0, ge=0, le=24, description="Pre-illness baseline SOFA score")
    completed_bundle_steps: list[str] = Field(
        default_factory=list,
        description="IDs of completed SSC Hour-1 Bundle steps",
    )


class QsofaCriteriaModel(BaseModel):
    tachypnea_rr_ge_22: bool
    hypotension_sbp_le_100: bool
    altered_mentation_gcs_lt_15: bool


class SofaBreakdownModel(BaseModel):
    respiration: int = Field(..., ge=0, le=4)
    coagulation: int = Field(..., ge=0, le=4)
    liver: int = Field(..., ge=0, le=4)
    cardiovascular: int = Field(..., ge=0, le=4)
    cns: int = Field(..., ge=0, le=4)
    renal: int = Field(..., ge=0, le=4)


class Hour1BundleStepModel(BaseModel):
    id: str
    order: int
    title: str
    detail: str
    required_now: bool
    completed: bool


class SepsisAssessmentResponse(BaseModel):
    qsofa_score: int = Field(..., ge=0, le=3)
    qsofa_criteria: QsofaCriteriaModel
    qsofa_positive: bool
    sofa_total: int = Field(..., ge=0, le=24)
    baseline_sofa: int = Field(..., ge=0, le=24)
    sofa_delta: int = Field(..., ge=0, le=24)
    sofa_breakdown: SofaBreakdownModel
    map_mmhg: int
    sepsis_alert: bool
    septic_shock_alert: bool
    mortality_risk_tier: SepsisMortalityTier
    estimated_mortality_range: str
    crystalloid_bolus_ml: int
    hour1_bundle_required: bool
    hour1_bundle_steps: list[Hour1BundleStepModel]
    bundle_compliance_percent: int = Field(..., ge=0, le=100)
    clinical_summary: str


# ---------------------------------------------------------------------------
# v3.0 Strict HL7 FHIR R4 Validator & Auto-Repair Models
# ---------------------------------------------------------------------------


class FhirDiagnosticIssueModel(BaseModel):
    severity: Literal["error", "warning"]
    code: str
    fhir_path: str
    message: str
    suggested_fix: str


class FhirValidateResponse(BaseModel):
    valid: bool
    error_count: int
    warning_count: int
    checked_resource_count: int
    resource_counts: dict[str, int]
    issues: list[FhirDiagnosticIssueModel]
    repaired_bundle: dict[str, Any] | None = None
    applied_fixes: list[str] = Field(default_factory=list)
