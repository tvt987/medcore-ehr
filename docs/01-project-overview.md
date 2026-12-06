# 01. Tổng Quan Dự Án / Project Overview — MedCore Clinical EHR

> **Synthetic Cohort & Zero-PHI Notice / Thông báo dữ liệu giả lập Zero-PHI:** Toàn bộ hồ sơ bệnh nhân nội trú, sinh hiệu, xét nghiệm 72 giờ, kịch bản ngưng tim và đơn thuốc trong MedCore Clinical EHR đều là dữ liệu mô phỏng lâm sàng 100%, không chứa bất kỳ thông tin y tế cá nhân thật (PHI) nào.

---

## 1. Bài Toán Thực Tế Trong Y Tế Cấp Cứu / Real-World Clinical Domain Problem

### Tiếng Việt
Các hệ thống Hồ sơ Bệnh án Điện tử (EHR) truyền thống tại bệnh viện tuyến cuối thường đối mặt với 4 điểm nghẽn chí mạng trong khoa Hồi sức Tim mạch (Cardiac ICU):
1. **Quá tải cảnh báo & đứt gãy trực quan huyết động (Alert Fatigue & Hemodynamic Blindness):** Bác sĩ phải liên tục đối chiếu giữa màn hình điện tim 2D, chỉ số áp lực động mạch trung bình (MAP), thang điểm cảnh báo sớm và danh sách thuốc mà không có mô hình sinh lý 3D đồng bộ theo từng nhịp tim.
2. **Rủi ro sai sót y lệnh thuốc (CPOE Medication Errors):** Trong trạng thái cấp cứu, kê đơn chồng chéo các cặp thuốc tương tác nguy hiểm (như **Sildenafil + Nitroglycerin** gây tụt huyết áp không hồi phục, **Warfarin + Aspirin** gây xuất huyết, hoặc **Metformin** trên bệnh nhân suy thận mạn có `CrCl < 30 mL/min` gây toan lactic tử vong) là nguyên nhân hàng đầu gây biến cố bất lợi do thuốc (ADE).
3. **Độ trễ đào tạo & phối hợp xử lý Code-Blue ACLS:** Huấn luyện phản xạ sốc điện hai pha `200J`, tiêm tĩnh mạch thuốc cấp cứu ACLS và điều phối ê-kíp bác sĩ - điều dưỡng thường bị giới hạn bởi thiết bị mô phỏng phần cứng đắt đỏ.
4. **Phân mảnh liên thông chuẩn HL7 FHIR R4:** Dữ liệu lâm sàng rời rạc, thiếu kiểm định cấu trúc `FHIRPath` cùng bộ mã chuẩn quốc tế (`LOINC`, `RxNorm`, `SNOMED-CT`, `UCUM`) khiến việc tích hợp giữa các phân hệ bệnh viện dễ lỗi schema.

### English
Hospital Electronic Health Record (EHR) workstations in Cardiac Intensive Care Units face four high-stakes operational challenges:
1. **Fragmented Hemodynamic Telemetry:** Clinicians must mentally correlate 2D ECG traces, Mean Arterial Pressure (MAP), early-warning scores, and active medication orders without a phase-locked 3D physiological twin.
2. **Preventable Adverse Drug Events (ADEs):** Under high-acuity time pressure, ordering contraindicated drug pairs (such as **Sildenafil + Nitroglycerin**, **Warfarin + Aspirin**, or **Metformin** at Cockcroft-Gault `CrCl < 30 mL/min`) or overlooking beta-lactam cross-reactivity poses life-threatening risk.
3. **High-Cost ACLS Code-Blue Simulation:** Interactive training for `200J` biphasic defibrillation, ROSC hemodynamic stabilization, and IV resuscitation pharmacology typically requires specialized simulation hardware.
4. **HL7 FHIR R4 Interoperability Drift:** Unvalidated payloads missing canonical `LOINC`, `RxNorm`, `SNOMED-CT`, or `UCUM` codings break downstream hospital exchange pipelines.

---

## 2. Mục Tiêu Hệ Thống & Kiến Trúc Toàn Diện / System Goals

