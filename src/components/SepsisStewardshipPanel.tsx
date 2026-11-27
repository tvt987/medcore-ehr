import { useEffect, useMemo, useState } from 'react';
import type { PatientRecord } from '../engines/types';
import {
  assessSepsis3,
  computeHour1BundleCompliance,
  createHour1BundleSteps,
  deriveSepsisInputForPatient,
  type Hour1BundleStep,
  type SepsisAssessmentInput,
  type VasopressorTier,
} from '../engines/sepsisBundleEngine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  CheckIcon,
  ClockBundleIcon,
  RefreshIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
} from './Icons';

export interface SepsisStewardshipPanelProps {
  patient: PatientRecord;
  copy: ClinicalCopy;
  darkMode: boolean;
}

const VASOPRESSOR_OPTIONS: Array<{ value: VasopressorTier; label: string }> = [
  { value: 'none', label: 'None (MAP only)' },
  { value: 'dopamine_low_or_dobutamine', label: 'Dopamine <=5 / Dobutamine (+2)' },
  { value: 'dopamine_mid_or_epi_norepi_low', label: 'Norepi/Epi <=0.1 mcg/kg/m (+3)' },
  { value: 'dopamine_high_or_epi_norepi_high', label: 'Norepi/Epi >0.1 mcg/kg/m (+4)' },
];

function formatUtcTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(11, 19)} UTC`;
}

export function SepsisStewardshipPanel({
  patient,
  copy,
  darkMode,
}: SepsisStewardshipPanelProps) {
  const derivedDefaults = useMemo(
    () => deriveSepsisInputForPatient(patient),
    [patient]
  );

  // Per-patient clinical overrides for organ labs/vasopressor/baseline
  const [overridesByPatient, setOverridesByPatient] = useState<
    Record<string, Partial<SepsisAssessmentInput>>
  >({});

  // Per-patient Hour-1 Bundle completion timestamps
  const [bundleDoneByPatient, setBundleDoneByPatient] = useState<
    Record<string, Record<string, string>>
  >({});

  const patientOverride = overridesByPatient[patient.id] ?? {};

  // Live merged input: always tracks real-time Biomedical Monitor vitals unless overridden
  const mergedInput: SepsisAssessmentInput = useMemo(
    () => ({
      ...derivedDefaults,
      ...patientOverride,
      respirationRate: patient.vitals.respirationRate,
      systolicBp: patient.vitals.systolicBp,
      diastolicBp: patient.vitals.diastolicBp,
      creatinineMgDl: patient.serumCreatinineMgDl,
      weightKg: patient.weightKg,
    }),
    [derivedDefaults, patientOverride, patient]
  );

  // Reset invalid override keys if patient changes
  useEffect(() => {
    // intentionally keeps per-patient memory across ward switches
  }, [patient.id]);

  const assessment = useMemo(() => assessSepsis3(mergedInput), [mergedInput]);

  const bundleSteps = useMemo(
    () => createHour1BundleSteps(mergedInput, bundleDoneByPatient[patient.id]),
    [mergedInput, bundleDoneByPatient, patient.id]
  );

  const compliance = useMemo(
    () => computeHour1BundleCompliance(bundleSteps),
    [bundleSteps]
  );

  const updateField = <K extends keyof SepsisAssessmentInput>(
    field: K,
    value: SepsisAssessmentInput[K]
  ) => {
    setOverridesByPatient((prev) => ({
      ...prev,
      [patient.id]: {
        ...(prev[patient.id] ?? {}),
        [field]: value,
      },
    }));
  };

  const handleToggleStep = (stepId: Hour1BundleStep['id']) => {
    setBundleDoneByPatient((prev) => {
      const current = { ...(prev[patient.id] ?? {}) };
      if (current[stepId]) {
        delete current[stepId];
      } else {
        current[stepId] = new Date().toISOString();
      }
      return {
        ...prev,
        [patient.id]: current,
      };
    });
  };

  const handleReset = () => {
    setOverridesByPatient((prev) => {
      const next = { ...prev };
      delete next[patient.id];
      return next;
    });
    setBundleDoneByPatient((prev) => {
      const next = { ...prev };
      delete next[patient.id];
      return next;
    });
  };

  const cardBg = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const subSurface = darkMode
    ? 'bg-[#0D1627] border-slate-800'
    : 'bg-slate-50/80 border-slate-200';
  const inputCls = darkMode
    ? 'bg-[#0B1220] border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-900';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  const alertTone = assessment.septicShockAlert
    ? darkMode
      ? 'bg-rose-950/85 border-rose-600 text-rose-100'
      : 'bg-[#FFF1F2] border-[#FB7185] text-[#9F1239]'
    : assessment.sepsisAlert
      ? darkMode
        ? 'bg-amber-950/70 border-amber-600 text-amber-100'
        : 'bg-[#FFFBEB] border-[#FBBF24] text-[#92400E]'
      : darkMode
        ? 'bg-emerald-950/50 border-emerald-800 text-emerald-200'
        : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]';

  const sofaOrganCells = [
    { label: 'Resp', detail: `P/F ${mergedInput.pao2Fio2Ratio}`, score: assessment.sofaBreakdown.respiration },
    { label: 'Coag', detail: `Plt ${mergedInput.plateletsKUl}`, score: assessment.sofaBreakdown.coagulation },
    { label: 'Liver', detail: `Bili ${mergedInput.bilirubinMgDl}`, score: assessment.sofaBreakdown.liver },
    { label: 'CV', detail: `MAP ${assessment.mapMmHg}`, score: assessment.sofaBreakdown.cardiovascular },
    { label: 'CNS', detail: `GCS ${mergedInput.gcs}`, score: assessment.sofaBreakdown.cns },
    { label: 'Renal', detail: `Cr ${mergedInput.creatinineMgDl}`, score: assessment.sofaBreakdown.renal },
  ];

  return (
    <section
      data-testid="sepsis-stewardship-panel"
      aria-label={copy.sepsisTitle}
      className={`rounded-xl border shadow-xs p-4 ${cardBg}`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <ClockBundleIcon className="w-4 h-4 text-[#0369A1] dark:text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold tracking-tight">
              {copy.sepsisTitle}
            </h3>
          </div>
          <p className={`text-[11px] mt-0.5 ${muted}`}>{copy.sepsisSubtitle}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span
            data-testid="sepsis-alert-badge"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold ${alertTone}`}
          >
            {assessment.sepsisAlert ? (
              <ShieldAlertIcon className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ShieldCheckIcon className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {assessment.septicShockAlert
                ? copy.septicShockBadge
                : assessment.sepsisAlert
                  ? copy.sepsisAlertBadge
                  : copy.sepsisClearBadge}
            </span>
          </span>

          <button
            type="button"
            data-testid="sepsis-reset-btn"
            onClick={handleReset}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
              darkMode
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <RefreshIcon className="w-3 h-3" />
            {copy.sepsisResetBtn}
          </button>
        </div>
      </div>

      {/* Top Sepsis-3 KPI Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 mb-3">
        {/* qSOFA Card */}
        <div className={`rounded-lg border p-3 ${subSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Bedside qSOFA (0–3)
            </span>
            <span
              data-testid="sepsis-qsofa-score"
              className={`font-mono text-base font-bold ${
                assessment.qsofaPositive
                  ? 'text-[#E11D48]'
                  : 'text-[#059669] dark:text-emerald-400'
              }`}
            >
              {assessment.qsofaScore} / 3
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {[
              { label: `RR >= 22 (${mergedInput.respirationRate})`, hit: assessment.qsofaCriteria.tachypneaRrGe22 },
              { label: `SBP <= 100 (${mergedInput.systolicBp})`, hit: assessment.qsofaCriteria.hypotensionSbpLe100 },
              { label: `GCS < 15 (${mergedInput.gcs})`, hit: assessment.qsofaCriteria.alteredMentationGcsLt15 },
            ].map((item) => (
              <span
                key={item.label}
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                  item.hit
                    ? darkMode
                      ? 'bg-rose-950/70 border-rose-700 text-rose-200 font-semibold'
                      : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#BE123C] font-semibold'
                    : darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-400'
                      : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                {item.label}
              </span>
            ))}
          </div>
        </div>

        {/* SOFA Card */}
        <div className={`rounded-lg border p-3 ${subSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              SOFA Organ Score (0–24)
            </span>
            <span
              data-testid="sepsis-sofa-score"
              className={`font-mono text-base font-bold ${
                assessment.sofaDelta >= 2
                  ? 'text-[#E11D48]'
                  : 'text-[#059669] dark:text-emerald-400'
              }`}
            >
              {assessment.sofaTotal}{' '}
              <span className="text-[11px] font-semibold">
                (Delta +{assessment.sofaDelta})
              </span>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 mt-2">
            {sofaOrganCells.map((cell) => (
              <div
                key={cell.label}
                className={`rounded border px-1.5 py-0.5 text-center font-mono text-[10px] ${
                  cell.score >= 3
                    ? darkMode
                      ? 'bg-rose-950/70 border-rose-700 text-rose-200 font-bold'
                      : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#BE123C] font-bold'
                    : cell.score >= 1
                      ? darkMode
                        ? 'bg-amber-950/60 border-amber-700 text-amber-200 font-semibold'
                        : 'bg-[#FFFBEB] border-[#FCD34D] text-[#B45309] font-semibold'
                      : darkMode
                        ? 'bg-slate-900 border-slate-800 text-slate-400'
                        : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                {cell.label}: +{cell.score}
              </div>
            ))}
          </div>
        </div>

        {/* Mortality & Crystalloid Bolus Card */}
        <div className={`rounded-lg border p-3 ${subSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Mortality &amp; Fluid Target
            </span>
            <span
              data-testid="sepsis-mortality-tier"
              className={`font-mono text-[11px] font-bold uppercase px-1.5 py-0.5 rounded ${alertTone}`}
            >
              {assessment.mortalityRiskTier}
            </span>
          </div>
          <div className="font-mono text-xs font-bold mt-1.5">
            {assessment.estimatedMortalityRange}
          </div>
          <div className={`font-mono text-[11px] mt-1 ${muted}`}>
            30 mL/kg Bolus: <strong className="text-current">{assessment.crystalloidBolusMl} mL</strong> • Lactate{' '}
            <strong className={mergedInput.serumLactateMmolL >= 4 ? 'text-[#E11D48]' : 'text-current'}>
              {mergedInput.serumLactateMmolL.toFixed(1)} mmol/L
            </strong>
          </div>
        </div>
      </div>

      {/* Interactive Organ Parameters Workbench (Live SOFA Recalculation) */}
      <div className={`rounded-lg border p-2.5 mb-3 ${subSurface}`}>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
          <label className="block">
            <span className={`block text-[10px] font-medium mb-0.5 ${muted}`}>
              PaO2/FiO2
            </span>
            <input
              type="number"
              min={40}
              max={600}
              step={10}
              data-testid="sepsis-input-pao2fio2"
              value={mergedInput.pao2Fio2Ratio}
              onChange={(e) =>
                updateField('pao2Fio2Ratio', Math.max(40, Number(e.target.value) || 40))
              }
              className={`w-full rounded border px-2 py-1 font-mono text-xs ${inputCls}`}
            />
          </label>

          <label className="block">
            <span className={`block text-[10px] font-medium mb-0.5 ${muted}`}>
              Platelets (k/uL)
            </span>
            <input
              type="number"
              min={5}
              max={600}
              step={5}
              data-testid="sepsis-input-platelets"
              value={mergedInput.plateletsKUl}
              onChange={(e) =>
                updateField('plateletsKUl', Math.max(5, Number(e.target.value) || 5))
              }
              className={`w-full rounded border px-2 py-1 font-mono text-xs ${inputCls}`}
            />
          </label>

          <label className="block">
            <span className={`block text-[10px] font-medium mb-0.5 ${muted}`}>
              Bilirubin (mg/dL)
            </span>
            <input
              type="number"
              min={0.1}
              max={25}
              step={0.2}
              data-testid="sepsis-input-bilirubin"
              value={mergedInput.bilirubinMgDl}
              onChange={(e) =>
                updateField('bilirubinMgDl', Math.max(0.1, Number(e.target.value) || 0.1))
              }
              className={`w-full rounded border px-2 py-1 font-mono text-xs ${inputCls}`}
            />
          </label>

          <label className="block">
            <span className={`block text-[10px] font-medium mb-0.5 ${muted}`}>
              GCS (3–15)
            </span>
            <input
              type="number"
              min={3}
              max={15}
              data-testid="sepsis-input-gcs"
              value={mergedInput.gcs}
              onChange={(e) =>
                updateField(
                  'gcs',
                  Math.max(3, Math.min(15, Math.round(Number(e.target.value) || 15)))
                )
              }
              className={`w-full rounded border px-2 py-1 font-mono text-xs ${inputCls}`}
            />
          </label>

          <label className="block">
            <span className={`block text-[10px] font-medium mb-0.5 ${muted}`}>
              Lactate (mmol/L)
            </span>
            <input
              type="number"
              min={0.3}
              max={20}
              step={0.1}
              data-testid="sepsis-input-lactate"
              value={mergedInput.serumLactateMmolL}
              onChange={(e) =>
                updateField(
                  'serumLactateMmolL',
                  Math.max(0.3, Number(e.target.value) || 0.3)
                )
              }
              className={`w-full rounded border px-2 py-1 font-mono text-xs ${inputCls}`}
            />
          </label>

          <label className="block">
            <span className={`block text-[10px] font-medium mb-0.5 ${muted}`}>
              Vasopressor
            </span>
            <select
              data-testid="sepsis-input-vasopressor"
              value={mergedInput.vasopressor}
              onChange={(e) =>
                updateField('vasopressor', e.target.value as VasopressorTier)
              }
              className={`w-full rounded border px-1.5 py-1 font-mono text-[11px] ${inputCls}`}
            >
              {VASOPRESSOR_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Clinical Alert Summary */}
      <div className={`rounded-lg border px-3 py-2 text-xs mb-3 flex items-start gap-2 ${alertTone}`}>
        {assessment.sepsisAlert ? (
          <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <ShieldCheckIcon className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span className="leading-relaxed">{assessment.clinicalSummary}</span>
      </div>

      {/* Surviving Sepsis Campaign Hour-1 Bundle Tracker */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="text-xs font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300">
            {copy.hour1BundleTitle}
          </div>
          <div className="flex items-center gap-2">
            <div className="w-24 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  compliance.allCompleted ? 'bg-[#059669]' : 'bg-[#0369A1]'
                }`}
                style={{ width: `${compliance.compliancePercent}%` }}
              />
            </div>
            <span
              data-testid="sepsis-bundle-compliance"
              className={`font-mono text-xs font-bold ${
                compliance.allCompleted
                  ? 'text-[#059669] dark:text-emerald-400'
                  : 'text-[#0369A1] dark:text-sky-300'
              }`}
            >
              {compliance.compliancePercent}% ({compliance.completedCount}/{compliance.totalCount})
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          {bundleSteps.map((step) => (
            <button
              key={step.id}
              type="button"
              data-testid={`sepsis-step-${step.id}`}
              aria-pressed={step.completed}
              onClick={() => handleToggleStep(step.id)}
              className={`w-full text-left rounded-lg border px-3 py-2 transition-colors flex items-start justify-between gap-2.5 cursor-pointer ${
                step.completed
                  ? darkMode
                    ? 'bg-emerald-950/45 border-emerald-700/80 text-emerald-100'
                    : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
                  : darkMode
                    ? 'bg-[#0D1627] border-slate-800 hover:border-sky-600 text-slate-200'
                    : 'bg-slate-50/80 border-slate-200 hover:border-[#0369A1] text-slate-800'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                    step.completed
                      ? 'bg-[#059669] border-[#059669] text-white'
                      : darkMode
                        ? 'border-slate-600 bg-slate-900'
                        : 'border-slate-300 bg-white'
                  }`}
                >
                  {step.completed && <CheckIcon className="w-3 h-3" />}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold opacity-75">
                      #{step.order}
                    </span>
                    <span className="text-xs font-semibold">{step.title}</span>
                    {step.requiredNow && !step.completed && (
                      <span className="font-mono text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#E11D48]/15 text-[#E11D48] dark:text-rose-300">
                        STAT
                      </span>
                    )}
                  </div>
                  <p className={`text-[11px] mt-0.5 leading-snug ${step.completed ? 'opacity-85' : muted}`}>
                    {step.detail}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right font-mono text-[10px]">
                {step.completed && step.completedAt ? (
                  <span className="text-[#059669] dark:text-emerald-300 font-semibold">
                    {formatUtcTime(step.completedAt)}
                  </span>
                ) : (
                  <span className={muted}>Pending</span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export default SepsisStewardshipPanel;
