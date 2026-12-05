import type { PatientRecord } from './types';
import { buildFhirR4Bundle } from './fhirExportEngine';

export type FhirDiagnosticSeverity = 'error' | 'warning';

export interface FhirDiagnosticIssue {
  id: string;
  severity: FhirDiagnosticSeverity;
  code: string;
  fhirPath: string;
  message: string;
  suggestedFix: string;
}

export interface FhirStrictValidationReport {
  valid: boolean;
  errorCount: number;
  warningCount: number;
  checkedResourceCount: number;
  resourceCounts: Record<string, number>;
  issues: FhirDiagnosticIssue[];
}

export interface FhirAutoRepairResult {
  repairedBundle: Record<string, unknown>;
  repairedJson: string;
  appliedFixes: string[];
  validationAfter: FhirStrictValidationReport;
}

const VALID_BUNDLE_TYPES = new Set([
  'document',
  'message',
  'transaction',
  'transaction-response',
  'batch',
  'batch-response',
  'history',
  'searchset',
  'collection',
]);

const VALID_OBSERVATION_STATUS = new Set([
  'registered',
  'preliminary',
  'final',
  'amended',
  'corrected',
  'cancelled',
  'entered-in-error',
  'unknown',
]);

const VALID_MEDREQ_STATUS = new Set([
  'active',
  'on-hold',
  'cancelled',
  'completed',
  'entered-in-error',
  'stopped',
  'draft',
  'unknown',
]);

const VALID_MEDREQ_INTENT = new Set([
  'proposal',
  'plan',
  'order',
  'original-order',
  'reflex-order',
  'filler-order',
  'instance-order',
  'option',
]);

const VALID_GENDERS = new Set(['male', 'female', 'other', 'unknown']);

const LOINC_SYSTEM = 'http://loinc.org';
const SNOMED_SYSTEM = 'http://snomed.info/sct';
const RXNORM_SYSTEM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const BASE_URN = 'https://medcore-ehr.local/fhir';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getNestedCoding0(
  concept: unknown
): { system?: unknown; code?: unknown; display?: unknown } | null {
  if (!isRecord(concept)) return null;
  const coding = concept.coding;
  if (!Array.isArray(coding) || coding.length === 0 || !isRecord(coding[0])) {
    return null;
  }
  return coding[0];
}

function isSnomedSurveyObservation(res: Record<string, unknown>): boolean {
  const coding0 = getNestedCoding0(res.code);
  if (!coding0 || coding0.system !== SNOMED_SYSTEM) return false;
  const category = res.category;
  if (Array.isArray(category) && category.length > 0) {
    const catCoding = getNestedCoding0(category[0]);
    if (catCoding?.code === 'survey') return true;
  }
  return coding0.code === '1104051000000101';
}

/**
 * Validates an HL7 FHIR R4 JSON Bundle (raw string or parsed object) and returns
 * precise FHIRPath diagnostics with severity ('error' | 'warning') and remediation hints.
 */
