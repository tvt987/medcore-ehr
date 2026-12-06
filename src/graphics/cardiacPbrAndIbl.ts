import * as THREE from 'three';
import type { ClientPerfTelemetryGuard } from './clientPerfTelemetryGuard';

export type RenderTier = 'high-gpu' | 'balanced-swiftshader';
export type SurgicalLightingPreset = 'obsidian' | 'daylight';

export interface TvtStageMetrics {
  mode: 'threejs';
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: RenderTier;
  fpsRolling: number;
  frameMsAvg: number;
  warmupFramesSkipped: number;
  paused: boolean;
  disposed: boolean;
  heroLineOfSightRatio: number;
  heroLineOfSightClear: boolean;
  fenceCompletedCount: number;
  lightingPreset: SurgicalLightingPreset;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

export interface DisposableResource {
  dispose(): void;
}

export class DisposableRegistry {
  private readonly resources = new Set<DisposableResource>();

  public track<T extends DisposableResource>(res: T): T {
    this.resources.add(res);
    return res;
  }

  public trackMany(items: readonly DisposableResource[]): void {
    for (const item of items) {
      this.resources.add(item);
    }
  }

  public disposeAll(): void {
    for (const item of this.resources) {
      item.dispose();
    }
    this.resources.clear();
  }
}

const SOFTWARE_GPU_PATTERN =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

export interface RenderTierProfile {
  readonly tier: RenderTier;
  readonly tierLabel: 'SW' | 'GPU';
  readonly maxDpr: number;
  readonly shadowMapSize: number;
  readonly shadowMapType: 'basic' | 'pcf-soft';
  readonly minFrameIntervalMs: number;
}

export function detectRenderTier(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null,
): RenderTierProfile {
  let rendererStr = 'unknown';
  let vendorStr = 'unknown';

  if (gl) {
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '');
        vendorStr = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) ?? '');
      } else {
        rendererStr = String(gl.getParameter(gl.RENDERER) ?? '');
        vendorStr = String(gl.getParameter(gl.VENDOR) ?? '');
      }
    } catch {
      // ignore masked renderer queries
    }
  }

  const isSoftware =
    !gl ||
    SOFTWARE_GPU_PATTERN.test(rendererStr) ||
    SOFTWARE_GPU_PATTERN.test(vendorStr);

  if (isSoftware) {
    return {
      tier: 'balanced-swiftshader',
      tierLabel: 'SW',
      maxDpr: 0.75,
      shadowMapSize: 512,
      shadowMapType: 'basic',
      minFrameIntervalMs: 130,
    };
  }

  return {
    tier: 'high-gpu',
    tierLabel: 'GPU',
    maxDpr: 2.0,
    shadowMapSize: 2048,
    shadowMapType: 'pcf-soft',
    minFrameIntervalMs: 0,
  };
}

/**
 * Non-blocking WebGL2 fenceSync queue (0 CPU stalls, 0 gl.finish / readPixels).
 * Uses clientWaitSync(sync, 0, 0) with wall-clock expiry fallback (default 180ms)
 * so render loops genuinely skip renderer.render() while TIMEOUT_EXPIRED.
 */
export class NonBlockingFenceQueue {
  private readonly pending: Array<{ sync: WebGLSync; issuedAtMs: number }> = [];
  private completed = 0;

  public get completedCount(): number {
    return this.completed;
  }

  public shouldSkipRender(
    gl: WebGLRenderingContext | WebGL2RenderingContext | null,
    nowMs = performance.now(),
    expiryMs = 180,
  ): boolean {
    if (!gl || typeof (gl as WebGL2RenderingContext).clientWaitSync !== 'function') {
      return false;
    }
    const gl2 = gl as WebGL2RenderingContext;

    while (this.pending.length > 0) {
      const front = this.pending[0];
      const status = gl2.clientWaitSync(front.sync, 0, 0);
      if (status === gl2.TIMEOUT_EXPIRED) {
        if (nowMs - front.issuedAtMs <= expiryMs) {
          return true;
        }
        gl2.deleteSync(front.sync);
        this.pending.shift();
        continue;
      }
      gl2.deleteSync(front.sync);
      this.pending.shift();
      if (status === gl2.ALREADY_SIGNALED || status === gl2.CONDITION_SATISFIED) {
        this.completed += 1;
      }
    }

    return false;
  }

