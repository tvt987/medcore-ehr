import * as THREE from 'three';
import {
  ANATOMY_HOTSPOTS,
  type AnatomyHotspotId,
  type CardiacCycleSample,
  type CardiacRhythmId,
  type DefibState,
} from '../engines/cardiacCodeBlueEngine';

export interface CardiacSceneRig {
  rootGroup: THREE.Group;
  heartGroup: THREE.Group;
  ventricleMesh: THREE.Mesh;
  ventricleGeo: THREE.BufferGeometry;
  ventricleBasePositions: Float32Array;
  ventricleApexWeights: Float32Array;
  ventricleSqueezeWeights: Float32Array;
  rightAtriumGroup: THREE.Group;
  leftAtriumGroup: THREE.Group;
  aortaGroup: THREE.Group;
  pulmonaryGroup: THREE.Group;
  venaCavaGroup: THREE.Group;
  myocardiumMat: THREE.MeshPhysicalMaterial;
  atriaMat: THREE.MeshPhysicalMaterial;
  aortaMat: THREE.MeshPhysicalMaterial;
  venousMat: THREE.MeshPhysicalMaterial;
  coronaryArteryMat: THREE.MeshPhysicalMaterial;
  coronaryVeinMat: THREE.MeshPhysicalMaterial;
  saNodeMesh: THREE.Mesh;
  saNodeHalo: THREE.Mesh;
  avNodeMesh: THREE.Mesh;
  avNodeHalo: THREE.Mesh;
  conductionTractMat: THREE.MeshStandardMaterial;
  purkinjeMat: THREE.MeshStandardMaterial;
  conductionOrbs: Array<{
    mesh: THREE.Mesh;
    curve: THREE.CatmullRomCurve3;
    phaseStart: number;
    phaseEnd: number;
  }>;
  sternumPaddle: THREE.Group;
  apexPaddle: THREE.Group;
  paddleLedMat: THREE.MeshStandardMaterial;
  paddlePlateMat: THREE.MeshStandardMaterial;
  lightningGroup: THREE.Group;
  lightningBolts: Array<{
    line: THREE.Line;
    positions: Float32Array;
    coreMat: THREE.LineBasicMaterial;
    jitterScale: number;
    phaseOffset: number;
  }>;
  lightningCoreTube: THREE.Mesh;
  lightningCoreTubeMat: THREE.MeshBasicMaterial;
  shockwaveRing: THREE.Mesh;
  shockwaveMat: THREE.MeshBasicMaterial;
  statusHaloRing: THREE.Mesh;
  statusHaloMat: THREE.MeshBasicMaterial;
  hotspotMeshes: Map<AnatomyHotspotId, THREE.Mesh>;
  hotspotHitTargets: THREE.Mesh[];
  conductionFlashLight: THREE.PointLight;
  shockFlashLight: THREE.PointLight;
  updateFrame: (params: {
    cycle: CardiacCycleSample;
    rhythm: CardiacRhythmId;
    defibState: DefibState;
    chargeProgress: number;
    shockArcIntensity: number;
    perfusionNorm: number;
    xrayMode: boolean;
    showHotspots: boolean;
    selectedHotspot: AnatomyHotspotId | null;
    roscActive: boolean;
    timeSec: number;
  }) => void;
  dispose: () => void;
}

/**
 * Evaluates sculpted anatomical ventricular surface position from unit sphere coords (ux, uy, uz).
 * Guarantees smooth C-infinity curvature with oblique left-anterior apex, fuller LV lateral wall,
 * and a clean anterior interventricular sulcus for the LAD coronary artery.
 */
function sculptVentricleVertex(ux: number, uy: number, uz: number): THREE.Vector3 {
  const t = (uy + 1) * 0.5;
  const y = uy * 0.9 - 0.34; // spans -1.24 (apex) to +0.56 (AV sulcus base)

  const apexTaper = 0.17 + 0.83 * Math.pow(t, 0.54);
  const baseTaper = t > 0.76 ? 1 - 0.14 * Math.pow((t - 0.76) / 0.24, 1.45) : 1;
  const radiusScale = apexTaper * baseTaper;

  const leftFullness = ux > 0 ? 1.09 + 0.1 * Math.sin(t * Math.PI) : 0.96;
  const zDepth = 0.82 + 0.08 * Math.sin(t * Math.PI);

  // Subtle anterior interventricular sulcus running diagonally toward cardiac apex
  const sulcusCenterX = -0.14 + 0.36 * (1 - t);
  const approxX = ux * radiusScale * leftFullness;
  const dAnterior = approxX - sulcusCenterX;
  const anteriorSulcus =
    uz > 0.05
      ? -0.062 *
        Math.exp(-(dAnterior * dAnterior) / 0.038) *
        Math.pow(uz, 1.2) *
        Math.sin(t * Math.PI)
      : 0;

  // Subtle posterior interventricular sulcus
  const dPosterior = approxX - (-0.04 + 0.2 * (1 - t));
  const posteriorSulcus =
    uz < -0.15
      ? -0.044 *
        Math.exp(-(dPosterior * dPosterior) / 0.048) *
        Math.pow(-uz, 1.2) *
        Math.sin(t * Math.PI)
      : 0;

  const contour =
    1 +
    0.015 * Math.sin(uy * 5.0 + ux * 2.4) +
    anteriorSulcus +
    posteriorSulcus;

  const apexShiftX = 0.38 * Math.pow(1 - t, 1.38);
  const apexShiftZ = 0.14 * Math.pow(1 - t, 1.25);

  const x = ux * 0.92 * radiusScale * leftFullness * contour + apexShiftX;
  const z = uz * 0.9 * radiusScale * zDepth * contour + apexShiftZ;

  return new THREE.Vector3(x, y, z);
}

function sampleVentricleSurface(
  ux: number,
  uy: number,
  uz: number,
  normalOffset = 0.016
): THREE.Vector3 {
  const len = Math.hypot(ux, uy, uz) || 1;
  const nx = ux / len;
  const ny = uy / len;
  const nz = uz / len;
  const p = sculptVentricleVertex(nx, ny, nz);
  return p.add(
    new THREE.Vector3(nx * normalOffset, ny * normalOffset * 0.35, nz * normalOffset)
  );
}

/**
 * Generates an anatomically tapered tubular vessel geometry from radiusStart -> radiusEnd
 * along a smooth CatmullRomCurve3 (eliminates uniform yarn-like appearance on coronary branches).
 */
function createTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radiusStart: number,
  radiusEnd: number,
  radialSegments = 10
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertices: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    curve.getPointAt(u, P);
    const radius = radiusStart + (radiusEnd - radiusStart) * Math.pow(u, 0.85);
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sinV = Math.sin(v);
      const cosV = -Math.cos(v);

      N.x = cosV * normal.x + sinV * binormal.x;
      N.y = cosV * normal.y + sinV * binormal.y;
      N.z = cosV * normal.z + sinV * binormal.z;
      N.normalize();

      vertices.push(P.x + radius * N.x, P.y + radius * N.y, P.z + radius * N.z);
      normals.push(N.x, N.y, N.z);
    }
  }

  for (let i = 1; i <= tubularSegments; i++) {
    for (let j = 1; j <= radialSegments; j++) {
      const a = (radialSegments + 1) * (i - 1) + (j - 1);
      const b = (radialSegments + 1) * i + (j - 1);
      const c = (radialSegments + 1) * i + j;
      const d = (radialSegments + 1) * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function createVesselWithRim(
  points: THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  lumenMaterial: THREE.Material,
  tubularSegments = 36,
  addEndCap = true
): THREE.Group {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points);
  const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, 22, false);
  const tubeMesh = new THREE.Mesh(tubeGeo, material);
  group.add(tubeMesh);

  if (addEndCap && points.length >= 2) {
    const endPoint = curve.getPoint(1);
    const endTangent = curve.getTangent(1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      endTangent
    );

    const rimGeo = new THREE.TorusGeometry(radius * 0.92, radius * 0.14, 12, 24);
    const rimMesh = new THREE.Mesh(rimGeo, material);
    rimMesh.position.copy(endPoint);
    rimMesh.quaternion.copy(quat);
    group.add(rimMesh);

    const lumenGeo = new THREE.CircleGeometry(radius * 0.82, 20);
    const lumenMesh = new THREE.Mesh(lumenGeo, lumenMaterial);
    lumenMesh.position.copy(endPoint).addScaledVector(endTangent, -0.008);
    lumenMesh.quaternion.copy(quat);
    group.add(lumenMesh);
  }

  return group;
}

/**
 * Generates an inline procedural biomedical softbox environment map via PMREMGenerator.
 * Gives MeshPhysicalMaterial crisp specular reflections with ZERO external HDRI requests (strict CSP safe).
 */
export function buildClinicalStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06101e);

  const softboxMat1 = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const softbox1 = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), softboxMat1);
  softbox1.position.set(5.5, 6.2, 5.2);
  softbox1.lookAt(0, 0, 0);
  envScene.add(softbox1);

  const softboxMat2 = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const softbox2 = new THREE.Mesh(new THREE.PlaneGeometry(9, 8), softboxMat2);
  softbox2.position.set(-6, 3.5, -4);
  softbox2.lookAt(0, 0, 0);
  envScene.add(softbox2);

  const softboxMat3 = new THREE.MeshBasicMaterial({ color: 0xfb7185 });
  const softbox3 = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), softboxMat3);
  softbox3.position.set(1, -5, 4);
  softbox3.lookAt(0, 0, 0);
  envScene.add(softbox3);

  const rt = pmrem.fromScene(envScene, 0.04);
  softbox1.geometry.dispose();
  softboxMat1.dispose();
  softbox2.geometry.dispose();
  softboxMat2.dispose();
  softbox3.geometry.dispose();
  softboxMat3.dispose();
  pmrem.dispose();

  return rt.texture;
}

