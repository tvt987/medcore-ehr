import * as THREE from 'three';
import type {
  ClinicalActivityPhaseId,
  ClinicalChoreographyPose,
} from '../engines/clinicalActivityDirector';
import {
  DisposableRegistry,
  type SurgicalLightingPreset,
} from './cardiacPbrAndIbl';

export interface LivingCardiacCareRig {
  readonly group: THREE.Group;
  updateFrame: (params: {
    pose: ClinicalChoreographyPose;
    lightingPreset: SurgicalLightingPreset;
    heartRateBpm: number;
    timeSec: number;
    dtSec: number;
  }) => void;
  dispose: () => void;
}

type ConsoleScreenMode = 'baseline' | 'ct_slice' | 'alert' | 'signoff';

interface ClinicianHeadParts {
  headGroup: THREE.Group;
  skinMat: THREE.MeshStandardMaterial;
}

interface CardiologistActor {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headParts: ClinicianHeadParts;
  innerArmPivot: THREE.Group; // local +X (closer to beating heart) — holds diagnostic stylus
  innerForearmPivot: THREE.Group;
  outerArmPivot: THREE.Group; // local -X — operates console controls
  outerForearmPivot: THREE.Group;
  stylusTipObj: THREE.Object3D;
  stylusTipMat: THREE.MeshStandardMaterial;
  badgeMat: THREE.MeshStandardMaterial;
  coatMat: THREE.MeshStandardMaterial;
}

interface NurseActor {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headParts: ClinicianHeadParts;
  outerArmPivot: THREE.Group; // local +X — cradles glowing EHR tablet
  outerForearmPivot: THREE.Group;
  innerArmPivot: THREE.Group; // local -X (closer to beating heart) — checks scan / taps tablet
  innerForearmPivot: THREE.Group;
  tabletGlowRimMat: THREE.MeshStandardMaterial;
  badgeMat: THREE.MeshStandardMaterial;
}

/**
 * Generates crisp offscreen clinical telemetry textures for the Holographic Console,
 * Nurse EHR Tablet, and Overhead CT Monitor Wing (redrawn ONLY on phase change, 0 rAF GC).
 */
function paintClinicalScreenCanvas(
  canvas: HTMLCanvasElement,
  mode: ConsoleScreenMode,
  variant: 'console' | 'tablet' | 'overhead',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const palette =
    mode === 'alert'
      ? {
          bg: '#1c0a14',
          border: '#f59e0b',
          primary: '#fbbf24',
          secondary: '#fb7185',
          title: 'ALERT · V-TACH 188',
          sub: 'STABILIZATION ACTIVE',
        }
      : mode === 'ct_slice'
        ? {
            bg: '#061930',
            border: '#38bdf8',
            primary: '#38bdf8',
            secondary: '#67e8f9',
            title: '3D CT ANGIO · LAD',
            sub: 'SLICE 0.4mm LOCKED',
          }
        : mode === 'signoff'
          ? {
              bg: '#052019',
              border: '#10b981',
              primary: '#34d399',
              secondary: '#6ee7b7',
              title: 'SINUS 72 · ROSC OK',
              sub: 'EHR SIGN-OFF LOGGED',
            }
          : {
              bg: '#061529',
              border: '#22d3ee',
              primary: '#22d3ee',
              secondary: '#34d399',
              title: 'WARD ROUNDS · NSR 72',
              sub: 'SpO2 98% · BP 120/76',
            };

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle diagnostic grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 20; gx < w; gx += 24) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
  }
  for (let gy = 20; gy < h; gy += 24) {
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
  }
  ctx.stroke();

  // Outer crisp telemetry border
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Header strip
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(8, 8, w - 16, 30);
  ctx.fillStyle = palette.primary;
  ctx.font = 'bold 14px monospace';
  ctx.fillText(palette.title, 14, 28);

  // Status LED dot
  ctx.fillStyle = palette.secondary;
  ctx.beginPath();
  ctx.arc(w - 22, 23, 5.5, 0, Math.PI * 2);
  ctx.fill();

  if (variant === 'overhead' || mode === 'ct_slice') {
    // Crisp cardiac CT cross-section ring schematic on right half
    const cx = w * 0.76;
    const cy = h * 0.6;
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = palette.secondary;
    ctx.beginPath();
    ctx.ellipse(cx - 4, cy + 2, 20, 26, -0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 40, cy);
    ctx.lineTo(cx + 40, cy);
    ctx.moveTo(cx, cy - 40);
    ctx.lineTo(cx, cy + 40);
    ctx.stroke();
  }

  // Crisp ECG waveform trace
  const waveRight = variant === 'overhead' || mode === 'ct_slice' ? w * 0.56 : w - 14;
  const baseY = h * 0.62;
  ctx.strokeStyle = palette.primary;
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  const samples = 84;
  for (let i = 0; i < samples; i++) {
    const u = i / (samples - 1);
    const x = 14 + u * (waveRight - 18);
    let y = baseY;
    if (mode === 'alert') {
      y = baseY - Math.sin(u * Math.PI * 10) * 26 - Math.cos(u * Math.PI * 20) * 8;
    } else {
      const p = (u * 2.1) % 1;
      let mv = 0;
      if (p > 0.14 && p < 0.24) mv = 0.22 * Math.sin(((p - 0.14) / 0.1) * Math.PI);
      else if (p >= 0.34 && p < 0.38) mv = -0.22;
      else if (p >= 0.38 && p < 0.43) mv = 1.05;
      else if (p >= 0.43 && p < 0.47) mv = -0.34;
      else if (p >= 0.56 && p < 0.72) mv = 0.34 * Math.sin(((p - 0.56) / 0.16) * Math.PI);
      y = baseY - mv * 30;
    }
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Bottom bar KPIs
  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(palette.sub, 14, h - 14);

  if (variant === 'tablet') {
    ctx.fillStyle = palette.secondary;
    ctx.fillRect(w - 64, h - 26, 48, 12);
  }
}

