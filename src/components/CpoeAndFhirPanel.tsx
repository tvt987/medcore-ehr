import { type ReactNode, startTransition, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type {
  ActiveMedicationOrder,
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
  SafeSubstituteRecommendation,
} from '../engines/types';
import {
  CLINICAL_FORMULARY,
  auditActiveMedicationRegimen,
  evaluateCpoeOrder,
  getFormularyDrug,
} from '../engines/drugInteractionEngine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  CheckIcon,
  CodeBracketIcon,
  PillIcon,
  PlusIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SwapIcon,
  XIcon,
} from './Icons';

export type RightPanelTab = 'cpoe' | 'fhir';

interface CpoeAndFhirPanelProps {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  onAddMedication: (order: ActiveMedicationOrder) => void;
  onRemoveMedication: (orderId: string) => void;
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  fhirSlot?: ReactNode;
  copy: ClinicalCopy;
  darkMode: boolean;
  locale?: 'en' | 'vi';
}

function translateTriggerTagVi(tag: string): string {
  return tag
    .replace('DDI:', 'Tương tác:')
    .replace('Allergy:', 'Dị ứng:')
    .replace('Renal CrCl < 30', 'Suy thận CrCl < 30')
    .replace('Renal Check', 'Kiểm tra thận')
    .replace('Safe Option', 'Lựa chọn an toàn')
    .replace('Cross-Reactivity', 'Phản ứng chéo')
    .replace('Warfarin Bleed', 'Nguy cơ chảy máu')
    .replace('Hyperkalemia', 'Tăng Kali máu');
}

function translateDiagnosisVi(diag: string): string {
  return diag
    .replace(
      'Acute Anterior STEMI with Cardiogenic Hypotension & CKD Stage 4',
      'Nhồi máu cơ tim cấp ST chênh lên thành trước kèm hạ HA & suy thận mạn GĐ 4',
    )
    .replace('Iodinated Contrast Media', 'Thuốc cản quang chứa Iod');
}

function translateFreqLabelVi(freq: string): string {
  return freq
    .replace('q5min PRN ischemic pain (hold if SBP < 90)', 'mỗi 5 phút khi đau ngực (ngưng nếu HATT < 90)')
    .replace('Once daily', '1 lần/ngày')
    .replace('BID (titrate to HR & MAP)', '2 lần/ngày (chỉnh liều theo mạch & HA)')
    .replace('x/day', ' lần/ngày');
}

function translateCkdStageVi(stage: string): string {
  return stage
    .replace('Stage', 'Giai đoạn')
    .replace('Severe', 'Nặng')
    .replace('Moderate', 'Trung bình')
    .replace('Mild', 'Nhẹ')
    .replace('Normal', 'Bình thường')
    .replace('Kidney Failure', 'Suy thận cuối');
}

function getPatientQuickTriggers(patient: PatientRecord): Array<{
  drugId: string;
  tag: string;
}> {
  switch (patient.id) {
    case 'pat-elena-vance':
      return [
        { drugId: 'sildenafil', tag: 'DDI: Nitroglycerin' },
        { drugId: 'amoxicillin', tag: 'Allergy: Penicillin' },
        { drugId: 'metformin', tag: 'Renal CrCl < 30' },
      ];
    case 'pat-marcus-chen':
      return [
        { drugId: 'aspirin', tag: 'DDI: Warfarin Bleed' },
        { drugId: 'spironolactone', tag: 'DDI: Hyperkalemia' },
        { drugId: 'clarithromycin', tag: 'DDI: Simvastatin' },
      ];
    case 'pat-nguyen-minh-tuan':
      return [
        { drugId: 'iv_contrast_iohexol', tag: 'DDI: Metformin' },
        { drugId: 'amoxicillin', tag: 'Allergy: Penicillin' },
        { drugId: 'cephalexin', tag: 'Cross-Reactivity' },
      ];
    case 'pat-sofia-lindqvist':
      return [
        { drugId: 'aspirin', tag: 'Allergy: NSAID' },
        { drugId: 'clopidogrel', tag: 'DDI: Omeprazole' },
        { drugId: 'acetaminophen', tag: 'Safe Option' },
      ];
    default: {
      // Dynamic smart triggers for newly admitted custom patients
      const triggers: Array<{ drugId: string; tag: string }> = [];
      if (patient.allergies.some((a) => a.allergenClass === 'penicillin')) {
        triggers.push({ drugId: 'amoxicillin', tag: 'Allergy: Penicillin' });
      }
      if (patient.allergies.some((a) => a.allergenClass === 'nsaid')) {
        triggers.push({ drugId: 'aspirin', tag: 'Allergy: NSAID' });
      }
      if (patient.allergies.some((a) => a.allergenClass === 'sulfa')) {
        triggers.push({ drugId: 'tmp_smx', tag: 'Allergy: Sulfa' });
      }
      triggers.push({ drugId: 'acetaminophen', tag: 'Safe Option' });
      if (triggers.length < 3) {
        triggers.push({ drugId: 'metformin', tag: 'Renal Check' });
      }
      if (triggers.length < 3) {
        triggers.push({ drugId: 'azithromycin', tag: 'Non-Beta-Lactam' });
      }
      return triggers.slice(0, 3);
    }
  }
}

