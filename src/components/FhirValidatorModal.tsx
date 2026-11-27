import { useEffect, useMemo, useState } from 'react';
import type {
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
} from '../engines/types';
import { buildFhirR4Bundle } from '../engines/fhirExportEngine';
import {
  autoRepairFhirR4Bundle,
  buildInvalidDemoFhirBundle,
  validateFhirR4BundleStrict,
} from '../engines/fhirValidatorEngine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  CheckIcon,
  CodeBracketIcon,
  CopyIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  WrenchCheckIcon,
  XIcon,
} from './Icons';

export interface FhirValidatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  copy: ClinicalCopy;
  darkMode: boolean;
}

export function FhirValidatorModal({
  isOpen,
  onClose,
  patient,
  news2,
  renal,
  copy,
  darkMode,
}: FhirValidatorModalProps) {
  const validBundleJson = useMemo(
    () =>
      JSON.stringify(
        buildFhirR4Bundle(patient, {
          news2,
          renal,
          timestampIso: patient.soapNote.updatedAt,
        }),
        null,
        2
      ),
    [patient, news2, renal]
  );

  const [jsonDraft, setJsonDraft] = useState<string>(validBundleJson);
  const [appliedFixes, setAppliedFixes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Sync valid active-patient bundle when opened or patient switches
  useEffect(() => {
    if (isOpen) {
      setJsonDraft(validBundleJson);
      setAppliedFixes([]);
    }
  }, [isOpen, validBundleJson]);

  const report = useMemo(() => validateFhirR4BundleStrict(jsonDraft), [jsonDraft]);

  if (!isOpen) return null;

  const handleLoadValid = () => {
    setJsonDraft(validBundleJson);
    setAppliedFixes([]);
  };

  const handleLoadInvalid = () => {
    const broken = buildInvalidDemoFhirBundle(patient);
    setJsonDraft(JSON.stringify(broken, null, 2));
    setAppliedFixes([]);
  };

  const handleAutoRepair = () => {
    const res = autoRepairFhirR4Bundle(jsonDraft, patient);
    setJsonDraft(res.repairedJson);
    setAppliedFixes(res.appliedFixes);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonDraft);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = jsonDraft;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const surface = darkMode
    ? 'bg-[#111B2E] border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.fhirValidatorTitle}
      data-testid="fhir-validator-modal"
      className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4"
    >
      <div
        className={`w-full max-w-5xl max-h-[92vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${surface}`}
      >
        {/* Top Modal Header */}
        <div
          className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${
            darkMode ? 'bg-[#0D1627] border-slate-800' : 'bg-[#F4F8FB] border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0369A1] text-white flex items-center justify-center shrink-0">
              <CodeBracketIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-tight truncate">
                {copy.fhirValidatorTitle}
              </h2>
              <p className={`text-[11px] truncate ${muted}`}>
                {copy.fhirValidatorSubtitle} • {patient.fullName} ({patient.mrn})
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="fhir-validator-close-btn"
            onClick={onClose}
            aria-label={copy.rxClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Action Preset & Auto-Repair Toolbar */}
        <div
          className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
            darkMode ? 'bg-[#0B1220] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="fhir-load-valid-btn"
              onClick={handleLoadValid}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {copy.loadValidPreset}
            </button>

            <button
              type="button"
              data-testid="fhir-load-invalid-btn"
              onClick={handleLoadInvalid}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                darkMode
                  ? 'border-rose-800 bg-rose-950/70 text-rose-200 hover:bg-rose-900/70'
                  : 'border-rose-200 bg-[#FFF1F2] text-[#BE123C] hover:bg-rose-100'
              }`}
            >
              {copy.loadInvalidPreset}
            </button>

            <button
              type="button"
              data-testid="fhir-auto-repair-btn"
              onClick={handleAutoRepair}
              disabled={report.valid && report.warningCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <WrenchCheckIcon className="w-3.5 h-3.5" />
              <span>{copy.autoRepairBtn}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="fhir-validator-status-badge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono text-[11px] font-bold ${
                report.valid
                  ? 'bg-emerald-500/15 text-[#059669] dark:text-emerald-300'
                  : 'bg-rose-500/15 text-[#E11D48] dark:text-rose-300'
              }`}
            >
              {report.valid ? (
                <ShieldCheckIcon className="w-3.5 h-3.5" />
              ) : (
                <ShieldAlertIcon className="w-3.5 h-3.5" />
              )}
              <span>
                {report.valid
                  ? copy.fhirValidBanner
                  : `${report.errorCount} ERRORS • ${report.warningCount} WARNINGS`}
              </span>
            </span>

            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                copied
                  ? 'bg-[#059669] border-[#059669] text-white'
                  : darkMode
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {copied ? <CheckIcon className="w-3.5 h-3.5" /> : <CopyIcon className="w-3.5 h-3.5" />}
              <span>{copied ? copy.fhirCopied : copy.fhirCopy}</span>
            </button>
          </div>
        </div>

        {/* Split Editor + Live FHIRPath Diagnostics Body */}
        <div className="flex-1 min-h-0 overflow-y-auto clinical-scroll p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left: Editable FHIR R4 Bundle JSON */}
          <div className="flex flex-col min-h-[280px]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300">
                Editable HL7 FHIR R4 Bundle JSON
              </span>
              <span className={`font-mono text-[10px] ${muted}`}>
                {report.checkedResourceCount} resources parsed
              </span>
            </div>
            <textarea
              data-testid="fhir-validator-textarea"
              value={jsonDraft}
              onChange={(e) => {
                setJsonDraft(e.target.value);
                setAppliedFixes([]);
              }}
              spellCheck={false}
              aria-label="Editable HL7 FHIR R4 JSON Bundle"
              className="w-full flex-1 min-h-[300px] lg:min-h-[420px] rounded-lg bg-[#060E18] text-slate-100 border border-slate-800 p-3 font-mono text-[11px] leading-5 focus:outline-none focus:ring-2 focus:ring-[#0369A1]/50 clinical-scroll resize-none"
            />
          </div>

          {/* Right: Live FHIRPath Diagnostics & Auto-Repair Audit Log */}
          <div className="flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300">
                {copy.fhirDiagnosticsTitle}
              </span>
              <span className={`font-mono text-[10px] ${muted}`}>
                {report.errorCount} error(s) • {report.warningCount} warning(s)
              </span>
            </div>

            {report.valid && report.issues.length === 0 ? (
              <div
                data-testid="fhir-valid-confirmation"
                className={`rounded-lg border p-4 text-xs flex items-start gap-2.5 ${
                  darkMode
                    ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200'
                    : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
                }`}
              >
                <ShieldCheckIcon className="w-5 h-5 shrink-0 text-[#059669]" />
                <div>
                  <div className="font-bold text-xs">{copy.fhirValidBanner}</div>
                  <p className="mt-1 opacity-90 leading-relaxed">
                    Passed all structural Bundle checks, Patient.id invariants, LOINC
                    (http://loinc.org) &amp; RxNorm coding systems, MedicationRequest status rules,
                    and internal subject/encounter referential integrity checks.
                  </p>
                </div>
              </div>
            ) : (
              <div
                data-testid="fhir-diagnostics-list"
                className="space-y-2 max-h-[300px] lg:max-h-[340px] overflow-y-auto clinical-scroll pr-1"
              >
                {report.issues.map((issue) => {
                  const isErr = issue.severity === 'error';
                  return (
                    <div
                      key={issue.id}
                      data-testid={`fhir-issue-${issue.code}`}
                      className={`rounded-lg border p-2.5 text-xs ${
                        isErr
                          ? darkMode
                            ? 'bg-rose-950/60 border-rose-800 text-rose-100'
                            : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#9F1239]'
                          : darkMode
                            ? 'bg-amber-950/55 border-amber-800 text-amber-100'
                            : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <code className="font-mono text-[10.5px] font-bold break-all">
                          {issue.fhirPath}
                        </code>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            isErr
                              ? 'bg-[#E11D48] text-white'
                              : 'bg-[#D97706] text-white'
                          }`}
                        >
                          {isErr ? (
                            <ShieldAlertIcon className="w-3 h-3" />
                          ) : (
                            <AlertTriangleIcon className="w-3 h-3" />
                          )}
                          {issue.severity}
                        </span>
                      </div>
                      <p className="mt-1 font-medium leading-snug">{issue.message}</p>
                      <p className="mt-1 text-[11px] opacity-85">
                        <strong>Fix:</strong> {issue.suggestedFix}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Applied Auto-Repair Fixes Audit Log */}
            {appliedFixes.length > 0 && (
              <div
                data-testid="fhir-applied-fixes"
                className={`rounded-lg border p-3 text-xs ${
                  darkMode
                    ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                    : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                }`}
              >
                <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                  <WrenchCheckIcon className="w-3.5 h-3.5 text-[#059669]" />
                  <span>
                    {copy.appliedFixesTitle} ({appliedFixes.length} fixes applied)
                  </span>
                </div>
                <ul className="space-y-1 font-mono text-[10.5px]">
                  {appliedFixes.map((fix, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckIcon className="w-3 h-3 shrink-0 mt-0.5 text-[#059669]" />
                      <span className="break-all">{fix}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default FhirValidatorModal;