function createClinicalScreenTexture(
  registry: DisposableRegistry,
  initialMode: ConsoleScreenMode,
  variant: 'console' | 'tablet' | 'overhead',
): { texture: THREE.CanvasTexture; redraw: (mode: ConsoleScreenMode) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  paintClinicalScreenCanvas(canvas, initialMode, variant);
  const texture = registry.track(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  let currentMode: ConsoleScreenMode = initialMode;
  const redraw = (nextMode: ConsoleScreenMode) => {
    if (nextMode === currentMode) return;
    currentMode = nextMode;
    paintClinicalScreenCanvas(canvas, nextMode, variant);
    texture.needsUpdate = true;
  };
  return { texture, redraw };
}

/**
 * Builds an expressive, warmly proportioned 3D human head facing +Z.
 * CRITICAL RULE: Hair cap uses thetaLength = 0.46*PI <= 0.5*PI, tilted back rotation.x = -0.60,
 * z = -0.055 so forehead, arched eyebrows, 3D sclera+iris+catchlight eyes, sculpted nose &
 * warm smiling mouth on +Z are 100% open, bright, and unobstructed!
 */
function buildExpressiveClinicianHead(params: {
  registry: DisposableRegistry;
  skinHex: number;
  hairHex: number;
  lipHex: number;
  hasBun: boolean;
  headbandHex?: number;
}): ClinicianHeadParts {
  const { registry, skinHex, hairHex, lipHex, hasBun, headbandHex } = params;
  const headGroup = new THREE.Group();

  const skinMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: skinHex,
      emissive: new THREE.Color(0x381d12),
      emissiveIntensity: 0.24,
      roughness: 0.54,
      metalness: 0.02,
    }),
  );
  const hairMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: hairHex,
      roughness: 0.58,
      metalness: 0.08,
    }),
  );
  const scleraMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x64748b),
      emissiveIntensity: 0.30,
      roughness: 0.20,
      metalness: 0.0,
    }),
  );
  const irisMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x162033,
      roughness: 0.12,
      metalness: 0.08,
    }),
  );
  const catchlightMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
    }),
  );
  const browMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: hairHex,
      roughness: 0.68,
    }),
  );
  const lipMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: lipHex,
      emissive: new THREE.Color(lipHex),
      emissiveIntensity: 0.18,
      roughness: 0.42,
    }),
  );
  const blushMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xec9288,
      roughness: 0.72,
      transparent: true,
      opacity: 0.32,
    }),
  );

  // Sculpted Anatomical Head Cranium (warm slightly elongated oval)
  const craniumGeo = registry.track(new THREE.SphereGeometry(0.172, 24, 20));
  const cranium = new THREE.Mesh(craniumGeo, skinMat);
  cranium.scale.set(0.92, 1.07, 0.96);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Ears cleanly tucked at sides
  const earGeo = registry.track(new THREE.SphereGeometry(0.034, 10, 8));
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.55, 1.15, 0.72);
    ear.position.set(side * 0.154, -0.004, -0.012);
    headGroup.add(ear);
  }

  // Back-tilted Hair Crown Cap (thetaLength = 0.46*PI <= 0.5*PI, tilted back -0.62 rad, z = -0.056)
  const hairCapGeo = registry.track(
    new THREE.SphereGeometry(0.183, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.46),
  );
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.scale.set(0.95, 1.02, 0.98);
  hairCap.rotation.x = -0.62;
  hairCap.position.set(0, 0.030, -0.056);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Rear Nape Hair Volume & Side Temple Framing (strictly at z <= +0.02, 100% clear of face!)
  const hairBackGeo = registry.track(new THREE.SphereGeometry(0.162, 16, 12));
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.scale.set(0.95, 0.96, 0.80);
  hairBack.position.set(0, -0.006, -0.080);
  headGroup.add(hairBack);

  const sideLockGeo = registry.track(new THREE.CapsuleGeometry(0.028, 0.095, 6, 8));
  for (const side of [-1, 1] as const) {
    const lock = new THREE.Mesh(sideLockGeo, hairMat);
    lock.position.set(side * 0.145, 0.052, -0.036);
    lock.rotation.z = side * 0.14;
    lock.rotation.x = -0.22;
    headGroup.add(lock);
  }

  if (hasBun) {
    const bunGeo = registry.track(new THREE.SphereGeometry(0.086, 16, 12));
    const bun = new THREE.Mesh(bunGeo, hairMat);
    bun.position.set(0, 0.068, -0.205);
    headGroup.add(bun);

    if (headbandHex !== undefined) {
      const bandMat = registry.track(
        new THREE.MeshStandardMaterial({
          color: headbandHex,
          emissive: new THREE.Color(headbandHex),
          emissiveIntensity: 0.22,
          roughness: 0.40,
          metalness: 0.12,
        }),
      );
      const scrunchieGeo = registry.track(new THREE.TorusGeometry(0.064, 0.015, 8, 16));
      const scrunchie = new THREE.Mesh(scrunchieGeo, bandMat);
      scrunchie.position.set(0, 0.060, -0.166);
      headGroup.add(scrunchie);
    }
  } else {
    // Swept-back clinician top wave (strictly above forehead y >= 0.14, z <= 0.03)
    const crestGeo = registry.track(new THREE.SphereGeometry(0.105, 14, 10));
    const crest = new THREE.Mesh(crestGeo, hairMat);
    crest.scale.set(1.24, 0.48, 0.90);
    crest.rotation.x = -0.38;
    crest.position.set(0, 0.148, -0.038);
    headGroup.add(crest);
  }

  // Expressive 3D Eyes (Large White Sclera + Deep Iris + Pure White Specular Catchlight)
  const scleraGeo = registry.track(new THREE.SphereGeometry(0.0285, 14, 10));
  const irisGeo = registry.track(new THREE.SphereGeometry(0.0175, 12, 8));
  const catchlightGeo = registry.track(new THREE.SphereGeometry(0.0068, 8, 6));
  const browGeo = registry.track(new THREE.CapsuleGeometry(0.0072, 0.042, 4, 8));
  const cheekGeo = registry.track(new THREE.SphereGeometry(0.028, 10, 8));

  for (const side of [-1, 1] as const) {
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1.12, 0.96, 0.56);
    sclera.position.set(side * 0.058, 0.020, 0.146);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1.0, 1.0, 0.54);
    iris.position.set(side * 0.058, 0.020, 0.158);
    headGroup.add(iris);

    const catchlight = new THREE.Mesh(catchlightGeo, catchlightMat);
    catchlight.position.set(side * 0.058 + 0.007, 0.027, 0.168);
    headGroup.add(catchlight);

    // Arched expressive eyebrows cleanly framing upper eyes
    const brow = new THREE.Mesh(browGeo, browMat);
    brow.rotation.z = Math.PI * 0.5 - side * 0.15;
    brow.rotation.y = side * 0.24;
    brow.position.set(side * 0.060, 0.062, 0.152);
    headGroup.add(brow);

    // Subtle rosy cheek warmth
    const cheek = new THREE.Mesh(cheekGeo, blushMat);
    cheek.scale.set(1.12, 0.72, 0.35);
    cheek.position.set(side * 0.088, -0.028, 0.132);
    headGroup.add(cheek);
  }

  // Sculpted Nose bridge + rounded tip
  const noseGeo = registry.track(new THREE.CapsuleGeometry(0.015, 0.028, 6, 10));
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.rotation.x = 0.26;
  nose.position.set(0, -0.010, 0.163);
  headGroup.add(nose);

  // Warm Expressive Smiling Mouth (upward U-curve cleanly hugging lower face)
  const smileGeo = registry.track(
    new THREE.TorusGeometry(0.032, 0.0068, 8, 16, Math.PI * 0.74),
  );
  const smile = new THREE.Mesh(smileGeo, lipMat);
  smile.position.set(0, -0.054, 0.148);
  smile.rotation.z = Math.PI * 1.13;
  smile.rotation.x = 0.24;
  headGroup.add(smile);

  return { headGroup, skinMat };
}

