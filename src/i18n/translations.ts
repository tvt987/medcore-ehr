export type Locale = 'en' | 'vi';

export interface ClinicalCopy {
  appName: string;
  appSubtitle: string;
  syntheticNotice: string;
  hipaaBadge: string;
  fhirBadge: string;
  nightShift: string;
  dayShift: string;
  printRx: string;
  exportCsv: string;
  // Navigation / Mobile tabs
  tabWard: string;
  tabChart: string;
  tabCpoe: string;
  // Ward Queue
  wardQueueTitle: string;
  searchPatients: string;
  filterAll: string;
  filterCritical: string;
  filterUrgent: string;
  filterStable: string;
  sortedByNews2: string;
  nkda: string;
  allergiesLabel: string;
  // Patient Banner
  mrn: string;
  dob: string;
  age: string;
  weight: string;
  attending: string;
  codeStatus: string;
  renalCrCl: string;
  serumCr: string;
  // Monitor
  monitorTitle: string;
  leadII: string;
  spo2Pleth: string;
  capnographyEtco2: string;
  liveStream: string;
  paused: string;
  pause: string;
  resume: string;
  rhythmPreset: string;
  rhythmNormalSinus: string;
  rhythmSinusTach: string;
  rhythmAfib: string;
  rhythmStemi: string;
  simulateVitals: string;
  hideSimulator: string;
  resetVitals: string;
  stemiBanner: string;
  alarmThresholdsTitle: string;
  alarmHrHigh: string;
  alarmSpo2Low: string;
  alarmEtco2High: string;
  alarmActivePrefix: string;
  alarmSilence: string;
  alarmSilenced: string;
  paramEtco2: string;
  // NEWS2
  news2Title: string;
  news2Protocol: string;
  monitoringFreq: string;
  singleRedFlag: string;
  paramRr: string;
  paramSpo2: string;
  paramO2: string;
  paramSbp: string;
  paramHr: string;
  paramAcvpu: string;
  paramTemp: string;
  roomAir: string;
  suppO2: string;
  scale1: string;
  scale2Copd: string;
  // Chart & Labs
  soapTitle: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  editSoap: string;
  saveSoap: string;
  cancel: string;
  labTrendsTitle: string;
  refRange: string;
  // Right Panel Tabs
  cpoeTab: string;
  fhirTab: string;
  // CPOE
  activeMedsTitle: string;
  noActiveMeds: string;
  discontinue: string;
  newOrderTitle: string;
  quickTestTitle: string;
  selectDrug: string;
  singleDoseMg: string;
  dosesPerDay: string;
  weightCalcTitle: string;
  dailyTotal: string;
  signOrder: string;
  safetyClear: string;
  safetyBlocking: string;
  safetyCaution: string;
  allergyAlertTitle: string;
  ddiAlertTitle: string;
  renalAlertTitle: string;
  mechanism: string;
  recommendation: string;
  saferAlternative: string;
  // Override Modal & Auto-Substitute
  cdsModalTitle: string;
  cdsModalSubtitle: string;
  overrideReasonLabel: string;
  overridePlaceholder: string;
  cancelOrderRecommended: string;
  overrideAndSign: string;
  orderSignedToast: string;
  switchToSafeAlternative: string;
  autoSubstituteCardTitle: string;
  autoSubstituteVerified: string;
  autoSubstituteToast: string;
  // Admission Wizard
  admitPatientBtn: string;
  admissionModalTitle: string;
  admissionModalSubtitle: string;
  admissionSubmitBtn: string;
  admissionLivePreview: string;
  admissionSuccessToast: string;
  inspectFhirBtn: string;
  // FHIR Inspector
  fhirInspectorTitle: string;
  fhirValidLabel: string;
  fhirCopy: string;
  fhirCopied: string;
  fhirDownload: string;
  fhirAll: string;
  // Printable Rx
  rxPreviewTitle: string;
  rxPrintNow: string;
  rxClose: string;
  rxHeaderOrg: string;
  rxHeaderDept: string;
  rxDocumentTitle: string;
  rxSignatureLabel: string;
  // v3.0 Sepsis-3 & Hour-1 Bundle
  sepsisTitle: string;
  sepsisSubtitle: string;
  sepsisAlertBadge: string;
  septicShockBadge: string;
  sepsisClearBadge: string;
  hour1BundleTitle: string;
  hour1Compliance: string;
  sepsisResetBtn: string;
  // v3.0 72h Longitudinal Lab Sparklines
  lab72hTitle: string;
  lab72hSubtitle: string;
  normalBandLabel: string;
  criticalZoneLabel: string;
  hoverInspectHint: string;
  // v3.0 Interactive FHIR R4 Validator & Auto-Fixer
  fhirValidatorBtn: string;
  fhirValidatorTitle: string;
  fhirValidatorSubtitle: string;
  loadValidPreset: string;
  loadInvalidPreset: string;
  autoRepairBtn: string;
  fhirDiagnosticsTitle: string;
  fhirValidBanner: string;
  fhirInvalidBanner: string;
  appliedFixesTitle: string;
}

