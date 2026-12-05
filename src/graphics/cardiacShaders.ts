import * as THREE from 'three';

/**
 * 5 Custom GLSL Shaders for MedCore EHR Surgical Cardiology Theater:
 *  1. CardiacConductionXRayGLSL   — Subsurface myocardium + SA->AV->Purkinje wave + X-Ray cutaway
 *  2. PurkinjeConduitGLSL         — Subendocardial SA->AV->His->Purkinje action-potential wave
 *  3. CoronaryPerfusionFlowGLSL   — Diastolic pulsatile epicardial LAD/LCx/RCA arterial flow
 *  4. DefibBiphasicArcGLSL        — 200J Biphasic Truncated Exponential cyan plasma discharge
 *  5. TelemetryCradleRingGLSL     — Grounded surgical floor halo w/ live P-QRS-T ECG sweep
 */

// ---------------------------------------------------------------------------
// 1. CardiacConductionXRayGLSL
// ---------------------------------------------------------------------------

export const CARDIAC_CONDUCTION_XRAY_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec2 vUv;
  varying float vConductionDist;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    // Normalized anatomical depolarization distance:
    // SA Node (-0.56, 0.58, 0.20) -> Atria -> AV Node -> Apex (0.34, -1.20, 0.14) -> Lateral Base
    vec3 saNode = vec3(-0.56, 0.58, 0.20);
    float rawDist = length(position - saNode);
    vConductionDist = clamp(rawDist / 2.05, 0.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const CARDIAC_CONDUCTION_XRAY_FRAG = /* glsl */ `
  uniform sampler2D uAlbedoMap;
  uniform sampler2D uRoughnessMap;
  uniform float uTime;
  uniform float uWaveProgress;
  uniform float uWaveActive;
  uniform float uPerfusionNorm;
  uniform float uCutawayEnabled;
  uniform float uFibrillation;
  uniform float uShockIntensity;
  uniform float uDaylightFactor;
  uniform vec3 uHighlightPos;
  uniform float uHighlightStrength;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec2 vUv;
  varying float vConductionDist;

  void main() {
    // Interactive X-Ray Cross-Section Cutaway Plane (slices anterior ventricular wall cleanly)
    float cutMetric = dot(vLocalPos, normalize(vec3(0.16, 0.10, 0.98))) - 0.16;
    float cutRim = 0.0;
    if (uCutawayEnabled > 0.5) {
      if (cutMetric > 0.0) {
        discard;
      }
      cutRim = 1.0 - smoothstep(-0.075, 0.0, cutMetric);
    }

    vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotV = max(dot(N, V), 0.001);

    vec3 texSample = texture2D(uAlbedoMap, vUv * 2.4).rgb;
    float roughSample = texture2D(uRoughnessMap, vUv * 2.4).r;

    // Rich surgical wet myocardium + sub-epicardial coronary sulcus adipose tissue
    vec3 oxyTissue = mix(vec3(0.42, 0.035, 0.085), vec3(0.76, 0.075, 0.16), texSample.r);
    vec3 hypoxicTissue = vec3(0.36, 0.045, 0.12);
    vec3 baseTissue = mix(hypoxicTissue, oxyTissue, clamp(0.35 + uPerfusionNorm * 0.65, 0.0, 1.0));

    // Anatomical golden-cream epicardial adipose bands along interventricular & AV sulci
    float aivSulcus = exp(-pow((vLocalPos.x - 0.04 - vLocalPos.y * 0.08) / 0.10, 2.0)) *
                      smoothstep(0.22, 0.58, vLocalPos.z) *
                      smoothstep(-0.92, 0.52, vLocalPos.y);
    float avSulcus = exp(-pow((vLocalPos.y - 0.30) / 0.075, 2.0)) * smoothstep(-0.2, 0.55, vLocalPos.z);
    float adiposeMask = clamp((aivSulcus * 0.72 + avSulcus * 0.58) * (0.65 + 0.35 * texSample.g), 0.0, 0.78);
    baseTissue = mix(baseTissue, vec3(0.88, 0.68, 0.36), adiposeMask);

    // Wrapped subsurface scattering diffuse + dual surgical theater light rig
    vec3 keyDir = normalize(vec3(0.55, 0.72, 0.42));
    float wrapDiff = clamp((dot(N, keyDir) + 0.42) / 1.42, 0.0, 1.0);
    float backTranslucency = pow(clamp(dot(-N, keyDir), 0.0, 1.0), 2.4) * 0.32;

    // Wet epicardial specular lobe
    vec3 H = normalize(V + keyDir);
    float shininess = mix(48.0, 108.0, 1.0 - roughSample);
    float spec = pow(max(dot(N, H), 0.0), shininess) * 0.54;
    float fresnel = pow(1.0 - NdotV, 4.6) * smoothstep(-1.26, -0.45, vLocalPos.y);

    vec3 ambientTint = mix(vec3(0.11, 0.12, 0.17), vec3(0.34, 0.36, 0.40), uDaylightFactor);
    vec3 color = baseTissue * (ambientTint + vec3(1.04, 0.96, 0.94) * wrapDiff * 0.94);
    color += vec3(0.84, 0.12, 0.22) * backTranslucency * (0.4 + 0.6 * uPerfusionNorm);
    // Warm arterial ruby rim sheen (zero white-chalk apex washout)
    color += mix(vec3(0.72, 0.12, 0.24), vec3(0.86, 0.38, 0.48), uDaylightFactor * 0.4) * fresnel * 0.28;
    color += vec3(1.0, 0.95, 0.94) * spec;

    // Cyan SA -> AV -> Bundle of His -> Purkinje depolarization wavefront & branching filaments (ZERO polka-dot grid)
    float waveBand = exp(-pow((vConductionDist - uWaveProgress) / 0.065, 2.0)) * uWaveActive;
    float fibFilament = 0.0;
    if (uFibrillation > 0.02) {
      float theta = atan(vLocalPos.z, vLocalPos.x + 0.0001);
      float branchCoord = theta * 3.0 + vLocalPos.y * 2.8 + 0.32 * sin(vLocalPos.y * 6.5);
      float branchLine = pow(max(0.0, cos(branchCoord)), 28.0);
      float sweepFront = exp(-pow((fract(vConductionDist * 1.8 - uTime * 1.55) - 0.5) / 0.13, 2.0));
      fibFilament = branchLine * sweepFront * uFibrillation;
    }

    // Chromatic mix toward luminous electric cyan instead of additive white washout
    float cyanMix = clamp(
      waveBand * (uCutawayEnabled > 0.5 ? 0.82 : 0.38) + fibFilament * 0.62,
      0.0,
      0.76
    );
    color = mix(color, vec3(0.04, 0.78, 0.98), cyanMix);

    // Surgical cross-section poche bevel rim during X-Ray Cutaway
    if (cutRim > 0.001) {
      vec3 pocheCol = mix(vec3(0.92, 0.20, 0.36), vec3(0.20, 0.88, 1.0), smoothstep(0.45, 0.98, cutRim));
      color = mix(color, pocheCol * 1.22, cutRim * 0.88);
    }

    // 3D Direct Raycast Anatomical Region Focus Ring (replaces primitive sphere pins!)
    if (uHighlightStrength > 0.01) {
      float dFocus = length(vLocalPos - uHighlightPos);
      float focusRing = exp(-pow((dFocus - 0.26) / 0.055, 2.0));
      float focusCore = exp(-pow(dFocus / 0.24, 2.0)) * 0.35;
      color += vec3(0.24, 0.88, 1.0) * (focusRing * 1.15 + focusCore) * uHighlightStrength;
    }

    // 200J Biphasic Defibrillation Myocardial Reset Ripple
    if (uShockIntensity > 0.01) {
      float shockRipple = 0.55 + 0.45 * sin(vLocalPos.x * 12.0 - uTime * 38.0);
      color += vec3(0.42, 0.94, 1.0) * uShockIntensity * shockRipple * 0.88;
    }

    // Solid opaque wet muscle in normal surgical view; slight crystal edge in X-Ray cutaway
    float alpha = uCutawayEnabled > 0.5 ? 0.90 : 1.0;
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCardiacConductionXRayMaterial(
  albedoMap: THREE.Texture,
  roughnessMap: THREE.Texture,
  normalMap: THREE.Texture,
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: CARDIAC_CONDUCTION_XRAY_VERT,
    fragmentShader: CARDIAC_CONDUCTION_XRAY_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uAlbedoMap: { value: albedoMap },
      uRoughnessMap: { value: roughnessMap },
      uTime: { value: 0 },
      uWaveProgress: { value: 0.2 },
      uWaveActive: { value: 1.0 },
      uPerfusionNorm: { value: 1.0 },
      uCutawayEnabled: { value: 0.0 },
      uFibrillation: { value: 0.0 },
      uShockIntensity: { value: 0.0 },
      uDaylightFactor: { value: 0.0 },
      uHighlightPos: { value: new THREE.Vector3(0, 0, 0) },
      uHighlightStrength: { value: 0.0 },
    },
  });
  mat.userData.tvtCustomShader = 'CardiacConductionXRayGLSL';
  // Expose PBR texture slots for runtime telemetry inspection
  Object.assign(mat, { map: albedoMap, roughnessMap, normalMap });
  return mat;
}

// ---------------------------------------------------------------------------
// 2. PurkinjeConduitGLSL
// ---------------------------------------------------------------------------

export const PURKINJE_CONDUIT_VERT = /* glsl */ `
  attribute float aPathPhase;
  varying float vPathPhase;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vPathPhase = aPathPhase;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PURKINJE_CONDUIT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPurkinjeProgress;
  uniform float uXrayBoost;
  uniform float uFibrillation;
  uniform float uShockIntensity;

  varying float vPathPhase;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float rim = 0.45 + 0.55 * (1.0 - abs(dot(normalize(vWorldNormal), V)));

    // SA/AV nodal gold (0..0.32) transitioning smoothly into Bundle of His & Purkinje cyan (0.32..1.0)
    vec3 baseCol = mix(vec3(0.99, 0.82, 0.22), vec3(0.14, 0.84, 0.98), smoothstep(0.20, 0.46, vPathPhase));

    float pulse = exp(-pow((vPathPhase - uPurkinjeProgress) / 0.14, 2.0));
    if (uFibrillation > 0.05) {
      pulse = 0.45 + 0.55 * sin(vPathPhase * 26.0 - uTime * 28.0);
      baseCol = mix(baseCol, vec3(0.98, 0.32, 0.48), 0.45 * uFibrillation);
    }

    vec3 glow = baseCol * (0.62 + 1.85 * pulse) * rim * uXrayBoost;
    glow += vec3(0.75, 0.96, 1.0) * uShockIntensity * 1.4;
    float alpha = clamp(mix(0.42, 0.96, uXrayBoost * 0.5) + pulse * 0.35, 0.25, 1.0);

    gl_FragColor = vec4(glow, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPurkinjeConduitMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: PURKINJE_CONDUIT_VERT,
    fragmentShader: PURKINJE_CONDUIT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPurkinjeProgress: { value: 0.25 },
      uXrayBoost: { value: 1.0 },
      uFibrillation: { value: 0.0 },
      uShockIntensity: { value: 0.0 },
    },
  });
  mat.userData.tvtCustomShader = 'PurkinjeConduitGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 3. CoronaryPerfusionFlowGLSL
