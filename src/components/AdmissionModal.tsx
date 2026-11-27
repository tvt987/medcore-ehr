import { useMemo, useState } from 'react';
import type {
  BiologicalSex,
  ConsciousnessLevel,
  RhythmPreset,
  SpO2Scale,
} from '../engines/types';
import {
  ADMISSION_ALLERGY_PRESETS,
  createAdmittedPatientRecord,
  type AdmittedPatientPipelineResult,
  type AdmissionAllergyInput,
} from '../engines/admissionEngine';
import { calculateNews2 } from '../engines/triageNews2Engine';
import { calculateCockcroftGaultCrCl } from '../engines/drugInteractionEngine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  CheckIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  XIcon,
} from './Icons';

export interface AdmissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdmitPatient: (result: AdmittedPatientPipelineResult) => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

export function AdmissionModal({
  isOpen,
  onClose,
  onAdmitPatient,
  copy,
  darkMode,
}: AdmissionModalProps) {
  const [fullName, setFullName] = useState('Clara Morales');
  const [ageYears, setAgeYears] = useState(66);
  const [sex, setSex] = useState<BiologicalSex>('female');
  const [weightKg, setWeightKg] = useState(65);
  const [serumCreatinineMgDl, setSerumCreatinineMgDl] = useState(1.6);
  const [primaryDiagnosis, setPrimaryDiagnosis] = useState(
    'Acute Urosepsis with Tachypnea & Early AKI'
  );
  const [icd10Code, setIcd10Code] = useState('A41.9');
  const [selectedAllergyClasses, setSelectedAllergyClasses] = useState<string[]>([
    'penicillin',
  ]);

  // Initial Vitals
  const [heartRate, setHeartRate] = useState(126);
  const [spo2, setSpo2] = useState(91);
  const [etco2MmHg, setEtco2MmHg] = useState(33);
  const [systolicBp, setSystolicBp] = useState(89);
  const [diastolicBp, setDiastolicBp] = useState(56);
  const [respirationRate, setRespirationRate] = useState(26);
  const [temperatureC, setTemperatureC] = useState(39.2);
  const [consciousness, setConsciousness] = useState<ConsciousnessLevel>('C');
  const [supplementalO2, setSupplementalO2] = useState(true);
  const [spo2Scale, setSpo2Scale] = useState<SpO2Scale>(1);
  const [rhythmPreset, setRhythmPreset] =
    useState<RhythmPreset>('sinus_tachycardia');
  const [formError, setFormError] = useState<string | null>(null);

  const livePreview = useMemo(() => {
    try {
      const news2 = calculateNews2({
        respirationRate,
        spo2,
        spo2Scale,
        supplementalO2,
        systolicBp,
        diastolicBp,
        heartRate,
        etco2MmHg,
        consciousness,
        temperatureC,
      });
      const renal = calculateCockcroftGaultCrCl(
        ageYears,
        weightKg,
        serumCreatinineMgDl,
        sex
      );
      return { news2, renal, error: null };
    } catch (err) {
      return {
        news2: null,
        renal: null,
        error: err instanceof Error ? err.message : 'Invalid physiological value',
      };
    }
  }, [
    respirationRate,
    spo2,
    spo2Scale,
    supplementalO2,
    systolicBp,
    diastolicBp,
    heartRate,
    etco2MmHg,
    consciousness,
    temperatureC,
    ageYears,
    weightKg,
    serumCreatinineMgDl,
    sex,
  ]);

  if (!isOpen) return null;

  const toggleAllergyClass = (cls: string) => {
    setSelectedAllergyClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  };

  const applyPreset = (preset: 'sepsis' | 'copd' | 'stable') => {
    setFormError(null);
    if (preset === 'sepsis') {
      setFullName('Arthur Pendelton');
      setAgeYears(71);
      setSex('male');
      setWeightKg(76);
      setSerumCreatinineMgDl(2.2);
      setPrimaryDiagnosis('Septic Shock Secondary to Gram-Negative Bacteremia');
      setIcd10Code('R65.21');
      setSelectedAllergyClasses(['penicillin']);
      setHeartRate(138);
      setSpo2(89);
      setEtco2MmHg(29);
      setSystolicBp(82);
      setDiastolicBp(48);
      setRespirationRate(28);
      setTemperatureC(39.4);
      setConsciousness('C');
      setSupplementalO2(true);
      setSpo2Scale(1);
      setRhythmPreset('sinus_tachycardia');
    } else if (preset === 'copd') {
      setFullName('Linh Tran');
      setAgeYears(64);
      setSex('female');
      setWeightKg(58);
      setSerumCreatinineMgDl(1.0);
      setPrimaryDiagnosis('Acute Hypercapnic COPD Exacerbation (Scale 2)');
      setIcd10Code('J44.1');
      setSelectedAllergyClasses(['nsaid']);
      setHeartRate(106);
      setSpo2(90);
      setEtco2MmHg(54);
      setSystolicBp(134);
      setDiastolicBp(80);
      setRespirationRate(23);
      setTemperatureC(37.8);
      setConsciousness('A');
      setSupplementalO2(true);
      setSpo2Scale(2);
      setRhythmPreset('sinus_tachycardia');
    } else {
      setFullName('Hannah Abbott');
      setAgeYears(38);
      setSex('female');
      setWeightKg(62);
      setSerumCreatinineMgDl(0.8);
      setPrimaryDiagnosis('Elective Post-Procedure Telemetry Observation');
      setIcd10Code('Z48.89');
      setSelectedAllergyClasses([]);
      setHeartRate(70);
      setSpo2(99);
      setEtco2MmHg(38);
      setSystolicBp(118);
      setDiastolicBp(74);
      setRespirationRate(14);
      setTemperatureC(36.7);
      setConsciousness('A');
      setSupplementalO2(false);
      setSpo2Scale(1);
      setRhythmPreset('normal_sinus');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const allergies: AdmissionAllergyInput[] = ADMISSION_ALLERGY_PRESETS.filter(
        (preset) => selectedAllergyClasses.includes(preset.allergenClass)
      );
      const result = createAdmittedPatientRecord({
        fullName,
        ageYears,
        sex,
        weightKg,
        serumCreatinineMgDl,
        primaryDiagnosis,
        icd10Code,
        allergies,
        rhythmPreset,
        vitals: {
          respirationRate,
          spo2,
          spo2Scale,
          supplementalO2,
          systolicBp,
          diastolicBp,
          heartRate,
          etco2MmHg,
          consciousness,
          temperatureC,
        },
      });
      onAdmitPatient(result);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to admit patient.');
    }
  };

  const inputClass = `w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0369A1]/40 ${
    darkMode
      ? 'bg-[#0B1220] border-slate-700 text-slate-100'
      : 'bg-white border-slate-300 text-slate-900'
  }`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="admission-modal"
      aria-label={copy.admissionModalTitle}
      className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
    >
      <div
        className={`max-w-2xl w-full max-h-[92vh] rounded-xl shadow-2xl border flex flex-col overflow-hidden ${
          darkMode
            ? 'bg-[#111B2E] border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-[#0F172A]'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-start justify-between gap-3 ${
            darkMode
              ? 'bg-[#0D1627] border-slate-800'
              : 'bg-[#F4F8FB] border-slate-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0369A1] text-white flex items-center justify-center shrink-0 mt-0.5">
              <UserPlusIcon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">
                {copy.admissionModalTitle}
              </h2>
              <p className={`text-[11px] mt-0.5 ${muted}`}>
                {copy.admissionModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.cancel}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            <XIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 space-y-4 overflow-y-auto clinical-scroll flex-1 text-xs"
        >
          {/* Quick Scenario Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[11px] font-semibold mr-1 ${muted}`}>
              Quick Clinical Intake:
            </span>
            <button
              type="button"
              data-testid="admit-preset-critical"
              onClick={() => applyPreset('sepsis')}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-rose-300 bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-200 hover:opacity-90 cursor-pointer"
            >
              Septic Shock (Critical NEWS2)
            </button>
            <button
              type="button"
              data-testid="admit-preset-copd"
              onClick={() => applyPreset('copd')}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-amber-300 bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-200 hover:opacity-90 cursor-pointer"
            >
              Hypercapnic COPD (Scale 2)
            </button>
            <button
              type="button"
              data-testid="admit-preset-stable"
              onClick={() => applyPreset('stable')}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-emerald-300 bg-[#ECFDF5] text-[#047857] dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-200 hover:opacity-90 cursor-pointer"
            >
              Routine Observation (Stable)
            </button>
          </div>

          {/* Demographics & Renal Section */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300 mb-2">
              1. Patient Demographics & Renal Baseline
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <label className="col-span-2 sm:col-span-3 block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  data-testid="admit-name-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Age (y)
                </span>
                <input
                  type="number"
                  required
                  min={1}
                  max={120}
                  data-testid="admit-age-input"
                  value={ageYears}
                  onChange={(e) => setAgeYears(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Sex
                </span>
                <select
                  data-testid="admit-sex-select"
                  value={sex}
                  onChange={(e) => setSex(e.target.value as BiologicalSex)}
                  className={inputClass}
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                </select>
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Weight (kg)
                </span>
                <input
                  type="number"
                  required
                  min={10}
                  max={250}
                  step="0.5"
                  data-testid="admit-weight-input"
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="col-span-2 sm:col-span-2 block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Serum Creatinine (mg/dL)
                </span>
                <input
                  type="number"
                  required
                  min={0.2}
                  max={15}
                  step="0.1"
                  data-testid="admit-scr-input"
                  value={serumCreatinineMgDl}
                  onChange={(e) =>
                    setSerumCreatinineMgDl(Number(e.target.value))
                  }
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="col-span-2 sm:col-span-3 block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Primary Admission Diagnosis
                </span>
                <input
                  type="text"
                  value={primaryDiagnosis}
                  onChange={(e) => setPrimaryDiagnosis(e.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="col-span-2 sm:col-span-1 block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  ICD-10
                </span>
                <input
                  type="text"
                  value={icd10Code}
                  onChange={(e) => setIcd10Code(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </label>
            </div>
          </div>

          {/* Allergies */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300 mb-2">
              2. Documented Drug Allergies (SNOMED-CT)
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {ADMISSION_ALLERGY_PRESETS.map((preset) => {
                const active = selectedAllergyClasses.includes(
                  preset.allergenClass
                );
                return (
                  <button
                    key={preset.allergenClass}
                    type="button"
                    data-testid={`admit-allergy-${preset.allergenClass}`}
                    onClick={() => toggleAllergyClass(preset.allergenClass)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#E11D48] border-[#E11D48] text-white'
                        : darkMode
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-rose-500'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-400'
                    }`}
                  >
                    {active ? (
                      <AlertTriangleIcon className="w-3 h-3" />
                    ) : (
                      <ShieldCheckIcon className="w-3 h-3 opacity-60" />
                    )}
                    {preset.substance}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Initial Physiological Vitals */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-300 mb-2">
              3. Initial Telemetry & RCP NEWS2 Vitals
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Heart Rate (bpm)
                </span>
                <input
                  type="number"
                  min={25}
                  max={220}
                  data-testid="admit-hr-input"
                  value={heartRate}
                  onChange={(e) => setHeartRate(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  SpO2 (%)
                </span>
                <input
                  type="number"
                  min={60}
                  max={100}
                  data-testid="admit-spo2-input"
                  value={spo2}
                  onChange={(e) => setSpo2(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  EtCO2 (mmHg)
                </span>
                <input
                  type="number"
                  min={15}
                  max={75}
                  data-testid="admit-etco2-input"
                  value={etco2MmHg}
                  onChange={(e) => setEtco2MmHg(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Resp Rate (/min)
                </span>
                <input
                  type="number"
                  min={4}
                  max={50}
                  data-testid="admit-rr-input"
                  value={respirationRate}
                  onChange={(e) => setRespirationRate(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Systolic BP (mmHg)
                </span>
                <input
                  type="number"
                  min={50}
                  max={260}
                  data-testid="admit-sbp-input"
                  value={systolicBp}
                  onChange={(e) => setSystolicBp(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Diastolic BP (mmHg)
                </span>
                <input
                  type="number"
                  min={30}
                  max={160}
                  value={diastolicBp}
                  onChange={(e) => setDiastolicBp(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  Temp (°C)
                </span>
                <input
                  type="number"
                  min={32}
                  max={42}
                  step="0.1"
                  value={temperatureC}
                  onChange={(e) => setTemperatureC(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </label>

              <label className="block">
                <span className={`block text-[11px] font-medium mb-1 ${muted}`}>
                  ACVPU
                </span>
                <select
                  value={consciousness}
                  onChange={(e) =>
                    setConsciousness(e.target.value as ConsciousnessLevel)
                  }
                  className={`${inputClass} font-mono`}
                >
                  <option value="A">A (Alert)</option>
                  <option value="C">C (New Confusion)</option>
                  <option value="V">V (Voice)</option>
                  <option value="P">P (Pain)</option>
                  <option value="U">U (Unresponsive)</option>
                </select>
              </label>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSupplementalO2((s) => !s)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                  supplementalO2
                    ? 'bg-[#0369A1] border-[#0369A1] text-white'
                    : darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-300'
                      : 'bg-slate-50 border-slate-300 text-slate-700'
                }`}
              >
                {supplementalO2 ? 'Supplemental O2 (+2)' : 'Room Air (0)'}
              </button>

              <button
                type="button"
                onClick={() => setSpo2Scale((s) => (s === 1 ? 2 : 1))}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                  spo2Scale === 2
                    ? 'bg-[#D97706] border-[#D97706] text-white'
                    : darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-300'
                      : 'bg-slate-50 border-slate-300 text-slate-700'
                }`}
              >
                {spo2Scale === 2 ? 'SpO2 Scale 2 (COPD)' : 'SpO2 Scale 1 (Standard)'}
              </button>

              <select
                aria-label="Initial ECG Rhythm"
                value={rhythmPreset}
                onChange={(e) => setRhythmPreset(e.target.value as RhythmPreset)}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium ${
                  darkMode
                    ? 'bg-slate-900 border-slate-700 text-slate-200'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                <option value="normal_sinus">ECG: Normal Sinus</option>
                <option value="sinus_tachycardia">ECG: Sinus Tachycardia</option>
                <option value="atrial_fibrillation">ECG: Atrial Fibrillation</option>
                <option value="st_elevation">ECG: ST-Elevation Alert</option>
              </select>
            </div>
          </div>

          {/* Live Computed NEWS2 + Cockcroft-Gault Preview */}
          {livePreview.news2 && livePreview.renal && (
            <div
              data-testid="admission-live-preview"
              className={`rounded-lg border p-3 ${
                darkMode
                  ? 'bg-[#0D1627] border-slate-800'
                  : 'bg-[#F4F8FB] border-slate-200'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                {copy.admissionLivePreview}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <span
                  className={`px-2.5 py-1 rounded-md font-bold ${
                    livePreview.news2.riskLevel === 'high'
                      ? 'bg-[#E11D48] text-white'
                      : livePreview.news2.riskLevel === 'medium'
                        ? 'bg-[#D97706] text-white'
                        : 'bg-[#059669] text-white'
                  }`}
                >
                  RCP NEWS2: {livePreview.news2.totalScore}/20 (
                  {livePreview.news2.riskLabel})
                </span>
                <span className="font-semibold">
                  CrCl: {livePreview.renal.creatinineClearanceMlMin} mL/min (
                  {livePreview.renal.ckdStage})
                </span>
                <span className="inline-flex items-center gap-1 text-[#059669] dark:text-emerald-400 font-semibold">
                  <CheckIcon className="w-3.5 h-3.5" />
                  HL7 FHIR R4 Bundle Ready
                </span>
              </div>
            </div>
          )}

          {(formError || livePreview.error) && (
            <div
              role="alert"
              className="rounded-lg border border-rose-300 bg-[#FFF1F2] text-[#9F1239] px-3 py-2 text-xs font-medium"
            >
              {formError ?? livePreview.error}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                darkMode
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {copy.cancel}
            </button>
            <button
              type="submit"
              data-testid="admit-submit-btn"
              disabled={Boolean(livePreview.error)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0369A1] text-white text-xs font-bold hover:bg-[#0284C7] disabled:opacity-40 cursor-pointer transition-colors"
            >
              <UserPlusIcon className="w-3.5 h-3.5" />
              {copy.admissionSubmitBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AdmissionModal;
