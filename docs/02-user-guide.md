# 02. Hướng Dẫn Sử Dụng / Interactive User Guide — MedCore Clinical EHR

Hướng dẫn từng bước cách vận hành toàn bộ **MedCore Clinical EHR Workstation**: từ điều phối ê-kíp tim mạch 3D sống động, kiểm tra giải phẫu & cắt lớp X-Ray, diễn tập cấp cứu ngưng tim sốc điện hai pha `200J` đến bảo vệ an toàn kê đơn CPOE và kiểm định chuẩn liên thông **HL7 FHIR R4**.

---

## 1. Bố Cục Trạm Làm Việc 3 Cột / 3-Column Workstation Shell

Trên màn hình Desktop (`>= 1280px`), giao diện được tổ chức theo cấu trúc 3 vùng không chồng lấn:
- **Cột trái (`52px` Ward Acuity Rail):** Thanh danh sách bệnh nhân nội trú sắp xếp tự động theo điểm **RCP NEWS2** giảm dần (bệnh nhân nặng nhất luôn ở trên cùng). Nhấp để mở rộng ngăn kéo danh sách khoa đầy đủ hoặc chuyển nhanh giữa 5 bệnh nhân nội trú.
- **Cột giữa (`>= 62%` 3D Surgical Cardiology Theater + Deep EHR Workbench):** Sân khấu tim đập 3D WebGL2 tích hợp ê-kíp bác sĩ - điều dưỡng, thanh kịch bản Living World và bảng điều khiển ACLS. Cuộn xuống bên dưới để kích hoạt tự động (hoặc nhấn nút mở rộng) cụm **Dao động ký 3 kênh, Sepsis-3, Xét nghiệm 72h & Hồ sơ SOAP**.
- **Cột phải (`368px` CPOE & HL7 FHIR R4 Portal):** Hai tab chuyển đổi tức thì giữa **CPOE Safety Guard** (kê đơn & kiểm tra tương tác thuốc) và **HL7 FHIR R4 Inspector** (xem, xác thực, xuất JSON/CSV).

Trên thiết bị di động/tablet (`< 1280px`), thanh chuyển đổi 3 tab ngay dưới tiêu đề (`Ward / Khoa`, `3D & ECG / Tim 3D`, `CPOE`) cho phép chuyển vùng mượt mà với `0px` tràn ngang.

---

## 2. Thanh Công Cụ Đỉnh / Top Workstation Command Header

Từ trái sang phải trên thanh tiêu đề cố định (`48px`):
1. **Nhận diện hệ thống:** Logo MedCore Clinical EHR, nhãn chuẩn `HL7 FHIR R4` và huy hiệu bảo mật `HIPAA Zero-PHI`.
2. **Admit Patient (Tiếp nhận bệnh nhân mới):** Mở trình hướng dẫn nhập viện gồm nhân khẩu học, cân nặng, Creatinine huyết thanh, tiền sử dị ứng (`Penicillin`, `NSAID`, `Sulfa`, `Iodinated Contrast`) và sinh hiệu ban đầu. Khi hoàn tất, hệ thống tự động tính `NEWS2`, `Cockcroft-Gault CrCl`, chèn bệnh nhân vào đầu danh sách khoa theo độ nặng và xuất ngay gói `HL7 FHIR R4 Bundle`.
3. **FHIR Validator (Kiểm định FHIR R4):** Mở công cụ kiểm tra cấu trúc JSON `FHIRPath` nghiêm ngặt cùng nút **1-Click Auto-Repair** tự sửa mã `LOINC`/`RxNorm` và tham chiếu bị đứt.
4. **Print e-Rx (In đơn thuốc điện tử):** Mở bản xem trước đơn thuốc chuẩn A4 với đầy đủ mã `RxNorm`, liều dùng và thông tin bác sĩ điều trị.
5. **Docs & Tech (Tài Liệu Dự Án):** Mở trình đọc tài liệu kỹ thuật tích hợp 4 phần ngay trong ứng dụng (tự động tạm dừng WebGL nền qua sự kiện `tvt:pause-bg-webgl` để tiết kiệm 100% tài nguyên GPU khi đọc).
6. **EN / VI:** Chuyển đổi tức thì toàn bộ giao diện song ngữ Tiếng Anh / Tiếng Việt (hoặc bấm phím `L`).
7. **`?` (Studio Shortcuts):** Bật/tắt bảng tra cứu phím tắt nhanh ở góc dưới phải.
8. **Chế độ ánh sáng (Sun / Moon):** Chuyển đổi giữa **Obsidian Lab** (phòng tối tim mạch can thiệp) và **Daylight OR** (phòng mổ ánh sáng trắng vô trùng), đồng bộ ngay bộ môi trường phản chiếu PMREM 3D.

