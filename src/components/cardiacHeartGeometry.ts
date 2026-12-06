import * as THREE from 'three';
import {
  ANATOMY_HOTSPOTS,
  type AnatomyHotspotId,
  type CardiacCycleSample,
  type CardiacRhythmId,
  type DefibState,
} from '../engines/cardiacCodeBlueEngine';
import {
  DisposableRegistry,
  buildSurgicalCardiologyPbrAtlas,
  normalizeWorldBoxUvs,
  type SurgicalLightingPreset,
} from '../graphics/cardiacPbrAndIbl';
import {
  createCardiacConductionXRayMaterial,
  createCoronaryPerfusionMaterial,
  createDefibBiphasicArcMaterial,
  createPurkinjeConduitMaterial,
  createTelemetryCradleRingMaterial,
} from '../graphics/cardiacShaders';

export interface CardiacSceneRig {
  rootGroup: THREE.Group;
  heartGroup: THREE.Group;
  heroAnchor: THREE.Vector3;
  heroRadius: number;
  raycastTargets: THREE.Object3D[];
  updateFrame: (params: {
    cycle: CardiacCycleSample;
    rhythm: CardiacRhythmId;
    heartRateBpm: number;
    defibState: DefibState;
    chargeProgress: number;
    shockArcIntensity: number;
    perfusionNorm: number;
    xrayMode: boolean;
    selectedHotspot: AnatomyHotspotId | null;
    roscActive: boolean;
    lightingPreset: SurgicalLightingPreset;
    timeSec: number;
  }) => void;
  dispose: () => void;
}

/**
 * Merges multiple indexed/non-indexed BufferGeometries with standard position/normal/uv
 * (+ optional custom float attribute) into ONE single BufferGeometry to minimize WebGL2 draw calls.
 */
