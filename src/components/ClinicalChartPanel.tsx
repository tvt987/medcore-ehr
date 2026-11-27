import { useEffect, useState } from 'react';
import type {
  LabTrendSeries,
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
  SoapNote,
} from '../engines/types';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  ClipboardFileIcon,
  DownloadIcon,
  ShieldCheckIcon,
} from './Icons';

interface ClinicalChartPanelProps {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  onSaveSoapNote: (soap: SoapNote) => void;
  onExportCsv: () => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

function LabSparkline({
  series,
  darkMode,
  refLabel,
}: {
  series: LabTrendSeries;
  darkMode: boolean;
  refLabel: string;
}) {
  const values = series.points.map((p) => p.value);
  const latest = values[values.length - 1];
  const prev = values.length > 1 ? values[values.length - 2] : latest;
  const isOutOfRange = latest < series.referenceLow || latest > series.referenceHigh;
  const delta = Math.round((latest - prev) * 100) / 100;

  const minVal = Math.min(...values, series.referenceLow);
  const maxVal = Math.max(...values, series.referenceHigh);
  const span = Math.max(0.001, maxVal - minVal);
  const padMin = minVal - span * 0.12;
  const padMax = maxVal + span * 0.12;
  const padSpan = padMax - padMin;

  const width = 180;
  const height = 46;
  const xStep = values.length > 1 ? (width - 16) / (values.length - 1) : 0;

  const toY = (v: number) => height - 6 - ((v - padMin) / padSpan) * (height - 12);
  const pointsStr = values
    .map((v, idx) => `${8 + idx * xStep},${toY(v).toFixed(1)}`)
    .join(' ');

  const refTopY = toY(series.referenceHigh);
  const refBottomY = toY(series.referenceLow);
  const refHeight = Math.max(2, refBottomY - refTopY);

  const strokeColor = isOutOfRange ? '#E11D48' : '#059669';

  return (
    <div
      className={`rounded-lg border p-3 flex flex-col justify-between ${
        darkMode
          ? 'bg-[#0D1627] border-slate-800'
          : 'bg-slate-50/75 border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">{series.name}</div>
          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            LOINC {series.loincCode}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div
            className={`font-mono text-sm font-bold leading-tight ${
              isOutOfRange
                ? 'text-[#E11D48]'
                : 'text-[#059669] dark:text-emerald-400'
            }`}
          >
            {latest} <span className="text-[10px] font-medium">{series.unit}</span>
          </div>
          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {delta > 0 ? `+${delta}` : delta === 0 ? '0.0' : `${delta}`}
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-12 mt-1.5 overflow-visible"
        role="img"
        aria-label={`${series.name} trend sparkline`}
      >
        {/* Reference Normal Band */}
        <rect
          x={4}
          y={refTopY}
          width={width - 8}
          height={refHeight}
          rx={2}
          fill={darkMode ? 'rgba(16, 185, 129, 0.14)' : 'rgba(5, 150, 105, 0.11)'}
        />
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pointsStr}
        />
        {values.map((v, idx) => (
          <circle
            key={series.points[idx].timestamp}
            cx={8 + idx * xStep}
            cy={toY(v)}
            r={idx === values.length - 1 ? 3.2 : 2.1}
            fill={strokeColor}
          />
        ))}
      </svg>

      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-1">
        <span>
          {refLabel}: {series.referenceLow}–{series.referenceHigh}
        </span>
        <span>{series.points[series.points.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function ClinicalChartPanel({
  patient,
  news2,
  renal,
  onSaveSoapNote,
  onExportCsv,
  copy,
  darkMode,
}: ClinicalChartPanelProps) {
  const [editingSoap, setEditingSoap] = useState(false);
  const [draftSoap, setDraftSoap] = useState<SoapNote>(patient.soapNote);

  useEffect(() => {
    setEditingSoap(false);
    setDraftSoap(patient.soapNote);
  }, [patient.id, patient.soapNote]);

  const cardBg = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  const news2Tone =
    news2.riskLevel === 'high'
      ? darkMode
        ? 'bg-rose-950/70 border-rose-700/80 text-rose-200'
        : 'bg-[#FFF1F2] border-[#FECDD3] text-[#9F1239]'
      : news2.riskLevel === 'medium'
        ? darkMode
          ? 'bg-amber-950/60 border-amber-700/80 text-amber-200'
          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
        : news2.riskLevel === 'low_medium'
          ? darkMode
            ? 'bg-sky-950/60 border-sky-700/80 text-sky-200'
            : 'bg-[#E0F2FE] border-[#BAE6FD] text-[#075985]'
          : darkMode
            ? 'bg-emerald-950/60 border-emerald-700/80 text-emerald-200'
            : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]';

  const paramCells = [
    {
      label: copy.paramRr,
      value: `${patient.vitals.respirationRate}/m`,
      score: news2.breakdown.respirationRate,
    },
    {
      label: `${copy.paramSpo2} (S${patient.vitals.spo2Scale})`,
      value: `${patient.vitals.spo2}%`,
      score: news2.breakdown.spo2,
    },
    {
      label: copy.paramO2,
      value: patient.vitals.supplementalO2 ? 'O2' : 'Air',
      score: news2.breakdown.supplementalO2,
    },
    {
      label: copy.paramSbp,
      value: `${patient.vitals.systolicBp}`,
      score: news2.breakdown.systolicBp,
    },
    {
      label: copy.paramHr,
      value: `${patient.vitals.heartRate}`,
      score: news2.breakdown.heartRate,
    },
    {
      label: copy.paramAcvpu,
      value: patient.vitals.consciousness,
      score: news2.breakdown.consciousness,
    },
    {
      label: copy.paramTemp,
      value: `${patient.vitals.temperatureC.toFixed(1)}°`,
      score: news2.breakdown.temperatureC,
    },
  ];

  const handleSoapSave = () => {
    onSaveSoapNote({
      ...draftSoap,
      updatedAt: new Date().toISOString(),
    });
    setEditingSoap(false);
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Patient Clinical Header Banner */}
      <section className={`rounded-xl border shadow-xs p-4 ${cardBg}`}>
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                data-testid="active-patient-name"
                className="text-lg font-bold tracking-tight"
              >
                {patient.fullName}
              </h1>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[#0369A1]/10 text-[#0369A1] dark:text-sky-300">
                {copy.mrn}: {patient.mrn}
              </span>
              <span
                className={`font-mono text-xs font-medium px-2 py-0.5 rounded border ${
                  darkMode
                    ? 'border-slate-700 bg-slate-800/80 text-slate-300'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                {patient.ward} • {patient.bed}
              </span>
              <span
                className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  darkMode
                    ? 'border-emerald-800 bg-emerald-950/60 text-emerald-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                {patient.codeStatus}
              </span>
            </div>

            <p className="text-xs font-medium mt-1.5 text-slate-700 dark:text-slate-200">
              {patient.primaryDiagnosis}{' '}
              <span className="font-mono text-[11px] text-[#0369A1] dark:text-sky-400">
                [{patient.icd10Code}]
              </span>
            </p>

            <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs ${muted}`}>
              <span>
                {copy.dob}: <strong className="font-mono text-current">{patient.birthDate}</strong> ({patient.ageYears}y, {patient.sex === 'female' ? 'F' : 'M'})
              </span>
              <span>
                {copy.weight}: <strong className="font-mono text-current">{patient.weightKg} kg</strong> / {patient.heightCm} cm
              </span>
              <span>
                {copy.attending}: <strong className="text-current">{patient.attendingPhysician}</strong>
              </span>
            </div>
          </div>

          {/* Cockcroft-Gault Renal Function Pill */}
          <div
            data-testid="renal-crcl-badge"
            className={`rounded-lg border px-3 py-2 text-right shrink-0 ${
              renal.isSevereImpairment
                ? darkMode
                  ? 'bg-rose-950/70 border-rose-700 text-rose-200'
                  : 'bg-[#FFF1F2] border-[#FECDD3] text-[#9F1239]'
                : renal.isRenallyImpaired
                  ? darkMode
                    ? 'bg-amber-950/60 border-amber-700 text-amber-200'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  : darkMode
                    ? 'bg-emerald-950/50 border-emerald-800 text-emerald-200'
                    : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wider opacity-85">
              {copy.renalCrCl}
            </div>
            <div className="font-mono text-base font-bold leading-tight mt-0.5">
              {renal.creatinineClearanceMlMin} <span className="text-xs font-medium">mL/min</span>
            </div>
            <div className="font-mono text-[10px] opacity-90">
              {copy.serumCr} {patient.serumCreatinineMgDl} mg/dL • {renal.ckdStage}
            </div>
          </div>
        </div>

        {/* Allergy Banner Strip */}
        <div
          className={`mt-3 rounded-lg border px-3 py-2 flex flex-wrap items-center gap-2 text-xs ${
            patient.allergies.length > 0
              ? darkMode
                ? 'bg-rose-950/60 border-rose-800 text-rose-200'
                : 'bg-[#FFF1F2] border-[#FECDD3] text-[#9F1239]'
              : darkMode
                ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
          }`}
        >
          {patient.allergies.length > 0 ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide text-[11px] shrink-0">
                <AlertTriangleIcon className="w-3.5 h-3.5" />
                {copy.allergiesLabel}:
              </span>
              {patient.allergies.map((alg) => (
                <span
                  key={alg.id}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium text-[11px] ${
                    darkMode
                      ? 'bg-rose-900/70 text-rose-100'
                      : 'bg-white/90 text-[#9F1239] border border-[#FECDD3]'
                  }`}
                >
                  <strong>{alg.substance}</strong> — {alg.reaction}
                </span>
              ))}
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ShieldCheckIcon className="w-4 h-4" />
              {copy.nkda}
            </span>
          )}
        </div>
      </section>

      {/* RCP NEWS2 Clinical Escalation Matrix */}
      <section className={`rounded-xl border shadow-xs p-4 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">{copy.news2Title}</h3>
            <p className={`text-[11px] ${muted}`}>
              {copy.monitoringFreq}: <strong>{news2.monitoringFrequency}</strong>
            </p>
          </div>
          <div
            data-testid="active-news2-badge"
            className={`px-3 py-1 rounded-lg border font-mono text-xs font-bold flex items-center gap-2 ${news2Tone}`}
          >
            <span>NEWS2: {news2.totalScore} / 20</span>
            <span className="opacity-60">|</span>
            <span>{news2.riskLabel}</span>
          </div>
        </div>

        {/* 7-Parameter RCP Breakdown Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
          {paramCells.map((cell) => {
            const cellStyle =
              cell.score === 3
                ? darkMode
                  ? 'bg-rose-950/70 border-rose-700 text-rose-200'
                  : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#BE123C]'
                : cell.score === 2
                  ? darkMode
                    ? 'bg-amber-950/60 border-amber-700 text-amber-200'
                    : 'bg-[#FFFBEB] border-[#FCD34D] text-[#B45309]'
                  : cell.score === 1
                    ? darkMode
                      ? 'bg-sky-950/50 border-sky-800 text-sky-200'
                      : 'bg-[#E0F2FE]/70 border-[#7DD3FC] text-[#0369A1]'
                    : darkMode
                      ? 'bg-[#0D1627] border-slate-800 text-slate-300'
                      : 'bg-slate-50 border-slate-200 text-slate-700';

            return (
              <div
                key={cell.label}
                className={`rounded-lg border px-2 py-1.5 text-center ${cellStyle}`}
              >
                <div className="text-[10px] font-medium truncate opacity-85">
                  {cell.label}
                </div>
                <div className="font-mono text-xs font-bold mt-0.5">{cell.value}</div>
                <div className="font-mono text-[10px] font-semibold mt-0.5 opacity-90">
                  +{cell.score}
                </div>
              </div>
            );
          })}
        </div>

        <div className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${news2Tone}`}>
          <span className="font-bold uppercase tracking-wide text-[10px] mr-1.5">
            {copy.news2Protocol}:
          </span>
          <span>{news2.clinicalResponse}</span>
          {news2.hasSingleRedScore && (
            <span className="ml-2 font-mono text-[10px] font-bold underline">
              [{copy.singleRedFlag}]
            </span>
          )}
        </div>
      </section>

      {/* Lab Trend Sparklines */}
      <section className={`rounded-xl border shadow-xs p-4 ${cardBg}`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold tracking-tight">
            {copy.labTrendsTitle}
          </h3>
          <button
            type="button"
            data-testid="export-csv-btn"
            onClick={onExportCsv}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              darkMode
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <DownloadIcon className="w-3.5 h-3.5 text-[#0369A1] dark:text-sky-400" />
            {copy.exportCsv}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {patient.labTrends.map((series) => (
            <LabSparkline
              key={series.id}
              series={series}
              darkMode={darkMode}
              refLabel={copy.refRange}
            />
          ))}
        </div>
      </section>

      {/* Structured SOAP Clinical Note */}
      <section className={`rounded-xl border shadow-xs p-4 ${cardBg}`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ClipboardFileIcon className="w-4 h-4 text-[#0369A1]" />
            <h3 className="text-sm font-semibold tracking-tight">{copy.soapTitle}</h3>
          </div>
          {!editingSoap ? (
            <button
              type="button"
              onClick={() => setEditingSoap(true)}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-[#0369A1] dark:text-sky-300 bg-[#0369A1]/10 hover:bg-[#0369A1]/15 transition-colors cursor-pointer"
            >
              {copy.editSoap}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDraftSoap(patient.soapNote);
                  setEditingSoap(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                  darkMode
                    ? 'border-slate-700 text-slate-300'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                {copy.cancel}
              </button>
              <button
                type="button"
                onClick={handleSoapSave}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#0369A1] text-white hover:bg-[#0284C7] cursor-pointer"
              >
                {copy.saveSoap}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {(
            [
              ['subjective', copy.subjective],
              ['objective', copy.objective],
              ['assessment', copy.assessment],
              ['plan', copy.plan],
            ] as const
          ).map(([field, label]) => (
            <div
              key={field}
              className={`rounded-lg border p-2.5 ${
                darkMode
                  ? 'bg-[#0D1627] border-slate-800'
                  : 'bg-slate-50/75 border-slate-200'
              }`}
            >
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-400 mb-1">
                {label}
              </div>
              {editingSoap ? (
                <textarea
                  rows={3}
                  value={draftSoap[field]}
                  onChange={(e) =>
                    setDraftSoap((prev) => ({ ...prev, [field]: e.target.value }))
                  }
                  className={`w-full rounded border p-1.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0369A1]/40 ${
                    darkMode
                      ? 'bg-[#0B1220] border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              ) : (
                <p className="leading-relaxed text-slate-700 dark:text-slate-200">
                  {patient.soapNote[field]}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className={`mt-2.5 flex items-center justify-between text-[11px] font-mono ${muted}`}>
          <span>Signed: {patient.soapNote.author}</span>
          <span>Updated: {new Date(patient.soapNote.updatedAt).toLocaleString()}</span>
        </div>
      </section>
    </div>
  );
}