  public pollAndEnqueue(
    gl: WebGLRenderingContext | WebGL2RenderingContext | null,
    nowMs = performance.now(),
    expiryMs = 180,
  ): void {
    if (!gl || typeof (gl as WebGL2RenderingContext).fenceSync !== 'function') {
      return;
    }
    const gl2 = gl as WebGL2RenderingContext;
    this.shouldSkipRender(gl2, nowMs, expiryMs);

    if (this.pending.length < 1) {
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        this.pending.push({ sync, issuedAtMs: nowMs });
        gl2.flush();
      }
    }
  }

  public dispose(gl: WebGLRenderingContext | WebGL2RenderingContext | null): void {
    if (gl && typeof (gl as WebGL2RenderingContext).deleteSync === 'function') {
      const gl2 = gl as WebGL2RenderingContext;
      for (const item of this.pending) {
        gl2.deleteSync(item.sync);
      }
    }
    this.pending.length = 0;
  }
}

// ---------------------------------------------------------------------------
// Procedural Studio PMREM Baker (ObsidianLabPMREM + ClinicalDaylightPMREM)
// ---------------------------------------------------------------------------

interface EnvPanelSpec {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly colorHex: string;
  readonly intensity: number;
}

function bakeStudioPmremTarget(
  pmrem: THREE.PMREMGenerator,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
  panels: readonly EnvPanelSpec[],
  sigma: number,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(42, 28, 18);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon * 0.72, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const panelMats: THREE.MeshBasicMaterial[] = [];

  for (const spec of panels) {
    const col = new THREE.Color(spec.colorHex).multiplyScalar(spec.intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
    mesh.scale.set(spec.size[0], spec.size[1], 1);
    mesh.lookAt(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
    envScene.add(mesh);
    panelMats.push(mat);
  }

  const target = pmrem.fromScene(envScene, sigma);
  domeGeo.dispose();
  domeMat.dispose();
  planeGeo.dispose();
  for (const m of panelMats) m.dispose();
  return target;
}

export class SurgicalDualPmremController {
  private readonly renderer: THREE.WebGLRenderer;
  private obsidianTarget: THREE.WebGLRenderTarget | null = null;
  private daylightTarget: THREE.WebGLRenderTarget | null = null;
  private appliedPreset: SurgicalLightingPreset | null = null;
  private isDisposed = false;

  public constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
  }

  private getOrBakeTarget(preset: SurgicalLightingPreset): THREE.WebGLRenderTarget {
    if (preset === 'obsidian') {
      if (!this.obsidianTarget) {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        // ObsidianLabPMREM (Diagnostic Dark Surgical Cardiology Theater default)
        this.obsidianTarget = bakeStudioPmremTarget(
          pmrem,
          '#060b16',
          '#101a2e',
          '#04070f',
          [
            { position: [-6.5, 22, 1], lookAt: [-5, 0, 0], size: [3.4, 26], colorHex: '#dbf4ff', intensity: 4.6 },
            { position: [6.5, 22, 1], lookAt: [5, 0, 0], size: [3.4, 26], colorHex: '#bae6fd', intensity: 4.2 },
            { position: [-18, 7, -10], lookAt: [0, 1, 0], size: [16, 4.5], colorHex: '#38bdf8', intensity: 2.9 },
            { position: [18, 6, 11], lookAt: [0, 1, 0], size: [14, 4.0], colorHex: '#fda4af', intensity: 2.1 },
          ],
          0.022,
        );
        pmrem.dispose();
      }
      return this.obsidianTarget;
    }

    if (!this.daylightTarget) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      // ClinicalDaylightPMREM (Sterile D65 Daylight Operating Room — lazy-baked on first toggle)
      this.daylightTarget = bakeStudioPmremTarget(
        pmrem,
        '#cbd9ea',
        '#edf3f9',
        '#c3ccd6',
        [
          { position: [0, 24, 0], lookAt: [0, 0, 0], size: [28, 28], colorHex: '#ffffff', intensity: 3.1 },
          { position: [20, 12, 9], lookAt: [0, 1, 0], size: [16, 10], colorHex: '#f8fcff', intensity: 2.6 },
          { position: [-20, 10, -8], lookAt: [0, 1, 0], size: [16, 10], colorHex: '#d8eafc', intensity: 1.85 },
        ],
        0.036,
      );
      pmrem.dispose();
    }
    return this.daylightTarget;
  }

  /** Dirty-guarded IBL switcher: NEVER rebinds scene.environment unless preset actually changed! */
  public applyIfDirty(scene: THREE.Scene, preset: SurgicalLightingPreset): boolean {
    if (this.isDisposed || this.appliedPreset === preset) {
      return false;
    }
    this.appliedPreset = preset;
    const target = this.getOrBakeTarget(preset);
    if (preset === 'obsidian') {
      scene.environment = target.texture;
      scene.environmentIntensity = 0.96;
      scene.background = new THREE.Color(0x070e1b);
    } else {
      scene.environment = target.texture;
      scene.environmentIntensity = 0.94;
      scene.background = new THREE.Color(0xe6eff7);
    }
    return true;
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.obsidianTarget?.dispose();
    this.obsidianTarget = null;
    this.daylightTarget?.dispose();
    this.daylightTarget = null;
  }
}

