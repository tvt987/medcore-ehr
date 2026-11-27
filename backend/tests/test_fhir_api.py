from __future__ import annotations

import json

from fastapi.testclient import TestClient

from medcore_api.clinical import calculate_cockcroft_gault_crcl
from medcore_api.main import app

client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. System Health & HIPAA Structured Audit Middleware
# ---------------------------------------------------------------------------


def test_health_endpoint_and_hipaa_audit_headers() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["fhir_version"] == "4.0.1"
    assert body["formulary_drug_count"] >= 24
    assert body["active_inpatient_count"] == 5

    # HIPAA structured audit & security headers
    assert "X-Audit-Request-Id" in res.headers
    assert len(res.headers["X-Audit-Request-Id"]) >= 8
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["Cache-Control"] == "no-store"


def test_hipaa_audit_middleware_preserves_caller_request_id() -> None:
    custom_id = "audit-req-clinical-001"
    res = client.get("/health", headers={"X-Audit-Request-Id": custom_id})
    assert res.status_code == 200
    assert res.headers["X-Audit-Request-Id"] == custom_id


# ---------------------------------------------------------------------------
# 2. RCP NEWS2 Triage Scoring Boundary Tests (0-20 + Scale 1/2)
# ---------------------------------------------------------------------------


def test_news2_healthy_baseline_scores_zero() -> None:
    res = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 16,
            "spo2": 98,
            "spo2_scale": 1,
            "supplemental_o2": False,
            "systolic_bp": 120,
            "diastolic_bp": 78,
            "heart_rate": 72,
            "etco2_mmhg": 38,
            "consciousness": "A",
            "temperature_c": 37.0,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total_score"] == 0
    assert data["risk_level"] == "low"
    assert data["has_single_red_score"] is False
    assert data["mean_arterial_pressure"] == 92


def test_news2_single_parameter_red_score_triggers_low_medium_escalation() -> None:
    res = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 16,
            "spo2": 91,  # Red score 3 on Scale 1
            "spo2_scale": 1,
            "supplemental_o2": False,
            "systolic_bp": 122,
            "diastolic_bp": 76,
            "heart_rate": 80,
            "consciousness": "A",
            "temperature_c": 37.0,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total_score"] == 3
    assert data["has_single_red_score"] is True
    assert data["red_score_parameters"] == ["spo2"]
    assert data["risk_level"] == "low_medium"


def test_news2_medium_escalation_aggregate_five_to_six() -> None:
    res = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 22,  # +2
            "spo2": 91,  # 0 on Scale 2 (88-92)
            "spo2_scale": 2,
            "supplemental_o2": True,  # +2
            "systolic_bp": 138,  # 0
            "diastolic_bp": 82,
            "heart_rate": 108,  # +1
            "consciousness": "A",  # 0
            "temperature_c": 38.4,  # +1
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["breakdown"]["spo2"] == 0
    assert data["total_score"] == 6
    assert data["risk_level"] == "medium"


def test_news2_scale2_penalizes_hyperoxia_on_supplemental_oxygen_only() -> None:
    on_o2 = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 16,
            "spo2": 98,
            "spo2_scale": 2,
            "supplemental_o2": True,
            "systolic_bp": 120,
            "diastolic_bp": 78,
            "heart_rate": 72,
            "consciousness": "A",
            "temperature_c": 37.0,
        },
    ).json()
    room_air = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 16,
            "spo2": 98,
            "spo2_scale": 2,
            "supplemental_o2": False,
            "systolic_bp": 120,
            "diastolic_bp": 78,
            "heart_rate": 72,
            "consciousness": "A",
            "temperature_c": 37.0,
        },
    ).json()
    assert on_o2["breakdown"]["spo2"] == 3
    assert on_o2["total_score"] == 5
    assert room_air["breakdown"]["spo2"] == 0
    assert room_air["total_score"] == 0


def test_news2_reaches_exact_theoretical_maximum_twenty() -> None:
    res = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 30,  # 3
            "spo2": 84,  # 3
            "spo2_scale": 1,
            "supplemental_o2": True,  # 2
            "systolic_bp": 80,  # 3
            "diastolic_bp": 48,
            "heart_rate": 145,  # 3
            "consciousness": "U",  # 3
            "temperature_c": 34.5,  # 3
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total_score"] == 20
    assert data["risk_level"] == "high"
    assert len(data["red_score_parameters"]) == 6


