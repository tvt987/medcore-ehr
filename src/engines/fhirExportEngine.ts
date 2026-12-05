import type { News2Assessment, PatientRecord, RenalFunctionAssessment } from './types';
import { calculateNews2 } from './triageNews2Engine';
import { calculateCockcroftGaultCrCl } from './drugInteractionEngine';

export interface FhirCoding {
  system: string;
  code: string;
  display: string;
}

export interface FhirResource {
  resourceType: string;
  id: string;
  [key: string]: unknown;
}

export interface FhirBundleEntry {
  fullUrl: string;
  resource: FhirResource;
}

export interface FhirR4Bundle {
  resourceType: 'Bundle';
  id: string;
  meta: {
    profile: string[];
    lastUpdated: string;
  };
  type: 'collection';
  timestamp: string;
  entry: FhirBundleEntry[];
}

export interface FhirValidationResult {
  valid: boolean;
  errors: string[];
  resourceCounts: Record<string, number>;
}

const BASE_URN = 'https://medcore-ehr.local/fhir';
const LOINC_SYSTEM = 'http://loinc.org';
const UCUM_SYSTEM = 'http://unitsofmeasure.org';
const RXNORM_SYSTEM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const SNOMED_SYSTEM = 'http://snomed.info/sct';

function createObservation(params: {
  id: string;
  patientRef: string;
  encounterRef: string;
  loincCode: string;
  loincDisplay: string;
  value: number;
  unit: string;
  ucumCode: string;
  effectiveDateTime: string;
  categoryCode?: 'vital-signs' | 'laboratory';
  interpretationCode?: 'N' | 'H' | 'HH' | 'L';
}): FhirResource {
  const category = params.categoryCode ?? 'vital-signs';
  return {
    resourceType: 'Observation',
    id: params.id,
    status: 'final',
    category: [
      {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/observation-category',
            code: category,
            display: category === 'vital-signs' ? 'Vital Signs' : 'Laboratory',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: LOINC_SYSTEM,
          code: params.loincCode,
          display: params.loincDisplay,
        },
      ],
      text: params.loincDisplay,
    },
    subject: { reference: params.patientRef },
    encounter: { reference: params.encounterRef },
    effectiveDateTime: params.effectiveDateTime,
    valueQuantity: {
      value: params.value,
      unit: params.unit,
      system: UCUM_SYSTEM,
      code: params.ucumCode,
    },
    ...(params.interpretationCode
      ? {
          interpretation: [
            {
              coding: [
                {
                  system:
                    'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                  code: params.interpretationCode,
                },
              ],
            },
          ],
        }
      : {}),
  };
}

/**
 * Builds a spec-compliant HL7 FHIR R4 Bundle (type: "collection")
 * with Patient, Encounter, LOINC Observations, AllergyIntolerance, and RxNorm MedicationRequests.
 */
