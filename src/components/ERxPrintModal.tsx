import type {
  News2Assessment,
  PatientRecord,
  RenalFunctionAssessment,
} from '../engines/types';
import type { ClinicalCopy } from '../i18n/translations';
import { PrinterIcon, XIcon } from './Icons';

export interface ERxPrintModalProps {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  isOpen: boolean;
  onClose: () => void;
  copy: ClinicalCopy;
}

function PrescriptionDocumentBody({
  patient,
  news2,
  renal,
  copy,
}: {
  patient: PatientRecord;
  news2: News2Assessment;
  renal: RenalFunctionAssessment;
  copy: ClinicalCopy;
}) {
  return (
    <div className="bg-white text-[#0F172A] p-7 border border-slate-300 rounded-lg">
      {/* Letterhead */}
      <div className="flex items-start justify-between border-b-2 border-[#0369A1] pb-4">
        <div>
          <div className="text-lg font-bold tracking-tight text-[#0369A1]">
            {copy.rxHeaderOrg}
          </div>
          <div className="text-xs text-slate-600 mt-0.5">{copy.rxHeaderDept}</div>
          <div className="font-mono text-[11px] text-slate-500 mt-1">
            HL7 FHIR R4 Verified • Encounter {patient.encounterId}
          </div>
        </div>
        <div className="text-right font-mono text-xs text-slate-700">
          <div className="font-bold text-[#0F172A]">{copy.rxDocumentTitle}</div>
          <div className="mt-1">
            Date: {new Date().toISOString().slice(0, 10)}
          </div>
          <div>
            MRN: <strong>{patient.mrn}</strong>
          </div>
        </div>
      </div>

      {/* Patient Demographics & Renal/Acuity Summary */}
      <div className="grid grid-cols-2 gap-4 mt-4 p-3 bg-[#F4F8FB] border border-slate-200 rounded-md text-xs">
        <div className="space-y-1">
          <div>
            <span className="text-slate-500">Patient Name:</span>{' '}
            <strong className="text-sm">{patient.fullName}</strong>
          </div>
          <div>
            <span className="text-slate-500">DOB / Sex:</span>{' '}
            <strong className="font-mono">
              {patient.birthDate} ({patient.ageYears}y, {patient.sex.toUpperCase()})
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Location:</span>{' '}
            <strong>
              {patient.ward} — {patient.bed}
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Diagnosis:</span>{' '}
            <strong>
              {patient.primaryDiagnosis} [{patient.icd10Code}]
            </strong>
          </div>
        </div>

        <div className="space-y-1">
          <div>
            <span className="text-slate-500">Weight / Height:</span>{' '}
            <strong className="font-mono">
              {patient.weightKg} kg / {patient.heightCm} cm
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Cockcroft-Gault CrCl:</span>{' '}
            <strong className="font-mono">
              {renal.creatinineClearanceMlMin} mL/min ({renal.ckdStage})
            </strong>
          </div>
          <div>
            <span className="text-slate-500">RCP NEWS2 Acuity:</span>{' '}
            <strong className="font-mono">
              {news2.totalScore} / 20 ({news2.riskLabel})
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Vitals:</span>{' '}
            <strong className="font-mono">
              HR {patient.vitals.heartRate} | SpO2 {patient.vitals.spo2}% | EtCO2{' '}
              {patient.vitals.etco2MmHg ?? 38} | BP {patient.vitals.systolicBp}/
              {patient.vitals.diastolicBp}
            </strong>
          </div>
        </div>
      </div>

      {/* Allergies Box */}
      <div
        className={`mt-3 p-2.5 rounded border text-xs ${
          patient.allergies.length > 0
            ? 'bg-[#FFF1F2] border-[#FDA4AF] text-[#9F1239]'
            : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
        }`}
      >
        <strong className="uppercase tracking-wide mr-2">Documented Allergies:</strong>
        {patient.allergies.length > 0
          ? patient.allergies
              .map((a) => `${a.substance} (${a.reaction})`)
              .join(' • ')
          : 'NKDA — No Known Drug Allergies'}
      </div>

      {/* Rx Medication Orders Table */}
      <div className="mt-5">
        <div className="text-xs font-bold uppercase tracking-wider text-[#0369A1] mb-2">
          Rx — Active Inpatient / Discharge Medication Orders
        </div>
        <table className="w-full border-collapse text-xs border border-slate-300">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="p-2 border border-slate-300 font-semibold">Medication (RxNorm)</th>
              <th className="p-2 border border-slate-300 font-semibold">Dose & Route</th>
              <th className="p-2 border border-slate-300 font-semibold">Frequency / Instructions</th>
              <th className="p-2 border border-slate-300 font-semibold">Daily mg/kg</th>
            </tr>
          </thead>
          <tbody>
            {patient.medications.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-3 text-center text-slate-500 italic border border-slate-300">
                  No active inpatient medication orders.
                </td>
              </tr>
            ) : (
              patient.medications.map((med) => {
                const dailyMgKg =
                  Math.round(((med.doseMg * med.dosesPerDay) / patient.weightKg) * 100) /
                  100;
                return (
                  <tr key={med.orderId}>
                    <td className="p-2 border border-slate-300">
                      <div className="font-semibold">{med.genericName}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        RxNorm #{med.rxNormCode}
                      </div>
                      {med.overrideReason && (
                        <div className="text-[10px] text-[#BE123C] mt-0.5 font-medium">
                          CDS Override: {med.overrideReason}
                        </div>
                      )}
                    </td>
                    <td className="p-2 border border-slate-300 font-mono">
                      {med.doseMg} mg ({med.route})
                    </td>
                    <td className="p-2 border border-slate-300">{med.frequencyLabel}</td>
                    <td className="p-2 border border-slate-300 font-mono">
                      {dailyMgKg} mg/kg/d
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Clinical Plan Excerpt */}
      <div className="mt-4 p-3 border border-slate-200 rounded text-xs">
        <div className="font-bold text-slate-700 uppercase tracking-wide text-[10px] mb-1">
          Clinical Plan Summary
        </div>
        <p className="text-slate-700 leading-relaxed">{patient.soapNote.plan}</p>
      </div>

      {/* Signature Block */}
      <div className="mt-8 pt-4 border-t border-slate-300 flex items-end justify-between text-xs">
        <div className="text-slate-500 text-[11px] max-w-sm">
          Generated via MedCore EHR Clinical Workstation (Synthetic Demonstration Record — Zero Real PHI).
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">
            {copy.rxSignatureLabel}
          </div>
          <div className="font-bold text-sm mt-1">{patient.attendingPhysician}</div>
          <div className="font-mono text-[10px] text-slate-500">
            NPI Verified • Digital Timestamp: {new Date().toISOString()}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ERxPrintModal({
  patient,
  news2,
  renal,
  isOpen,
  onClose,
  copy,
}: ERxPrintModalProps) {
  if (!isOpen) return null;

  return (
    <>
      <div className="hidden print-only-sheet">
        <PrescriptionDocumentBody
          patient={patient}
          news2={news2}
          renal={renal}
          copy={copy}
        />
      </div>

      <div
        role="dialog"
        aria-modal="true"
        data-testid="erx-print-modal"
        aria-label={copy.rxPreviewTitle}
        className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      >
        <div className="bg-slate-100 rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-300">
          <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-[#0F172A]">
              {copy.rxPreviewTitle}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0369A1] text-white text-xs font-semibold hover:bg-[#0284C7] cursor-pointer"
              >
                <PrinterIcon className="w-3.5 h-3.5" />
                {copy.rxPrintNow}
              </button>
              <button
                type="button"
                data-testid="erx-close-btn"
                onClick={onClose}
                aria-label={copy.rxClose}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 overflow-y-auto clinical-scroll">
            <PrescriptionDocumentBody
              patient={patient}
              news2={news2}
              renal={renal}
              copy={copy}
            />
          </div>
        </div>
      </div>
    </>
  );
}

export default ERxPrintModal;