function buildAttendingCardiologist(
  registry: DisposableRegistry,
): CardiologistActor {
  const root = new THREE.Group();
  root.position.set(-2.86, -1.74, 0.84);
  root.rotation.y = 0.58;

  const coatMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: new THREE.Color(0x1e293b),
      emissiveIntensity: 0.17,
      roughness: 0.58,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const scrubsMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x0d9488,
      emissive: new THREE.Color(0x064e4b),
      emissiveIntensity: 0.28,
      roughness: 0.60,
      metalness: 0.04,
    }),
  );
  const pantsMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );
  const shoeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.45,
      metalness: 0.12,
    }),
  );
  const stethTubeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.36,
      metalness: 0.30,
    }),
  );
  const metalMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: new THREE.Color(0x334155),
      emissiveIntensity: 0.25,
      roughness: 0.20,
      metalness: 0.90,
    }),
  );
  const badgeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 0.95,
      roughness: 0.22,
    }),
  );
  const stylusTipMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.8,
      roughness: 0.12,
    }),
  );

  // Grounded Lower Body (Shoes + Trousers flush at y = 0 -> world y = -1.74)
  const shoeGeo = registry.track(new THREE.BoxGeometry(0.112, 0.075, 0.22));
  const legGeo = registry.track(new THREE.CylinderGeometry(0.086, 0.068, 0.96, 14));
  for (const side of [-1, 1] as const) {
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(side * 0.110, 0.038, 0.035);
    shoe.castShadow = true;
    root.add(shoe);

    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.set(side * 0.110, 0.54, 0);
    leg.castShadow = true;
    root.add(leg);
  }

  // Pelvis
  const pelvisGeo = registry.track(new THREE.CylinderGeometry(0.19, 0.20, 0.18, 16));
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.scale.set(1.04, 1.0, 0.68);
  pelvis.position.set(0, 1.04, 0);
  root.add(pelvis);

  // Articulated Upper Torso Group
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.08, 0);
  root.add(torsoGroup);

  // Inner Teal Surgical Scrubs Torso (clearly visible through front open coat!)
  const innerChestGeo = registry.track(new THREE.CylinderGeometry(0.205, 0.182, 0.68, 18));
  const innerChest = new THREE.Mesh(innerChestGeo, scrubsMat);
  innerChest.scale.set(1.04, 1.0, 0.68);
  innerChest.position.set(0, 0.36, 0.018);
  innerChest.castShadow = true;
  torsoGroup.add(innerChest);

  // Crisp White Physician Lab Coat — PARTED CLEANLY IN FRONT (+Z) to reveal teal scrubs!
  // In Three.js CylinderGeometry, theta = 0 is +Z, so thetaStart = 0.24*PI leaves the front open!
  const coatShellGeo = registry.track(
    new THREE.CylinderGeometry(0.228, 0.208, 0.72, 20, 1, false, Math.PI * 0.24, Math.PI * 1.52),
  );
  const coatShell = new THREE.Mesh(coatShellGeo, coatMat);
  coatShell.scale.set(1.06, 1.0, 0.76);
  coatShell.position.set(0, 0.36, -0.004);
  coatShell.castShadow = true;
  torsoGroup.add(coatShell);

  const coatSkirtGeo = registry.track(
    new THREE.CylinderGeometry(0.214, 0.268, 0.50, 20, 1, false, Math.PI * 0.24, Math.PI * 1.52),
  );
  const coatSkirt = new THREE.Mesh(coatSkirtGeo, coatMat);
  coatSkirt.scale.set(1.06, 1.0, 0.78);
  coatSkirt.position.set(0, -0.21, -0.004);
  coatSkirt.castShadow = true;
  torsoGroup.add(coatSkirt);

  // Tailored Shoulders & Crisp Folded Coat Lapels framing the Teal Scrubs V-neck
  const shoulderCapGeo = registry.track(new THREE.SphereGeometry(0.102, 14, 12));
  const lapelGeo = registry.track(new THREE.BoxGeometry(0.072, 0.36, 0.032));
  for (const side of [-1, 1] as const) {
    const shoulder = new THREE.Mesh(shoulderCapGeo, coatMat);
    shoulder.scale.set(1.1, 0.85, 0.90);
    shoulder.position.set(side * 0.23, 0.64, 0);
    shoulder.castShadow = true;
    torsoGroup.add(shoulder);

    const lapel = new THREE.Mesh(lapelGeo, coatMat);
    lapel.position.set(side * 0.145, 0.50, 0.145);
    lapel.rotation.z = side * 0.18;
    lapel.rotation.y = -side * 0.35;
    torsoGroup.add(lapel);
  }

  // Luminous MedCore Clinical ID Badge on Left Coat Pocket
  const badgeGeo = registry.track(new THREE.BoxGeometry(0.068, 0.090, 0.018));
  const badge = new THREE.Mesh(badgeGeo, badgeMat);
  badge.position.set(0.155, 0.42, 0.168);
  badge.rotation.y = 0.32;
  torsoGroup.add(badge);

  // Sculpted 3D Cardiology Stethoscope Draped Prominently Over Shoulders & Lapels
  const stethCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095, 0.28, 0.192),
    new THREE.Vector3(-0.115, 0.56, 0.162),
    new THREE.Vector3(-0.088, 0.72, 0.035),
    new THREE.Vector3(0.0, 0.74, -0.095),
    new THREE.Vector3(0.088, 0.72, 0.035),
    new THREE.Vector3(0.115, 0.56, 0.165),
    new THREE.Vector3(0.088, 0.30, 0.195),
  ]);
  const stethTubeGeo = registry.track(new THREE.TubeGeometry(stethCurve, 34, 0.017, 8, false));
  const stethTube = new THREE.Mesh(stethTubeGeo, stethTubeMat);
  torsoGroup.add(stethTube);

  const chestpieceGeo = registry.track(new THREE.CylinderGeometry(0.044, 0.046, 0.022, 18));
  const chestpiece = new THREE.Mesh(chestpieceGeo, metalMat);
  chestpiece.rotation.x = Math.PI * 0.5;
  chestpiece.position.set(0.088, 0.27, 0.205);
  torsoGroup.add(chestpiece);

  const earpieceGeo = registry.track(new THREE.SphereGeometry(0.022, 10, 8));
  const earpiece = new THREE.Mesh(earpieceGeo, metalMat);
  earpiece.position.set(-0.095, 0.26, 0.194);
  torsoGroup.add(earpiece);

  // Neck + Expressive Sculpted Head
  const headParts = buildExpressiveClinicianHead({
    registry,
    skinHex: 0xf2c9aa,
    hairHex: 0x1a1e29,
    lipHex: 0xd46f6a,
    hasBun: false,
  });
  const neckGeo = registry.track(new THREE.CylinderGeometry(0.056, 0.068, 0.14, 12));
  const neck = new THREE.Mesh(neckGeo, headParts.skinMat);
  neck.position.set(0, 0.75, 0.008);
  torsoGroup.add(neck);

  headParts.headGroup.position.set(0, 0.96, 0.02);
  torsoGroup.add(headParts.headGroup);

  // Articulated Arms (Inner +X holds Illuminated Diagnostic Stylus; Outer -X operates Console)
  const upperArmGeo = registry.track(new THREE.CylinderGeometry(0.064, 0.054, 0.34, 12));
  const forearmGeo = registry.track(new THREE.CylinderGeometry(0.054, 0.043, 0.32, 12));
  const handGeo = registry.track(new THREE.SphereGeometry(0.048, 10, 8));

  const innerArmPivot = new THREE.Group();
  innerArmPivot.position.set(0.25, 0.63, 0.02);
  torsoGroup.add(innerArmPivot);

  const innerUpper = new THREE.Mesh(upperArmGeo, coatMat);
  innerUpper.position.set(0, -0.17, 0);
  innerUpper.castShadow = true;
  innerArmPivot.add(innerUpper);

  const innerForearmPivot = new THREE.Group();
  innerForearmPivot.position.set(0, -0.34, 0);
  innerArmPivot.add(innerForearmPivot);

  const innerForearm = new THREE.Mesh(forearmGeo, coatMat);
  innerForearm.position.set(0, -0.16, 0);
  innerForearm.castShadow = true;
  innerForearmPivot.add(innerForearm);

  const innerHand = new THREE.Mesh(handGeo, headParts.skinMat);
  innerHand.scale.set(0.9, 1.15, 0.72);
  innerHand.position.set(0, -0.34, 0.01);
  innerForearmPivot.add(innerHand);

  // Illuminated Diagnostic Laser Stylus extending cleanly forward/inward from inner hand
  const stylusBodyGeo = registry.track(new THREE.CylinderGeometry(0.012, 0.016, 0.32, 10));
  const stylusBody = new THREE.Mesh(stylusBodyGeo, metalMat);
  stylusBody.rotation.x = Math.PI * 0.5;
  stylusBody.position.set(0, -0.35, 0.15);
  innerForearmPivot.add(stylusBody);

  const stylusTipGeo = registry.track(new THREE.SphereGeometry(0.022, 10, 8));
  const stylusTipMesh = new THREE.Mesh(stylusTipGeo, stylusTipMat);
  stylusTipMesh.position.set(0, -0.35, 0.32);
  innerForearmPivot.add(stylusTipMesh);

  const stylusTipObj = new THREE.Object3D();
  stylusTipObj.position.set(0, -0.35, 0.33);
  innerForearmPivot.add(stylusTipObj);

  // Outer Arm (local -X — operates Holographic Vitals Console)
  const outerArmPivot = new THREE.Group();
  outerArmPivot.position.set(-0.25, 0.63, 0.02);
  torsoGroup.add(outerArmPivot);

  const outerUpper = new THREE.Mesh(upperArmGeo, coatMat);
  outerUpper.position.set(0, -0.17, 0);
  outerUpper.castShadow = true;
  outerArmPivot.add(outerUpper);

  const outerForearmPivot = new THREE.Group();
  outerForearmPivot.position.set(0, -0.34, 0);
  outerArmPivot.add(outerForearmPivot);

  const outerForearm = new THREE.Mesh(forearmGeo, coatMat);
  outerForearm.position.set(0, -0.16, 0);
  outerForearm.castShadow = true;
  outerForearmPivot.add(outerForearm);

  const outerHand = new THREE.Mesh(handGeo, headParts.skinMat);
  outerHand.scale.set(0.9, 1.15, 0.72);
  outerHand.position.set(0, -0.34, 0.01);
  outerForearmPivot.add(outerHand);

  return {
    root,
    torsoGroup,
    headParts,
    innerArmPivot,
    innerForearmPivot,
    outerArmPivot,
    outerForearmPivot,
    stylusTipObj,
    stylusTipMat,
    badgeMat,
    coatMat,
  };
}