def test_news2_high_hypertensive_crisis_and_bradycardia_boundaries() -> None:
    res = client.post(
        "/api/v1/triage/news2",
        json={
            "respiration_rate": 8,  # 3
            "spo2": 96,  # 0
            "spo2_scale": 1,
            "supplemental_o2": False,  # 0
            "systolic_bp": 225,  # 3
            "diastolic_bp": 120,
            "heart_rate": 38,  # 3
            "consciousness": "A",  # 0
            "temperature_c": 39.2,  # 2
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["total_score"] == 11
    assert data["risk_level"] == "high"
    assert set(data["red_score_parameters"]) == {
        "respiration_rate",
        "systolic_bp",
        "heart_rate",
    }


# ---------------------------------------------------------------------------
# 3. CPOE Drug-Drug Interaction, Allergy Cross-Reactivity & Renal PK
# ---------------------------------------------------------------------------


def test_cds_warfarin_aspirin_major_ddi_and_acetaminophen_safe_substitute() -> None:
    res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-marcus-chen", "drug_id": "aspirin"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_blocking_alert"] is True
    assert data["highest_severity"] == "major"
    assert any(d["rule_id"] == "ddi-warfarin-aspirin" for d in data["drug_interactions"])
    assert data["safe_substitute"] is not None
    assert data["safe_substitute"]["target_drug_id"] == "acetaminophen"
    assert data["safe_substitute"]["rxnorm_code"] == "161"
    assert data["safe_substitute"]["verified_severity"] == "clear"


def test_cds_warfarin_aspirin_symmetric_reverse_detection() -> None:
    res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-elena-vance", "drug_id": "warfarin"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_blocking_alert"] is True
    assert any(d["rule_id"] == "ddi-warfarin-aspirin" for d in data["drug_interactions"])


def test_cds_sildenafil_nitroglycerin_major_ddi_and_ranolazine_substitute() -> None:
    res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-elena-vance", "drug_id": "sildenafil"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_blocking_alert"] is True
    assert any(
        d["rule_id"] == "ddi-sildenafil-nitroglycerin" for d in data["drug_interactions"]
    )
    assert data["safe_substitute"]["target_drug_id"] == "ranolazine"
    assert data["safe_substitute"]["has_blocking_alert"] is False


def test_cds_penicillin_direct_allergy_and_azithromycin_safe_substitute() -> None:
    res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-elena-vance", "drug_id": "amoxicillin"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_blocking_alert"] is True
    assert data["highest_severity"] == "critical"
    assert data["allergy_alerts"][0]["match_type"] == "direct_class"
    assert data["safe_substitute"]["target_drug_id"] == "azithromycin"
    assert data["safe_substitute"]["rxnorm_code"] == "18631"
    assert data["safe_substitute"]["verified_severity"] == "clear"


def test_cds_penicillin_cephalosporin_cross_reactivity_severity_scaling() -> None:
    severe_res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-elena-vance", "drug_id": "cephalexin"},
    ).json()
    moderate_res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-nguyen-minh-tuan", "drug_id": "cephalexin"},
    ).json()

    assert severe_res["allergy_alerts"][0]["match_type"] == "cross_reactivity"
    assert severe_res["allergy_alerts"][0]["severity"] == "critical"
    assert severe_res["has_blocking_alert"] is True

    assert moderate_res["allergy_alerts"][0]["match_type"] == "cross_reactivity"
    assert moderate_res["allergy_alerts"][0]["severity"] == "moderate"
    assert moderate_res["has_blocking_alert"] is False


def test_cds_cockcroft_gault_renal_contraindication_metformin_and_linagliptin_substitute() -> None:
    # Elena Vance: 68F, 64 kg, SCr 1.9 -> CrCl 28.6 mL/min (< 30 contraindicated)
    renal = calculate_cockcroft_gault_crcl(68, 64.0, 1.9, "female")
    assert renal.creatinine_clearance_ml_min == 28.6
    assert renal.is_severe_impairment is True

    res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-elena-vance", "drug_id": "metformin"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_blocking_alert"] is True
    assert data["highest_severity"] == "critical"
    assert data["renal_alert"]["severity"] == "contraindicated"
    assert data["renal_alert"]["patient_crcl"] == 28.6
    assert data["safe_substitute"]["target_drug_id"] == "linagliptin"
    assert data["safe_substitute"]["verified_severity"] == "clear"


