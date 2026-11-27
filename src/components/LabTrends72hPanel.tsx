import { useEffect, useMemo, useState } from 'react';
import type { PatientRecord } from '../engines/types';
import {
  buildSparklineGeometry,
  computeBiomarkerVelocity,
  getPatient72hBiomarkers,
  type LabBiomarker72hSeries,
} from '../engines/labTrendsEngine';
import type { ClinicalCopy } from '../i18n/translations';
import { DownloadIcon, TrendChartIcon } from './Icons';

export interface LabTrends72hPanelProps {
  patient: PatientRecord;
  onExportCsv: () => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

function Biomarker72hCard({
  series,
  darkMode,
  refLabel,
}: {
  series: LabBiomarker72hSeries;
  darkMode: boolean;
  refLabel: string;
}) {
  const velocity = useMemo(() => computeBiomarkerVelocity(series), [series]);
  const geo = useMemo(
    () => buildSparklineGeometry(series, 240, 80, 12, 10),
    [series]
  );

  const [activeIdx, setActiveIdx] = useState<number>(series.points.length - 1);

  useEffect(() => {
    setActiveIdx(series.points.length - 1);
  }, [series]);

  const inspected = geo.points[activeIdx] ?? geo.points[geo.points.length - 1];

  const strokeColor =
    velocity.status === 'critical_high'
      ? '#E11D48'
      : velocity.status === 'elevated' || velocity.status === 'low'
        ? '#D97706'
        : '#059669';

  const areaFill =
    velocity.status === 'critical_high'
      ? 'rgba(225, 29, 72, 0.11)'
      : velocity.status === 'elevated' || velocity.status === 'low'
        ? 'rgba(217, 119, 6, 0.11)'
        : 'rgba(5, 150, 105, 0.11)';

  const velocityBadgeCls =
    velocity.clinicalTrend === 'worsening'
      ? darkMode
        ? 'bg-rose-950/80 border-rose-700 text-rose-200'
        : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#BE123C]'
      : velocity.clinicalTrend === 'improving'
        ? darkMode
          ? 'bg-emerald-950/70 border-emerald-700 text-emerald-200'
          : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#047857]'
        : darkMode
          ? 'bg-slate-800 border-slate-700 text-slate-300'
          : 'bg-slate-100 border-slate-300 text-slate-700';

  const inspectedStatusLabel = inspected.isCriticalHigh
    ? 'CRITICAL HIGH'
    : inspected.isOutOfRange
      ? 'ELEVATED'
      : 'NORMAL';

  return (
    <div
      data-testid={`lab-sparkline-card-${series.key}`}
      className={`rounded-lg border p-3 flex flex-col justify-between ${
        darkMode
          ? 'bg-[#0D1627] border-slate-800'
          : 'bg-slate-50/75 border-slate-200'
      }`}
    >
      {/* Card Title + Latest Value + Velocity Badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">{series.name}</div>
          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            LOINC {series.loincCode} • 72h Window
          </div>
        </div>
        <div className="text-right shrink-0">
          <div
            className={`font-mono text-sm font-bold leading-tight ${
              velocity.status === 'critical_high'
                ? 'text-[#E11D48]'
                : velocity.status === 'elevated'
                  ? 'text-[#D97706]'
                  : 'text-[#059669] dark:text-emerald-400'
            }`}
          >
            {velocity.latestValue}{' '}
            <span className="text-[10px] font-medium">{series.unit}</span>
          </div>
          <span
            data-testid={`lab-velocity-${series.key}`}
            className={`inline-block mt-0.5 font-mono text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${velocityBadgeCls}`}
          >
            {velocity.badgeText}
          </span>
        </div>
      </div>

      {/* Interactive 72h Crisp SVG Sparkline */}
      <svg
        viewBox={`0 0 ${geo.width} ${geo.height}`}
        className="w-full h-20 mt-2 overflow-visible select-none"
        role="img"
        aria-label={`${series.name} 72-hour longitudinal sparkline`}
      >
        {/* Critical-High Shaded Alert Zone */}
        <rect
          x={6}
          y={geo.criticalHighZone.y}
          width={geo.width - 12}
          height={geo.criticalHighZone.height}
          rx={2}
          fill={darkMode ? 'rgba(225, 29, 72, 0.16)' : 'rgba(225, 29, 72, 0.10)'}
        />
        <line
          x1={6}
          x2={geo.width - 6}
          y1={geo.criticalHighZone.lineY}
          y2={geo.criticalHighZone.lineY}
          stroke="#E11D48"
          strokeWidth={0.9}
          strokeDasharray="3 2.5"
          opacity={0.75}
        />

        {/* Normal Reference Band */}
        <rect
          x={6}
          y={geo.normalBand.y}
          width={geo.width - 12}
          height={geo.normalBand.height}
          rx={2}
          fill={darkMode ? 'rgba(16, 185, 129, 0.16)' : 'rgba(5, 150, 105, 0.13)'}
        />

        {/* Area Fill & Trajectory Polyline */}
        <path d={geo.areaPath} fill={areaFill} />
        <polyline
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={geo.polylinePoints}
        />

        {/* Vertical Hover Guide */}
        <line
          x1={inspected.x}
          x2={inspected.x}
          y1={8}
          y2={geo.height - 8}
          stroke={darkMode ? '#64748B' : '#94A3B8'}
          strokeWidth={0.9}
          strokeDasharray="2 2"
        />

        {/* Interactive Time-Point Nodes */}
        {geo.points.map((pt, idx) => {
          const isSelected = idx === activeIdx;
          return (
            <g key={pt.timestamp}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isSelected ? 4.4 : 2.6}
                fill={pt.isCriticalHigh ? '#E11D48' : strokeColor}
                stroke={darkMode ? '#0D1627' : '#FFFFFF'}
                strokeWidth={isSelected ? 1.8 : 1}
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={10}
                fill="transparent"
                className="cursor-pointer"
                tabIndex={0}
                role="button"
                aria-label={`${series.shortName} at ${pt.label}: ${pt.value} ${series.unit}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onFocus={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(idx)}
              />
            </g>
          );
        })}
      </svg>

      {/* Inline Hoverable Time-Point Inspection Bar */}
      <div
        data-testid={`lab-inspect-${series.key}`}
        className={`mt-1.5 rounded border px-2 py-1 flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] ${
          darkMode
            ? 'bg-[#0B1220] border-slate-800 text-slate-300'
            : 'bg-white border-slate-200 text-slate-700'
        }`}
      >
        <span>
          <strong>{inspected.label}</strong>: {inspected.value} {series.unit}{' '}
          <span
            className={
              inspected.isCriticalHigh
                ? 'text-[#E11D48] font-bold'
                : inspected.isOutOfRange
                  ? 'text-[#D97706] font-semibold'
                  : 'text-[#059669] dark:text-emerald-400 font-semibold'
            }
          >
            [{inspectedStatusLabel}]
          </span>
        </span>
        <span className="text-slate-500 dark:text-slate-400">
          {refLabel} {series.referenceLow}–{series.referenceHigh} • Crit &gt;={series.criticalHigh}
        </span>
      </div>
    </div>
  );
}

export function LabTrends72hPanel({
  patient,
  onExportCsv,
  copy,
  darkMode,
}: LabTrends72hPanelProps) {
  const biomarkers = useMemo(() => getPatient72hBiomarkers(patient), [patient]);

  const cardBg = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <section
      data-testid="lab-trends-72h-panel"
      aria-label={copy.lab72hTitle}
      className={`rounded-xl border shadow-xs p-4 ${cardBg}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TrendChartIcon className="w-4 h-4 text-[#0369A1] dark:text-sky-400 shrink-0" />
            <h3 className="text-sm font-semibold tracking-tight">
              {copy.lab72hTitle}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[10.5px]">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/35 border border-emerald-600/50 inline-block" />
              <span className={muted}>{copy.normalBandLabel}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/25 border border-rose-500/70 inline-block" />
              <span className={muted}>{copy.criticalZoneLabel}</span>
            </span>
            <span className={`hidden sm:inline ${muted}`}>
              • {copy.hoverInspectHint}
            </span>
          </div>
        </div>

        <button
          type="button"
          data-testid="export-csv-btn"
          onClick={onExportCsv}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
            darkMode
              ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <DownloadIcon className="w-3.5 h-3.5 text-[#0369A1] dark:text-sky-400" />
          {copy.exportCsv}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {biomarkers.map((series) => (
          <Biomarker72hCard
            key={`${patient.id}-${series.key}`}
            series={series}
            darkMode={darkMode}
            refLabel={copy.refRange}
          />
        ))}
      </div>
    </section>
  );
}

export default LabTrends72hPanel;
