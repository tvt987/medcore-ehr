# MedCore Clinical EHR v3.0 — Full-Stack Production Monorepo

An enterprise-grade **Hospital Clinical Workstation** combining a **3-Channel Real-Time Biomedical Monitor**, **Sepsis-3 Early-Warning & Surviving Sepsis Hour-1 Bundle Workbench**, **72-Hour Longitudinal ICU Biomarker Sparklines**, **Interactive HL7 FHIR R4 Bundle Validator & 1-Click Auto-Repair**, and **CPOE Drug-Interaction Safety Guard** — engineered as a full-stack monorepo with **React 19 + TypeScript + Tailwind CSS v4**, a tested **Python 3.12 FastAPI HL7 FHIR R4 Backend**, and **Docker Compose** infrastructure.

> **Synthetic Cohort Notice:** All inpatient records, vital signs, allergies, 72-hour biomarkers, and prescriptions are 100% synthetic clinical training fixtures containing zero real Protected Health Information (PHI).

## Full-Stack Production Architecture

```text
+-----------------------------------------------------------------------------------+
|                        Nginx 1.27 Reverse Proxy & Static Edge (:8080)             |
|   Strict CSP • X-Frame-Options: DENY • Gzip • Immutable Code-Split Assets         |
+---------------------------------------+-------------------------------------------+
                                        |
              +-------------------------+-------------------------+
              | Static SPA (/)                                    | Proxy (/api/*, /fhir/*, /health)
              v                                                   v
+---------------------------------------------+   +---------------------------------------------+
| React 19 Clinical Workstation (Vite 6)      |   | Python 3.12 FastAPI HL7 FHIR R4 API (:8000) |
| - 3-Col Epic Modern x Apple Health Shell    |   | - HIPAA Zero-PHI Audit Middleware           |
| - 3-Channel HiDPI Canvas (ECG/SpO2/EtCO2)   |   |   (X-Audit-Request-Id, Cache-Control)       |
| - Sepsis-3 qSOFA/SOFA & Hour-1 Bundle (Lazy)|   | - POST /api/v1/triage/news2 (RCP 0-20)      |
| - 72h ICU Biomarker SVG Sparklines (Lazy)   |   | - POST /api/v1/clinical/sepsis-assess       |
| - Interactive FHIR R4 Validator/Fixer (Lazy)|   | - POST /api/v1/cds/check-order (30 drugs)   |
| - CPOE Hard-Stop + 1-Click Auto-Substitute  |   | - POST /api/v1/fhir/validate (?auto_repair) |
| - Lazy Admission Wizard, FHIR & A4 e-Rx     |   | - GET/POST /fhir/Patient & $everything      |
+---------------------------------------------+   +----------------------+----------------------+
                                                                         |
                                                         +---------------+---------------+
                                                         v                               v
                                              +--------------------+          +--------------------+
                                              | PostgreSQL 16      |          | Redis 7            |
                                              | Clinical / FHIR DB |          | Session / Cache    |
                                              +--------------------+          +--------------------+
```

## What's New in v3.0

### 1. Sepsis-3 Early-Warning & Surviving Sepsis Hour-1 Bundle Workbench
- **Real Sepsis-3 Clinical Math (`sepsisBundleEngine.ts` + lazy `SepsisStewardshipPanel.tsx`):**
  - Computes bedside **qSOFA (`0–3`)** (`RR >= 22`, `SBP <= 100`, `Altered Mentation GCS < 15`) and full 6-organ **Sequential Organ Failure Assessment (`SOFA 0–24`)** across **Respiration (`PaO2/FiO2`)**, **Coagulation (Platelets)**, **Liver (Bilirubin)**, **Cardiovascular (MAP / Vasopressors)**, **CNS (GCS)**, and **Renal (Serum Creatinine / Urine Output)** with live baseline subtraction.
  - Flags **SEPSIS-3 ALERT** (`SOFA delta >= 2` or `qSOFA >= 2`) and **SEPTIC SHOCK ALERT** (Sepsis-3 + Vasopressors + `Lactate > 2.0 mmol/L`), calculating mortality risk tier and weight-adjusted **`30 mL/kg` crystalloid bolus**.