// ---------------------------------------------------------------------------

export const CORONARY_PERFUSION_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const CORONARY_PERFUSION_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uCoronaryFlush;
  uniform float uPerfusionNorm;
  uniform float uHighlightLad;
  uniform float uCutawayDim;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(vec3(0.5, 0.75, 0.44));
    float diff = 0.35 + 0.65 * max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, normalize(V + L)), 0.0), 48.0) * 0.55;

    // Pulsatile diastolic flow packet streaming from ostium (vUv.x=0) toward apex (vUv.x=1)
    float flowWave = 0.5 + 0.5 * sin((vUv.x * 4.5 - uTime * 2.6) * 6.28318);
    vec3 oxyCol = vec3(0.95, 0.16, 0.32);
    vec3 hypoxCol = vec3(0.35, 0.32, 0.72);
    vec3 col = mix(hypoxCol, oxyCol, clamp(uPerfusionNorm, 0.0, 1.0)) * diff;
    col += vec3(1.0, 0.36, 0.48) * flowWave * uCoronaryFlush * uPerfusionNorm * 0.55;
    col += vec3(0.22, 0.88, 1.0) * uHighlightLad * (0.55 + 0.45 * flowWave);
    col += vec3(1.0) * spec;

    float alpha = mix(0.96, 0.36, uCutawayDim);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCoronaryPerfusionMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: CORONARY_PERFUSION_VERT,
    fragmentShader: CORONARY_PERFUSION_FRAG,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uCoronaryFlush: { value: 0.7 },
      uPerfusionNorm: { value: 1.0 },
      uHighlightLad: { value: 0.0 },
      uCutawayDim: { value: 0.0 },
    },
  });
  mat.userData.tvtCustomShader = 'CoronaryPerfusionFlowGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 4. DefibBiphasicArcGLSL