**MedCore Clinical EHR** (`medcore-ehr`, workstation shell v4.2 / monorepo v4.0.0) được thiết kế như một trạm làm việc lâm sàng doanh nghiệp hoàn chỉnh gồm cả **Frontend React 19 + Three.js WebGL2** và **Backend Python 3.12 FastAPI HL7 FHIR R4**, hướng tới 4 mục tiêu cốt lõi:

- **Trực quan hóa Sinh lý Tim mạch 3D thời gian thực:** Đồng bộ hóa chính xác đến từng mili-giây giữa cơ học co bóp tâm nhĩ/tâm thất 3D, sóng khử cực `SA -> AV -> Bundle of His -> Purkinje`, tưới máu mạch vành `LAD/LCx/RCA` và dải điện tâm đồ Lead-II.
- **Tái hiện Phòng Mổ Tim Sống Động (Wave 18 Living World):** Tích hợp ê-kíp lâm sàng 3D hoạt động theo kịch bản chuẩn y khoa giúp người xem hiểu ngay quy trình phối hợp từ khám nhịp xoang, quét CT 3D, báo động loạn nhịp đến ký xác nhận ROSC trên hồ sơ EHR.
- **Bảo vệ An toàn Y lệnh Đa tầng & Liên thông FHIR R4:** Chặn cứng (Hard-Stop) mọi y lệnh nguy hiểm qua động cơ CPOE 31 thuốc chuẩn `RxNorm` + 14 luật tương tác hai chiều, tự động đề xuất thuốc thay thế an toàn 1 chạm, và đồng nhất thuật toán tuyệt đối giữa TypeScript Frontend và Python FastAPI Backend qua bộ `tests/golden_vectors.json`.
- **Hiệu năng 60 FPS Bền vững & Bảo mật Zero-PHI:** Vận hành mượt mà cả trên GPU phần cứng lẫn môi trường đồ họa phần mềm SwiftShader với `0 PointLights`, `WebGL2 fenceSync`, Strict OWASP CSP và kiểm toán HIPAA Zero-PHI.

---

## 3. Năng Lực Cốt Lõi / Flagship Capabilities