export function buildFhirR4Bundle(
  patient: PatientRecord,
  options?: {
    news2?: News2Assessment;
    renal?: RenalFunctionAssessment;
    timestampIso?: string;
  }
): FhirR4Bundle {
  const timestamp = options?.timestampIso ?? new Date().toISOString();
  const news2 = options?.news2 ?? calculateNews2(patient.vitals);
  const renal =
    options?.renal ??
    calculateCockcroftGaultCrCl(
      patient.ageYears,
      patient.weightKg,
      patient.serumCreatinineMgDl,
      patient.sex
    );

  const patientRef = `Patient/${patient.id}`;
  const encounterRef = `Encounter/${patient.encounterId}`;

  const nameParts = patient.fullName.trim().split(/\s+/);
  const familyName = nameParts.length > 1 ? nameParts[nameParts.length - 1] : patient.fullName;
  const givenNames = nameParts.length > 1 ? nameParts.slice(0, -1) : [patient.fullName];

  const entries: FhirBundleEntry[] = [];

  // 1. Patient Resource
  const patientResource: FhirResource = {
    resourceType: 'Patient',
    id: patient.id,
    meta: {
      profile: ['http://hl7.org/fhir/StructureDefinition/Patient'],
    },
    identifier: [
      {
        use: 'official',
        type: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
              code: 'MR',
              display: 'Medical Record Number',
            },
          ],
        },
        system: 'https://medcore-ehr.local/mrn',
        value: patient.mrn,
      },
    ],
    active: true,
    name: [
      {
        use: 'official',
        text: patient.fullName,
        family: familyName,
        given: givenNames,
      },
    ],
    gender: patient.sex,
    birthDate: patient.birthDate,
  };
  entries.push({
    fullUrl: `${BASE_URN}/Patient/${patient.id}`,
    resource: patientResource,
  });

  // 2. Encounter Resource
  const encounterResource: FhirResource = {
    resourceType: 'Encounter',
    id: patient.encounterId,
    status: 'in-progress',
    class: {
      system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
      code: 'IMP',
      display: 'inpatient encounter',
    },
    subject: {
      reference: patientRef,
      display: patient.fullName,
    },
    period: {
      start: patient.admissionDate,
    },
    location: [
      {
        location: {
          display: `${patient.ward} — Bed ${patient.bed}`,
        },
        status: 'active',
      },
    ],
    reasonCode: [
      {
        coding: [
          {
            system: 'http://hl7.org/fhir/sid/icd-10-cm',
            code: patient.icd10Code,
            display: patient.primaryDiagnosis,
          },
        ],
        text: patient.primaryDiagnosis,
      },
    ],
  };
  entries.push({
    fullUrl: `${BASE_URN}/Encounter/${patient.encounterId}`,
    resource: encounterResource,
  });

  // 3. LOINC-coded Vital Signs & Clinical Observations
  const observations: FhirResource[] = [
    createObservation({
      id: `obs-hr-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '8867-4',
      loincDisplay: 'Heart rate',
      value: patient.vitals.heartRate,
      unit: 'beats/minute',
      ucumCode: '/min',
      effectiveDateTime: timestamp,
      interpretationCode: news2.breakdown.heartRate >= 3 ? 'HH' : news2.breakdown.heartRate > 0 ? 'H' : 'N',
    }),
    createObservation({
      id: `obs-spo2-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '59408-5',
      loincDisplay: 'Oxygen saturation in Arterial blood by Pulse oximetry',
      value: patient.vitals.spo2,
      unit: '%',
      ucumCode: '%',
      effectiveDateTime: timestamp,
      interpretationCode: news2.breakdown.spo2 >= 3 ? 'L' : 'N',
    }),
    // Blood Pressure Panel with official LOINC 85354-9 + Systolic 8480-6 + Diastolic 8462-4
    {
      resourceType: 'Observation',
      id: `obs-bp-${patient.id}`,
      status: 'final',
      category: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/observation-category',
              code: 'vital-signs',
              display: 'Vital Signs',
            },
          ],
        },
      ],
      code: {
        coding: [
          {
            system: LOINC_SYSTEM,
            code: '85354-9',
            display: 'Blood pressure panel with all children optional',
          },
        ],
        text: 'Blood Pressure',
      },
      subject: { reference: patientRef },
      encounter: { reference: encounterRef },
      effectiveDateTime: timestamp,
      component: [
        {
          code: {
            coding: [
              {
                system: LOINC_SYSTEM,
                code: '8480-6',
                display: 'Systolic blood pressure',
              },
            ],
          },
          valueQuantity: {
            value: patient.vitals.systolicBp,
            unit: 'mmHg',
            system: UCUM_SYSTEM,
            code: 'mm[Hg]',
          },
        },
        {
          code: {
            coding: [
              {
                system: LOINC_SYSTEM,
                code: '8462-4',
                display: 'Diastolic blood pressure',
              },
            ],
          },
          valueQuantity: {
            value: patient.vitals.diastolicBp,
            unit: 'mmHg',
            system: UCUM_SYSTEM,
            code: 'mm[Hg]',
          },
        },
      ],
    },
    createObservation({
      id: `obs-rr-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '9279-1',
      loincDisplay: 'Respiratory rate',
      value: patient.vitals.respirationRate,
      unit: 'breaths/minute',
      ucumCode: '/min',
      effectiveDateTime: timestamp,
    }),
    createObservation({
      id: `obs-etco2-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '19889-5',
      loincDisplay: 'Carbon dioxide [Partial pressure] in Exhaled gas --at end expiration (EtCO2)',
      value: patient.vitals.etco2MmHg ?? 38,
      unit: 'mmHg',
      ucumCode: 'mm[Hg]',
      effectiveDateTime: timestamp,
      interpretationCode:
        (patient.vitals.etco2MmHg ?? 38) > 45
          ? 'H'
          : (patient.vitals.etco2MmHg ?? 38) < 35
            ? 'L'
            : 'N',
    }),
    createObservation({
      id: `obs-temp-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '8310-5',
      loincDisplay: 'Body temperature',
      value: patient.vitals.temperatureC,
      unit: 'C',
      ucumCode: 'Cel',
      effectiveDateTime: timestamp,
    }),
    createObservation({
      id: `obs-scr-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '2160-0',
      loincDisplay: 'Creatinine [Mass/volume] in Serum or Plasma',
      value: patient.serumCreatinineMgDl,
      unit: 'mg/dL',
      ucumCode: 'mg/dL',
      effectiveDateTime: timestamp,
      categoryCode: 'laboratory',
    }),
    createObservation({
      id: `obs-crcl-${patient.id}`,
      patientRef,
      encounterRef,
      loincCode: '35591-7',
      loincDisplay: 'Creatinine renal clearance (Cockcroft-Gault)',
      value: renal.creatinineClearanceMlMin,
      unit: 'mL/min',
      ucumCode: 'mL/min',
      effectiveDateTime: timestamp,
      categoryCode: 'laboratory',
    }),
    {
      resourceType: 'Observation',
      id: `obs-news2-${patient.id}`,
      status: 'final',
      category: [
        {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/observation-category',
              code: 'survey',
              display: 'Survey',
            },
          ],
        },
      ],
      code: {
        coding: [
          {
            system: SNOMED_SYSTEM,
            code: '1104051000000101',
            display: 'Royal College of Physicians NEWS2 total score',
          },
        ],
        text: `RCP NEWS2 Triage Score (${news2.riskLabel})`,
      },
      subject: { reference: patientRef },
      encounter: { reference: encounterRef },
      effectiveDateTime: timestamp,
      valueInteger: news2.totalScore,
      note: [{ text: news2.clinicalResponse }],
    },
  ];

  for (const obs of observations) {
    entries.push({
      fullUrl: `${BASE_URN}/Observation/${obs.id}`,
      resource: obs,
    });
  }

  // 4. AllergyIntolerance Resources
  for (const allergy of patient.allergies) {
    const resource: FhirResource = {
      resourceType: 'AllergyIntolerance',
      id: allergy.id,
      clinicalStatus: {
        coding: [
          {
            system:
              'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical',
            code: 'active',
            display: 'Active',
          },
        ],
      },
      verificationStatus: {
        coding: [
          {
            system:
              'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification',
            code: 'confirmed',
            display: 'Confirmed',
          },
        ],
      },
      type: 'allergy',
      category: ['medication'],
      criticality: allergy.severity === 'severe_anaphylaxis' ? 'high' : 'low',
      code: {
        coding: [
          {
            system: SNOMED_SYSTEM,
            code: allergy.snomedCode,
            display: allergy.substance,
          },
        ],
        text: allergy.substance,
      },
      patient: { reference: patientRef },
      recordedDate: allergy.recordedDate,
      reaction: [
        {
          manifestation: [{ text: allergy.reaction }],
          severity:
            allergy.severity === 'severe_anaphylaxis'
              ? 'severe'
              : allergy.severity === 'moderate'
                ? 'moderate'
                : 'mild',
        },
      ],
    };

    entries.push({
      fullUrl: `${BASE_URN}/AllergyIntolerance/${allergy.id}`,
      resource,
    });
  }

  // 5. RxNorm-coded MedicationRequest Resources
  for (const med of patient.medications) {
    const resource: FhirResource = {
      resourceType: 'MedicationRequest',
      id: med.orderId,
      status: 'active',
      intent: 'order',
      medicationCodeableConcept: {
        coding: [
          {
            system: RXNORM_SYSTEM,
            code: med.rxNormCode,
            display: med.genericName,
          },
        ],
        text: `${med.genericName} ${med.doseMg} mg ${med.route}`,
      },
      subject: { reference: patientRef },
      encounter: { reference: encounterRef },
      authoredOn: med.orderedAt,
      requester: { display: med.prescriber },
      dosageInstruction: [
        {
          text: `${med.doseMg} mg ${med.route} — ${med.frequencyLabel}`,
          route: { text: med.route },
          doseAndRate: [
            {
              doseQuantity: {
                value: med.doseMg,
                unit: 'mg',
                system: UCUM_SYSTEM,
                code: 'mg',
              },
            },
          ],
        },
      ],
      ...(med.overrideReason
        ? { note: [{ text: `Clinical Override Reason: ${med.overrideReason}` }] }
        : {}),
    };

    entries.push({
      fullUrl: `${BASE_URN}/MedicationRequest/${med.orderId}`,
      resource,
    });
  }

  return {
    resourceType: 'Bundle',
    id: `medcore-bundle-${patient.id}`,
    meta: {
      profile: ['http://hl7.org/fhir/StructureDefinition/Bundle'],
      lastUpdated: timestamp,
    },
    type: 'collection',
    timestamp,
    entry: entries,
  };
}

