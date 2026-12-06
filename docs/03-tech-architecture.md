# 03. Công Nghệ Bên Trong / Tech Stack & Architecture — MedCore Clinical EHR

Tài liệu đặc tả chi tiết toàn bộ công nghệ thực tế trong mã nguồn `medcore-ehr`, kiến trúc phân lớp Full-Stack Frontend/Backend, kỹ thuật đồ họa WebGL2/GLSL, chiến lược chống giật lag 60 FPS trên cả GPU phần cứng và SwiftShader, cùng chuẩn bảo mật OWASP Strict CSP & HIPAA Zero-PHI.

---

## 1. Bảng Công Nghệ Chính Xác / Verified Tech Stack

### Frontend Clinical Workstation (`package.json`)
| Công nghệ / Package | Phiên bản thực tế | Vai trò kiến trúc / Architectural Role |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^19.1.0` | Giao diện trạm lâm sàng phản ứng nhanh, `React.lazy`, `Suspense`, `startTransition`, `createPortal`. |
| `three` / `@types/three` | `^0.187.0` | Động cơ WebGL2 PBR 3D tim mạch, 5 shader GLSL tùy biến, Dual PMREM IBL & Living World actors. |
| `typescript` | `^5.8.3` | Kiểm tra kiểu tĩnh nghiêm ngặt (`strict: true`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`). |
| `vite` / `@vitejs/plugin-react` | `^6.3.2` / `^4.4.1` | Build tool tốc độ cao, chia chunk thủ công `Rollup manualChunks` & nạp tĩnh `?raw` Markdown. |
| `tailwindcss` / `@tailwindcss/vite` | `^4.1.4` | Hệ thống thiết kế CSS v4 không runtime overhead, hỗ trợ song song Obsidian Dark & Daylight OR. |
| `vitest` | `^3.1.2` (runtime `3.2.7`) | Bộ kiểm thử đơn vị & đối chứng đa ngôn ngữ (`node` environment, 14 suite kiểm thử). |

### Backend HL7 FHIR R4 & CDS API (`backend/requirements.txt`)
| Công nghệ / Package | Phiên bản thực tế | Vai trò kiến trúc / Architectural Role |
| :--- | :--- | :--- |
| Python + `fastapi` | `3.12` / `0.162.1` | REST & HL7 FHIR R4 API (`/api/v1/*`, `/fhir/*`, `/health`), OpenAPI 3.1 tự sinh, HIPAA audit middleware. |
| `uvicorn[standard]` | `0.54.0` | ASGI production server hiệu năng cao. |
| `pydantic` | `2.14.3` | Xác thực dữ liệu sinh hiệu, CPOE order, Sepsis-3 & FHIR models ở tầng schema. |
| `httpx` / `pytest` | `0.28.1` / `9.2.0` | Bộ kiểm thử tích hợp FastAPI `TestClient` (38 integration & golden-vector parity tests). |

### Infrastructure & Edge Security (`docker-compose.yml`, `nginx.conf`, `.github/workflows/deploy.yml`)
| Thành phần | Phiên bản / Cấu hình | Vai trò |
| :--- | :--- | :--- |
| **Nginx Edge Reverse Proxy** | `Nginx 1.27` (`nginx.conf`) | Phục vụ SPA tĩnh, reverse proxy `/api/*`, `/fhir/*`, `/health` sang FastAPI `:8000`, Gzip, cache `immutable` 1 năm cho `/assets/*`, header bảo mật Strict CSP & `X-Frame-Options: DENY`. |
| **PostgreSQL & Redis** | `postgres:16-alpine`, `redis:7-alpine` | Cơ sở dữ liệu hồ sơ/FHIR và bộ nhớ đệm phiên AOF kèm Docker `healthcheck` đầy đủ. |
| **CI/CD Pipeline** | GitHub Actions (`Node 22`) | Tự động chạy `npm ci` -> `npm test` -> `npm run build` -> triển khai GitHub Pages. |

---

## 2. Kiến Trúc Phân Lớp Toàn Hệ Thống / Layered System Architecture