---

## 3. Điều Khiển Ê-Kíp Tim Mạch 3D Sống Động / Living World Care Team Choreography

Ngay góc dưới bên phải sân khấu 3D là thanh kịch bản **CARE TEAM / Ê-KÍP TIM MẠCH** (`clinical-activity-director-bar`) điều khiển trực tiếp **Attending Cardiologist** (Bác sĩ Tim mạch) và **ICU Specialist Nurse** (Điều dưỡng ICU) qua 4 pha chu kỳ 10 giây:

| Bước | Nút kịch bản (EN / VI) | Nhịp tim đồng bộ | Hoạt động 3D trực quan trên sân khấu |
| :--- | :--- | :--- | :--- |
| **01** | `01 Ward Rounds` / `Bác Sĩ Khám Nhịp` | `NSR` (72 BPM) | Bác sĩ và điều dưỡng quan sát nhịp xoang nền `72 BPM`, tay bác sĩ thao tác bàn sinh hiệu kính phát sáng màu `Cyan`, tablet điều dưỡng hiển thị `WARD ROUNDS · NSR 72`. |
| **02** | `02 3D CT Scan` / `Quét Chụp 3D CT` | `NSR` (72 BPM) | Vòng laser CT 3D thể tích quét dọc toàn bộ quả tim đang đập; bác sĩ nâng bút chẩn đoán chiếu tia laser khóa trực tiếp lên động mạch vành `LAD`; cánh tay robot phía trên xoay góc cảm biến; màn hình chuyển sang lát cắt `3D CT ANGIO · LAD`. |
| **03** | `03 Arrhythmia Alert` / `Xử Lý Loạn Nhịp` | `V_TACH` (188 BPM) | Đèn báo động màu hổ phách (`Amber`) trên bệ điều khiển và vòng ECG 3D nhấp nháy tốc độ cao; cả bác sĩ lẫn điều dưỡng cùng nghiêng người về phía trước thực thi phác đồ ổn định loạn nhịp (`ALERT · V-TACH 188`). |
| **04** | `04 Sinus Restored` / `Ổn Định Nhịp Xoang` | `NSR` (72 BPM) | Hai vòng hồi phục màu xanh ngọc (`Emerald`) lan tỏa quanh quả tim; bác sĩ gật đầu xác nhận và ký lưu hồ sơ ROSC trên bàn điều khiển (`SINUS 72 · ROSC OK`). |

- Nhấn nút **`01`..`04`** bất kỳ để nhảy thẳng tới pha tương ứng (chế độ tự xoay vòng sẽ tạm tắt để bạn quan sát kỹ pha vừa chọn).
- Nhấn nút **`Auto / Tự động`** để bật hoặc tắt chế độ tự động luân chuyển liên tục qua 4 pha mỗi `10.0` giây.

---

## 4. Tương Tác Góc Nhìn 3D, Cắt Lớp X-Ray & Giải Phẫu / 3D Stage Controls

