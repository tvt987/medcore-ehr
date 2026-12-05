from __future__ import annotations

import json
import logging
from pathlib import Path

from fastapi.testclient import TestClient

from medcore_api.clinical import calculate_cockcroft_gault_crcl
from medcore_api.main import app, audit_logger

GOLDEN_PATH = Path(__file__).resolve().parents[2] / "tests" / "golden_vectors.json"
GOLDEN = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))

client = TestClient(app)


def test_golden_news2_7_parameter_scoring_and_risk_tiers() -> None:
    for vec in GOLDEN["news2_vectors"]:
        res = client.post("/api/v1/triage/news2", json=vec["vitals"])
        assert res.status_code == 200, vec["id"]
        data = res.json()
        exp = vec["expected"]
        assert data["total_score"] == exp["total_score"], vec["id"]
        assert data["risk_level"] == exp["risk_level"], vec["id"]
        assert data["has_single_red_score"] is exp["has_single_red_score"], vec["id"]
        assert data["mean_arterial_pressure"] == exp["mean_arterial_pressure"], vec["id"]
        assert data["breakdown"] == exp["breakdown"], vec["id"]


def test_golden_cockcroft_gault_crcl_and_metformin_hard_block() -> None:
    for vec in GOLDEN["cockcroft_gault_vectors"]:
        inp = vec["input"]
        exp = vec["expected"]

        renal = calculate_cockcroft_gault_crcl(
            age_years=inp["age_years"],
            weight_kg=inp["weight_kg"],
            serum_creatinine_mg_dl=inp["serum_creatinine_mg_dl"],
            sex=inp["sex"],
        )
        assert renal.creatinine_clearance_ml_min == exp["creatinine_clearance_ml_min"], vec["id"]
        assert renal.is_renally_impaired is exp["is_renally_impaired"], vec["id"]
        assert renal.is_severe_impairment is exp["is_severe_impairment"], vec["id"]

        res = client.post(
            "/api/v1/cds/check-order",
            json={
                "patient_context": {
                    **inp,
                    "allergies": [],
                    "medications": [],
                },
                "drug_id": "metformin",
            },
        )
        assert res.status_code == 200, vec["id"]
        body = res.json()
        assert body["has_blocking_alert"] is exp["metformin_blocked"], vec["id"]
        actual_renal_sev = body["renal_alert"]["severity"] if body["renal_alert"] else None
        assert actual_renal_sev == exp["renal_alert_severity"], vec["id"]
        actual_sub_id = (
            body["safe_substitute"]["target_drug_id"] if body["safe_substitute"] else None
        )
        assert actual_sub_id == exp["safe_substitute_id"], vec["id"]


def test_golden_cpoe_ddi_and_allergy_safety_blocks() -> None:
    for vec in GOLDEN["cpoe_safety_vectors"]:
        exp = vec["expected"]
        res = client.post(
            "/api/v1/cds/check-order",
            json={
                "patient_context": vec["patient_context"],
                "drug_id": vec["candidate_drug_id"],
            },
        )
        assert res.status_code == 200, vec["id"]
        body = res.json()
        assert body["has_blocking_alert"] is exp["has_blocking_alert"], vec["id"]
        assert body["highest_severity"] == exp["highest_severity"], vec["id"]

        if exp["ddi_rule_id"]:
            assert any(
                d["rule_id"] == exp["ddi_rule_id"] for d in body["drug_interactions"]
            ), vec["id"]
        if exp["allergy_match_type"]:
            assert body["allergy_alerts"][0]["match_type"] == exp["allergy_match_type"], vec["id"]

        actual_sub = (
            body["safe_substitute"]["target_drug_id"] if body["safe_substitute"] else None
        )
        assert actual_sub == exp["safe_substitute_id"], vec["id"]


def test_golden_fhir_r4_bundle_and_operation_outcome() -> None:
    inv = GOLDEN["fhir_r4_invariants"]
    res = client.get(f"/fhir/Patient/{inv['patient_id']}/$everything")
    assert res.status_code == 200
    bundle = res.json()
    assert bundle["resourceType"] == inv["bundle_resource_type"]
    assert bundle["type"] == inv["bundle_type"]
    assert inv["bundle_profile"] in bundle["meta"]["profile"]

    serialized = json.dumps(bundle)
    for code in inv["required_loinc_and_snomed_codes"]:
        assert f'"{code}"' in serialized

    # Verify canonical OperationOutcome on invalid Bundle via /fhir/$validate and 404 lookup
    bad_validate = client.post("/fhir/$validate", json=inv["invalid_bundle_payload"])
    assert bad_validate.status_code == 422
    oo = bad_validate.json()
    assert oo["resourceType"] == inv["expected_operation_outcome"]["resourceType"]
    err_issues = [i for i in oo["issue"] if i["severity"] == "error"]
    assert len(err_issues) >= inv["expected_operation_outcome"]["min_error_issues"]

    not_found = client.get("/fhir/Patient/pat-missing-golden/$everything")
    assert not_found.status_code == 404
    assert not_found.json()["resourceType"] == "OperationOutcome"


def test_golden_zero_phi_audit_logging_never_persists_phi() -> None:
    z = GOLDEN["zero_phi_audit_invariants"]
    captured_records: list[str] = []

    class CaptureHandler(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            captured_records.append(self.format(record))

    handler = CaptureHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    audit_logger.addHandler(handler)
    try:
        admit_res = client.post(
            "/fhir/Patient",
            json={
                "full_name": z["sample_phi_input"]["full_name"],
                "age_years": 68,
                "sex": "female",
                "weight_kg": 64.0,
                "serum_creatinine_mg_dl": 1.9,
                "primary_diagnosis": f"STEMI ({z['sample_phi_input']['mrn']} / {z['sample_phi_input']['ssn']})",
                "icd10_code": "I21.09",
                "vitals": {
                    "respiration_rate": 24,
                    "spo2": 91,
                    "spo2_scale": 1,
                    "supplemental_o2": True,
                    "systolic_bp": 90,
                    "diastolic_bp": 58,
                    "heart_rate": 122,
                    "etco2_mmhg": 36,
                    "consciousness": "A",
                    "temperature_c": 36.8,
                },
            },
        )
        assert admit_res.status_code == 201
        client.get("/fhir/Patient/pat-elena-vance/$everything")
    finally:
        audit_logger.removeHandler(handler)

    assert len(captured_records) >= 2
    for raw_line in captured_records:
        parsed = json.loads(raw_line)
        assert parsed["phi_logged"] is z["expected_phi_logged"]
        for token in z["forbidden_plaintext_tokens"]:
            assert token not in raw_line