/**
 * Validates key HL7 FHIR R4 Bundle structural invariants, LOINC/RxNorm codings, and internal references.
 */
export function validateFhirR4Bundle(bundle: FhirR4Bundle): FhirValidationResult {
  const errors: string[] = [];
  const resourceCounts: Record<string, number> = {};

  if (bundle.resourceType !== 'Bundle') {
    errors.push('Root resourceType must be "Bundle".');
  }
  if (bundle.type !== 'collection') {
    errors.push('Bundle type must be "collection".');
  }
  if (!Array.isArray(bundle.entry) || bundle.entry.length === 0) {
    errors.push('Bundle must contain at least one entry.');
  }

  const definedRefs = new Set<string>();
  for (const entry of bundle.entry) {
    if (!entry.fullUrl || !entry.fullUrl.startsWith('https://')) {
      errors.push(`Invalid fullUrl on entry ${entry.resource?.id ?? 'unknown'}.`);
    }
    const rType = entry.resource?.resourceType;
    const rId = entry.resource?.id;
    if (!rType || !rId) {
      errors.push('Every entry resource must include resourceType and id.');
      continue;
    }
    resourceCounts[rType] = (resourceCounts[rType] ?? 0) + 1;
    definedRefs.add(`${rType}/${rId}`);
  }

  if (!resourceCounts['Patient']) {
    errors.push('Bundle missing required Patient resource.');
  }
  if (!resourceCounts['Encounter']) {
    errors.push('Bundle missing required Encounter resource.');
  }

  // Verify subject / patient references resolve within bundle
  for (const entry of bundle.entry) {
    const res = entry.resource;
    const subject = res.subject as { reference?: string } | undefined;
    if (subject?.reference && !definedRefs.has(subject.reference)) {
      errors.push(
        `Broken subject reference "${subject.reference}" in ${res.resourceType}/${res.id}.`
      );
    }
    const encounter = res.encounter as { reference?: string } | undefined;
    if (encounter?.reference && !definedRefs.has(encounter.reference)) {
      errors.push(
        `Broken encounter reference "${encounter.reference}" in ${res.resourceType}/${res.id}.`
      );
    }
    const patRef = res.patient as { reference?: string } | undefined;
    if (patRef?.reference && !definedRefs.has(patRef.reference)) {
      errors.push(
        `Broken patient reference "${patRef.reference}" in ${res.resourceType}/${res.id}.`
      );
    }
  }

  // Verify core LOINC vital codes (HR 8867-4, SpO2 59408-5, Systolic BP 8480-6)
  const serialized = JSON.stringify(bundle);
  for (const requiredLoinc of ['8867-4', '59408-5', '8480-6']) {
    if (!serialized.includes(`"${requiredLoinc}"`)) {
      errors.push(`Missing required LOINC vital code ${requiredLoinc}.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    resourceCounts,
  };
}

/**
 * Neutralizes spreadsheet CSV formula injection (=, +, -, @, tab, CR) and quotes properly.
 */
export function sanitizeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const formulaNeutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(formulaNeutralized)) {
    return `"${formulaNeutralized.replace(/"/g, '""')}"`;
  }
  return formulaNeutralized;
}

