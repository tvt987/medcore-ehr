from __future__ import annotations

import copy

from fastapi.testclient import TestClient

from medcore_api.main import app

client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. POST /api/v1/clinical/sepsis-assess (qSOFA, SOFA 0-24, Hour-1 Bundle)
# ---------------------------------------------------------------------------


def test_sepsis_healthy_baseline_returns_zero_scores_and_low_risk() -> None:
    res = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={
            "respiration_rate": 16,
            "systolic_bp": 122,
            "diastolic_bp": 76,
            "gcs": 15,
            "pao2_fio2_ratio": 450,
            "on_respiratory_support": False,
            "platelets_k_ul": 250,
            "bilirubin_mg_dl": 0.7,
            "vasopressor": "none",
            "creatinine_mg_dl": 0.85,
            "serum_lactate_mmol_l": 0.9,
            "weight_kg": 80,
            "baseline_sofa": 0,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["qsofa_score"] == 0
    assert data["qsofa_positive"] is False
    assert data["sofa_total"] == 0
    assert data["sofa_delta"] == 0
    assert data["sepsis_alert"] is False
    assert data["septic_shock_alert"] is False
    assert data["mortality_risk_tier"] == "low"
    assert data["crystalloid_bolus_ml"] == 2400
    assert len(data["hour1_bundle_steps"]) == 5
    assert "X-Audit-Request-Id" in res.headers


def test_sepsis_qsofa_exact_clinical_boundaries() -> None:
    just_below = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={"respiration_rate": 21, "systolic_bp": 101, "diastolic_bp": 70, "gcs": 15},
    ).json()
    assert just_below["qsofa_score"] == 0
    assert just_below["qsofa_positive"] is False

    at_threshold = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={"respiration_rate": 22, "systolic_bp": 100, "diastolic_bp": 68, "gcs": 14},
    ).json()
    assert at_threshold["qsofa_score"] == 3
    assert at_threshold["qsofa_positive"] is True
    assert at_threshold["qsofa_criteria"] == {
        "tachypnea_rr_ge_22": True,
        "hypotension_sbp_le_100": True,
        "altered_mentation_gcs_lt_15": True,
    }
    assert at_threshold["sepsis_alert"] is True


def test_sepsis_sofa_six_organ_subsystem_breakdown() -> None:
    res = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={
            "respiration_rate": 24,
            "systolic_bp": 88,
            "diastolic_bp": 52,  # MAP 64 (<70)
            "gcs": 11,  # CNS +2
            "pao2_fio2_ratio": 165,  # Resp +3 (on support)
            "on_respiratory_support": True,
            "platelets_k_ul": 82,  # Coag +2
            "bilirubin_mg_dl": 3.4,  # Liver +2
            "vasopressor": "dopamine_low_or_dobutamine",  # CV +2
            "creatinine_mg_dl": 2.6,  # Renal +2
            "serum_lactate_mmol_l": 3.2,
            "weight_kg": 70,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["sofa_breakdown"] == {
        "respiration": 3,
        "coagulation": 2,
        "liver": 2,
        "cardiovascular": 2,
        "cns": 2,
        "renal": 2,
    }
    assert data["sofa_total"] == 13
    assert data["mortality_risk_tier"] == "critical"
    assert data["sepsis_alert"] is True
    assert data["septic_shock_alert"] is True


def test_sepsis_theoretical_maximum_sofa_24_and_extreme_mortality() -> None:
    res = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={
            "respiration_rate": 32,
            "systolic_bp": 74,
            "diastolic_bp": 42,
            "gcs": 4,
            "pao2_fio2_ratio": 68,
            "on_respiratory_support": True,
            "platelets_k_ul": 12,
            "bilirubin_mg_dl": 14.5,
            "vasopressor": "dopamine_high_or_epi_norepi_high",
            "creatinine_mg_dl": 6.0,
            "urine_output_ml_day": 120,
            "serum_lactate_mmol_l": 8.2,
            "weight_kg": 64,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["qsofa_score"] == 3
    assert data["sofa_total"] == 24
    assert data["mortality_risk_tier"] == "extreme"
    assert data["septic_shock_alert"] is True
    assert data["crystalloid_bolus_ml"] == 1920


def test_sepsis_baseline_sofa_subtraction_controls_delta_alert() -> None:
    base_payload = {
        "respiration_rate": 18,
        "systolic_bp": 118,
        "diastolic_bp": 74,
        "gcs": 15,
        "pao2_fio2_ratio": 250,  # +2
        "on_respiratory_support": False,
        "platelets_k_ul": 125,  # +1 -> SOFA 3
        "bilirubin_mg_dl": 0.9,
        "vasopressor": "none",
        "creatinine_mg_dl": 0.9,
        "serum_lactate_mmol_l": 1.3,
        "weight_kg": 70,
    }
    chronic = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={**base_payload, "baseline_sofa": 2},
    ).json()
    assert chronic["sofa_total"] == 3
    assert chronic["sofa_delta"] == 1
    assert chronic["sepsis_alert"] is False

    acute = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={**base_payload, "baseline_sofa": 1},
    ).json()
    assert acute["sofa_delta"] == 2
    assert acute["sepsis_alert"] is True