### Điều khiển Camera & Ánh sáng
- **Xoay quỹ đạo 360 độ:** Nhấn giữ và kéo chuột (hoặc vuốt cảm ứng) trực tiếp trên sân khấu 3D; camera dùng bộ giảm chấn hàm mũ nên chuyển động rất mượt trên cả màn hình `60Hz` và `120Hz`.
- **Thu phóng an toàn không cướp cuộn trang:** Giữ phím `Ctrl` (hoặc `Meta`/`Alt`) kết hợp lăn chuột để zoom, hoặc bấm hai nút **`-` / `+`** trên thanh công cụ sân khấu 3D. Cuộn chuột thông thường luôn cuộn trang mượt mà 100%.
- **Đặt lại góc nhìn:** Bấm nút biểu tượng xoay tròn (`Reset 3D camera`) hoặc nhấn phím **`R`**.
- **Đổi ánh sáng phòng mổ:** Nhấn **`Light Mode: Daylight OR`** / **`Dark Mode: Obsidian Lab`** để kiểm tra chất liệu mô cơ tim dưới hai cấu hình ánh sáng IBL khác nhau.
- **Tạm dừng / Chạy tiếp mô phỏng:** Nhấn nút Pause/Play hoặc phím **`Space`**.
- **Âm thanh ICU (WebAudio Foley):** Mặc định tắt (`Muted`) để tuân thủ chuẩn trải nghiệm trình duyệt; nhấn **`Muted / Âm Tắt`** để mở khóa tiếng bíp QRS đồng bộ nhịp tim, còi báo động Code-Blue và âm thanh nạp tụ / phóng điện máy sốc `200J`.

### Cắt Lớp X-Ray & Kiểm Tra Giải Phẫu SNOMED-CT
1. Nhấn **`X-Ray Cutaway / Cắt lớp X-Ray`** để cắt mặt phẳng chéo thành trước tâm thất bằng shader GLSL (`discard` + viền lát cắt giải phẫu), làm nổi bật hệ thống dẫn truyền điện `SA Node -> AV Node -> Bundle of His -> Purkinje Fibers` bên trong buồng tim.
2. Nhấp trực tiếp lên các vùng giải phẫu trên mô hình 3D (hoặc chọn 1 trong 4 nút mục tiêu góc trên phải: **`LV Chamber`**, **`Aortic Arch`**, **`SA-AV Node`**, **`LAD Artery`**). Camera tự động xoay mượt vào vị trí giải phẫu, kích hoạt vòng tiêu điểm sáng trên shader cơ tim và mở thẻ thông số trực tiếp kèm mã `SNOMED-CT` (`EF%`, `BP`, `CO`, `MAP`, `NEWS2`, tỷ lệ tưới máu vành).

---

## 5. Diễn Tập Cấp Cứu Code-Blue: Sốc Điện Hai Pha 200J & Thuốc ACLS

Ngay bên dưới vùng hiển thị 3D là bảng điều khiển **ACLS Rhythm, Biphasic Defibrillator & IV Pharmacology**:

### Quy trình 1: Cấp cứu Rung thất (V-Fib) bằng Sốc điện hai pha 200J thủ công
1. Nhấn **`Trigger V-Fib / Kích hoạt Rung thất`** (hoặc **`V-Tach 188`**). Ngay lập tức:
   - Quả tim chuyển sang rung bề mặt hỗn loạn, tưới máu mạch vành tụt xuống mức thiếu oxy (`0.1`), cung lượng tim về `0.0 L/min`, `BP 0/0`, `NEWS2` báo động đỏ.
   - Dải `Lead-II ECG` góc dưới trái chuyển màu đỏ hồng (`#FB7185`) vẽ sóng rung thất hỗn loạn.
2. Nhấn **`Charge 200J / Nạp 200J`**: Hai bản cực titan **Sternum & Apex** trượt vào hai bên quả tim, thanh nạp tụ tăng mượt từ `0J` đến `200J` trong `1.6` giây (có tiếng rít tăng tần số nếu bật Foley).
3. Khi đạt `READY_200J`, nhấn **`Deliver Shock / Phóng Sốc`**:
   - Hồ quang sét plasma xanh trắng `200J` (`DefibBiphasicArcGLSL`) phóng xuyên cơ tim kèm gợn sóng khử cực tái lập.
   - Hệ thống chuyển sang trạng thái **ROSC (Return of Spontaneous Circulation)**: nhịp tim khôi phục về **Nhịp xoang (`NSR 78 BPM`)**, huyết áp phục hồi theo đường cong `4.5` giây tới `112/61 (MAP 78 mmHg)`, `SpO2 98%`, kèm biểu ngữ xanh ngọc và bản ghi nhật ký ACLS có dấu thời gian.