export function validateFhirR4BundleStrict(
  input: string | unknown
): FhirStrictValidationReport {
  const issues: FhirDiagnosticIssue[] = [];
  const resourceCounts: Record<string, number> = {};
  let issueSeq = 1;

  const pushIssue = (
    severity: FhirDiagnosticSeverity,
    code: string,
    fhirPath: string,
    message: string,
    suggestedFix: string
  ) => {
    issues.push({
      id: `fhir-issue-${issueSeq++}`,
      severity,
      code,
      fhirPath,
      message,
      suggestedFix,
    });
  };

  let parsed: unknown = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      pushIssue(
        'error',
        'json-syntax',
        '$',
        `Malformed JSON payload: ${err instanceof Error ? err.message : 'Unable to parse JSON.'}`,
        'Repair JSON syntax or reload a valid HL7 FHIR R4 Bundle preset.'
      );
      return {
        valid: false,
        errorCount: 1,
        warningCount: 0,
        checkedResourceCount: 0,
        resourceCounts,
        issues,
      };
    }
  }

  if (!isRecord(parsed)) {
    pushIssue(
      'error',
      'structure-root',
      '$',
      'FHIR payload root must be a JSON object.',
      'Wrap resources inside a FHIR R4 Bundle JSON object.'
    );
    return {
      valid: false,
      errorCount: 1,
      warningCount: 0,
      checkedResourceCount: 0,
      resourceCounts,
      issues,
    };
  }

  // 1. Root Bundle invariants
  if (parsed.resourceType !== 'Bundle') {
    pushIssue(
      'error',
      'invalid-resource-type',
      'Bundle.resourceType',
      `Root resourceType must be "Bundle", found "${String(parsed.resourceType ?? 'undefined')}".`,
      'Set root "resourceType": "Bundle".'
    );
  }

  if (typeof parsed.id !== 'string' || parsed.id.trim().length === 0) {
    pushIssue(
      'error',
      'missing-bundle-id',
      'Bundle.id',
      'Bundle.id must be a non-empty string identifier.',
      'Assign a canonical Bundle.id (e.g., "medcore-bundle-r4").'
    );
  }

  if (typeof parsed.type !== 'string' || !VALID_BUNDLE_TYPES.has(parsed.type)) {
    pushIssue(
      'error',
      'invalid-bundle-type',
      'Bundle.type',
      `Invalid Bundle.type "${String(parsed.type ?? 'undefined')}". Expected one of: collection, searchset, document, transaction.`,
      'Set Bundle.type to "collection".'
    );
  }

  if (typeof parsed.timestamp !== 'string' || parsed.timestamp.trim().length === 0) {
    pushIssue(
      'warning',
      'missing-timestamp',
      'Bundle.timestamp',
      'Bundle.timestamp (ISO-8601 instant) is recommended for clinical auditability.',
      'Populate Bundle.timestamp with UTC ISO-8601 instant.'
    );
  }

  const meta = isRecord(parsed.meta) ? parsed.meta : null;
  const profiles = meta && Array.isArray(meta.profile) ? meta.profile : [];
  if (!profiles.includes('http://hl7.org/fhir/StructureDefinition/Bundle')) {
    pushIssue(
      'warning',
      'missing-profile',
      'Bundle.meta.profile',
      'Missing canonical HL7 FHIR R4 Bundle StructureDefinition profile URL.',
      'Add "http://hl7.org/fhir/StructureDefinition/Bundle" to Bundle.meta.profile.'
    );
  }

  if (!Array.isArray(parsed.entry) || parsed.entry.length === 0) {
    pushIssue(
      'error',
      'empty-entries',
      'Bundle.entry',
      'Bundle.entry must be a non-empty array of FHIR resources.',
      'Include at least a Patient resource entry.'
    );
    const errorCount = issues.filter((i) => i.severity === 'error').length;
    return {
      valid: errorCount === 0,
      errorCount,
      warningCount: issues.length - errorCount,
      checkedResourceCount: 0,
      resourceCounts,
      issues,
    };
  }

  // Pass 1: Index defined resources for referential integrity
  const definedRefs = new Set<string>();
  const entries = parsed.entry;

  entries.forEach((entry, idx) => {
    const basePath = `Bundle.entry[${idx}]`;
    if (!isRecord(entry)) {
      pushIssue(
        'error',
        'invalid-entry',
        basePath,
        'Each Bundle.entry element must be an object with fullUrl and resource.',
        'Replace malformed entry with a valid { fullUrl, resource } object.'
      );
      return;
    }

    if (
      typeof entry.fullUrl !== 'string' ||
      !(
        entry.fullUrl.startsWith('https://') ||
        entry.fullUrl.startsWith('http://') ||
        entry.fullUrl.startsWith('urn:uuid:')
      )
    ) {
      pushIssue(
        'warning',
        'invalid-full-url',
        `${basePath}.fullUrl`,
        `Entry fullUrl "${String(entry.fullUrl ?? '')}" should be an absolute URI or urn:uuid.`,
        'Normalize fullUrl to https://medcore-ehr.local/fhir/{resourceType}/{id}.'
      );
    }

    if (!isRecord(entry.resource)) {
      pushIssue(
        'error',
        'missing-resource',
        `${basePath}.resource`,
        'Bundle entry is missing a valid resource object.',
        'Provide a FHIR R4 resource object.'
      );
      return;
    }

    const res = entry.resource;
    const rType = typeof res.resourceType === 'string' ? res.resourceType.trim() : '';
    const rId = typeof res.id === 'string' ? res.id.trim() : '';

    if (!rType) {
      pushIssue(
        'error',
        'missing-resource-type',
        `${basePath}.resource.resourceType`,
        'Resource is missing required resourceType.',
        'Specify a valid FHIR R4 resourceType (e.g., Patient, Observation, MedicationRequest).'
      );
    } else {
      resourceCounts[rType] = (resourceCounts[rType] ?? 0) + 1;
    }

    if (!rId) {
      pushIssue(
        'error',
        'missing-resource-id',
        `${basePath}.resource.id`,
        `${rType || 'Resource'} is missing required non-empty "id" field.`,
        `Assign a unique logical id (e.g., "${(rType || 'res').toLowerCase()}-${idx + 1}").`
      );
    } else if (rType) {
      definedRefs.add(`${rType}/${rId}`);
    }
  });

  if (!resourceCounts['Patient']) {
    pushIssue(
      'error',
      'missing-patient-resource',
      'Bundle.entry.resource.ofType(Patient)',
      'Clinical continuity Bundle must contain at least one Patient resource.',
      'Add a valid HL7 FHIR R4 Patient resource entry.'
    );
  }

  // Pass 2: Resource-specific clinical coding & referential integrity validation
  entries.forEach((entry, idx) => {
    if (!isRecord(entry) || !isRecord(entry.resource)) return;
    const res = entry.resource;
    const rType = typeof res.resourceType === 'string' ? res.resourceType : '';
    const rPath = `Bundle.entry[${idx}].resource`;

    if (rType === 'Patient') {
      if (typeof res.gender !== 'string' || !VALID_GENDERS.has(res.gender)) {
        pushIssue(
          'warning',
          'invalid-patient-gender',
          `${rPath}.gender`,
          `Patient.gender "${String(res.gender ?? 'undefined')}" should be male | female | other | unknown.`,
          'Set Patient.gender to a valid HL7 administrative gender code.'
        );
      }
      if (!Array.isArray(res.name) || res.name.length === 0) {
        pushIssue(
          'warning',
          'missing-patient-name',
          `${rPath}.name`,
          'Patient.name array is empty.',
          'Add an official HumanName object to Patient.name.'
        );
      }
    }

    if (rType === 'Observation') {
      if (
        typeof res.status !== 'string' ||
        !VALID_OBSERVATION_STATUS.has(res.status)
      ) {
        pushIssue(
          'error',
          'invalid-observation-status',
          `${rPath}.status`,
          `Observation.status must be a valid FHIR R4 code (e.g., "final"), found "${String(res.status ?? 'undefined')}".`,
          'Set Observation.status to "final".'
        );
      }

      const coding0 = getNestedCoding0(res.code);
      if (!coding0) {
        pushIssue(
          'error',
          'missing-observation-coding',
          `${rPath}.code.coding[0]`,
          'Observation.code.coding[0] is required for clinical interoperability.',
          'Provide a LOINC coding object with system "http://loinc.org" and code.'
        );
      } else {
        if (!isSnomedSurveyObservation(res) && coding0.system !== LOINC_SYSTEM) {
          pushIssue(
            'error',
            'invalid-loinc-system',
            `${rPath}.code.coding[0].system`,
            `Observation.code.coding[0].system must be "${LOINC_SYSTEM}", found "${String(coding0.system ?? 'undefined')}".`,
            `Set system to "${LOINC_SYSTEM}".`
          );
        }
        if (typeof coding0.code !== 'string' || coding0.code.trim().length === 0) {
          pushIssue(
            'error',
            'missing-loinc-code',
            `${rPath}.code.coding[0].code`,
            'Observation.code.coding[0].code must be a non-empty LOINC code.',
            'Assign a valid LOINC code (e.g., "8867-4" for Heart Rate).'
          );
        }
      }

      if (
        typeof res.effectiveDateTime !== 'string' ||
        res.effectiveDateTime.trim().length === 0
      ) {
        pushIssue(
          'warning',
          'missing-effective-datetime',
          `${rPath}.effectiveDateTime`,
          'Observation.effectiveDateTime is missing.',
          'Populate effectiveDateTime with UTC ISO-8601 observation timestamp.'
        );
      }

      const subject = isRecord(res.subject) ? res.subject : null;
      if (!subject || typeof subject.reference !== 'string' || !subject.reference.trim()) {
        pushIssue(
          'error',
          'missing-subject-reference',
          `${rPath}.subject.reference`,
          'Observation.subject.reference is required to bind observation to Patient.',
          'Link subject.reference to the Bundle Patient/{id}.'
        );
      }
    }

    if (rType === 'MedicationRequest') {
      if (
        typeof res.status !== 'string' ||
        !VALID_MEDREQ_STATUS.has(res.status)
      ) {
        pushIssue(
          'error',
          'invalid-medication-request-status',
          `${rPath}.status`,
          `MedicationRequest.status "${String(res.status ?? 'undefined')}" is not a valid FHIR R4 status (active | on-hold | cancelled | completed | stopped | draft).`,
          'Set MedicationRequest.status to "active".'
        );
      }

      if (
        typeof res.intent !== 'string' ||
        !VALID_MEDREQ_INTENT.has(res.intent)
      ) {
        pushIssue(
          'error',
          'invalid-medication-request-intent',
          `${rPath}.intent`,
          `MedicationRequest.intent "${String(res.intent ?? 'undefined')}" must be a valid FHIR R4 intent (e.g., "order").`,
          'Set MedicationRequest.intent to "order".'
        );
      }

      const medCoding0 = getNestedCoding0(res.medicationCodeableConcept);
      if (!medCoding0 || medCoding0.system !== RXNORM_SYSTEM) {
        pushIssue(
          'error',
          'invalid-rxnorm-system',
          `${rPath}.medicationCodeableConcept.coding[0].system`,
          `MedicationRequest coding system must be "${RXNORM_SYSTEM}", found "${String(medCoding0?.system ?? 'undefined')}".`,
          `Set medicationCodeableConcept.coding[0].system to "${RXNORM_SYSTEM}".`
        );
      }

      const subject = isRecord(res.subject) ? res.subject : null;
      if (!subject || typeof subject.reference !== 'string' || !subject.reference.trim()) {
        pushIssue(
          'error',
          'missing-subject-reference',
          `${rPath}.subject.reference`,
          'MedicationRequest.subject.reference is required.',
          'Link subject.reference to Patient/{id}.'
        );
      }
    }

    // Referential integrity check for subject / patient / encounter references
    const refFields: Array<'subject' | 'patient' | 'encounter'> = [
      'subject',
      'patient',
      'encounter',
    ];
    for (const field of refFields) {
      const refObj = res[field];
      if (isRecord(refObj) && typeof refObj.reference === 'string' && refObj.reference.trim()) {
        if (!definedRefs.has(refObj.reference)) {
          pushIssue(
            'error',
            'broken-reference',
            `${rPath}.${field}.reference`,
            `Referential integrity error: "${refObj.reference}" does not resolve to any resource in this Bundle.`,
            `Point ${field}.reference to a valid in-bundle resource identifier.`
          );
        }
      }
    }
  });

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return {
    valid: errorCount === 0,
    errorCount,
    warningCount,
    checkedResourceCount: entries.length,
    resourceCounts,
    issues,
  };
}