export function CpoeAndFhirPanel({
  patient,
  news2,
  renal,
  onAddMedication,
  onRemoveMedication,
  activeTab,
  onTabChange,
  fhirSlot,
  copy,
  darkMode,
  locale = 'en',
}: CpoeAndFhirPanelProps) {
  const isVi = locale === 'vi';
  const [selectedDrugId, setSelectedDrugId] = useState<string>('acetaminophen');
  const [doseMg, setDoseMg] = useState<number>(650);
  const [dosesPerDay, setDosesPerDay] = useState<number>(4);

  const [showHardStopModal, setShowHardStopModal] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [signedToast, setSignedToast] = useState<string | null>(null);

  // Sync default composer values when drug changes
  const selectDrugFromFormulary = (drugId: string) => {
    const drug = getFormularyDrug(drugId);
    if (!drug) return;
    startTransition(() => {
      setSelectedDrugId(drug.id);
      setDoseMg(drug.defaultSingleDoseMg);
      setDosesPerDay(drug.defaultDosesPerDay);
    });
  };

  // Clear stale modal/toast on patient switch
  useEffect(() => {
    setShowHardStopModal(false);
    setOverrideReason('');
    setSignedToast(null);
  }, [patient.id]);

  // Deferred CPOE safety inputs so rapid medication/dose scrubbing never stutters 3D frames
  const deferredPatient = useDeferredValue(patient);
  const deferredDrugId = useDeferredValue(selectedDrugId);
  const deferredDoseMg = useDeferredValue(doseMg);
  const deferredDosesPerDay = useDeferredValue(dosesPerDay);

  // Live CPOE Safety Evaluation (includes verified safeSubstitute recommendation)
  const safetyReport = useMemo(
    () => evaluateCpoeOrder(deferredPatient, deferredDrugId, deferredDoseMg, deferredDosesPerDay),
    [deferredPatient, deferredDrugId, deferredDoseMg, deferredDosesPerDay]
  );

  // Audit active regimen
  const activeRegimenAlerts = useMemo(
    () => auditActiveMedicationRegimen(deferredPatient.medications),
    [deferredPatient.medications]
  );

  const applySafeSubstitute = (sub: SafeSubstituteRecommendation) => {
    setSelectedDrugId(sub.targetDrugId);
    setDoseMg(sub.singleDoseMg);
    setDosesPerDay(sub.dosesPerDay);
    setShowHardStopModal(false);
    setOverrideReason('');
    setSignedToast(
      `${sub.targetDrugName} ${sub.singleDoseMg} mg ${sub.route} (RxNorm ${sub.rxNormCode}) — ${copy.autoSubstituteToast}`
    );
    window.setTimeout(() => setSignedToast(null), 5000);
  };

  const commitOrder = (overrideNote?: string) => {
    const drug = safetyReport.candidateDrug;
    const newOrder: ActiveMedicationOrder = {
      orderId: `ord-${drug.id}-${Date.now().toString(36)}`,
      drugId: drug.id,
      genericName: drug.genericName,
      rxNormCode: drug.rxNormCode,
      doseMg,
      dosesPerDay,
      route: drug.route,
      frequencyLabel: `${dosesPerDay}x/day (${drug.defaultFrequencyLabel})`,
      prescriber: patient.attendingPhysician,
      orderedAt: new Date().toISOString(),
      ...(overrideNote ? { overrideReason: overrideNote } : {}),
    };

    onAddMedication(newOrder);
    setShowHardStopModal(false);
    setOverrideReason('');
    setSignedToast(`${drug.genericName} ${doseMg} mg — ${copy.orderSignedToast}`);
    window.setTimeout(() => setSignedToast(null), 4000);
  };

  const handleSignClick = () => {
    if (safetyReport.hasBlockingAlert) {
      setShowHardStopModal(true);
      return;
    }
    commitOrder();
  };

  const surface = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const quickTriggers = getPatientQuickTriggers(patient);
  const safeSub = safetyReport.safeSubstitute ?? null;

  return (
    <aside
      aria-label="CPOE Order Entry and HL7 FHIR R4 Portal"
      className={`flex flex-col rounded-xl border shadow-xs overflow-hidden ${surface}`}
    >
      {/* Segmented Right Panel Tabs */}
      <div
        className={`p-2 border-b grid grid-cols-2 gap-1.5 ${
          darkMode ? 'border-slate-800 bg-[#0D1627]' : 'border-slate-200 bg-slate-50/75'
        }`}
      >
        <button
          type="button"
          data-testid="tab-cpoe-safety"
          onClick={() => onTabChange('cpoe')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'cpoe'
              ? 'bg-[#0369A1] text-white shadow-xs'
              : darkMode
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          <PillIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{copy.cpoeTab}</span>
        </button>

        <button
          type="button"
          data-testid="tab-fhir-inspector"
          onClick={() => onTabChange('fhir')}
          className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'fhir'
              ? 'bg-[#0369A1] text-white shadow-xs'
              : darkMode
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-200/70'
          }`}
        >
          <CodeBracketIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{copy.fhirTab}</span>
        </button>
      </div>

      {/* Compact Active Patient + RCP NEWS2 + Cockcroft-Gault CrCl Strip */}
      <div
        data-testid="cpoe-patient-summary"
        className={`px-3 py-2 border-b text-xs ${
          darkMode ? 'border-slate-800 bg-[#0A1324]' : 'border-slate-200 bg-[#F8FAFC]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-bold leading-snug">
              {patient.fullName}{' '}
              <span className="font-mono text-[10.5px] font-normal opacity-75">
                ({patient.ageYears}
                {patient.sex === 'female' ? (isVi ? ' Nữ' : 'F') : isVi ? ' Nam' : 'M'} ·{' '}
                {patient.bed})
              </span>
            </div>
            <div className={`font-mono text-[10px] leading-snug mt-0.5 ${muted}`}>
              {patient.mrn} · [{patient.icd10Code}]{' '}
              {isVi ? translateDiagnosisVi(patient.primaryDiagnosis) : patient.primaryDiagnosis}
            </div>
          </div>
          <span
            className={`font-mono text-[10.5px] font-bold px-2 py-0.5 rounded border shrink-0 ${
              news2.riskLevel === 'high'
                ? 'bg-[#E11D48] border-rose-400 text-white'
                : news2.riskLevel === 'medium'
                  ? 'bg-amber-600 border-amber-400 text-white'
                  : 'bg-[#0369A1] border-sky-400 text-white'
            }`}
          >
            NEWS2 {news2.totalScore}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px]">
          <span
            className={
              renal.creatinineClearanceMlMin < 30
                ? 'text-rose-400 font-bold'
                : 'text-emerald-400 font-semibold'
            }
          >
            CrCl {renal.creatinineClearanceMlMin} {isVi ? 'mL/ph' : 'mL/min'} (
            {isVi ? translateCkdStageVi(renal.ckdStage) : renal.ckdStage})
          </span>
          <span>
            {patient.allergies.length > 0
              ? patient.allergies
                  .map((a) => (isVi ? translateDiagnosisVi(a.substance) : a.substance))
                  .join(', ')
              : 'NKDA'}
          </span>
        </div>
      </div>

      {/* TAB 1: CPOE & DRUG SAFETY GUARD */}
      {activeTab === 'cpoe' ? (
        <div className="p-2.5 flex flex-col gap-2.5 overflow-y-auto clinical-scroll flex-1">
          {signedToast && (
            <div
              role="status"
              data-testid="cpoe-status-toast"
              className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 px-3 py-2 text-xs font-medium flex items-center gap-2"
            >
              <CheckIcon className="w-4 h-4 shrink-0 text-[#059669]" />
              <span>{signedToast}</span>
            </div>
          )}

          {/* Active Medication Orders */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {copy.activeMedsTitle} ({patient.medications.length})
              </h3>
              {activeRegimenAlerts.length > 0 && (
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#E11D48] text-white">
                  {activeRegimenAlerts.length} ACTIVE DDI
                </span>
              )}
            </div>

            {patient.medications.length === 0 ? (
              <p className={`text-xs italic ${muted}`}>{copy.noActiveMeds}</p>
            ) : (
              <ul className="space-y-1.5">
                {patient.medications.map((med) => {
                  const mgKgDay =
                    Math.round(
                      ((med.doseMg * med.dosesPerDay) / patient.weightKg) * 100
                    ) / 100;
                  return (
                    <li
                      key={med.orderId}
                      className={`rounded-lg border px-2.5 py-2 flex items-start justify-between gap-2 text-xs ${
                        darkMode
                          ? 'bg-[#0D1627] border-slate-800'
                          : 'bg-slate-50/80 border-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold">{med.genericName}</span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0369A1]/10 text-[#0369A1] dark:text-sky-300">
                            RxNorm {med.rxNormCode}
                          </span>
                        </div>
                        <div className={`font-mono text-[10.5px] mt-0.5 ${muted}`}>
                          {med.doseMg} mg {med.route} •{' '}
                          {isVi ? translateFreqLabelVi(med.frequencyLabel) : med.frequencyLabel} (
                          {mgKgDay} {isVi ? 'mg/kg/ngày' : 'mg/kg/d'})
                        </div>
                        {med.overrideReason && (
                          <div className="text-[10px] text-[#E11D48] font-medium mt-0.5">
                            Override: {med.overrideReason}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveMedication(med.orderId)}
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#E11D48] hover:text-[#E11D48] cursor-pointer shrink-0"
                      >
                        {copy.discontinue}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* New CPOE Order Composer */}
          <div
            className={`rounded-xl border p-3 ${
              darkMode
                ? 'bg-[#0D1627] border-slate-800'
                : 'bg-[#F4F8FB] border-slate-200'
            }`}
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300 mb-2">
              {copy.newOrderTitle}
            </h3>

            {/* 1-Click Clinical Safety Trigger Scenarios */}
            <div className="mb-2.5">
              <div className={`text-[10px] font-semibold uppercase tracking-wide mb-1 ${muted}`}>
                {copy.quickTestTitle}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickTriggers.map((item) => {
                  const drug = getFormularyDrug(item.drugId);
                  if (!drug) return null;
                  const active = selectedDrugId === item.drugId;
                  return (
                    <button
                      key={item.drugId}
                      type="button"
                      data-testid={`quick-drug-${item.drugId}`}
                      onClick={() => selectDrugFromFormulary(item.drugId)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0369A1] text-white border-[#0369A1]'
                          : darkMode
                            ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-500'
                            : 'bg-white border-slate-300 text-slate-700 hover:border-[#0369A1]'
                      }`}
                    >
                      {drug.genericName}{' '}
                      <span className="opacity-75 text-[10px]">
                        ({isVi ? translateTriggerTagVi(item.tag) : item.tag})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Drug Select */}
            <label className="block text-xs mb-2">
              <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                {copy.selectDrug}
              </span>
              <select
                data-testid="cpoe-drug-select"
                value={selectedDrugId}
                onChange={(e) => selectDrugFromFormulary(e.target.value)}
                className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0369A1]/40 ${
                  darkMode
                    ? 'bg-[#0B1220] border-slate-700 text-slate-100'
                    : 'bg-white border-slate-300 text-slate-900'
                }`}
              >
                {CLINICAL_FORMULARY.map((drug) => (
                  <option key={drug.id} value={drug.id}>
                    {drug.genericName} ({drug.route}) — RxNorm {drug.rxNormCode}
                  </option>
                ))}
              </select>
            </label>

            {/* Dose & Frequency Inputs */}
            <div className="grid grid-cols-2 gap-2 mb-2.5">
              <label className="block text-xs">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  {copy.singleDoseMg}
                </span>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={doseMg}
                  onChange={(e) => setDoseMg(Math.max(0.1, Number(e.target.value) || 0))}
                  className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#0369A1]/40 ${
                    darkMode
                      ? 'bg-[#0B1220] border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </label>

              <label className="block text-xs">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  {copy.dosesPerDay}
                </span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={dosesPerDay}
                  onChange={(e) =>
                    setDosesPerDay(Math.max(1, Math.min(12, Math.round(Number(e.target.value) || 1))))
                  }
                  className={`w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#0369A1]/40 ${
                    darkMode
                      ? 'bg-[#0B1220] border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </label>
            </div>

            {/* Weight-Based & Renal Pharmacokinetics Readout */}
            <div
              className={`rounded-lg border p-2 mb-2.5 text-[11px] ${
                darkMode
                  ? 'bg-[#0B1220] border-slate-800'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="font-semibold text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                {copy.weightCalcTitle}
              </div>
              <div className="grid grid-cols-2 gap-1 font-mono">
                <div>
                  {copy.dailyTotal}:{' '}
                  <strong>{safetyReport.weightDoseCheck.totalDailyDoseMg} mg</strong>
                </div>
                <div>
                  {isVi ? 'Liều/kg' : 'Dose/kg'}:{' '}
                  <strong>
                    {safetyReport.weightDoseCheck.dailyDoseMgPerKg}{' '}
                    {isVi ? 'mg/kg/ngày' : 'mg/kg/d'}
                  </strong>
                </div>
                <div>
                  CrCl:{' '}
                  <strong>
                    {safetyReport.renalFunction.creatinineClearanceMlMin}{' '}
                    {isVi ? 'mL/ph' : 'mL/m'}
                  </strong>
                </div>
                <div>
                  {isVi ? 'Tối đa/ngày' : 'Max/d'}:{' '}
                  <strong>{safetyReport.candidateDrug.maxDailyDoseMg} mg</strong>
                </div>
              </div>
              <p
                className={`mt-1 text-[11px] ${
                  safetyReport.weightDoseCheck.status === 'therapeutic'
                    ? 'text-[#059669] dark:text-emerald-400'
                    : 'text-[#D97706] dark:text-amber-300'
                }`}
              >
                {isVi
                  ? safetyReport.weightDoseCheck.status === 'therapeutic'
                    ? `Trong giới hạn an toàn theo cân nặng (${safetyReport.weightDoseCheck.dailyDoseMgPerKg} mg/kg/ngày; trần ${safetyReport.candidateDrug.maxDailyDoseMg} mg/ngày).`
                    : `Cảnh báo vượt ngưỡng liều khuyến cáo (${safetyReport.weightDoseCheck.totalDailyDoseMg} mg/ngày so với trần ${safetyReport.candidateDrug.maxDailyDoseMg} mg/ngày).`
                  : safetyReport.weightDoseCheck.message}
              </p>
            </div>

            {/* Live Safety Evaluation Banner & Detailed Cards */}
            <div
              data-testid="cpoe-safety-status"
              className={`rounded-lg border p-2.5 mb-3 text-xs ${
                safetyReport.hasBlockingAlert
                  ? darkMode
                    ? 'bg-rose-950/75 border-rose-700 text-rose-100'
                    : 'bg-[#FFF1F2] border-[#FDA4AF] text-[#9F1239]'
                  : safetyReport.highestSeverity === 'moderate'
                    ? darkMode
                      ? 'bg-amber-950/65 border-amber-700 text-amber-100'
                      : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                    : darkMode
                      ? 'bg-emerald-950/55 border-emerald-800 text-emerald-200'
                      : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-[11px] uppercase tracking-wide">
                {safetyReport.hasBlockingAlert ? (
                  <>
                    <ShieldAlertIcon className="w-4 h-4 shrink-0 text-[#E11D48]" />
                    <span>{copy.safetyBlocking}</span>
                  </>
                ) : safetyReport.highestSeverity === 'moderate' ? (
                  <>
                    <AlertTriangleIcon className="w-4 h-4 shrink-0 text-[#D97706]" />
                    <span>{copy.safetyCaution}</span>
                  </>
                ) : (
                  <>
                    <ShieldCheckIcon className="w-4 h-4 shrink-0 text-[#059669]" />
                    <span>{copy.safetyClear}</span>
                  </>
                )}
              </div>

              {/* Allergy Alerts */}
              {safetyReport.allergyAlerts.map((alg) => (
                <div
                  key={alg.allergyId}
                  className="mt-2 pt-2 border-t border-current/20 space-y-1 text-[11px]"
                >
                  <div className="font-bold">
                    {copy.allergyAlertTitle}: {alg.allergenSubstance} -&gt; {alg.candidateDrugName}
                  </div>
                  <div>{alg.reactionRisk}</div>
                  <div className="font-medium">{alg.clinicalGuidance}</div>
                </div>
              ))}

              {/* Drug-Drug Interactions */}
              {safetyReport.drugInteractions.map((ddi) => (
                <div
                  key={ddi.ruleId}
                  className="mt-2 pt-2 border-t border-current/20 space-y-1 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      {ddi.offendingDrugName} + {ddi.interactingWithDrugName}
                    </span>
                    <span className="font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-current/15">
                      {ddi.severity}
                    </span>
                  </div>
                  <div className="font-semibold">{ddi.clinicalEffect}</div>
                  <div>
                    <strong>{copy.mechanism}:</strong> {ddi.mechanism}
                  </div>
                  <div>
                    <strong>{copy.saferAlternative}:</strong> {ddi.saferAlternative}
                  </div>
                </div>
              ))}

              {/* Renal Alert */}
              {safetyReport.renalAlert && (
                <div className="mt-2 pt-2 border-t border-current/20 space-y-1 text-[11px]">
                  <div className="font-bold">
                    {copy.renalAlertTitle} (CrCl {safetyReport.renalAlert.patientCrCl} &lt;{' '}
                    {safetyReport.renalAlert.thresholdCrCl} mL/min)
                  </div>
                  <div>{safetyReport.renalAlert.guidance}</div>
                </div>
              )}

              {/* Inline 1-Click Smart Auto-Substitute Action */}
              {safeSub && (
                <div className="mt-2.5 pt-2 border-t border-current/20 flex items-center justify-between gap-2">
                  <div className="text-[11px] min-w-0">
                    <span className="font-bold">
                      {safeSub.targetDrugName} {safeSub.singleDoseMg} mg {safeSub.route}
                    </span>{' '}
                    <span className="font-mono text-[10px] opacity-80">
                      (RxNorm {safeSub.rxNormCode})
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="cpoe-inline-substitute-btn"
                    onClick={() => applySafeSubstitute(safeSub)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#059669] hover:bg-[#047857] text-white text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                  >
                    <SwapIcon className="w-3 h-3" />
                    {copy.switchToSafeAlternative}
                  </button>
                </div>
              )}
            </div>

            {/* Sign & Place Order Button */}
            <button
              type="button"
              data-testid="cpoe-sign-order-btn"
              onClick={handleSignClick}
              className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                safetyReport.hasBlockingAlert
                  ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
                  : 'bg-[#0369A1] hover:bg-[#0284C7] text-white'
              }`}
            >
              {safetyReport.hasBlockingAlert ? (
                <ShieldAlertIcon className="w-4 h-4" />
              ) : (
                <PlusIcon className="w-4 h-4" />
              )}
              <span>{copy.signOrder}</span>
            </button>
          </div>
        </div>
      ) : (
        /* TAB 2: DEFERRED HL7 FHIR R4 BUNDLE INSPECTOR SLOT */
        fhirSlot ?? (
          <div className="p-6 text-center font-mono text-xs text-slate-500 dark:text-slate-400">
            Loading HL7 FHIR R4 Bundle Inspector...
          </div>
        )
      )}

      {/* CDS HARD-STOP SAFETY INTERCEPTION MODAL */}
      {showHardStopModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="cds-hardstop-modal"
          aria-label={copy.cdsModalTitle}
          className="no-print fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            className={`max-w-lg w-full rounded-xl shadow-2xl border overflow-hidden ${
              darkMode
                ? 'bg-[#111B2E] border-rose-700 text-slate-100'
                : 'bg-white border-rose-300 text-[#0F172A]'
            }`}
          >
            <div className="px-5 py-3.5 bg-[#E11D48] text-white flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlertIcon className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold leading-snug">
                    {copy.cdsModalTitle}
                  </h2>
                  <p className="text-[11px] text-rose-100 mt-0.5">
                    {copy.cdsModalSubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHardStopModal(false)}
                aria-label={copy.cancel}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto clinical-scroll text-xs">
              <div className="font-mono text-xs font-semibold px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                Candidate Order: {safetyReport.candidateDrug.genericName} {doseMg} mg{' '}
                {safetyReport.candidateDrug.route} ({dosesPerDay}x/day) • Patient:{' '}
                {patient.fullName} ({patient.mrn})
              </div>

              {safetyReport.allergyAlerts.map((alg) => (
                <div
                  key={alg.allergyId}
                  className="p-3 rounded-lg border border-rose-300 bg-[#FFF1F2] dark:bg-rose-950/60 dark:border-rose-800 text-[#9F1239] dark:text-rose-200 space-y-1"
                >
                  <div className="font-bold uppercase text-[11px]">
                    CRITICAL ALLERGY: {alg.allergenSubstance} -&gt; {alg.candidateDrugName}
                  </div>
                  <div>{alg.reactionRisk}</div>
                  <div className="font-semibold">{alg.clinicalGuidance}</div>
                </div>
              ))}

              {safetyReport.drugInteractions.map((ddi) => (
                <div
                  key={ddi.ruleId}
                  className="p-3 rounded-lg border border-rose-300 bg-[#FFF1F2] dark:bg-rose-950/60 dark:border-rose-800 text-[#9F1239] dark:text-rose-200 space-y-1"
                >
                  <div className="font-bold uppercase text-[11px]">
                    {ddi.severity} DDI: {ddi.offendingDrugName} + {ddi.interactingWithDrugName}
                  </div>
                  <div className="font-semibold">{ddi.clinicalEffect}</div>
                  <div>
                    <strong>{copy.recommendation}:</strong> {ddi.recommendation}
                  </div>
                  <div>
                    <strong>{copy.saferAlternative}:</strong> {ddi.saferAlternative}
                  </div>
                </div>
              ))}

              {safetyReport.renalAlert && (
                <div className="p-3 rounded-lg border border-rose-300 bg-[#FFF1F2] dark:bg-rose-950/60 dark:border-rose-800 text-[#9F1239] dark:text-rose-200 space-y-1">
                  <div className="font-bold uppercase text-[11px]">
                    RENAL CONTRAINDICATION: CrCl {safetyReport.renalAlert.patientCrCl} mL/min
                  </div>
                  <div>{safetyReport.renalAlert.guidance}</div>
                </div>
              )}

              {/* 1-Click Verified Smart Clinical Auto-Substitute Recommendation Card */}
              {safeSub && (
                <div
                  data-testid="cds-auto-substitute-card"
                  className={`p-3 rounded-lg border space-y-2 ${
                    darkMode
                      ? 'bg-emerald-950/60 border-emerald-700 text-emerald-100'
                      : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold uppercase text-[10.5px] tracking-wide">
                      <ShieldCheckIcon className="w-4 h-4 text-[#059669]" />
                      {copy.autoSubstituteCardTitle}
                    </span>
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#059669]/15 text-[#047857] dark:text-emerald-300">
                      RxNorm {safeSub.rxNormCode}
                    </span>
                  </div>
                  <div className="font-mono text-xs font-bold">
                    {safeSub.targetDrugName} {safeSub.singleDoseMg} mg {safeSub.route} •{' '}
                    {safeSub.frequencyLabel}
                  </div>
                  <p className="text-[11px] leading-relaxed">{safeSub.rationale}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold">
                      <CheckIcon className="w-3.5 h-3.5 text-[#059669]" />
                      {copy.autoSubstituteVerified} ({safeSub.verifiedSeverity.toUpperCase()})
                    </span>
                    <button
                      type="button"
                      data-testid="cds-auto-substitute-btn"
                      onClick={() => applySafeSubstitute(safeSub)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <SwapIcon className="w-3.5 h-3.5" />
                      {copy.switchToSafeAlternative}: {safeSub.targetDrugName}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold mb-1">
                  {copy.overrideReasonLabel}
                </label>
                <textarea
                  rows={2}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder={copy.overridePlaceholder}
                  className={`w-full rounded-lg border p-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#E11D48]/40 ${
                    darkMode
                      ? 'bg-[#0B1220] border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            </div>

            <div
              className={`px-5 py-3 border-t flex flex-wrap items-center justify-end gap-2 ${
                darkMode
                  ? 'border-slate-800 bg-[#0D1627]'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <button
                type="button"
                data-testid="cds-cancel-order-btn"
                onClick={() => setShowHardStopModal(false)}
                className="px-3.5 py-2 rounded-lg bg-[#0369A1] text-white text-xs font-semibold hover:bg-[#0284C7] cursor-pointer"
              >
                {copy.cancelOrderRecommended}
              </button>
              <button
                type="button"
                disabled={overrideReason.trim().length < 6}
                onClick={() => commitOrder(overrideReason.trim())}
                className="px-3.5 py-2 rounded-lg border border-[#E11D48] text-[#E11D48] text-xs font-semibold hover:bg-[#E11D48] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                {copy.overrideAndSign}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

export default CpoeAndFhirPanel;