def test_cds_clarithromycin_simvastatin_and_warfarin_multi_ddi_recommends_azithromycin() -> None:
    res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-marcus-chen", "drug_id": "clarithromycin"},
    )
    assert res.status_code == 200
    data = res.json()
    rule_ids = {d["rule_id"] for d in data["drug_interactions"]}
    assert "ddi-clarithromycin-simvastatin" in rule_ids
    assert "ddi-warfarin-clarithromycin" in rule_ids
    assert data["safe_substitute"]["target_drug_id"] == "azithromycin"


def test_cds_nsaid_allergy_cross_reactivity_and_sulfa_allergy_checks() -> None:
    nsaid_res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-sofia-lindqvist", "drug_id": "aspirin"},
    ).json()
    assert nsaid_res["has_blocking_alert"] is True
    assert nsaid_res["allergy_alerts"][0]["match_type"] == "cross_reactivity"
    assert nsaid_res["safe_substitute"]["target_drug_id"] == "acetaminophen"

    sulfa_res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-marcus-chen", "drug_id": "tmp_smx"},
    ).json()
    assert sulfa_res["has_blocking_alert"] is True
    assert sulfa_res["allergy_alerts"][0]["match_type"] == "direct_class"
    assert sulfa_res["safe_substitute"]["target_drug_id"] == "doxycycline"


def test_cds_inline_patient_context_and_max_daily_overdose_detection() -> None:
    res = client.post(
        "/api/v1/cds/check-order",
        json={
            "patient_context": {
                "age_years": 45,
                "sex": "male",
                "weight_kg": 75,
                "serum_creatinine_mg_dl": 0.9,
                "allergies": [],
                "medications": [],
            },
            "drug_id": "acetaminophen",
            "single_dose_mg": 1000,
            "doses_per_day": 5,  # 5000 mg/day > 3000 mg/day max
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_blocking_alert"] is True
    assert data["weight_dose_check"]["status"] == "exceeds_max_daily"
    assert data["weight_dose_check"]["total_daily_dose_mg"] == 5000.0


def test_cds_returns_404_for_unknown_drug_or_patient() -> None:
    bad_drug = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-david-okafor", "drug_id": "unknown_rx_xyz"},
    )
    assert bad_drug.status_code == 404

    bad_pat = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": "pat-does-not-exist", "drug_id": "acetaminophen"},
    )
    assert bad_pat.status_code == 404


# ---------------------------------------------------------------------------
# 4. HL7 FHIR R4 Interoperability Endpoints (/fhir/Patient & $everything)
# ---------------------------------------------------------------------------


def test_fhir_get_patients_returns_searchset_sorted_by_news2_acuity() -> None:
    res = client.get("/fhir/Patient")
    assert res.status_code == 200
    assert "application/fhir+json" in res.headers["content-type"]
    bundle = res.json()
    assert bundle["resourceType"] == "Bundle"
    assert bundle["type"] == "searchset"
    assert bundle["total"] == 5

    ordered_names = [entry["resource"]["name"][0]["text"] for entry in bundle["entry"]]
    assert ordered_names == [
        "Elena Vance",
        "Marcus Chen",
        "Nguyen Minh Tuan",
        "Sofia Lindqvist",
        "David Okafor",
    ]