def test_sepsis_respiration_caps_at_two_without_respiratory_support_and_urine_output_escalates_renal() -> None:
    res = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={
            "respiration_rate": 18,
            "systolic_bp": 120,
            "diastolic_bp": 76,
            "gcs": 15,
            "pao2_fio2_ratio": 90,
            "on_respiratory_support": False,  # capped at 2
            "platelets_k_ul": 210,
            "bilirubin_mg_dl": 0.8,
            "vasopressor": "none",
            "creatinine_mg_dl": 1.0,  # creatinine alone = 0
            "urine_output_ml_day": 180,  # oliguria/anuria < 200 -> renal = 4
            "serum_lactate_mmol_l": 1.4,
            "weight_kg": 70,
        },
    ).json()
    assert res["sofa_breakdown"]["respiration"] == 2
    assert res["sofa_breakdown"]["renal"] == 4
    assert res["sofa_total"] == 6
    assert res["mortality_risk_tier"] == "high"


def test_sepsis_hour1_bundle_compliance_percentage_and_required_flags() -> None:
    res = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={
            "respiration_rate": 26,
            "systolic_bp": 86,
            "diastolic_bp": 52,
            "gcs": 13,
            "serum_lactate_mmol_l": 4.4,
            "weight_kg": 75,
            "completed_bundle_steps": [
                "measure_lactate",
                "blood_cultures",
                "broad_spectrum_abx",
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["hour1_bundle_required"] is True
    assert data["crystalloid_bolus_ml"] == 2250
    assert data["bundle_compliance_percent"] == 60
    assert all(step["required_now"] is True for step in data["hour1_bundle_steps"])


def test_sepsis_rejects_out_of_range_gcs_with_422() -> None:
    res = client.post(
        "/api/v1/clinical/sepsis-assess",
        json={"respiration_rate": 20, "systolic_bp": 115, "gcs": 2},
    )
    assert res.status_code == 422


# ---------------------------------------------------------------------------
# 2. POST /api/v1/fhir/validate (Strict Schema, LOINC/RxNorm & Auto-Repair)
# ---------------------------------------------------------------------------


def test_fhir_validate_passes_generated_everything_bundle_with_zero_issues() -> None:
    bundle = client.get("/fhir/Patient/pat-elena-vance/$everything").json()
    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is True
    assert data["error_count"] == 0
    assert data["warning_count"] == 0
    assert data["resource_counts"]["Patient"] == 1
    assert data["resource_counts"]["MedicationRequest"] == 3


def test_fhir_validate_catches_invalid_root_resource_type() -> None:
    bundle = client.get("/fhir/Patient/pat-david-okafor/$everything").json()
    bundle["resourceType"] = "ClinicalDocument"
    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is False
    assert any(
        i["fhir_path"] == "Bundle.resourceType" and i["severity"] == "error"
        for i in data["issues"]
    )


def test_fhir_validate_catches_missing_patient_id_at_exact_fhirpath() -> None:
    bundle = client.get("/fhir/Patient/pat-david-okafor/$everything").json()
    bundle["entry"][0]["resource"]["id"] = ""
    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is False
    assert any(
        i["fhir_path"] == "Bundle.entry[0].resource.id"
        and i["code"] == "missing-resource-id"
        for i in data["issues"]
    )


def test_fhir_validate_enforces_observation_loinc_coding_system() -> None:
    bundle = client.get("/fhir/Patient/pat-david-okafor/$everything").json()
    obs_idx = next(
        i
        for i, e in enumerate(bundle["entry"])
        if e["resource"]["resourceType"] == "Observation"
    )
    bundle["entry"][obs_idx]["resource"]["code"]["coding"][0][
        "system"
    ] = "http://invalid-loinc.local"
    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is False
    assert any(
        i["fhir_path"] == f"Bundle.entry[{obs_idx}].resource.code.coding[0].system"
        and i["code"] == "invalid-loinc-system"
        for i in data["issues"]
    )


def test_fhir_validate_enforces_medication_request_status_and_rxnorm_system() -> None:
    bundle = client.get("/fhir/Patient/pat-elena-vance/$everything").json()
    med_idx = next(
        i
        for i, e in enumerate(bundle["entry"])
        if e["resource"]["resourceType"] == "MedicationRequest"
    )
    bundle["entry"][med_idx]["resource"]["status"] = "prescribed_invalid"
    bundle["entry"][med_idx]["resource"]["medicationCodeableConcept"]["coding"][0][
        "system"
    ] = "http://wrong-drug-system.local"

    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is False
    assert any(
        i["fhir_path"] == f"Bundle.entry[{med_idx}].resource.status"
        and i["code"] == "invalid-medication-request-status"
        for i in data["issues"]
    )
    assert any(
        i["fhir_path"]
        == f"Bundle.entry[{med_idx}].resource.medicationCodeableConcept.coding[0].system"
        and i["code"] == "invalid-rxnorm-system"
        for i in data["issues"]
    )


def test_fhir_validate_detects_broken_subject_and_encounter_references() -> None:
    bundle = client.get("/fhir/Patient/pat-elena-vance/$everything").json()
    obs_idx = next(
        i
        for i, e in enumerate(bundle["entry"])
        if e["resource"]["resourceType"] == "Observation"
    )
    bundle["entry"][obs_idx]["resource"]["subject"] = {"reference": "Patient/ghost-404"}
    bundle["entry"][obs_idx]["resource"]["encounter"] = {"reference": "Encounter/missing-999"}

    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is False
    paths = {i["fhir_path"] for i in data["issues"] if i["code"] == "broken-reference"}
    assert f"Bundle.entry[{obs_idx}].resource.subject.reference" in paths
    assert f"Bundle.entry[{obs_idx}].resource.encounter.reference" in paths


def test_fhir_validate_separates_warnings_from_errors() -> None:
    bundle = client.get("/fhir/Patient/pat-david-okafor/$everything").json()
    bundle.pop("timestamp", None)
    bundle["meta"] = {"profile": []}

    res = client.post("/api/v1/fhir/validate", json=bundle)
    assert res.status_code == 200
    data = res.json()
    assert data["valid"] is True
    assert data["error_count"] == 0
    assert data["warning_count"] >= 2
    assert all(i["severity"] == "warning" for i in data["issues"])


def test_fhir_validate_auto_repair_fixes_multi_error_bundle_to_100_percent_valid() -> None:
    raw_bundle = client.get("/fhir/Patient/pat-elena-vance/$everything").json()
    broken = copy.deepcopy(raw_bundle)
    broken["resourceType"] = "BrokenBundle"
    broken["entry"][0]["resource"]["id"] = ""

    obs_idx = next(
        i
        for i, e in enumerate(broken["entry"])
        if e["resource"]["resourceType"] == "Observation"
    )
    broken["entry"][obs_idx]["resource"]["code"]["coding"][0][
        "system"
    ] = "http://not-loinc.invalid"
    broken["entry"][obs_idx]["resource"]["subject"] = {"reference": "Patient/ghost-999"}

    med_idx = next(
        i
        for i, e in enumerate(broken["entry"])
        if e["resource"]["resourceType"] == "MedicationRequest"
    )
    broken["entry"][med_idx]["resource"]["status"] = "invalid_status"

    # First pass with auto_repair=true detects all errors & emits repaired_bundle
    repair_res = client.post(
        "/api/v1/fhir/validate",
        json={"bundle": broken, "auto_repair": True},
    )
    assert repair_res.status_code == 200
    repair_data = repair_res.json()
    assert repair_data["valid"] is False
    assert repair_data["error_count"] >= 5
    assert repair_data["repaired_bundle"] is not None
    assert len(repair_data["applied_fixes"]) >= 5

    # Second pass validates repaired_bundle -> 100% VALID with 0 errors and 0 warnings
    verify_res = client.post(
        "/api/v1/fhir/validate",
        json=repair_data["repaired_bundle"],
    )
    assert verify_res.status_code == 200
    verify_data = verify_res.json()
    assert verify_data["valid"] is True
    assert verify_data["error_count"] == 0
    assert verify_data["warning_count"] == 0