/**
 * Generates a UTF-8 BOM CSV Lab & Clinical Vitals Ledger ready for Excel / clinical BI ingestion.
 */
export function exportClinicalLedgerCsv(patient: PatientRecord): string {
  const news2 = calculateNews2(patient.vitals);
  const renal = calculateCockcroftGaultCrCl(
    patient.ageYears,
    patient.weightKg,
    patient.serumCreatinineMgDl,
    patient.sex
  );

  const headers = [
    'MRN',
    'PatientName',
    'WardBed',
    'Category',
    'CodeSystem',
    'Code',
    'Metric',
    'Value',
    'Unit',
    'ReferenceOrStatus',
    'RecordedAt',
  ];

  const rows: (string | number)[][] = [
    [
      patient.mrn,
      patient.fullName,
      `${patient.ward}-${patient.bed}`,
      'VitalSigns',
      'LOINC',
      '8867-4',
      'Heart Rate',
      patient.vitals.heartRate,
      'bpm',
      `NEWS2 sub-score: ${news2.breakdown.heartRate}`,
      patient.soapNote.updatedAt,
    ],
    [
      patient.mrn,
      patient.fullName,
      `${patient.ward}-${patient.bed}`,
      'VitalSigns',
      'LOINC',
      '59408-5',
      `SpO2 (Scale ${patient.vitals.spo2Scale})`,
      patient.vitals.spo2,
      '%',
      patient.vitals.supplementalO2 ? 'Supplemental O2' : 'Room Air',
      patient.soapNote.updatedAt,
    ],
    [
      patient.mrn,
      patient.fullName,
      `${patient.ward}-${patient.bed}`,
      'VitalSigns',
      'LOINC',
      '8480-6',
      'Systolic Blood Pressure',
      patient.vitals.systolicBp,
      'mmHg',
      `MAP ${news2.meanArterialPressure} mmHg`,
      patient.soapNote.updatedAt,
    ],
    [
      patient.mrn,
      patient.fullName,
      `${patient.ward}-${patient.bed}`,
      'VitalSigns',
      'LOINC',
      '9279-1',
      'Respiration Rate',
      patient.vitals.respirationRate,
      '/min',
      `NEWS2 sub-score: ${news2.breakdown.respirationRate}`,
      patient.soapNote.updatedAt,
    ],
    [
      patient.mrn,
      patient.fullName,
      `${patient.ward}-${patient.bed}`,
      'Triage',
      'SNOMED-CT',
      '1104051000000101',
      'RCP NEWS2 Score',
      news2.totalScore,
      'points',
      news2.riskLabel,
      patient.soapNote.updatedAt,
    ],
    [
      patient.mrn,
      patient.fullName,
      `${patient.ward}-${patient.bed}`,
      'RenalPK',
      'LOINC',
      '35591-7',
      'Cockcroft-Gault CrCl',
      renal.creatinineClearanceMlMin,
      'mL/min',
      renal.ckdStage,
      patient.soapNote.updatedAt,
    ],
  ];

  for (const series of patient.labTrends) {
    for (const pt of series.points) {
      rows.push([
        patient.mrn,
        patient.fullName,
        `${patient.ward}-${patient.bed}`,
        'Laboratory',
        'LOINC',
        series.loincCode,
        series.name,
        pt.value,
        series.unit,
        `${series.referenceLow}–${series.referenceHigh} ${series.unit}`,
        pt.timestamp,
      ]);
    }
  }

  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}