def test_fhir_everything_bundle_schema_loinc_rxnorm_snomed_and_referential_integrity() -> None:
    res = client.get("/fhir/Patient/pat-elena-vance/$everything")
    assert res.status_code == 200
    assert "application/fhir+json" in res.headers["content-type"]
    bundle = res.json()

    assert bundle["resourceType"] == "Bundle"
    assert bundle["type"] == "collection"
    assert "http://hl7.org/fhir/StructureDefinition/Bundle" in bundle["meta"]["profile"]

    defined_refs = {
        f"{e['resource']['resourceType']}/{e['resource']['id']}" for e in bundle["entry"]
    }
    resource_types = [e["resource"]["resourceType"] for e in bundle["entry"]]
    assert resource_types.count("Patient") == 1
    assert resource_types.count("Encounter") == 1
    assert resource_types.count("Observation") == 9  # includes EtCO2 19889-5 + NEWS2
    assert resource_types.count("AllergyIntolerance") == 2
    assert resource_types.count("MedicationRequest") == 3

    # Verify all internal references resolve cleanly
    for entry in bundle["entry"]:
        r = entry["resource"]
        if "subject" in r:
            assert r["subject"]["reference"] in defined_refs
        if "encounter" in r:
            assert r["encounter"]["reference"] in defined_refs
        if "patient" in r:
            assert r["patient"]["reference"] in defined_refs

    serialized = json.dumps(bundle)
    for code in [
        "8867-4",  # HR
        "59408-5",  # SpO2
        "85354-9",  # BP panel
        "8480-6",  # SBP
        "8462-4",  # DBP
        "9279-1",  # RR
        "19889-5",  # EtCO2
        "8310-5",  # Temp
        "2160-0",  # SCr
        "35591-7",  # CrCl
        "1104051000000101",  # SNOMED NEWS2
        "4917",  # Nitroglycerin RxNorm
    ]:
        assert f'"{code}"' in serialized


def test_fhir_everything_returns_404_operation_outcome_for_unknown_patient() -> None:
    res = client.get("/fhir/Patient/pat-unknown-404/$everything")
    assert res.status_code == 404
    body = res.json()
    assert body["resourceType"] == "OperationOutcome"
    assert body["issue"][0]["code"] == "not-found"


def test_fhir_post_patient_admits_inpatient_sorts_ward_and_generates_everything_bundle() -> None:
    admission_payload = {
        "full_name": "Arthur Pendelton",
        "age_years": 71,
        "sex": "male",
        "weight_kg": 76.0,
        "serum_creatinine_mg_dl": 2.2,
        "primary_diagnosis": "Septic Shock Secondary to Bacteremia",
        "icd10_code": "R65.21",
        "vitals": {
            "respiration_rate": 28,
            "spo2": 89,
            "spo2_scale": 1,
            "supplemental_o2": True,
            "systolic_bp": 82,
            "diastolic_bp": 48,
            "heart_rate": 138,
            "etco2_mmhg": 29,
            "consciousness": "C",
            "temperature_c": 39.4,
        },
        "allergies": [
            {
                "id": "alg-pen-ap",
                "substance": "Penicillin",
                "allergen_class": "penicillin",
                "reaction": "Anaphylaxis",
                "severity": "severe_anaphylaxis",
                "snomed_code": "764146007",
            }
        ],
    }

    create_res = client.post("/fhir/Patient", json=admission_payload)
    assert create_res.status_code == 201
    assert "application/fhir+json" in create_res.headers["content-type"]
    bundle = create_res.json()
    assert bundle["resourceType"] == "Bundle"
    assert bundle["type"] == "collection"

    patient_entry = next(
        e["resource"] for e in bundle["entry"] if e["resource"]["resourceType"] == "Patient"
    )
    new_patient_id = patient_entry["id"]

    # Confirm NEWS2 = 19 pushed Arthur Pendelton to Rank #1 in /fhir/Patient searchset
    search_res = client.get("/fhir/Patient").json()
    assert search_res["total"] == 6
    assert search_res["entry"][0]["resource"]["id"] == new_patient_id

    # Confirm $everything returns complete valid FHIR R4 bundle for the newly admitted patient
    everything_res = client.get(f"/fhir/Patient/{new_patient_id}/$everything")
    assert everything_res.status_code == 200
    everything_json = json.dumps(everything_res.json())
    assert '"R65.21"' in everything_json
    assert '"19889-5"' in everything_json
    assert '"764146007"' in everything_json

    # Confirm live CPOE immediately enforces Penicillin allergy guard on the newly admitted patient
    cds_res = client.post(
        "/api/v1/cds/check-order",
        json={"patient_id": new_patient_id, "drug_id": "amoxicillin"},
    ).json()
    assert cds_res["has_blocking_alert"] is True
    assert cds_res["safe_substitute"]["target_drug_id"] == "azithromycin"
