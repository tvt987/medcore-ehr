import { useMemo, useState } from 'react';
import type { News2RiskLevel, PatientRecord } from '../engines/types';
import type { RankedPatient } from '../engines/triageNews2Engine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersWardIcon,
  XIcon,
} from './Icons';

interface WardQueueSidebarProps {
  rankedPatients: RankedPatient[];
  selectedPatientId: string;
  onSelectPatient: (patientId: string) => void;
  onOpenAdmission: () => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

type AcuityFilter = 'all' | 'critical' | 'urgent' | 'stable';

function getRiskVisuals(level: News2RiskLevel, darkMode: boolean) {
  switch (level) {
    case 'high':
      return {
        stripe: 'bg-[#E11D48]',
        dot: 'bg-[#FB7185]',
        railBtn: darkMode
          ? 'border-rose-600/80 bg-rose-950/75 text-rose-200'
          : 'border-rose-300 bg-rose-50 text-[#BE123C]',
        badge: darkMode
          ? 'bg-rose-950/80 text-rose-300 border-rose-700/70'
          : 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]',
        label: 'CRITICAL',
      };
    case 'medium':
      return {
        stripe: 'bg-[#D97706]',
        dot: 'bg-amber-400',
        railBtn: darkMode
          ? 'border-amber-600/75 bg-amber-950/70 text-amber-200'
          : 'border-amber-300 bg-amber-50 text-[#B45309]',
        badge: darkMode
          ? 'bg-amber-950/70 text-amber-300 border-amber-700/70'
          : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
        label: 'MEDIUM',
      };
    case 'low_medium':
      return {
        stripe: 'bg-[#0369A1]',
        dot: 'bg-sky-400',
        railBtn: darkMode
          ? 'border-sky-600/75 bg-sky-950/70 text-sky-200'
          : 'border-sky-300 bg-sky-50 text-[#0369A1]',
        badge: darkMode
          ? 'bg-sky-950/70 text-sky-300 border-sky-700/70'
          : 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
        label: 'RED-3',
      };
    case 'low':
      return {
        stripe: 'bg-[#059669]',
        dot: 'bg-emerald-400',
        railBtn: darkMode
          ? 'border-emerald-700/70 bg-emerald-950/60 text-emerald-200'
          : 'border-emerald-300 bg-emerald-50 text-[#047857]',
        badge: darkMode
          ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70'
          : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
        label: 'STABLE',
      };
  }
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function WardQueueSidebar({
  rankedPatients,
  selectedPatientId,
  onSelectPatient,
  onOpenAdmission,
  copy,
  darkMode,
}: WardQueueSidebarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AcuityFilter>('all');

  const counts = useMemo(() => {
    let critical = 0;
    let urgent = 0;
    let stable = 0;
    for (const item of rankedPatients) {
      if (item.news2.riskLevel === 'high') critical++;
      else if (
        item.news2.riskLevel === 'medium' ||
        item.news2.riskLevel === 'low_medium'
      )
        urgent++;
      else stable++;
    }
    return { all: rankedPatients.length, critical, urgent, stable };
  }, [rankedPatients]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rankedPatients.filter(({ patient, news2 }) => {
      if (filter === 'critical' && news2.riskLevel !== 'high') return false;
      if (
        filter === 'urgent' &&
        news2.riskLevel !== 'medium' &&
        news2.riskLevel !== 'low_medium'
      )
        return false;
      if (filter === 'stable' && news2.riskLevel !== 'low') return false;

      if (!q) return true;
      return (
        patient.fullName.toLowerCase().includes(q) ||
        patient.mrn.toLowerCase().includes(q) ||
        patient.bed.toLowerCase().includes(q) ||
        patient.ward.toLowerCase().includes(q) ||
        patient.primaryDiagnosis.toLowerCase().includes(q)
      );
    });
  }, [rankedPatients, query, filter]);