export const TRANSLATIONS: Record<Locale, ClinicalCopy> = {
  en: {
    appName: 'MedCore EHR',
    appSubtitle: 'Clinical Workstation & Interop Suite',
    syntheticNotice: 'Synthetic Clinical Cohort — Zero Real PHI',
    hipaaBadge: 'HIPAA-Class Guard',
    fhirBadge: 'HL7 FHIR R4',
    nightShift: 'Night Shift',
    dayShift: 'Clinical Light',
    printRx: 'A4 e-Rx',
    exportCsv: 'CSV Ledger',
    tabWard: 'Ward Queue',
    tabChart: 'Monitor & Chart',
    tabCpoe: 'CPOE & FHIR',
    wardQueueTitle: 'Inpatient Ward Queue',
    searchPatients: 'Search patient, MRN, bed...',
    filterAll: 'All',
    filterCritical: 'Critical',
    filterUrgent: 'Urgent',
    filterStable: 'Stable',
    sortedByNews2: 'Sorted by RCP NEWS2 Acuity (Critical -> Stable)',
    nkda: 'NKDA (No Known Drug Allergies)',
    allergiesLabel: 'Allergies',
    mrn: 'MRN',
    dob: 'DOB',
    age: 'Age',
    weight: 'Weight',
    attending: 'Attending',
    codeStatus: 'Code',
    renalCrCl: 'Cockcroft-Gault CrCl',
    serumCr: 'SCr',
    monitorTitle: 'Biomedical Telemetry Monitor',
    leadII: 'ECG LEAD-II (25 mm/s)',
    spo2Pleth: 'SpO2 PLETHYSMOGRAPH',
    capnographyEtco2: 'CAPNOGRAPHY EtCO2 (mmHg)',
    liveStream: 'LIVE TELEMETRY',
    paused: 'SWEEP PAUSED',
    pause: 'Pause',
    resume: 'Resume',
    rhythmPreset: 'Rhythm Preset',
    rhythmNormalSinus: 'Normal Sinus',
    rhythmSinusTach: 'Sinus Tachycardia',
    rhythmAfib: 'Atrial Fibrillation',
    rhythmStemi: 'ST-Elevation Alert',
    simulateVitals: 'Vitals Simulator',
    hideSimulator: 'Hide Simulator',
    resetVitals: 'Reset Charted',
    stemiBanner: 'CRITICAL ECG ALERT: ST-SEGMENT ELEVATION DETECTED — ACTIVATE CATH LAB PROTOCOL',
    alarmThresholdsTitle: 'Alarm Limits',
    alarmHrHigh: 'HR High',
    alarmSpo2Low: 'SpO2 Low',
    alarmEtco2High: 'EtCO2 High',
    alarmActivePrefix: 'TELEMETRY ALARM',
    alarmSilence: 'Acknowledge',
    alarmSilenced: 'Acknowledged',
    paramEtco2: 'EtCO2',
    news2Title: 'RCP NEWS2 Early Warning Assessment',
    news2Protocol: 'Escalation Protocol',
    monitoringFreq: 'Monitoring Cadence',
    singleRedFlag: 'Single-Parameter Red Score (3)',
    paramRr: 'Resp Rate',
    paramSpo2: 'SpO2',
    paramO2: 'O2 Therapy',
    paramSbp: 'Systolic BP',
    paramHr: 'Pulse',
    paramAcvpu: 'ACVPU',
    paramTemp: 'Temp',
    roomAir: 'Room Air',
    suppO2: 'Supp. O2',
    scale1: 'Scale 1',
    scale2Copd: 'Scale 2 (COPD)',
    soapTitle: 'Structured SOAP Clinical Note',
    subjective: 'Subjective (S)',
    objective: 'Objective (O)',
    assessment: 'Assessment (A)',
    plan: 'Plan (P)',
    editSoap: 'Edit Note',
    saveSoap: 'Save Note',
    cancel: 'Cancel',
    labTrendsTitle: 'Serial Laboratory Trends',
    refRange: 'Ref',
    cpoeTab: 'CPOE & Safety Guard',
    fhirTab: 'HL7 FHIR R4',
    activeMedsTitle: 'Active Medication Orders',
    noActiveMeds: 'No active inpatient medications ordered.',
    discontinue: 'D/C',
    newOrderTitle: 'New Medication Order (CPOE)',
    quickTestTitle: 'High-Alert Safety Triggers (1-Click Test)',
    selectDrug: 'Formulary Medication (RxNorm)',
    singleDoseMg: 'Single Dose (mg)',
    dosesPerDay: 'Doses / Day',
    weightCalcTitle: 'Pharmacokinetic Weight & Renal Check',
    dailyTotal: 'Daily Total',
    signOrder: 'Sign & Place Order',
    safetyClear: 'Safety Guard Clear — No Interactions or Contraindications',
    safetyBlocking: 'HARD-STOP CLINICAL ALERT — CONTRAINDICATED / MAJOR RISK',
    safetyCaution: 'Clinical Caution — Review Before Signing',
    allergyAlertTitle: 'Allergy / Cross-Reactivity Alert',
    ddiAlertTitle: 'Drug-Drug Interaction Alert',
    renalAlertTitle: 'Renal Dose Adjustment (Cockcroft-Gault)',
    mechanism: 'Mechanism',
    recommendation: 'Clinical Action',
    saferAlternative: 'Safer Alternative',
    cdsModalTitle: 'Clinical Decision Support — Hard-Stop Safety Interception',
    cdsModalSubtitle:
      'High-severity medication hazard detected for this patient. Review clinical evidence before proceeding.',
    overrideReasonLabel: 'Mandatory Clinical Override Justification',
    overridePlaceholder:
      'Enter specialist rationale (e.g., Cardiology consulted, continuous telemetry & INR monitoring ordered)...',
    cancelOrderRecommended: 'Cancel Order (Recommended)',
    overrideAndSign: 'Document Override & Sign',
    orderSignedToast: 'Medication order signed and transmitted to HL7 FHIR R4 Bundle.',
    switchToSafeAlternative: 'Switch to Safe Alternative',
    autoSubstituteCardTitle: '1-Click Verified Clinical Auto-Substitute',
    autoSubstituteVerified: 'Re-verified Clear against active meds, allergies & CrCl',
    autoSubstituteToast: 'Switched to safe RxNorm alternative and re-verified clinical safety.',
    admitPatientBtn: 'Admit Patient',
    admissionModalTitle: 'New Inpatient Admission Wizard',
    admissionModalSubtitle:
      'Enter patient demographics, renal markers, allergies & initial vitals to compute RCP NEWS2, Cockcroft-Gault CrCl, and an HL7 FHIR R4 Bundle.',
    admissionSubmitBtn: 'Admit & Generate FHIR R4 Bundle',
    admissionLivePreview: 'Live Admission Acuity & Renal Preview',
    admissionSuccessToast: 'Admitted inpatient to ward queue & generated validated HL7 FHIR R4 Bundle.',
    inspectFhirBtn: 'Inspect FHIR R4',
    fhirInspectorTitle: 'HL7 FHIR R4 Bundle Inspector',
    fhirValidLabel: 'R4 Schema Valid',
    fhirCopy: 'Copy JSON',
    fhirCopied: 'Copied',
    fhirDownload: 'Export .fhir.json',
    fhirAll: 'Full Bundle',
    rxPreviewTitle: 'Formal A4 Electronic Prescription Preview',
    rxPrintNow: 'Print / Save A4 PDF',
    rxClose: 'Close',
    rxHeaderOrg: 'MEDCORE ENTERPRISE CLINICAL CENTER',
    rxHeaderDept: 'Department of Acute Care, Cardiology & Clinical Pharmacology',
    rxDocumentTitle: 'ELECTRONIC MEDICATION PRESCRIPTION & CLINICAL SUMMARY',
    rxSignatureLabel: 'Electronically Verified & Signed By',
    sepsisTitle: 'Sepsis-3 Early-Warning & Hour-1 Clinical Bundle',
    sepsisSubtitle: 'Live qSOFA (0-3), 6-Organ SOFA (0-24) & Surviving Sepsis Campaign Hour-1 Tracker',
    sepsisAlertBadge: 'SEPSIS-3 ALERT',
    septicShockBadge: 'SEPTIC SHOCK ALERT',
    sepsisClearBadge: 'SEPSIS-3 CLEAR',
    hour1BundleTitle: 'Surviving Sepsis Campaign Hour-1 Bundle',
    hour1Compliance: 'Hour-1 Compliance',
    sepsisResetBtn: 'Reset Baseline',
    lab72hTitle: '72-Hour Longitudinal ICU Biomarker Trends',
    lab72hSubtitle: 'Interactive 72h SVG sparklines with normal reference bands, critical-high zones & velocity deltas',
    normalBandLabel: 'Normal Ref Band',
    criticalZoneLabel: 'Critical-High Zone',
    hoverInspectHint: 'Hover or tap any point to inspect timestamp',
    fhirValidatorBtn: 'FHIR Validator',
    fhirValidatorTitle: 'Interactive HL7 FHIR R4 Bundle Validator & Auto-Repair',
    fhirValidatorSubtitle: 'Live FHIRPath schema, LOINC/RxNorm coding & referential integrity workbench',
    loadValidPreset: 'Load Valid Bundle',
    loadInvalidPreset: 'Load Invalid Demo (5 Errors)',
    autoRepairBtn: '1-Click Auto-Repair Invalid FHIR Bundle',
    fhirDiagnosticsTitle: 'FHIRPath Diagnostics',
    fhirValidBanner: '100% VALID HL7 FHIR R4 BUNDLE',
    fhirInvalidBanner: 'SCHEMA / INTEGRITY VIOLATIONS DETECTED',
    appliedFixesTitle: 'Auto-Repair Audit Trail',
  },
  vi: {
    appName: 'MedCore EHR',
    appSubtitle: 'Trạm Bệnh Án Điện Tử & Liên Thông FHIR R4',
    syntheticNotice: 'Dữ Liệu Lâm Sàng Mô Phỏng — Không Chứa PHI Thật',
    hipaaBadge: 'Chuẩn Bảo Mật HIPAA',
    fhirBadge: 'HL7 FHIR R4',
    nightShift: 'Ca Trực Đêm',
    dayShift: 'Lâm Sàng Sáng',
    printRx: 'Đơn Thuốc A4',
    exportCsv: 'Xuất CSV Lab',
    tabWard: 'Danh Sách Khoa',
    tabChart: 'Monitor & Bệnh Án',
    tabCpoe: 'Kê Đơn & FHIR',
    wardQueueTitle: 'Hàng Đợi Bệnh Nhân Nội Trú',
    searchPatients: 'Tìm tên, mã hồ sơ, giường...',
    filterAll: 'Tất Cả',
    filterCritical: 'Nguy Kịch',
    filterUrgent: 'Khẩn Cấp',
    filterStable: 'Ổn Định',
    sortedByNews2: 'Sắp xếp theo phân tầng NEWS2 (Nguy kịch -> Ổn định)',
    nkda: 'Chưa ghi nhận dị ứng thuốc (NKDA)',
    allergiesLabel: 'Dị ứng',
    mrn: 'Mã BN',
    dob: 'Ngày sinh',
    age: 'Tuổi',
    weight: 'Cân nặng',
    attending: 'BS Điều trị',
    codeStatus: 'Cấp cứu',
    renalCrCl: 'Độ lọc cầu thận CrCl',
    serumCr: 'Creatinin',
    monitorTitle: 'Máy Theo Dõi Dấu Hiệu Sinh Tồn Thời Gian Thực',
    leadII: 'ĐIỆN TÂM ĐỒ CHUYỂN ĐẠO II (25 mm/s)',
    spo2Pleth: 'SÓNG MẠCH SpO2 (PPG)',
    capnographyEtco2: 'THÁN ĐỒ CAPNOGRAPHY EtCO2 (mmHg)',
    liveStream: 'TÍN HIỆU TRỰC TIẾP',
    paused: 'ĐÃ TẠM DỪNG',
    pause: 'Tạm dừng',
    resume: 'Tiếp tục',
    rhythmPreset: 'Chế Độ Nhịp Tim',
    rhythmNormalSinus: 'Nhịp Xoang Bình Thường',
    rhythmSinusTach: 'Nhịp Nhanh Xoang',
    rhythmAfib: 'Rung Nhĩ (AFib)',
    rhythmStemi: 'Cảnh Báo ST Chênh Lên',
    simulateVitals: 'Mô Phỏng Sinh Hiệu',
    hideSimulator: 'Ẩn Mô Phỏng',
    resetVitals: 'Khôi Phục Hồ Sơ',
    stemiBanner: 'CẢNH BÁO ECG KHẨN: PHÁT HIỆN ST CHÊNH LÊN — KÍCH HOẠT QUY TRÌNH CAN THIỆP MẠCH VÀNH',
    alarmThresholdsTitle: 'Ngưỡng Cảnh Báo',
    alarmHrHigh: 'Mạch Cao',
    alarmSpo2Low: 'SpO2 Thấp',
    alarmEtco2High: 'EtCO2 Cao',
    alarmActivePrefix: 'CẢNH BÁO MONITOR',
    alarmSilence: 'Xác Nhận',
    alarmSilenced: 'Đã Xác Nhận',
    paramEtco2: 'EtCO2',
    news2Title: 'Đánh Giá Cảnh Báo Sớm RCP NEWS2',
    news2Protocol: 'Phác Đồ Xử Trí',
    monitoringFreq: 'Tần Suất Theo Dõi',
    singleRedFlag: 'Điểm Đỏ Đơn Chỉ Số (3 điểm)',
    paramRr: 'Nhịp thở',
    paramSpo2: 'SpO2',
    paramO2: 'Liệu pháp O2',
    paramSbp: 'Huyết áp TT',
    paramHr: 'Mạch',
    paramAcvpu: 'Tri giác',
    paramTemp: 'Nhiệt độ',
    roomAir: 'Khí trời',
    suppO2: 'Thở Oxy',
    scale1: 'Thang 1',
    scale2Copd: 'Thang 2 (COPD)',
    soapTitle: 'Ghi Chép Diễn Tiến Lâm Sàng SOAP',
    subjective: 'Cơ năng (S)',
    objective: 'Thực thể (O)',
    assessment: 'Chẩn đoán & Đánh giá (A)',
    plan: 'Kế hoạch điều trị (P)',
    editSoap: 'Sửa Ghi Chép',
    saveSoap: 'Lưu Hồ Sơ',
    cancel: 'Hủy',
    labTrendsTitle: 'Diễn Tiến Xét Nghiệm Cận Lâm Sàng',
    refRange: 'Tham chiếu',
    cpoeTab: 'Kê Đơn & Cảnh Báo',
    fhirTab: 'HL7 FHIR R4',
    activeMedsTitle: 'Y Lệnh Thuốc Đang Dùng',
    noActiveMeds: 'Chưa có y lệnh thuốc nội trú đang hoạt động.',
    discontinue: 'Ngưng',
    newOrderTitle: 'Kê Đơn Thuốc Mới (CPOE)',
    quickTestTitle: 'Kiểm Thử Nhanh Cảnh Báo An Toàn (1-Click)',
    selectDrug: 'Danh Mục Thuốc Bệnh Viện (RxNorm)',
    singleDoseMg: 'Liều mỗi lần (mg)',
    dosesPerDay: 'Số lần / Ngày',
    weightCalcTitle: 'Dược Động Học Theo Cân Nặng & Chức Năng Thận',
    dailyTotal: 'Tổng liều/ngày',
    signOrder: 'Ký & Phát Hành Y Lệnh',
    safetyClear: 'An Toàn — Không Phát Hiện Tương Tác Hoặc Chống Chỉ Định',
    safetyBlocking: 'CẢNH BÁO CHẶN KÊ ĐƠN — CHỐNG CHỈ ĐỊNH / NGUY CƠ CAO',
    safetyCaution: 'Cảnh Báo Thận Trọng — Kiểm Tra Trước Khi Ký',
    allergyAlertTitle: 'Cảnh Báo Dị Ứng & Phản Ứng Chéo',
    ddiAlertTitle: 'Cảnh Báo Tương Tác Thuốc - Thuốc',
    renalAlertTitle: 'Hiệu Chỉnh Liều Suy Thận (Cockcroft-Gault)',
    mechanism: 'Cơ chế dược lý',
    recommendation: 'Khuyến nghị lâm sàng',
    saferAlternative: 'Phương án thay thế an toàn',
    cdsModalTitle: 'Hệ Thống Hỗ Trợ Quyết Định Lâm Sàng — Cảnh Báo Chặn Kê Đơn',
    cdsModalSubtitle:
      'Phát hiện nguy cơ mức độ Nghiêm Trọng / Chống Chỉ Định đối với bệnh nhân này. Vui lòng rà soát bằng chứng lâm sàng.',
    overrideReasonLabel: 'Lý Do Ngoại Lệ Lâm Sàng (Bắt Buộc)',
    overridePlaceholder:
      'Nhập lý do chuyên môn (VD: Đã hội chẩn Tim mạch, theo dõi monitor liên tục & xét nghiệm INR)...',
    cancelOrderRecommended: 'Hủy Y Lệnh (Khuyến Nghị)',
    overrideAndSign: 'Ghi Nhận Ngoại Lệ & Ký',
    orderSignedToast: 'Đã ký y lệnh và cập nhật đồng bộ vào gói HL7 FHIR R4.',
    switchToSafeAlternative: 'Chuyển Sang Thuốc Thay Thế An Toàn',
    autoSubstituteCardTitle: 'Tự Động Thay Thế Lâm Sàng An Toàn (1-Click)',
    autoSubstituteVerified: 'Đã kiểm duyệt an toàn: không tương tác, không dị ứng & phù hợp CrCl',
    autoSubstituteToast: 'Đã chuyển sang thuốc RxNorm an toàn và kiểm duyệt lại toàn bộ.',
    admitPatientBtn: 'Nhập Viện Mới',
    admissionModalTitle: 'Trình Nhập Viện Nội Trú Mới',
    admissionModalSubtitle:
      'Nhập thông tin bệnh nhân, creatinin huyết thanh, tiền sử dị ứng & sinh hiệu ban đầu để tính NEWS2, CrCl và khởi tạo HL7 FHIR R4 Bundle.',
    admissionSubmitBtn: 'Nhập Viện & Khởi Tạo FHIR R4 Bundle',
    admissionLivePreview: 'Xem Trước Phân Tầng NEWS2 & Chức Năng Thận',
    admissionSuccessToast: 'Đã nhập viện nội trú vào hàng đợi khoa & tạo HL7 FHIR R4 Bundle hợp lệ.',
    inspectFhirBtn: 'Xem FHIR R4',
    fhirInspectorTitle: 'Trình Kiểm Tra Gói Dữ Liệu HL7 FHIR R4',
    fhirValidLabel: 'Hợp Lệ Chuẩn R4',
    fhirCopy: 'Sao Chép JSON',
    fhirCopied: 'Đã Chép',
    fhirDownload: 'Tải .fhir.json',
    fhirAll: 'Toàn Bộ Bundle',
    rxPreviewTitle: 'Xem Trước Đơn Thuốc Điện Tử Chuẩn A4',
    rxPrintNow: 'In / Lưu PDF A4',
    rxClose: 'Đóng',
    rxHeaderOrg: 'TRUNG TÂM Y KHOA DOANH NGHIỆP MEDCORE',
    rxHeaderDept: 'Khoa Hồi Sức Tích Cực, Tim Mạch & Dược Lâm Sàng',
    rxDocumentTitle: 'ĐƠN THUỐC ĐIỆN TỬ & TÓM TẮT Y LỆNH LÂM SÀNG',
    rxSignatureLabel: 'Xác Thực & Ký Số Lâm Sàng Bởi',
    sepsisTitle: 'Cảnh Báo Sớm Nhiễm Khuẩn Huyết Sepsis-3 & Gói Giờ Đầu (Hour-1)',
    sepsisSubtitle: 'Tính toán qSOFA (0-3), SOFA 6 cơ quan (0-24) & Theo dõi phác đồ SSC Hour-1',
    sepsisAlertBadge: 'CẢNH BÁO SEPSIS-3',
    septicShockBadge: 'CẢNH BÁO SỐC NHIỄM KHUẨN',
    sepsisClearBadge: 'SEPSIS-3 ỔN ĐỊNH',
    hour1BundleTitle: 'Gói Can Thiệp Giờ Đầu Surviving Sepsis (Hour-1 Bundle)',
    hour1Compliance: 'Tuân Thủ Hour-1',
    sepsisResetBtn: 'Khôi Phục Gốc',
    lab72hTitle: 'Diễn Tiến 4 Chỉ Số Sinh Hóa ICU Trong 72 Giờ',
    lab72hSubtitle: 'Biểu đồ SVG 72h với dải tham chiếu chuẩn, vùng nguy kịch & vận tốc biến thiên',
    normalBandLabel: 'Dải Tham Chiếu Chuẩn',
    criticalZoneLabel: 'Vùng Nguy Kịch Cao',
    hoverInspectHint: 'Di chuột hoặc chạm vào từng điểm để xem chi tiết',
    fhirValidatorBtn: 'Kiểm Định FHIR',
    fhirValidatorTitle: 'Trình Kiểm Định & Tự Động Sửa Lỗi HL7 FHIR R4 Bundle',
    fhirValidatorSubtitle: 'Kiểm tra cấu trúc FHIRPath, mã LOINC/RxNorm & toàn vẹn tham chiếu thời gian thực',
    loadValidPreset: 'Nạp Bundle Hợp Lệ',
    loadInvalidPreset: 'Nạp Bundle Lỗi (5 Lỗi)',
    autoRepairBtn: 'Tự Động Sửa Lỗi FHIR Bundle (1-Click)',
    fhirDiagnosticsTitle: 'Chẩn Đoán Lỗi FHIRPath',
    fhirValidBanner: 'HỢP LỆ 100% CHUẨN HL7 FHIR R4',
    fhirInvalidBanner: 'PHÁT HIỆN VI PHẠM SCHEMA / THAM CHIẾU',
    appliedFixesTitle: 'Nhật Ký Sửa Lỗi Tự Động',
  },
};
