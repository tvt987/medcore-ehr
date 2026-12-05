import { describe, expect, it } from 'vitest';
import GOLDEN from '../../../tests/golden_vectors.json';
import { INITIAL_PATIENTS } from '../../data/patients';
import {
  calculateCockcroftGaultCrCl,
  evaluateCpoeOrder,
} from '../drugInteractionEngine';
import {
  buildFhirR4Bundle,
  createZeroPhiAuditEvent,
  validateFhirR4Bundle,
} from '../fhirExportEngine';
import {
  toFhirOperationOutcome,
  validateFhirR4BundleStrict,
} from '../fhirValidatorEngine';
import { calculateNews2 } from '../triageNews2Engine';
import type {
  ActiveMedicationOrder,
  AllergyRecord,
  BiologicalSex,
  ConsciousnessLevel,
  PatientRecord,
  SpO2Scale,
} from '../types';

function buildSyntheticPatientFromContext(ctx: {
  age_years: number;
  sex: string;
  weight_kg: number;
  serum_creatinine_mg_dl: number;
  allergies?: Array<{
    id: string;
    substance: string;
    allergen_class: string;
    reaction: string;
    severity: string;
    snomed_code: string;
  }>;
  medications?: Array<{
    order_id: string;
    drug_id: string;
    generic_name: string;
    rxnorm_code: string;
    dose_mg: number;
    doses_per_day: number;
    route: string;
    frequency_label: string;
  }>;
}): PatientRecord {
  const allergies: AllergyRecord[] = (ctx.allergies ?? []).map((a) => ({
    id: a.id,
    substance: a.substance,
    allergenClass: a.allergen_class as AllergyRecord['allergenClass'],
    reaction: a.reaction,
    severity: a.severity as AllergyRecord['severity'],
    recordedDate: '2026-11-27',
    snomedCode: a.snomed_code,
  }));

  const medications: ActiveMedicationOrder[] = (ctx.medications ?? []).map((m) => ({
    orderId: m.order_id,
    drugId: m.drug_id,
    genericName: m.generic_name,
    rxNormCode: m.rxnorm_code,
    doseMg: m.dose_mg,
    dosesPerDay: m.doses_per_day,
    route: m.route as ActiveMedicationOrder['route'],
    frequencyLabel: m.frequency_label,
    prescriber: 'Dr. Truong Van Tinh, MD',
    orderedAt: '2026-11-27T08:00:00Z',
  }));

  return {
    ...INITIAL_PATIENTS[0],
    id: 'pat-golden-ctx',
    ageYears: ctx.age_years,
    sex: ctx.sex as BiologicalSex,
    weightKg: ctx.weight_kg,
    serumCreatinineMgDl: ctx.serum_creatinine_mg_dl,
    allergies,
    medications,
  };
}

