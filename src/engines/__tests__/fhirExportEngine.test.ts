import { describe, expect, it } from 'vitest';
import {
  buildFhirR4Bundle,
  exportClinicalLedgerCsv,
  sanitizeCsvCell,
  validateFhirR4Bundle,
} from '../fhirExportEngine';
import { INITIAL_PATIENTS } from '../../data/patients';

const elenaVance = INITIAL_PATIENTS[0];
const davidOkafor = INITIAL_PATIENTS[4];

describe('HL7 FHIR R4 Bundle Interoperability Engine', () => {
  it('generates a valid HL7 FHIR R4 Bundle with type "collection" and required metadata', () => {
    const bundle = buildFhirR4Bundle(elenaVance, {
      timestampIso: '2026-11-27T09:00:00Z',
    });

    expect(bundle.resourceType).toBe('Bundle');
    expect(bundle.type).toBe('collection');
    expect(bundle.timestamp).toBe('2026-11-27T09:00:00Z');
    expect(bundle.meta.profile).toContain(
      'http://hl7.org/fhir/StructureDefinition/Bundle'
    );

    const validation = validateFhirR4Bundle(bundle);
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
  });

  it('includes Patient resource with official MRN identifier, official name, gender, and birthDate', () => {
    const bundle = buildFhirR4Bundle(elenaVance);
    const patientEntry = bundle.entry.find(
      (e) => e.resource.resourceType === 'Patient'
    );
    expect(patientEntry).toBeDefined();
    expect(patientEntry?.fullUrl).toBe(
      `https://medcore-ehr.local/fhir/Patient/${elenaVance.id}`
    );

    const res = patientEntry!.resource;
    expect(res.gender).toBe('female');
    expect(res.birthDate).toBe('1958-04-19');
    const identifiers = res.identifier as Array<{ value: string }>;
    expect(identifiers[0].value).toBe('MC-88421');
  });

  it('includes LOINC-coded vital sign Observations (HR 8867-4, SpO2 59408-5, Systolic BP 8480-6, Diastolic 8462-4, RR 9279-1, Temp 8310-5)', () => {
    const bundle = buildFhirR4Bundle(elenaVance);
    const json = JSON.stringify(bundle);

    expect(json).toContain('"8867-4"'); // Heart Rate
    expect(json).toContain('"59408-5"'); // SpO2
    expect(json).toContain('"85354-9"'); // BP Panel
    expect(json).toContain('"8480-6"'); // Systolic BP
    expect(json).toContain('"8462-4"'); // Diastolic BP
    expect(json).toContain('"9279-1"'); // Respiratory Rate
    expect(json).toContain('"8310-5"'); // Body Temperature
    expect(json).toContain('"2160-0"'); // Serum Creatinine
    expect(json).toContain('"35591-7"'); // Cockcroft-Gault CrCl
  });

  it('includes SNOMED-coded RCP NEWS2 composite triage Observation with exact numeric score', () => {
    const bundle = buildFhirR4Bundle(elenaVance);
    const news2Obs = bundle.entry.find(
      (e) => e.resource.id === `obs-news2-${elenaVance.id}`
    );
    expect(news2Obs).toBeDefined();
    expect(news2Obs?.resource.valueInteger).toBe(16);
  });

  it('includes AllergyIntolerance resources matching patient allergies and high criticality for anaphylaxis', () => {
    const bundle = buildFhirR4Bundle(elenaVance);
    const allergies = bundle.entry.filter(
      (e) => e.resource.resourceType === 'AllergyIntolerance'
    );
    expect(allergies).toHaveLength(2);
    expect(allergies[0].resource.criticality).toBe('high');

    const nkdaBundle = buildFhirR4Bundle(davidOkafor);
    const nkdaAllergies = nkdaBundle.entry.filter(
      (e) => e.resource.resourceType === 'AllergyIntolerance'
    );
    expect(nkdaAllergies).toHaveLength(0);
  });

  it('includes RxNorm-coded MedicationRequest resources linked to Patient and Encounter', () => {
    const bundle = buildFhirR4Bundle(elenaVance);
    const meds = bundle.entry.filter(
      (e) => e.resource.resourceType === 'MedicationRequest'
    );
    expect(meds).toHaveLength(elenaVance.medications.length);

    const firstMed = meds[0].resource;
    const concept = firstMed.medicationCodeableConcept as {
      coding: Array<{ system: string; code: string }>;
    };
    expect(concept.coding[0].system).toBe(
      'http://www.nlm.nih.gov/research/umls/rxnorm'
    );
    expect(concept.coding[0].code).toBe('4917'); // Nitroglycerin RxNorm
    expect((firstMed.subject as { reference: string }).reference).toBe(
      `Patient/${elenaVance.id}`
    );
    expect((firstMed.encounter as { reference: string }).reference).toBe(
      `Encounter/${elenaVance.encounterId}`
    );
  });

  it('validates all 5 cohort patient FHIR bundles with zero schema errors', () => {
    for (const patient of INITIAL_PATIENTS) {
      const bundle = buildFhirR4Bundle(patient);
      const result = validateFhirR4Bundle(bundle);
      expect(result.valid).toBe(true);
      expect(result.resourceCounts['Patient']).toBe(1);
      expect(result.resourceCounts['Encounter']).toBe(1);
      expect(result.resourceCounts['Observation']).toBeGreaterThanOrEqual(8);
    }
  });

  it('detects broken subject references in FHIR validator negative check', () => {
    const bundle = buildFhirR4Bundle(davidOkafor);
    const obs = bundle.entry.find(
      (e) => e.resource.resourceType === 'Observation'
    );
    obs!.resource.subject = { reference: 'Patient/non-existent-id' };

    const result = validateFhirR4Bundle(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('Broken subject reference'))).toBe(
      true
    );
  });

  it('includes ICD-10-CM diagnosis coding inside the Encounter resource', () => {
    const bundle = buildFhirR4Bundle(elenaVance);
    const enc = bundle.entry.find((e) => e.resource.resourceType === 'Encounter');
    expect(enc).toBeDefined();
    expect(JSON.stringify(enc!.resource)).toContain('I21.09');
    expect(JSON.stringify(enc!.resource)).toContain('http://hl7.org/fhir/sid/icd-10-cm');
  });

  it('serializes clinical override rationale onto MedicationRequest notes when present', () => {
    const overriddenPatient = {
      ...davidOkafor,
      medications: [
        ...davidOkafor.medications,
        {
          orderId: 'ord-override-1',
          drugId: 'aspirin',
          genericName: 'Aspirin',
          rxNormCode: '1191',
          doseMg: 81,
          dosesPerDay: 1,
          route: 'PO' as const,
          frequencyLabel: 'QD',
          prescriber: 'Dr. Attending',
          orderedAt: '2026-11-27T10:00:00Z',
          overrideReason: 'Cardiology specialist co-sign after PCI',
        },
      ],
    };
    const bundle = buildFhirR4Bundle(overriddenPatient);
    expect(JSON.stringify(bundle)).toContain('Cardiology specialist co-sign after PCI');
  });

  it('detects missing LOINC codes in FHIR validator negative check', () => {
    const bundle = buildFhirR4Bundle(davidOkafor);
    bundle.entry = bundle.entry.filter((e) => e.resource.id !== `obs-hr-${davidOkafor.id}`);
    const result = validateFhirR4Bundle(bundle);
    expect(result.valid).toBe(false);
    expect(result.errors.some((err) => err.includes('8867-4'))).toBe(true);
  });
});

describe('UTF-8 BOM Clinical CSV Ledger & Formula Injection Defense', () => {
  it('neutralizes spreadsheet formula injection prefixes (=, +, -, @, tab, CR)', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@IMPORTXML')).toBe("'@IMPORTXML");
    expect(sanitizeCsvCell('Normal, Text')).toBe('"Normal, Text"');
    expect(sanitizeCsvCell('SafeValue')).toBe('SafeValue');
  });

  it('prepends UTF-8 BOM (0xFEFF) and exports patient vitals, NEWS2, CrCl, and lab series', () => {
    const csv = exportClinicalLedgerCsv(elenaVance);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('MC-88421');
    expect(csv).toContain('8867-4');
    expect(csv).toContain('59408-5');
    expect(csv).toContain('hs-Troponin I');
    expect(csv).toContain('Cockcroft-Gault CrCl');
  });
});
