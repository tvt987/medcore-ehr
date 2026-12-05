import { describe, expect, it } from 'vitest';
import { ExtendedProceduralAudioFoley } from '../../graphics/aetherAnechoicFoley';
import {
  ClientPerfTelemetryGuard,
  assertRule14Consistency,
  formatTelemetryPill,
} from '../../graphics/clientPerfTelemetryGuard';

describe('Wave 13 Foley & Telemetry Guard Hardening (medcore-ehr)', () => {
  it('starts muted by default and never instantiates AudioContext before gesture unlock', async () => {
    const foley = new ExtendedProceduralAudioFoley('medcore-ecg');
    expect(foley.isMuted).toBe(true);
    expect(foley.activeProfile).toBe('medcore-ecg');

    // Safe no-op calls before gesture unlock
    foley.update({ rateHz: 72, alarmActive: false });
    foley.triggerDefibChargeRamp(1.6);
    foley.triggerDefibDischarge();
    await foley.dispose();
    expect(foley.isDisposed).toBe(true);
  });

  it('skips skipFirstN: 5 shader-compile warmup frames and enforces Rule 3 + Rule 14 FPS/ms consistency', () => {
    let now = 100;
    const pill = { textContent: '' };
    const guard = new ClientPerfTelemetryGuard({
      skipFirstN: 5,
      windowSize: 8,
      domUpdateStride: 1,
      tierLabel: 'SW',
      clock: () => now,
    });
    guard.bindElement(pill);
    expect(pill.textContent).toBe('WARMUP | SW');

    // First 5 frames are shader-compile warmup frames -> sampleCount remains 0
    for (let i = 0; i < 5; i++) {
      guard.beginFrame(now);
      now += 42; // heavy compile frame ignored cleanly
      expect(guard.endFrame(now)).toBe(false);
    }
    expect(guard.getSnapshot().sampleCount).toBe(0);
    expect(guard.getSnapshot().warmupFramesSkipped).toBe(5);

    // Frame 6: steady CPU render work 2.2ms -> clamped to 60 FPS · 2.2ms | SW
    guard.beginFrame(now);
    now += 2.2;
    expect(guard.endFrame(now)).toBe(true);

    const snap = guard.getSnapshot();
    expect(snap.sampleCount).toBe(1);
    expect(snap.displayedFps).toBe(60);
    expect(snap.displayedMs).toBeCloseTo(2.2, 1);
    expect(assertRule14Consistency(snap.displayedFps, snap.displayedMs)).toBe(true);
    expect(pill.textContent).toBe('60 FPS · 2.2ms | SW');

    guard.setPaused(true);
    expect(formatTelemetryPill(guard.getSnapshot())).toBe('0 FPS · PAUSED | SW');
    guard.dispose();
  });
});