- **Interactive SSC Hour-1 Bundle Tracker:** 5 clickable clinical interventions (*1. Measure Serum Lactate*, *2. Obtain 2 Sets Blood Cultures Prior to Antibiotics*, *3. Administer Broad-Spectrum IV Antibiotics*, *4. Begin 30 mL/kg Crystalloid*, *5. Initiate Vasopressors for MAP >= 65 mmHg*) with live UTC timestamp logging and per-patient compliance progress (`0%` → `100%`).

### 2. 72-Hour Longitudinal ICU Biomarker Sparklines
- **4 Critical ICU Biomarkers (`labTrendsEngine.ts` + lazy `LabTrends72hPanel.tsx`):** Tracks **Serum Lactate (`mmol/L`, LOINC `2518-9`)**, **WBC (`x10^9/L`, LOINC `6690-2`)**, **Serum Creatinine (`mg/dL`, LOINC `2160-0`)**, and **High-Sensitivity Troponin-I (`ng/L`, LOINC `89579-7`)** across a 7-point `72h` window (`-72h` to `Now`).
- Renders crisp inline SVG sparklines featuring **Normal Reference Bands**, **Critical-High Shaded Alert Zones**, **Velocity Delta Badges** (e.g., `+169% RISING`, `-35% IMPROVING`, `STABLE`), and **hoverable / tappable time-point inspection**.

### 3. Interactive HL7 FHIR R4 Bundle Validator & 1-Click Auto-Repair
- **Strict FHIRPath Diagnostics (`fhirValidatorEngine.ts` + lazy `FhirValidatorModal.tsx`):** Validates live editable HL7 FHIR R4 JSON Bundles across root `Bundle.resourceType`, `Patient.id`, `Observation.code.coding[0].system === "http://loinc.org"`, `MedicationRequest.status` & RxNorm coding, and internal `subject.reference` / `encounter.reference` referential integrity.
- Ships with **Valid Active Patient** and **Invalid Demo (5 Clinical/Schema Errors)** presets plus a **1-Click Auto-Repair Invalid FHIR Bundle** engine that deterministically repairs all violations and emits an audit trail confirming **100% VALID HL7 FHIR R4**.

### 4. Core Workstation Capabilities (v1.0–v2.0 Preserved & Upgraded)
- **3-Channel Biomedical Telemetry Monitor:** 60 fps HiDPI `<canvas>` streaming Lead-II ECG (4 rhythms), SpO2 PPG, and Capnography (`EtCO2 mmHg`) with interactive alarm limit knobs (`HR High`, `SpO2 Low`, `EtCO2 High`).
- **CPOE Hard-Stop & 1-Click Smart Auto-Substitute:** 30-drug RxNorm formulary with bidirectional DDI, Allergy Cross-Reactivity, Cockcroft-Gault renal dosing (`CrCl`), weight-based PK, and closed-loop safe alternatives.
- **New Inpatient Admission Wizard & Formal A4 e-Rx:** Live RCP NEWS2 + CrCl intake auto-sorting the ward queue and generating HL7 FHIR R4 Bundles and print-ready A4 prescriptions.

### 5. Production FastAPI HL7 FHIR R4 & Sepsis-3 Backend (`backend/medcore_api/`)
| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/health` | `GET` | Service status, FHIR R4 version, formulary & active census metrics |
| `/api/v1/triage/news2` | `POST` | Royal College of Physicians NEWS2 (`0–20`, Scale 1/2, MAP, escalation protocol) |
| `/api/v1/clinical/sepsis-assess` | `POST` | Sepsis-3 qSOFA (`0–3`), 6-organ SOFA (`0–24`), mortality risk tier & SSC Hour-1 Bundle |
| `/api/v1/cds/check-order` | `POST` | Bidirectional DDI, Allergy Cross-Reactivity, Cockcroft-Gault renal flags & verified safe substitute |
| `/api/v1/fhir/validate` | `POST` | Strict HL7 FHIR R4 FHIRPath structural, LOINC/RxNorm & referential integrity validator (`?auto_repair=true`) |
| `/fhir/Patient` | `GET` | HL7 FHIR R4 `searchset` `Bundle` sorted strictly by RCP NEWS2 acuity |
| `/fhir/Patient` | `POST` | Admits new inpatient & returns `201 Created` HL7 FHIR R4 `collection` `Bundle` |
| `/fhir/Patient/{patient_id}/$everything` | `GET` | Full HL7 FHIR R4 `collection` `Bundle` (`404` returns FHIR `OperationOutcome`) |

## Architecture Documentation
- OpenAPI 3.1 Specification: [`docs/openapi.yaml`](docs/openapi.yaml)
- [`docs/ADR-001-HL7-FHIR-R4-Interoperability.md`](docs/ADR-001-HL7-FHIR-R4-Interoperability.md)
- [`docs/ADR-002-CPOE-Clinical-Decision-Support.md`](docs/ADR-002-CPOE-Clinical-Decision-Support.md)

## Quick Start

### Run Locally (Frontend + Backend)
```bash
# 1. Frontend Clinical Workstation (React 19 + Vite 6)
npm ci
npm test           # 122 Vitest unit tests across 8 clinical & interoperability engines
npm run build      # Strict tsc -b + code-split production bundle (entry index.js < 80 kB)
npm run dev        # http://localhost:5173

