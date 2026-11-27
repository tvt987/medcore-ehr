import { useEffect, useMemo, useState } from 'react';
import type {
  ActiveMedicationOrder,
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
} from '../engines/types';
import {
  CLINICAL_FORMULARY,
  auditActiveMedicationRegimen,
  evaluateCpoeOrder,
  getFormularyDrug,
} from '../engines/drugInteractionEngine';
import {
  buildFhirR4Bundle,
  validateFhirR4Bundle,
} from '../engines/fhirExportEngine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  CheckIcon,
  CodeBracketIcon,
  CopyIcon,
  DownloadIcon,
  PillIcon,
  PlusIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  XIcon,
} from './Icons';

interface CpoeAndFhirPanelProps {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  onAddMedication: (order: ActiveMedicationOrder) => void;
  onRemoveMedication: (orderId: string) => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

type RightTab = 'cpoe' | 'fhir';
type FhirFilter =
  | 'all'
  | 'Patient'
  | 'Observation'
  | 'AllergyIntolerance'
  | 'MedicationRequest'
  | 'Encounter';

function getPatientQuickTriggers(patientId: string): Array<{
  drugId: string;
  tag: string;
}> {
  switch (patientId) {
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
    default:
      return [
        { drugId: 'acetaminophen', tag: 'Safe Option' },
        { drugId: 'omeprazole', tag: 'Minor DDI' },
        { drugId: 'amoxicillin', tag: 'Weight Check' },
      ];
  }
}

/**
 * Safe zero-HTML-injection JSON syntax highlighter using pure React JSX spans.
 */
function SafeJsonHighlighter({ jsonText }: { jsonText: string }) {
  const lines = useMemo(() => jsonText.split('\n'), [jsonText]);

  const renderLine = (line: string, idx: number) => {
    // Match optional key + colon + value safely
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

export function CpoeAndFhirPanel({
  patient,
  news2,
  renal,
  onAddMedication,
  onRemoveMedication,
  copy,
  darkMode,
}: CpoeAndFhirPanelProps) {
  const [activeTab, setActiveTab] = useState<RightTab>('cpoe');
  const [selectedDrugId, setSelectedDrugId] = useState<string>('acetaminophen');
  const [doseMg, setDoseMg] = useState<number>(650);
  const [dosesPerDay, setDosesPerDay] = useState<number>(4);

  const [showHardStopModal, setShowHardStopModal] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [signedToast, setSignedToast] = useState<string | null>(null);

  const [fhirFilter, setFhirFilter] = useState<FhirFilter>('all');
  const [copiedFhir, setCopiedFhir] = useState(false);

  // Sync default composer values when drug changes
  const selectDrugFromFormulary = (drugId: string) => {
    const drug = getFormularyDrug(drugId);
    if (!drug) return;
    setSelectedDrugId(drug.id);
    setDoseMg(drug.defaultSingleDoseMg);
    setDosesPerDay(drug.defaultDosesPerDay);
  };

  // Clear stale modal/toast on patient switch
  useEffect(() => {
    setShowHardStopModal(false);
    setOverrideReason('');
    setSignedToast(null);
  }, [patient.id]);

  // Live CPOE Safety Evaluation
  const safetyReport = useMemo(
    () => evaluateCpoeOrder(patient, selectedDrugId, doseMg, dosesPerDay),
    [patient, selectedDrugId, doseMg, dosesPerDay]
  );

  // Audit active regimen
  const activeRegimenAlerts = useMemo(
    () => auditActiveMedicationRegimen(patient.medications),
    [patient.medications]
  );

  // Live HL7 FHIR R4 Bundle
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

  const handleCopyFhir = async () => {
    try {
      await navigator.clipboard.writeText(filteredFhirJson);
    } catch {
      // Safe non-throwing fallback for headless/non-HTTPS environments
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

  const surface = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const quickTriggers = getPatientQuickTriggers(patient.id);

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
          onClick={() => setActiveTab('cpoe')}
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
          onClick={() => setActiveTab('fhir')}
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

      {/* TAB 1: CPOE & DRUG SAFETY GUARD */}
      {activeTab === 'cpoe' ? (
        <div className="p-3.5 flex flex-col gap-3.5 overflow-y-auto clinical-scroll flex-1">
          {signedToast && (
            <div
              role="status"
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
                        <div className={`font-mono text-[11px] mt-0.5 ${muted}`}>
                          {med.doseMg} mg {med.route} • {med.frequencyLabel} ({mgKgDay} mg/kg/d)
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
                      <span className="opacity-75 text-[10px]">({item.tag})</span>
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
              className={`rounded-lg border p-2.5 mb-3 text-[11px] ${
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
                  Dose/kg:{' '}
                  <strong>{safetyReport.weightDoseCheck.dailyDoseMgPerKg} mg/kg/d</strong>
                </div>
                <div>
                  CrCl: <strong>{safetyReport.renalFunction.creatinineClearanceMlMin} mL/m</strong>
                </div>
                <div>
                  Max/d: <strong>{safetyReport.candidateDrug.maxDailyDoseMg} mg</strong>
                </div>
              </div>
              <p
                className={`mt-1 text-[11px] ${
                  safetyReport.weightDoseCheck.status === 'therapeutic'
                    ? 'text-[#059669] dark:text-emerald-400'
                    : 'text-[#D97706] dark:text-amber-300'
                }`}
              >
                {safetyReport.weightDoseCheck.message}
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
        /* TAB 2: HL7 FHIR R4 BUNDLE INSPECTOR */
        <div className="p-3.5 flex flex-col gap-3 flex-1 min-h-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider">
                {copy.fhirInspectorTitle}
              </h3>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#059669] dark:text-emerald-300">
                  <CheckIcon className="w-3 h-3" />
                  {fhirValidation.valid ? copy.fhirValidLabel : 'Invalid'}
                </span>
                <span className={`font-mono text-[10px] ${muted}`}>
                  {fhirBundle.entry.length} resources • LOINC / RxNorm / SNOMED
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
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
      )}

      {/* CDS HARD-STOP SAFETY INTERCEPTION MODAL */}
      {showHardStopModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="cds-hardstop-modal"
          aria-label={copy.cdsModalTitle}
          className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4"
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
