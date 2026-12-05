from __future__ import annotations

import json
import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .clinical import (
    BASE_FHIR_URN,
    CLINICAL_FORMULARY,
    assess_sepsis3,
    build_fhir_everything_bundle,
    build_fhir_patient_resource,
    calculate_news2,
    evaluate_cpoe_order,
    validate_fhir_r4_bundle_strict,
    ward_repository,
)
from .models import (
    CdsCheckOrderRequest,
    CdsSafetyReportResponse,
    FhirBundleResponse,
    FhirValidateResponse,
    HealthResponse,
    News2Assessment,
    PatientAdmissionRequest,
    SepsisAssessmentRequest,
    SepsisAssessmentResponse,
    VitalSignsInput,
)

audit_logger = logging.getLogger("medcore.hipaa.audit")
if not audit_logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    audit_logger.addHandler(handler)
    audit_logger.setLevel(logging.INFO)

app = FastAPI(
    title="MedCore Clinical EHR — HL7 FHIR R4 & CDS API",
    description=(
        "Enterprise HealthTech backend implementing Royal College of Physicians NEWS2 "
        "triage scoring, Cockcroft-Gault pharmacokinetics, bidirectional CPOE Drug-Drug "
        "Interaction & Allergy Cross-Reactivity Clinical Decision Support with verified "
        "safe auto-substitutes, and HL7 FHIR R4 interoperability."
    ),
    version=__version__,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:4173",
        "http://localhost:8080",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8080",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Audit-Request-Id"],
    expose_headers=["X-Audit-Request-Id", "X-Audit-Timestamp"],
)


@app.middleware("http")
async def hipaa_audit_middleware(request: Request, call_next: Any) -> Response:
    """HIPAA-style structured audit middleware emitting zero-PHI access trails."""
    request_id = request.headers.get("X-Audit-Request-Id") or str(uuid.uuid4())
    start_ns = time.perf_counter_ns()
    timestamp_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    response: Response = await call_next(request)
    elapsed_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 2)

    response.headers["X-Audit-Request-Id"] = request_id
    response.headers["X-Audit-Timestamp"] = timestamp_iso
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Cache-Control"] = "no-store"

    audit_event = {
        "event": "hipaa_api_access",
        "audit_request_id": request_id,
        "timestamp": timestamp_iso,
        "method": request.method,
        "path": request.url.path,
        "status_code": response.status_code,
        "latency_ms": elapsed_ms,
        "phi_logged": False,
    }
    audit_logger.info(json.dumps(audit_event))
    return response


def _fhir_operation_outcome(
    *, severity: str, code: str, diagnostics: str, status_code: int
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        media_type="application/fhir+json",
        content={
            "resourceType": "OperationOutcome",
            "issue": [
                {
                    "severity": severity,
                    "code": code,
                    "diagnostics": diagnostics,
                }
            ],
        },
    )


@app.get("/health", response_model=HealthResponse, tags=["System"])
def get_health() -> HealthResponse:
    return HealthResponse(
        status="healthy",
        service="medcore-ehr-api",
        version=__version__,
        fhir_version="4.0.1",
        formulary_drug_count=len(CLINICAL_FORMULARY),
        active_inpatient_count=ward_repository.count(),
        timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    )


@app.post("/api/v1/triage/news2", response_model=News2Assessment, tags=["Triage"])
def compute_news2_triage(vitals: VitalSignsInput) -> News2Assessment:
    try:
        return calculate_news2(vitals)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc


@app.post(
    "/api/v1/cds/check-order",
    response_model=CdsSafetyReportResponse,
    tags=["CPOE Clinical Decision Support"],
)
def check_cpoe_order(payload: CdsCheckOrderRequest) -> CdsSafetyReportResponse:
    if payload.patient_id:
        patient = ward_repository.get(payload.patient_id)
        if patient is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Patient '{payload.patient_id}' not found in ward census.",
            )
        age_years = patient.age_years
        sex = patient.sex
        weight_kg = patient.weight_kg
        scr = patient.serum_creatinine_mg_dl
        allergies = patient.allergies
        medications = patient.medications
    elif payload.patient_context is not None:
        ctx = payload.patient_context
        age_years = ctx.age_years
        sex = ctx.sex
        weight_kg = ctx.weight_kg
        scr = ctx.serum_creatinine_mg_dl
        allergies = ctx.allergies
        medications = ctx.medications
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either 'patient_id' or 'patient_context'.",
        )

    try:
        return evaluate_cpoe_order(
            age_years=age_years,
            sex=sex,
            weight_kg=weight_kg,
            serum_creatinine_mg_dl=scr,
            allergies=allergies,
            medications=medications,
            drug_id=payload.drug_id,
            single_dose_mg=payload.single_dose_mg,
            doses_per_day=payload.doses_per_day,
        )
    except KeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc


