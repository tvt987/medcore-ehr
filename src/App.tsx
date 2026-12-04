import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_PATIENTS } from './data/patients';
import type {
  ActiveMedicationOrder,
  PatientRecord,
  RhythmPreset,
  SoapNote,
  VitalSigns,
} from './engines/types';
import {
  calculateNews2,
  sortPatientsByAcuity,
} from './engines/triageNews2Engine';
import { calculateCockcroftGaultCrCl } from './engines/drugInteractionEngine';
import { exportClinicalLedgerCsv } from './engines/fhirExportEngine';
import { resolveStudioShortcut } from './engines/studioMotion';
import type { AdmittedPatientPipelineResult } from './engines/admissionEngine';
import { TRANSLATIONS, type Locale } from './i18n/translations';
import { WardQueueSidebar } from './components/WardQueueSidebar';
import { BiomedicalMonitor } from './components/BiomedicalMonitor';
import { ClinicalChartPanel } from './components/ClinicalChartPanel';
import {
  CpoeAndFhirPanel,
  type RightPanelTab,
} from './components/CpoeAndFhirPanel';
import {
  CheckIcon,
  CodeBracketIcon,
  GlobeIcon,
  HeartPulseIcon,
  LockShieldIcon,
  MoonIcon,
  PillIcon,
  PrinterIcon,
  SunIcon,
  UserPlusIcon,
  UsersWardIcon,
  WrenchCheckIcon,
  XIcon,
} from './components/Icons';

const AdmissionModal = lazy(() => import('./components/AdmissionModal'));
const ERxPrintModal = lazy(() => import('./components/ERxPrintModal'));
const FhirValidatorModal = lazy(() => import('./components/FhirValidatorModal'));
const CardiacTwin3D = lazy(() => import('./components/CardiacTwin3D'));

type MobilePane = 'ward' | 'chart' | 'cpoe';