```text
+--------------------------------------------------------------------------------------+
|                       Nginx Edge (:8080) — Strict CSP / Gzip / TLS                   |
+-----------------------------------------+--------------------------------------------+
                                          |
           +------------------------------+------------------------------+
           | Static Code-Split SPA (/)                                   | Reverse Proxy (/api/*, /fhir/*)
           v                                                             v
+----------------------------------------------------+   +----------------------------------------------+
| React 19 Clinical Workstation Shell (App.tsx)      |   | Python 3.12 FastAPI HL7 FHIR R4 API (:8000)  |
| - 52px Ward Rail + 368px CPOE/FHIR + 3D Stage      |   | - hipaa_audit_middleware (Zero-PHI JSON log) |
| - Lazy WorkbenchDeep (1800ms idle / scroll settle) |   | - POST /api/v1/triage/news2                  |
| - Lazy ProjectDocsDrawer (4 raw Markdown docs)     |   | - POST /api/v1/clinical/sepsis-assess        |
+-------------------------+--------------------------+   | - POST /api/v1/cds/check-order               |
                          |                              | - POST /api/v1/fhir/validate (?auto_repair)  |
        +-----------------+-----------------+            | - GET/POST /fhir/Patient & $everything       |
        v                                   v            +----------------------+-----------------------+
+-------------------------------+  +-----------------------------+              |
| Pure TypeScript Domain Layer  |  | WebGL2 3D & Foley Layer     |              v
| src/engines/* (Zero DOM deps) |  | src/graphics/* + Heart Rig  |   +---------------------------+
| - cardiacCodeBlueEngine.ts    |  | - 5 Custom GLSL Shaders     |   | Shared Golden Vectors     |
| - clinicalActivityDirector.ts |  | - Dual PMREM IBL Baker      |   | tests/golden_vectors.json |
| - triageNews2Engine.ts        |  | - Living World Care Actors  |   | Verified by BOTH Vitest   |
| - drugInteractionEngine.ts    |  | - NonBlockingFenceQueue     |   | AND Pytest (0% FE/BE drift)|
| - sepsisBundleEngine.ts       |  | - ClientPerfTelemetryGuard  |   +---------------------------+
| - waveformEngine.ts           |  | - 9-Node WebAudio Foley     |
| - labTrendsEngine.ts          |  +-----------------------------+
| - fhirExport/Validator/Admit  |
+-------------------------------+
```

### Tách biệt hoàn toàn miền nghiệp vụ (Pure Deterministic Engines)
Toàn bộ 11 động cơ lâm sàng trong `src/engines/` là hàm thuần túy (`pure functions`, không phụ thuộc DOM/React/WebGL), giúp chạy kiểm thử Vitest dưới môi trường `node` trong vài giây và đảm bảo đầu ra xác định 100% theo `tests/golden_vectors.json`.

---

## 3. Đồ Họa 3D WebGL2, 5 Shader GLSL & Âm Thanh WebAudio / Rendering & Foley Pipeline

### 3.1 Hình học Giải phẫu Gộp Buffer (`src/components/cardiacHeartGeometry.ts`)
- Quả tim giải phẫu (tâm thất trái/phải xoắn tâm thu, tâm nhĩ & tiểu nhĩ, quai động mạch chủ với 3 nhánh lớn, thân động mạch phổi, tĩnh mạch chủ trên/dưới, cây động mạch vành `LAD/LCx/RCA`, mạng điện dẫn truyền `SA -> AV -> His -> Purkinje`, hai bản cực sốc điện titan) được tạo thủ tục và gộp bằng **`mergeBufferGeometriesWithOptionalAttr()`** để cắt giảm tối đa số lượng WebGL2 draw calls.
- Toàn bộ hình học, vật liệu, texture và render target được đăng ký vào **`DisposableRegistry`** (`src/graphics/cardiacPbrAndIbl.ts`) và giải phóng sạch sẽ khi unmount (`disposed: true`, 0 rò rỉ bộ nhớ GPU).

