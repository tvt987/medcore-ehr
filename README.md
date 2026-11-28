# MedCore Clinical EHR v4.0 — Live 3D Beating Anatomical Heart Digital Twin & Full-Stack Production Monorepo

An enterprise-grade **Hospital Clinical Workstation** combining a **Live 60fps 3D Beating Anatomical Heart Digital Twin (`Three.js` PBR) & Code-Blue 200J Biphasic Defibrillator Rescue Simulator**, **3-Channel Real-Time Biomedical Telemetry Monitor**, **Sepsis-3 Early-Warning & Surviving Sepsis Hour-1 Bundle Workbench**, **72-Hour Longitudinal ICU Biomarker Sparklines**, **Interactive HL7 FHIR R4 Bundle Validator & 1-Click Auto-Repair**, and **CPOE Drug-Interaction Safety Guard** — engineered as a full-stack monorepo with **React 19 + TypeScript + Three.js + Tailwind CSS v4**, a tested **Python 3.12 FastAPI HL7 FHIR R4 Backend**, and **Docker Compose** infrastructure.

> **Synthetic Cohort Notice:** All inpatient records, vital signs, allergies, 72-hour biomarkers, cardiac arrest simulations, and prescriptions are 100% synthetic clinical training fixtures containing zero real Protected Health Information (PHI).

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
| - Live 3D PBR Beating Heart Twin (Lazy 3D)  |   | - HIPAA Zero-PHI Audit Middleware           |
| - 200J Biphasic Defib + 3D Lightning & ROSC |   |   (X-Audit-Request-Id, Cache-Control)       |
| - 1-Click IV ACLS Drugs + Conduction X-Ray  |   | - POST /api/v1/triage/news2 (RCP 0-20)      |
| - 3-Channel HiDPI Canvas (ECG/SpO2/EtCO2)   |   | - POST /api/v1/clinical/sepsis-assess       |
| - Sepsis-3 qSOFA/SOFA & Hour-1 Bundle (Lazy)|   | - POST /api/v1/cds/check-order (30 drugs)   |
| - 72h ICU Biomarker SVG Sparklines (Lazy)   |   | - POST /api/v1/fhir/validate (?auto_repair) |
| - Interactive FHIR R4 Validator/Fixer (Lazy)|   | - GET/POST /fhir/Patient & $everything      |
| - CPOE Hard-Stop + 1-Click Auto-Substitute  |   +----------------------+----------------------+
+---------------------------------------------+                          |
                                                         +---------------+---------------+
                                                         v                               v
                                              +--------------------+          +--------------------+
                                              | PostgreSQL 16      |          | Redis 7            |
                                              | Clinical / FHIR DB |          | Session / Cache    |
                                              +--------------------+          +--------------------+