export function buildCardiacSceneRig(): CardiacSceneRig {
  const rootGroup = new THREE.Group();
  const heartGroup = new THREE.Group();
  rootGroup.add(heartGroup);

  // ── 1. Biomedical Glass-Tissue PBR Materials ───────────────────────────────
  const myocardiumMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xbe123c),
    emissive: new THREE.Color(0x3b0716),
    emissiveIntensity: 0.36,
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.96,
    clearcoatRoughness: 0.14,
    sheen: 0.6,
    sheenRoughness: 0.32,
    sheenColor: new THREE.Color(0xfda4af),
    transparent: true,
    opacity: 0.78,
    depthWrite: true,
  });

  const atriaMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xa61538),
    emissive: new THREE.Color(0x310714),
    emissiveIntensity: 0.34,
    roughness: 0.26,
    metalness: 0.05,
    clearcoat: 0.9,
    clearcoatRoughness: 0.18,
    sheen: 0.5,
    sheenColor: new THREE.Color(0xfda4af),
    transparent: true,
    opacity: 0.8,
    depthWrite: true,
  });

  const aortaMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xdc2646),
    emissive: new THREE.Color(0x450a18),
    emissiveIntensity: 0.34,
    roughness: 0.2,
    metalness: 0.06,
    clearcoat: 0.96,
    clearcoatRoughness: 0.13,
    transparent: true,
    opacity: 0.92,
    depthWrite: true,
  });

  const venousMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x1d4ed8),
    emissive: new THREE.Color(0x0b1f5c),
    emissiveIntensity: 0.44,
    roughness: 0.22,
    metalness: 0.08,
    clearcoat: 0.92,
    clearcoatRoughness: 0.15,
    sheen: 0.48,
    sheenColor: new THREE.Color(0x7dd3fc),
    transparent: true,
    opacity: 0.88,
    depthWrite: true,
  });

  const lumenDarkMat = new THREE.MeshBasicMaterial({
    color: 0x09050e,
    side: THREE.DoubleSide,
  });

  const coronaryArteryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xf43f5e),
    emissive: new THREE.Color(0xe11d48),
    emissiveIntensity: 0.65,
    roughness: 0.18,
    metalness: 0.08,
    clearcoat: 0.95,
    transparent: true,
    opacity: 0.96,
  });

  const coronaryVeinMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x38bdf8),
    emissive: new THREE.Color(0x0284c7),
    emissiveIntensity: 0.42,
    roughness: 0.26,
    metalness: 0.08,
    clearcoat: 0.85,
    transparent: true,
    opacity: 0.78,
  });

  // ── 2. Sculpted Ventricular Myocardium (Left & Right Ventricles) ───────────
  const ventricleGeo = new THREE.SphereGeometry(1, 72, 54);
  const posAttr = ventricleGeo.attributes.position as THREE.BufferAttribute;
  const vertexCount = posAttr.count;
  const ventricleBasePositions = new Float32Array(vertexCount * 3);
  const ventricleApexWeights = new Float32Array(vertexCount);
  const ventricleSqueezeWeights = new Float32Array(vertexCount);

  for (let i = 0; i < vertexCount; i++) {
    const ux = posAttr.getX(i);
    const uy = posAttr.getY(i);
    const uz = posAttr.getZ(i);
    const sculpted = sculptVentricleVertex(ux, uy, uz);
    posAttr.setXYZ(i, sculpted.x, sculpted.y, sculpted.z);
    ventricleBasePositions[i * 3] = sculpted.x;
    ventricleBasePositions[i * 3 + 1] = sculpted.y;
    ventricleBasePositions[i * 3 + 2] = sculpted.z;

    const t = (uy + 1) * 0.5;
    ventricleApexWeights[i] = Math.pow(1 - t, 1.25);
    ventricleSqueezeWeights[i] = Math.sin(t * Math.PI) * 0.85 + (1 - t) * 0.25;
  }
  ventricleGeo.computeVertexNormals();

  const ventricleMesh = new THREE.Mesh(ventricleGeo, myocardiumMat);
  ventricleMesh.renderOrder = 3;
  heartGroup.add(ventricleMesh);

  // ── 3. Right Atrium & Auricle (Seamlessly nested into upper right base) ────
  const rightAtriumGroup = new THREE.Group();
  rightAtriumGroup.position.set(-0.52, 0.44, 0.02);

  const raBodyGeo = new THREE.SphereGeometry(0.46, 36, 28);
  raBodyGeo.scale(0.92, 1.08, 0.86);
  const raBody = new THREE.Mesh(raBodyGeo, atriaMat);
  raBody.renderOrder = 3;
  rightAtriumGroup.add(raBody);

  const raAuricleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, 0.16, 0.2),
    new THREE.Vector3(0.2, 0.16, 0.34),
    new THREE.Vector3(0.34, 0.08, 0.32),
  ]);
  const raAuricle = new THREE.Mesh(
    createTaperedTubeGeometry(raAuricleCurve, 18, 0.145, 0.085, 14),
    atriaMat
  );
  raAuricle.renderOrder = 3;
  rightAtriumGroup.add(raAuricle);
  heartGroup.add(rightAtriumGroup);

  // ── 4. Left Atrium, Auricle & 4 Pulmonary Veins ────────────────────────────
  const leftAtriumGroup = new THREE.Group();
  leftAtriumGroup.position.set(0.36, 0.54, -0.32);

  const laBodyGeo = new THREE.SphereGeometry(0.44, 34, 26);
  laBodyGeo.scale(1.06, 0.9, 0.82);
  const laBody = new THREE.Mesh(laBodyGeo, atriaMat);
  laBody.renderOrder = 3;
  leftAtriumGroup.add(laBody);

  const laAuricleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 0.02, 0.18),
    new THREE.Vector3(0.32, -0.02, 0.42),
    new THREE.Vector3(0.24, -0.06, 0.56),
  ]);
  const laAuricle = new THREE.Mesh(
    createTaperedTubeGeometry(laAuricleCurve, 16, 0.135, 0.075, 14),
    atriaMat
  );
  laAuricle.renderOrder = 3;
  leftAtriumGroup.add(laAuricle);

  const pvSpecs: Array<THREE.Vector3[]> = [
    [new THREE.Vector3(0.24, 0.12, -0.1), new THREE.Vector3(0.68, 0.16, -0.2)],
    [new THREE.Vector3(0.24, -0.12, -0.1), new THREE.Vector3(0.64, -0.16, -0.22)],
    [new THREE.Vector3(-0.22, 0.1, -0.14), new THREE.Vector3(-0.62, 0.12, -0.26)],
    [new THREE.Vector3(-0.22, -0.12, -0.14), new THREE.Vector3(-0.6, -0.16, -0.26)],
  ];
  for (const pts of pvSpecs) {
    leftAtriumGroup.add(createVesselWithRim(pts, 0.072, aortaMat, lumenDarkMat, 14, true));
  }
  heartGroup.add(leftAtriumGroup);

  // ── 5. Ascending Aorta, Aortic Arch, 3 Great Arch Branches & Descending Aorta
  const aortaGroup = new THREE.Group();
  const aortaMainPts = [
    new THREE.Vector3(-0.02, 0.24, 0.04),
    new THREE.Vector3(-0.15, 0.72, 0.14),
    new THREE.Vector3(-0.12, 1.18, 0.08),
    new THREE.Vector3(0.08, 1.38, -0.05),
    new THREE.Vector3(0.34, 1.24, -0.25),
    new THREE.Vector3(0.38, 0.68, -0.48),
    new THREE.Vector3(0.28, -0.16, -0.58),
    new THREE.Vector3(0.2, -1.16, -0.6),
  ];
  aortaGroup.add(createVesselWithRim(aortaMainPts, 0.205, aortaMat, lumenDarkMat, 48, true));

  // Branch 1: Brachiocephalic Trunk
  aortaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(-0.12, 1.24, 0.03),
        new THREE.Vector3(-0.22, 1.56, 0.03),
        new THREE.Vector3(-0.29, 1.84, 0.0),
      ],
      0.08,
      aortaMat,
      lumenDarkMat,
      16,
      true
    )
  );
  // Branch 2: Left Common Carotid Artery
  aortaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(0.06, 1.35, -0.04),
        new THREE.Vector3(0.06, 1.66, -0.06),
        new THREE.Vector3(0.05, 1.92, -0.08),
      ],
      0.062,
      aortaMat,
      lumenDarkMat,
      16,
      true
    )
  );
  // Branch 3: Left Subclavian Artery
  aortaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(0.24, 1.28, -0.15),
        new THREE.Vector3(0.32, 1.58, -0.18),
        new THREE.Vector3(0.38, 1.84, -0.22),
      ],
      0.068,
      aortaMat,
      lumenDarkMat,
      16,
      true
    )
  );
  heartGroup.add(aortaGroup);

  // ── 6. Pulmonary Trunk & Left/Right Pulmonary Arteries (Venous Cobalt) ─────
  const pulmonaryGroup = new THREE.Group();
  pulmonaryGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(-0.16, 0.22, 0.48),
        new THREE.Vector3(-0.04, 0.62, 0.42),
        new THREE.Vector3(0.12, 0.9, 0.2),
      ],
      0.18,
      venousMat,
      lumenDarkMat,
      24,
      false
    )
  );
  pulmonaryGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(0.1, 0.9, 0.18),
        new THREE.Vector3(0.54, 0.89, 0.08),
        new THREE.Vector3(0.95, 0.84, -0.04),
      ],
      0.12,
      venousMat,
      lumenDarkMat,
      20,
      true
    )
  );
  pulmonaryGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(0.06, 0.89, 0.12),
        new THREE.Vector3(-0.36, 0.85, -0.12),
        new THREE.Vector3(-0.88, 0.82, -0.22),
      ],
      0.118,
      venousMat,
      lumenDarkMat,
      20,
      true
    )
  );
  heartGroup.add(pulmonaryGroup);

  // ── 7. Superior Vena Cava (SVC) + Brachiocephalic Venous Fork & IVC ───────
  const venaCavaGroup = new THREE.Group();
  venaCavaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(-0.56, 0.56, 0.02),
        new THREE.Vector3(-0.62, 1.08, -0.02),
        new THREE.Vector3(-0.62, 1.48, -0.04),
      ],
      0.148,
      venousMat,
      lumenDarkMat,
      22,
      false
    )
  );
  venaCavaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(-0.62, 1.44, -0.04),
        new THREE.Vector3(-0.74, 1.66, -0.04),
        new THREE.Vector3(-0.82, 1.84, -0.04),
      ],
      0.1,
      venousMat,
      lumenDarkMat,
      14,
      true
    )
  );
  venaCavaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(-0.6, 1.44, -0.02),
        new THREE.Vector3(-0.48, 1.65, 0.03),
        new THREE.Vector3(-0.38, 1.79, 0.06),
      ],
      0.095,
      venousMat,
      lumenDarkMat,
      14,
      true
    )
  );
  venaCavaGroup.add(
    createVesselWithRim(
      [
        new THREE.Vector3(-0.52, 0.04, -0.26),
        new THREE.Vector3(-0.52, -0.62, -0.38),
        new THREE.Vector3(-0.5, -1.06, -0.44),
      ],
      0.14,
      venousMat,
      lumenDarkMat,
      18,
      true
    )
  );
  heartGroup.add(venaCavaGroup);

  // ── 8. Tapered Epicardial Coronary Arterial Tree (LAD, Diagonals, LCx, RCA) ─
  const coronaryGroup = new THREE.Group();
  const addTaperedCoronary = (
    coords: Array<[number, number, number]>,
    radiusStart: number,
    radiusEnd: number,
    mat: THREE.Material,
    offset = 0.018
  ) => {
    const pts = coords.map(([ux, uy, uz]) =>
      sampleVentricleSurface(ux, uy, uz, offset)
    );
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(
      createTaperedTubeGeometry(curve, 28, radiusStart, radiusEnd, 10),
      mat
    );
    mesh.renderOrder = 4;
    coronaryGroup.add(mesh);
  };

  // Left Anterior Descending (LAD) snugly coursing down anterior interventricular sulcus
  addTaperedCoronary(
    [
      [-0.08, 0.62, 0.78],
      [-0.06, 0.34, 0.94],
      [0.02, 0.0, 1.0],
      [0.09, -0.38, 0.92],
      [0.14, -0.72, 0.68],
      [0.12, -0.94, 0.32],
    ],
    0.028,
    0.008,
    coronaryArteryMat
  );
  // LAD Diagonal 1 (D1) & fine sub-branch
  addTaperedCoronary(
    [
      [-0.04, 0.28, 0.95],
      [0.24, 0.14, 0.96],
      [0.52, -0.1, 0.84],
      [0.74, -0.38, 0.56],
    ],
    0.019,
    0.006,
    coronaryArteryMat
  );
  addTaperedCoronary(
    [
      [0.26, 0.12, 0.95],
      [0.44, 0.04, 0.89],
      [0.64, -0.06, 0.76],
    ],
    0.012,
    0.004,
    coronaryArteryMat
  );
  // LAD Diagonal 2 (D2)
  addTaperedCoronary(
    [
      [0.05, -0.12, 0.98],
      [0.32, -0.28, 0.9],
      [0.54, -0.54, 0.66],
    ],
    0.016,
    0.005,
    coronaryArteryMat
  );
  // Left Circumflex (LCx) + Obtuse Marginal (OM1)
  addTaperedCoronary(
    [
      [0.08, 0.62, 0.76],
      [0.56, 0.56, 0.6],
      [0.88, 0.44, 0.16],
      [0.86, 0.28, -0.44],
      [0.52, 0.05, -0.84],
    ],
    0.022,
    0.007,
    coronaryArteryMat
  );
  addTaperedCoronary(
    [
      [0.86, 0.42, 0.24],
      [0.92, 0.04, 0.38],
      [0.82, -0.42, 0.36],
    ],
    0.015,
    0.005,
    coronaryArteryMat
  );
  // Right Coronary Artery (RCA) + Acute Marginal Branch
  addTaperedCoronary(
    [
      [-0.24, 0.56, 0.78],
      [-0.66, 0.4, 0.62],
      [-0.9, 0.12, 0.38],
      [-0.86, -0.24, 0.02],
      [-0.64, -0.5, -0.56],
    ],
    0.022,
    0.007,
    coronaryArteryMat
  );
  addTaperedCoronary(
    [
      [-0.84, 0.14, 0.5],
      [-0.62, -0.22, 0.74],
      [-0.26, -0.56, 0.78],
    ],
    0.014,
    0.004,
    coronaryArteryMat
  );
  // Great Cardiac Vein parallel to LAD
  addTaperedCoronary(
    [
      [-0.14, 0.58, 0.8],
      [-0.12, 0.28, 0.95],
      [-0.04, -0.06, 0.99],
      [0.03, -0.44, 0.88],
      [0.08, -0.76, 0.64],
    ],
    0.016,
    0.005,
    coronaryVeinMat,
    0.015
  );
  heartGroup.add(coronaryGroup);

  // ── 9. Luminous Electrical Conduction System (SA -> AV -> His -> Purkinje) ─
  // Rendered with subtle translucent glass visibility in NSR and full holographic blaze in X-RAY
  const conductionGroup = new THREE.Group();

  const saNodeMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
  });
  const avNodeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
  });
  const nodeHaloMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });
  const avHaloMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });

  const conductionTractMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.6,
    roughness: 0.15,
    transparent: true,
    opacity: 0.68,
    depthTest: false,
    depthWrite: false,
  });

  const purkinjeMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: new THREE.Color(0x06b6d4),
    emissiveIntensity: 1.85,
    roughness: 0.12,
    transparent: true,
    opacity: 0.62,
    depthTest: false,
    depthWrite: false,
  });

  const saPos = new THREE.Vector3(-0.56, 0.58, 0.2);
  const avPos = new THREE.Vector3(-0.12, 0.28, 0.12);
  const hisPos = new THREE.Vector3(-0.01, 0.02, 0.12);

  const saNodeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.056, 16, 16), saNodeMat);
  saNodeMesh.position.copy(saPos);
  saNodeMesh.renderOrder = 6;
  conductionGroup.add(saNodeMesh);

  const saNodeHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.075, 0.105, 24),
    nodeHaloMat
  );
  saNodeHalo.position.copy(saPos);
  saNodeHalo.renderOrder = 6;
  conductionGroup.add(saNodeHalo);

  const avNodeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 16), avNodeMat);
  avNodeMesh.position.copy(avPos);
  avNodeMesh.renderOrder = 6;
  conductionGroup.add(avNodeMesh);

  const avNodeHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.068, 0.095, 24),
    avHaloMat
  );
  avNodeHalo.position.copy(avPos);
  avNodeHalo.renderOrder = 6;
  conductionGroup.add(avNodeHalo);

  const internodalCurves = [
    new THREE.CatmullRomCurve3([saPos, new THREE.Vector3(-0.35, 0.54, 0.24), avPos]),
    new THREE.CatmullRomCurve3([saPos, new THREE.Vector3(-0.38, 0.42, 0.22), avPos]),
    new THREE.CatmullRomCurve3([saPos, new THREE.Vector3(-0.34, 0.46, 0.04), avPos]),
  ];
  for (const curve of internodalCurves) {
    const tract = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 18, 0.014, 8, false),
      conductionTractMat
    );
    tract.renderOrder = 5;
    conductionGroup.add(tract);
  }

  const purkinjeCurves: THREE.CatmullRomCurve3[] = [
    new THREE.CatmullRomCurve3([
      avPos,
      hisPos,
      new THREE.Vector3(0.12, -0.45, 0.22),
      new THREE.Vector3(0.32, -0.94, 0.22),
      new THREE.Vector3(0.62, -0.58, 0.3),
      new THREE.Vector3(0.7, -0.06, 0.24),
    ]),
    new THREE.CatmullRomCurve3([
      avPos,
      hisPos,
      new THREE.Vector3(0.16, -0.44, -0.02),
      new THREE.Vector3(0.34, -0.92, -0.08),
      new THREE.Vector3(0.62, -0.52, -0.22),
      new THREE.Vector3(0.64, 0.02, -0.24),
    ]),
    new THREE.CatmullRomCurve3([
      avPos,
      hisPos,
      new THREE.Vector3(0.08, -0.5, 0.34),
      new THREE.Vector3(0.28, -1.0, 0.2),
      new THREE.Vector3(0.46, -0.64, 0.4),
    ]),
    new THREE.CatmullRomCurve3([
      avPos,
      hisPos,
      new THREE.Vector3(-0.14, -0.42, 0.22),
      new THREE.Vector3(0.02, -0.84, 0.3),
      new THREE.Vector3(-0.36, -0.56, 0.38),
      new THREE.Vector3(-0.54, -0.08, 0.32),
    ]),
    new THREE.CatmullRomCurve3([
      avPos,
      hisPos,
      new THREE.Vector3(-0.18, -0.38, 0.06),
      new THREE.Vector3(-0.38, -0.68, 0.04),
      new THREE.Vector3(-0.56, -0.26, -0.1),
    ]),
  ];

  for (const curve of purkinjeCurves) {
    const branch = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 32, 0.015, 8, false),
      purkinjeMat
    );
    branch.renderOrder = 5;
    conductionGroup.add(branch);
  }

  const orbGeo = new THREE.SphereGeometry(0.044, 12, 12);
  const orbGoldMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });
  const orbCyanMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  });

  const conductionOrbs: CardiacSceneRig['conductionOrbs'] = [];
  internodalCurves.forEach((curve) => {
    const mesh = new THREE.Mesh(orbGeo, orbGoldMat);
    mesh.renderOrder = 7;
    conductionGroup.add(mesh);
    conductionOrbs.push({ mesh, curve, phaseStart: 0.0, phaseEnd: 0.36 });
  });
  purkinjeCurves.forEach((curve) => {
    const mesh = new THREE.Mesh(orbGeo, orbCyanMat);
    mesh.renderOrder = 7;
    conductionGroup.add(mesh);
    conductionOrbs.push({ mesh, curve, phaseStart: 0.3, phaseEnd: 1.0 });
  });

  heartGroup.add(conductionGroup);

  // ── 10. Twin Sculpted Biphasic Defibrillator Paddles + 3D Lightning Arcs ───
  const paddleBodyMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.28,
    metalness: 0.72,
  });
  const paddlePlateMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: new THREE.Color(0x0284c7),
    emissiveIntensity: 0.25,
    roughness: 0.14,
    metalness: 0.95,
  });
  const paddleLedMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.2,
    roughness: 0.18,
  });

  const createDefibPaddle = (isSternum: boolean): THREE.Group => {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.35, 0.08, 28),
      paddlePlateMat
    );
    plate.rotation.z = Math.PI * 0.5;
    g.add(plate);

    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.29, 0.34, 0.22, 28),
      paddleBodyMat
    );
    housing.rotation.z = Math.PI * 0.5;
    housing.position.x = isSternum ? -0.14 : 0.14;
    g.add(housing);

    const ledRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.315, 0.028, 12, 28),
      paddleLedMat
    );
    ledRing.rotation.y = Math.PI * 0.5;
    ledRing.position.x = isSternum ? -0.05 : 0.05;
    g.add(ledRing);

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.14, 0.44),
      paddleBodyMat
    );
    handle.position.x = isSternum ? -0.35 : 0.35;
    g.add(handle);

    return g;
  };

  const sternumPaddle = createDefibPaddle(true);
  sternumPaddle.position.set(-2.5, 0.76, 0.28);
  sternumPaddle.rotation.z = -0.32;
  sternumPaddle.visible = false;
  rootGroup.add(sternumPaddle);

  const apexPaddle = createDefibPaddle(false);
  apexPaddle.position.set(2.5, -0.72, 0.28);
  apexPaddle.rotation.z = -0.32;
  apexPaddle.visible = false;
  rootGroup.add(apexPaddle);

  // Blazing 3D Electric Lightning Arcs (5 dynamic jagged line filaments + glowing plasma core tube!)
  const lightningGroup = new THREE.Group();
  const lightningBolts: CardiacSceneRig['lightningBolts'] = [];
  const BOLT_SEGMENTS = 21;

  for (let b = 0; b < 6; b++) {
    const positions = new Float32Array(BOLT_SEGMENTS * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const isCore = b < 2;
    const coreMat = new THREE.LineBasicMaterial({
      color: isCore ? 0xffffff : b < 4 ? 0x67e8f9 : 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthTest: false,
    });
    const line = new THREE.Line(geo, coreMat);
    line.renderOrder = 11;
    lightningGroup.add(line);
    lightningBolts.push({
      line,
      positions,
      coreMat,
      jitterScale: isCore ? 0.22 : 0.42 + b * 0.06,
      phaseOffset: b * 1.91,
    });
  }

  // Glowing electric core beam + secondary plasma arc connecting Sternum -> Myocardium -> Apex!
  const lightningCoreTubeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const lightningOuterTubeMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const initArcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.4, 0.5, 0.3),
    new THREE.Vector3(0, 0.05, 0.45),
    new THREE.Vector3(1.4, -0.5, 0.3),
  ]);
  const lightningCoreTube = new THREE.Mesh(
    new THREE.TubeGeometry(initArcCurve, 24, 0.045, 8, false),
    lightningCoreTubeMat
  );
  lightningCoreTube.renderOrder = 11;
  lightningGroup.add(lightningCoreTube);

  const lightningOuterTube = new THREE.Mesh(
    new THREE.TubeGeometry(initArcCurve, 24, 0.095, 8, false),
    lightningOuterTubeMat
  );
  lightningOuterTube.renderOrder = 10;
  lightningGroup.add(lightningOuterTube);

  // Blazing electric contact flares on Sternum & Apex electrodes during 200J discharge
  const flareGeo = new THREE.SphereGeometry(0.24, 16, 16);
  const flareMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const sternumFlare = new THREE.Mesh(flareGeo, flareMat);
  sternumFlare.renderOrder = 11;
  lightningGroup.add(sternumFlare);
  const apexFlare = new THREE.Mesh(flareGeo, flareMat);
  apexFlare.renderOrder = 11;
  lightningGroup.add(apexFlare);

  rootGroup.add(lightningGroup);

  // Expanding 3D Biphasic Shockwave Ring
  const shockwaveMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shockwaveRing = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1.0, 48),
    shockwaveMat
  );
  shockwaveRing.renderOrder = 9;
  rootGroup.add(shockwaveRing);

  // ── 11. Clinical Holographic Stage Base & Dynamic Status Alarm Halo ────────
  const baseStageGroup = new THREE.Group();
  baseStageGroup.position.y = -1.56;

  const innerGridRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 0.975, 64),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
    })
  );
  innerGridRing.rotation.x = -Math.PI * 0.5;
  baseStageGroup.add(innerGridRing);

  const midGridRing = new THREE.Mesh(
    new THREE.RingGeometry(1.42, 1.445, 64),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    })
  );
  midGridRing.rotation.x = -Math.PI * 0.5;
  baseStageGroup.add(midGridRing);

  const statusHaloMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const statusHaloRing = new THREE.Mesh(
    new THREE.RingGeometry(1.72, 1.84, 72),
    statusHaloMat
  );
  statusHaloRing.rotation.x = -Math.PI * 0.5;
  baseStageGroup.add(statusHaloRing);
  rootGroup.add(baseStageGroup);

  // ── 12. 3D Interactive Clickable Anatomy Hotspot Pins ──────────────────────
  const hotspotMeshes = new Map<AnatomyHotspotId, THREE.Mesh>();
  const hotspotHitTargets: THREE.Mesh[] = [];
  const pinGeo = new THREE.SphereGeometry(0.082, 16, 16);
  const pinRingGeo = new THREE.TorusGeometry(0.14, 0.018, 10, 24);

  for (const h of ANATOMY_HOTSPOTS) {
    const pinMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.94,
      depthTest: false,
    });
    const pin = new THREE.Mesh(pinGeo, pinMat);
    pin.position.set(h.position[0], h.position[1], h.position[2]);
    pin.userData = { hotspotId: h.id };
    pin.renderOrder = 8;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    const ring = new THREE.Mesh(pinRingGeo, ringMat);
    pin.add(ring);

    heartGroup.add(pin);
    hotspotMeshes.set(h.id, pin);
    hotspotHitTargets.push(pin);
  }

  // ── 13. Internal Dynamic Action-Potential & Defib Lightning Point Lights ───
  const conductionFlashLight = new THREE.PointLight(0x22d3ee, 1.5, 5.5);
  conductionFlashLight.position.set(0.05, -0.1, 0.45);
  heartGroup.add(conductionFlashLight);

  const shockFlashLight = new THREE.PointLight(0x7dd3fc, 0, 14);
  shockFlashLight.position.set(0, 0.1, 1.6);
  rootGroup.add(shockFlashLight);

  const colHealthyRuby = new THREE.Color(0xc81e42);
  const colHypoxicViolet = new THREE.Color(0x4c366b);
  const colXrayGlass = new THREE.Color(0x164e63);
  const colMyoTarget = new THREE.Color();

  const colHealthyEmissive = new THREE.Color(0x4a081b);
  const colHypoxicEmissive = new THREE.Color(0x1e1338);
  const colXrayEmissive = new THREE.Color(0x0c4a6e);
  const colEmissiveTarget = new THREE.Color();

  const colCoronaryOxy = new THREE.Color(0xf43f5e);
  const colCoronaryHypox = new THREE.Color(0x6366f1);
  const colCoronaryTarget = new THREE.Color();

  const colHaloEmerald = new THREE.Color(0x10b981);
  const colHaloCrimson = new THREE.Color(0xf43f5e);
  const colHaloAmber = new THREE.Color(0xf59e0b);
  const colHaloSky = new THREE.Color(0x38bdf8);

  const startSternum = new THREE.Vector3();
  const endApex = new THREE.Vector3();
  const tempPos = new THREE.Vector3();

  // ── 14. 60fps Phase-Locked Kinematic & Shader Update Function ─────────────
  const updateFrame: CardiacSceneRig['updateFrame'] = ({
    cycle,
    rhythm,
    defibState,
    chargeProgress,
    shockArcIntensity,
    perfusionNorm,
    xrayMode,
    showHotspots,
    selectedHotspot,
    roscActive,
    timeSec,
  }) => {
    // A. Real Multi-Chamber Electromechanical Ventricular Squeeze, Twist & V-Fib Quiver
    const pos = ventricleGeo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const systole = cycle.ventricularSystole;
    const quiver = cycle.fibrillationQuiver;

    for (let i = 0; i < vertexCount; i++) {
      const i3 = i * 3;
      const bx = ventricleBasePositions[i3];
      const by = ventricleBasePositions[i3 + 1];
      const bz = ventricleBasePositions[i3 + 2];
      const apexW = ventricleApexWeights[i];
      const sqW = ventricleSqueezeWeights[i];

      const radialScale = 1 - 0.115 * systole * sqW;
      const twistAngle = 0.125 * systole * apexW;
      const cosT = Math.cos(twistAngle);
      const sinT = Math.sin(twistAngle);

      let nx = (bx * cosT - bz * sinT) * radialScale;
      let nz = (bx * sinT + bz * cosT) * radialScale;
      let ny = by + 0.068 * systole * apexW;

      if (quiver > 0.04) {
        const wave1 =
          Math.sin(bx * 8.4 + timeSec * 29.0) * Math.cos(by * 9.6 - timeSec * 22.0);
        const wave2 = Math.sin(bz * 10.5 - timeSec * 34.0 + bx * 4.0);
        const disp = quiver * 0.046 * (0.65 * wave1 + 0.35 * wave2);
        nx += bx * disp;
        ny += by * disp * 0.7;
        nz += bz * disp;
      }

      arr[i3] = nx;
      arr[i3 + 1] = ny;
      arr[i3 + 2] = nz;
    }
    pos.needsUpdate = true;

    // B. Independent Atrial P-Wave Contraction
    const atrialScale = 1 - 0.11 * cycle.atrialContraction;
    rightAtriumGroup.scale.set(
      atrialScale,
      1 - 0.07 * cycle.atrialContraction,
      atrialScale
    );
    leftAtriumGroup.scale.set(
      atrialScale,
      1 - 0.06 * cycle.atrialContraction,
      atrialScale
    );

    // C. Systolic Aortic Pulse Expansion
    const aortaPulse = 1 + 0.042 * systole;
    aortaGroup.scale.set(aortaPulse, 1 + 0.015 * systole, aortaPulse);

    // D. Myocardium & Vessel Oxygenation Perfusion + X-Ray Translucency
    const oxyT = Math.max(0, Math.min(1, perfusionNorm));
    if (xrayMode) {
      colMyoTarget.copy(colXrayGlass).lerp(colHealthyRuby, 0.22);
      colEmissiveTarget.copy(colXrayEmissive);
      myocardiumMat.opacity = 0.22;
      myocardiumMat.depthWrite = false;
      atriaMat.opacity = 0.2;
      atriaMat.depthWrite = false;
      aortaMat.opacity = 0.3;
      aortaMat.depthWrite = false;
      venousMat.opacity = 0.26;
      venousMat.depthWrite = false;
    } else {
      colMyoTarget.copy(colHypoxicViolet).lerp(colHealthyRuby, oxyT);
      colEmissiveTarget.copy(colHypoxicEmissive).lerp(colHealthyEmissive, oxyT);
      myocardiumMat.opacity = 0.8;
      myocardiumMat.depthWrite = true;
      atriaMat.opacity = 0.82;
      atriaMat.depthWrite = true;
      aortaMat.opacity = 0.92;
      aortaMat.depthWrite = true;
      venousMat.opacity = 0.88;
      venousMat.depthWrite = true;
    }
    myocardiumMat.color.copy(colMyoTarget);
    myocardiumMat.emissive.copy(colEmissiveTarget);
    myocardiumMat.emissiveIntensity =
      (xrayMode ? 0.52 : 0.34 + 0.26 * cycle.coronaryFlush * oxyT) +
      shockArcIntensity * 1.4;

    // E. Coronary Arterial Tree Perfusion Luminance
    colCoronaryTarget.copy(colCoronaryHypox).lerp(colCoronaryOxy, oxyT);
    coronaryArteryMat.color.copy(colCoronaryTarget);
    coronaryArteryMat.emissive.copy(colCoronaryTarget);
    coronaryArteryMat.emissiveIntensity = xrayMode
      ? 0.22
      : 0.25 + 0.92 * oxyT * cycle.coronaryFlush;
    coronaryArteryMat.opacity = xrayMode ? 0.28 : 0.96;
    coronaryVeinMat.opacity = xrayMode ? 0.18 : 0.78;

    // F. Electrical Conduction System (SA -> AV -> His -> Purkinje Glow & Travelling Orbs)
    const xrayBoost = xrayMode ? 2.2 : 1.15;
    saNodeMesh.scale.setScalar(0.88 + 0.52 * cycle.saNodeGlow);
    saNodeHalo.scale.setScalar((0.92 + 0.85 * cycle.saNodeGlow) * (xrayMode ? 1.35 : 0.95));
    (saNodeHalo.material as THREE.MeshBasicMaterial).opacity =
      (0.28 + 0.65 * cycle.saNodeGlow) * (xrayMode ? 1.1 : 0.82);

    avNodeMesh.scale.setScalar(0.88 + 0.48 * cycle.avNodeGlow);
    avNodeHalo.scale.setScalar((0.92 + 0.8 * cycle.avNodeGlow) * (xrayMode ? 1.35 : 0.95));
    (avNodeHalo.material as THREE.MeshBasicMaterial).opacity =
      (0.25 + 0.65 * cycle.avNodeGlow) * (xrayMode ? 1.1 : 0.82);

    conductionTractMat.emissiveIntensity =
      (0.85 + 1.85 * Math.max(cycle.saNodeGlow, cycle.avNodeGlow)) * xrayBoost;
    conductionTractMat.opacity = xrayMode ? 0.96 : 0.54 + 0.28 * cycle.saNodeGlow;

    purkinjeMat.emissiveIntensity =
      (0.85 + 2.35 * Math.max(cycle.hisBundleGlow, cycle.purkinjeGlow)) * xrayBoost;
    purkinjeMat.opacity = xrayMode ? 0.98 : 0.46 + 0.4 * cycle.purkinjeGlow;

    const pWave = cycle.purkinjeWaveProgress;
    for (let i = 0; i < conductionOrbs.length; i++) {
      const orb = conductionOrbs[i];
      const span = orb.phaseEnd - orb.phaseStart;
      const localU = (pWave - orb.phaseStart) / span;
      if (localU >= 0 && localU <= 1) {
        orb.curve.getPoint(localU, tempPos);
        orb.mesh.position.copy(tempPos);
        orb.mesh.visible = true;
        const pulseScale =
          (0.75 + 0.65 * Math.sin(localU * Math.PI)) * (xrayMode ? 1.45 : 1.05);
        orb.mesh.scale.setScalar(pulseScale);
      } else {
        orb.mesh.visible = false;
      }
    }

    conductionFlashLight.intensity =
      (0.65 + 2.4 * Math.max(cycle.saNodeGlow, cycle.purkinjeGlow)) *
      (xrayMode ? 1.7 : 0.95);

    // G. Biphasic Defibrillator Paddles (Hidden in calm NSR; glide in solidly for Code Blue / Charge / Shock)
    const isCodeBlue = rhythm === 'V_FIB' || rhythm === 'V_TACH';
    const paddlesActive =
      isCodeBlue ||
      defibState === 'CHARGING' ||
      defibState === 'READY_200J' ||
      defibState === 'SHOCK_DELIVERED' ||
      shockArcIntensity > 0.015;

    sternumPaddle.visible = paddlesActive;
    apexPaddle.visible = paddlesActive;

    if (paddlesActive) {
      const engageFactor =
        defibState === 'READY_200J' ||
        defibState === 'SHOCK_DELIVERED' ||
        shockArcIntensity > 0.015
          ? 1.0
          : defibState === 'CHARGING'
            ? 0.4 + 0.6 * chargeProgress
            : 0.25;

      const targetX = 2.25 - 0.72 * engageFactor;
      const targetY = 0.7 - 0.18 * engageFactor;
      sternumPaddle.position.set(-targetX, targetY, 0.28);
      apexPaddle.position.set(targetX, -targetY + 0.04, 0.28);

      if (defibState === 'SHOCK_DELIVERED' || shockArcIntensity > 0.015) {
        paddleLedMat.color.setHex(0xe0f2fe);
        paddleLedMat.emissive.setHex(0x22d3ee);
        paddleLedMat.emissiveIntensity = 3.5;
        paddlePlateMat.emissive.setHex(0x38bdf8);
        paddlePlateMat.emissiveIntensity = 2.6 * shockArcIntensity;
      } else if (defibState === 'READY_200J') {
        const readyPulse = 1.6 + 0.9 * Math.sin(timeSec * 14);
        paddleLedMat.color.setHex(0xfbbf24);
        paddleLedMat.emissive.setHex(0xf59e0b);
        paddleLedMat.emissiveIntensity = readyPulse;
        paddlePlateMat.emissive.setHex(0xf59e0b);
        paddlePlateMat.emissiveIntensity = 0.85;
      } else if (defibState === 'CHARGING') {
        paddleLedMat.color.setHex(0xf59e0b);
        paddleLedMat.emissive.setHex(0xd97706);
        paddleLedMat.emissiveIntensity = 0.8 + 1.4 * chargeProgress;
        paddlePlateMat.emissive.setHex(0xd97706);
        paddlePlateMat.emissiveIntensity = 0.45 * chargeProgress;
      } else {
        paddleLedMat.color.setHex(0xf43f5e);
        paddleLedMat.emissive.setHex(0xe11d48);
        paddleLedMat.emissiveIntensity = 1.1;
        paddlePlateMat.emissive.setHex(0x0284c7);
        paddlePlateMat.emissiveIntensity = 0.2;
      }
    }

    // Regenerate crackling 3D electric lightning bolts + luminous plasma beam across the myocardium
    const showArc = shockArcIntensity > 0.015;
    lightningGroup.visible = showArc;
    shockFlashLight.intensity = showArc ? 16.0 * shockArcIntensity : 0;

    if (showArc) {
      startSternum.copy(sternumPaddle.position).add(new THREE.Vector3(0.22, -0.06, 0.04));
      endApex.copy(apexPaddle.position).add(new THREE.Vector3(-0.22, 0.06, 0.04));

      const corePoints: THREE.Vector3[] = [];
      for (let b = 0; b < lightningBolts.length; b++) {
        const bolt = lightningBolts[b];
        const arrB = bolt.positions;
        for (let s = 0; s < BOLT_SEGMENTS; s++) {
          const u = s / (BOLT_SEGMENTS - 1);
          const env = Math.sin(u * Math.PI);
          const jFreq = timeSec * 54 + s * 2.9 + bolt.phaseOffset;
          const jx = Math.sin(jFreq) * 0.24 * env * bolt.jitterScale;
          const jy = Math.cos(jFreq * 1.37 + b) * 0.92 * env * bolt.jitterScale;
          const jz = Math.sin(jFreq * 1.91 + s) * 0.72 * env * bolt.jitterScale;

          const px = startSternum.x + (endApex.x - startSternum.x) * u + jx;
          const py = startSternum.y + (endApex.y - startSternum.y) * u + jy;
          const pz = startSternum.z + (endApex.z - startSternum.z) * u + jz;

          arrB[s * 3] = px;
          arrB[s * 3 + 1] = py;
          arrB[s * 3 + 2] = pz;

          if (b === 0 && s % 2 === 0) {
            corePoints.push(new THREE.Vector3(px, py, pz));
          }
        }
        (bolt.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate =
          true;
        bolt.coreMat.opacity = Math.min(1, shockArcIntensity * 1.45);
      }

      if (corePoints.length >= 4) {
        const arcCurve = new THREE.CatmullRomCurve3(corePoints);
        const oldGeo = lightningCoreTube.geometry;
        lightningCoreTube.geometry = new THREE.TubeGeometry(
          arcCurve,
          24,
          0.042 * (0.45 + 0.55 * shockArcIntensity),
          8,
          false
        );
        oldGeo.dispose();
        lightningCoreTubeMat.opacity = Math.min(1, shockArcIntensity * 1.35);

        const oldOuterGeo = lightningOuterTube.geometry;
        lightningOuterTube.geometry = new THREE.TubeGeometry(
          arcCurve,
          24,
          0.105 * (0.45 + 0.55 * shockArcIntensity),
          8,
          false
        );
        oldOuterGeo.dispose();
        lightningOuterTubeMat.opacity = Math.min(0.62, shockArcIntensity * 0.78);
      }

      sternumFlare.position.copy(startSternum);
      apexFlare.position.copy(endApex);
      const flareScale = 0.75 + 0.9 * shockArcIntensity;
      sternumFlare.scale.setScalar(flareScale);
      apexFlare.scale.setScalar(flareScale);
      flareMat.opacity = Math.min(0.9, shockArcIntensity * 1.15);

      const waveExpand = 1 - shockArcIntensity;
      shockwaveRing.visible = true;
      shockwaveRing.scale.setScalar(0.55 + waveExpand * 2.45);
      shockwaveMat.opacity = shockArcIntensity * 0.78;
    } else {
      shockwaveRing.visible = false;
    }

    // H. Status Halo Ring beneath heart
    if (isCodeBlue) {
      statusHaloMat.color.copy(colHaloCrimson);
      statusHaloMat.opacity = 0.46 + 0.45 * Math.abs(Math.sin(timeSec * 7.5));
      statusHaloRing.scale.setScalar(1 + 0.05 * Math.sin(timeSec * 7.5));
    } else if (defibState === 'CHARGING' || defibState === 'READY_200J') {
      statusHaloMat.color.copy(colHaloAmber);
      statusHaloMat.opacity = 0.48 + 0.35 * Math.abs(Math.sin(timeSec * 9.0));
      statusHaloRing.scale.setScalar(1.02);
    } else if (rhythm === 'SEPTIC_SHOCK') {
      statusHaloMat.color.copy(colHaloAmber);
      statusHaloMat.opacity = 0.46 + 0.22 * Math.sin(timeSec * 4.5);
      statusHaloRing.scale.setScalar(1);
    } else if (rhythm === 'BRADYCARDIA') {
      statusHaloMat.color.copy(colHaloSky);
      statusHaloMat.opacity = 0.44 + 0.16 * Math.sin(timeSec * 2.2);
      statusHaloRing.scale.setScalar(1);
    } else {
      statusHaloMat.color.copy(colHaloEmerald);
      statusHaloMat.opacity = roscActive
        ? 0.58 + 0.28 * Math.sin(timeSec * 4.0)
        : 0.4 + 0.18 * systole;
      statusHaloRing.scale.setScalar(1 + 0.025 * systole);
    }

    // I. Interactive 3D Anatomy Hotspots
    hotspotMeshes.forEach((pin, id) => {
      pin.visible = showHotspots;
      if (!showHotspots) return;
      const isSelected = selectedHotspot === id;
      const pulse = 1 + (isSelected ? 0.26 : 0.12) * Math.sin(timeSec * 5.0);
      pin.scale.setScalar(isSelected ? 1.36 * pulse : 0.92 * pulse);
      (pin.material as THREE.MeshBasicMaterial).color.setHex(
        isSelected ? 0xfbbf24 : 0x38bdf8
      );
    });
  };

  const dispose = () => {
    rootGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    rootGroup,
    heartGroup,
    ventricleMesh,
    ventricleGeo,
    ventricleBasePositions,
    ventricleApexWeights,
    ventricleSqueezeWeights,
    rightAtriumGroup,
    leftAtriumGroup,
    aortaGroup,
    pulmonaryGroup,
    venaCavaGroup,
    myocardiumMat,
    atriaMat,
    aortaMat,
    venousMat,
    coronaryArteryMat,
    coronaryVeinMat,
    saNodeMesh,
    saNodeHalo,
    avNodeMesh,
    avNodeHalo,
    conductionTractMat,
    purkinjeMat,
    conductionOrbs,
    sternumPaddle,
    apexPaddle,
    paddleLedMat,
    paddlePlateMat,
    lightningGroup,
    lightningBolts,
    lightningCoreTube,
    lightningCoreTubeMat,
    shockwaveRing,
    shockwaveMat,
    statusHaloRing,
    statusHaloMat,
    hotspotMeshes,
    hotspotHitTargets,
    conductionFlashLight,
    shockFlashLight,
    updateFrame,
    dispose,
  };
}