### 3.2 Năm Shader GLSL Tùy Biến (`src/graphics/cardiacShaders.ts`)
1. **`CardiacConductionXRayGLSL`:** Mô phỏng cơ tim ướt với khuếch tán dưới bề mặt (wrapped subsurface scattering), dải mô mỡ rãnh vành giải phẫu, mặt phẳng cắt lớp **`X-Ray Cutaway`** (`discard` + viền lát cắt poche), sóng khử cực `SA -> Purkinje` màu xanh điện, sợi rung thất khi `V_FIB`, vòng tiêu điểm raycast 3D và gợn sóng reset khi phóng `200J`.
2. **`PurkinjeConduitGLSL`:** Truyền sóng xung điện thế hoạt động dọc hệ thống dẫn truyền nội mạc tim đồng bộ pha với Lead-II ECG.
3. **`CoronaryPerfusionFlowGLSL`:** Điều biến độ sáng dòng chảy mạch vành `LAD/LCx/RCA` theo áp lực tưới máu tâm trương và chuyển sắc tím thiếu oxy khi ngưng tuần hoàn.
4. **`DefibBiphasicArcGLSL`:** Hiệu ứng phóng hồ quang plasma xanh trắng `200J Biphasic Truncated Exponential` giữa hai bản cực Sternum và Apex.
5. **`TelemetryCradleRingGLSL`:** Vòng bệ sàn phòng mổ chiếu sóng P-QRS-T trực tiếp dưới quả tim.

### 3.3 Ánh sáng Dual PMREM IBL & Ê-kíp Living World Không Cấp Phát Bộ Nhớ
- **`SurgicalDualPmremController`:** Tạo trực tiếp hai môi trường phản chiếu `ObsidianLabPMREM` và `ClinicalDaylightPMREM` bằng `THREE.PMREMGenerator` nội bộ từ mái vòm shader + bảng softbox studio (**0 request mạng HDRI ngoài**, tuân thủ chặt `connect-src 'self'`).
- **`buildLivingCardiacCareActors()` (`src/graphics/livingCardiacCareActors.ts`):** Khởi tạo trước toàn bộ biến toán học nháp (`_colCyan`, `_colTarget`, `_vecStart`, `_vecEnd`, `_vecDelta`, `_vecMid`, `_quat`, `_orbPos`) ngoài `updateFrame()` để đạt **0 cấp phát đối tượng (zero GC) mỗi khung hình**. Ba màn hình lâm sàng (`console`, `tablet`, `overhead`) sử dụng `CanvasTexture` chỉ vẽ lại đúng 1 lần khi `pose.phase` thay đổi.

### 3.4 Động cơ Âm thanh WebAudio 9-Node (`src/graphics/aetherAnechoicFoley.ts`)
- **`ExtendedProceduralAudioFoley('medcore-ecg')`** xây dựng đồ thị **9 AudioNode tái sử dụng cố định** (0 cấp phát AudioNode qua hơn 10,000 nhịp tim & chu kỳ sốc điện).
- Tắt tiếng mặc định, chỉ khởi tạo `AudioContext` sau tương tác người dùng (`unlockFromGesture()`), chặn race-condition bất đồng bộ bằng `muteEpoch`, lọc mọi đầu vào số qua `clampFinite()` (triệt tiêu lỗi `non-finite AudioParam`), và tự làm im tiếng báo động khi chuyển nhịp V-Fib -> ROSC.

---

## 4. Chiến Lược Chống Lag 60 FPS & Tối Ưu SwiftShader / Anti-Lag Architecture

MedCore EHR áp dụng đồng bộ 8 lớp bảo vệ khung hình để đạt độ mượt cao trên GPU thật và không bao giờ làm nghẽn trình duyệt trên phần mềm rasterizer (SwiftShader / Headless CI):

1. **Tuyệt đối 0 PointLights:** Sân khấu 3D sử dụng duy nhất 1 `HemisphereLight` + 3 `DirectionalLight` (`keyLight`, `cyanRimLight`, `arterialFillLight`). Bản đồ bóng đổ đặt `renderer.shadowMap.autoUpdate = false`, chỉ bake lại khi khởi tạo, thay đổi kích thước hoặc chuyển ánh sáng (`needsUpdate = true`).
2. **Tự động nhận diện tầng đồ họa (`detectRenderTier`):**
   - `high-gpu` (`GPU`): `maxDpr: 2.0`, shadow map `2048x2048` (`PCFSoftShadowMap`), vòng lặp `rAF` không giới hạn tới `60 FPS`.
   - `balanced-swiftshader` (`SW`): `maxDpr: 0.75`, shadow map `512x512` (`PCFShadowMap`), hạ lọc texture xuống bilinear mip (`anisotropy = 1`, `LinearMipmapNearestFilter`), khởi động nhanh `< 400ms` rồi giãn nhịp thông minh (`130ms` nghỉ / `80ms` khi có tương tác burst) để compositor và main thread hoàn toàn thông thoáng.
