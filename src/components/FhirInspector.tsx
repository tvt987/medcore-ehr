import { useMemo, useState } from 'react';
import type {
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
} from '../engines/types';
import {
  buildFhirR4Bundle,
  validateFhirR4Bundle,
} from '../engines/fhirExportEngine';
import type { ClinicalCopy } from '../i18n/translations';
import { CheckIcon, CopyIcon, DownloadIcon, WrenchCheckIcon } from './Icons';

type FhirFilter =
  | 'all'
  | 'Patient'
  | 'Observation'
  | 'AllergyIntolerance'
  | 'MedicationRequest'
  | 'Encounter';

export interface FhirInspectorProps {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  onOpenValidator?: () => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

/**
 * Safe zero-HTML-injection JSON syntax highlighter using pure React JSX spans.
 */
function SafeJsonHighlighter({ jsonText }: { jsonText: string }) {
  const lines = useMemo(() => jsonText.split('\n'), [jsonText]);

  const renderLine = (line: string, idx: number) => {
    const keyMatch = /^(\s*)("[^"]+")(:\s*)(.*)$/.exec(line);
    if (keyMatch) {
      const [, indent, keyToken, colon, rest] = keyMatch;
      const cleanVal = rest.replace(/,\s*$/, '');
      const hasComma = rest.endsWith(',');
      let valClass = 'text-slate-200';
      if (cleanVal.startsWith('"')) valClass = 'text-emerald-300';
      else if (/^-?\d/.test(cleanVal)) valClass = 'text-amber-300';
      else if (cleanVal === 'true' || cleanVal === 'false' || cleanVal === 'null')
        valClass = 'text-rose-300';

      return (
        <div key={idx} className="leading-5 whitespace-pre">
          <span>{indent}</span>
          <span className="text-sky-300">{keyToken}</span>
          <span className="text-slate-400">{colon}</span>
          <span className={valClass}>{cleanVal}</span>
          {hasComma && <span className="text-slate-400">,</span>}
        </div>
      );
    }

    return (
      <div key={idx} className="leading-5 whitespace-pre text-slate-300">
        {line}
      </div>
    );
  };

  return (
    <code className="block font-mono text-[11px]">{lines.map(renderLine)}</code>
  );
}

export function FhirInspector({
  patient,
  news2,
  renal,
  onOpenValidator,
  copy,
  darkMode,
}: FhirInspectorProps) {
  const [fhirFilter, setFhirFilter] = useState<FhirFilter>('all');
  const [copiedFhir, setCopiedFhir] = useState(false);

  const fhirBundle = useMemo(
    () =>
      buildFhirR4Bundle(patient, {
        news2,
        renal,
        timestampIso: patient.soapNote.updatedAt,
      }),
    [patient, news2, renal]
  );

  const fhirValidation = useMemo(
    () => validateFhirR4Bundle(fhirBundle),
    [fhirBundle]
  );

  const filteredFhirJson = useMemo(() => {
    if (fhirFilter === 'all') {
      return JSON.stringify(fhirBundle, null, 2);
    }
    const subset = {
      ...fhirBundle,
      entry: fhirBundle.entry.filter(
        (e) => e.resource.resourceType === fhirFilter
      ),
    };
    return JSON.stringify(subset, null, 2);
  }, [fhirBundle, fhirFilter]);

  const handleCopyFhir = async () => {
    try {
      await navigator.clipboard.writeText(filteredFhirJson);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = filteredFhirJson;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedFhir(true);
    window.setTimeout(() => setCopiedFhir(false), 2200);
  };

  const handleDownloadFhir = () => {
    const blob = new Blob([JSON.stringify(fhirBundle, null, 2)], {
      type: 'application/fhir+json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${patient.mrn.toLowerCase()}-hl7-r4-bundle.fhir.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="p-3.5 flex flex-col gap-3 flex-1 min-h-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider">
            {copy.fhirInspectorTitle}
          </h3>
          <div className="flex items-center gap-1.5 mt-1">
            <span
              data-testid="fhir-schema-status"
              className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#059669] dark:text-emerald-300"
            >
              <CheckIcon className="w-3 h-3" />
              {fhirValidation.valid ? copy.fhirValidLabel : 'Invalid'}
            </span>
            <span className={`font-mono text-[10px] ${muted}`}>
              {fhirBundle.entry.length} resources • LOINC / RxNorm / SNOMED
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {onOpenValidator && (
            <button
              type="button"
              data-testid="fhir-inspector-open-validator-btn"
              onClick={onOpenValidator}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold hover:bg-[#047857] cursor-pointer"
            >
              <WrenchCheckIcon className="w-3.5 h-3.5" />
              {copy.fhirValidatorBtn}
            </button>
          )}
          <button
            type="button"
            data-testid="copy-fhir-btn"
            onClick={handleCopyFhir}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              copiedFhir
                ? 'bg-[#059669] border-[#059669] text-white'
                : darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {copiedFhir ? (
              <>
                <CheckIcon className="w-3.5 h-3.5" />
                {copy.fhirCopied}
              </>
            ) : (
              <>
                <CopyIcon className="w-3.5 h-3.5" />
                {copy.fhirCopy}
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="download-fhir-btn"
            onClick={handleDownloadFhir}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0369A1] text-white text-xs font-semibold hover:bg-[#0284C7] cursor-pointer"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            {copy.fhirDownload}
          </button>
        </div>
      </div>

      {/* Resource Filter Pills */}
      <div className="flex flex-wrap gap-1">
        {(
          [
            ['all', copy.fhirAll],
            ['Patient', 'Patient'],
            ['Observation', 'Observation'],
            ['MedicationRequest', 'MedicationRequest'],
            ['AllergyIntolerance', 'AllergyIntolerance'],
            ['Encounter', 'Encounter'],
          ] as const
        ).map(([key, label]) => {
          const active = fhirFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setFhirFilter(key)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#0369A1] border-[#0369A1] text-white'
                  : darkMode
                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
              {key !== 'all' && fhirValidation.resourceCounts[key]
                ? ` (${fhirValidation.resourceCounts[key]})`
                : ''}
            </button>
          );
        })}
      </div>

      {/* Read-only FHIR JSON Viewer */}
      <div
        data-testid="fhir-json-viewer"
        className="rounded-lg bg-[#060E18] border border-slate-800 p-3 overflow-auto clinical-scroll flex-1 max-h-[540px]"
      >
        <SafeJsonHighlighter jsonText={filteredFhirJson} />
      </div>
    </div>
  );
}

export default FhirInspector;