function mergeBufferGeometriesWithOptionalAttr(
  geos: THREE.BufferGeometry[],
  customAttrName?: string,
): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;

  for (const g of geos) {
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    const idx = g.getIndex();
    totalIndices += idx ? idx.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const custom = customAttrName ? new Float32Array(totalVerts) : null;
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of geos) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const cAttr = customAttrName ? g.getAttribute(customAttrName) : null;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      positions[(vOffset + i) * 3] = pos.getX(i);
      positions[(vOffset + i) * 3 + 1] = pos.getY(i);
      positions[(vOffset + i) * 3 + 2] = pos.getZ(i);

      if (norm) {
        normals[(vOffset + i) * 3] = norm.getX(i);
        normals[(vOffset + i) * 3 + 1] = norm.getY(i);
        normals[(vOffset + i) * 3 + 2] = norm.getZ(i);
      } else {
        normals[(vOffset + i) * 3 + 1] = 1;
      }

      if (uv) {
        uvs[(vOffset + i) * 2] = uv.getX(i);
        uvs[(vOffset + i) * 2 + 1] = uv.getY(i);
      }

      if (custom && cAttr) {
        custom[vOffset + i] = cAttr.getX(i);
      }
    }

    const idx = g.getIndex();
    if (idx) {
      for (let k = 0; k < idx.count; k++) {
        indices[iOffset + k] = idx.getX(k) + vOffset;
      }
      iOffset += idx.count;
    } else {
      for (let k = 0; k < count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += count;
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (custom && customAttrName) {
    merged.setAttribute(customAttrName, new THREE.BufferAttribute(custom, 1));
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Rule 1 Continuous Organic Sculpting Law:
 * Smooth C-infinity sculpted biventricular manifold with oblique left-anterior apex,
 * thicker LV free wall, and anatomically grooved anterior/posterior interventricular sulci.
 */
function sculptVentricleVertex(ux: number, uy: number, uz: number): THREE.Vector3 {
  const t = (uy + 1) * 0.5;
  const y = uy * 0.92 - 0.32;

  const apexTaper = 0.16 + 0.84 * Math.pow(t, 0.53);
  const baseTaper = t > 0.75 ? 1 - 0.15 * Math.pow((t - 0.75) / 0.25, 1.42) : 1;
  const radiusScale = apexTaper * baseTaper;

  const leftFullness = ux > 0 ? 1.11 + 0.11 * Math.sin(t * Math.PI) : 0.95;
  const zDepth = 0.83 + 0.08 * Math.sin(t * Math.PI);

  const sulcusCenterX = -0.14 + 0.36 * (1 - t);
  const approxX = ux * radiusScale * leftFullness;
  const dAnterior = approxX - sulcusCenterX;
  const anteriorSulcus =
    uz > 0.05
      ? -0.068 *
        Math.exp(-(dAnterior * dAnterior) / 0.036) *
        Math.pow(uz, 1.2) *
        Math.sin(t * Math.PI)
      : 0;

  const dPosterior = approxX - (-0.04 + 0.2 * (1 - t));
  const posteriorSulcus =
    uz < -0.15
      ? -0.046 *
        Math.exp(-(dPosterior * dPosterior) / 0.046) *
        Math.pow(-uz, 1.2) *
        Math.sin(t * Math.PI)
      : 0;

  const contour =
    1 + 0.014 * Math.sin(uy * 5.2 + ux * 2.4) + anteriorSulcus + posteriorSulcus;

  const apexShiftX = 0.39 * Math.pow(1 - t, 1.36);
  const apexShiftZ = 0.15 * Math.pow(1 - t, 1.24);

  const x = ux * 0.93 * radiusScale * leftFullness * contour + apexShiftX;
  const z = uz * 0.91 * radiusScale * zDepth * contour + apexShiftZ;

  return new THREE.Vector3(x, y, z);
}

function sampleVentricleSurface(
  ux: number,
  uy: number,
  uz: number,
  normalOffset = 0.017,
): THREE.Vector3 {
  const len = Math.hypot(ux, uy, uz) || 1;
  const nx = ux / len;
  const ny = uy / len;
  const nz = uz / len;
  const p = sculptVentricleVertex(nx, ny, nz);
  return p.add(
    new THREE.Vector3(nx * normalOffset, ny * normalOffset * 0.35, nz * normalOffset),
  );
}

/**
 * Continuous organic atrial dome manifold (eliminates raw SphereGeometry appearance;
 * flattens AV-ring base and sculpts smooth pectinate/venous curvature).
 */
function buildSculptedAtriumGeometry(
  rx: number,
  ry: number,
  rz: number,
  auricleSkewX: number,
  segW = 44,
  segH = 32,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);
    const baseFlatten = uy < -0.25 ? 1 - 0.28 * Math.pow((-uy - 0.25) / 0.75, 1.3) : 1;
    const pectinate = 1 + 0.028 * Math.sin(ux * 7.0 + uy * 4.5) * Math.cos(uz * 5.0);
    const pouch = uz > 0 ? 1 + 0.12 * uz * Math.max(0, 1 - Math.abs(uy)) : 1;
    const x = ux * rx * baseFlatten * pectinate * pouch + auricleSkewX * Math.max(0, uz) * 0.08;
    const y = uy * ry * pectinate;
    const z = uz * rz * baseFlatten * pectinate * pouch;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radiusStart: number,
  radiusEnd: number,
  radialSegments = 12,
  phaseRange?: [number, number],
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertices: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const phases: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    curve.getPointAt(u, P);
    // Slight aortic sinus flare near u=0 if radiusStart > radiusEnd * 1.15
    const radius = radiusStart + (radiusEnd - radiusStart) * Math.pow(u, 0.85);
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];
    const phaseVal = phaseRange
      ? phaseRange[0] + (phaseRange[1] - phaseRange[0]) * u
      : u;

    for (let j = 0; j <= radialSegments; j++) {
      const vFrac = j / radialSegments;
      const v = vFrac * Math.PI * 2;
      const sinV = Math.sin(v);
      const cosV = -Math.cos(v);

      N.x = cosV * normal.x + sinV * binormal.x;
      N.y = cosV * normal.y + sinV * binormal.y;
      N.z = cosV * normal.z + sinV * binormal.z;
      N.normalize();

      vertices.push(P.x + radius * N.x, P.y + radius * N.y, P.z + radius * N.z);
      normals.push(N.x, N.y, N.z);
      uvs.push(u, vFrac);
      phases.push(phaseVal);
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (phaseRange) {
    geo.setAttribute('aPathPhase', new THREE.Float32BufferAttribute(phases, 1));
  }
  geo.setIndex(indices);
  return geo;
}

function buildOpenVesselGeometries(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegments: number,
  radialSegments: number,
  addRimCollar = true,
): THREE.BufferGeometry[] {
  const curve = new THREE.CatmullRomCurve3(points);
  const out: THREE.BufferGeometry[] = [
    createTaperedTubeGeometry(curve, tubularSegments, radiusStart, radiusEnd, radialSegments),
  ];

  if (addRimCollar && points.length >= 2) {
    const endPoint = curve.getPoint(1);
    const endTangent = curve.getTangent(1).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      endTangent,
    );
    const rimGeo = new THREE.TorusGeometry(radiusEnd * 0.92, radiusEnd * 0.16, 8, 14);
    rimGeo.applyQuaternion(quat);
    rimGeo.translate(endPoint.x, endPoint.y, endPoint.z);
    out.push(rimGeo);

    // Recessed vascular lumen ostium disc so vessel openings read anatomically clean from any angle
    const capGeo = new THREE.CircleGeometry(radiusEnd * 0.86, 14);
    capGeo.applyQuaternion(quat);
    capGeo.translate(
      endPoint.x - endTangent.x * radiusEnd * 0.12,
      endPoint.y - endTangent.y * radiusEnd * 0.12,
      endPoint.z - endTangent.z * radiusEnd * 0.12,
    );
    out.push(capGeo);
  }

  return out;
}

export function buildCardiacSceneRig(): CardiacSceneRig {
  const registry = new DisposableRegistry();
  const pbr = buildSurgicalCardiologyPbrAtlas(registry);

  const rootGroup = new THREE.Group();
  const heartGroup = new THREE.Group();
  heartGroup.userData.isHeroTarget = true;
  rootGroup.add(heartGroup);

  const raycastTargets: THREE.Object3D[] = [];

  // ── 1. Custom GLSL & Procedural PBR Materials (5 Custom Shaders + 20 PBR Maps) ──
  const myocardiumShaderMat = registry.track(
    createCardiacConductionXRayMaterial(
      pbr.myocardium.map,
      pbr.myocardium.roughnessMap,
      pbr.myocardium.normalMap,
    ),
  );

  // Internal endocardial chamber & interventricular septum PBR (visible in X-Ray Cutaway!)
  const endocardiumPbrMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x9f1239),
      map: pbr.myocardium.map,
      normalMap: pbr.myocardium.normalMap,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: pbr.myocardium.roughnessMap,
      aoMap: pbr.myocardium.aoMap,
      roughness: 0.34,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  const aortaPbrMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xbe1936),
      map: pbr.arterial.map,
      normalMap: pbr.arterial.normalMap,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: pbr.arterial.roughnessMap,
      emissiveMap: pbr.arterial.emissiveMap,
      emissive: new THREE.Color(0x2a040e),
      emissiveIntensity: 0.20,
      roughness: 0.24,
      metalness: 0.05,
    }),
  );

  // Anatomical wet deoxygenated venous indigo-slate (zero primary-blue plastic hose)
  const venousPbrMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x344973),
      map: pbr.venous.map,
      normalMap: pbr.venous.normalMap,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: pbr.venous.roughnessMap,
      aoMap: pbr.myocardium.aoMap,
      emissive: new THREE.Color(0x0b1629),
      emissiveIntensity: 0.16,
      roughness: 0.23,
      metalness: 0.06,
    }),
  );

  const surgicalTitaniumMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xcbd5e1),
      map: pbr.titanium.map,
      normalMap: pbr.titanium.normalMap,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: pbr.titanium.roughnessMap,
      metalnessMap: pbr.titanium.metalnessMap,
      roughness: 0.26,
      metalness: 0.88,
    }),
  );

  const theaterDeckMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x1e293b),
      map: pbr.theaterDeck.map,
      normalMap: pbr.theaterDeck.normalMap,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: pbr.theaterDeck.roughnessMap,
      metalnessMap: pbr.theaterDeck.metalnessMap,
      roughness: 0.42,
      metalness: 0.36,
    }),
  );

  const paddleElectrodeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xe2e8f0),
      map: pbr.titanium.map,
      normalMap: pbr.titanium.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.35,
      roughness: 0.18,
      metalness: 0.94,
    }),
  );

  const purkinjeShaderMat = registry.track(createPurkinjeConduitMaterial());
  const coronaryShaderMat = registry.track(createCoronaryPerfusionMaterial());
  const cradleRingShaderMat = registry.track(createTelemetryCradleRingMaterial());
  const defibArcMatA = registry.track(createDefibBiphasicArcMaterial(1.0));
  const defibArcMatB = registry.track(createDefibBiphasicArcMaterial(2.7));

  // ── 2. Continuous Sculpted Biventricular Myocardium Manifold (~6,336 tris) ──
  const ventricleGeo = registry.track(new THREE.SphereGeometry(1, 66, 48));
  const posAttr = ventricleGeo.attributes.position as THREE.BufferAttribute;
  posAttr.setUsage(THREE.DynamicDrawUsage);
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

  const ventricleMesh = new THREE.Mesh(ventricleGeo, myocardiumShaderMat);
  ventricleMesh.castShadow = true;
  ventricleMesh.receiveShadow = true;
  ventricleMesh.renderOrder = 3;
  ventricleMesh.userData = { hotspotId: 'left_ventricle', isHeroTarget: true };
  heartGroup.add(ventricleMesh);
  raycastTargets.push(ventricleMesh);

  // ── 3. Internal Endocardial Cavity, Septum & Papillary Trabeculae (5,120 tris) ──
  // Recessed cleanly inside the myocardial wall so X-Ray Cutaway reveals true chamber anatomy!
  const endoParts: THREE.BufferGeometry[] = [];
  const endoShell = new THREE.SphereGeometry(0.76, 38, 28);
  const endoPos = endoShell.getAttribute('position');
  for (let i = 0; i < endoPos.count; i++) {
    const ux = endoPos.getX(i);
    const uy = endoPos.getY(i);
    const uz = endoPos.getZ(i);
    const p = sculptVentricleVertex(ux, uy, uz).multiplyScalar(0.80);
    // Sculpt trabeculae carneae inner ridges on posterior/septal wall
    const trab = 1 + 0.045 * Math.sin(uy * 18.0 + ux * 11.0);
    if (uz > 0.12) {
      // Recessed open anterior window so cutaway looks directly into LV & RV chambers
      p.z = Math.min(p.z, 0.06);
    }
    endoPos.setXYZ(i, p.x * trab, p.y, p.z * trab);
  }
  endoShell.computeVertexNormals();
  endoParts.push(endoShell);

  // Muscular Interventricular Septum + Anterior/Posterior Papillary Muscles
  const septumCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, 0.34, 0.04),
    new THREE.Vector3(0.02, -0.26, 0.06),
    new THREE.Vector3(0.22, -0.92, 0.08),
  ]);
  endoParts.push(createTaperedTubeGeometry(septumCurve, 26, 0.11, 0.065, 14));

  const papCurveA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.36, -0.78, -0.04),
    new THREE.Vector3(0.32, -0.34, 0.02),
  ]);
  const papCurveB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, -0.68, -0.02),
    new THREE.Vector3(-0.18, -0.28, 0.04),
  ]);
  endoParts.push(createTaperedTubeGeometry(papCurveA, 14, 0.068, 0.036, 10));
  endoParts.push(createTaperedTubeGeometry(papCurveB, 14, 0.062, 0.034, 10));

  const endocardiumGeo = registry.track(mergeBufferGeometriesWithOptionalAttr(endoParts));
  endocardiumGeo.setAttribute('uv2', endocardiumGeo.getAttribute('uv'));
  const endocardiumMesh = new THREE.Mesh(endocardiumGeo, endocardiumPbrMat);
  endocardiumMesh.userData.isHeroTarget = true;
  heartGroup.add(endocardiumMesh);

  // Delicate Mitral & Tricuspid Chordae Tendineae Filaments (1 batched LineSegments)
  const chordaeVerts = new Float32Array([
    0.32, -0.34, 0.02, 0.24, 0.16, -0.06,
    0.32, -0.34, 0.02, 0.38, 0.15, 0.04,
    0.32, -0.34, 0.02, 0.18, 0.18, 0.05,
    -0.18, -0.28, 0.04, -0.26, 0.14, 0.06,
    -0.18, -0.28, 0.04, -0.12, 0.16, 0.02,
    -0.18, -0.28, 0.04, -0.30, 0.12, -0.06,
  ]);
  const chordaeGeo = registry.track(new THREE.BufferGeometry());
  chordaeGeo.setAttribute('position', new THREE.BufferAttribute(chordaeVerts, 3));
  const chordaeMat = registry.track(
    new THREE.LineBasicMaterial({ color: 0xfde8ef, transparent: true, opacity: 0.72 }),
  );
  const chordaeLines = new THREE.LineSegments(chordaeGeo, chordaeMat);
  heartGroup.add(chordaeLines);

  // ── 4. Sculpted Organic Right & Left Atria + Pectinate Auricles (~6,200 tris) ──
  const rightAtriumGroup = new THREE.Group();
  rightAtriumGroup.position.set(-0.50, 0.45, 0.03);
  const raGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr([
      buildSculptedAtriumGeometry(0.44, 0.50, 0.40, 1.0, 34, 24),
      createTaperedTubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.02, 0.15, 0.18),
          new THREE.Vector3(0.20, 0.16, 0.34),
          new THREE.Vector3(0.35, 0.07, 0.31),
        ]),
        14,
        0.15,
        0.078,
        12,
      ),
    ]),
  );
  const raMesh = new THREE.Mesh(raGeo, myocardiumShaderMat);
  raMesh.castShadow = true;
  raMesh.renderOrder = 3;
  // Direct raycast on Right Atrium / SA Nodal Crest selects 'sa_node'
  raMesh.userData = { hotspotId: 'sa_node', isHeroTarget: true };
  rightAtriumGroup.add(raMesh);
  heartGroup.add(rightAtriumGroup);
  raycastTargets.push(raMesh);

  const leftAtriumGroup = new THREE.Group();
  leftAtriumGroup.position.set(0.36, 0.54, -0.30);
  const laGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr([
      buildSculptedAtriumGeometry(0.46, 0.42, 0.38, -1.0, 34, 24),
      createTaperedTubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.18, 0.02, 0.16),
          new THREE.Vector3(0.33, -0.02, 0.40),
          new THREE.Vector3(0.25, -0.06, 0.54),
        ]),
        14,
        0.14,
        0.072,
        12,
      ),
    ]),
  );
  const laMesh = new THREE.Mesh(laGeo, myocardiumShaderMat);
  laMesh.castShadow = true;
  laMesh.renderOrder = 3;
  laMesh.userData.isHeroTarget = true;
  leftAtriumGroup.add(laMesh);
  heartGroup.add(leftAtriumGroup);

  // ── 5. Batched Ascending Aorta, Aortic Arch, 3 Great Vessels & Pulmonary Veins (~4,900 tris, 1 draw call!) ──
  const arterialVesselGeos: THREE.BufferGeometry[] = [
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.02, 0.20, 0.04),
        new THREE.Vector3(-0.15, 0.72, 0.14),
        new THREE.Vector3(-0.12, 1.18, 0.08),
        new THREE.Vector3(0.08, 1.38, -0.05),
        new THREE.Vector3(0.34, 1.24, -0.25),
        new THREE.Vector3(0.38, 0.68, -0.48),
        new THREE.Vector3(0.28, -0.16, -0.58),
        new THREE.Vector3(0.20, -1.12, -0.60),
      ],
      0.225,
      0.175,
      54,
      24,
      true,
    ),
    // Brachiocephalic Trunk
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.12, 1.22, 0.04),
        new THREE.Vector3(-0.22, 1.56, 0.03),
        new THREE.Vector3(-0.29, 1.84, 0.0),
      ],
      0.088,
      0.074,
      18,
      16,
      true,
    ),
    // Left Common Carotid
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(0.06, 1.33, -0.04),
        new THREE.Vector3(0.06, 1.66, -0.06),
        new THREE.Vector3(0.05, 1.90, -0.08),
      ],
      0.068,
      0.058,
      18,
      16,
      true,
    ),
    // Left Subclavian
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(0.24, 1.26, -0.15),
        new THREE.Vector3(0.32, 1.58, -0.18),
        new THREE.Vector3(0.38, 1.82, -0.22),
      ],
      0.072,
      0.060,
      18,
      16,
      true,
    ),
    // 4 Pulmonary Veins entering Left Atrium
    ...buildOpenVesselGeometries(
      [new THREE.Vector3(0.58, 0.66, -0.40), new THREE.Vector3(1.02, 0.70, -0.50)],
      0.074,
      0.068,
      12,
      14,
      true,
    ),
    ...buildOpenVesselGeometries(
      [new THREE.Vector3(0.58, 0.42, -0.40), new THREE.Vector3(0.98, 0.38, -0.52)],
      0.074,
      0.068,
      12,
      14,
      true,
    ),
    ...buildOpenVesselGeometries(
      [new THREE.Vector3(0.14, 0.64, -0.44), new THREE.Vector3(-0.24, 0.66, -0.56)],
      0.072,
      0.066,
      12,
      14,
      true,
    ),
    ...buildOpenVesselGeometries(
      [new THREE.Vector3(0.14, 0.42, -0.44), new THREE.Vector3(-0.22, 0.38, -0.56)],
      0.072,
      0.066,
      12,
      14,
      true,
    ),
  ];
  const aortaMergedGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr(arterialVesselGeos),
  );
  const aortaGroup = new THREE.Group();
  const aortaMesh = new THREE.Mesh(aortaMergedGeo, aortaPbrMat);
  aortaMesh.castShadow = true;
  aortaMesh.userData = { hotspotId: 'aortic_arch', isHeroTarget: true };
  aortaGroup.add(aortaMesh);
  heartGroup.add(aortaGroup);
  raycastTargets.push(aortaMesh);

  // Sculpted RV Conus Arteriosus / Infundibulum root flaring organically into the Pulmonary Trunk
  const conusRootGeo = registry.track(
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.24, -0.06, 0.36),
        new THREE.Vector3(-0.20, 0.12, 0.44),
        new THREE.Vector3(-0.15, 0.26, 0.46),
      ]),
      14,
      0.295,
      0.202,
      16,
    ),
  );
  const conusRootMesh = new THREE.Mesh(conusRootGeo, myocardiumShaderMat);
  conusRootMesh.castShadow = true;
  conusRootMesh.renderOrder = 3;
  conusRootMesh.userData.isHeroTarget = true;
  heartGroup.add(conusRootMesh);

  // ── 6. Batched Pulmonary Artery Trunk + L/R Branches + SVC & IVC (~3,800 tris, 1 draw call!) ──
  const venousVesselGeos: THREE.BufferGeometry[] = [
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.18, 0.10, 0.44),
        new THREE.Vector3(-0.14, 0.28, 0.46),
        new THREE.Vector3(-0.04, 0.64, 0.42),
        new THREE.Vector3(0.10, 0.90, 0.19),
      ],
      0.212,
      0.172,
      26,
      20,
      false,
    ),
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(0.08, 0.90, 0.18),
        new THREE.Vector3(0.54, 0.89, 0.08),
        new THREE.Vector3(0.95, 0.84, -0.04),
      ],
      0.132,
      0.112,
      22,
      18,
      true,
    ),
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(0.06, 0.89, 0.12),
        new THREE.Vector3(-0.36, 0.85, -0.12),
        new THREE.Vector3(-0.88, 0.82, -0.22),
      ],
      0.130,
      0.110,
      22,
      18,
      true,
    ),
    // Superior Vena Cava + Brachiocephalic Venous Fork
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.56, 0.56, 0.02),
        new THREE.Vector3(-0.62, 1.08, -0.02),
        new THREE.Vector3(-0.62, 1.48, -0.04),
      ],
      0.156,
      0.142,
      24,
      18,
      false,
    ),
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.62, 1.44, -0.04),
        new THREE.Vector3(-0.74, 1.66, -0.04),
        new THREE.Vector3(-0.82, 1.82, -0.04),
      ],
      0.104,
      0.092,
      14,
      14,
      true,
    ),
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.60, 1.44, -0.02),
        new THREE.Vector3(-0.48, 1.65, 0.03),
        new THREE.Vector3(-0.38, 1.78, 0.06),
      ],
      0.098,
      0.086,
      14,
      14,
      true,
    ),
    // Inferior Vena Cava
    ...buildOpenVesselGeometries(
      [
        new THREE.Vector3(-0.52, 0.04, -0.26),
        new THREE.Vector3(-0.52, -0.62, -0.38),
        new THREE.Vector3(-0.50, -1.04, -0.44),
      ],
      0.148,
      0.138,
      18,
      18,
      true,
    ),
  ];
  const venousMergedGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr(venousVesselGeos),
  );
  const venousMesh = new THREE.Mesh(venousMergedGeo, venousPbrMat);
  venousMesh.castShadow = true;
  venousMesh.userData.isHeroTarget = true;
  heartGroup.add(venousMesh);

  // ── 7. Batched Epicardial Coronary Arterial Tree (LAD, D1, D2, LCx, RCA — 1 draw call!) ──
  const buildCoronaryBranch = (
    coords: Array<[number, number, number]>,
    rStart: number,
    rEnd: number,
    segs = 28,
  ) => {
    const pts = coords.map(([ux, uy, uz]) => sampleVentricleSurface(ux, uy, uz, 0.019));
    return createTaperedTubeGeometry(new THREE.CatmullRomCurve3(pts), segs, rStart, rEnd, 10);
  };

  const coronaryGeos: THREE.BufferGeometry[] = [
    // Left Anterior Descending (LAD)
    buildCoronaryBranch(
      [
        [-0.08, 0.62, 0.78],
        [-0.06, 0.34, 0.94],
        [0.02, 0.0, 1.0],
        [0.09, -0.38, 0.92],
        [0.14, -0.72, 0.68],
        [0.12, -0.94, 0.32],
      ],
      0.030,
      0.008,
      32,
    ),
    // Diagonal D1 & sub-branch
    buildCoronaryBranch(
      [
        [-0.04, 0.28, 0.95],
        [0.24, 0.14, 0.96],
        [0.52, -0.10, 0.84],
        [0.74, -0.38, 0.56],
      ],
      0.020,
      0.006,
      24,
    ),
    buildCoronaryBranch(
      [
        [0.26, 0.12, 0.95],
        [0.44, 0.04, 0.89],
        [0.64, -0.06, 0.76],
      ],
      0.013,
      0.004,
      16,
    ),
    // Diagonal D2
    buildCoronaryBranch(
      [
        [0.05, -0.12, 0.98],
        [0.32, -0.28, 0.90],
        [0.54, -0.54, 0.66],
      ],
      0.017,
      0.005,
      20,
    ),
    // Left Circumflex (LCx) + OM1
    buildCoronaryBranch(
      [
        [0.08, 0.62, 0.76],
        [0.56, 0.56, 0.60],
        [0.88, 0.44, 0.16],
        [0.86, 0.28, -0.44],
        [0.52, 0.05, -0.84],
      ],
      0.024,
      0.007,
      28,
    ),
    buildCoronaryBranch(
      [
        [0.86, 0.42, 0.24],
        [0.92, 0.04, 0.38],
        [0.82, -0.42, 0.36],
      ],
      0.016,
      0.005,
      20,
    ),
    // Right Coronary Artery (RCA) + Acute Marginal
    buildCoronaryBranch(
      [
        [-0.24, 0.56, 0.78],
        [-0.66, 0.40, 0.62],
        [-0.90, 0.12, 0.38],
        [-0.86, -0.24, 0.02],
        [-0.64, -0.50, -0.56],
      ],
      0.024,
      0.007,
      28,
    ),
    buildCoronaryBranch(
      [
        [-0.84, 0.14, 0.50],
        [-0.62, -0.22, 0.74],
        [-0.26, -0.56, 0.78],
      ],
      0.015,
      0.005,
      20,
    ),
  ];
  const coronaryMergedGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr(coronaryGeos),
  );
  const coronaryMesh = new THREE.Mesh(coronaryMergedGeo, coronaryShaderMat);
  coronaryMesh.renderOrder = 4;
  coronaryMesh.userData = { hotspotId: 'coronary_lad', isHeroTarget: true };
  heartGroup.add(coronaryMesh);
  raycastTargets.push(coronaryMesh);

  // ── 8. Continuous Subendocardial SA -> AV -> His -> Purkinje Arborization (1 draw call!) ──
  const saPos = new THREE.Vector3(-0.56, 0.58, 0.20);
  const avPos = new THREE.Vector3(-0.11, 0.28, 0.11);
  const hisPos = new THREE.Vector3(-0.01, 0.02, 0.11);

  const conductionGeos: THREE.BufferGeometry[] = [
    // SA Pacemaker Crest -> 3 Internodal Tracts (phase 0.00 -> 0.34)
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([saPos, new THREE.Vector3(-0.35, 0.54, 0.24), avPos]),
      20, 0.024, 0.015, 10, [0.0, 0.34],
    ),
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([saPos, new THREE.Vector3(-0.38, 0.42, 0.21), avPos]),
      20, 0.020, 0.014, 10, [0.0, 0.34],
    ),
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([saPos, new THREE.Vector3(-0.34, 0.46, 0.04), avPos]),
      20, 0.020, 0.014, 10, [0.0, 0.34],
    ),
    // Bundle of His -> Left & Right Bundle Branches -> Purkinje Subendocardial Tree (phase 0.32 -> 1.00)
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        avPos, hisPos,
        new THREE.Vector3(0.12, -0.45, 0.16),
        new THREE.Vector3(0.30, -0.92, 0.16),
        new THREE.Vector3(0.58, -0.56, 0.22),
        new THREE.Vector3(0.66, -0.06, 0.18),
      ]),
      34, 0.022, 0.009, 10, [0.32, 1.0],
    ),
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        avPos, hisPos,
        new THREE.Vector3(0.16, -0.44, -0.02),
        new THREE.Vector3(0.32, -0.90, -0.08),
        new THREE.Vector3(0.58, -0.50, -0.20),
        new THREE.Vector3(0.62, 0.02, -0.22),
      ]),
      34, 0.020, 0.009, 10, [0.32, 1.0],
    ),
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        avPos, hisPos,
        new THREE.Vector3(0.08, -0.50, 0.24),
        new THREE.Vector3(0.26, -0.96, 0.16),
        new THREE.Vector3(0.44, -0.62, 0.30),
      ]),
      28, 0.018, 0.008, 10, [0.34, 1.0],
    ),
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        avPos, hisPos,
        new THREE.Vector3(-0.14, -0.42, 0.18),
        new THREE.Vector3(0.02, -0.82, 0.22),
        new THREE.Vector3(-0.34, -0.54, 0.28),
        new THREE.Vector3(-0.50, -0.08, 0.24),
      ]),
      32, 0.020, 0.009, 10, [0.34, 1.0],
    ),
    createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        avPos, hisPos,
        new THREE.Vector3(-0.18, -0.38, 0.04),
        new THREE.Vector3(-0.36, -0.66, 0.02),
        new THREE.Vector3(-0.52, -0.24, -0.10),
      ]),
      26, 0.018, 0.008, 10, [0.36, 1.0],
    ),
  ];
  const purkinjeMergedGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr(conductionGeos, 'aPathPhase'),
  );
  const purkinjeMesh = new THREE.Mesh(purkinjeMergedGeo, purkinjeShaderMat);
  purkinjeMesh.renderOrder = 6;
  purkinjeMesh.userData.isHeroTarget = true;
  heartGroup.add(purkinjeMesh);

  // ── 9. Grounded Surgical Diagnostic Telemetry Cradle & Rear C-Arm Biplane Arch (~5,600 tris) ──
  const cradleGroup = new THREE.Group();
  cradleGroup.position.y = -1.62;

  // Grounded Operating Room Plinth Deck (receives soft shadow from beating heart)
  const plinthPoints = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(2.65, -0.14),
    new THREE.Vector2(2.65, -0.04),
    new THREE.Vector2(2.42, 0.02),
    new THREE.Vector2(2.05, 0.02),
    new THREE.Vector2(1.98, -0.01),
    new THREE.Vector2(0.0, -0.01),
  ];
  const plinthGeo = registry.track(new THREE.LatheGeometry(plinthPoints, 64));
  normalizeWorldBoxUvs(plinthGeo, 0.38);
  const plinthMesh = new THREE.Mesh(plinthGeo, theaterDeckMat);
  plinthMesh.receiveShadow = true;
  cradleGroup.add(plinthMesh);

  // Machined Brushed-Titanium Diagnostic Cradle Bezel + Rear C-Arm Gantry Arch (merged!)
  const titaniumParts: THREE.BufferGeometry[] = [];
  const bezelPoints = [
    new THREE.Vector2(0.86, 0.0),
    new THREE.Vector2(0.95, 0.05),
    new THREE.Vector2(1.04, 0.03),
    new THREE.Vector2(1.96, 0.03),
    new THREE.Vector2(2.04, 0.09),
    new THREE.Vector2(2.16, 0.08),
    new THREE.Vector2(2.22, 0.01),
    new THREE.Vector2(0.86, 0.0),
  ];
  const bezelGeo = new THREE.LatheGeometry(bezelPoints, 64);
  normalizeWorldBoxUvs(bezelGeo, 0.55);
  titaniumParts.push(bezelGeo);

  // Rear Biplane C-Arm Imaging Arch (sweeps high above y = 4.95 so 0% overlap on Aortic Arch branches!)
  const cArmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.04, -2.02),
    new THREE.Vector3(0.0, 1.35, -2.38),
    new THREE.Vector3(0.0, 3.15, -2.25),
    new THREE.Vector3(0.0, 4.55, -1.35),
    new THREE.Vector3(0.0, 4.98, -0.25),
  ]);
  const cArmGeo = createTaperedTubeGeometry(cArmCurve, 34, 0.095, 0.068, 14);
  normalizeWorldBoxUvs(cArmGeo, 0.55);
  titaniumParts.push(cArmGeo);

  // Rear C-Arm Bolted Base Mounting Flange + Upper Flat-Panel Detector Cowl (high above camera frustum)
  const flangeGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.14, 24);
  flangeGeo.translate(0, 0.08, -2.02);
  normalizeWorldBoxUvs(flangeGeo, 0.6);
  titaniumParts.push(flangeGeo);

  const detectorGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.09, 24);
  detectorGeo.rotateX(0.28);
  detectorGeo.translate(0, 4.96, -0.24);
  normalizeWorldBoxUvs(detectorGeo, 0.6);
  titaniumParts.push(detectorGeo);

  // Left & Right Turret Mounting Flanges on Cradle Rim for Articulated Defib Gantry Booms
  const leftTurretFlange = new THREE.CylinderGeometry(0.16, 0.21, 0.12, 24);
  leftTurretFlange.translate(-1.98, 0.09, 0.24);
  normalizeWorldBoxUvs(leftTurretFlange, 0.6);
  titaniumParts.push(leftTurretFlange);

  const rightTurretFlange = new THREE.CylinderGeometry(0.16, 0.21, 0.12, 24);
  rightTurretFlange.translate(1.98, 0.09, 0.24);
  normalizeWorldBoxUvs(rightTurretFlange, 0.6);
  titaniumParts.push(rightTurretFlange);

  const cradleTitaniumGeo = registry.track(
    mergeBufferGeometriesWithOptionalAttr(titaniumParts),
  );
  const cradleTitaniumMesh = new THREE.Mesh(cradleTitaniumGeo, surgicalTitaniumMat);
  cradleTitaniumMesh.castShadow = true;
  cradleTitaniumMesh.receiveShadow = true;
  cradleGroup.add(cradleTitaniumMesh);

  // Live GPU Radial ECG P-QRS-T Sweep Halo Disc (`TelemetryCradleRingGLSL`)
  const ringDiscGeo = registry.track(new THREE.RingGeometry(0.84, 2.02, 80, 2));
  const ringDiscMesh = new THREE.Mesh(ringDiscGeo, cradleRingShaderMat);
  ringDiscMesh.rotation.x = -Math.PI * 0.5;
  ringDiscMesh.position.y = 0.048;
  ringDiscMesh.renderOrder = 5;
  cradleGroup.add(ringDiscMesh);

  rootGroup.add(cradleGroup);

  // ── 10. Grounded Articulated Twin-Paddle 200J Biphasic Defibrillator Gantry ──
  // Bolted cleanly into the left/right turret flanges on the Telemetry Cradle (Rule 4!)
  const createArticulatedPaddleBoom = (side: -1 | 1): { pivot: THREE.Group; electrodeTip: THREE.Object3D } => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.98, -1.52, 0.24);

    // Curved articulated surgical boom arm + ergonomic Lathe-sculpted electrode housing
    const boomCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.18, 0.85, 0.08),
      new THREE.Vector3(-side * 0.18, 1.68, 0.04),
      new THREE.Vector3(-side * 0.52, side < 0 ? 2.12 : 1.18, 0.0),
    ]);
    const boomGeo = registry.track(createTaperedTubeGeometry(boomCurve, 26, 0.058, 0.038, 14));
    normalizeWorldBoxUvs(boomGeo, 0.65);
    const boomMesh = new THREE.Mesh(boomGeo, surgicalTitaniumMat);
    pivot.add(boomMesh);

    const tipPos = boomCurve.getPoint(1);
    const paddleProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.26, 0.0),
      new THREE.Vector2(0.28, 0.05),
      new THREE.Vector2(0.22, 0.14),
      new THREE.Vector2(0.11, 0.22),
      new THREE.Vector2(0.0, 0.24),
    ];
    const paddleGeo = registry.track(new THREE.LatheGeometry(paddleProfile, 28));
    paddleGeo.rotateZ(side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    normalizeWorldBoxUvs(paddleGeo, 0.7);
    const paddleMesh = new THREE.Mesh(paddleGeo, paddleElectrodeMat);
    paddleMesh.position.copy(tipPos);
    pivot.add(paddleMesh);

    const electrodeTip = new THREE.Object3D();
    electrodeTip.position.copy(tipPos).add(new THREE.Vector3(-side * 0.04, 0, 0));
    pivot.add(electrodeTip);

    return { pivot, electrodeTip };
  };

  const sternumBoom = createArticulatedPaddleBoom(-1);
  const apexBoom = createArticulatedPaddleBoom(1);
  rootGroup.add(sternumBoom.pivot);
  rootGroup.add(apexBoom.pivot);

  // Twin Helical 200J Biphasic Plasma Discharge Ribbons (`DefibBiphasicArcGLSL` — always mounted & visible!)
  const buildPlasmaRibbonGeo = (archY: number, archZ: number, radius: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.42, 0.58, 0.32),
      new THREE.Vector3(-0.46, 0.26 + archY, 0.68 + archZ),
      new THREE.Vector3(0.46, -0.14 - archY * 0.5, 0.66 - archZ * 0.5),
      new THREE.Vector3(1.42, -0.36, 0.32),
    ]);
    return registry.track(new THREE.TubeGeometry(curve, 36, radius, 8, false));
  };

  const plasmaArcA = new THREE.Mesh(buildPlasmaRibbonGeo(0.09, 0.06, 0.048), defibArcMatA);
  const plasmaArcB = new THREE.Mesh(buildPlasmaRibbonGeo(-0.08, -0.04, 0.030), defibArcMatB);
  plasmaArcA.renderOrder = 10;
  plasmaArcB.renderOrder = 11;
  rootGroup.add(plasmaArcA);
  rootGroup.add(plasmaArcB);

  const heroAnchor = new THREE.Vector3(0.05, -0.08, 0.05);
  const heroRadius = 1.25;

  const colSinusEmerald = new THREE.Color(0x10b981);
  const colCodeCrimson = new THREE.Color(0xf43f5e);
  const colWarnAmber = new THREE.Color(0xf59e0b);
  const colBradySky = new THREE.Color(0x38bdf8);

  const hotspotPositions: Record<AnatomyHotspotId, THREE.Vector3> = {
    left_ventricle: new THREE.Vector3(...ANATOMY_HOTSPOTS[0].position),
    aortic_arch: new THREE.Vector3(...ANATOMY_HOTSPOTS[1].position),
    sa_node: new THREE.Vector3(...ANATOMY_HOTSPOTS[2].position),
    coronary_lad: new THREE.Vector3(...ANATOMY_HOTSPOTS[3].position),
  };

  // ── 11. Zero-Allocation Frame Update (0 PointLights, 0 Geometry Rebuilds!) ──
  let lastDeformedSystole = Number.NaN;
  let lastDeformedQuiver = Number.NaN;
  const updateFrame: CardiacSceneRig['updateFrame'] = ({
    cycle,
    rhythm,
    heartRateBpm,
    defibState,
    chargeProgress,
    shockArcIntensity,
    perfusionNorm,
    xrayMode,
    selectedHotspot,
    lightingPreset,
    timeSec,
  }) => {
    const systole = cycle.ventricularSystole;
    const quiver = cycle.fibrillationQuiver;

    // A. Real-Time Biventricular Systolic Contraction, Apical Torsion & V-Fib Quiver
    // Skip redundant vertex re-uploads during quiescent diastole plateaus
    const needsVertexUpdate =
      Number.isNaN(lastDeformedSystole) ||
      quiver > 0.04 ||
      lastDeformedQuiver > 0.04 ||
      Math.abs(systole - lastDeformedSystole) >= 0.0008;

    if (needsVertexUpdate) {
      lastDeformedSystole = systole;
      lastDeformedQuiver = quiver;
      const pos = ventricleGeo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;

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
          const w1 = Math.sin(bx * 8.4 + timeSec * 28.0) * Math.cos(by * 9.4 - timeSec * 21.0);
          const w2 = Math.sin(bz * 10.2 - timeSec * 33.0 + bx * 4.0);
          const disp = quiver * 0.044 * (0.65 * w1 + 0.35 * w2);
          nx += bx * disp;
          ny += by * disp * 0.7;
          nz += bz * disp;
        }

        arr[i3] = nx;
        arr[i3 + 1] = ny;
        arr[i3 + 2] = nz;
      }
      pos.needsUpdate = true;
    }

    // B. P-Wave Atrial Systole & Aortic Windkessel Pulse
    const atrialScale = 1 - 0.105 * cycle.atrialContraction;
    rightAtriumGroup.scale.set(atrialScale, 1 - 0.068 * cycle.atrialContraction, atrialScale);
    leftAtriumGroup.scale.set(atrialScale, 1 - 0.062 * cycle.atrialContraction, atrialScale);

    const aortaPulse = 1 + 0.042 * systole;
    aortaGroup.scale.set(aortaPulse, 1 + 0.015 * systole, aortaPulse);

    // C. Custom GLSL Shader Uniform Sync
    const isCodeBlue = rhythm === 'V_FIB' || rhythm === 'V_TACH';
    const fibAmount = rhythm === 'V_FIB' ? 1.0 : rhythm === 'V_TACH' ? 0.55 : 0.0;
    const daylightFactor = lightingPreset === 'daylight' ? 1.0 : 0.0;

    const myoU = myocardiumShaderMat.uniforms;
    myoU.uTime.value = timeSec;
    myoU.uWaveProgress.value = cycle.purkinjeWaveProgress;
    myoU.uWaveActive.value = rhythm === 'V_FIB' ? 0.15 : 1.0;
    myoU.uPerfusionNorm.value = perfusionNorm;
    myoU.uCutawayEnabled.value = xrayMode ? 1.0 : 0.0;
    myoU.uFibrillation.value = fibAmount;
    myoU.uShockIntensity.value = shockArcIntensity;
    myoU.uDaylightFactor.value = daylightFactor;
    if (selectedHotspot) {
      (myoU.uHighlightPos.value as THREE.Vector3).copy(hotspotPositions[selectedHotspot]);
      myoU.uHighlightStrength.value = 0.75 + 0.25 * Math.sin(timeSec * 5.2);
    } else {
      myoU.uHighlightStrength.value = 0.0;
    }

    // Keep both internal meshes mounted & visible so zero lazy shader compile occurs on cutaway toggle
    endocardiumMesh.visible = true;
    chordaeLines.visible = true;

    const purkU = purkinjeShaderMat.uniforms;
    purkU.uTime.value = timeSec;
    purkU.uPurkinjeProgress.value = cycle.purkinjeWaveProgress;
    purkU.uXrayBoost.value = xrayMode ? 1.85 : 0.88;
    purkU.uFibrillation.value = fibAmount;
    purkU.uShockIntensity.value = shockArcIntensity;

    const corU = coronaryShaderMat.uniforms;
    corU.uTime.value = timeSec;
    corU.uCoronaryFlush.value = cycle.coronaryFlush;
    corU.uPerfusionNorm.value = perfusionNorm;
    corU.uHighlightLad.value = selectedHotspot === 'coronary_lad' ? 1.0 : 0.0;
    corU.uCutawayDim.value = xrayMode ? 0.75 : 0.0;

    // D. Articulated Defibrillator Gantry Booms & 200J Biphasic Plasma Arc
    const engage =
      defibState === 'READY_200J' ||
      defibState === 'SHOCK_DELIVERED' ||
      shockArcIntensity > 0.02
        ? 1.0
        : defibState === 'CHARGING'
          ? 0.45 + 0.55 * chargeProgress
          : isCodeBlue
            ? 0.42
            : 0.0;

    // Retracted cleanly outward in calm NSR; pivot smoothly inward to contact myocardium on Charge/Shock
    sternumBoom.pivot.rotation.z = 0.26 * (1 - engage);
    apexBoom.pivot.rotation.z = -0.26 * (1 - engage);

    paddleElectrodeMat.emissiveIntensity =
      shockArcIntensity > 0.02
        ? 2.8 * shockArcIntensity
        : defibState === 'READY_200J'
          ? 1.2 + 0.6 * Math.sin(timeSec * 12.0)
          : 0.28 + 0.55 * chargeProgress;

    for (const arcMat of [defibArcMatA, defibArcMatB]) {
      arcMat.uniforms.uTime.value = timeSec;
      arcMat.uniforms.uArcIntensity.value = shockArcIntensity;
      arcMat.uniforms.uChargeProgress.value =
        defibState === 'READY_200J' ? 1.0 : chargeProgress;
    }

    // E. Grounded Surgical Telemetry Cradle Floor Ring (`TelemetryCradleRingGLSL`)
    const ringU = cradleRingShaderMat.uniforms;
    ringU.uTime.value = timeSec;
    ringU.uHeartRateBpm.value = heartRateBpm > 0 ? heartRateBpm : 160;
    ringU.uDaylightFactor.value = daylightFactor;
    ringU.uRhythmCode.value =
      rhythm === 'V_FIB'
        ? 1
        : rhythm === 'V_TACH'
          ? 2
          : rhythm === 'BRADYCARDIA'
            ? 3
            : rhythm === 'SEPTIC_SHOCK'
              ? 4
              : 0;

    const statusCol = ringU.uStatusColor.value as THREE.Color;
    if (shockArcIntensity > 0.1) {
      statusCol.copy(colBradySky);
    } else if (isCodeBlue) {
      statusCol.copy(colCodeCrimson);
    } else if (
      rhythm === 'SEPTIC_SHOCK' ||
      defibState === 'CHARGING' ||
      defibState === 'READY_200J'
    ) {
      statusCol.copy(colWarnAmber);
    } else if (rhythm === 'BRADYCARDIA') {
      statusCol.copy(colBradySky);
    } else {
      statusCol.copy(colSinusEmerald);
    }

    // Adapt surgical floor deck tint cleanly between Diagnostic Dark & Daylight OR
    theaterDeckMat.color.setHex(lightingPreset === 'daylight' ? 0xdbe5f0 : 0x152033);
  };

  const dispose = () => {
    registry.disposeAll();
  };

  return {
    rootGroup,
    heartGroup,
    heroAnchor,
    heroRadius,
    raycastTargets,
    updateFrame,
    dispose,
  };
}
