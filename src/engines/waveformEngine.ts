import type { RhythmPreset } from './types';

export interface WaveformConfig {
  heartRateBpm: number;
  spo2Percent: number;
  rhythm: RhythmPreset;
}

export interface BiomedicalSample {
  timeSec: number;
  ecgMv: number; // Lead-II amplitude in millivolts (-0.5 to +1.8 mV)
  ppgNorm: number; // Photoplethysmograph normalized (0.0 to 1.0)
  beatIndex: number;
  phase: number; // 0..1 within current cardiac cycle
}

interface GaussianComponent {
  amplitude: number;
  center: number; // phase in [0, 1)
  width: number; // standard deviation in phase units
}

/**
 * Shortest signed phase distance on the unit circle [0, 1)
 * Guarantees strict C-infinity continuity across beat boundaries (phi = 1 -> 0).
 */
export function wrappedPhaseDelta(phase: number, center: number): number {
  let d = phase - center;
  if (d > 0.5) d -= 1.0;
  if (d < -0.5) d += 1.0;
  return d;
}

function evalGaussians(phase: number, components: GaussianComponent[]): number {
  let sum = 0;
  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    const d = wrappedPhaseDelta(phase, c.center);
    sum += c.amplitude * Math.exp(-(d * d) / (2 * c.width * c.width));
  }
  return sum;
}

const NORMAL_SINUS_COMPONENTS: GaussianComponent[] = [
  // Upright P wave (atrial depolarization)
  { amplitude: 0.16, center: 0.21, width: 0.028 },
  // Q deflection
  { amplitude: -0.11, center: 0.365, width: 0.0085 },
  // Tall sharp R spike (ventricular depolarization)
  { amplitude: 1.22, center: 0.39, width: 0.0115 },
  // S trough
  { amplitude: -0.24, center: 0.415, width: 0.0105 },
  // Asymmetric T wave (ventricular repolarization)
  { amplitude: 0.29, center: 0.615, width: 0.052 },
  { amplitude: 0.07, center: 0.575, width: 0.036 },
];

const SINUS_TACHYCARDIA_COMPONENTS: GaussianComponent[] = [
  // Slightly taller P wave closer to QRS due to shortened TP/PR interval
  { amplitude: 0.21, center: 0.245, width: 0.026 },
  { amplitude: -0.1, center: 0.37, width: 0.0085 },
  { amplitude: 1.15, center: 0.392, width: 0.012 },
  { amplitude: -0.22, center: 0.416, width: 0.011 },
  { amplitude: 0.27, center: 0.6, width: 0.048 },
];

const ATRIAL_FIBRILLATION_COMPONENTS: GaussianComponent[] = [
  // NO P wave in AFib; narrow supraventricular QRS + T wave
  { amplitude: -0.09, center: 0.368, width: 0.0085 },
  { amplitude: 1.12, center: 0.392, width: 0.0115 },
  { amplitude: -0.21, center: 0.417, width: 0.0105 },
  { amplitude: 0.25, center: 0.61, width: 0.05 },
];

const ST_ELEVATION_COMPONENTS: GaussianComponent[] = [
  // Anterior STEMI Lead-II / precordial tombstone morphology
  { amplitude: 0.15, center: 0.21, width: 0.027 },
  { amplitude: -0.14, center: 0.365, width: 0.009 },
  { amplitude: 1.16, center: 0.39, width: 0.0125 },
  // Elevated J-point (no deep return to isoelectric line)
  { amplitude: 0.37, center: 0.485, width: 0.048 },
  // Broad hyperacute convex T wave merged with ST segment
  { amplitude: 0.48, center: 0.59, width: 0.068 },
];

/**
 * Deterministic irregular beat duration multiplier for Atrial Fibrillation.
 * Mean multiplier stays very close to 1.0 so average BPM matches configured HR.
 */
export function afibBeatDurationFactor(beatIndex: number): number {
  const k = Math.max(0, Math.floor(beatIndex));
  const raw =
    1.0 + 0.18 * Math.sin(2.17 * k + 0.45) + 0.09 * Math.cos(3.73 * k + 1.1);
  return Math.max(0.72, Math.min(1.32, raw));
}

// Precomputed 64-beat AFib cumulative factor table for O(log N) binary lookup
const SUPER_PERIOD_BEATS = 64;
const AFIB_FACTORS: number[] = Array.from({ length: SUPER_PERIOD_BEATS }, (_, i) =>
  afibBeatDurationFactor(i)
);
const AFIB_CUMULATIVE: number[] = [];
let runningSum = 0;
for (let i = 0; i < SUPER_PERIOD_BEATS; i++) {
  runningSum += AFIB_FACTORS[i];
  AFIB_CUMULATIVE.push(runningSum);
}
const AFIB_SUPER_PERIOD_UNITS = runningSum;

/**
 * Resolves exact beat index and normalized cardiac cycle phase [0, 1) at timestamp tSeconds.
 */