```

## What's New in v4.0

### 1. Live 60fps 3D Sculptural Beating Anatomical Heart Digital Twin (`CardiacTwin3D.tsx` + `cardiacHeartGeometry.ts`)
- **Architectural Biomedical PBR 3D Heart (`Three.js`, Lazy-Loaded):**
  - Procedural anatomical chambers (**Left & Right Ventricles** with helical systolic twist & oblique left-anterior apex, **Left & Right Atria** with auricular appendages, **Aortic Arch** with Brachiocephalic / Left Common Carotid / Left Subclavian branches, **Pulmonary Trunk** bifurcation, **Superior & Inferior Vena Cava**) rendered in semi-translucent Ruby/Crimson Glass-Tissue PBR (`MeshPhysicalMaterial`) with inline procedural studio softbox reflections (`PMREMGenerator`, zero external HDRI fetches).
  - **Tapered Epicardial Coronary Arterial Tree (`LAD`, `Diagonals`, `LCx`, `RCA`)** whose luminance scales live with diastolic coronary perfusion and dims to hypoxic violet during cardiac arrest.
  - **Luminous Electrical Conduction System (`SA Node -> Internodal Tracts -> AV Node -> Bundle of His -> Purkinje Fibers`)** with animated traveling action-potential orbs synced to the millisecond with the live **Synced Lead-II ECG Strip**.
- **Interactive Inspection & Camera Modes:**
  - Drag 360° smooth inertial orbit + `Anterior` / `Aortic` / `Lateral` / `Reset` presets.
  - **`CONDUCTION X-RAY`** toggles translucent holographic crystal myocardium highlighting the internal SA→AV→Purkinje electrical network.
  - **`HOTSPOTS`** reveals clickable 3D anatomical pins (`Left Ventricle`, `Aortic Arch`, `SA / AV Conduction System`, `LAD Coronary Artery`) with SNOMED-CT codes and live telemetry readouts.

### 2. Code-Blue 200J Biphasic Defibrillator & IV ACLS Pharmacokinetics Engine (`cardiacCodeBlueEngine.ts`)
- **5 Deterministic Clinical Cardiac Rhythms:** **`NSR` (72 BPM)**, **`V_FIB` (Ventricular Fibrillation — 0 cardiac output, CODE BLUE)**, **`V_TACH` (Pulseless V-Tach 188 BPM)**, **`BRADYCARDIA` (Symptomatic 36 BPM)**, and **`SEPTIC_SHOCK` (134 BPM, MAP 52 mmHg)** — mathematically phase-locking 3D chamber mechanics, chaotic ventricular surface quiver, Purkinje depolarization, and Lead-II ECG mV waveforms.
- **200J Biphasic Defibrillator State Machine (`STANDBY -> CHARGING (0J..200J) -> READY_200J -> SHOCK_DELIVERED`):**
  - Glides twin brushed-titanium Sternum & Apex paddles into flanking position with optional Web Audio capacitor charge whine and discharge snap.
  - Delivering **`200J`** during shockable `V_FIB` or `V_TACH` unleashes blazing **3D cyan-white electric lightning arcs & shockwave rings** across the myocardium and drives a deterministic **ROSC (Return of Spontaneous Circulation)** recovery curve back to Sinus Rhythm (`76–82 BPM`, `MAP 78 mmHg`, `SpO2 98%`) with timestamped ACLS audit logging.
- **1-Click IV ACLS Drug Boluses:** **`Epinephrine 1mg IV`**, **`Amiodarone 300mg IV`** (stabilizes V-Tach -> NSR), **`Atropine 1mg IV`** (rescues symptomatic Bradycardia -> NSR), and **`Norepinephrine Infusion`** (restores MAP >= 65 mmHg in Septic Shock), dynamically recalculating `HR`, `BP (MAP)`, `SpO2`, `EF%`, `CO L/min`, and live **RCP NEWS2 Score**.

### 3. Preserved Enterprise Capabilities (v1.0–v3.0)
- **Sepsis-3 Early-Warning & Surviving Sepsis Hour-1 Bundle Workbench:** Bedside qSOFA (`0–3`), 6-organ SOFA (`0–24`), mortality risk tier, weight-based `30 mL/kg` crystalloid bolus, and interactive 5-step Hour-1 compliance tracker.
- **72-Hour Longitudinal ICU Biomarker Sparklines:** Interactive SVG trends for Lactate, WBC, Creatinine, and hs-Troponin I with normal reference bands, critical zones, and velocity deltas.
- **Interactive HL7 FHIR R4 Bundle Validator & 1-Click Auto-Repair:** Live FHIRPath diagnostics for LOINC/RxNorm coding & referential integrity with deterministic auto-repair.
- **3-Channel Biomedical Monitor, CPOE Hard-Stop + 1-Click Auto-Substitute, Admission Wizard & Formal A4 e-Rx.**

### 4. Production FastAPI HL7 FHIR R4 & Sepsis-3 Backend (`backend/medcore_api/`)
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
# 1. Frontend Clinical Workstation (React 19 + Three.js + Vite 6)
npm ci
npm test           # 152 Vitest unit tests across 9 clinical, electrophysiology & interoperability engines
npm run build      # Strict tsc -b + code-split production bundle (entry index.js < 95 kB)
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
| **Gate 1 — Frontend Vitest Suite** | **152 / 152 PASS** | `cardiacCodeBlueEngine` (30), `drugInteractionEngine` (34), `waveformEngine` (20), `triageNews2Engine` (18), `fhirExportEngine` (13), `sepsisBundleEngine` (11), `fhirValidatorEngine` (11), `labTrendsEngine` (8), `admissionEngine` (7) |
| **Gate 2 — Production Build & Code Splitting** | **0 TS / Vite Errors** | Entry `index.js` **`82.53 kB`** (`18.34 kB` gzip, `< 95 kB` budget) + lazy `CardiacTwin3D` `50.83 kB` + `cardiac-engine` `17.90 kB` + lazy `three-vendor` `548.24 kB` (`136.12 kB` gzip) + `clinical-engines` `79.08 kB` + `ward-cohort` `29.79 kB` |
| **Gate 3 — Backend Pytest Suite** | **38 / 38 PASS** | FastAPI `TestClient` integration tests covering NEWS2 boundaries, CPOE DDI/Allergy/Renal PK, Sepsis-3 qSOFA/SOFA/Hour-1 Bundle, strict FHIRPath validator & auto-repair round-trip, HIPAA audit headers & FHIR `$everything` |
| **Gate 4 — Playwright E2E (`1440x900` & `390x844`)** | **0 Errors / 0px Overflow** | Verified Strict CSP + Referrer-Policy, 3D PBR Beating Heart + Synced Lead-II ECG, V-Fib Code Blue -> `200J` Charge -> 3D Lightning Shock -> ROSC Sinus recovery (`HR 78`, `MAP 78`, `SpO2 98%`), IV ACLS drug rescues (`Atropine`, `Norepinephrine`), `CONDUCTION X-RAY` & 3D `HOTSPOTS`, and responsive `390x844` mobile layout |

## Engineering & Security Standards
- Strict CSP (`default-src 'self'`, zero `unsafe-eval`, zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero `eval`) & `Referrer-Policy: strict-origin-when-cross-origin`.
- Zero UI emojis (pure crisp inline SVG iconography) and zero custom mouse cursors.
- HIPAA-style zero-PHI structured API audit middleware (`X-Audit-Request-Id`, `X-Audit-Timestamp`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`).
- Formula-injection-safe UTF-8 BOM CSV export neutralizing leading `=`, `+`, `-`, `@` payloads.

---

Engineered by **Truong Van Tinh** — Principal Solution Architect & Staff Full-Stack Engineer ([github.com/tvt987](https://github.com/tvt987)).