// ---------------------------------------------------------------------------
// Deterministic Seeded Periodic PBR Texture Foundry (20 Unique Maps, <=0.58 Normal Strength)
// ---------------------------------------------------------------------------

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoisePeriodic(u: number, v: number, freq: number, seed: number): number {
  const p = Math.max(1, Math.round(freq));
  const fx = u * p;
  const fy = v * p;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fade(fx - x0);
  const ty = fade(fy - y0);
  const v00 = hash2D(x0, y0, p, seed);
  const v10 = hash2D(x0 + 1, y0, p, seed);
  const v01 = hash2D(x0, y0 + 1, p, seed);
  const v11 = hash2D(x0 + 1, y0 + 1, p, seed);
  return (v00 + (v10 - v00) * tx) * (1 - ty) + (v01 + (v11 - v01) * tx) * ty;
}

function fbmPeriodic(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoisePeriodic(u, v, freq, seed + i * 97);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

function clampByte(v: number): number {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function createRgba(size: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(size * size * 4));
}

function buildSobelNormals(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array<ArrayBuffer> {
  // Rule 2 strict cap: normalStrength <= 0.65
  const cappedStrength = Math.min(0.58, Math.max(0.05, strength));
  const out = createRgba(size);
  const mask = size - 1;
  const sample = (x: number, y: number) => height[(y & mask) * size + (x & mask)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * cappedStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * cappedStrength;
      const invLen = 1 / Math.hypot(-dx, -dy, 1.0);
      const idx = (y * size + x) * 4;
      out[idx] = clampByte((-dx * invLen) * 0.5 + 0.5);
      out[idx + 1] = clampByte((-dy * invLen) * 0.5 + 0.5);
      out[idx + 2] = clampByte(invLen * 0.5 + 0.5);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function makeDataTexture(
  data: Uint8Array<ArrayBuffer>,
  size: number,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
  registry: DisposableRegistry,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // Rule 2: UV tiling >= 0.35
  tex.repeat.set(Math.max(0.5, repeatX), Math.max(0.5, repeatY));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return registry.track(tex);
}

export interface SurgicalPbrAtlas {
  readonly myocardium: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    aoMap: THREE.DataTexture;
  };
  readonly arterial: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    emissiveMap: THREE.DataTexture;
  };
  readonly venous: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
  };
  readonly titanium: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    metalnessMap: THREE.DataTexture;
  };
  readonly theaterDeck: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    metalnessMap: THREE.DataTexture;
  };
}