# 2. FastAPI HL7 FHIR R4 & Sepsis-3 Backend (Python 3.12)
pip install -r backend/requirements.txt
python -m pytest backend/tests -v     # 38 FastAPI TestClient integration tests
uvicorn medcore_api.main:app --app-dir backend --reload --port 8000
```

### Run Full Stack with Docker Compose (`web` + `api` + `postgres:16` + `redis:7`)
```bash
docker compose up --build
# Clinical Workstation UI (proxied): http://localhost:8080
# FastAPI OpenAPI Docs:              http://localhost:8000/docs
# Health Check:                      http://localhost:8080/health
```

## 4-Gate Verification & Bundle Split Benchmarks

| Verification Gate | Result | Details |
| --- | --- | --- |
| **Gate 1 — Frontend Vitest Suite** | **122 / 122 PASS** | `triageNews2Engine` (18), `waveformEngine` (20), `drugInteractionEngine` (34), `fhirExportEngine` (13), `admissionEngine` (7), `sepsisBundleEngine` (11), `labTrendsEngine` (8), `fhirValidatorEngine` (11) |
| **Gate 2 — Production Build & Code Splitting** | **0 TS / Vite Errors** | Entry `index.js` **`79.76 kB`** (`17.87 kB` gzip, `< 95 kB` budget) + `clinical-engines` `79.07 kB` + `ward-cohort` `29.79 kB` + lazy `SepsisStewardshipPanel` `12.62 kB`, `FhirValidatorModal` `8.83 kB`, `LabTrends72hPanel` `6.32 kB`, `AdmissionModal` `14.45 kB`, `ERxPrintModal` `7.51 kB`, `FhirInspector` `5.01 kB` |
| **Gate 3 — Backend Pytest Suite** | **38 / 38 PASS** | FastAPI `TestClient` integration tests covering NEWS2 boundaries, CPOE DDI/Allergy/Renal PK, Sepsis-3 qSOFA/SOFA/Hour-1 Bundle, strict FHIRPath validator & auto-repair round-trip, HIPAA audit headers & FHIR `$everything` |
| **Gate 4 — Playwright E2E (`1440x900` & `390x844`)** | **0 Errors / 0px Overflow** | Verified Strict CSP + Referrer-Policy, Sepsis-3 Septic Shock alert & `0% -> 60% -> 100%` Hour-1 bundle compliance, 4x 72h ICU SVG sparklines with `-72h` hover inspection, FHIR R4 Validator catching invalid preset & 1-Click Auto-Repair turning `100% VALID`, Night Shift + EN/VI toggle |

## Engineering & Security Standards
- Strict CSP (`default-src 'self'`, zero `unsafe-eval`, zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero `eval`) & `Referrer-Policy: strict-origin-when-cross-origin`.
- Zero UI emojis (pure crisp inline SVG iconography) and zero custom mouse cursors.
- HIPAA-style zero-PHI structured API audit middleware (`X-Audit-Request-Id`, `X-Audit-Timestamp`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`).
- Formula-injection-safe UTF-8 BOM CSV export neutralizing leading `=`, `+`, `-`, `@` payloads.

---

Engineered by **Truong Van Tinh** — Principal Solution Architect & Staff Full-Stack Engineer ([github.com/tvt987](https://github.com/tvt987)).