  const surface = darkMode
    ? 'bg-[#0D1628] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  const filterButtons: Array<{ id: AcuityFilter; label: string; count: number }> = [
    { id: 'all', label: copy.filterAll, count: counts.all },
    { id: 'critical', label: copy.filterCritical, count: counts.critical },
    { id: 'urgent', label: copy.filterUrgent, count: counts.urgent },
    { id: 'stable', label: copy.filterStable, count: counts.stable },
  ];

  const renderFullCensusList = (isDesktopDrawer: boolean) => (
    <div
      className={`flex flex-col rounded-xl border shadow-xl overflow-hidden ${surface} ${
        isDesktopDrawer ? 'w-[310px] max-h-[calc(100vh-88px)]' : 'w-full'
      }`}
    >
      <div
        className={`px-3.5 py-2.5 border-b ${
          darkMode ? 'border-slate-800 bg-[#08101F]' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <UsersWardIcon className="w-4 h-4 text-[#0369A1] dark:text-sky-400 shrink-0" />
            <h2 className="text-sm font-semibold tracking-tight truncate">
              {copy.wardQueueTitle}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#0369A1]/15 text-[#0369A1] dark:text-sky-300">
              {rankedPatients.length}
            </span>
            <button
              type="button"
              data-testid={isDesktopDrawer ? 'ward-drawer-admit-btn' : 'ward-mobile-admit-btn'}
              onClick={() => {
                setDrawerOpen(false);
                onOpenAdmission();
              }}
              title={copy.admitPatientBtn}
              aria-label={copy.admitPatientBtn}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#0369A1] text-white text-[10.5px] font-semibold hover:bg-[#0284C7] cursor-pointer"
            >
              <UserPlusIcon className="w-3 h-3" />
              <span>+</span>
            </button>
            {isDesktopDrawer && (
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close Ward Census"
                className="p-1 rounded hover:bg-slate-700/30 cursor-pointer"
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <p className={`text-[11px] mt-0.5 ${muted}`}>{copy.sortedByNews2}</p>

        <div className="relative mt-2">
          <SearchIcon
            className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${muted}`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPatients}
            aria-label={copy.searchPatients}
            className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-[#0369A1]/40 ${
              darkMode
                ? 'bg-[#070E1B] border-slate-700 text-slate-100 placeholder:text-slate-500'
                : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
            }`}
          />
        </div>

        <div className="flex flex-wrap gap-1 mt-2">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0369A1] text-white'
                    : darkMode
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {btn.label} ({btn.count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="divide-y divide-slate-200/70 dark:divide-slate-800 overflow-y-auto clinical-scroll flex-1">
        {filtered.map(({ patient, news2 }) => {
          const isSelected = patient.id === selectedPatientId;
          const visuals = getRiskVisuals(news2.riskLevel, darkMode);
          const hasAllergy = patient.allergies.length > 0;

          return (
            <button
              key={patient.id}
              type="button"
              data-testid={`ward-patient-${patient.id}`}
              onClick={() => {
                onSelectPatient(patient.id);
                setDrawerOpen(false);
              }}
              className={`w-full text-left relative pl-3.5 pr-3 py-2.5 transition-colors cursor-pointer block ${
                isSelected
                  ? darkMode
                    ? 'bg-[#0369A1]/22'
                    : 'bg-[#E0F2FE]/60'
                  : darkMode
                    ? 'hover:bg-slate-800/50'
                    : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`absolute left-0 top-0 bottom-0 w-1 ${visuals.stripe}`}
                aria-hidden="true"
              />

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate">
                      {patient.fullName}
                    </span>
                    <span className={`text-[10.5px] shrink-0 ${muted}`}>
                      {patient.ageYears}
                      {patient.sex === 'female' ? 'F' : 'M'}
                    </span>
                  </div>
                  <div className={`flex items-center gap-1 mt-0.5 font-mono text-[10.5px] ${muted}`}>
                    <span>{patient.mrn}</span>
                    <span>·</span>
                    <span className="font-semibold text-[#0369A1] dark:text-sky-400">
                      {patient.bed}
                    </span>
                  </div>
                </div>

                <div
                  className={`flex flex-col items-end shrink-0 px-1.5 py-0.5 rounded border ${visuals.badge}`}
                >
                  <span className="font-mono text-[11px] font-bold leading-tight">
                    NEWS2 {news2.totalScore}
                  </span>
                  <span className="text-[9px] font-semibold tracking-wider uppercase leading-tight">
                    {visuals.label}
                  </span>
                </div>
              </div>

              <div
                className={`mt-1.5 flex items-center gap-2.5 font-mono text-[10.5px] ${
                  darkMode ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                <span>
                  HR <strong>{patient.vitals.heartRate}</strong>
                </span>
                <span>
                  SpO2 <strong>{patient.vitals.spo2}%</strong>
                </span>
                <span>
                  BP{' '}
                  <strong>
                    {patient.vitals.systolicBp}/{patient.vitals.diastolicBp}
                  </strong>
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {hasAllergy ? (
                  patient.allergies.map((alg) => (
                    <span
                      key={alg.id}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold border ${
                        darkMode
                          ? 'bg-rose-950/70 text-rose-300 border-rose-800/80'
                          : 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]'
                      }`}
                    >
                      <AlertTriangleIcon className="w-2.5 h-2.5 shrink-0" />
                      {alg.substance}
                    </span>
                  ))
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-medium border ${
                      darkMode
                        ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60'
                        : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                    }`}
                  >
                    <ShieldCheckIcon className="w-2.5 h-2.5 shrink-0" />
                    NKDA
                  </span>
                )}
              </div>
            </button>
          );
        })}

        {filtered.length === 0 && (
          <div className={`p-5 text-center text-xs ${muted}`}>
            No matching ward patients.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <aside aria-label={copy.wardQueueTitle} className="relative">
      {/* Desktop (>= xl): Sleek 52px Vertical Icon-Only Ward Acuity Rail */}
      <div
        data-testid="ward-icon-rail"
        className={`hidden xl:flex flex-col items-center w-[52px] py-2 px-1 gap-2 rounded-xl border shadow-xs ${surface}`}
      >
        {/* Expand Ward Census Slide-out Button */}
        <button
          type="button"
          data-testid="ward-rail-toggle-btn"
          onClick={() => setDrawerOpen((o) => !o)}
          aria-expanded={drawerOpen}
          aria-label={copy.wardQueueTitle}
          title={`${copy.wardQueueTitle} (${rankedPatients.length})`}
          className={`w-9 h-9 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
            drawerOpen
              ? 'bg-[#0369A1] border-sky-400 text-white'
              : darkMode
                ? 'bg-[#08101F] border-slate-700 text-sky-300 hover:border-sky-500'
                : 'bg-slate-50 border-slate-200 text-[#0369A1] hover:bg-sky-50'
          }`}
        >
          <UsersWardIcon className="w-4 h-4 shrink-0" />
          <span className="font-mono text-[9px] font-bold leading-none">
            {rankedPatients.length}
          </span>
        </button>

        <div
          className={`w-7 h-px ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`}
          aria-hidden="true"
        />

        {/* Ranked Patient Acuity Rail Icons */}
        <div className="flex flex-col items-center gap-1.5 w-full">
          {rankedPatients.map(({ patient, news2 }) => {
            const active = patient.id === selectedPatientId;
            const visuals = getRiskVisuals(news2.riskLevel, darkMode);
            const initials = getInitials(patient.fullName);

            return (
              <button
                key={patient.id}
                type="button"
                data-testid={`ward-rail-patient-${patient.id}`}
                onClick={() => onSelectPatient(patient.id)}
                aria-label={`${patient.fullName} (${patient.bed}) NEWS2 ${news2.totalScore}`}
                title={`${patient.fullName} · ${patient.bed} · NEWS2 ${news2.totalScore} (${visuals.label})`}
                className={`relative w-9 h-10 rounded-lg border flex flex-col items-center justify-center transition-all cursor-pointer ${
                  active
                    ? 'ring-2 ring-cyan-400 border-cyan-300 bg-[#0369A1] text-white'
                    : visuals.railBtn
                }`}
              >
                <span
                  className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${visuals.dot}`}
                  aria-hidden="true"
                />
                <span className="font-mono text-[10px] font-bold leading-none">
                  {initials}
                </span>
                <span className="font-mono text-[9px] font-bold leading-none mt-1 opacity-90">
                  N{news2.totalScore}
                </span>
              </button>
            );
          })}
        </div>

        <div
          className={`w-7 h-px ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`}
          aria-hidden="true"
        />

        {/* Quick Inpatient Admit Icon Button */}
        <button
          type="button"
          data-testid="ward-admit-btn"
          onClick={onOpenAdmission}
          aria-label={copy.admitPatientBtn}
          title={copy.admitPatientBtn}
          className="w-9 h-9 rounded-lg bg-[#059669] hover:bg-[#047857] text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <UserPlusIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Desktop Slide-Out Ward Census Overlay Drawer */}
      {drawerOpen && (
        <div
          data-testid="ward-slideout-drawer"
          className="hidden xl:block absolute left-[60px] top-0 z-40"
        >
          {renderFullCensusList(true)}
        </div>
      )}

      {/* Mobile / Tablet (< xl): Full Ward Census List */}
      <div className="xl:hidden">{renderFullCensusList(false)}</div>
    </aside>
  );
}

export type { PatientRecord };