/**
 * Deterministically repairs structural, coding (LOINC / RxNorm), status, and referential integrity
 * errors inside an HL7 FHIR R4 Bundle so it achieves 100% R4 validity.
 */
export function autoRepairFhirR4Bundle(
  input: string | unknown,
  fallbackPatient?: PatientRecord
): FhirAutoRepairResult {
  const appliedFixes: string[] = [];
  const nowIso = new Date().toISOString();

  let rawObj: Record<string, unknown>;
  if (typeof input === 'string') {
    try {
      const parsed = JSON.parse(input);
      rawObj = isRecord(parsed) ? structuredClone(parsed) : {};
    } catch {
      if (fallbackPatient) {
        const rebuilt = buildFhirR4Bundle(fallbackPatient, { timestampIso: nowIso }) as unknown as Record<string, unknown>;
        appliedFixes.push('Rebuilt malformed JSON from active patient clinical chart.');
        const validationAfter = validateFhirR4BundleStrict(rebuilt);
        return {
          repairedBundle: rebuilt,
          repairedJson: JSON.stringify(rebuilt, null, 2),
          appliedFixes,
          validationAfter,
        };
      }
      rawObj = {};
      appliedFixes.push('Initialized clean FHIR R4 Bundle shell from unparseable JSON.');
    }
  } else if (isRecord(input)) {
    rawObj = structuredClone(input);
  } else {
    rawObj = {};
    appliedFixes.push('Initialized clean FHIR R4 Bundle shell.');
  }

  // 1. Repair root Bundle attributes
  if (rawObj.resourceType !== 'Bundle') {
    appliedFixes.push(
      `Bundle.resourceType: "${String(rawObj.resourceType ?? 'missing')}" -> "Bundle"`
    );
    rawObj.resourceType = 'Bundle';
  }
  if (typeof rawObj.id !== 'string' || !rawObj.id.trim()) {
    const newId = fallbackPatient
      ? `medcore-bundle-${fallbackPatient.id}`
      : 'medcore-bundle-repaired';
    rawObj.id = newId;
    appliedFixes.push(`Bundle.id assigned -> "${newId}"`);
  }
  if (typeof rawObj.type !== 'string' || !VALID_BUNDLE_TYPES.has(rawObj.type)) {
    appliedFixes.push(
      `Bundle.type: "${String(rawObj.type ?? 'missing')}" -> "collection"`
    );
    rawObj.type = 'collection';
  }
  if (typeof rawObj.timestamp !== 'string' || !rawObj.timestamp.trim()) {
    rawObj.timestamp = nowIso;
    appliedFixes.push('Bundle.timestamp populated with UTC ISO-8601 instant.');
  }

  const metaObj = isRecord(rawObj.meta) ? rawObj.meta : {};
  const profileList = Array.isArray(metaObj.profile) ? [...metaObj.profile] : [];
  if (!profileList.includes('http://hl7.org/fhir/StructureDefinition/Bundle')) {
    profileList.push('http://hl7.org/fhir/StructureDefinition/Bundle');
    appliedFixes.push('Bundle.meta.profile restored canonical HL7 R4 Bundle URL.');
  }
  rawObj.meta = {
    ...metaObj,
    profile: profileList,
    lastUpdated:
      typeof metaObj.lastUpdated === 'string' && metaObj.lastUpdated.trim()
        ? metaObj.lastUpdated
        : nowIso,
  };

  const entries: Record<string, unknown>[] = Array.isArray(rawObj.entry)
    ? rawObj.entry.filter((e): e is Record<string, unknown> => isRecord(e))
    : [];

  // 2. Ensure Patient resource exists and has a valid ID
  let patientEntry = entries.find(
    (e) => isRecord(e.resource) && e.resource.resourceType === 'Patient'
  );
  if (!patientEntry) {
    const patId = fallbackPatient?.id ?? 'pat-repaired-001';
    patientEntry = {
      fullUrl: `${BASE_URN}/Patient/${patId}`,
      resource: {
        resourceType: 'Patient',
        id: patId,
        active: true,
        name: [{ use: 'official', text: fallbackPatient?.fullName ?? 'Repaired Inpatient' }],
        gender: fallbackPatient?.sex ?? 'unknown',
      },
    };
    entries.unshift(patientEntry);
    appliedFixes.push(`Inserted missing Patient resource ("Patient/${patId}").`);
  }

  const patRes = patientEntry.resource as Record<string, unknown>;
  if (typeof patRes.id !== 'string' || !patRes.id.trim()) {
    const fixedPatId = fallbackPatient?.id ?? 'pat-repaired-001';
    patRes.id = fixedPatId;
    appliedFixes.push(`Patient.id restored -> "${fixedPatId}"`);
  }
  const canonicalPatientId = patRes.id as string;
  const canonicalPatientRef = `Patient/${canonicalPatientId}`;

  if (typeof patRes.gender !== 'string' || !VALID_GENDERS.has(patRes.gender)) {
    patRes.gender = fallbackPatient?.sex ?? 'unknown';
    appliedFixes.push(`Patient.gender normalized -> "${String(patRes.gender)}"`);
  }
  if (!Array.isArray(patRes.name) || patRes.name.length === 0) {
    patRes.name = [
      { use: 'official', text: fallbackPatient?.fullName ?? 'Clinical Inpatient' },
    ];
    appliedFixes.push('Patient.name restored official HumanName.');
  }

  // Locate or repair Encounter resource if referenced
  let encounterEntry = entries.find(
    (e) => isRecord(e.resource) && e.resource.resourceType === 'Encounter'
  );
  const anyEncounterRef = entries.some(
    (e) => isRecord(e.resource) && isRecord(e.resource.encounter)
  );
  if (!encounterEntry && anyEncounterRef) {
    const encId = fallbackPatient?.encounterId ?? 'enc-repaired-001';
    encounterEntry = {
      fullUrl: `${BASE_URN}/Encounter/${encId}`,
      resource: {
        resourceType: 'Encounter',
        id: encId,
        status: 'in-progress',
        class: {
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'IMP',
          display: 'inpatient encounter',
        },
        subject: { reference: canonicalPatientRef },
      },
    };
    entries.splice(1, 0, encounterEntry);
    appliedFixes.push(`Inserted missing Encounter resource ("Encounter/${encId}").`);
  }
  let canonicalEncounterRef: string | null = null;
  if (encounterEntry && isRecord(encounterEntry.resource)) {
    if (
      typeof encounterEntry.resource.id !== 'string' ||
      !encounterEntry.resource.id.trim()
    ) {
      encounterEntry.resource.id = fallbackPatient?.encounterId ?? 'enc-repaired-001';
      appliedFixes.push(`Encounter.id restored -> "${encounterEntry.resource.id}"`);
    }
    canonicalEncounterRef = `Encounter/${encounterEntry.resource.id as string}`;
  }

  // 3. Repair every resource's id, codings, statuses, and fullUrl
  const definedRefs = new Set<string>();
  entries.forEach((entry, idx) => {
    if (!isRecord(entry.resource)) {
      entry.resource = {
        resourceType: 'Observation',
        id: `obs-repaired-${idx + 1}`,
        status: 'final',
        code: {
          coding: [{ system: LOINC_SYSTEM, code: '8867-4', display: 'Heart rate' }],
        },
        subject: { reference: canonicalPatientRef },
        effectiveDateTime: nowIso,
      };
      appliedFixes.push(`Bundle.entry[${idx}] reconstructed missing resource.`);
    }

    const res = entry.resource as Record<string, unknown>;
    if (typeof res.resourceType !== 'string' || !res.resourceType.trim()) {
      res.resourceType = 'Observation';
      appliedFixes.push(`Bundle.entry[${idx}].resource.resourceType defaulted -> "Observation"`);
    }
    const rType = res.resourceType as string;
    if (typeof res.id !== 'string' || !res.id.trim()) {
      res.id = `${rType.toLowerCase()}-repaired-${idx + 1}`;
      appliedFixes.push(`Bundle.entry[${idx}].resource.id assigned -> "${res.id}"`);
    }
    definedRefs.add(`${rType}/${res.id as string}`);

    if (
      typeof entry.fullUrl !== 'string' ||
      !(
        entry.fullUrl.startsWith('https://') ||
        entry.fullUrl.startsWith('http://') ||
        entry.fullUrl.startsWith('urn:uuid:')
      )
    ) {
      entry.fullUrl = `${BASE_URN}/${rType}/${res.id as string}`;
      appliedFixes.push(`Bundle.entry[${idx}].fullUrl normalized.`);
    }

    if (rType === 'Observation') {
      if (
        typeof res.status !== 'string' ||
        !VALID_OBSERVATION_STATUS.has(res.status)
      ) {
        appliedFixes.push(
          `Observation/${res.id as string}.status: "${String(res.status ?? 'missing')}" -> "final"`
        );
        res.status = 'final';
      }

      if (!isSnomedSurveyObservation(res)) {
        const codeObj = isRecord(res.code) ? res.code : {};
        const codingArr =
          Array.isArray(codeObj.coding) && codeObj.coding.length > 0 && isRecord(codeObj.coding[0])
            ? [...codeObj.coding]
            : [{ system: LOINC_SYSTEM, code: '8867-4', display: 'Heart rate' }];
        const c0 = { ...(codingArr[0] as Record<string, unknown>) };
        if (c0.system !== LOINC_SYSTEM) {
          appliedFixes.push(
            `Observation/${res.id as string}.code.coding[0].system: "${String(c0.system ?? 'missing')}" -> "${LOINC_SYSTEM}"`
          );
          c0.system = LOINC_SYSTEM;
        }
        if (typeof c0.code !== 'string' || !c0.code.trim()) {
          c0.code = '8867-4';
          appliedFixes.push(`Observation/${res.id as string}.code.coding[0].code -> "8867-4"`);
        }
        codingArr[0] = c0;
        res.code = { ...codeObj, coding: codingArr };
      }

      if (
        typeof res.effectiveDateTime !== 'string' ||
        !res.effectiveDateTime.trim()
      ) {
        res.effectiveDateTime = nowIso;
        appliedFixes.push(`Observation/${res.id as string}.effectiveDateTime populated.`);
      }

      if (!isRecord(res.subject) || typeof res.subject.reference !== 'string' || !res.subject.reference.trim()) {
        res.subject = { reference: canonicalPatientRef };
        appliedFixes.push(`Observation/${res.id as string}.subject.reference -> "${canonicalPatientRef}"`);
      }
    }

    if (rType === 'MedicationRequest') {
      if (
        typeof res.status !== 'string' ||
        !VALID_MEDREQ_STATUS.has(res.status)
      ) {
        appliedFixes.push(
          `MedicationRequest/${res.id as string}.status: "${String(res.status ?? 'missing')}" -> "active"`
        );
        res.status = 'active';
      }
      if (
        typeof res.intent !== 'string' ||
        !VALID_MEDREQ_INTENT.has(res.intent)
      ) {
        appliedFixes.push(
          `MedicationRequest/${res.id as string}.intent: "${String(res.intent ?? 'missing')}" -> "order"`
        );
        res.intent = 'order';
      }

      const medConcept = isRecord(res.medicationCodeableConcept)
        ? res.medicationCodeableConcept
        : {};
      const medCoding =
        Array.isArray(medConcept.coding) &&
        medConcept.coding.length > 0 &&
        isRecord(medConcept.coding[0])
          ? [...medConcept.coding]
          : [{ system: RXNORM_SYSTEM, code: '161', display: 'Acetaminophen' }];
      const mc0 = { ...(medCoding[0] as Record<string, unknown>) };
      if (mc0.system !== RXNORM_SYSTEM) {
        appliedFixes.push(
          `MedicationRequest/${res.id as string}.medicationCodeableConcept.coding[0].system -> "${RXNORM_SYSTEM}"`
        );
        mc0.system = RXNORM_SYSTEM;
      }
      medCoding[0] = mc0;
      res.medicationCodeableConcept = { ...medConcept, coding: medCoding };

      if (!isRecord(res.subject) || typeof res.subject.reference !== 'string' || !res.subject.reference.trim()) {
        res.subject = { reference: canonicalPatientRef };
        appliedFixes.push(`MedicationRequest/${res.id as string}.subject.reference -> "${canonicalPatientRef}"`);
      }
    }
  });

  // 4. Repair all broken internal references across the bundle
  entries.forEach((entry) => {
    const res = entry.resource as Record<string, unknown>;
    const rLabel = `${String(res.resourceType)}/${String(res.id)}`;

    if (isRecord(res.subject) && typeof res.subject.reference === 'string') {
      if (!definedRefs.has(res.subject.reference)) {
        appliedFixes.push(
          `${rLabel}.subject.reference: "${res.subject.reference}" -> "${canonicalPatientRef}"`
        );
        res.subject = { ...res.subject, reference: canonicalPatientRef };
      }
    }
    if (isRecord(res.patient) && typeof res.patient.reference === 'string') {
      if (!definedRefs.has(res.patient.reference)) {
        appliedFixes.push(
          `${rLabel}.patient.reference: "${res.patient.reference}" -> "${canonicalPatientRef}"`
        );
        res.patient = { ...res.patient, reference: canonicalPatientRef };
      }
    }
    if (
      isRecord(res.encounter) &&
      typeof res.encounter.reference === 'string' &&
      !definedRefs.has(res.encounter.reference)
    ) {
      if (canonicalEncounterRef) {
        appliedFixes.push(
          `${rLabel}.encounter.reference: "${res.encounter.reference}" -> "${canonicalEncounterRef}"`
        );
        res.encounter = { ...res.encounter, reference: canonicalEncounterRef };
      } else {
        delete res.encounter;
        appliedFixes.push(`${rLabel}.encounter removed unresolvable reference.`);
      }
    }
  });

  rawObj.entry = entries;
  const validationAfter = validateFhirR4BundleStrict(rawObj);

  return {
    repairedBundle: rawObj,
    repairedJson: JSON.stringify(rawObj, null, 2),
    appliedFixes,
    validationAfter,
  };
}