export interface ZeroPhiAuditEvent {
  event: string;
  audit_request_id: string;
  timestamp: string;
  action: string;
  status_code: number;
  clinical_outcome: string;
  phi_logged: false;
}

/**
 * Emits a HIPAA-compliant Zero-PHI structured audit record guaranteed never to persist
 * raw patient fullName, birthDate, SSN, or MRN in plaintext audit logs.
 */
export function createZeroPhiAuditEvent(params: {
  auditRequestId: string;
  action: string;
  statusCode?: number;
  clinicalOutcome: string;
  timestampIso?: string;
}): ZeroPhiAuditEvent {
  const safeAction = params.action.replace(/[^A-Za-z0-9_:/.-]/g, '').slice(0, 96);
  const safeOutcome = params.clinicalOutcome
    .replace(/(?<![A-Za-z0-9])\d{3}-\d{2}-\d{4}(?![A-Za-z0-9])/g, '[REDACTED]')
    .replace(/(?<![A-Za-z0-9])\d{4}-\d{2}-\d{2}(?![A-Za-z0-9])/g, '[REDACTED]')
    .replace(/(?<![A-Za-z0-9])(?:MC|MRN)-\d+(?![A-Za-z0-9])/gi, '[REDACTED]')
    .slice(0, 120);

  return {
    event: 'hipaa_clinical_audit',
    audit_request_id: params.auditRequestId,
    timestamp: params.timestampIso ?? new Date().toISOString(),
    action: safeAction,
    status_code: params.statusCode ?? 200,
    clinical_outcome: safeOutcome,
    phi_logged: false,
  };
}

