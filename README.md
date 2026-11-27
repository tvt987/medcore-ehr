# MedCore EHR — Clinical Workstation & HL7 FHIR R4 Interop Portal

An enterprise-grade **Clinical EHR Workstation**, **Real-Time Biomedical Telemetry Monitor**, **CPOE Drug-Interaction & Pharmacokinetics Safety Guard**, and **HL7 FHIR R4 Interoperability Portal** engineered with React 19, TypeScript, Tailwind CSS v4, and deterministic pure-TypeScript clinical computation engines.

> **Synthetic Cohort Notice:** All patient charts, vital signs, allergies, and prescriptions in this live workstation are 100% synthetic clinical training datasets containing zero real Protected Health Information (PHI).

## Live Architecture Highlights

### 1. Authentic 3-Column Clinical EHR Shell (Epic Modern × Apple Health)
- **Left Column — Inpatient Ward Queue:** Dynamically sorted by **Royal College of Physicians (RCP) NEWS2 Acuity** (`Critical -> Stable`) with instant search, acuity filtering, MRN/bed tags, vitals glance, and allergy safety badges.
- **Center Column — Live Biomedical Monitor & Clinical Chart:**
  - HiDPI HTML5 `<canvas>` streaming dual-channel **Lead-II ECG (Gaussian P-QRS-T complex)** and **SpO2 Photoplethysmogram (dicrotic notch PPG)** using an authentic medical oscilloscope sweep bar.
  - Switchable rhythm presets (*Normal Sinus*, *Sinus Tachycardia*, *Atrial Fibrillation*, *ST-Elevation Alert*) and an interactive **Vitals Stress Simulator** that recalculates RCP NEWS2 and ward acuity ordering in real time.
  - Patient Banner with **Cockcroft-Gault Creatinine Clearance (`CrCl mL/min`)**, 7-parameter RCP NEWS2 escalation breakdown, serial SVG **Lab Trend Sparklines** (with normal reference shading + UTF-8 BOM CSV export), and editable **Structured SOAP Clinical Notes**.
- **Right Column — CPOE Safety Guard & HL7 FHIR R4 Portal:**
  - 24-drug RxNorm-coded Hospital Formulary with live **Drug-Drug Interaction** checks, **Beta-Lactam / NSAID / Sulfa Allergy Cross-Reactivity**, **Weight-Based Dosing (`mg/kg/day`)**, and **Cockcroft-Gault Renal Dose Adjustment** alerts.
  - **Clinical Decision Support (CDS) Hard-Stop Modal** intercepting Major/Critical orders and requiring specialist override justification before signing.
  - Live **HL7 FHIR R4 `Bundle` (`type: "collection"`) Inspector** with schema validation, resource filtering, safe syntax highlighting, 1-click Copy JSON, `.fhir.json` download, and formal **A4 Printable e-Prescription**.
- **Global & Accessibility Ready:** Bilingual **EN / VI** instant toggle (default English), optional **Night-Shift Clinical Dark Mode**, strict Content-Security-Policy, and responsive desktop/mobile layout.

## Pure-TypeScript Clinical Computation Engines (`src/engines/`)

| Engine | Clinical Standard / Algorithm |
| --- | --- |
| `triageNews2Engine.ts` | Royal College of Physicians **NEWS2** (`0–20` scoring, SpO2 **Scale 1 & Scale 2 COPD**, single-parameter red score `Low-Medium` escalation, MAP, acuity ranking) |
| `waveformEngine.ts` | Continuous periodic Gaussian **Lead-II ECG P-QRS-T** (incl. AFib irregular R-R + f-waves & STEMI J-point elevation) + **SpO2 PPG** pulse transit & dicrotic notch |
| `drugInteractionEngine.ts` | Bidirectional **Drug-Drug Interaction** matrix, **Allergy Cross-Reactivity** graph, **Cockcroft-Gault `CrCl`**, renal thresholds & **`mg/kg/day`** dosing validator |
| `fhirExportEngine.ts` | Spec-compliant **HL7 FHIR R4 `Bundle`** (`Patient`, `Encounter`, LOINC `Observation`, `AllergyIntolerance`, RxNorm `MedicationRequest`), schema validator, & formula-safe **UTF-8 BOM CSV** export |

## Quick Start

```bash
npm ci
npm test        # Runs 70 Vitest clinical engine unit tests
npm run dev     # Starts local Vite clinical workstation
npm run build   # Strict TypeScript check + production bundle
```

## Engineering & Security Standards
- Strict CSP (`default-src 'self'`, zero `unsafe-eval`, zero `dangerouslySetInnerHTML`, zero `innerHTML`).
- CSV export neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`) and preserves UTF-8 BOM (`0xFEFF`).
- Automated CI/CD via GitHub Actions running `npm ci && npm test && npm run build` prior to GitHub Pages deployment.

---

Built by **Truong Van Tinh** — Solution Architect & Senior Full-Stack Engineer ([github.com/tvt987](https://github.com/tvt987)).