/**
 * Generates an intentionally invalid HL7 FHIR R4 Bundle preset (5 clinical/structural errors)
 * so clinicians and reviewers can test strict FHIRPath validation & 1-Click Auto-Repair live.
 */
export function buildInvalidDemoFhirBundle(patient: PatientRecord): Record<string, unknown> {
  const validBundle = buildFhirR4Bundle(patient, {
    timestampIso: patient.soapNote.updatedAt,
  });
  const broken = structuredClone(validBundle) as unknown as Record<string, unknown>;

  // Error 1: Invalid root resourceType
  broken.resourceType = 'ClinicalBundle';

  const entries = broken.entry as Array<Record<string, unknown>>;

  // Error 2: Missing Patient.id
  const patEntry = entries.find(
    (e) => isRecord(e.resource) && e.resource.resourceType === 'Patient'
  );
  if (patEntry && isRecord(patEntry.resource)) {
    patEntry.resource.id = '';
  }

  // Error 3: Observation with non-LOINC code system
  const obsEntry = entries.find(
    (e) =>
      isRecord(e.resource) &&
      e.resource.resourceType === 'Observation' &&
      !isSnomedSurveyObservation(e.resource)
  );
  if (obsEntry && isRecord(obsEntry.resource)) {
    const codeObj = obsEntry.resource.code as { coding: Array<Record<string, unknown>> };
    if (codeObj?.coding?.[0]) {
      codeObj.coding[0].system = 'http://invalid-loinc.local/broken';
    }
    // Error 4: Broken subject.reference referential integrity
    obsEntry.resource.subject = { reference: 'Patient/non-existent-ghost-999' };
  }

  // Error 5: MedicationRequest with invalid FHIR R4 status (or add one if patient has 0 meds)
  const medEntry = entries.find(
    (e) => isRecord(e.resource) && e.resource.resourceType === 'MedicationRequest'
  );
  if (medEntry && isRecord(medEntry.resource)) {
    medEntry.resource.status = 'prescribed_invalid';
  } else {
    entries.push({
      fullUrl: `${BASE_URN}/MedicationRequest/ord-invalid-demo`,
      resource: {
        resourceType: 'MedicationRequest',
        id: 'ord-invalid-demo',
        status: 'prescribed_invalid',
        intent: 'order',
        medicationCodeableConcept: {
          coding: [
            {
              system: RXNORM_SYSTEM,
              code: '161',
              display: 'Acetaminophen',
            },
          ],
        },
        subject: { reference: `Patient/${patient.id}` },
      },
    });
  }

  return broken;
}

export interface FhirOperationOutcomeIssue {
  severity: 'error' | 'warning' | 'information';
  code: string;
  diagnostics: string;
  expression?: string[];
}

export interface FhirOperationOutcome {
  resourceType: 'OperationOutcome';
  issue: FhirOperationOutcomeIssue[];
}

/**
 * Converts a strict HL7 FHIR R4 validation report into a canonical FHIR R4 OperationOutcome resource.
 */
export function toFhirOperationOutcome(
  report: FhirStrictValidationReport
): FhirOperationOutcome {
  if (report.issues.length === 0) {
    return {
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'information',
          code: 'informational',
          diagnostics: `HL7 FHIR R4 Bundle validated cleanly across ${report.checkedResourceCount} resources.`,
        },
      ],
    };
  }

  return {
    resourceType: 'OperationOutcome',
    issue: report.issues.map((item) => ({
      severity: item.severity,
      code: item.code === 'json-syntax' || item.code === 'structure-root' ? 'structure' : 'invariant',
      diagnostics: `${item.fhirPath}: ${item.message}`,
      expression: [item.fhirPath],
    })),
  };
}