4. **Phím tắt 1 chạm:** Nhấn **`200J Shock Simulator`** trên thanh tiêu đề sân khấu 3D để hệ thống tự động kích hoạt nhịp có thể sốc (nếu chưa ở V-Fib/V-Tach), nạp đầy `200J`, phóng xung điện và mở bảng theo dõi lâm sàng chuyên sâu phía dưới.

### Quy trình 2: Phối hợp Thuốc Tiêm Tĩnh Mạch ACLS (1-Click IV Bolus)
- **`Epinephrine 1mg`:** Tăng áp lực tưới máu vành trong `V_FIB` (chuẩn bị sốc điện hiệu quả hơn), nâng tần số tim và cung lượng trong nhịp chậm/sốc.
- **`Amiodarone 300mg`:** Thuốc chống loạn nhịp nhóm III chuyển đổi hóa học **V-Tach 188 BPM -> Nhịp xoang 82 BPM (MAP 83 mmHg)** và ổn định màng tế bào cơ tim khi rung thất kháng sốc.
- **`Atropine 1mg`:** Chọn nhịp **`Brady 36 / Nhịp chậm 36`** rồi bấm `Atropine 1mg` để chẹn phó giao cảm, khôi phục nhịp xoang `74 BPM` và `MAP 87 mmHg`.
- **`Norepinephrine`:** Chọn **`Septic Shock / Sốc nhiễm khuẩn`** (`HR 134, MAP 52`) rồi bấm `Norepinephrine` để co mạch `Alpha-1`, kéo `MAP` lên `79 mmHg` (`>= 65 mmHg` theo chuẩn Surviving Sepsis) và giảm nhịp tim bù trừ xuống `102 BPM`.

---

## 6. Bảo Vệ An Toàn Kê Đơn CPOE & Cổng HL7 FHIR R4

### Kiểm tra An toàn Y lệnh CPOE (Tab `CPOE` bên phải)
1. Chọn một bệnh nhân ở thanh khoa bên trái (ví dụ **Elena Vance — ICU-04**, đang dùng `Nitroglycerin`, `Aspirin`, `Metoprolol`, có `CrCl < 30 mL/min` và dị ứng `Penicillin`).
2. Dùng các nút thử nghiệm nhanh (**Quick Triggers**) hoặc chọn bất kỳ thuốc nào trong **31 thuốc chuẩn RxNorm**:
   - Thử kê **`Sildenafil`** -> Kích hoạt **HARD-STOP DDI** do dùng chung với `Nitroglycerin` (nguy cơ tụt huyết áp đe dọa tính mạng).
   - Thử kê **`Amoxicillin`** -> Kích hoạt **HARD-STOP Allergy** do phản vệ nặng với nhóm `Penicillin`.
   - Thử kê **`Metformin`** -> Kích hoạt **HARD-STOP Renal PK** do `Cockcroft-Gault CrCl < 30 mL/min` (chống chỉ định tuyệt đối vì nguy cơ toan lactic).
3. Xem thẻ gợi ý **Verified Safe Substitute** (thuốc thay thế an toàn đã được động cơ CPOE kiểm tra lại không còn xung đột DDI/dị ứng/thận) và nhấn **1-Click Auto-Substitute** để thay thế y lệnh an toàn, sau đó bấm thêm vào danh sách thuốc đang dùng.

