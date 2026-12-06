import {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { calculateCockcroftGaultCrCl } from './engines/renalCalcEngine';
import { resolveStudioShortcut } from './engines/studioMotion';
import type { AdmittedPatientPipelineResult } from './engines/admissionEngine';
import { TRANSLATIONS, type Locale } from './i18n/translations';
import { WardQueueSidebar } from './components/WardQueueSidebar';
import type { RightPanelTab } from './components/CpoeAndFhirPanel';
import {
  BookDocsIcon,
  CheckIcon,
  CodeBracketIcon,
  GlobeIcon,
  HeartPulseIcon,
  LockShieldIcon,
  MoonIcon,
  PillIcon,
  PrinterIcon,
  SunIcon,
  TrendChartIcon,
  UserPlusIcon,
  UsersWardIcon,
  WrenchCheckIcon,
  XIcon,
} from './components/Icons';

// Wave 19 T=0 Lean Bundle Splitting: heavy 3D stage, CPOE/DDI workbench, deep EHR & Docs load asynchronously
const loadCardiacTwin3D = () => import('./components/CardiacTwin3D');
const CardiacTwin3D = lazy(loadCardiacTwin3D);
const loadCpoeAndFhirPanel = () => import('./components/CpoeAndFhirPanel');
const CpoeAndFhirPanel = lazy(loadCpoeAndFhirPanel);
const loadWorkbenchDeep = () => import('./components/WorkbenchDeep');
const WorkbenchDeep = lazy(loadWorkbenchDeep);
const loadProjectDocsDrawer = () => import('./components/ProjectDocsDrawer');
const ProjectDocsDrawer = lazy(loadProjectDocsDrawer);

type MobilePane = 'ward' | 'chart' | 'cpoe';

export function App() {
  const [patients, setPatients] = useState<PatientRecord[]>(INITIAL_PATIENTS);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    INITIAL_PATIENTS[0].id,
  );
  const [locale, setLocale] = useState<Locale>('en');
  // Surgical Cardiology Theater arrives in Diagnostic Obsidian Dark mode by default
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [mobilePane, setMobilePane] = useState<MobilePane>('chart');
  const [rightTab, setRightTab] = useState<RightPanelTab>('cpoe');
  const [deepMounted, setDeepMounted] = useState<boolean>(false);

  const [showRxModal, setShowRxModal] = useState<boolean>(false);
  const [showAdmissionModal, setShowAdmissionModal] = useState<boolean>(false);
  const [showFhirValidatorModal, setShowFhirValidatorModal] =
    useState<boolean>(false);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);
  const docsWasOpenRef = useRef<boolean>(false);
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
  const isVi = locale === 'vi';

  // Immediately silence background WebGL & Web Audio the moment Docs opens (even before lazy chunk finishes)
  useEffect(() => {
    if (docsOpen) {
      docsWasOpenRef.current = true;
      window.dispatchEvent(
        new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }),
      );
    } else if (docsWasOpenRef.current) {
      docsWasOpenRef.current = false;
      window.dispatchEvent(
        new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }),
      );
    }
  }, [docsOpen]);

  // Sync root document dark class cleanly
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Idle prefetch ProjectDocsDrawer 900ms post-paint (zero T=0 eager JS cost, instant <16ms open on click)
  useEffect(() => {
    const docsPrefetchTimer = window.setTimeout(() => {
      void loadProjectDocsDrawer();
    }, 900);
    return () => window.clearTimeout(docsPrefetchTimer);
  }, []);

  // Idle prefetch 1800ms post-paint (zero T=0 chunk increase) + 280ms post-scroll settle inside startTransition
  useEffect(() => {
    if (deepMounted) return;
    let idleId: number | null = null;
    const prefetchTimer = window.setTimeout(() => {
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(() => {
          void loadWorkbenchDeep();
        }, { timeout: 1200 });
      } else {
        void loadWorkbenchDeep();
      }
    }, 1800);

    let settleTimer: number | null = null;
    const scheduleSettleMount = () => {
      if (window.scrollY <= 28) return;
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        startTransition(() => {
          setDeepMounted(true);
        });
      }, 280);
    };

    window.addEventListener('scroll', scheduleSettleMount, { passive: true });
    window.addEventListener('wheel', scheduleSettleMount, { passive: true });
    return () => {
      window.clearTimeout(prefetchTimer);
      if (idleId !== null) {
        const win = window as Window & { cancelIdleCallback?: (id: number) => void };
        win.cancelIdleCallback?.(idleId);
      }
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      window.removeEventListener('scroll', scheduleSettleMount);
      window.removeEventListener('wheel', scheduleSettleMount);
    };
  }, [deepMounted]);

  const rankedPatients = useMemo(
    () => sortPatientsByAcuity(patients),
    [patients],
  );

  const activePatient = useMemo(
    () =>
      patients.find((p) => p.id === selectedPatientId) ??
      rankedPatients[0].patient,
    [patients, selectedPatientId, rankedPatients],
  );

  const activeNews2 = useMemo(
    () => calculateNews2(activePatient.vitals),
    [activePatient.vitals],
  );

  const activeRenal = useMemo(
    () =>
      calculateCockcroftGaultCrCl(
        activePatient.ageYears,
        activePatient.weightKg,
        activePatient.serumCreatinineMgDl,
        activePatient.sex,
      ),
    [
      activePatient.ageYears,
      activePatient.weightKg,
      activePatient.serumCreatinineMgDl,
      activePatient.sex,
    ],
  );

  // Deferred values keep heavy secondary CPOE / FHIR / 72h Lab panels stutter-free during rapid interaction
  const deferredPatient = useDeferredValue(activePatient);
  const deferredNews2 = useDeferredValue(activeNews2);
  const deferredRenal = useDeferredValue(activeRenal);

  const updateActivePatient = useCallback(
    (updater: (patient: PatientRecord) => PatientRecord) => {
      startTransition(() => {
        setPatients((prev) =>
          prev.map((p) => (p.id === activePatient.id ? updater(p) : p)),
        );
      });
    },
    [activePatient.id],
  );

  const handleUpdateVitals = useCallback(
    (vitals: VitalSigns) => {
      updateActivePatient((p) => ({ ...p, vitals }));
    },
    [updateActivePatient],
  );

  const handleUpdateRhythm = useCallback(
    (rhythmPreset: RhythmPreset) => {
      updateActivePatient((p) => ({ ...p, rhythmPreset }));
    },
    [updateActivePatient],
  );

  const handleResetVitals = useCallback(() => {
    const baseline = INITIAL_PATIENTS.find((p) => p.id === activePatient.id);
    if (!baseline) return;
    startTransition(() => {
      setPatients((prev) =>
        prev.map((p) =>
          p.id === activePatient.id
            ? {
                ...p,
                vitals: baseline.vitals,
                rhythmPreset: baseline.rhythmPreset,
              }
            : p,
        ),
      );
    });
  }, [activePatient.id]);

  const handleToggleLighting = useCallback(() => {
    setDarkMode((d) => !d);
  }, []);

  const handleOpenAdmission = useCallback(() => {
    startTransition(() => {
      setDeepMounted(true);
      setShowAdmissionModal(true);
    });
  }, []);

  const handleOpenFhirValidator = useCallback(() => {
    startTransition(() => {
      setDeepMounted(true);
      setShowFhirValidatorModal(true);
    });
  }, []);

  const handleOpenRxModal = useCallback(() => {
    startTransition(() => {
      setDeepMounted(true);
      setShowRxModal(true);
    });
  }, []);

  const handleRightTabChange = useCallback((tab: RightPanelTab) => {
    startTransition(() => {
      if (tab === 'fhir') {
        setDeepMounted(true);
      }
      setRightTab(tab);
    });
  }, []);

  const handleOpenDeepWorkbench = useCallback(() => {
    startTransition(() => {
      setDeepMounted(true);
      setRightTab('fhir');
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = resolveStudioShortcut(e);
      if (!action) return;

      switch (action.type) {
        case 'select_tab': {
          e.preventDefault();
          if (action.index === 0) {
            setMobilePane('ward');
            if (rankedPatients[0]) {
              setSelectedPatientId(rankedPatients[0].patient.id);
            }
          } else if (action.index === 1) {
            setMobilePane('chart');
          } else if (action.index === 2) {
            setRightTab('cpoe');
            setMobilePane('cpoe');
          } else if (action.index === 3) {
            setDeepMounted(true);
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
          setDocsOpen(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetVitals, rankedPatients]);

  const handleSaveSoapNote = useCallback(
    (soapNote: SoapNote) => {
      updateActivePatient((p) => ({ ...p, soapNote }));
    },
    [updateActivePatient],
  );

  const handleAddMedication = useCallback(
    (order: ActiveMedicationOrder) => {
      updateActivePatient((p) => ({
        ...p,
        medications: [order, ...p.medications],
      }));
    },
    [updateActivePatient],
  );

  const handleRemoveMedication = useCallback(
    (orderId: string) => {
      updateActivePatient((p) => ({
        ...p,
        medications: p.medications.filter((m) => m.orderId !== orderId),
      }));
    },
    [updateActivePatient],
  );

  const handleAdmitPatient = useCallback((result: AdmittedPatientPipelineResult) => {
    startTransition(() => {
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
    });
  }, []);

  const handleSelectPatient = useCallback((id: string) => {
    startTransition(() => {
      setSelectedPatientId(id);
      setMobilePane('chart');
    });
  }, []);

  const handleJumpToFhir = useCallback(() => {
    startTransition(() => {
      setDeepMounted(true);
      setRightTab('fhir');
      setMobilePane('cpoe');
    });
  }, []);

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        darkMode
          ? 'dark bg-[#08101E] text-slate-100'
          : 'bg-[#F3F7FB] text-[#0F172A]'
      }`}
    >
      {/* Top Clinical Workstation Navigation Bar (48px, strictly 0 glass blur) */}
      <header
        className={`no-print sticky top-0 z-30 border-b ${
          darkMode
            ? 'bg-[#091222] border-slate-800'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="max-w-[1720px] mx-auto px-3 h-12 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#0369A1] flex items-center justify-center shrink-0">
              <HeartPulseIcon className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0 flex items-center gap-2">
              <span className="font-bold text-sm tracking-tight truncate">
                {copy.appName}
              </span>
              <span className="hidden md:inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#0369A1]/15 text-[#0369A1] dark:text-sky-300 shrink-0">
                {copy.fhirBadge}
              </span>
              <span className="hidden lg:inline-flex items-center gap-1 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#059669] dark:text-emerald-300 shrink-0">
                <LockShieldIcon className="w-3 h-3" />
                {copy.hipaaBadge}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="open-admission-modal-btn"
              onClick={handleOpenAdmission}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#059669] text-white text-xs font-semibold hover:bg-[#047857] transition-colors cursor-pointer"
            >
              <UserPlusIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copy.admitPatientBtn}</span>
            </button>

            <button
              type="button"
              data-testid="open-fhir-validator-btn"
              onClick={handleOpenFhirValidator}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'border-sky-800 bg-sky-950/75 text-sky-200 hover:bg-sky-900'
                  : 'border-[#BAE6FD] bg-[#E0F2FE] text-[#0369A1] hover:bg-[#BAE6FD]/70'
              }`}
            >
              <WrenchCheckIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{copy.fhirValidatorBtn}</span>
            </button>

            <button
              type="button"
              data-testid="open-rx-modal-btn"
              onClick={handleOpenRxModal}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0369A1] text-white text-xs font-semibold hover:bg-[#0284C7] transition-colors cursor-pointer"
            >
              <PrinterIcon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copy.printRx}</span>
            </button>

            <button
              type="button"
              data-testid="project-docs-launcher"
              onMouseEnter={() => {
                void loadProjectDocsDrawer();
              }}
              onFocus={() => {
                void loadProjectDocsDrawer();
              }}
              onClick={() => setDocsOpen(true)}
              aria-label={
                isVi ? 'Mở Tài Liệu Dự Án & Kiến Trúc' : 'Open Project Documentation and Tech Dossier'
              }
              title={isVi ? 'Tài Liệu Dự Án (4 hồ sơ kỹ thuật)' : 'Docs & Tech Dossier (4 Markdown docs)'}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'border-cyan-700/80 bg-cyan-950/75 text-cyan-200 hover:bg-cyan-900/80'
                  : 'border-sky-300 bg-sky-50 text-[#0369A1] hover:bg-sky-100'
              }`}
            >
              <BookDocsIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">{isVi ? 'Tài Liệu' : 'Docs & Tech'}</span>
            </button>

            <button
              type="button"
              data-testid="locale-toggle-btn"
              onClick={() => setLocale((l) => (l === 'en' ? 'vi' : 'en'))}
              aria-label="Toggle English / Vietnamese"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer ${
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
              aria-label="Studio keyboard shortcuts"
              title={isVi ? 'Phím tắt Studio (?)' : 'Studio Shortcuts (?)'}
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
              data-testid="header-shift-btn"
              onClick={handleToggleLighting}
              aria-label={darkMode ? 'Switch shift illumination' : 'Switch shift illumination'}
              title={darkMode ? copy.dayShift : copy.nightShift}
              className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border transition-colors cursor-pointer ${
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
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Pane Switcher (< xl) */}
        <div
          className={`xl:hidden border-t px-3 py-1.5 grid grid-cols-3 gap-1.5 ${
            darkMode ? 'border-slate-800 bg-[#08101E]' : 'border-slate-200 bg-[#F3F7FB]'
          }`}
        >
          <button
            type="button"
            data-testid="mobile-tab-ward"
            onClick={() => setMobilePane('ward')}
            className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mobilePane === 'ward'
                ? 'bg-[#0369A1] text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <UsersWardIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{isVi ? 'Khoa' : 'Ward'}</span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-chart"
            onClick={() => setMobilePane('chart')}
            className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mobilePane === 'chart'
                ? 'bg-[#0369A1] text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <HeartPulseIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{isVi ? 'Tim 3D' : '3D & ECG'}</span>
          </button>

          <button
            type="button"
            data-testid="mobile-tab-cpoe"
            onClick={() => setMobilePane('cpoe')}
            className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer ${
              mobilePane === 'cpoe'
                ? 'bg-[#0369A1] text-white'
                : darkMode
                  ? 'bg-slate-900 text-slate-300'
                  : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <PillIcon className="w-3.5 h-3.5 shrink-0" />
            <span>CPOE</span>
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
              ? 'bg-emerald-950 border-emerald-800 text-emerald-100'
              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          <div className="max-w-[1720px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CheckIcon className="w-4 h-4 text-[#059669] shrink-0" />
              <span className="font-semibold">
                {admissionNotice.patientName} ({admissionNotice.mrn})
              </span>
              <span>— {copy.admissionSuccessToast}</span>
              <span className="font-mono text-[11px] font-semibold">
                NEWS2 {admissionNotice.news2Score} · CrCl {admissionNotice.crCl}{' '}
                mL/min · FHIR {admissionNotice.resourceCount} resources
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

      {/* 3-Column Clinical Cardiology Theater Shell: [52px Ward Rail | >=62% 3D Stage | 368px CPOE] */}
      <main className="no-print flex-1 max-w-[1720px] w-full mx-auto px-3 py-2.5">
        <div className="grid grid-cols-1 xl:grid-cols-[52px_minmax(0,1fr)_368px] gap-3 items-start">
          {/* LEFT: 52px Vertical Ward Acuity Rail (+ Slide-Out Census Drawer) */}
          <div
            className={`${
              mobilePane === 'ward' ? 'block' : 'hidden'
            } xl:block xl:sticky xl:top-[58px] z-20`}
          >
            <WardQueueSidebar
              rankedPatients={rankedPatients}
              selectedPatientId={activePatient.id}
              onSelectPatient={handleSelectPatient}
              onOpenAdmission={handleOpenAdmission}
              copy={copy}
              darkMode={darkMode}
            />
          </div>

          {/* CENTER: AAA 3D Surgical Cardiology Theater + Below-Fold Deep EHR Drawers */}
          <div
            className={`${
              mobilePane === 'chart' ? 'flex' : 'hidden'
            } xl:flex flex-col gap-3 min-w-0`}
          >
            <Suspense
              fallback={
                <section
                  aria-label={
                    isVi
                      ? 'Đang khởi tạo Phòng mổ Tim mạch 3D'
                      : 'Initializing 3D Surgical Cardiology Theater'
                  }
                  className={`rounded-xl border overflow-hidden ${
                    darkMode
                      ? 'bg-[#091222] border-slate-800 text-slate-200'
                      : 'bg-white border-slate-200 text-[#0F172A]'
                  }`}
                >
                  <div
                    className={`h-11 px-3 border-b flex items-center justify-between font-mono text-xs ${
                      darkMode
                        ? 'bg-[#070E1B] border-slate-800 text-cyan-300'
                        : 'bg-[#F1F6FB] border-slate-200 text-[#0369A1]'
                    }`}
                  >
                    <span>
                      {isVi
                        ? 'Mô hình Tim Đập 3D · Đang tải WebGL2...'
                        : '3D Surgical Cardiology Theater · Streaming WebGL2...'}
                    </span>
                  </div>
                  <div
                    className={`w-full h-[360px] sm:h-[588px] xl:h-[596px] flex items-center justify-center font-mono text-xs ${
                      darkMode ? 'bg-[#070E1B] text-cyan-300/80' : 'bg-[#E6EFF7] text-[#0369A1]'
                    }`}
                  >
                    {isVi
                      ? 'Đang khởi tạo Mô hình Tim 3D & Ê-kíp Hồi sức...'
                      : 'Booting 3D Cardiac Twin & Surgical Care Team...'}
                  </div>
                  <div
                    className={`h-[82px] border-t ${
                      darkMode ? 'bg-[#070E1B] border-slate-800' : 'bg-[#F1F6FB] border-slate-200'
                    }`}
                  />
                </section>
              }
            >
              <CardiacTwin3D
                patient={activePatient}
                darkMode={darkMode}
                onToggleLighting={handleToggleLighting}
                isPaused={isStagePaused}
                onTogglePause={() => setIsStagePaused((p) => !p)}
                onOpenDeepWorkbench={handleOpenDeepWorkbench}
                resetSignal={cameraResetTick}
                locale={locale}
              />
            </Suspense>

            {/* Below-the-Fold Clinical Telemetry, Sepsis-3 & 72h Labs (Deferred until scroll settle or click) */}
            {deepMounted ? (
              <Suspense
                fallback={
                  <div
                    className={`rounded-xl border min-h-[520px] p-5 flex items-center justify-center font-mono text-xs ${
                      darkMode
                        ? 'bg-[#0B1528] border-slate-800 text-cyan-300'
                        : 'bg-white border-slate-200 text-[#0369A1]'
                    }`}
                  >
                    {isVi
                      ? 'Đang nạp Hệ thống Dao động ký 3 kênh, Sepsis-3 & Xét nghiệm 72h...'
                      : 'Mounting 3-Channel ICU Oscilloscope, Sepsis-3 & 72h Lab Drawers...'}
                  </div>
                }
              >
                <WorkbenchDeep
                  mode="below-fold"
                  patient={deferredPatient}
                  news2={deferredNews2}
                  renal={deferredRenal}
                  copy={copy}
                  darkMode={darkMode}
                  isStagePaused={isStagePaused}
                  onTogglePause={() => setIsStagePaused((p) => !p)}
                  onUpdateVitals={handleUpdateVitals}
                  onUpdateRhythm={handleUpdateRhythm}
                  onResetVitals={handleResetVitals}
                  onSaveSoapNote={handleSaveSoapNote}
                />
              </Suspense>
            ) : (
              <section
                aria-label={copy.news2Title}
                className={`rounded-xl border min-h-[440px] p-4 flex flex-col justify-between ${
                  darkMode
                    ? 'bg-[#0B1528] border-slate-800 text-slate-100'
                    : 'bg-white border-slate-200 text-[#0F172A]'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold tracking-tight">
                        {copy.news2Title}
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {copy.monitoringFreq}:{' '}
                        <strong className="text-slate-200 dark:text-slate-200">
                          {isVi
                            ? activeNews2.riskLevel === 'high'
                              ? 'Theo dõi monitor & sinh hiệu liên tục tại ICU'
                              : activeNews2.riskLevel === 'medium'
                                ? 'Đánh giá lại tối thiểu mỗi 1 giờ'
                                : 'Đánh giá định kỳ mỗi 4–12 giờ'
                            : activeNews2.monitoringFrequency}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="mount-deep-workbench-btn"
                      onClick={() => setDeepMounted(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0369A1] hover:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <TrendChartIcon className="w-3.5 h-3.5" />
                      <span>
                        {isVi
                          ? 'Mở Bảng Điện tim 3 kênh, Sepsis-3 & Xét nghiệm 72h'
                          : 'Expand 3-Ch Telemetry, Sepsis-3 & 72h Labs'}
                      </span>
                    </button>
                  </div>

                  {/* Quick 7-Parameter RCP NEWS2 Summary Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-1">
                    {[
                      [isVi ? 'Nhịp thở' : 'RR', `${activePatient.vitals.respirationRate}/m`, activeNews2.breakdown.respirationRate],
                      ['SpO2', `${activePatient.vitals.spo2}%`, activeNews2.breakdown.spo2],
                      ['O2', activePatient.vitals.supplementalO2 ? 'O2' : isVi ? 'Khí trời' : 'Air', activeNews2.breakdown.supplementalO2],
                      [isVi ? 'HA tâm thu' : 'SBP', `${activePatient.vitals.systolicBp}`, activeNews2.breakdown.systolicBp],
                      [isVi ? 'Mạch' : 'HR', `${activePatient.vitals.heartRate}`, activeNews2.breakdown.heartRate],
                      [isVi ? 'Tri giác' : 'ACVPU', activePatient.vitals.consciousness, activeNews2.breakdown.consciousness],
                      [isVi ? 'Nhiệt độ' : 'Temp', `${activePatient.vitals.temperatureC}°C`, activeNews2.breakdown.temperatureC],
                    ].map(([label, val, score]) => (
                      <div
                        key={String(label)}
                        className={`rounded-lg border p-2.5 text-center font-mono ${
                          Number(score) >= 3
                            ? 'border-rose-600/80 bg-rose-950/50 text-rose-200'
                            : Number(score) >= 1
                              ? 'border-amber-600/70 bg-amber-950/40 text-amber-200'
                              : darkMode
                                ? 'border-slate-800 bg-[#08101E] text-slate-300'
                                : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="text-[10px] opacity-75">{label}</div>
                        <div className="text-xs font-bold mt-0.5">{val}</div>
                        <div className="text-[10px] font-semibold mt-0.5">
                          +{score}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className={`rounded-lg border p-3 text-xs leading-relaxed ${
                      darkMode
                        ? 'border-slate-800 bg-[#08101E] text-slate-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <strong className="font-mono text-cyan-400 mr-2">
                      {copy.news2Protocol}:
                    </strong>
                    {isVi
                      ? activeNews2.riskLevel === 'high'
                        ? 'BÁO ĐỘNG ĐỎ HỒI SỨC — Triệu tập ngay Đội Cấp Cứu Nội Viện / Tim mạch can thiệp, kiểm soát đường thở & huyết động liên tục.'
                        : activeNews2.riskLevel === 'medium'
                          ? 'Cảnh báo trung bình — Bác sĩ điều trị thăm khám khẩn cấp trong vòng 30 phút và nâng cấp tần suất theo dõi.'
                          : 'Nguy cơ thấp — Tiếp tục theo dõi sinh hiệu thường quy tại khoa.'
                      : activeNews2.clinicalResponse}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
                  <span>
                    Cockcroft-Gault CrCl: {activeRenal.creatinineClearanceMlMin}{' '}
                    {isVi ? 'mL/ph' : 'mL/min'} (
                    {isVi
                      ? activeRenal.ckdStage
                          .replace('Stage', 'Giai đoạn')
                          .replace('Severe', 'Nặng')
                          .replace('Moderate', 'Trung bình')
                          .replace('Mild', 'Nhẹ')
                          .replace('Normal', 'Bình thường')
                          .replace('Kidney Failure', 'Suy thận giai đoạn cuối')
                      : activeRenal.ckdStage}
                    )
                  </span>
                  <span>
                    {isVi
                      ? 'Cuộn xuống để nạp tự động biểu đồ sinh hiệu 72h & SOAP'
                      : 'Scroll down to auto-mount 3-Ch Waveforms, Sepsis-3 & SOAP Chart'}
                  </span>
                </div>
              </section>
            )}
          </div>

          {/* RIGHT: CPOE Medication Safety Guard & HL7 FHIR R4 Portal */}
          <div
            className={`${
              mobilePane === 'cpoe' ? 'block' : 'hidden'
            } xl:block xl:sticky xl:top-[58px] xl:max-h-[calc(100vh-70px)] xl:flex xl:flex-col`}
          >
            <Suspense
              fallback={
                <aside
                  className={`rounded-xl border min-h-[580px] p-4 flex items-center justify-center font-mono text-xs ${
                    darkMode
                      ? 'bg-[#091222] border-slate-800 text-cyan-300/80'
                      : 'bg-white border-slate-200 text-[#0369A1]'
                  }`}
                >
                  {isVi ? 'Đang tải Hệ thống CPOE & FHIR R4...' : 'Loading CPOE Safety Guard & FHIR R4...'}
                </aside>
              }
            >
              <CpoeAndFhirPanel
                patient={deferredPatient}
                news2={deferredNews2}
                renal={deferredRenal}
                onAddMedication={handleAddMedication}
                onRemoveMedication={handleRemoveMedication}
                activeTab={rightTab}
                onTabChange={handleRightTabChange}
                fhirSlot={
                  deepMounted && rightTab === 'fhir' ? (
                    <Suspense
                      fallback={
                        <div className="p-6 text-center font-mono text-xs text-slate-400">
                          Loading HL7 FHIR R4 Bundle Inspector...
                        </div>
                      }
                    >
                      <WorkbenchDeep
                        mode="fhir-tab"
                        patient={deferredPatient}
                        news2={deferredNews2}
                        renal={deferredRenal}
                        onOpenFhirValidator={handleOpenFhirValidator}
                        copy={copy}
                        darkMode={darkMode}
                      />
                    </Suspense>
                  ) : undefined
                }
                copy={copy}
                darkMode={darkMode}
                locale={locale}
              />
            </Suspense>
          </div>
        </div>
      </main>

      {/* Clinical Compliance Footer */}
      <footer
        className={`no-print border-t py-2 px-4 text-[11px] ${
          darkMode
            ? 'border-slate-800 bg-[#091222] text-slate-400'
            : 'border-slate-200 bg-white text-slate-500'
        }`}
      >
        <div className="max-w-[1720px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            {copy.appName} v4.2 · {copy.syntheticNotice}
          </span>
          <span className="font-mono">
            {isVi
              ? 'Phòng Mổ Tim 3D · Sốc Điện Hai Pha 200J · Cảnh Báo RCP NEWS2 · Cockcroft-Gault · HL7 FHIR R4 · Bảo Mật Zero-PHI'
              : '3D Surgical Cardiology Theater · 200J Biphasic Defib · RCP NEWS2 · Cockcroft-Gault · HL7 FHIR R4 · Zero-PHI'}
          </span>
        </div>
      </footer>

      {/* Studio Keyboard Shortcuts Legend (strictly 0 glass blur) */}
      {showShortcutLegend && (
        <aside
          role="dialog"
          aria-label={
            isVi ? 'Phím tắt MedCore Studio' : 'MedCore Studio Keyboard Shortcuts'
          }
          data-testid="studio-shortcut-legend"
          className={`no-print fixed bottom-4 right-4 z-40 w-[300px] max-w-[calc(100vw-2rem)] rounded-xl border shadow-xl p-3.5 ${
            darkMode
              ? 'bg-[#091222] border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-[#0F172A]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0369A1] dark:text-sky-400">
              {isVi ? 'Phím tắt Studio' : 'Studio Shortcuts'}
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
              [
                '1 - 4',
                isVi
                  ? 'Chuyển Khoa / Tim 3D / CPOE / FHIR'
                  : 'Switch Ward / 3D / CPOE / FHIR',
              ],
              [
                'Space',
                isVi ? 'Tạm dừng / Chạy Tim 3D' : 'Pause / Resume 3D Heart',
              ],
              [
                'R',
                isVi
                  ? 'Đặt lại góc quay 3D & Sinh hiệu'
                  : 'Reset 3D Camera & Vitals',
              ],
              [
                'L',
                isVi ? 'Đổi ngôn ngữ EN / VI' : 'Toggle EN / VI Locale',
              ],
              [
                '?',
                isVi ? 'Hiện / Ẩn bảng phím tắt' : 'Toggle Shortcut Legend',
              ],
            ].map(([k, desc]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className={darkMode ? 'text-slate-300' : 'text-slate-600'}>
                  {desc}
                </span>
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

      {/* Lazy-Mounted Engineering Documentation Dossier (never fetched at T=0 until click/hover) */}
      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            darkMode={darkMode}
            locale={locale}
            controlledOpen={docsOpen}
            onControlledClose={() => setDocsOpen(false)}
            hideLauncher
          />
        </Suspense>
      )}

      {/* Deferred Clinical Modals (bundled inside single workbench-deep chunk) */}
      {deepMounted &&
        (showAdmissionModal || showFhirValidatorModal || showRxModal) && (
          <Suspense fallback={null}>
            <WorkbenchDeep
              mode="modals-only"
              patient={deferredPatient}
              news2={deferredNews2}
              renal={deferredRenal}
              copy={copy}
              darkMode={darkMode}
              showAdmissionModal={showAdmissionModal}
              onCloseAdmissionModal={() => setShowAdmissionModal(false)}
              onAdmitPatient={handleAdmitPatient}
              showFhirValidatorModal={showFhirValidatorModal}
              onCloseFhirValidatorModal={() => setShowFhirValidatorModal(false)}
              showRxModal={showRxModal}
              onCloseRxModal={() => setShowRxModal(false)}
            />
          </Suspense>
        )}
    </div>
  );
}

export default App;