function buildIcuSpecialistNurse(
  registry: DisposableRegistry,
  tabletTexture: THREE.CanvasTexture,
): NurseActor {
  const root = new THREE.Group();
  root.position.set(2.86, -1.74, 0.84);
  root.rotation.y = -0.58;

  const scrubsTopMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      emissive: new THREE.Color(0x063d39),
      emissiveIntensity: 0.28,
      roughness: 0.56,
      metalness: 0.05,
    }),
  );
  const scrubsTrimMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: new THREE.Color(0x0d9488),
      emissiveIntensity: 0.20,
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  const scrubsPantsMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x115e59,
      roughness: 0.66,
      metalness: 0.04,
    }),
  );
  const shoeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.44,
      metalness: 0.08,
    }),
  );
  const tabletChassisMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.28,
      metalness: 0.82,
    }),
  );
  const tabletGlowRimMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 1.1,
      roughness: 0.2,
    }),
  );
  const tabletScreenMat = registry.track(
    new THREE.MeshBasicMaterial({
      map: tabletTexture,
    }),
  );
  const badgeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.9,
      roughness: 0.22,
    }),
  );

  // Grounded Legs & Clinical Shoes flush at y = 0 -> world y = -1.74
  const shoeGeo = registry.track(new THREE.BoxGeometry(0.105, 0.072, 0.205));
  const legGeo = registry.track(new THREE.CylinderGeometry(0.080, 0.064, 0.92, 14));
  for (const side of [-1, 1] as const) {
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(side * 0.100, 0.036, 0.032);
    shoe.castShadow = true;
    root.add(shoe);

    const leg = new THREE.Mesh(legGeo, scrubsPantsMat);
    leg.position.set(side * 0.100, 0.52, 0);
    leg.castShadow = true;
    root.add(leg);
  }

  // Pelvis
  const pelvisGeo = registry.track(new THREE.CylinderGeometry(0.180, 0.192, 0.18, 16));
  const pelvis = new THREE.Mesh(pelvisGeo, scrubsPantsMat);
  pelvis.scale.set(1.04, 1.0, 0.68);
  pelvis.position.set(0, 1.00, 0);
  root.add(pelvis);

  // Articulated Torso Group
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.04, 0);
  root.add(torsoGroup);

  const tunicGeo = registry.track(new THREE.CylinderGeometry(0.188, 0.178, 0.68, 18));
  const tunic = new THREE.Mesh(tunicGeo, scrubsTopMat);
  tunic.scale.set(1.04, 1.0, 0.66);
  tunic.position.set(0, 0.34, 0);
  tunic.castShadow = true;
  torsoGroup.add(tunic);

  // Crisp V-neck Surgical Scrub Collar Accent
  const collarGeo = registry.track(new THREE.TorusGeometry(0.082, 0.015, 8, 16));
  const collar = new THREE.Mesh(collarGeo, scrubsTrimMat);
  collar.rotation.x = Math.PI * 0.5 + 0.35;
  collar.position.set(0, 0.66, 0.04);
  torsoGroup.add(collar);

  const shoulderGeo = registry.track(new THREE.SphereGeometry(0.090, 12, 10));
  for (const side of [-1, 1] as const) {
    const shoulder = new THREE.Mesh(shoulderGeo, scrubsTopMat);
    shoulder.scale.set(1.08, 0.85, 0.88);
    shoulder.position.set(side * 0.21, 0.61, 0);
    shoulder.castShadow = true;
    torsoGroup.add(shoulder);
  }

  // Clinical ID Badge on right chest
  const badgeGeo = registry.track(new THREE.BoxGeometry(0.068, 0.088, 0.016));
  const badge = new THREE.Mesh(badgeGeo, badgeMat);
  badge.position.set(-0.115, 0.44, 0.142);
  badge.rotation.y = -0.22;
  torsoGroup.add(badge);

  // Neck + Expressive Sculpted Head (High Back Clinical Bun — 100% open face!)
  const headParts = buildExpressiveClinicianHead({
    registry,
    skinHex: 0xf4ccb0,
    hairHex: 0x261d19,
    lipHex: 0xd97378,
    hasBun: true,
    headbandHex: 0x14b8a6,
  });
  const neckGeo = registry.track(new THREE.CylinderGeometry(0.050, 0.062, 0.13, 12));
  const neck = new THREE.Mesh(neckGeo, headParts.skinMat);
  neck.position.set(0, 0.71, 0.008);
  torsoGroup.add(neck);

  headParts.headGroup.position.set(0, 0.92, 0.02);
  torsoGroup.add(headParts.headGroup);

  const sleeveGeo = registry.track(new THREE.CylinderGeometry(0.058, 0.050, 0.22, 12));
  const bareUpperGeo = registry.track(new THREE.CylinderGeometry(0.046, 0.042, 0.14, 12));
  const forearmGeo = registry.track(new THREE.CylinderGeometry(0.044, 0.037, 0.30, 12));
  const handGeo = registry.track(new THREE.SphereGeometry(0.044, 10, 8));

  // Outer Arm (local +X) holding Glowing Patient EHR Tablet facing viewer & nurse cleanly!
  const outerArmPivot = new THREE.Group();
  outerArmPivot.position.set(0.22, 0.60, 0.02);
  torsoGroup.add(outerArmPivot);

  const outerSleeve = new THREE.Mesh(sleeveGeo, scrubsTopMat);
  outerSleeve.position.set(0, -0.11, 0);
  outerSleeve.castShadow = true;
  outerArmPivot.add(outerSleeve);

  const outerBare = new THREE.Mesh(bareUpperGeo, headParts.skinMat);
  outerBare.position.set(0, -0.27, 0);
  outerArmPivot.add(outerBare);

  const outerForearmPivot = new THREE.Group();
  outerForearmPivot.position.set(0, -0.33, 0);
  outerArmPivot.add(outerForearmPivot);

  const outerForearm = new THREE.Mesh(forearmGeo, headParts.skinMat);
  outerForearm.position.set(0, -0.15, 0);
  outerForearmPivot.add(outerForearm);

  const outerHand = new THREE.Mesh(handGeo, headParts.skinMat);
  outerHand.scale.set(0.9, 1.1, 0.7);
  outerHand.position.set(0, -0.31, 0.01);
  outerForearmPivot.add(outerHand);

  // Glowing Patient EHR Tablet angled cleanly UP-FORWARD so luminous ECG screen shines visibly!
  const tabletGroup = new THREE.Group();
  tabletGroup.position.set(-0.08, -0.30, 0.14);
  // Counter-rotate relative to the bent forearm (~-1.45 rad X) so screen faces outward & up cleanly
  tabletGroup.rotation.set(1.08, 0.42, 0.05);
  outerForearmPivot.add(tabletGroup);

  const tabletBodyGeo = registry.track(new THREE.BoxGeometry(0.42, 0.28, 0.024));
  const tabletBody = new THREE.Mesh(tabletBodyGeo, tabletChassisMat);
  tabletBody.castShadow = true;
  tabletGroup.add(tabletBody);

  const tabletRimGeo = registry.track(new THREE.BoxGeometry(0.435, 0.295, 0.014));
  const tabletRim = new THREE.Mesh(tabletRimGeo, tabletGlowRimMat);
  tabletRim.position.z = 0.004;
  tabletGroup.add(tabletRim);

  const tabletScreenGeo = registry.track(new THREE.PlaneGeometry(0.38, 0.24));
  const tabletScreen = new THREE.Mesh(tabletScreenGeo, tabletScreenMat);
  tabletScreen.position.z = 0.015;
  tabletGroup.add(tabletScreen);

  // Inner Arm (local -X, closer to heart) — interacts with EHR tablet & overhead CT ring
  const innerArmPivot = new THREE.Group();
  innerArmPivot.position.set(-0.22, 0.60, 0.02);
  torsoGroup.add(innerArmPivot);

  const innerSleeve = new THREE.Mesh(sleeveGeo, scrubsTopMat);
  innerSleeve.position.set(0, -0.11, 0);
  innerSleeve.castShadow = true;
  innerArmPivot.add(innerSleeve);

  const innerBare = new THREE.Mesh(bareUpperGeo, headParts.skinMat);
  innerBare.position.set(0, -0.27, 0);
  innerArmPivot.add(innerBare);

  const innerForearmPivot = new THREE.Group();
  innerForearmPivot.position.set(0, -0.33, 0);
  innerArmPivot.add(innerForearmPivot);

  const innerForearm = new THREE.Mesh(forearmGeo, headParts.skinMat);
  innerForearm.position.set(0, -0.15, 0);
  innerForearmPivot.add(innerForearm);

  const innerHand = new THREE.Mesh(handGeo, headParts.skinMat);
  innerHand.scale.set(0.9, 1.1, 0.7);
  innerHand.position.set(0, -0.31, 0.01);
  innerForearmPivot.add(innerHand);

  return {
    root,
    torsoGroup,
    headParts,
    outerArmPivot,
    outerForearmPivot,
    innerArmPivot,
    innerForearmPivot,
    tabletGlowRimMat,
    badgeMat,
  };
}