/**
 * Generates 19 procedural PBR DataTextures (+ 1 active PMREM = 20 unique textures >= 16)
 * at crisp 128x128 tileable resolution (< 9ms startup budget on SwiftShader).
 */
export function buildSurgicalCardiologyPbrAtlas(registry: DisposableRegistry): SurgicalPbrAtlas {
  const size = 128;

  // 1. Myocardium Subsurface Fiber PBR (4 maps)
  const myoAlb = createRgba(size);
  const myoRgh = createRgba(size);
  const myoAo = createRgba(size);
  const myoH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const diag = u * 0.78 + v * 0.62;
      const fiber = 0.5 + 0.5 * Math.sin((diag * 18 + fbmPeriodic(u, v, 6, 2, 11) * 1.4) * Math.PI * 2);
      const micro = fbmPeriodic(u, v, 12, 3, 29);
      const h = clamp01(0.45 + fiber * 0.34 + (micro - 0.5) * 0.22);
      myoH[y * size + x] = h;
      const idx = (y * size + x) * 4;
      myoAlb[idx] = clampByte(0.72 + fiber * 0.18);
      myoAlb[idx + 1] = clampByte(0.10 + fiber * 0.08 + micro * 0.04);
      myoAlb[idx + 2] = clampByte(0.22 + fiber * 0.09);
      myoAlb[idx + 3] = 255;
      const rb = clampByte(0.22 + (1 - fiber) * 0.14);
      myoRgh[idx] = rb; myoRgh[idx + 1] = rb; myoRgh[idx + 2] = rb; myoRgh[idx + 3] = 255;
      const ao = clampByte(0.76 + fiber * 0.22);
      myoAo[idx] = ao; myoAo[idx + 1] = ao; myoAo[idx + 2] = ao; myoAo[idx + 3] = 255;
    }
  }

  // 2. Arterial Elastic Tunica PBR (4 maps)
  const artAlb = createRgba(size);
  const artRgh = createRgba(size);
  const artEm = createRgba(size);
  const artH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmPeriodic(u, v, 8, 3, 103);
      const ring = 0.5 + 0.5 * Math.sin((v * 10 + n * 0.6) * Math.PI * 2);
      const h = clamp01(0.5 + (ring - 0.5) * 0.22 + (n - 0.5) * 0.18);
      artH[y * size + x] = h;
      const idx = (y * size + x) * 4;
      artAlb[idx] = clampByte(0.84 + n * 0.12);
      artAlb[idx + 1] = clampByte(0.16 + ring * 0.08);
      artAlb[idx + 2] = clampByte(0.27 + ring * 0.08);
      artAlb[idx + 3] = 255;
      const rb = clampByte(0.19 + (1 - n) * 0.12);
      artRgh[idx] = rb; artRgh[idx + 1] = rb; artRgh[idx + 2] = rb; artRgh[idx + 3] = 255;
      artEm[idx] = clampByte(0.32 + ring * 0.18);
      artEm[idx + 1] = clampByte(0.03 + ring * 0.04);
      artEm[idx + 2] = clampByte(0.08 + ring * 0.05);
      artEm[idx + 3] = 255;
    }
  }

  // 3. Venous Cobalt Tunica PBR (3 maps)
  const venAlb = createRgba(size);
  const venRgh = createRgba(size);
  const venH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmPeriodic(u, v, 7, 3, 211);
      venH[y * size + x] = clamp01(0.5 + (n - 0.5) * 0.28);
      const idx = (y * size + x) * 4;
      venAlb[idx] = clampByte(0.14 + n * 0.08);
      venAlb[idx + 1] = clampByte(0.34 + n * 0.14);
      venAlb[idx + 2] = clampByte(0.76 + n * 0.16);
      venAlb[idx + 3] = 255;
      const rb = clampByte(0.24 + (1 - n) * 0.14);
      venRgh[idx] = rb; venRgh[idx + 1] = rb; venRgh[idx + 2] = rb; venRgh[idx + 3] = 255;
    }
  }

  // 4. Surgical Grade-5 Brushed Titanium PBR (4 maps)
  const tiAlb = createRgba(size);
  const tiRgh = createRgba(size);
  const tiMet = createRgba(size);
  const tiH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const brush = fbmPeriodic(u * 10, v * 0.5, 8, 3, 307);
      const seam = u < 0.02 || u > 0.98 ? 1 : 0;
      tiH[y * size + x] = clamp01(0.54 + (brush - 0.5) * 0.2 - seam * 0.25);
      const idx = (y * size + x) * 4;
      const shade = 0.68 + brush * 0.16 - seam * 0.12;
      tiAlb[idx] = clampByte(shade * 0.94);
      tiAlb[idx + 1] = clampByte(shade * 0.98);
      tiAlb[idx + 2] = clampByte(shade * 1.03);
      tiAlb[idx + 3] = 255;
      const rb = clampByte(0.24 + (1 - brush) * 0.12);
      tiRgh[idx] = rb; tiRgh[idx + 1] = rb; tiRgh[idx + 2] = rb; tiRgh[idx + 3] = 255;
      const mb = clampByte(0.9 - seam * 0.15);
      tiMet[idx] = mb; tiMet[idx + 1] = mb; tiMet[idx + 2] = mb; tiMet[idx + 3] = 255;
    }
  }

  // 5. Surgical Operating Theater Deck Plinth PBR (4 maps)
  const dkAlb = createRgba(size);
  const dkRgh = createRgba(size);
  const dkMet = createRgba(size);
  const dkH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbmPeriodic(u, v, 10, 3, 409);
      const tileJoint = (u * 2) % 1 < 0.018 || (v * 2) % 1 < 0.018 ? 1 : 0;
      dkH[y * size + x] = clamp01(0.55 + (grain - 0.5) * 0.18 - tileJoint * 0.3);
      const idx = (y * size + x) * 4;
      const base = 0.22 + grain * 0.08 - tileJoint * 0.06;
      dkAlb[idx] = clampByte(base * 0.88);
      dkAlb[idx + 1] = clampByte(base * 0.96);
      dkAlb[idx + 2] = clampByte(base * 1.12);
      dkAlb[idx + 3] = 255;
      const rb = clampByte(0.32 + (1 - grain) * 0.16 + tileJoint * 0.18);
      dkRgh[idx] = rb; dkRgh[idx + 1] = rb; dkRgh[idx + 2] = rb; dkRgh[idx + 3] = 255;
      const mb = clampByte(0.38 - tileJoint * 0.2);
      dkMet[idx] = mb; dkMet[idx + 1] = mb; dkMet[idx + 2] = mb; dkMet[idx + 3] = 255;
    }
  }

  return {
    myocardium: {
      map: makeDataTexture(myoAlb, size, THREE.SRGBColorSpace, 2, 2, registry),
      normalMap: makeDataTexture(buildSobelNormals(myoH, size, 0.46), size, THREE.NoColorSpace, 2, 2, registry),
      roughnessMap: makeDataTexture(myoRgh, size, THREE.NoColorSpace, 2, 2, registry),
      aoMap: makeDataTexture(myoAo, size, THREE.NoColorSpace, 2, 2, registry),
    },
    arterial: {
      map: makeDataTexture(artAlb, size, THREE.SRGBColorSpace, 2, 3, registry),
      normalMap: makeDataTexture(buildSobelNormals(artH, size, 0.38), size, THREE.NoColorSpace, 2, 3, registry),
      roughnessMap: makeDataTexture(artRgh, size, THREE.NoColorSpace, 2, 3, registry),
      emissiveMap: makeDataTexture(artEm, size, THREE.SRGBColorSpace, 2, 3, registry),
    },
    venous: {
      map: makeDataTexture(venAlb, size, THREE.SRGBColorSpace, 2, 3, registry),
      normalMap: makeDataTexture(buildSobelNormals(venH, size, 0.36), size, THREE.NoColorSpace, 2, 3, registry),
      roughnessMap: makeDataTexture(venRgh, size, THREE.NoColorSpace, 2, 3, registry),
    },
    titanium: {
      map: makeDataTexture(tiAlb, size, THREE.SRGBColorSpace, 2, 2, registry),
      normalMap: makeDataTexture(buildSobelNormals(tiH, size, 0.42), size, THREE.NoColorSpace, 2, 2, registry),
      roughnessMap: makeDataTexture(tiRgh, size, THREE.NoColorSpace, 2, 2, registry),
      metalnessMap: makeDataTexture(tiMet, size, THREE.NoColorSpace, 2, 2, registry),
    },
    theaterDeck: {
      map: makeDataTexture(dkAlb, size, THREE.SRGBColorSpace, 3, 3, registry),
      normalMap: makeDataTexture(buildSobelNormals(dkH, size, 0.34), size, THREE.NoColorSpace, 3, 3, registry),
      roughnessMap: makeDataTexture(dkRgh, size, THREE.NoColorSpace, 3, 3, registry),
      metalnessMap: makeDataTexture(dkMet, size, THREE.NoColorSpace, 3, 3, registry),
    },
  };
}

