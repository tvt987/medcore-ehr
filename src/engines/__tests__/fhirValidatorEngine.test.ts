import { describe, expect, it } from 'vitest';
import {
  autoRepairFhirR4Bundle,
  buildInvalidDemoFhirBundle,
  validateFhirR4BundleStrict,
} from '../fhirValidatorEngine';
import { buildFhirR4Bundle } from '../fhirExportEngine';
import { INITIAL_PATIENTS } from '../../data/patients';

const elena = INITIAL_PATIENTS[0];
const david = INITIAL_PATIENTS[4];

describe('Interactive HL7 FHIR R4 Strict Validator & 1-Click Auto-Repair Engine', () => {
  it('validates clean MedCore generated HL7 FHIR R4 bundles with 0 errors and 0 warnings', () => {
    for (const pat of INITIAL_PATIENTS) {
      const bundle = buildFhirR4Bundle(pat, { timestampIso: pat.soapNote.updatedAt });
      const report = validateFhirR4BundleStrict(JSON.stringify(bundle));
      expect(report.valid).toBe(true);
      expect(report.errorCount).toBe(0);
      expect(report.warningCount).toBe(0);
      expect(report.resourceCounts['Patient']).toBe(1);
    }
  });

  it('catches malformed JSON syntax with FHIRPath "$" and error severity', () => {
    const report = validateFhirR4BundleStrict('{ "resourceType": "Bundle", bad json');
    expect(report.valid).toBe(false);
    expect(report.errorCount).toBe(1);
    expect(report.issues[0].fhirPath).toBe('$');
    expect(report.issues[0].code).toBe('json-syntax');
  });

  it('detects wrong root resourceType at FHIRPath "Bundle.resourceType"', () => {
    const bundle = buildFhirR4Bundle(david) as unknown as Record<string, unknown>;
    bundle.resourceType = 'DocumentManifest';
    const report = validateFhirR4BundleStrict(bundle);
    expect(report.valid).toBe(false);
    expect(
      report.issues.some(
        (i) => i.fhirPath === 'Bundle.resourceType' && i.severity === 'error'
      )
    ).toBe(true);
  });

  it('detects missing Patient.id at exact FHIRPath "Bundle.entry[0].resource.id"', () => {
    const bundle = structuredClone(buildFhirR4Bundle(david));
    bundle.entry[0].resource.id = '';
    const report = validateFhirR4BundleStrict(bundle);
    expect(report.valid).toBe(false);
    expect(
      report.issues.some(
        (i) => i.fhirPath === 'Bundle.entry[0].resource.id' && i.code === 'missing-resource-id'
      )
    ).toBe(true);
  });

  it('enforces Observation.code.coding[0].system === "http://loinc.org" with exact FHIRPath', () => {
    const bundle = structuredClone(buildFhirR4Bundle(david));
    const obsIdx = bundle.entry.findIndex(
      (e) => e.resource.resourceType === 'Observation'
    );
    const code = bundle.entry[obsIdx].resource.code as {
      coding: Array<{ system: string }>;
    };
    code.coding[0].system = 'http://broken-terminology.org';

    const report = validateFhirR4BundleStrict(bundle);
    expect(report.valid).toBe(false);
    expect(
      report.issues.some(
        (i) =>
          i.fhirPath === `Bundle.entry[${obsIdx}].resource.code.coding[0].system` &&
          i.code === 'invalid-loinc-system'
      )
    ).toBe(true);
  });

  it('enforces valid FHIR R4 MedicationRequest.status and RxNorm coding system', () => {
    const bundle = structuredClone(buildFhirR4Bundle(elena));
    const medIdx = bundle.entry.findIndex(
      (e) => e.resource.resourceType === 'MedicationRequest'
    );
    bundle.entry[medIdx].resource.status = 'invalid_rx_status';
    const concept = bundle.entry[medIdx].resource.medicationCodeableConcept as {
      coding: Array<{ system: string }>;
    };
    concept.coding[0].system = 'http://unknown-drugs.local';

    const report = validateFhirR4BundleStrict(bundle);
    expect(report.valid).toBe(false);
    expect(
      report.issues.some(
        (i) =>
          i.fhirPath === `Bundle.entry[${medIdx}].resource.status` &&
          i.code === 'invalid-medication-request-status'
      )
    ).toBe(true);
    expect(
      report.issues.some(
        (i) =>
          i.fhirPath ===
            `Bundle.entry[${medIdx}].resource.medicationCodeableConcept.coding[0].system` &&
          i.code === 'invalid-rxnorm-system'
      )
    ).toBe(true);
  });

  it('catches broken subject.reference referential integrity errors', () => {
    const bundle = structuredClone(buildFhirR4Bundle(elena));
    const obsIdx = bundle.entry.findIndex(
      (e) => e.resource.resourceType === 'Observation'
    );
    bundle.entry[obsIdx].resource.subject = { reference: 'Patient/ghost-404' };

    const report = validateFhirR4BundleStrict(bundle);
    expect(report.valid).toBe(false);
    expect(
      report.issues.some(
        (i) =>
          i.fhirPath === `Bundle.entry[${obsIdx}].resource.subject.reference` &&
          i.code === 'broken-reference'
      )
    ).toBe(true);
  });

  it('distinguishes warnings from blocking errors (valid = true when only warnings exist)', () => {
    const bundle = structuredClone(buildFhirR4Bundle(david)) as unknown as Record<
      string,
      unknown
    >;
    delete bundle.timestamp;
    bundle.meta = { profile: [] };

    const report = validateFhirR4BundleStrict(bundle);
    expect(report.valid).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBeGreaterThanOrEqual(2);
    expect(report.issues.every((i) => i.severity === 'warning')).toBe(true);
  });

  it('buildInvalidDemoFhirBundle injects all 5 showcase clinical/schema errors', () => {
    const invalidDemo = buildInvalidDemoFhirBundle(elena);
    const report = validateFhirR4BundleStrict(invalidDemo);

    expect(report.valid).toBe(false);
    expect(report.errorCount).toBeGreaterThanOrEqual(5);
    const codes = new Set(report.issues.map((i) => i.code));
    expect(codes.has('invalid-resource-type')).toBe(true);
    expect(codes.has('missing-resource-id')).toBe(true);
    expect(codes.has('invalid-loinc-system')).toBe(true);
    expect(codes.has('invalid-medication-request-status')).toBe(true);
    expect(codes.has('broken-reference')).toBe(true);
  });

  it('1-Click Auto-Repair fixes every injected error and produces a 100% VALID R4 bundle', () => {
    const invalidDemo = buildInvalidDemoFhirBundle(elena);
    const before = validateFhirR4BundleStrict(invalidDemo);
    expect(before.valid).toBe(false);

    const repair = autoRepairFhirR4Bundle(JSON.stringify(invalidDemo, null, 2), elena);
    expect(repair.appliedFixes.length).toBeGreaterThanOrEqual(5);
    expect(repair.validationAfter.valid).toBe(true);
    expect(repair.validationAfter.errorCount).toBe(0);
    expect(repair.validationAfter.warningCount).toBe(0);

    // Re-validate serialized JSON independently
    const secondPass = validateFhirR4BundleStrict(repair.repairedJson);
    expect(secondPass.valid).toBe(true);
    expect(secondPass.errorCount).toBe(0);
  });

  it('1-Click Auto-Repair recovers cleanly from syntactically broken JSON using active patient chart', () => {
    const repair = autoRepairFhirR4Bundle('{ not valid json !!!', elena);
    expect(repair.validationAfter.valid).toBe(true);
    expect(repair.validationAfter.errorCount).toBe(0);
    expect(repair.appliedFixes[0]).toContain('Rebuilt');
  });
});