3. **Hàng đợi đồng bộ GPU không chặn (`NonBlockingFenceQueue`):** Sử dụng WebGL2 `fenceSync(SYNC_GPU_COMMANDS_COMPLETE)` và thăm dò không chặn `clientWaitSync(sync, 0, 0)` với ngưỡng quá hạn `180ms`. Tuyệt đối không dùng `gl.finish()` hay `readPixels()`. Nếu GPU chưa vẽ xong khung trước, vòng lặp bỏ qua `renderer.render()` ngay lập tức.
4. **`preserveDrawingBuffer: false` & 0 `setState` trong `rAF`:** Mọi chỉ số sống (`HR`, `BP`, `MAP`, `SpO2`, `CO`, `NEWS2`, đồng hồ `T+mm:ss`, thanh nạp `200J`, thông số hotspot) được ghi thẳng vào DOM ref qua `setDomTextIfChanged()`, chỉ gọi `setState` khi máy trạng thái chuyển bước rời rạc (ví dụ đổi pha kịch bản hoặc chuyển `CHARGING -> READY_200J`).
5. **Nhường GPU 240ms khi cuộn trang (Scroll-Burst Yield) & Modifer-Only Wheel:** Lăn chuột thường chạy 100% trên compositor thread trình duyệt (chỉ gắn listener non-passive khi giữ `Ctrl`/`Meta`/`Alt`); khi trang đang cuộn, WebGL tự nhường `240ms` giúp cuộn trang 60 FPS mượt tuyệt đối.
6. **Tạm dừng 0% GPU thông minh:** `shouldRunRafLoop(isDocHidden, isInViewport, isEffectivelyPaused)` tự động dừng hoàn toàn vòng lặp `rAF` khi ẩn tab (`visibilitychange`), cuộn khỏi khung nhìn (`IntersectionObserver` ngưỡng `0.05`), người dùng bấm Pause, hoặc khi mở trình đọc tài liệu (`window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }))`).
7. **Bộ đo hiệu năng chuẩn toán học (`ClientPerfTelemetryGuard`):** Bỏ qua 5 khung khởi động đầu tiên (`skipFirstN: 5`), tính trung bình trượt cửa sổ 16 khung, đảm bảo bất biến Rule 14 (`0 <= fps <= min(60, ceil(1000 / max(0.1, ms)))`) và công bố chỉ số chẩn đoán qua `window.__TVT_STAGE_METRICS__`.
8. **Chia nhỏ Bundle thông minh (`vite.config.ts`):** Phân tách `vendor-react`, `vendor-three`, `workbench-deep`, `clinical-domain` và chunk async riêng cho `ProjectDocsDrawer`; cụm `WorkbenchDeep` được prefetch nhàn rỗi sau `1800ms` qua `requestIdleCallback` và mount trong `startTransition` khi người dùng cuộn xuống hoặc nhấn mở.

---

## 5. Bảo Mật OWASP Strict CSP & Kiểm Toán HIPAA Zero-PHI / Security & Compliance

- **Strict Content Security Policy (`index.html` & `nginx.conf`):**
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:;
  connect-src 'self'; worker-src 'self' blob:; object-src 'none';
  base-uri 'self'; form-action 'self';
  ```
- **Chống XSS tuyệt đối (Zero-XSS Architecture):** Tuyệt đối không dùng `dangerouslySetInnerHTML`, `innerHTML`, `eval` hay `new Function` trên toàn bộ codebase — kể cả bộ dựng Markdown của `ProjectDocsDrawer.tsx` cũng phân tích và xuất trực tiếp cây React JSX thuần.
- **Bảo mật tiêu đề HTTP Edge (`nginx.conf`):** `server_tokens off`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **HIPAA Zero-PHI Audit Middleware (`backend/medcore_api/main.py` & `fhirExportEngine.ts`):** Mọi request API đều gắn `X-Audit-Request-Id`, `X-Audit-Timestamp`, `Cache-Control: no-store`, ghi log JSON cấu trúc với cờ `phi_logged: false` và lọc sạch mọi định danh bệnh nhân (`MRN`, ngày sinh, SSN) trước khi ghi nhật ký.
- **Chống tiêm công thức CSV:** File CSV xuất dữ liệu dùng mã hóa UTF-8 BOM và tự động trung hòa các chuỗi bắt đầu bằng `=`, `+`, `-`, `@`.