| Phân hệ / Module | Mã nguồn thực tế / Codebase Artifact | Năng lực kỹ thuật nổi bật / Verified Capabilities |
| :--- | :--- | :--- |
| **3D Surgical Cardiology Theater** | `src/components/CardiacTwin3D.tsx`, `src/components/cardiacHeartGeometry.ts`, `src/graphics/cardiacShaders.ts` | Mô hình tim giải phẫu PBR + 5 shader GLSL tùy biến, cắt lớp `X-Ray Cutaway`, 4 điểm giải phẫu `SNOMED-CT` raycast 3D, ánh sáng Dual PMREM (`Obsidian Lab` / `Daylight OR`), âm thanh ICU WebAudio 9-node. |
| **Living World Care Team 3D** | `src/graphics/livingCardiacCareActors.ts`, `src/engines/clinicalActivityDirector.ts` | Ê-kíp Bác sĩ Tim mạch & Điều dưỡng ICU 3D điều phối theo 4 pha 10 giây (`Ward Rounds`, `3D CT Scan`, `Arrhythmia Alert`, `Sinus Restored`) cùng bàn điều khiển sinh hiệu, tablet EHR và cánh tay robot CT. |
| **200J Biphasic Defib & ACLS PK** | `src/engines/cardiacCodeBlueEngine.ts` | 5 nhịp lâm sàng (`NSR`, `V_FIB`, `V_TACH`, `BRADYCARDIA`, `SEPTIC_SHOCK`), máy trạng thái tụ điện 200J (`STANDBY -> CHARGING -> READY_200J -> SHOCK_DELIVERED`), đường cong hồi phục ROSC 4.5s & 4 thuốc IV ACLS. |
| **CPOE Medication Safety Guard** | `src/engines/drugInteractionEngine.ts`, `src/components/CpoeAndFhirPanel.tsx` | Danh mục 31 thuốc chuẩn `RxNorm`, 14 luật tương tác DDI hai chiều, kiểm tra dị ứng chéo (`Penicillin -> Cephalosporins`, `NSAID`), tính `Cockcroft-Gault CrCl` & đề xuất thay thế an toàn 1 chạm. |
| **RCP NEWS2 & Ward Triage** | `src/engines/triageNews2Engine.ts`, `src/components/WardQueueSidebar.tsx` | Thang điểm Royal College of Physicians NEWS2 (`0-20`), hỗ trợ `SpO2 Scale 1` và `Scale 2` (COPD tăng CO2), tự động phát hiện cảnh báo đỏ đơn thông số (score 3) và sắp xếp bệnh nhân theo mức độ nặng. |
| **Sepsis-3 & 72h ICU Labs** | `src/engines/sepsisBundleEngine.ts`, `src/engines/labTrendsEngine.ts` | Tính `qSOFA (0-3)`, `SOFA 6 cơ quan (0-24)`, ước tính tỷ lệ tử vong, bù dịch tinh thể `30 mL/kg`, danh sách kiểm 5 bước Surviving Sepsis Hour-1 Bundle & biểu đồ SVG 72h (`Lactate`, `WBC`, `Creatinine`, `hs-Troponin I`). |
| **3-Ch Telemetry & Admission / e-Rx** | `src/engines/waveformEngine.ts`, `src/engines/admissionEngine.ts`, `src/components/ERxPrintModal.tsx` | Dao động ký HiDPI 3 kênh (`Lead-II ECG`, `SpO2 PPG`, `EtCO2`), thuật toán AFib bất quy tắc tra cứu `O(log N)`, quy trình nhập viện tự sinh FHIR Bundle và đơn thuốc A4 chuẩn in ấn. |
| **HL7 FHIR R4 & FastAPI Backend** | `src/engines/fhirExportEngine.ts`, `src/engines/fhirValidatorEngine.ts`, `backend/medcore_api/main.py` | Xuất FHIR R4 `collection` Bundle (`Patient`, `Encounter`, `Observation`, `AllergyIntolerance`, `MedicationRequest`), kiểm định `FHIRPath` nghiêm ngặt + tự sửa 1 chạm, API FastAPI đầy đủ `/api/v1/*` và `/fhir/*`. |

---

## 4. Tác Nhân Sống Động 3D (Wave 18 Living World Actors)

Thay vì một mô hình tim đơn lẻ đứng yên, sân khấu 3D MedCore tái hiện một phòng mổ tim mạch hoạt động liên tục với 5 nhóm thực thể đồng bộ theo trạng thái lâm sàng:

1. **Attending Cardiologist (Bác sĩ Tim mạch điều trị — bên trái sân khấu):** Mặc áo blouse trắng tách vạt trên nền bộ scrubs xanh teal, ống nghe tim mạch 3D vắt qua vai, thẻ tên phát sáng, tay trong cầm **bút định vị laser chẩn đoán** khóa trực tiếp vào động mạch vành `LAD` khi quét CT, tay ngoài thao tác trên bàn điều khiển sinh hiệu.
2. **ICU Specialist Nurse (Điều dưỡng Hồi sức ICU — bên phải sân khấu):** Mặc scrubs ICU cổ chữ V, tay cầm **máy tính bảng EHR phát sáng** hiển thị sóng điện tim động và trạng thái nhịp theo từng pha, phối hợp nghiêng người kiểm tra vòng quét CT và ghi nhận thông số.
3. **Illuminated Glass Vitals Console & Articulated Overhead Robotic Arm:** Bệ điều khiển kính có đèn hiệu trạng thái chuyển màu theo pha (`Cyan` -> `Electric Scan` -> `Amber Alert` -> `Emerald Sign-Off`) kết hợp cánh tay robot định vị màn hình CT phía trên, vẽ lại `CanvasTexture` chỉ khi đổi pha để đạt `0 GC` trong vòng lặp `rAF`.
4. **Volumetric 3D CT Scan Halo & Orbiting 3D ECG Pulse Beam:** Vòng tia quét CT 3D với 4 đầu phát laser xoay quét dọc theo trục quả tim (`y: -1.05 .. +1.55`), đồng hành cùng đường ống sóng ECG 3D bao quanh quả tim và hạt xung sáng di chuyển theo chu kỳ tim.
5. **Emerald Sinus Stabilization Halo:** Vòng hào quang xác nhận màu xanh ngọc lan tỏa ở pha `04 Sinus Restored` khi nhịp xoang và huyết động đã hồi phục ổn định (ROSC).

