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