// ---------------------------------------------------------------------------

export const DEFIB_BIPHASIC_ARC_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uArcIntensity;
  uniform float uStrandSeed;

  varying vec2 vUv;
  varying float vEnvelope;

  void main() {
    vUv = uv;
    float u = uv.x;
    float env = sin(u * 3.14159265);
    vEnvelope = env;

    vec3 displaced = position;
    // GPU-driven high-voltage Lorentz plasma arc writhe (0 CPU allocations/frame!)
    float jitterAmp = mix(0.012, 0.24, clamp(uArcIntensity, 0.0, 1.0)) * env;
    float t = uTime * 34.0 + uStrandSeed * 3.7;
    displaced.y += (sin(u * 22.0 + t) * 0.65 + cos(u * 37.0 - t * 1.3) * 0.35) * jitterAmp;
    displaced.z += (cos(u * 19.0 - t * 1.1) * 0.65 + sin(u * 31.0 + t * 1.5) * 0.35) * jitterAmp;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const DEFIB_BIPHASIC_ARC_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uArcIntensity;
  uniform float uChargeProgress;

  varying vec2 vUv;
  varying float vEnvelope;

  void main() {
    float coreMask = 1.0 - abs(vUv.y - 0.5) * 2.0;
    coreMask = pow(clamp(coreMask, 0.0, 1.0), 1.6);

    float pulse = 0.65 + 0.35 * sin(vUv.x * 28.0 - uTime * 24.0);
    // Subtle standby diagnostic field -> amber-cyan charge -> blazing 200J white-cyan plasma arc
    float standbyAlpha = 0.055 * vEnvelope;
    float chargeAlpha = uChargeProgress * 0.26 * vEnvelope * pulse;
    float shockAlpha = uArcIntensity * 0.98 * (0.35 + 0.65 * vEnvelope);

    vec3 chargeCol = mix(vec3(0.14, 0.72, 0.96), vec3(0.98, 0.76, 0.22), uChargeProgress);
    vec3 shockCol = mix(vec3(0.12, 0.85, 0.99), vec3(0.96, 0.99, 1.0), pow(coreMask, 2.2));
    vec3 finalCol = uArcIntensity > 0.04 ? shockCol * (1.2 + uArcIntensity * 1.6) : chargeCol;

    float alpha = clamp(max(standbyAlpha, max(chargeAlpha, shockAlpha)) * coreMask, 0.0, 1.0);
    gl_FragColor = vec4(finalCol, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createDefibBiphasicArcMaterial(strandSeed = 1.0): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: DEFIB_BIPHASIC_ARC_VERT,
    fragmentShader: DEFIB_BIPHASIC_ARC_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uArcIntensity: { value: 0.0 },
      uChargeProgress: { value: 0.0 },
      uStrandSeed: { value: strandSeed },
    },
  });
  mat.userData.tvtCustomShader = 'DefibBiphasicArcGLSL';
  return mat;
}

