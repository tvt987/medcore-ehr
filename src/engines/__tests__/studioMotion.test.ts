import { describe, expect, it } from 'vitest';
import {
  MAX_FRAME_DT_SEC,
  TELEMETRY_INTERVAL_MS,
  clampFrameDelta,
  computeDampFactor,
  createFpsTelemetryTracker,
  formatFpsTelemetry,
  isEditableKeyboardTarget,
  resolveStudioShortcut,
  shouldRunRafLoop,
} from '../studioMotion';

describe('Wave 9 Studio Motion & rAF Lifecycle (medcore-ehr)', () => {
  it('clamps frame delta to <= 0.05s and resets cleanly after tab suspension', () => {
    expect(clampFrameDelta(1000, 0)).toBe(0);
    expect(clampFrameDelta(1008.33, 1000)).toBeCloseTo(0.00833, 4);
    expect(clampFrameDelta(1016.67, 1000)).toBeCloseTo(0.01667, 4);
    expect(clampFrameDelta(9500, 1000)).toBe(MAX_FRAME_DT_SEC);
    expect(clampFrameDelta(900, 1000)).toBe(0);
  });

  it('produces frame-rate-independent damping across 60Hz and 120Hz', () => {
    const dt60 = 1 / 60;
    const dt120 = 1 / 120;
    const oneStep60 = 1 - computeDampFactor(5.2, dt60);
    const twoSteps120 = Math.pow(1 - computeDampFactor(5.2, dt120), 2);
    expect(twoSteps120).toBeCloseTo(oneStep60, 8);
  });

  it('pauses rAF loop when document is hidden, off-screen, or manually paused', () => {
    expect(shouldRunRafLoop(false, true, false)).toBe(true);
    expect(shouldRunRafLoop(true, true, false)).toBe(false);
    expect(shouldRunRafLoop(false, false, false)).toBe(false);
    expect(shouldRunRafLoop(false, true, true)).toBe(false);
  });

  it('throttles FPS telemetry updates to >= 500ms windows with crisp formatting', () => {
    const tracker = createFpsTelemetryTracker(TELEMETRY_INTERVAL_MS);
    expect(tracker.sample(1000)).toBeNull();
    let sample = null;
    for (let i = 1; i <= 29; i += 1) {
      sample = tracker.sample(1000 + i * 16.67);
    }
    expect(sample).toBeNull();
    const emitted = tracker.sample(1000 + 31 * 16.67);
    expect(emitted).not.toBeNull();
    expect(emitted!.fps).toBeGreaterThanOrEqual(58);
    expect(emitted!.fps).toBeLessThanOrEqual(62);
    expect(emitted!.label).toMatch(/^\d+ FPS · \d+\.\dms$/);
    expect(formatFpsTelemetry(0, 0, true)).toBe('PAUSED · 0.0ms');
  });

  it('resolves VIP studio keyboard shortcuts and ignores editable inputs & modifier keys', () => {
    const divTarget = { tagName: 'DIV', isContentEditable: false } as unknown as EventTarget;
    expect(resolveStudioShortcut({ key: '1', target: divTarget })).toEqual({ type: 'select_tab', index: 0 });
    expect(resolveStudioShortcut({ key: '4', target: divTarget })).toEqual({ type: 'select_tab', index: 3 });
    expect(resolveStudioShortcut({ key: ' ', code: 'Space', target: divTarget })).toEqual({ type: 'toggle_play_pause' });
    expect(resolveStudioShortcut({ key: 'r', target: divTarget })).toEqual({ type: 'reset_view' });
    expect(resolveStudioShortcut({ key: 'L', target: divTarget })).toEqual({ type: 'toggle_locale' });
    expect(resolveStudioShortcut({ key: '?', target: divTarget })).toEqual({ type: 'toggle_help' });
    expect(resolveStudioShortcut({ key: 'Escape', target: divTarget })).toEqual({ type: 'close_overlays' });

    const inputTarget = { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget;
    const textareaTarget = { tagName: 'TEXTAREA', isContentEditable: false } as unknown as EventTarget;
    const selectTarget = { tagName: 'SELECT', isContentEditable: false } as unknown as EventTarget;
    const editableTarget = { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget;

    expect(isEditableKeyboardTarget(inputTarget)).toBe(true);
    expect(isEditableKeyboardTarget(textareaTarget)).toBe(true);
    expect(isEditableKeyboardTarget(selectTarget)).toBe(true);
    expect(isEditableKeyboardTarget(editableTarget)).toBe(true);

    expect(resolveStudioShortcut({ key: 'r', target: inputTarget })).toBeNull();
    expect(resolveStudioShortcut({ key: ' ', target: textareaTarget })).toBeNull();
    expect(resolveStudioShortcut({ key: 'l', ctrlKey: true, target: divTarget })).toBeNull();
    expect(resolveStudioShortcut({ key: '1', metaKey: true, target: divTarget })).toBeNull();
  });
});