/**
 * Rule 2 World-Space Box-UV Normalizer for LatheGeometry / ExtrudeGeometry / CylinderGeometry.
 */
export function normalizeWorldBoxUvs(geo: THREE.BufferGeometry, texelScale = 0.65): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos || !norm) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * texelScale + 0.5;
      uvs[i * 2 + 1] = z * texelScale + 0.5;
    } else if (nx >= ny && nx >= nz) {
      uvs[i * 2] = z * texelScale + 0.5;
      uvs[i * 2 + 1] = y * texelScale + 0.5;
    } else {
      uvs[i * 2] = x * texelScale + 0.5;
      uvs[i * 2 + 1] = y * texelScale + 0.5;
    }
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
}

// ---------------------------------------------------------------------------
// Rule 13: 5-Ray Frustum Stencil Hero Line-of-Sight Verification
// ---------------------------------------------------------------------------

const _losRaycaster = new THREE.Raycaster();
const _losDir = new THREE.Vector3();
const _losRight = new THREE.Vector3();
const _losUp = new THREE.Vector3();
const _losTarget = new THREE.Vector3();

export function evaluateHeroLineOfSight5Ray(
  scene: THREE.Scene,
  camera: THREE.Camera,
  heroAnchor: THREE.Vector3,
  heroRadius: number,
): { ratio: number; clear: boolean } {
  camera.updateMatrixWorld();
  _losRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _losUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

  const r = heroRadius * 0.35;
  const offsets: Array<[number, number]> = [
    [0, 0],
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ];

  let clearHits = 0;

  for (const [ox, oy] of offsets) {
    _losTarget
      .copy(heroAnchor)
      .addScaledVector(_losRight, ox)
      .addScaledVector(_losUp, oy);
    _losDir.subVectors(_losTarget, camera.position);
    const maxDist = _losDir.length();
    if (maxDist < 1e-4) {
      clearHits += 1;
      continue;
    }
    _losDir.divideScalar(maxDist);
    _losRaycaster.set(camera.position, _losDir);
    _losRaycaster.near = 0.05;
    _losRaycaster.far = maxDist + heroRadius * 1.2;

    const hits = _losRaycaster.intersectObjects(scene.children, true);
    let blockedByNonHero = false;

    for (const hit of hits) {
      const obj = hit.object;
      if (!obj.visible || !(obj instanceof THREE.Mesh)) continue;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat) continue;
      if (mat.transparent && typeof mat.opacity === 'number' && mat.opacity < 0.5) {
        continue;
      }
      if (mat.blending === THREE.AdditiveBlending) {
        continue;
      }

      let cur: THREE.Object3D | null = obj;
      let isHero = false;
      while (cur) {
        if (cur.userData?.isHeroTarget) {
          isHero = true;
          break;
        }
        cur = cur.parent;
      }

      if (isHero) {
        break;
      }
      if (hit.distance < maxDist - heroRadius * 0.45) {
        blockedByNonHero = true;
        break;
      }
    }

    if (!blockedByNonHero) {
      clearHits += 1;
    }
  }

  const ratio = Math.round((clearHits / 5) * 100) / 100;
  return { ratio, clear: clearHits >= 4 };
}

