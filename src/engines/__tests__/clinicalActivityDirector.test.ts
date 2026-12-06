import { describe, expect, it } from 'vitest';
import {
  CLINICAL_ACTIVITY_PHASES,
  CLINICAL_ACTIVITY_PHASE_ORDER,
  DEFAULT_PHASE_CYCLE_SEC,
  MAX_DIRECTOR_DT_SEC,
  advanceClinicalDirector,
  createInitialClinicalDirectorState,
  evaluateClinicalChoreography,
  getNextClinicalPhase,
  selectClinicalPhase,
  stepNextClinicalPhase,
  toggleClinicalAutoCycle,
} from '../clinicalActivityDirector';

describe('Clinical Activity Director — Wave 18 Living World Choreography Engine', () => {
  it('defines all 4 bilingual clinical activity phases with valid rhythms and labels', () => {
    expect(CLINICAL_ACTIVITY_PHASE_ORDER).toEqual([
      'ward_rounds',
      'ct_scan',
      'arrhythmia_alert',
      'sinus_restored',
    ]);

    for (const id of CLINICAL_ACTIVITY_PHASE_ORDER) {
      const spec = CLINICAL_ACTIVITY_PHASES[id];
      expect(spec.enLabel.length).toBeGreaterThan(4);
      expect(spec.viLabel.length).toBeGreaterThan(4);
      expect(spec.enRoleNote.length).toBeGreaterThan(10);
      expect(spec.viRoleNote.length).toBeGreaterThan(10);
      expect(spec.accentHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }

    expect(CLINICAL_ACTIVITY_PHASES.ward_rounds.enLabel).toBe('Ward Rounds');
    expect(CLINICAL_ACTIVITY_PHASES.ct_scan.enLabel).toBe('3D CT Scan');
    expect(CLINICAL_ACTIVITY_PHASES.arrhythmia_alert.recommendedRhythm).toBe('V_TACH');
    expect(CLINICAL_ACTIVITY_PHASES.sinus_restored.recommendedRhythm).toBe('NSR');
  });

  it('initializes in Ward Rounds with autoCycle enabled and clamps dt to MAX_DIRECTOR_DT_SEC', () => {
    const initial = createInitialClinicalDirectorState();
    expect(initial.phase).toBe('ward_rounds');
    expect(initial.autoCycle).toBe(true);
    expect(initial.cycleDurationSec).toBe(DEFAULT_PHASE_CYCLE_SEC);
    expect(initial.transitionCount).toBe(0);

    // Huge frame hitch (5s) must be strictly clamped to MAX_DIRECTOR_DT_SEC (0.05s)
    const stepped = advanceClinicalDirector(initial, 5.0);
    expect(stepped.phaseChanged).toBe(false);
    expect(stepped.state.totalElapsedSec).toBeCloseTo(MAX_DIRECTOR_DT_SEC, 6);
    expect(stepped.state.phaseElapsedSec).toBeCloseTo(MAX_DIRECTOR_DT_SEC, 6);

    // Zero or negative dt is a pure no-op
    expect(advanceClinicalDirector(initial, 0).state).toBe(initial);
    expect(advanceClinicalDirector(initial, -1).state).toBe(initial);
  });

  it('auto-cycles seamlessly across all 4 phases and wraps back to ward_rounds', () => {
    let state = createInitialClinicalDirectorState(true, 2.0);
    const visited = [state.phase];

    // Step 2.0s in clamped 0.05s increments -> 40 ticks per phase
    for (let cycle = 0; cycle < 4; cycle++) {
      let changed = false;
      for (let i = 0; i < 42; i++) {
        const res = advanceClinicalDirector(state, 0.05);
        state = res.state;
        if (res.phaseChanged) {
          changed = true;
          visited.push(state.phase);
          break;
        }
      }
      expect(changed).toBe(true);
    }

    expect(visited).toEqual([
      'ward_rounds',
      'ct_scan',
      'arrhythmia_alert',
      'sinus_restored',
      'ward_rounds',
    ]);
    expect(state.transitionCount).toBe(4);
  });

  it('disables autoCycle on manual phase selection and supports toggling autoCycle back on', () => {
    let state = createInitialClinicalDirectorState(true, 4.0);
    state = selectClinicalPhase(state, 'ct_scan');

    expect(state.phase).toBe('ct_scan');
    expect(state.autoCycle).toBe(false);
    expect(state.phaseElapsedSec).toBe(0);
    expect(state.transitionCount).toBe(1);

    // Advancing past cycle duration while autoCycle=false must stay locked in ct_scan
    for (let i = 0; i < 120; i++) {
      const res = advanceClinicalDirector(state, 0.05);
      state = res.state;
      expect(res.phaseChanged).toBe(false);
    }
    expect(state.phase).toBe('ct_scan');

    // Re-enabling autoCycle resets phase timer cleanly
    state = toggleClinicalAutoCycle(state);
    expect(state.autoCycle).toBe(true);
    expect(state.phaseElapsedSec).toBe(0);

    // Manual step advances to arrhythmia_alert
    state = stepNextClinicalPhase(state);
    expect(state.phase).toBe('arrhythmia_alert');
    expect(getNextClinicalPhase('sinus_restored')).toBe('ward_rounds');
  });

  it('evaluates distinct actor postures, CT laser sweep, amber alert beacon & emerald recovery halo per phase', () => {
    const base = createInitialClinicalDirectorState(false);

    const wardPose = evaluateClinicalChoreography(
      advanceClinicalDirector(base, 0.05).state,
    );
    expect(wardPose.ecgOrbit.colorMode).toBe('cyan');
    expect(wardPose.consoleBeacon.screenMode).toBe('baseline');
    expect(wardPose.ctScanHalo.activeWeight).toBeLessThan(0.3);
    expect(wardPose.stabilizationHalo.activeWeight).toBe(0);

    // Phase 2: 3D CT Scan activates laser ring sweep and cardiologist LAD stylus aim
    let scanState = selectClinicalPhase(base, 'ct_scan');
    const scanPoseStart = evaluateClinicalChoreography(scanState);
    for (let i = 0; i < 20; i++) {
      scanState = advanceClinicalDirector(scanState, 0.05).state;
    }
    const scanPoseMid = evaluateClinicalChoreography(scanState);
    expect(scanPoseMid.ctScanHalo.activeWeight).toBe(1.0);
    expect(scanPoseMid.ctScanHalo.laserIntensity).toBeGreaterThan(0.85);
    expect(scanPoseMid.cardiologist.stylusAimWeight).toBe(1.0);
    expect(scanPoseMid.nurse.scanCheckWeight).toBeGreaterThan(0.85);
    expect(scanPoseMid.consoleBeacon.screenMode).toBe('ct_slice');
    expect(scanPoseMid.ctScanHalo.sweepY).not.toBeCloseTo(
      scanPoseStart.ctScanHalo.sweepY,
      2,
    );

    // Phase 3: Arrhythmia Alert triggers amber pulse & team leaning in
    let alertState = selectClinicalPhase(base, 'arrhythmia_alert');
    alertState = advanceClinicalDirector(alertState, 0.05).state;
    const alertPose = evaluateClinicalChoreography(alertState);
    expect(alertPose.ecgOrbit.colorMode).toBe('amber');
    expect(alertPose.consoleBeacon.screenMode).toBe('alert');
    expect(alertPose.cardiologist.leanForward).toBeGreaterThan(
      wardPose.cardiologist.leanForward,
    );
    expect(alertPose.nurse.leanForward).toBeGreaterThan(wardPose.nurse.leanForward);

    // Phase 4: Sinus Restored triggers emerald halo & cardiologist sign-off nod
    let restoredState = selectClinicalPhase(base, 'sinus_restored');
    restoredState = advanceClinicalDirector(restoredState, 0.05).state;
    const restoredPose = evaluateClinicalChoreography(restoredState);
    expect(restoredPose.ecgOrbit.colorMode).toBe('emerald');
    expect(restoredPose.consoleBeacon.screenMode).toBe('signoff');
    expect(restoredPose.consoleBeacon.emeraldConfirm).toBeGreaterThan(0.8);
    expect(restoredPose.stabilizationHalo.activeWeight).toBe(1.0);
    expect(restoredPose.stabilizationHalo.opacity).toBeGreaterThan(0);
    expect(restoredPose.cardiologist.consoleTapWeight).toBeGreaterThan(0.7);
  });
});
