# MedCore Clinical EHR v2.0 — Full-Stack Production Monorepo

An enterprise-grade **Clinical EHR Workstation**, **3-Channel Real-Time Biomedical Monitor**, **CPOE Clinical Decision Support (CDS) Guard with 1-Click Safe Auto-Substitution**, and **HL7 FHIR R4 Interoperability Platform** engineered as a full-stack monorepo combining **React 19 + TypeScript + Tailwind CSS v4** with a tested **Python 3.12 FastAPI HL7 FHIR R4 Backend** and **Docker Compose** infrastructure.

> **Synthetic Cohort Notice:** All inpatient records, vital signs, allergies, labs, and prescriptions are 100% synthetic clinical training fixtures containing zero real Protected Health Information (PHI).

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
| - Interactive Bedside Alarm Limit Knobs     |   | - POST /api/v1/triage/news2 (RCP 0-20)      |
| - CPOE Hard-Stop + 1-Click Auto-Substitute  |   | - POST /api/v1/cds/check-order (30 drugs)   |
| - Lazy Admission Wizard, FHIR & A4 e-Rx     |   | - GET/POST /fhir/Patient                    |
+---------------------------------------------+   | - GET /fhir/Patient/{id}/$everything        |
                                                  +----------------------+----------------------+
                                                                         |
                                                         +---------------+---------------+
                                                         v                               v
                                              +--------------------+          +--------------------+
                                              | PostgreSQL 16      |          | Redis 7            |
                                              | Clinical / FHIR DB |          | Session / Cache    |
                                              +--------------------+          +--------------------+
```

## What's New in v2.0

### 1. 3-Channel Biomedical Monitor & Bedside Alarm Threshold Knobs
- **3-Channel HiDPI HTML5 `<canvas>` (`276px`):** Streams simultaneous **Lead-II ECG** (continuous periodic Gaussian P-QRS-T across *Normal Sinus*, *Sinus Tachycardia*, *Atrial Fibrillation*, and *ST-Elevation Alert*), **SpO2 Photoplethysmogram** (pulse-delayed dicrotic notch), and **Capnography (`EtCO2 mmHg`)** featuring authentic Phase I–IV square-wave alveolar plateau morphology synchronized to Respiratory Rate (including obstructive/COPD hypercapnic slope scaling).
- **Interactive Clinical Alarm Threshold Knobs (`HR High`, `SpO2 Low`, `EtCO2 High`):** Real-time non-intrusive telemetry alarm banners fire whenever patient vitals breach configured limits, complete with per-signature acknowledge controls.

### 2. CPOE Hard-Stop with 1-Click Smart Clinical Auto-Substitute
- Evaluates a **30-drug RxNorm-coded Hospital Formulary** across bidirectional **Drug-Drug Interactions**, **Allergy & Beta-Lactam/NSAID/Sulfa Cross-Reactivity**, **Cockcroft-Gault Renal Thresholds (`CrCl mL/min`)**, and **Weight-Based Pharmacokinetics (`mg/kg/day`)**.
- When a Major/Critical hazard fires the **CDS Hard-Stop Modal** (e.g., *Warfarin + Aspirin*, *Sildenafil + Nitroglycerin*, *Amoxicillin* with Penicillin anaphylaxis, or *Metformin* at `CrCl < 30 mL/min`), the closed-loop substitute engine proposes a **pre-verified safe RxNorm alternative** (e.g., *Acetaminophen* `161`, *Ranolazine* `35829`, *Azithromycin* `18631`, *Linagliptin* `1100699`, *Furosemide* `4603`) and lets the clinician switch in **1 click** with instant re-verification.

### 3. New Inpatient Admission Wizard & Instant HL7 FHIR R4 Bundle
- Clinicians can admit custom inpatients (Demographics, Serum Creatinine, SNOMED-CT Allergies, Initial Vitals, SpO2 Scale 1/2 COPD, ECG preset) with live **RCP NEWS2** and **Cockcroft-Gault CrCl** preview.
- Submitting automatically inserts & re-sorts the Ward Queue by RCP NEWS2 acuity and generates a validated **HL7 FHIR R4 `Bundle`** (including LOINC `19889-5` EtCO2, `8867-4` HR, `59408-5` SpO2, `85354-9` BP Panel, `35591-7` CrCl, SNOMED `1104051000000101` NEWS2).

### 4. Production FastAPI HL7 FHIR R4 Backend (`backend/medcore_api/`)
| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/health` | `GET` | Service status, FHIR R4 version, formulary & active census metrics |
| `/api/v1/triage/news2` | `POST` | Royal College of Physicians NEWS2 (`0–20`, Scale 1/2, MAP, escalation protocol) |
| `/api/v1/cds/check-order` | `POST` | Bidirectional DDI, Allergy Cross-Reactivity, Cockcroft-Gault renal flags & verified safe substitute |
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
npm test           # 92 Vitest unit tests (NEWS2, 3-Ch ECG/PPG/EtCO2, CPOE Auto-Sub, Admission, FHIR R4)
npm run build      # Strict tsc -b + code-split production bundle
npm run dev        # http://localhost:5173

# 2. FastAPI HL7 FHIR R4 Backend (Python 3.12)
pip install -r backend/requirements.txt
python -m pytest backend/tests -v     # 22 FastAPI TestClient integration tests
uvicorn medcore_api.main:app --app-dir backend --reload --port 8000
```

### Run Full Stack with Docker Compose (`web` + `api` + `postgres:16` + `redis:7`)
```bash
docker compose up --build
# Clinical Workstation UI (proxied): http://localhost:8080
# FastAPI OpenAPI Docs:              http://localhost:8000/docs
# Health Check:                      http://localhost:8080/health
```

## Verification & Bundle Split Benchmarks

| Verification Gate | Result | Details |
| --- | --- | --- |
| **Frontend Vitest Suite** | **92 / 92 PASS** | `triageNews2Engine` (18), `waveformEngine` + Capnography/Alarms (20), `drugInteractionEngine` + Auto-Sub (34), `fhirExportEngine` (13), `admissionEngine` (7) |
| **Backend Pytest Suite** | **22 / 22 PASS** | FastAPI `TestClient` integration tests for NEWS2 boundaries, Warfarin+Aspirin DDI, Penicillin cross-reactivity, Cockcroft-Gault renal dosing, HIPAA audit headers & FHIR R4 `$everything` |
| **Production Build & Code Splitting** | **0 TS / Vite Errors** | Entry `index.js` `80.22 kB` (`18.08 kB` gzip) + `clinical-engines` `50.70 kB` + `ward-cohort` `27.07 kB` + lazy `AdmissionModal` `14.45 kB`, `ERxPrintModal` `7.51 kB`, `FhirInspector` `4.67 kB` |
| **Playwright E2E (`1440x900` & `390x844`)** | **0 Errors / 0px Overflow** | Verified 3-channel canvas, alarm threshold knobs, Warfarin+Aspirin & Amoxicillin 1-click auto-substitutes, Septic Shock inpatient admission sorting & FHIR R4 JSON inspector |

## Engineering & Security Standards
- Strict CSP (`default-src 'self'`, zero `unsafe-eval`, zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero `eval`).
- HIPAA-style zero-PHI structured API audit middleware (`X-Audit-Request-Id`, `X-Audit-Timestamp`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`).
- Formula-injection-safe UTF-8 BOM CSV export neutralizing leading `=`, `+`, `-`, `@` payloads.

---

Engineered by **Truong Van Tinh** — Principal Solution Architect & Staff Full-Stack Engineer ([github.com/tvt987](https://github.com/tvt987)).