export function resolveCardiacPhase(
  timeSec: number,
  heartRateBpm: number,
  rhythm: RhythmPreset
): { beatIndex: number; phase: number; beatDurationSec: number } {
  const safeBpm = Math.max(30, Math.min(220, heartRateBpm));
  const basePeriod = 60 / safeBpm;
  const safeTime = Math.max(0, timeSec);

  if (rhythm !== 'atrial_fibrillation') {
    const cycles = safeTime / basePeriod;
    const beatIndex = Math.floor(cycles);
    const phase = cycles - beatIndex;
    return { beatIndex, phase, beatDurationSec: basePeriod };
  }

  const normalizedUnits = safeTime / basePeriod;
  const superPeriods = Math.floor(normalizedUnits / AFIB_SUPER_PERIOD_UNITS);
  const remUnits = normalizedUnits - superPeriods * AFIB_SUPER_PERIOD_UNITS;

  // Binary search in precomputed cumulative table
  let lo = 0;
  let hi = SUPER_PERIOD_BEATS - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (AFIB_CUMULATIVE[mid] <= remUnits) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const prevCum = lo === 0 ? 0 : AFIB_CUMULATIVE[lo - 1];
  const factor = AFIB_FACTORS[lo];
  const phase = Math.min(0.999999, Math.max(0, (remUnits - prevCum) / factor));

  return {
    beatIndex: superPeriods * SUPER_PERIOD_BEATS + lo,
    phase,
    beatDurationSec: basePeriod * factor,
  };
}

function evalEcgFromPhase(
  timeSec: number,
  phase: number,
  beatIndex: number,
  rhythm: RhythmPreset
): number {
  const baselineWander = 0.022 * Math.sin(2 * Math.PI * 0.24 * timeSec);

  switch (rhythm) {
    case 'normal_sinus':
      return evalGaussians(phase, NORMAL_SINUS_COMPONENTS) + baselineWander;

    case 'sinus_tachycardia':
      return evalGaussians(phase, SINUS_TACHYCARDIA_COMPONENTS) + baselineWander;

    case 'atrial_fibrillation': {
      const fWaves =
        0.042 * Math.sin(2 * Math.PI * 6.1 * timeSec) +
        0.028 * Math.sin(2 * Math.PI * 7.4 * timeSec + 1.3) +
        0.018 * Math.cos(2 * Math.PI * 5.2 * timeSec + 2.1);
      const rScale = 0.94 + 0.08 * Math.sin(1.9 * beatIndex);
      return (
        rScale * evalGaussians(phase, ATRIAL_FIBRILLATION_COMPONENTS) +
        fWaves +
        baselineWander
      );
    }

    case 'st_elevation':
      return evalGaussians(phase, ST_ELEVATION_COMPONENTS) + baselineWander;
  }
}

function evalPpgFromPhase(
  phase: number,
  beatIndex: number,
  spo2Percent: number,
  rhythm: RhythmPreset
): number {
  const shiftedPhase = (phase - 0.17 + 1.0) % 1.0;

  const dSys = wrappedPhaseDelta(shiftedPhase, 0.36);
  const sysWidth = dSys < 0 ? 0.052 : 0.095;
  const systolicPeak =
    0.86 * Math.exp(-(dSys * dSys) / (2 * sysWidth * sysWidth));

  const dNotch = wrappedPhaseDelta(shiftedPhase, 0.545);
  const notchDip = -0.14 * Math.exp(-(dNotch * dNotch) / (2 * 0.032 * 0.032));

  const dDia = wrappedPhaseDelta(shiftedPhase, 0.635);
  const diastolicWave = 0.32 * Math.exp(-(dDia * dDia) / (2 * 0.095 * 0.095));

  const spo2Factor = Math.max(0.55, Math.min(1.0, (spo2Percent - 65) / 35));
  const afibPulseVariation =
    rhythm === 'atrial_fibrillation'
      ? 0.85 + 0.15 * Math.cos(2.3 * beatIndex)
      : 1.0;

  const raw =
    (0.08 + systolicPeak + notchDip + diastolicWave) *
    spo2Factor *
    afibPulseVariation;
  return Math.max(0, Math.min(1, raw));
}

/**
 * Samples Lead-II ECG amplitude in millivolts at exact time tSeconds.
 */
export function sampleEcgMillivolts(
  timeSec: number,
  config: WaveformConfig
): number {
  const { phase, beatIndex } = resolveCardiacPhase(
    timeSec,
    config.heartRateBpm,
    config.rhythm
  );
  return evalEcgFromPhase(timeSec, phase, beatIndex, config.rhythm);
}

/**
 * Samples SpO2 Photoplethysmogram (PPG) arterial pulse waveform normalized in [0, 1].
 */
export function samplePpgAmplitude(
  timeSec: number,
  config: WaveformConfig
): number {
  const { phase, beatIndex } = resolveCardiacPhase(
    timeSec,
    config.heartRateBpm,
    config.rhythm
  );
  return evalPpgFromPhase(phase, beatIndex, config.spo2Percent, config.rhythm);
}

export function sampleBiomedicalTelemetry(
  timeSec: number,
  config: WaveformConfig
): BiomedicalSample {
  const { beatIndex, phase } = resolveCardiacPhase(
    timeSec,
    config.heartRateBpm,
    config.rhythm
  );
  return {
    timeSec,
    ecgMv: evalEcgFromPhase(timeSec, phase, beatIndex, config.rhythm),
    ppgNorm: evalPpgFromPhase(
      phase,
      beatIndex,
      config.spo2Percent,
      config.rhythm
    ),
    beatIndex,
    phase,
  };
}

/**
 * Generates a deterministic sampled window for verification, analytics, or sparklines.
 */
export function generateWaveformWindow(
  startSec: number,
  durationSec: number,
  sampleRateHz: number,
  config: WaveformConfig
): BiomedicalSample[] {
  const count = Math.max(1, Math.floor(durationSec * sampleRateHz));
  const dt = 1 / sampleRateHz;
  const samples: BiomedicalSample[] = new Array(count);

  for (let i = 0; i < count; i++) {
    samples[i] = sampleBiomedicalTelemetry(startSec + i * dt, config);
  }
  return samples;
}