// ---------------------------------------------------------------------------
// 5. TelemetryCradleRingGLSL
// ---------------------------------------------------------------------------

export const TELEMETRY_CRADLE_RING_VERT = /* glsl */ `
  varying vec2 vLocalXZ;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    // Disc lies in XY before -90deg X rotation -> pass XY as radial plane coords
    vLocalXZ = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const TELEMETRY_CRADLE_RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uHeartRateBpm;
  uniform int uRhythmCode;
  uniform vec3 uStatusColor;
  uniform float uDaylightFactor;

  varying vec2 vLocalXZ;
  varying vec2 vUv;

  // Analytic Lead-II P-QRS-T morphology evaluated in GPU for crisp radial telemetry halo
  float samplePQRST(float phase, int mode) {
    if (mode == 1) {
      // V-Fib chaotic multi-frequency fibrillation
      return 0.34 * sin(phase * 31.4159) * cos(phase * 18.849) + 0.22 * sin(phase * 50.265);
    }
    if (mode == 2) {
      // V-Tach wide monomorphic ventricular complex
      return 0.68 * sin(phase * 6.28318) + 0.24 * sin(phase * 12.56636 + 0.8);
    }
    float pWave = 0.16 * exp(-pow((phase - 0.16) / 0.042, 2.0));
    float qDip = -0.14 * exp(-pow((phase - 0.31) / 0.014, 2.0));
    float rPeak = 0.92 * exp(-pow((phase - 0.345) / 0.018, 2.0));
    float sDip = -0.24 * exp(-pow((phase - 0.382) / 0.016, 2.0));
    float tWave = 0.28 * exp(-pow((phase - 0.60) / 0.068, 2.0));
    return pWave + qDip + rPeak + sDip + tWave;
  }

  void main() {
    float r = length(vLocalXZ);
    float angle = atan(vLocalXZ.y, vLocalXZ.x); // -PI..PI
    float normAngle = (angle + 3.14159265) / 6.2831853;

    // Concentric surgical calibration rings + 24-sector azimuth ticks
    float ringOuter = exp(-pow((r - 1.92) / 0.022, 2.0));
    float ringInner = exp(-pow((r - 0.96) / 0.018, 2.0));
    float sectorTick = smoothstep(0.965, 0.998, cos(angle * 24.0)) * smoothstep(0.92, 1.96, r) * 0.35;

    // Live sweeping ECG P-QRS-T trace projected around r = 1.44
    float sweepCursor = fract(uTime * 0.28);
    float behindSweep = fract(sweepCursor - normAngle);
    float eraseGap = smoothstep(0.03, 0.11, 1.0 - behindSweep);

    float beatsOnRing = clamp(uHeartRateBpm / 18.0, 2.0, 9.0);
    float beatPhase = fract(normAngle * beatsOnRing - uTime * (max(uHeartRateBpm, 36.0) / 60.0) * 0.35);
    float ecgMv = samplePQRST(beatPhase, uRhythmCode);
    float targetRadius = 1.42 + ecgMv * 0.24;
    float traceLine = exp(-pow((r - targetRadius) / 0.026, 2.0)) * (0.25 + 0.75 * (1.0 - behindSweep * 0.65)) * eraseGap;

    // Leading sweep cursor beacon
    float cursorHead = exp(-pow(behindSweep / 0.022, 2.0)) * exp(-pow((r - targetRadius) / 0.055, 2.0));

    vec3 gridCol = mix(vec3(0.16, 0.62, 0.90), vec3(0.08, 0.38, 0.64), uDaylightFactor);
    vec3 traceCol = mix(uStatusColor, uStatusColor * 0.82, uDaylightFactor * 0.35);

    vec3 col = gridCol * (ringOuter * 0.55 + ringInner * 0.42 + sectorTick) + traceCol * (traceLine * 1.25 + cursorHead * 1.8);
    float alpha = clamp(ringOuter * 0.62 + ringInner * 0.45 + sectorTick * 0.5 + traceLine * 0.92 + cursorHead, 0.0, 0.96);

    // Soft radial vignette inside/outside cradle aperture
    alpha *= smoothstep(0.82, 0.95, r) * (1.0 - smoothstep(1.94, 2.04, r));

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createTelemetryCradleRingMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: TELEMETRY_CRADLE_RING_VERT,
    fragmentShader: TELEMETRY_CRADLE_RING_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uHeartRateBpm: { value: 72 },
      uRhythmCode: { value: 0 },
      uStatusColor: { value: new THREE.Color(0x10b981) },
      uDaylightFactor: { value: 0.0 },
    },
  });
  mat.userData.tvtCustomShader = 'TelemetryCradleRingGLSL';
  return mat;
}
