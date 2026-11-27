# ADR-001: HL7 FHIR R4 Interoperability & Zero-PHI Audit Architecture

- **Status:** Accepted
- **Date:** 2026-11-27
- **Author:** Truong Van Tinh (Principal Solution Architect)
- **System:** MedCore Clinical EHR v2.0 (React 19 Frontend + Python 3.12 FastAPI Backend)

## 1. Context

Modern hospital information systems require lossless clinical data exchange across inpatient wards, radiology/lab subsystems, HIE networks, and external specialist portals. Proprietary JSON payloads create brittle point-to-point integrations, break downstream pharmacy reconciliation, and fail regulatory interoperability audits (21st Century Cures Act / USCDI / ONC g(10)).

Simultaneously, MedCore EHR operates in two deployment modes:
1. **Static Edge / Offline-Resilient Workstation Mode** (GitHub Pages / browser-local deterministic engine for instant clinical evaluation and zero-latency triage).
2. **Full-Stack Production Service Mode** (`Python 3.12 FastAPI` + `PostgreSQL 16` + `Redis 7` behind Nginx reverse proxy via Docker Compose).

## 2. Decision

We adopt **HL7 FHIR R4 (4.0.1)** as the canonical interoperability wire contract across both the TypeScript client engine (`src/engines/fhirExportEngine.ts`) and the FastAPI server (`backend/medcore_api/clinical.py` & `main.py`).

### 2.1 Canonical Resource Graph & Terminology Bindings
Every inpatient export (`GET /fhir/Patient/{patient_id}/$everything` and client-side `buildFhirR4Bundle`) emits a `Bundle` (`type: "collection"`, `media_type: "application/fhir+json"`) containing strictly linked resources:

| FHIR R4 Resource | Terminology System | Mandatory Codes |
| --- | --- | --- |
| `Patient` | HL7 `v2-0203` (`MR`) | Official MRN, legal name parts, gender, `birthDate` |
| `Encounter` | `v3-ActCode` (`IMP`), `ICD-10-CM` | Inpatient class, ward/bed location, admission diagnosis |
| `Observation` (Vitals) | **LOINC** + **UCUM** | HR `8867-4`, SpO2 `59408-5`, BP Panel `85354-9` (`8480-6` / `8462-4`), RR `9279-1`, **Capnography EtCO2 `19889-5`**, Temp `8310-5` |
| `Observation` (Renal / Triage) | **LOINC** + **SNOMED-CT** | Serum Creatinine `2160-0`, Cockcroft-Gault CrCl `35591-7`, RCP NEWS2 `1104051000000101` |
| `AllergyIntolerance` | **SNOMED-CT** | Confirmed active medication allergies with anaphylaxis `criticality: "high"` |
| `MedicationRequest` | **RxNorm** + **UCUM** | Active inpatient orders with dosage quantities and mandatory CDS override rationale notes |

### 2.2 Referential Integrity & Deterministic Validation
- Every `Observation`, `AllergyIntolerance`, and `MedicationRequest` carries explicit relative references (`Patient/{id}`, `Encounter/{id}`) verified against the set of bundle-defined entries before export.
- Missing Patient lookups return an authentic HL7 FHIR R4 `OperationOutcome` (`code: "not-found"`) rather than generic HTTP JSON error blobs.
- Ward census listing (`GET /fhir/Patient`) returns a FHIR R4 `searchset` `Bundle` ordered strictly by **RCP NEWS2 acuity (`Critical -> Stable`)**, carrying custom MedCore extensions for `rcp-news2-score`, `rcp-news2-risk`, and `cockcroft-gault-crcl`.

### 2.3 HIPAA-Style Zero-PHI Structured Audit Middleware
- Every HTTP request passes through `hipaa_audit_middleware` which injects or echoes `X-Audit-Request-Id` (UUIDv4), stamps `X-Audit-Timestamp`, enforces `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, and writes structured JSON access telemetry (`method`, `path`, `status_code`, `latency_ms`, `phi_logged: false`) **without ever serializing request/response clinical payloads or patient names into logs**.

## 3. Consequences

### Positive
- **Drop-in HIE & SMART-on-FHIR Readiness:** Exported bundles validate cleanly against R4 invariants and standard LOINC/RxNorm/SNOMED terminology servers.
- **Dual-Stack Parity:** Identical domain models and clinical formulas in TypeScript (92 Vitest tests) and Python 3.12 (22 Pytest integration tests) prevent client-server drift.
- **Auditability Without PHI Leakage:** Every clinical API call can be traced end-to-end by `X-Audit-Request-Id` across Nginx, FastAPI, and downstream SIEM pipelines.

### Trade-offs & Mitigations
- **Dual Maintenance Surface:** Keeping TypeScript and Python engines synchronized requires disciplined test parity. Mitigated via shared clinical fixture baselines (`Elena Vance`, `Marcus Chen`, `Nguyen Minh Tuan`, `Sofia Lindqvist`, `David Okafor`) validated in both CI test suites.
- **In-Memory Store vs Persistent RDBMS:** The test-fast in-memory `WardRepository` provides zero-dependency local pytest execution, while `docker-compose.yml` provisions `postgres:16-alpine` and `redis:7-alpine` ready for SQLAlchemy/JSONB FHIR persistence and distributed rate-limiting in multi-replica clusters.