### Tra cứu, Kiểm định & Tự sửa HL7 FHIR R4 (Tab `FHIR R4` & Modal `FHIR Validator`)
1. Chuyển sang tab **`FHIR R4`** ở cột phải để xem gói `Bundle` (`type: "collection"`) được sinh thời gian thực từ hồ sơ bệnh nhân hiện tại, bao gồm các tài nguyên `Patient`, `Encounter`, `Observation` (mã `LOINC` + đơn vị `UCUM`), `AllergyIntolerance` (`SNOMED-CT`) và `MedicationRequest` (`RxNorm`).
2. Nhấn **`FHIR Validator`** trên thanh tiêu đề để nạp hoặc chỉnh sửa trực tiếp JSON FHIR R4, chạy kiểm định **FHIRPath** theo từng trường, xem danh sách lỗi/cảnh báo chi tiết và nhấn **Auto-Repair** để hệ thống tự khắc phục về gói hợp lệ 100%.
3. Có thể xuất gói JSON FHIR R4 hoặc bảng CSV chuẩn UTF-8 BOM (đã vô hiệu hóa ký tự tiêm công thức `=`, `+`, `-`, `@`).

---

## 7. Cụm Lâm Sàng Chuyên Sâu Phía Dưới / Below-the-Fold Deep Clinical Workbench

Cuộn xuống dưới sân khấu 3D (hoặc bấm **`Expand 3-Ch Telemetry, Sepsis-3 & 72h Labs`**) để mở 4 phân hệ hồi sức tích cực:
- **3-Channel Biomedical Oscilloscope:** Sóng `Lead-II ECG`, `SpO2 Plethysmograph` và `EtCO2 Capnography` chạy mượt theo thanh trượt sinh hiệu có thể điều chỉnh trực tiếp (tần số tim, nhịp thở, `SpO2`, `Scale 1/2`, `O2`, huyết áp, tri giác `ACVPU`, nhiệt độ) để quan sát điểm **RCP NEWS2** thay đổi tức thời.
- **Sepsis-3 & Surviving Sepsis Hour-1 Bundle:** Bảng đánh giá `qSOFA (0-3)`, `SOFA 6 cơ quan (0-24)`, cảnh báo sốc nhiễm khuẩn, liều dịch tinh thể tính theo cân nặng (`30 mL/kg`) và danh sách đánh dấu 5 bước gói giờ đầu (`Measure Lactate`, `Blood Cultures`, `Broad-Spectrum Abx`, `Crystalloid 30 mL/kg`, `Vasopressors MAP >= 65`).
- **72-Hour Longitudinal ICU Biomarker Sparklines:** 4 biểu đồ xu hướng SVG (`Serum Lactate`, `WBC`, `Serum Creatinine`, `hs-Troponin I`) qua 7 mốc thời gian `-72h .. Now`, hiển thị dải tham chiếu bình thường, vùng nguy kịch và vận tốc biến thiên.
- **Structured SOAP Clinical Notes:** Trình soạn thảo ghi chú lâm sàng `Subjective / Objective / Assessment / Plan` lưu trực tiếp vào hồ sơ bệnh nhân phiên làm việc.

---

## 8. Bảng Phím Tắt Nhanh / Studio Keyboard Shortcuts

| Phím tắt / Key | Chức năng Tiếng Việt | English Action |
| :--- | :--- | :--- |
| `1` | Chuyển nhanh tới danh sách Khoa & bệnh nhân nặng nhất | Focus Ward Rail & highest-acuity patient |
| `2` | Chuyển về sân khấu Tim 3D & ECG | Focus 3D Surgical Cardiology Theater |
| `3` | Mở nhanh tab Kê đơn an toàn CPOE | Switch right panel to CPOE Safety Guard |
| `4` | Mở nhanh tab Kiểm tra HL7 FHIR R4 | Mount & switch right panel to HL7 FHIR R4 |
| `Space` | Tạm dừng / Chạy tiếp mô hình Tim 3D | Pause / Resume 3D Heart & simulation |
| `R` | Đặt lại góc camera 3D & phục hồi sinh hiệu gốc | Reset 3D camera & baseline vitals |
| `L` | Chuyển đổi ngôn ngữ EN / VI | Toggle English / Vietnamese locale |
| `?` | Hiện / Ẩn bảng phím tắt Studio | Toggle Studio Shortcut Legend |
| `Esc` | Đóng tất cả cửa sổ bật lên & trình đọc tài liệu | Close active modals & Project Docs Drawer |