/**
 * Builds the Wave 18 Living World clinical care actors, illuminated vitals pedestal console,
 * articulated overhead robotic monitor arm, volumetric 3D CT diagnostic laser scan halo,
 * live orbiting 3D ECG pulse beam, and emerald sinus stabilization rings.
 * Strictly ZERO PointLights and ZERO per-frame object allocations!
 */
export function buildLivingCardiacCareActors(): LivingCardiacCareRig {
  const registry = new DisposableRegistry();
  const group = new THREE.Group();

  // Pre-allocated scratch math objects (strictly zero allocations inside updateFrame)
  const _colCyan = new THREE.Color(0x22d3ee);
  const _colScan = new THREE.Color(0x38bdf8);
  const _colAmber = new THREE.Color(0xf59e0b);
  const _colEmerald = new THREE.Color(0x10b981);
  const _colTarget = new THREE.Color();
  const _vecStart = new THREE.Vector3();
  const _vecEnd = new THREE.Vector3(0.10, -0.02, 0.65); // LAD coronary artery anterior target
  const _vecDelta = new THREE.Vector3();
  const _vecMid = new THREE.Vector3();
  const _vecUp = new THREE.Vector3(0, 1, 0);
  const _quat = new THREE.Quaternion();
  const _orbPos = new THREE.Vector3();

  // ── 1. Extended Grounded Surgical Theater Floor Deck Apron ──
  const apronMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x0f1a2d,
      roughness: 0.56,
      metalness: 0.30,
    }),
  );
  const apronGeo = registry.track(new THREE.CylinderGeometry(4.75, 4.92, 0.08, 64));
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.set(0, -1.78, 0.18);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Subtle concentric cyan theater deck perimeter ring
  const deckRimMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const deckRimGeo = registry.track(new THREE.RingGeometry(3.68, 3.73, 72));
  const deckRimMesh = new THREE.Mesh(deckRimGeo, deckRimMat);
  deckRimMesh.rotation.x = -Math.PI * 0.5;
  deckRimMesh.position.set(0, -1.735, 0.18);
  group.add(deckRimMesh);

  // ── 2. Procedural Crisp CanvasTextures for Console, Tablet & Overhead Wing ──
  const consoleTexCtrl = createClinicalScreenTexture(registry, 'baseline', 'console');
  const tabletTexCtrl = createClinicalScreenTexture(registry, 'baseline', 'tablet');
  const overheadTexCtrl = createClinicalScreenTexture(registry, 'baseline', 'overhead');

  // ── 3. Sculpted 3D Attending Cardiologist (Left) & ICU Specialist Nurse (Right) ──
  const cardiologist = buildAttendingCardiologist(registry);
  group.add(cardiologist.root);

  const nurse = buildIcuSpecialistNurse(registry, tabletTexCtrl.texture);
  group.add(nurse.root);

  // ── 4. Illuminated Glass Surgical Vitals Console (Beside Attending Cardiologist) ──
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(-2.06, -1.74, 1.42);
  consoleGroup.rotation.y = 0.36;
  group.add(consoleGroup);

  const consoleMetalMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.30,
      metalness: 0.84,
    }),
  );
  const consoleBezelMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.26,
      metalness: 0.62,
    }),
  );
  const consoleBeaconMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 1.25,
      roughness: 0.18,
    }),
  );
  const consoleGlassFinMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.20,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const consoleScreenMat = registry.track(
    new THREE.MeshBasicMaterial({
      map: consoleTexCtrl.texture,
    }),
  );

  // Grounded console base + angled ergonomic column
  const conBaseGeo = registry.track(new THREE.CylinderGeometry(0.30, 0.36, 0.08, 24));
  const conBase = new THREE.Mesh(conBaseGeo, consoleMetalMat);
  conBase.position.y = 0.04;
  conBase.castShadow = true;
  conBase.receiveShadow = true;
  consoleGroup.add(conBase);

  const conPillarGeo = registry.track(new THREE.CylinderGeometry(0.064, 0.090, 0.88, 16));
  const conPillar = new THREE.Mesh(conPillarGeo, consoleMetalMat);
  conPillar.position.set(0, 0.48, -0.02);
  conPillar.rotation.x = 0.08;
  conPillar.castShadow = true;
  consoleGroup.add(conPillar);

  // Tilted Glass Console Deck + Screen + Glowing Status Beacon Crown
  const conDeskGroup = new THREE.Group();
  conDeskGroup.position.set(0, 0.92, 0.04);
  conDeskGroup.rotation.x = -0.52;
  consoleGroup.add(conDeskGroup);

  const conBodyGeo = registry.track(new THREE.BoxGeometry(0.76, 0.48, 0.055));
  const conBody = new THREE.Mesh(conBodyGeo, consoleBezelMat);
  conBody.castShadow = true;
  conDeskGroup.add(conBody);

  const conScreenGeo = registry.track(new THREE.PlaneGeometry(0.68, 0.40));
  const conScreen = new THREE.Mesh(conScreenGeo, consoleScreenMat);
  conScreen.position.z = 0.030;
  conDeskGroup.add(conScreen);

  const conBeaconGeo = registry.track(new THREE.BoxGeometry(0.74, 0.038, 0.048));
  const conBeacon = new THREE.Mesh(conBeaconGeo, consoleBeaconMat);
  conBeacon.position.set(0, 0.262, 0.014);
  conDeskGroup.add(conBeacon);

  // Translucent upright holographic glass projection fin rising cleanly from console top edge
  const conFinGeo = registry.track(new THREE.PlaneGeometry(0.64, 0.22));
  const conFin = new THREE.Mesh(conFinGeo, consoleGlassFinMat);
  conFin.position.set(0, 0.36, -0.04);
  conFin.rotation.x = 0.45;
  conDeskGroup.add(conFin);

  // ── 5. Articulated Overhead Robotic Precision Monitor Arm (Right-Rear) ──
  const armBaseGroup = new THREE.Group();
  armBaseGroup.position.set(2.36, -1.74, -1.22);
  group.add(armBaseGroup);

  const armTitaniumMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.86,
    }),
  );
  const armGlowMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.0,
      roughness: 0.2,
    }),
  );

  const armFlangeGeo = registry.track(new THREE.CylinderGeometry(0.24, 0.30, 0.14, 20));
  const armFlange = new THREE.Mesh(armFlangeGeo, armTitaniumMat);
  armFlange.position.y = 0.07;
  armFlange.castShadow = true;
  armBaseGroup.add(armFlange);

  const armMastGeo = registry.track(new THREE.CylinderGeometry(0.068, 0.088, 2.38, 16));
  const armMast = new THREE.Mesh(armMastGeo, armTitaniumMat);
  armMast.position.y = 1.28;
  armMast.castShadow = true;
  armBaseGroup.add(armMast);

  const armJointPivot = new THREE.Group();
  armJointPivot.position.set(0, 2.48, 0);
  armBaseGroup.add(armJointPivot);

  const jointDrumGeo = registry.track(new THREE.CylinderGeometry(0.105, 0.105, 0.16, 16));
  const jointDrum = new THREE.Mesh(jointDrumGeo, armTitaniumMat);
  jointDrum.rotation.z = Math.PI * 0.5;
  armJointPivot.add(jointDrum);

  const jointGlowGeo = registry.track(new THREE.TorusGeometry(0.108, 0.016, 8, 20));
  const jointGlow = new THREE.Mesh(jointGlowGeo, armGlowMat);
  jointGlow.rotation.y = Math.PI * 0.5;
  armJointPivot.add(jointGlow);

  // Horizontal upper boom reaching smoothly toward the heart-right airspace
  const upperBoomGeo = registry.track(new THREE.CylinderGeometry(0.048, 0.060, 0.92, 14));
  const upperBoom = new THREE.Mesh(upperBoomGeo, armTitaniumMat);
  upperBoom.rotation.z = 0.96;
  upperBoom.rotation.y = -0.58;
  upperBoom.position.set(-0.34, 0.22, 0.22);
  armJointPivot.add(upperBoom);

  // Precision Sensor Head + Curved Overhead Holographic Telemetry Monitor Wing
  const sensorHeadGroup = new THREE.Group();
  sensorHeadGroup.position.set(-0.68, 0.42, 0.48);
  sensorHeadGroup.rotation.y = -0.34;
  armJointPivot.add(sensorHeadGroup);

  const sensorCowlGeo = registry.track(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 16));
  const sensorCowl = new THREE.Mesh(sensorCowlGeo, consoleBezelMat);
  sensorCowl.rotation.z = 0.72;
  sensorHeadGroup.add(sensorCowl);

  const sensorLensGeo = registry.track(new THREE.TorusGeometry(0.112, 0.018, 8, 20));
  const sensorLens = new THREE.Mesh(sensorLensGeo, armGlowMat);
  sensorLens.rotation.y = Math.PI * 0.5;
  sensorLens.position.set(-0.08, -0.05, 0);
  sensorHeadGroup.add(sensorLens);

  const overheadBezelGeo = registry.track(new THREE.BoxGeometry(0.94, 0.58, 0.036));
  const overheadBezel = new THREE.Mesh(overheadBezelGeo, consoleBezelMat);
  overheadBezel.position.set(0.24, -0.34, 0.06);
  sensorHeadGroup.add(overheadBezel);

  const overheadScreenMat = registry.track(
    new THREE.MeshBasicMaterial({
      map: overheadTexCtrl.texture,
    }),
  );
  const overheadScreenGeo = registry.track(new THREE.PlaneGeometry(0.86, 0.50));
  const overheadScreen = new THREE.Mesh(overheadScreenGeo, overheadScreenMat);
  overheadScreen.position.set(0.24, -0.34, 0.082);
  sensorHeadGroup.add(overheadScreen);

  // ── 6. Volumetric 3D CT Diagnostic Scan Halo (Sweeps Vertically Across Beating Heart) ──
  const ctScanGroup = new THREE.Group();
  ctScanGroup.position.set(0.04, 0.15, 0.05);
  group.add(ctScanGroup);

  const ctOuterRingMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const ctLaserSheetMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.30,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const ctCurtainMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const ctInnerLaserMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.80,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const ctOuterTorusGeo = registry.track(new THREE.TorusGeometry(1.38, 0.025, 10, 64));
  const ctOuterRing = new THREE.Mesh(ctOuterTorusGeo, ctOuterRingMat);
  ctOuterRing.rotation.x = Math.PI * 0.5;
  ctScanGroup.add(ctOuterRing);

  const ctUpperRimGeo = registry.track(new THREE.TorusGeometry(1.38, 0.011, 8, 64));
  const ctUpperRim = new THREE.Mesh(ctUpperRimGeo, ctInnerLaserMat);
  ctUpperRim.rotation.x = Math.PI * 0.5;
  ctUpperRim.position.y = 0.22;
  ctScanGroup.add(ctUpperRim);

  const ctLowerRim = new THREE.Mesh(ctUpperRimGeo, ctInnerLaserMat);
  ctLowerRim.rotation.x = Math.PI * 0.5;
  ctLowerRim.position.y = -0.22;
  ctScanGroup.add(ctLowerRim);

  // Volumetric translucent CT scan band cylinder
  const ctCurtainGeo = registry.track(
    new THREE.CylinderGeometry(1.38, 1.38, 0.44, 56, 1, true),
  );
  const ctCurtain = new THREE.Mesh(ctCurtainGeo, ctCurtainMat);
  ctScanGroup.add(ctCurtain);

  const ctSheetGeo = registry.track(new THREE.RingGeometry(0.80, 1.37, 64));
  const ctSheet = new THREE.Mesh(ctSheetGeo, ctLaserSheetMat);
  ctSheet.rotation.x = -Math.PI * 0.5;
  ctScanGroup.add(ctSheet);

  const ctInnerGeo = registry.track(new THREE.TorusGeometry(1.04, 0.012, 8, 64));
  const ctInnerRing = new THREE.Mesh(ctInnerGeo, ctInnerLaserMat);
  ctInnerRing.rotation.x = Math.PI * 0.5;
  ctScanGroup.add(ctInnerRing);

  // 4 rotating laser emitter reticle pods on the CT scan ring
  const ctPodGeo = registry.track(new THREE.BoxGeometry(0.085, 0.044, 0.12));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const pod = new THREE.Mesh(ctPodGeo, ctOuterRingMat);
    pod.position.set(Math.cos(a) * 1.38, 0, Math.sin(a) * 1.38);
    pod.rotation.y = -a;
    ctScanGroup.add(pod);
  }

  // Focused Stylus-to-LAD Diagnostic Laser Beam (activates briskly during 3D CT Scan phase)
  const stylusBeamMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const stylusBeamGeo = registry.track(new THREE.CylinderGeometry(0.011, 0.018, 1.0, 8));
  const stylusBeamMesh = new THREE.Mesh(stylusBeamGeo, stylusBeamMat);
  stylusBeamMesh.visible = false;
  group.add(stylusBeamMesh);

  // Target reticle ring on LAD coronary artery during CT Scan
  const ladReticleMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const ladReticleGeo = registry.track(new THREE.RingGeometry(0.095, 0.145, 28));
  const ladReticleMesh = new THREE.Mesh(ladReticleGeo, ladReticleMat);
  ladReticleMesh.position.copy(_vecEnd);
  group.add(ladReticleMesh);

  // ── 7. Live Orbiting 3D ECG Wave Pulse Beam Around Cardiac Twin ──
  const ecgOrbitGroup = new THREE.Group();
  ecgOrbitGroup.position.set(0.04, 0.02, 0.05);
  ecgOrbitGroup.rotation.set(0.16, 0, -0.10);
  group.add(ecgOrbitGroup);

  const ecgPoints: THREE.Vector3[] = [];
  const ECG_RING_PTS = 96;
  const ECG_RING_RADIUS = 1.50;
  for (let i = 0; i < ECG_RING_PTS; i++) {
    const u = i / ECG_RING_PTS;
    const ang = u * Math.PI * 2;
    const localBeat = (u * 2) % 1;
    let spikeY = 0;
    if (localBeat > 0.16 && localBeat < 0.24) {
      spikeY = 0.055 * Math.sin(((localBeat - 0.16) / 0.08) * Math.PI);
    } else if (localBeat >= 0.34 && localBeat < 0.38) {
      spikeY = -0.055;
    } else if (localBeat >= 0.38 && localBeat < 0.42) {
      spikeY = 0.25;
    } else if (localBeat >= 0.42 && localBeat < 0.46) {
      spikeY = -0.085;
    } else if (localBeat >= 0.56 && localBeat < 0.70) {
      spikeY = 0.082 * Math.sin(((localBeat - 0.56) / 0.14) * Math.PI);
    }
    ecgPoints.push(
      new THREE.Vector3(
        Math.cos(ang) * ECG_RING_RADIUS,
        spikeY,
        Math.sin(ang) * ECG_RING_RADIUS,
      ),
    );
  }
  const ecgCurve = new THREE.CatmullRomCurve3(ecgPoints, true);
  const ecgTubeGeo = registry.track(new THREE.TubeGeometry(ecgCurve, 128, 0.013, 6, true));
  const ecgTubeMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const ecgTubeMesh = new THREE.Mesh(ecgTubeGeo, ecgTubeMat);
  ecgOrbitGroup.add(ecgTubeMesh);

  // Traveling glowing telemetry pulse orb racing along the 3D ECG ring
  const pulseOrbMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const pulseAuraMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const pulseOrbMesh = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.046, 10, 8)),
    pulseOrbMat,
  );
  const pulseAuraMesh = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.098, 10, 8)),
    pulseAuraMat,
  );
  pulseOrbMesh.add(pulseAuraMesh);
  ecgOrbitGroup.add(pulseOrbMesh);

  // ── 8. Emerald Sinus Stabilization Confirmation Halo (Phase 4) ──
  const stabHaloGroup = new THREE.Group();
  stabHaloGroup.position.set(0.04, 0.08, 0.05);
  group.add(stabHaloGroup);

  const stabMatA = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const stabMatB = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const stabRingA = new THREE.Mesh(
    registry.track(new THREE.RingGeometry(1.06, 1.24, 64)),
    stabMatA,
  );
  stabRingA.rotation.x = -Math.PI * 0.5;
  stabHaloGroup.add(stabRingA);

  const stabRingB = new THREE.Mesh(
    registry.track(new THREE.RingGeometry(1.12, 1.26, 64)),
    stabMatB,
  );
  stabRingB.rotation.set(-Math.PI * 0.5 + 0.24, 0, 0.18);
  stabHaloGroup.add(stabRingB);

  // Smooth damped animation channels (responsive yet silky between phases)
  let smoothDocLean = 0.08;
  let smoothStylusAim = 0.22;
  let smoothNurseLean = 0.06;
  let smoothScanWeight = 0.16;
  let smoothStabWeight = 0.0;
  let lastPhaseSeen: ClinicalActivityPhaseId | null = null;

  const updateFrame: LivingCardiacCareRig['updateFrame'] = ({
    pose,
    lightingPreset,
    timeSec,
    dtSec,
  }) => {
    const dt = Math.max(0, Math.min(0.05, dtSec));
    const lerpAlpha = dt > 0 ? 1 - Math.exp(-11.0 * dt) : 1;

    smoothDocLean += (pose.cardiologist.leanForward - smoothDocLean) * lerpAlpha;
    smoothStylusAim += (pose.cardiologist.stylusAimWeight - smoothStylusAim) * lerpAlpha;
    smoothNurseLean += (pose.nurse.leanForward - smoothNurseLean) * lerpAlpha;
    smoothScanWeight += (pose.ctScanHalo.activeWeight - smoothScanWeight) * lerpAlpha;
    smoothStabWeight += (pose.stabilizationHalo.activeWeight - smoothStabWeight) * lerpAlpha;

    // 1. Update procedural clinical screen CanvasTextures ONLY on phase change (0 per-frame GC!)
    if (lastPhaseSeen !== pose.phase) {
      lastPhaseSeen = pose.phase;
      consoleTexCtrl.redraw(pose.consoleBeacon.screenMode);
      tabletTexCtrl.redraw(pose.consoleBeacon.screenMode);
      overheadTexCtrl.redraw(pose.consoleBeacon.screenMode);
    }

    // 2. Adapt lighting warmth cleanly between Obsidian Lab Dark & Sterile Daylight OR
    const isDaylight = lightingPreset === 'daylight';
    apronMat.color.setHex(isDaylight ? 0xcfdbe8 : 0x0e192c);
    const skinEmissive = isDaylight ? 0.08 : 0.25;
    cardiologist.headParts.skinMat.emissiveIntensity = skinEmissive;
    nurse.headParts.skinMat.emissiveIntensity = skinEmissive;
    cardiologist.coatMat.emissiveIntensity = isDaylight ? 0.05 : 0.18;

    // 3. Animate Attending Cardiologist (Breathing, Lean, Head Gaze, Stylus Aim, Console Operation)
    const docBreathe = pose.cardiologist.breathing;
    cardiologist.torsoGroup.position.y = 1.08 + docBreathe * 0.016;
    cardiologist.torsoGroup.rotation.x = smoothDocLean;
    cardiologist.torsoGroup.rotation.z = -0.022 * Math.sin(timeSec * 0.9);

    cardiologist.headParts.headGroup.rotation.y = pose.cardiologist.headYaw;
    cardiologist.headParts.headGroup.rotation.x =
      pose.cardiologist.headPitch + pose.cardiologist.nodWeight * 0.08;

    // Inner arm (+X): angles clearly inward across toward beating heart & LAD during 3D CT Scan!
    const stylusLiftRad = 0.56 + smoothStylusAim * 0.62 + Math.sin(timeSec * 1.9) * 0.04;
    cardiologist.innerArmPivot.rotation.x = -stylusLiftRad;
    cardiologist.innerArmPivot.rotation.z = 0.22 + smoothStylusAim * 0.58;
    cardiologist.innerForearmPivot.rotation.x = -0.78 + smoothStylusAim * 0.56;

    // Outer arm (-X): operates holographic vitals console controls
    const consoleTap = Math.sin(timeSec * 4.2) * 0.07 * pose.cardiologist.consoleTapWeight;
    cardiologist.outerArmPivot.rotation.x = -0.62 - smoothDocLean * 0.42 + consoleTap;
    cardiologist.outerArmPivot.rotation.z = -0.14;
    cardiologist.outerForearmPivot.rotation.x = -0.70 + consoleTap * 0.8;

    // 4. Animate ICU Specialist Nurse (Breathing, Lean, Glowing EHR Tablet & Scan Inspection)
    const nurseBreathe = pose.nurse.breathing;
    nurse.torsoGroup.position.y = 1.04 + nurseBreathe * 0.014;
    nurse.torsoGroup.rotation.x = smoothNurseLean;

    nurse.headParts.headGroup.rotation.y = pose.nurse.headYaw;
    nurse.headParts.headGroup.rotation.x = pose.nurse.headPitch;

    // Outer arm (+X) cradling glowing Patient EHR Tablet cleanly in view
    nurse.outerArmPivot.rotation.x = -0.54 - pose.nurse.tabletRaise * 0.16;
    nurse.outerArmPivot.rotation.z = -0.10;
    nurse.outerForearmPivot.rotation.x = -0.84;

    // Inner arm (-X) tapping tablet OR gesturing up toward overhead CT scan ring
    const nurseScanLift = pose.nurse.scanCheckWeight;
    nurse.innerArmPivot.rotation.x =
      -0.62 - nurseScanLift * 0.36 + Math.sin(timeSec * 2.6) * 0.05;
    nurse.innerArmPivot.rotation.z = -0.12 - nurseScanLift * 0.16;
    nurse.innerForearmPivot.rotation.x = -0.72 + nurseScanLift * 0.22;

    // 5. Phase-Synced Color Palette (Cyan / Electric Scan / Alert Amber / Emerald Restored)
    if (pose.ecgOrbit.colorMode === 'amber') {
      _colTarget.copy(_colAmber);
    } else if (pose.ecgOrbit.colorMode === 'emerald') {
      _colTarget.copy(_colEmerald);
    } else if (pose.ecgOrbit.colorMode === 'scan') {
      _colTarget.copy(_colScan);
    } else {
      _colTarget.copy(_colCyan);
    }

    // Console status beacon bar, Nurse tablet rim & holographic glass fin
    consoleBeaconMat.color.copy(_colTarget);
    consoleBeaconMat.emissive.copy(_colTarget);
    consoleBeaconMat.emissiveIntensity =
      pose.consoleBeacon.alertPulse > 0.01
        ? 0.55 + 1.85 * pose.consoleBeacon.alertPulse
        : 0.90 + 0.55 * pose.consoleBeacon.emeraldConfirm;
    consoleGlassFinMat.color.copy(_colTarget);
    consoleGlassFinMat.opacity =
      pose.consoleBeacon.alertPulse > 0.01
        ? 0.16 + 0.20 * pose.consoleBeacon.alertPulse
        : 0.18 + 0.12 * smoothScanWeight;

    cardiologist.stylusTipMat.color.copy(_colTarget);
    cardiologist.stylusTipMat.emissive.copy(_colTarget);
    cardiologist.stylusTipMat.emissiveIntensity = 1.1 + smoothStylusAim * 1.6;
    cardiologist.badgeMat.emissive.copy(_colTarget);
    nurse.badgeMat.emissive.copy(_colTarget);
    nurse.tabletGlowRimMat.color.copy(_colTarget);
    nurse.tabletGlowRimMat.emissive.copy(_colTarget);

    // 6. Articulated Overhead Precision Robotic Monitor Arm
    armJointPivot.rotation.x = pose.overheadArm.pitchOffset;
    armJointPivot.rotation.y = pose.overheadArm.yawOffset;
    armGlowMat.color.copy(_colTarget);
    armGlowMat.emissive.copy(_colTarget);
    armGlowMat.emissiveIntensity = 0.65 + 0.95 * pose.overheadArm.sensorGlow;

    // 7. Volumetric 3D CT Diagnostic Scan Halo + Stylus Laser Lock on LAD Coronary Artery
    ctScanGroup.position.y = pose.ctScanHalo.sweepY;
    ctScanGroup.rotation.y = pose.ctScanHalo.ringSpinAngle;
    const scanVis = Math.max(0, Math.min(1, smoothScanWeight));
    ctOuterRingMat.color.copy(_colTarget);
    ctOuterRingMat.opacity = 0.14 + scanVis * 0.80;
    ctLaserSheetMat.color.copy(_colTarget);
    ctLaserSheetMat.opacity = 0.02 + scanVis * 0.28 * pose.ctScanHalo.laserIntensity;
    ctCurtainMat.color.copy(_colTarget);
    ctCurtainMat.opacity = scanVis * 0.17 * pose.ctScanHalo.laserIntensity;
    ctInnerLaserMat.color.copy(_colTarget);
    ctInnerLaserMat.opacity = 0.10 + scanVis * 0.78;
    ctCurtain.visible = scanVis > 0.25;
    ctUpperRim.visible = scanVis > 0.25;
    ctLowerRim.visible = scanVis > 0.25;

    // Orient luminous translucent stylus pointer beam cleanly from Cardiologist's stylus tip to LAD artery
    const beamStrength = Math.max(0, (smoothStylusAim - 0.35) / 0.65);
    if (beamStrength > 0.04) {
      cardiologist.root.updateMatrixWorld(true);
      cardiologist.stylusTipObj.getWorldPosition(_vecStart);
      _vecDelta.subVectors(_vecEnd, _vecStart);
      const len = _vecDelta.length();
      if (len > 0.1) {
        _vecMid.addVectors(_vecStart, _vecEnd).multiplyScalar(0.5);
        stylusBeamMesh.position.copy(_vecMid);
        stylusBeamMesh.scale.set(1, len, 1);
        _vecDelta.divideScalar(len);
        _quat.setFromUnitVectors(_vecUp, _vecDelta);
        stylusBeamMesh.quaternion.copy(_quat);
        stylusBeamMat.color.copy(_colScan);
        stylusBeamMat.opacity = beamStrength * 0.72;
        stylusBeamMesh.visible = true;
      }
      ladReticleMat.opacity = beamStrength * (0.72 + 0.25 * Math.sin(timeSec * 7.5));
      ladReticleMesh.rotation.z = timeSec * 1.4;
      ladReticleMesh.visible = true;
    } else {
      stylusBeamMesh.visible = false;
      ladReticleMesh.visible = false;
    }

    // 8. Live Orbiting 3D ECG Wave Pulse Beam & Traveling Pulse Comet
    ecgOrbitGroup.rotation.y = pose.ecgOrbit.orbitAngle;
    ecgTubeMat.color.copy(_colTarget);
    ecgTubeMat.opacity = 0.48 + 0.34 * pose.ecgOrbit.glowIntensity;
    pulseAuraMat.color.copy(_colTarget);
    ecgCurve.getPointAt(pose.ecgOrbit.pulsePhase, _orbPos);
    pulseOrbMesh.position.copy(_orbPos);
    const orbScale = 0.92 + 0.28 * Math.sin(timeSec * 9.0);
    pulseOrbMesh.scale.setScalar(orbScale);

    // 9. Emerald Sinus Stabilization Confirmation Halo (Phase 4)
    if (smoothStabWeight > 0.03) {
      stabHaloGroup.visible = true;
      const wpA = pose.stabilizationHalo.wavePhase;
      const wpB = (wpA + 0.5) % 1;
      const scaleA = 0.85 + wpA * 0.72;
      const scaleB = 0.85 + wpB * 0.72;
      stabRingA.scale.setScalar(scaleA);
      stabRingB.scale.setScalar(scaleB);
      stabMatA.opacity = smoothStabWeight * (1 - wpA) * 0.64;
      stabMatB.opacity = smoothStabWeight * (1 - wpB) * 0.56;
      stabHaloGroup.rotation.y = timeSec * 0.45;
    } else {
      stabHaloGroup.visible = false;
    }
  };

  const dispose = () => {
    registry.disposeAll();
  };

  return {
    group,
    updateFrame,
    dispose,
  };
}
