import type {
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
  RhythmPreset,
  SoapNote,
  VitalSigns,
} from '../engines/types';
import type { AdmittedPatientPipelineResult } from '../engines/admissionEngine';
import { exportClinicalLedgerCsv } from '../engines/fhirExportEngine';
import type { ClinicalCopy } from '../i18n/translations';
import { BiomedicalMonitor } from './BiomedicalMonitor';
import { ClinicalChartPanel } from './ClinicalChartPanel';
import FhirInspector from './FhirInspector';
import AdmissionModal from './AdmissionModal';
import FhirValidatorModal from './FhirValidatorModal';
import ERxPrintModal from './ERxPrintModal';

export interface WorkbenchDeepProps {
  mode: 'below-fold' | 'fhir-tab' | 'modals-only';
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  copy: ClinicalCopy;
  darkMode: boolean;
  isStagePaused?: boolean;
  onTogglePause?: () => void;
  onUpdateVitals?: (vitals: VitalSigns) => void;
  onUpdateRhythm?: (rhythm: RhythmPreset) => void;
  onResetVitals?: () => void;
  onSaveSoapNote?: (soap: SoapNote) => void;
  onOpenFhirValidator?: () => void;
  showAdmissionModal?: boolean;
  onCloseAdmissionModal?: () => void;
  onAdmitPatient?: (result: AdmittedPatientPipelineResult) => void;
  showFhirValidatorModal?: boolean;
  onCloseFhirValidatorModal?: () => void;
  showRxModal?: boolean;
  onCloseRxModal?: () => void;
}

export function WorkbenchDeep({
  mode,
  patient,
  news2,
  renal,
  copy,
  darkMode,
  isStagePaused = false,
  onTogglePause,
  onUpdateVitals,
  onUpdateRhythm,
  onResetVitals,
  onSaveSoapNote,
  onOpenFhirValidator,
  showAdmissionModal = false,
  onCloseAdmissionModal,
  onAdmitPatient,
  showFhirValidatorModal = false,
  onCloseFhirValidatorModal,
  showRxModal = false,
  onCloseRxModal,
}: WorkbenchDeepProps) {
  const handleExportCsv = () => {
    const csv = exportClinicalLedgerCsv(patient);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${patient.mrn.toLowerCase()}-clinical-ledger.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (mode === 'fhir-tab') {
    return (
      <FhirInspector
        patient={patient}
        news2={news2}
        renal={renal}
        onOpenValidator={onOpenFhirValidator}
        copy={copy}
        darkMode={darkMode}
      />
    );
  }

  if (mode === 'modals-only') {
    return (
      <>
        {showAdmissionModal && onCloseAdmissionModal && onAdmitPatient && (
          <AdmissionModal
            isOpen={showAdmissionModal}
            onClose={onCloseAdmissionModal}
            onAdmitPatient={onAdmitPatient}
            copy={copy}
            darkMode={darkMode}
          />
        )}
        {showFhirValidatorModal && onCloseFhirValidatorModal && (
          <FhirValidatorModal
            isOpen={showFhirValidatorModal}
            onClose={onCloseFhirValidatorModal}
            patient={patient}
            news2={news2}
            renal={renal}
            copy={copy}
            darkMode={darkMode}
          />
        )}
        {showRxModal && onCloseRxModal && (
          <ERxPrintModal
            patient={patient}
            news2={news2}
            renal={renal}
            isOpen={showRxModal}
            onClose={onCloseRxModal}
            copy={copy}
          />
        )}
      </>
    );
  }

  return (
    <div
      data-testid="workbench-deep-drawers"
      className="flex flex-col gap-3.5"
    >
      {onUpdateVitals && onUpdateRhythm && onResetVitals && (
        <BiomedicalMonitor
          patient={patient}
          news2={news2}
          onUpdateVitals={onUpdateVitals}
          onUpdateRhythm={onUpdateRhythm}
          onResetVitals={onResetVitals}
          copy={copy}
          darkMode={darkMode}
          externalPaused={isStagePaused}
          onToggleExternalPause={onTogglePause}
        />
      )}

      {onSaveSoapNote && (
        <ClinicalChartPanel
          patient={patient}
          news2={news2}
          renal={renal}
          onSaveSoapNote={onSaveSoapNote}
          onExportCsv={handleExportCsv}
          copy={copy}
          darkMode={darkMode}
        />
      )}
    </div>
  );
}

export default WorkbenchDeep;