describe('Cross-Language Golden Vectors Parity (FE TypeScript vs tests/golden_vectors.json)', () => {
  it('matches all 7-parameter RCP NEWS2 scores and clinical risk tiers exactly', () => {
    for (const vec of GOLDEN.news2_vectors) {
      const v = vec.vitals;
      const res = calculateNews2({
        respirationRate: v.respiration_rate,
        spo2: v.spo2,
        spo2Scale: v.spo2_scale as SpO2Scale,
        supplementalO2: v.supplemental_o2,
        systolicBp: v.systolic_bp,
        diastolicBp: v.diastolic_bp,
        heartRate: v.heart_rate,
        etco2MmHg: v.etco2_mmhg,
        consciousness: v.consciousness as ConsciousnessLevel,
        temperatureC: v.temperature_c,
      });

      expect(res.totalScore, vec.id).toBe(vec.expected.total_score);
      expect(res.riskLevel, vec.id).toBe(vec.expected.risk_level);
      expect(res.hasSingleRedScore, vec.id).toBe(vec.expected.has_single_red_score);
      expect(res.meanArterialPressure, vec.id).toBe(vec.expected.mean_arterial_pressure);
      expect(res.breakdown, vec.id).toEqual({
        respirationRate: vec.expected.breakdown.respiration_rate,
        spo2: vec.expected.breakdown.spo2,
        supplementalO2: vec.expected.breakdown.supplemental_o2,
        systolicBp: vec.expected.breakdown.systolic_bp,
        heartRate: vec.expected.breakdown.heart_rate,
        consciousness: vec.expected.breakdown.consciousness,
        temperatureC: vec.expected.breakdown.temperature_c,
      });
    }
  });

  it('matches Cockcroft-Gault CrCl and deterministically blocks Metformin when CrCl < 30 mL/min', () => {
    for (const vec of GOLDEN.cockcroft_gault_vectors) {
      const inp = vec.input;
      const renal = calculateCockcroftGaultCrCl(
        inp.age_years,
        inp.weight_kg,
        inp.serum_creatinine_mg_dl,
        inp.sex as BiologicalSex
      );
      expect(renal.creatinineClearanceMlMin, vec.id).toBe(
        vec.expected.creatinine_clearance_ml_min
      );
      expect(renal.isRenallyImpaired, vec.id).toBe(vec.expected.is_renally_impaired);
      expect(renal.isSevereImpairment, vec.id).toBe(vec.expected.is_severe_impairment);

      const pat = buildSyntheticPatientFromContext({
        age_years: inp.age_years,
        sex: inp.sex as BiologicalSex,
        weight_kg: inp.weight_kg,
        serum_creatinine_mg_dl: inp.serum_creatinine_mg_dl,
      });
      const cpoe = evaluateCpoeOrder(pat, 'metformin');
      expect(cpoe.hasBlockingAlert, vec.id).toBe(vec.expected.metformin_blocked);
      expect(cpoe.renalAlert?.severity ?? null, vec.id).toBe(
        vec.expected.renal_alert_severity
      );
      expect(cpoe.safeSubstitute?.targetDrugId ?? null, vec.id).toBe(
        vec.expected.safe_substitute_id
      );
    }
  });

  it('enforces bidirectional CPOE DDI & allergy safety blocks and verified RxNorm substitutes', () => {
    for (const vec of GOLDEN.cpoe_safety_vectors) {
      const pat = buildSyntheticPatientFromContext(vec.patient_context);
      const report = evaluateCpoeOrder(pat, vec.candidate_drug_id);

      expect(report.hasBlockingAlert, vec.id).toBe(vec.expected.has_blocking_alert);
      expect(report.highestSeverity, vec.id).toBe(vec.expected.highest_severity);
      if (vec.expected.ddi_rule_id) {
        expect(
          report.drugInteractions.some((d) => d.ruleId === vec.expected.ddi_rule_id),
          vec.id
        ).toBe(true);
      }
      if (vec.expected.allergy_match_type) {
        expect(report.allergyAlerts[0]?.matchType, vec.id).toBe(
          vec.expected.allergy_match_type
        );
      }
      expect(report.safeSubstitute?.targetDrugId ?? null, vec.id).toBe(
        vec.expected.safe_substitute_id
      );
    }
  });

  it('exports valid HL7 FHIR R4 Bundle (collection) and canonical OperationOutcome on failure', () => {
    const inv = GOLDEN.fhir_r4_invariants;
    const patient = INITIAL_PATIENTS.find((p) => p.id === inv.patient_id)!;
    const bundle = buildFhirR4Bundle(patient, {
      timestampIso: '2026-12-05T10:00:00Z',
    });

    expect(bundle.resourceType).toBe(inv.bundle_resource_type);
    expect(bundle.type).toBe(inv.bundle_type);
    expect(bundle.meta.profile).toContain(inv.bundle_profile);
    expect(validateFhirR4Bundle(bundle).valid).toBe(true);

    const serialized = JSON.stringify(bundle);
    for (const code of inv.required_loinc_and_snomed_codes) {
      expect(serialized).toContain(`"${code}"`);
    }

    const strictInvalid = validateFhirR4BundleStrict(inv.invalid_bundle_payload);
    expect(strictInvalid.valid).toBe(false);
    const outcome = toFhirOperationOutcome(strictInvalid);
    expect(outcome.resourceType).toBe(inv.expected_operation_outcome.resourceType);
    expect(
      outcome.issue.filter((i) => i.severity === 'error').length
    ).toBeGreaterThanOrEqual(inv.expected_operation_outcome.min_error_issues);
  });

  it('enforces Zero-PHI structured audit records (phi_logged: false, zero raw identifiers)', () => {
    const z = GOLDEN.zero_phi_audit_invariants;
    const audit = createZeroPhiAuditEvent({
      auditRequestId: 'audit-golden-001',
      action: 'POST:/api/v1/cds/check-order',
      statusCode: 200,
      clinicalOutcome: `BLOCKED_METFORMIN_${z.sample_phi_input.mrn}_${z.sample_phi_input.birth_date}_${z.sample_phi_input.ssn}`,
      timestampIso: '2026-12-05T10:00:00Z',
    });

    expect(audit.phi_logged).toBe(z.expected_phi_logged);
    const rawJson = JSON.stringify(audit);
    for (const forbidden of z.forbidden_plaintext_tokens) {
      expect(rawJson).not.toContain(forbidden);
    }
  });
});
