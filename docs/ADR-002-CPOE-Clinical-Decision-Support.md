# ADR-002: Deterministic CPOE Clinical Decision Support & Verified 1-Click Auto-Substitution

- **Status:** Accepted
- **Date:** 2026-11-27
- **Author:** Truong Van Tinh (Principal Solution Architect)
- **System:** MedCore Clinical EHR v2.0 (CPOE Safety Guard & FastAPI CDS Service)

## 1. Context

Computerized Physician Order Entry (CPOE) systems routinely suffer from two opposing clinical safety failures:
1. **Under-Alerting (Missed Hazards):** Failing to intercept fatal drug-drug interactions (e.g., *Sildenafil + Nitroglycerin* refractory hypotension, *Warfarin + Aspirin* intracranial/GI hemorrhage), beta-lactam R1 side-chain allergy cross-reactivity, or renal contraindications (*Metformin* in CKD Stage 4 `CrCl < 30 mL/min`).
2. **Alert Fatigue (Over-Interruptive Dead Ends):** Presenting clinicians with red blocking modals that offer no immediate actionable path forward, causing override rates above 70% in real inpatient wards and increasing prescribing latency during high-acuity rounds.

Additionally, delegating deterministic pharmacological safety checks to stochastic LLMs introduces unacceptable hallucination risk for life-critical dosing and contraindication logic.

## 2. Decision

We implement a **100% deterministic, rule-driven CPOE Clinical Decision Support (CDS) engine** in both `src/engines/drugInteractionEngine.ts` and `backend/medcore_api/clinical.py`, enhanced with a **Closed-Loop 1-Click Verified Safe Clinical Auto-Substitute** workflow.

### 2.1 Four-Pillar Deterministic Safety Evaluation
Every candidate medication order is evaluated synchronously across four orthogonal clinical checks:
1. **Bidirectional Drug-Drug Interaction (DDI) Matrix:** Symmetric rule matching (`(A, B)` and `(B, A)`) classified into `major`, `moderate`, and `minor` severities with explicit pharmacological mechanisms (e.g., CYP3A4/OATP1B1 inhibition for *Clarithromycin + Simvastatin*, NO/cGMP synergy for *Sildenafil + Nitroglycerin*, aldosterone/K+ retention for *Lisinopril + Spironolactone*).
2. **Allergy & Structural Cross-Reactivity Graph:**
   - Direct drug-class contraindications (`Penicillin -> Amoxicillin / Piperacillin-Tazobactam`, `Sulfa -> TMP-SMX`).
   - R1 side-chain beta-lactam cross-reactivity (`Penicillin -> 1st-Gen Cephalosporin [Cephalexin]`) dynamically scaled by documented IgE anaphylaxis severity (`critical` vs `moderate`).
   - COX-1 cross-reactive hypersensitivity (`NSAID <-> Aspirin`).
3. **Cockcroft-Gault Renal Pharmacokinetics:** Real-time `CrCl = ((140 - age) * weightKg) / (72 * SCr) * (0.85 if female)` evaluated against drug-specific `renalContraindicatedBelowCrCl` (hard-stop) and `renalThresholdCrCl` (dose-adjust warning) boundaries.
4. **Weight-Based Dosing & Adult Ceiling Validator:** Computes single-dose `mg/kg`, `mg/kg/day`, therapeutic window classification (`subtherapeutic`, `therapeutic`, `supratherapeutic`), and hard adult daily ceiling (`exceeds_max_daily`).

### 2.2 Closed-Loop 1-Click Verified Auto-Substitution
Rather than displaying passive free-text hints inside the Hard-Stop Modal, the CDS engine executes a **closed-loop re-verification algorithm** (`findSafeClinicalSubstitute` / `_find_safe_substitute`):
1. Maps active allergy, DDI, and renal hazard rules to prioritized clinically indicated RxNorm formulary candidates (e.g., *Amoxicillin* + Penicillin allergy -> *Azithromycin* `RxNorm 18631`; *Aspirin* + Warfarin -> *Acetaminophen* `RxNorm 161`; *Sildenafil* + Nitroglycerin -> *Ranolazine* `RxNorm 35829`; *Metformin* + `CrCl < 30` -> *Linagliptin* `RxNorm 1100699`; *Spironolactone* + Lisinopril -> *Furosemide* `RxNorm 4603`).
2. **Re-runs the complete 4-pillar safety engine** on each candidate against the *specific patient's* live active medications, allergies, and Cockcroft-Gault CrCl.
3. Discards any candidate that triggers a new blocking hazard on that patient and ranks surviving options strictly by lowest residual severity (`clear < minor < moderate`).
4. Surfaces a 1-click **"Switch to Safe Alternative"** action inside the Hard-Stop Modal that substitutes the RxNorm drug, dose, and frequency in one click and re-evaluates live safety status.

### 2.3 Accountable Specialist Override Trail
When specialist clinical judgment requires overriding a Hard-Stop alert (e.g., dual antithrombotic therapy post-mechanical valve replacement), the clinician must document a mandatory override justification (`>= 6` characters). The justification is persisted on the active order, printed on the formal A4 e-Prescription, and serialized into the HL7 FHIR R4 `MedicationRequest.note` field for medico-legal auditability.

## 3. Consequences

### Positive
- **Zero Hallucination Surface:** 100% deterministic, reproducible, sub-millisecond evaluation suitable for regulated clinical decision support.
- **Reduced Alert Fatigue & Faster Resolution:** Clinicians resolve Major/Critical hard-stops in a single click with pre-verified safe RxNorm alternatives instead of manually guessing substitutes and triggering secondary alerts.
- **Full Auditability:** Both safe switches and documented overrides flow transparently into the live HL7 FHIR R4 Bundle.

### Trade-offs & Mitigations
- **Curated Formulary Scope:** A 30-drug inpatient formulary covers high-alert ICU/Cardiology/Internal Medicine scenarios rather than the full 100,000+ RxNorm catalog. The normalized RxNorm data schema and `FORMULARY_BY_ID` abstraction allow seamless backing by First Databank (FDB), Medi-Span, or PostgreSQL knowledge tables in enterprise deployments without modifying the CDS evaluation contract.