---

## 5. Nhóm Bệnh Nhân Nội Trú Giả Lập / Synthetic Ward Cohort (Zero-PHI)

| Bệnh nhân / Patient | MRN | Khoa / Giường | Chẩn đoán chính / Primary Diagnosis | Kịch bản kiểm chứng nổi bật / Demonstrated Scenario |
| :--- | :--- | :--- | :--- | :--- |
| **Elena Vance** | `MC-88421` | Cardiac ICU / `ICU-04` | Acute Anterior STEMI + Cardiogenic Hypotension + CKD Stage 4 | `NEWS2` nguy cơ cao, điện tim ST chênh lên, dị ứng `Penicillin` & cản quang, `CrCl < 30 mL/min` chặn `Metformin`, chặn DDI `Sildenafil + Nitroglycerin`. |
| **Marcus Chen** | `MC-77310` | Step-Down / `SD-12` | Atrial Fibrillation RVR + Acute Decompensated HFpEF | Rung nhĩ đáp ứng thất nhanh (`AFib`), kiểm thử DDI xuất huyết `Warfarin + Aspirin`, tăng Kali máu `Spironolactone`, tiêu cơ vân `Clarithromycin + Simvastatin`. |
| **Nguyen Minh Tuan** | `MC-64018` | Pulm ICU / `ICU-09` | Acute Exacerbation of COPD (Hypercapnic Failure) | Minh họa thang đo `SpO2 Scale 2` (mục tiêu `88-92%`), kiểm thử DDI `Iohexol IV Contrast + Metformin` & dị ứng chéo `Penicillin -> Cephalexin`. |
| **Sofia Lindqvist** | `MC-59102` | Med Ward / `MW-21` | Right Lower Lobe Community-Acquired Pneumonia | Cảnh báo đỏ đơn thông số (`Low-Medium`), kiểm thử dị ứng `NSAID` với `Aspirin`, DDI `Clopidogrel + Omeprazole` & phương án thay thế `Acetaminophen`. |
| **David Okafor** | `MC-41209` | Telemetry / `TM-05` | Post-Catheter Ablation Telemetry Observation | Bệnh nhân ổn định (`NEWS2` thấp), nhịp xoang chuẩn đối chứng trong danh sách phân loại khoa. |

---

## 6. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật / Business & Engineering ROI

- **Giảm thiểu sai sót y lệnh ngay tại điểm kê đơn (Point-of-Care Safety):** Cơ chế chặn cứng CPOE kèm nút thay thế an toàn đã qua tái kiểm định (`SafeSubstituteRecommendation`) rút ngắn thao tác xử lý cảnh báo từ nhiều bước tra cứu thủ công xuống còn **1 cú nhấp chuột**, hạn chế tối đa tình trạng bác sĩ bỏ qua cảnh báo do mệt mỏi.
- **Chuẩn hóa liên thông y tế không rủi ro lệch logic (Zero FE/BE Drift):** Bộ dữ liệu chuẩn `tests/golden_vectors.json` khóa chặt sự đồng nhất toán học giữa trình duyệt (TypeScript) và máy chủ API (Python FastAPI) cho NEWS2, Cockcroft-Gault, CPOE và HL7 FHIR R4, loại bỏ rủi ro sai lệch kết quả lâm sàng giữa UI và backend.
- **Tối ưu chi phí triển khai & vận hành đào tạo:** Chạy trực tiếp trên trình duyệt tiêu chuẩn với kiến trúc `Docker Compose` 4 dịch vụ (`Nginx`, `FastAPI`, `PostgreSQL 16`, `Redis 7`) và chế độ tự thích ứng phần cứng `high-gpu` / `balanced-swiftshader`, không yêu cầu máy trạm GPU chuyên dụng hay giấy phép phần mềm đồ họa độc quyền.