@app.get("/fhir/Patient", response_model=FhirBundleResponse, tags=["HL7 FHIR R4"])
def list_fhir_patients() -> JSONResponse:
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    ranked = ward_repository.list_sorted_by_acuity()
    entries = [
        {
            "fullUrl": f"{BASE_FHIR_URN}/Patient/{patient.id}",
            "resource": build_fhir_patient_resource(patient, news2=news2, renal=renal),
        }
        for patient, news2, renal in ranked
    ]
    bundle = {
        "resourceType": "Bundle",
        "id": "medcore-ward-searchset",
        "meta": {
            "profile": ["http://hl7.org/fhir/StructureDefinition/Bundle"],
            "lastUpdated": ts,
        },
        "type": "searchset",
        "timestamp": ts,
        "total": len(entries),
        "entry": entries,
    }
    return JSONResponse(content=bundle, media_type="application/fhir+json")


@app.post(
    "/fhir/Patient",
    response_model=FhirBundleResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["HL7 FHIR R4"],
)
def admit_fhir_patient(payload: PatientAdmissionRequest) -> JSONResponse:
    _, bundle = ward_repository.admit(payload)
    return JSONResponse(
        status_code=status.HTTP_201_CREATED,
        content=bundle,
        media_type="application/fhir+json",
    )


@app.get(
    "/fhir/Patient/{patient_id}/$everything",
    response_model=FhirBundleResponse,
    tags=["HL7 FHIR R4"],
)
def get_fhir_patient_everything(patient_id: str) -> JSONResponse:
    patient = ward_repository.get(patient_id)
    if patient is None:
        return _fhir_operation_outcome(
            severity="error",
            code="not-found",
            diagnostics=f"Patient/{patient_id} does not exist in MedCore EHR ward census.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    bundle = build_fhir_everything_bundle(patient)
    return JSONResponse(content=bundle, media_type="application/fhir+json")


@app.post(
    "/api/v1/clinical/sepsis-assess",
    response_model=SepsisAssessmentResponse,
    tags=["Sepsis-3 Clinical Stewardship"],
)
def assess_clinical_sepsis(payload: SepsisAssessmentRequest) -> SepsisAssessmentResponse:
    """Computes Sepsis-3 qSOFA (0-3), 6-organ SOFA (0-24), mortality risk tier & SSC Hour-1 Bundle."""
    return assess_sepsis3(payload)


@app.post(
    "/api/v1/fhir/validate",
    response_model=FhirValidateResponse,
    tags=["HL7 FHIR R4"],
)
def validate_fhir_bundle(
    payload: dict[str, Any], auto_repair: bool = False
) -> FhirValidateResponse:
    """Validates an HL7 FHIR R4 Bundle for structural invariants, LOINC/RxNorm coding & referential integrity."""
    if (
        isinstance(payload, dict)
        and "bundle" in payload
        and "resourceType" not in payload
        and isinstance(payload["bundle"], dict)
    ):
        bundle_obj = payload["bundle"]
        repair_flag = bool(payload.get("auto_repair", auto_repair))
    else:
        bundle_obj = payload
        repair_flag = auto_repair

    return validate_fhir_r4_bundle_strict(bundle_obj, auto_repair=repair_flag)


@app.post(
    "/fhir/$validate",
    tags=["HL7 FHIR R4"],
)
def fhir_validate_operation_outcome(payload: dict[str, Any]) -> JSONResponse:
    """Canonical HL7 FHIR R4 $validate endpoint returning OperationOutcome (200 if valid, 422 if invalid)."""
    report = validate_fhir_r4_bundle_strict(payload, auto_repair=False)
    if report.valid:
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            media_type="application/fhir+json",
            content={
                "resourceType": "OperationOutcome",
                "issue": [
                    {
                        "severity": "information",
                        "code": "informational",
                        "diagnostics": f"HL7 FHIR R4 Bundle valid ({report.checked_resource_count} resources).",
                    }
                ],
            },
        )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        media_type="application/fhir+json",
        content={
            "resourceType": "OperationOutcome",
            "issue": [
                {
                    "severity": issue.severity,
                    "code": "invariant",
                    "diagnostics": f"{issue.fhir_path}: {issue.message}",
                    "expression": [issue.fhir_path],
                }
                for issue in report.issues
            ],
        },
    )