export function App() {
  const [patients, setPatients] = useState<PatientRecord[]>(INITIAL_PATIENTS);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    INITIAL_PATIENTS[0].id
  );
  const [locale, setLocale] = useState<Locale>('en');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('chart');
  const [rightTab, setRightTab] = useState<RightPanelTab>('cpoe');
  const [showRxModal, setShowRxModal] = useState<boolean>(false);
  const [showAdmissionModal, setShowAdmissionModal] = useState<boolean>(false);
  const [showFhirValidatorModal, setShowFhirValidatorModal] = useState<boolean>(false);
  const [isStagePaused, setIsStagePaused] = useState<boolean>(false);
  const [cameraResetTick, setCameraResetTick] = useState<number>(0);
  const [showShortcutLegend, setShowShortcutLegend] = useState<boolean>(false);
  const [admissionNotice, setAdmissionNotice] = useState<{
    patientName: string;
    mrn: string;
    news2Score: number;
    crCl: number;
    resourceCount: number;
  } | null>(null);

  const copy = TRANSLATIONS[locale];

  const rankedPatients = useMemo(
    () => sortPatientsByAcuity(patients),
    [patients]
  );

  const activePatient = useMemo(
    () =>
      patients.find((p) => p.id === selectedPatientId) ??
      rankedPatients[0].patient,
    [patients, selectedPatientId, rankedPatients]
  );

  const activeNews2 = useMemo(
    () => calculateNews2(activePatient.vitals),
    [activePatient.vitals]
  );

  const activeRenal = useMemo(
    () =>
      calculateCockcroftGaultCrCl(
        activePatient.ageYears,
        activePatient.weightKg,
        activePatient.serumCreatinineMgDl,
        activePatient.sex
      ),
    [
      activePatient.ageYears,
      activePatient.weightKg,
      activePatient.serumCreatinineMgDl,
      activePatient.sex,
    ]
  );

  const updateActivePatient = (
    updater: (patient: PatientRecord) => PatientRecord
  ) => {
    setPatients((prev) =>
      prev.map((p) => (p.id === activePatient.id ? updater(p) : p))
    );
  };

  const handleUpdateVitals = (vitals: VitalSigns) => {
    updateActivePatient((p) => ({ ...p, vitals }));
  };

  const handleUpdateRhythm = (rhythmPreset: RhythmPreset) => {
    updateActivePatient((p) => ({ ...p, rhythmPreset }));
  };

  const handleResetVitals = useCallback(() => {
    const baseline = INITIAL_PATIENTS.find((p) => p.id === activePatient.id);
    if (!baseline) return;
    setPatients((prev) =>
      prev.map((p) =>
        p.id === activePatient.id
          ? { ...p, vitals: baseline.vitals, rhythmPreset: baseline.rhythmPreset }
          : p
      )
    );
  }, [activePatient.id]);

  // Wave 9 VIP Pro Studio Keyboard Shortcuts (1-4 tabs, Space play/pause, R reset, L EN/VI, ? legend)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = resolveStudioShortcut(e);
      if (!action) return;

      switch (action.type) {
        case 'select_tab': {
          e.preventDefault();
          if (action.index === 0) {
            setMobilePane('ward');
            if (rankedPatients[0]) setSelectedPatientId(rankedPatients[0].patient.id);
          } else if (action.index === 1) {
            setMobilePane('chart');
          } else if (action.index === 2) {
            setRightTab('cpoe');
            setMobilePane('cpoe');
          } else if (action.index === 3) {
            setRightTab('fhir');
            setMobilePane('cpoe');
          }
          break;
        }
        case 'toggle_play_pause':
          e.preventDefault();
          setIsStagePaused((p) => !p);
          break;
        case 'reset_view':
          e.preventDefault();
          setCameraResetTick((n) => n + 1);
          handleResetVitals();
          break;
        case 'toggle_locale':
          e.preventDefault();
          setLocale((l) => (l === 'en' ? 'vi' : 'en'));
          break;
        case 'toggle_help':
          e.preventDefault();
          setShowShortcutLegend((v) => !v);
          break;
        case 'close_overlays':
          setShowShortcutLegend(false);
          setShowAdmissionModal(false);
          setShowFhirValidatorModal(false);
          setShowRxModal(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetVitals, rankedPatients]);

  const handleSaveSoapNote = (soapNote: SoapNote) => {
    updateActivePatient((p) => ({ ...p, soapNote }));
  };

  const handleAddMedication = (order: ActiveMedicationOrder) => {
    updateActivePatient((p) => ({
      ...p,
      medications: [order, ...p.medications],
    }));
  };

  const handleRemoveMedication = (orderId: string) => {
    updateActivePatient((p) => ({
      ...p,
      medications: p.medications.filter((m) => m.orderId !== orderId),
    }));
  };

  const handleAdmitPatient = (result: AdmittedPatientPipelineResult) => {
    setPatients((prev) => [result.patient, ...prev]);
    setSelectedPatientId(result.patient.id);
    setMobilePane('chart');
    setAdmissionNotice({
      patientName: result.patient.fullName,
      mrn: result.patient.mrn,
      news2Score: result.news2.totalScore,
      crCl: result.renal.creatinineClearanceMlMin,
      resourceCount: result.fhirBundle.entry.length,
    });
  };

  const handleExportCsv = () => {
    const csv = exportClinicalLedgerCsv(activePatient);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activePatient.mrn.toLowerCase()}-clinical-ledger.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSelectPatient = (id: string) => {
    setSelectedPatientId(id);
    setMobilePane('chart');
  };

  const handleJumpToFhir = () => {
    setRightTab('fhir');
    setMobilePane('cpoe');
  };

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        darkMode
          ? 'dark bg-[#0B1220] text-slate-100'
          : 'bg-[#F4F8FB] text-[#0F172A]'
      }`}
    >
      {/* Top Clinical Workstation Navigation Bar */}
      <header
        className={`no-print sticky top-0 z-30 border-b backdrop-blur-sm ${
          darkMode
            ? 'bg-[#0D1627]/95 border-slate-800'
            : 'bg-white/95 border-slate-200'
        }`}
      >
        <div className="max-w-[1680px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          {/* Brand Identity */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0369A1] flex items-center justify-center shrink-0 shadow-xs">
              <HeartPulseIcon className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm sm:text-base tracking-tight truncate">
                  {copy.appName}
                </span>
                <span className="hidden md:inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#0369A1]/10 text-[#0369A1] dark:text-sky-300">
                  {copy.fhirBadge}
                </span>
                <span className="hidden lg:inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-[#059669] dark:text-emerald-300">
                  <LockShieldIcon className="w-3 h-3" />
                  {copy.hipaaBadge}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                {copy.appSubtitle}
              </p>
            </div>
          </div>

          {/* Right Workstation Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              data-testid="open-admission-modal-btn"
              onClick={() => setShowAdmissionModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold hover:bg-[#047857] transition-colors cursor-pointer"
            >
              <UserPlusIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copy.admitPatientBtn}</span>
            </button>

            <button
              type="button"
              data-testid="open-fhir-validator-btn"
              onClick={() => setShowFhirValidatorModal(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'border-sky-800 bg-sky-950/70 text-sky-200 hover:bg-sky-900/80'
                  : 'border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1] hover:bg-[#BAE6FD]/70'
              }`}
            >
              <WrenchCheckIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{copy.fhirValidatorBtn}</span>
            </button>

            <button
              type="button"
              data-testid="open-rx-modal-btn"
              onClick={() => setShowRxModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0369A1] text-white text-xs font-semibold hover:bg-[#0284C7] transition-colors cursor-pointer"
            >
              <PrinterIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copy.printRx}</span>
            </button>

            <button
              type="button"
              data-testid="locale-toggle-btn"
              onClick={() => setLocale((l) => (l === 'en' ? 'vi' : 'en'))}
              aria-label="Toggle English / Vietnamese"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <GlobeIcon className="w-3.5 h-3.5 text-[#0369A1] dark:text-sky-400" />
              <span>{locale.toUpperCase()}</span>
            </button>

            <button
              type="button"
              data-testid="shortcut-legend-toggle-btn"
              onClick={() => setShowShortcutLegend((v) => !v)}
              aria-label="Keyboard shortcuts (?)"
              title={locale === 'vi' ? 'Phím tắt Studio (?)' : 'Studio Shortcuts (?)'}
              className={`hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-lg border text-xs font-mono font-bold transition-colors cursor-pointer ${
                showShortcutLegend
                  ? 'bg-[#0369A1] border-[#0369A1] text-white'
                  : darkMode
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              ?
            </button>

            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? copy.dayShift : copy.nightShift}
              title={darkMode ? copy.dayShift : copy.nightShift}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                darkMode
                  ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {darkMode ? (
                <SunIcon className="w-3.5 h-3.5" />
              ) : (
                <MoonIcon className="w-3.5 h-3.5" />
              )}
              <span className="hidden md:inline">
                {darkMode ? copy.dayShift : copy.nightShift}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Pane Switcher (< xl) */}
        <div
          className={`xl:hidden border-t px-3 py-1.5 grid grid-cols-3 gap-1.5 ${
            darkMode ? 'border-slate-800 bg-[#0B1220]' : 'border-slate-200 bg-[#F4F8FB]'
          }`}
        >
          <button
            type="button"
            data-testid="mobile-tab-ward"
            onClick={() => setMobilePane('ward')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mobilePane === 'ward'
                ? 'bg-[#0369A1] text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <UsersWardIcon className="w-3.5 h-3.5" />
            <span className="truncate">{copy.tabWard}</span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-chart"
            onClick={() => setMobilePane('chart')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mobilePane === 'chart'
                ? 'bg-[#0369A1] text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <HeartPulseIcon className="w-3.5 h-3.5" />
            <span className="truncate">{copy.tabChart}</span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-cpoe"
            onClick={() => setMobilePane('cpoe')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mobilePane === 'cpoe'
                ? 'bg-[#0369A1] text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <PillIcon className="w-3.5 h-3.5" />
            <span className="truncate">{copy.tabCpoe}</span>
          </button>
        </div>
      </header>

      {/* Newly Admitted Inpatient Toast Banner */}
      {admissionNotice && (
        <div
          role="status"
          data-testid="admission-success-banner"
          className={`no-print border-b px-4 py-2 text-xs ${
            darkMode
              ? 'bg-emerald-950/75 border-emerald-800 text-emerald-100'
              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CheckIcon className="w-4 h-4 text-[#059669] shrink-0" />
              <span className="font-semibold">
                {admissionNotice.patientName} ({admissionNotice.mrn})
              </span>
              <span>— {copy.admissionSuccessToast}</span>
              <span className="font-mono text-[11px] font-semibold">
                NEWS2 {admissionNotice.news2Score} • CrCl {admissionNotice.crCl}{' '}
                mL/min • FHIR {admissionNotice.resourceCount} resources
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="admission-inspect-fhir-btn"
                onClick={handleJumpToFhir}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0369A1] text-white text-[11px] font-semibold hover:bg-[#0284C7] cursor-pointer"
              >
                <CodeBracketIcon className="w-3.5 h-3.5" />
                {copy.inspectFhirBtn}
              </button>
              <button
                type="button"
                onClick={() => setAdmissionNotice(null)}
                aria-label="Dismiss admission banner"
                className="p-1 rounded hover:bg-black/10 cursor-pointer"
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Authentic 3-Column Clinical EHR Charting Shell */}
      <main className="no-print flex-1 max-w-[1680px] w-full mx-auto p-3 sm:p-4">
        <div className="grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)_395px] gap-3.5 items-start">
          {/* LEFT COLUMN: Patient Ward Queue */}
          <div
            className={`${
              mobilePane === 'ward' ? 'block' : 'hidden'
            } xl:block xl:sticky xl:top-[72px] xl:max-h-[calc(100vh-88px)] xl:flex xl:flex-col`}
          >
            <WardQueueSidebar
              rankedPatients={rankedPatients}
              selectedPatientId={activePatient.id}
              onSelectPatient={handleSelectPatient}
              onOpenAdmission={() => setShowAdmissionModal(true)}
              copy={copy}
              darkMode={darkMode}
            />
          </div>

          {/* CENTER COLUMN: 3D Cardiac Digital Twin + 3-Channel Biomedical Monitor + Clinical Chart */}
          <div
            className={`${
              mobilePane === 'chart' ? 'flex' : 'hidden'
            } xl:flex flex-col gap-3.5 min-w-0`}
          >
            <Suspense
              fallback={
                <div
                  className={`rounded-xl border h-[460px] flex items-center justify-center font-mono text-xs ${
                    darkMode
                      ? 'bg-[#060F1D] border-slate-800 text-sky-300'
                      : 'bg-[#060F1D] border-slate-200 text-sky-300'
                  }`}
                >
                  Initializing 3D Cardiac Digital Twin &amp; Biphasic Defibrillator...
                </div>
              }
            >
              <CardiacTwin3D
                patient={activePatient}
                darkMode={darkMode}
                isPaused={isStagePaused}
                onTogglePause={() => setIsStagePaused((p) => !p)}
                resetSignal={cameraResetTick}
              />
            </Suspense>

            <BiomedicalMonitor
              patient={activePatient}
              news2={activeNews2}
              onUpdateVitals={handleUpdateVitals}
              onUpdateRhythm={handleUpdateRhythm}
              onResetVitals={handleResetVitals}
              copy={copy}
              darkMode={darkMode}
              externalPaused={isStagePaused}
              onToggleExternalPause={() => setIsStagePaused((p) => !p)}
            />

            <div className="studio-cv-auto">
              <ClinicalChartPanel
                patient={activePatient}
                news2={activeNews2}
                renal={activeRenal}
                onSaveSoapNote={handleSaveSoapNote}
                onExportCsv={handleExportCsv}
                copy={copy}
                darkMode={darkMode}
              />
            </div>
          </div>

          {/* RIGHT COLUMN: CPOE Safety Guard & HL7 FHIR R4 Portal */}
          <div
            className={`${
              mobilePane === 'cpoe' ? 'block' : 'hidden'
            } xl:block xl:sticky xl:top-[72px] xl:max-h-[calc(100vh-88px)] xl:flex xl:flex-col`}
          >
            <CpoeAndFhirPanel
              patient={activePatient}
              news2={activeNews2}
              renal={activeRenal}
              onAddMedication={handleAddMedication}
              onRemoveMedication={handleRemoveMedication}
              activeTab={rightTab}
              onTabChange={setRightTab}
              onOpenFhirValidator={() => setShowFhirValidatorModal(true)}
              copy={copy}
              darkMode={darkMode}
            />
          </div>
        </div>
      </main>

      {/* Subtle Clinical Compliance Footer */}
      <footer
        className={`no-print border-t py-2.5 px-4 text-[11px] ${
          darkMode
            ? 'border-slate-800 bg-[#0D1627] text-slate-400'
            : 'border-slate-200 bg-white text-slate-500'
        }`}
      >
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            {copy.appName} v4.0 • {copy.syntheticNotice}
          </span>
          <span className="font-mono">
            3D Cardiac Digital Twin • 200J Biphasic Defib • 3-Ch Telemetry • RCP NEWS2 • Sepsis-3 Hour-1 • HL7 FHIR R4 • Engineered by Truong Van Tinh
          </span>
        </div>
      </footer>

      {/* Wave 9 Studio Keyboard Shortcuts Legend Pill */}
      {showShortcutLegend && (
        <aside
          role="dialog"
          aria-label={locale === 'vi' ? 'Phím tắt MedCore Studio' : 'MedCore Studio Keyboard Shortcuts'}
          data-testid="studio-shortcut-legend"
          className={`no-print fixed bottom-4 right-4 z-40 w-[300px] max-w-[calc(100vw-2rem)] rounded-xl border shadow-xl p-3.5 backdrop-blur-md ${
            darkMode
              ? 'bg-[#0D1627]/95 border-slate-700 text-slate-100'
              : 'bg-white/95 border-slate-200 text-[#0F172A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-400">
              {locale === 'vi' ? 'Phím tắt Studio' : 'Studio Shortcuts'}
            </span>
            <button
              type="button"
              onClick={() => setShowShortcutLegend(false)}
              aria-label="Close keyboard shortcuts"
              className="p-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <XIcon className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {[
              ['1 - 4', locale === 'vi' ? 'Chuyển Khoa / Biểu đồ / CPOE / FHIR' : 'Switch Ward / Chart / CPOE / FHIR'],
              ['Space', locale === 'vi' ? 'Tạm dừng / Chạy 3D & ECG' : 'Pause / Resume 3D Twin & ECG'],
              ['R', locale === 'vi' ? 'Đặt lại góc quay 3D & Sinh hiệu' : 'Reset 3D Camera & Vitals'],
              ['L', locale === 'vi' ? 'Đổi ngôn ngữ EN / VI' : 'Toggle EN / VI Locale'],
              ['?', locale === 'vi' ? 'Hiện / Ẩn bảng phím tắt' : 'Toggle Shortcut Legend'],
            ].map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className={darkMode ? 'text-slate-300' : 'text-slate-600'}>{desc}</span>
                <kbd
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                    darkMode
                      ? 'bg-slate-900 border-slate-700 text-sky-300'
                      : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  {k}
                </kbd>
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* Lazy-Loaded New Inpatient Admission Wizard Modal */}
      {showAdmissionModal && (
        <Suspense fallback={null}>
          <AdmissionModal
            isOpen={showAdmissionModal}
            onClose={() => setShowAdmissionModal(false)}
            onAdmitPatient={handleAdmitPatient}
            copy={copy}
            darkMode={darkMode}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Interactive HL7 FHIR R4 Bundle Validator & Auto-Repair Modal */}
      {showFhirValidatorModal && (
        <Suspense fallback={null}>
          <FhirValidatorModal
            isOpen={showFhirValidatorModal}
            onClose={() => setShowFhirValidatorModal(false)}
            patient={activePatient}
            news2={activeNews2}
            renal={activeRenal}
            copy={copy}
            darkMode={darkMode}
          />
        </Suspense>
      )}

      {/* Lazy-Loaded Printable Formal A4 e-Prescription Modal & Print Sheet */}
      {showRxModal && (
        <Suspense fallback={null}>
          <ERxPrintModal
            patient={activePatient}
            news2={activeNews2}
            renal={activeRenal}
            isOpen={showRxModal}
            onClose={() => setShowRxModal(false)}
            copy={copy}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