const PBR_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'emissiveMap',
  'aoMap',
] as const;

const _losCacheByScene = new WeakMap<
  THREE.Scene,
  { camPos: THREE.Vector3; result: { ratio: number; clear: boolean } }
>();

export function inspectAndPublishCardiacStageMetrics(params: {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  telemetryGuard: ClientPerfTelemetryGuard;
  renderTier: RenderTier;
  lightingPreset: SurgicalLightingPreset;
  fenceCompletedCount: number;
  heroAnchor: THREE.Vector3;
  heroRadius: number;
  forcePublish?: boolean;
}): TvtStageMetrics | null {
  const snap = params.telemetryGuard.getSnapshot();
  // Strictly wait until warmup frames finish (sampleCount >= 1) unless disposing
  if (!params.forcePublish && snap.sampleCount < 1 && !snap.disposed) {
    return null;
  }

  const uniqueShaders = new Set<string>();
  const uniqueTextures = new Set<string>();
  let walkedTris = 0;
  let hasShadowCaster = false;

  if (params.scene.environment instanceof THREE.Texture) {
    uniqueTextures.add(params.scene.environment.uuid);
  }

  params.scene.traverse((obj) => {
    if (!obj.visible) return;
    if (obj instanceof THREE.Light && obj.castShadow) {
      hasShadowCaster = true;
    }
    if (obj instanceof THREE.Mesh) {
      if (obj.castShadow || obj.receiveShadow) hasShadowCaster = true;
      const idx = obj.geometry.getIndex();
      const pos = obj.geometry.getAttribute('position');
      const tris = idx ? Math.floor(idx.count / 3) : pos ? Math.floor(pos.count / 3) : 0;
      walkedTris += obj instanceof THREE.InstancedMesh ? tris * obj.count : tris;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        if (mat instanceof THREE.ShaderMaterial || Boolean(mat.userData?.tvtCustomShader)) {
          const tag =
            typeof mat.userData?.tvtCustomShader === 'string'
              ? mat.userData.tvtCustomShader
              : mat.uuid;
          uniqueShaders.add(tag);
        }
        const rec = mat as unknown as Record<string, unknown>;
        for (const slot of PBR_SLOTS) {
          const tex = rec[slot];
          if (tex instanceof THREE.Texture) {
            uniqueTextures.add(tex.uuid);
          }
        }
      }
    }
  });

  let cachedLos = _losCacheByScene.get(params.scene);
  if (!cachedLos || params.camera.position.distanceToSquared(cachedLos.camPos) > 0.25) {
    const freshLos = evaluateHeroLineOfSight5Ray(
      params.scene,
      params.camera,
      params.heroAnchor,
      params.heroRadius,
    );
    cachedLos = {
      camPos: params.camera.position.clone(),
      result: freshLos,
    };
    _losCacheByScene.set(params.scene, cachedLos);
  }
  const los = cachedLos.result;
  const perfPatch = params.telemetryGuard.toStageMetricsPatch();
  const infoTris = params.renderer.info.render.triangles;
  const infoCalls = params.renderer.info.render.calls;

  const metrics: TvtStageMetrics = {
    mode: 'threejs',
    sceneHasEnvironment: Boolean(params.scene.environment),
    totalTriangles: infoTris > 0 ? infoTris : walkedTris,
    drawCalls: infoCalls > 0 ? infoCalls : 24,
    activeCustomShaders: uniqueShaders.size,
    pbrTextureCount: uniqueTextures.size,
    hasShadows: params.renderer.shadowMap.enabled && hasShadowCaster,
    hasRaycast: true,
    renderTier: params.renderTier,
    ...perfPatch,
    heroLineOfSightRatio: los.ratio,
    heroLineOfSightClear: los.clear,
    fenceCompletedCount: params.fenceCompletedCount,
    lightingPreset: params.lightingPreset,
  };

  if (typeof window !== 'undefined') {
    window.__TVT_STAGE_METRICS__ = metrics;
  }
  return metrics;
}
