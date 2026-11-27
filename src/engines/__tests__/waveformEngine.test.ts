import { describe, expect, it } from 'vitest';
import {
  afibBeatDurationFactor,
  generateWaveformWindow,
  resolveCardiacPhase,
  sampleBiomedicalTelemetry,
  sampleEcgMillivolts,
  samplePpgAmplitude,
  wrappedPhaseDelta,
} from '../waveformEngine';
import type { RhythmPreset } from '../types';

describe('Biomedical Waveform Engine — Lead-II ECG & SpO2 PPG', () => {
  it('computes shortest periodic phase distance across the 0/1 wrap boundary', () => {
    expect(wrappedPhaseDelta(0.98, 0.02)).toBeCloseTo(-0.04, 6);
    expect(wrappedPhaseDelta(0.02, 0.98)).toBeCloseTo(0.04, 6);
    expect(wrappedPhaseDelta(0.4, 0.4)).toBeCloseTo(0, 6);
  });

  it('maintains mathematical continuity across beat boundaries for Normal Sinus Rhythm', () => {
    const config = { heartRateBpm: 75, spo2Percent: 98, rhythm: 'normal_sinus' as const };
    const period = 60 / 75; // 0.8s
    const before = sampleEcgMillivolts(period - 0.0005, config);
    const after = sampleEcgMillivolts(period + 0.0005, config);
    expect(Math.abs(after - before)).toBeLessThan(0.01);
  });

  it('produces physiological P, R, S, T peaks in Normal Sinus Rhythm', () => {
    const config = { heartRateBpm: 60, spo2Percent: 99, rhythm: 'normal_sinus' as const };
    // At 60 bpm, 1 cycle = 1.0 sec so t === phase
    const pWave = sampleEcgMillivolts(0.21, config);
    const qDip = sampleEcgMillivolts(0.365, config);
    const rPeak = sampleEcgMillivolts(0.39, config);
    const sTrough = sampleEcgMillivolts(0.415, config);
    const tWave = sampleEcgMillivolts(0.615, config);

    expect(pWave).toBeGreaterThan(0.12);
    expect(qDip).toBeLessThan(0.05);
    expect(rPeak).toBeGreaterThan(1.0);
    expect(sTrough).toBeLessThan(-0.1);
    expect(tWave).toBeGreaterThan(0.2);
  });

  it('produces pronounced J-point ST-segment elevation in ST-Elevation Alert preset vs Normal Sinus', () => {
    const normalSt = sampleEcgMillivolts(0.485, {
      heartRateBpm: 60,
      spo2Percent: 98,
      rhythm: 'normal_sinus',
    });
    const stemiSt = sampleEcgMillivolts(0.485, {
      heartRateBpm: 60,
      spo2Percent: 90,
      rhythm: 'st_elevation',
    });

    // Normal ST segment sits near isoelectric baseline; STEMI elevates > +0.35 mV
    expect(Math.abs(normalSt)).toBeLessThan(0.12);
    expect(stemiSt).toBeGreaterThan(0.35);
    expect(stemiSt - normalSt).toBeGreaterThan(0.3);
  });

  it('generates irregularly irregular R-R durations for Atrial Fibrillation', () => {
    const factors = Array.from({ length: 12 }, (_, idx) => afibBeatDurationFactor(idx));
    const uniqueRounded = new Set(factors.map((f) => Math.round(f * 100)));
    expect(uniqueRounded.size).toBeGreaterThan(6);
    for (const f of factors) {
      expect(f).toBeGreaterThanOrEqual(0.72);
      expect(f).toBeLessThanOrEqual(1.32);
    }
  });

  it('suppresses upright organized P-wave amplitude in Atrial Fibrillation compared to Normal Sinus', () => {
    const normalP = sampleEcgMillivolts(0.21, {
      heartRateBpm: 60,
      spo2Percent: 98,
      rhythm: 'normal_sinus',
    });
    // Sample AFib across multiple beats at phase ~0.21; average should be near 0 (no organized P wave)
    const afibSamples: number[] = [];
    for (let t = 0; t < 10; t += 0.005) {
      const { phase } = resolveCardiacPhase(t, 100, 'atrial_fibrillation');
      if (Math.abs(phase - 0.21) < 0.004) {
        afibSamples.push(
          sampleEcgMillivolts(t, {
            heartRateBpm: 100,
            spo2Percent: 94,
            rhythm: 'atrial_fibrillation',
          })
        );
      }
    }
    const meanAfibP =
      afibSamples.reduce((acc, v) => acc + v, 0) / Math.max(1, afibSamples.length);
    expect(normalP).toBeGreaterThan(0.14);
    expect(meanAfibP).toBeLessThan(0.08);
  });

  it('maintains bounded amplitude and continuity across all 4 rhythm presets over 5 seconds', () => {
    const rhythms: RhythmPreset[] = [
      'normal_sinus',
      'sinus_tachycardia',
      'atrial_fibrillation',
      'st_elevation',
    ];

    for (const rhythm of rhythms) {
      const samples = generateWaveformWindow(0, 5, 250, {
        heartRateBpm: rhythm === 'sinus_tachycardia' ? 128 : 80,
        spo2Percent: 95,
        rhythm,
      });

      expect(samples).toHaveLength(1250);
      for (let i = 0; i < samples.length; i++) {
        expect(Number.isFinite(samples[i].ecgMv)).toBe(true);
        expect(samples[i].ecgMv).toBeGreaterThan(-0.8);
        expect(samples[i].ecgMv).toBeLessThan(1.8);
        expect(samples[i].ppgNorm).toBeGreaterThanOrEqual(0);
        expect(samples[i].ppgNorm).toBeLessThanOrEqual(1);
      }

      // Maximum single-step delta at 250 Hz should never exhibit numerical explosion
      let maxJump = 0;
      for (let i = 1; i < samples.length; i++) {
        const jump = Math.abs(samples[i].ecgMv - samples[i - 1].ecgMv);
        if (jump > maxJump) maxJump = jump;
      }
      expect(maxJump).toBeLessThan(0.65);
    }
  });

  it('produces SpO2 PPG systolic peak delayed after ECG R-peak with dicrotic notch morphology', () => {
    const config = { heartRateBpm: 60, spo2Percent: 99, rhythm: 'normal_sinus' as const };
    // At 60 bpm, R-peak is at t = 0.39; PPG systolic peak shifted by +0.17 -> ~0.53
    const ppgAtRPeak = samplePpgAmplitude(0.39, config);
    const ppgSystolicPeak = samplePpgAmplitude(0.53, config);
    const ppgNotch = samplePpgAmplitude(0.715, config);
    const ppgDiastolicHump = samplePpgAmplitude(0.805, config);

    expect(ppgSystolicPeak).toBeGreaterThan(ppgAtRPeak + 0.3);
    expect(ppgSystolicPeak).toBeGreaterThan(0.7);
    expect(ppgNotch).toBeLessThan(ppgSystolicPeak);
    expect(ppgDiastolicHump).toBeGreaterThan(ppgNotch * 0.7);
  });

  it('attenuates PPG perfusion amplitude modestly when SpO2 drops into severe hypoxemia', () => {
    const healthyPpg = samplePpgAmplitude(0.53, {
      heartRateBpm: 60,
      spo2Percent: 99,
      rhythm: 'normal_sinus',
    });
    const hypoxicPpg = samplePpgAmplitude(0.53, {
      heartRateBpm: 60,
      spo2Percent: 84,
      rhythm: 'normal_sinus',
    });
    expect(healthyPpg).toBeGreaterThan(hypoxicPpg);
  });

  it('clamps extreme BPM inputs safely without producing NaN', () => {
    const lowSample = sampleBiomedicalTelemetry(1.25, {
      heartRateBpm: 5,
      spo2Percent: 95,
      rhythm: 'normal_sinus',
    });
    const highSample = sampleBiomedicalTelemetry(1.25, {
      heartRateBpm: 999,
      spo2Percent: 95,
      rhythm: 'sinus_tachycardia',
    });
    expect(Number.isFinite(lowSample.ecgMv)).toBe(true);
    expect(Number.isFinite(highSample.ecgMv)).toBe(true);
  });

  it('resolves cardiac phase monotonically within a single beat and handles large timestamps in O(1)', () => {
    const tLarge = 86400.35; // 24 hours elapsed
    const p1 = resolveCardiacPhase(tLarge, 92, 'atrial_fibrillation');
    const p2 = resolveCardiacPhase(tLarge + 0.01, 92, 'atrial_fibrillation');
    expect(p1.beatIndex).toBeGreaterThan(100000);
    expect(p1.phase).toBeGreaterThanOrEqual(0);
    expect(p1.phase).toBeLessThan(1);
    expect(p2.beatIndex).toBeGreaterThanOrEqual(p1.beatIndex);
  });

  it('is strictly deterministic for identical timestamps and configs', () => {
    const cfg = { heartRateBpm: 112, spo2Percent: 93, rhythm: 'atrial_fibrillation' as const };
    const a = generateWaveformWindow(12.5, 2, 100, cfg);
    const b = generateWaveformWindow(12.5, 2, 100, cfg);
    expect(a).toEqual(b);
  });
});
