import { describe, expect, it } from 'vitest';
import {
  ACLS_DRUG_CATALOG,
  ANATOMY_HOTSPOTS,
  DEFIB_ARC_DURATION_SEC,
  DEFIB_CHARGE_DURATION_SEC,
  DEFIB_TARGET_JOULES,
  RHYTHM_BASELINES,
  ROSC_RECOVERY_DURATION_SEC,
  administerAclsDrug,
  advanceCardiacSimulation,
  createInitialCardiacState,
  deliverDefibShock,
  evaluateCardiacCycle,
  startDefibCharge,
  triggerCardiacRhythm,
} from '../cardiacCodeBlueEngine';

describe('Cardiac Electrophysiology, ACLS Defibrillator & IV Pharmacokinetics Engine', () => {
  it('initializes in Normal Sinus Rhythm (72 BPM) with STANDBY 0J defibrillator and optimal vitals', () => {
    const state = createInitialCardiacState();
    expect(state.rhythm).toBe('NSR');
    expect(state.hemodynamics.heartRateBpm).toBe(72);
    expect(state.hemodynamics.systolicBp).toBe(120);
    expect(state.hemodynamics.diastolicBp).toBe(76);
    expect(state.hemodynamics.mapMmHg).toBe(91);
    expect(state.hemodynamics.spo2Percent).toBe(98);
    expect(state.hemodynamics.ejectionFractionPct).toBe(62);
    expect(state.hemodynamics.cardiacOutputLMin).toBe(5.2);
    expect(state.hemodynamics.news2Score).toBe(0);
    expect(state.defib.state).toBe('STANDBY');
    expect(state.defib.currentJoules).toBe(0);
    expect(state.defib.targetJoules).toBe(DEFIB_TARGET_JOULES);
    expect(state.eventLog.length).toBe(1);
  });

  it('defines all 5 clinical cardiac rhythm presets with accurate hemodynamics', () => {
    expect(Object.keys(RHYTHM_BASELINES)).toEqual([
      'NSR',
      'V_FIB',
      'V_TACH',
      'BRADYCARDIA',
      'SEPTIC_SHOCK',
    ]);
    expect(RHYTHM_BASELINES.V_FIB.isCodeBlue).toBe(true);
    expect(RHYTHM_BASELINES.V_FIB.isShockable).toBe(true);
    expect(RHYTHM_BASELINES.V_FIB.cardiacOutputLMin).toBe(0);
    expect(RHYTHM_BASELINES.V_TACH.heartRateBpm).toBe(188);
    expect(RHYTHM_BASELINES.V_TACH.isShockable).toBe(true);
    expect(RHYTHM_BASELINES.BRADYCARDIA.heartRateBpm).toBe(36);
    expect(RHYTHM_BASELINES.SEPTIC_SHOCK.heartRateBpm).toBe(134);
  });

  it('triggers V-Fib Code Blue with 0 cardiac output, collapsed MAP, hypoxic SpO2 & critical NEWS2', () => {
    const initial = createInitialCardiacState();
    const vfib = triggerCardiacRhythm(initial, 'V_FIB', 4.5);

    expect(vfib.rhythm).toBe('V_FIB');
    expect(vfib.hemodynamics.heartRateBpm).toBe(0);
    expect(vfib.hemodynamics.mapMmHg).toBe(0);
    expect(vfib.hemodynamics.cardiacOutputLMin).toBe(0);
    expect(vfib.hemodynamics.spo2Percent).toBe(68);
    expect(vfib.hemodynamics.ejectionFractionPct).toBe(4);
    expect(vfib.hemodynamics.news2Score).toBeGreaterThanOrEqual(14);
    expect(vfib.hemodynamics.news2RiskLevel).toBe('high');
    expect(vfib.eventLog[0].title).toContain('CODE BLUE');
  });

  it('triggers Pulseless V-Tach at 188 BPM with shockable critical collapse', () => {
    const state = triggerCardiacRhythm(createInitialCardiacState(), 'V_TACH', 2);
    expect(state.rhythm).toBe('V_TACH');
    expect(state.hemodynamics.heartRateBpm).toBe(188);
    expect(state.hemodynamics.mapMmHg).toBeLessThan(55);
    expect(state.hemodynamics.ejectionFractionPct).toBe(18);
    expect(state.hemodynamics.news2RiskLevel).toBe('high');
  });

  it('triggers Symptomatic Bradycardia at 36 BPM with hypoperfusion', () => {
    const state = triggerCardiacRhythm(createInitialCardiacState(), 'BRADYCARDIA', 2);
    expect(state.rhythm).toBe('BRADYCARDIA');
    expect(state.hemodynamics.heartRateBpm).toBe(36);
    expect(state.hemodynamics.cardiacOutputLMin).toBe(2.5);
    expect(state.hemodynamics.news2Score).toBeGreaterThanOrEqual(9);
  });

  it('triggers Septic Shock at 134 BPM and MAP 52 mmHg', () => {
    const state = triggerCardiacRhythm(createInitialCardiacState(), 'SEPTIC_SHOCK', 3);
    expect(state.rhythm).toBe('SEPTIC_SHOCK');
    expect(state.hemodynamics.heartRateBpm).toBe(134);
    expect(state.hemodynamics.mapMmHg).toBe(52);
    expect(state.hemodynamics.news2RiskLevel).toBe('high');
  });

  it('phase-locks NSR ECG P-wave, QRS R-spike, and T-wave to exact cardiac cycle phases', () => {
    const bpm = 60; // 1.000s per beat -> timeSec == cyclePhase
    const pSample = evaluateCardiacCycle(0.205, 'NSR', bpm);
    const rSample = evaluateCardiacCycle(0.39, 'NSR', bpm);
    const tSample = evaluateCardiacCycle(0.62, 'NSR', bpm);
    const diaSample = evaluateCardiacCycle(0.92, 'NSR', bpm);

    expect(pSample.phaseName).toBe('P_WAVE_ATRIAL');
    expect(pSample.ecgMv).toBeGreaterThan(0.12);
    expect(rSample.phaseName).toBe('QRS_SYSTOLE');
    expect(rSample.ecgMv).toBeGreaterThan(1.0);
    expect(tSample.phaseName).toBe('T_WAVE_REPOL');
    expect(tSample.ecgMv).toBeGreaterThan(0.2);
    expect(diaSample.phaseName).toBe('DIASTOLE');
    expect(Math.abs(diaSample.ecgMv)).toBeLessThan(0.08);
  });

  it('sequences atrial contraction before ventricular systole and Purkinje conduction wave monotonically', () => {
    const bpm = 60;
    const atP = evaluateCardiacCycle(0.25, 'NSR', bpm);
    const atQrs = evaluateCardiacCycle(0.39, 'NSR', bpm);
    const atSystole = evaluateCardiacCycle(0.47, 'NSR', bpm);
    const atDiastole = evaluateCardiacCycle(0.88, 'NSR', bpm);

    expect(atP.atrialContraction).toBeGreaterThan(0.75);
    expect(atP.ventricularSystole).toBeLessThan(0.15);
    expect(atSystole.ventricularSystole).toBeGreaterThan(0.85);
    expect(atSystole.atrialContraction).toBeLessThan(0.2);
    expect(atDiastole.ventricularSystole).toBeLessThan(0.05);

    // Conduction wave progresses SA -> AV -> Bundle of His -> Purkinje
    expect(evaluateCardiacCycle(0.185, 'NSR', bpm).saNodeGlow).toBeGreaterThan(0.8);
    expect(evaluateCardiacCycle(0.31, 'NSR', bpm).avNodeGlow).toBeGreaterThan(0.8);
    expect(evaluateCardiacCycle(0.38, 'NSR', bpm).hisBundleGlow).toBeGreaterThan(0.8);
    expect(evaluateCardiacCycle(0.45, 'NSR', bpm).purkinjeGlow).toBeGreaterThan(0.8);
    expect(atQrs.purkinjeWaveProgress).toBeGreaterThan(atP.purkinjeWaveProgress);
  });

  it('peaks coronary arterial perfusion flush during ventricular diastole rather than peak systole', () => {
    const bpm = 60;
    const peakSystole = evaluateCardiacCycle(0.47, 'NSR', bpm);
    const midDiastole = evaluateCardiacCycle(0.78, 'NSR', bpm);
    expect(midDiastole.coronaryFlush).toBeGreaterThan(peakSystole.coronaryFlush);
  });

  it('generates chaotic multi-harmonic fibrillation quiver and zero organized systole during V-Fib', () => {
    const samples = Array.from({ length: 40 }, (_, i) =>
      evaluateCardiacCycle(i * 0.05, 'V_FIB', 0)
    );
    expect(samples.every((s) => s.phaseName === 'CHAOTIC_FIBRILLATION')).toBe(true);
    expect(samples.every((s) => s.fibrillationQuiver > 0.5)).toBe(true);
    expect(samples.every((s) => s.ventricularSystole < 0.2)).toBe(true);

    const minMv = Math.min(...samples.map((s) => s.ecgMv));
    const maxMv = Math.max(...samples.map((s) => s.ecgMv));
    expect(maxMv - minMv).toBeGreaterThan(0.6);
    expect(maxMv).toBeLessThan(1.3);
  });

  it('generates wide monomorphic ventricular complexes at 188 BPM during V-Tach', () => {
    const period = 60 / 188;
    const peak = evaluateCardiacCycle(period * 0.36, 'V_TACH', 188);
    const trough = evaluateCardiacCycle(period * 0.56, 'V_TACH', 188);
    expect(peak.ecgMv).toBeGreaterThan(1.0);
    expect(trough.ecgMv).toBeLessThan(-0.65);
    expect(peak.fibrillationQuiver).toBeGreaterThan(0.15);
  });

  it('generates biphasic electrical discharge artifact on ECG when shockArcIntensity spikes', () => {
    const positivePhase = evaluateCardiacCycle(1.0, 'NSR', 76, 0.95);
    const negativePhase = evaluateCardiacCycle(1.0, 'NSR', 76, 0.83);
    expect(positivePhase.ecgMv).toBeGreaterThan(1.2);
    expect(negativePhase.ecgMv).toBeLessThan(-0.5);
  });

  it('transitions defibrillator deterministically from STANDBY -> CHARGING (0..200J) -> READY_200J', () => {
    let state = triggerCardiacRhythm(createInitialCardiacState(), 'V_FIB', 1);
    expect(state.defib.state).toBe('STANDBY');

    state = startDefibCharge(state, 1.5);
    expect(state.defib.state).toBe('CHARGING');
    expect(state.defib.currentJoules).toBe(0);

    // Advance halfway through charge
    state = advanceCardiacSimulation(state, DEFIB_CHARGE_DURATION_SEC * 0.5);
    // Clamp step is 0.25s max per tick, so iterate small realistic frames
    state = triggerCardiacRhythm(createInitialCardiacState(), 'V_FIB', 1);
    state = startDefibCharge(state, 1);
    for (let i = 0; i < 8; i++) {
      state = advanceCardiacSimulation(state, 0.1);
    }
    expect(state.defib.state).toBe('CHARGING');
    expect(state.defib.currentJoules).toBeGreaterThan(80);
    expect(state.defib.currentJoules).toBeLessThan(140);

    for (let i = 0; i < 12; i++) {
      state = advanceCardiacSimulation(state, 0.1);
    }
    expect(state.defib.state).toBe('READY_200J');
    expect(state.defib.currentJoules).toBe(200);
    expect(state.defib.chargeProgress).toBe(1);
  });

  it('refuses shock delivery unless defibrillator state is READY_200J', () => {
    let state = triggerCardiacRhythm(createInitialCardiacState(), 'V_FIB', 1);
    const afterStandbyShock = deliverDefibShock(state, 1.2);
    expect(afterStandbyShock.rhythm).toBe('V_FIB');
    expect(afterStandbyShock.defib.shockCount).toBe(0);

    state = startDefibCharge(state, 1.3);
    state = advanceCardiacSimulation(state, 0.2);
    const afterMidChargeShock = deliverDefibShock(state, 1.5);
    expect(afterMidChargeShock.rhythm).toBe('V_FIB');
    expect(afterMidChargeShock.defib.shockCount).toBe(0);
  });

  it('delivers 200J shock during V-Fib -> fires shock arc & restores ROSC Sinus Rhythm', () => {
    let state = triggerCardiacRhythm(createInitialCardiacState(), 'V_FIB', 2);
    state = startDefibCharge(state, 2);
    for (let i = 0; i < 20; i++) {
      state = advanceCardiacSimulation(state, 0.1);
    }
    expect(state.defib.state).toBe('READY_200J');

    state = deliverDefibShock(state, 4.0);
    expect(state.defib.state).toBe('SHOCK_DELIVERED');
    expect(state.defib.shockCount).toBe(1);
    expect(state.defib.shockArcIntensity).toBe(1.0);
    expect(state.rhythm).toBe('NSR');
    expect(state.defib.roscActive).toBe(true);
    expect(state.defib.roscBannerText).toContain('ROSC');
    expect(state.hemodynamics.heartRateBpm).toBeGreaterThanOrEqual(76);
    expect(state.hemodynamics.heartRateBpm).toBeLessThanOrEqual(82);
    expect(state.eventLog[0].category).toBe('rosc');
  });

  it('converges ROSC recovery curve cleanly to HR 76-82 BPM, MAP 78 mmHg, SpO2 98% and returns defib to STANDBY', () => {
    let state = triggerCardiacRhythm(createInitialCardiacState(), 'V_FIB', 1);
    state = startDefibCharge(state, 1);
    for (let i = 0; i < 20; i++) state = advanceCardiacSimulation(state, 0.1);
    state = deliverDefibShock(state, 3);

    const totalTicks = Math.ceil((ROSC_RECOVERY_DURATION_SEC + DEFIB_ARC_DURATION_SEC + 2) / 0.1);
    for (let i = 0; i < totalTicks; i++) {
      state = advanceCardiacSimulation(state, 0.1);
    }

    expect(state.defib.state).toBe('STANDBY');
    expect(state.defib.shockArcIntensity).toBe(0);
    expect(state.defib.roscActive).toBe(true);
    expect(state.defib.roscProgress).toBe(1);
    expect(state.hemodynamics.heartRateBpm).toBeGreaterThanOrEqual(76);
    expect(state.hemodynamics.heartRateBpm).toBeLessThanOrEqual(82);
    expect(state.hemodynamics.mapMmHg).toBe(78);
    expect(state.hemodynamics.spo2Percent).toBe(98);
    expect(state.hemodynamics.news2Score).toBeLessThanOrEqual(1);
  });

  it('delivers 200J shock during Pulseless V-Tach and restores Sinus Rhythm ROSC', () => {
    let state = triggerCardiacRhythm(createInitialCardiacState(), 'V_TACH', 1);
    state = startDefibCharge(state, 1);
    for (let i = 0; i < 20; i++) state = advanceCardiacSimulation(state, 0.1);
    state = deliverDefibShock(state, 3);

    expect(state.rhythm).toBe('NSR');
    expect(state.defib.roscActive).toBe(true);
    expect(state.defib.shockCount).toBe(1);
  });

  it('logs an ACLS clinical warning when shocking a non-shockable rhythm instead of falsely claiming ROSC', () => {
    let state = triggerCardiacRhythm(createInitialCardiacState(), 'BRADYCARDIA', 1);
    state = startDefibCharge(state, 1);
    for (let i = 0; i < 20; i++) state = advanceCardiacSimulation(state, 0.1);
    state = deliverDefibShock(state, 3);

    expect(state.rhythm).toBe('BRADYCARDIA');
    expect(state.defib.roscActive).toBe(false);
    expect(state.eventLog[0].category).toBe('warning');
    expect(state.eventLog[0].title).toContain('Non-Shockable');
  });

  it('Atropine 1mg IV rescues Symptomatic Bradycardia -> restores NSR, HR ~74 BPM, MAP >= 80, drops NEWS2', () => {
    const brady = triggerCardiacRhythm(createInitialCardiacState(), 'BRADYCARDIA', 2);
    const rescued = administerAclsDrug(brady, 'ATROPINE', 3);

    expect(rescued.rhythm).toBe('NSR');
    expect(rescued.hemodynamics.heartRateBpm).toBeGreaterThanOrEqual(70);
    expect(rescued.hemodynamics.mapMmHg).toBeGreaterThanOrEqual(80);
    expect(rescued.hemodynamics.cardiacOutputLMin).toBeGreaterThanOrEqual(4.8);
    expect(rescued.hemodynamics.news2Score).toBeLessThan(brady.hemodynamics.news2Score);
    expect(rescued.hemodynamics.news2Score).toBe(0);
    expect(rescued.pushedDrugs[0]).toBe('ATROPINE');
  });

  it('Norepinephrine infusion rescues Septic Shock hypotension -> restores MAP >= 65 mmHg & improves NEWS2', () => {
    const septic = triggerCardiacRhythm(createInitialCardiacState(), 'SEPTIC_SHOCK', 2);
    expect(septic.hemodynamics.mapMmHg).toBe(52);

    const rescued = administerAclsDrug(septic, 'NOREPINEPHRINE', 4);
    expect(rescued.hemodynamics.mapMmHg).toBeGreaterThanOrEqual(75);
    expect(rescued.hemodynamics.spo2Percent).toBeGreaterThan(septic.hemodynamics.spo2Percent);
    expect(rescued.hemodynamics.cardiacOutputLMin).toBeGreaterThan(septic.hemodynamics.cardiacOutputLMin);
    expect(rescued.hemodynamics.heartRateBpm).toBeLessThan(septic.hemodynamics.heartRateBpm);
    expect(rescued.hemodynamics.news2Score).toBeLessThan(septic.hemodynamics.news2Score);
  });

  it('Amiodarone 300mg IV stabilizes Pulseless V-Tach -> chemical cardioversion back to NSR', () => {
    const vtach = triggerCardiacRhythm(createInitialCardiacState(), 'V_TACH', 2);
    const stabilized = administerAclsDrug(vtach, 'AMIODARONE', 3);

    expect(stabilized.rhythm).toBe('NSR');
    expect(stabilized.hemodynamics.heartRateBpm).toBeLessThan(95);
    expect(stabilized.hemodynamics.mapMmHg).toBeGreaterThanOrEqual(78);
    expect(stabilized.hemodynamics.ejectionFractionPct).toBeGreaterThan(50);
    expect(stabilized.hemodynamics.news2Score).toBeLessThan(vtach.hemodynamics.news2Score);
  });

  it('Epinephrine 1mg IV increases coronary perfusion during V-Fib and boosts HR/MAP/CO in Bradycardia', () => {
    const vfib = triggerCardiacRhythm(createInitialCardiacState(), 'V_FIB', 1);
    const vfibEpi = administerAclsDrug(vfib, 'EPINEPHRINE', 2);
    expect(vfibEpi.hemodynamics.perfusionNorm).toBeGreaterThan(vfib.hemodynamics.perfusionNorm);
    expect(vfibEpi.rhythm).toBe('V_FIB'); // Defibrillation still required

    const brady = triggerCardiacRhythm(createInitialCardiacState(), 'BRADYCARDIA', 1);
    const bradyEpi = administerAclsDrug(brady, 'EPINEPHRINE', 2);
    expect(bradyEpi.hemodynamics.heartRateBpm).toBeGreaterThan(brady.hemodynamics.heartRateBpm + 15);
    expect(bradyEpi.hemodynamics.mapMmHg).toBeGreaterThan(brady.hemodynamics.mapMmHg + 8);
    expect(bradyEpi.hemodynamics.cardiacOutputLMin).toBeGreaterThan(brady.hemodynamics.cardiacOutputLMin + 0.8);
  });

  it('Amiodarone gently slows heart rate when given during Sinus or Septic Tachycardia', () => {
    const nsr = createInitialCardiacState();
    const afterAmio = administerAclsDrug(nsr, 'AMIODARONE', 1);
    expect(afterAmio.hemodynamics.heartRateBpm).toBeLessThan(nsr.hemodynamics.heartRateBpm);
    expect(afterAmio.hemodynamics.heartRateBpm).toBeGreaterThanOrEqual(48);
  });

  it('Atropine accelerates normal sinus rate moderately without disrupting rhythm', () => {
    const nsr = createInitialCardiacState();
    const afterAtro = administerAclsDrug(nsr, 'ATROPINE', 1);
    expect(afterAtro.rhythm).toBe('NSR');
    expect(afterAtro.hemodynamics.heartRateBpm).toBe(86);
  });

  it('Norepinephrine elevates MAP and perfusion index when administered in Bradycardia or NSR', () => {
    const brady = triggerCardiacRhythm(createInitialCardiacState(), 'BRADYCARDIA', 1);
    const afterNorepi = administerAclsDrug(brady, 'NOREPINEPHRINE', 2);
    expect(afterNorepi.hemodynamics.mapMmHg).toBeGreaterThan(brady.hemodynamics.mapMmHg + 12);
    expect(afterNorepi.hemodynamics.perfusionNorm).toBeGreaterThan(brady.hemodynamics.perfusionNorm);
  });

  it('maintains bounded audit trail length (<= 12) and deduplicates pushed drug chips', () => {
    let state = createInitialCardiacState();
    for (let i = 0; i < 16; i++) {
      state = administerAclsDrug(
        state,
        i % 2 === 0 ? 'EPINEPHRINE' : 'NOREPINEPHRINE',
        i
      );
    }
    expect(state.eventLog.length).toBeLessThanOrEqual(12);
    expect(state.pushedDrugs.length).toBe(2);
    expect(state.pushedDrugs).toContain('EPINEPHRINE');
    expect(state.pushedDrugs).toContain('NOREPINEPHRINE');
  });

  it('exposes complete ACLS drug catalog and 4 clinical 3D anatomy hotspots with SNOMED codes', () => {
    expect(Object.keys(ACLS_DRUG_CATALOG)).toEqual([
      'EPINEPHRINE',
      'AMIODARONE',
      'ATROPINE',
      'NOREPINEPHRINE',
    ]);
    expect(ANATOMY_HOTSPOTS.length).toBe(4);
    expect(ANATOMY_HOTSPOTS.map((h) => h.id)).toEqual([
      'left_ventricle',
      'aortic_arch',
      'sa_node',
      'coronary_lad',
    ]);
    expect(ANATOMY_HOTSPOTS.every((h) => h.code.startsWith('SNOMED'))).toBe(true);
  });

  it('handles non-finite or negative dtSec and timeSec safely without NaN propagation', () => {
    const state = createInitialCardiacState();
    const afterBadDt = advanceCardiacSimulation(state, Number.NaN);
    expect(Number.isFinite(afterBadDt.simTimeSec)).toBe(true);

    const sample = evaluateCardiacCycle(-5, 'NSR', 72);
    expect(Number.isFinite(sample.ecgMv)).toBe(true);
    expect(sample.cyclePhase).toBeGreaterThanOrEqual(0);
    expect(sample.cyclePhase).toBeLessThan(1);
  });

  it('is strictly deterministic: identical timestamps and transitions yield identical ECG & hemodynamics', () => {
    const a = evaluateCardiacCycle(12.345, 'NSR', 72);
    const b = evaluateCardiacCycle(12.345, 'NSR', 72);
    expect(a).toEqual(b);

    const vfibA = evaluateCardiacCycle(7.89, 'V_FIB', 0);
    const vfibB = evaluateCardiacCycle(7.89, 'V_FIB', 0);
    expect(vfibA).toEqual(vfibB);
  });

  it('is idempotent when calling startDefibCharge while already charging or armed at 200J', () => {
    let state = startDefibCharge(createInitialCardiacState(), 1);
    const secondCall = startDefibCharge(state, 1.1);
    expect(secondCall).toBe(state);

    for (let i = 0; i < 20; i++) state = advanceCardiacSimulation(state, 0.1);
    expect(state.defib.state).toBe('READY_200J');
    const armedCall = startDefibCharge(state, 3.2);
    expect(armedCall).toBe(state);
  });
});
