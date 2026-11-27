import { describe, expect, it } from 'vitest';
import {
  calculateMeanArterialPressure,
  calculateNews2,
  scoreConsciousness,
  scoreHeartRate,
  scoreRespirationRate,
  scoreSpO2,
  scoreSupplementalO2,
  scoreSystolicBp,
  scoreTemperature,
  sortPatientsByAcuity,
} from '../triageNews2Engine';
import type { VitalSigns } from '../types';
import { INITIAL_PATIENTS } from '../../data/patients';

const BASELINE_NORMAL_VITALS: VitalSigns = {
  respirationRate: 16,
  spo2: 98,
  spo2Scale: 1,
  supplementalO2: false,
  systolicBp: 120,
  diastolicBp: 78,
  heartRate: 72,
  consciousness: 'A',
  temperatureC: 37.0,
};

describe('RCP NEWS2 Physiological Parameter Scoring', () => {
  it('scores Respiration Rate across every RCP boundary accurately', () => {
    expect(scoreRespirationRate(8)).toBe(3);
    expect(scoreRespirationRate(6)).toBe(3);
    expect(scoreRespirationRate(9)).toBe(1);
    expect(scoreRespirationRate(11)).toBe(1);
    expect(scoreRespirationRate(12)).toBe(0);
    expect(scoreRespirationRate(20)).toBe(0);
    expect(scoreRespirationRate(21)).toBe(2);
    expect(scoreRespirationRate(24)).toBe(2);
    expect(scoreRespirationRate(25)).toBe(3);
    expect(scoreRespirationRate(34)).toBe(3);
  });

  it('scores SpO2 Scale 1 (non-hypercapnic) across all boundaries', () => {
    expect(scoreSpO2(91, 1, false)).toBe(3);
    expect(scoreSpO2(88, 1, true)).toBe(3);
    expect(scoreSpO2(92, 1, false)).toBe(2);
    expect(scoreSpO2(93, 1, true)).toBe(2);
    expect(scoreSpO2(94, 1, false)).toBe(1);
    expect(scoreSpO2(95, 1, true)).toBe(1);
    expect(scoreSpO2(96, 1, false)).toBe(0);
    expect(scoreSpO2(100, 1, true)).toBe(0);
  });

  it('scores SpO2 Scale 2 (COPD hypercapnic) on Room Air without penalizing high SpO2', () => {
    expect(scoreSpO2(83, 2, false)).toBe(3);
    expect(scoreSpO2(84, 2, false)).toBe(2);
    expect(scoreSpO2(85, 2, false)).toBe(2);
    expect(scoreSpO2(86, 2, false)).toBe(1);
    expect(scoreSpO2(87, 2, false)).toBe(1);
    expect(scoreSpO2(88, 2, false)).toBe(0);
    expect(scoreSpO2(92, 2, false)).toBe(0);
    expect(scoreSpO2(93, 2, false)).toBe(0);
    expect(scoreSpO2(99, 2, false)).toBe(0);
  });

  it('scores SpO2 Scale 2 on Supplemental Oxygen penalizing hyperoxia >= 93%', () => {
    expect(scoreSpO2(88, 2, true)).toBe(0);
    expect(scoreSpO2(92, 2, true)).toBe(0);
    expect(scoreSpO2(93, 2, true)).toBe(1);
    expect(scoreSpO2(94, 2, true)).toBe(1);
    expect(scoreSpO2(95, 2, true)).toBe(2);
    expect(scoreSpO2(96, 2, true)).toBe(2);
    expect(scoreSpO2(97, 2, true)).toBe(3);
    expect(scoreSpO2(100, 2, true)).toBe(3);
  });

  it('scores Supplemental Oxygen correctly (Air = 0, Oxygen = 2)', () => {
    expect(scoreSupplementalO2(false)).toBe(0);
    expect(scoreSupplementalO2(true)).toBe(2);
  });

  it('scores Systolic Blood Pressure including severe hypotension <= 90 and hypertensive crisis >= 220', () => {
    expect(scoreSystolicBp(90)).toBe(3);
    expect(scoreSystolicBp(76)).toBe(3);
    expect(scoreSystolicBp(91)).toBe(2);
    expect(scoreSystolicBp(100)).toBe(2);
    expect(scoreSystolicBp(101)).toBe(1);
    expect(scoreSystolicBp(110)).toBe(1);
    expect(scoreSystolicBp(111)).toBe(0);
    expect(scoreSystolicBp(219)).toBe(0);
    expect(scoreSystolicBp(220)).toBe(3);
    expect(scoreSystolicBp(245)).toBe(3);
  });

  it('scores Pulse / Heart Rate across bradycardia and tachycardia thresholds', () => {
    expect(scoreHeartRate(40)).toBe(3);
    expect(scoreHeartRate(41)).toBe(1);
    expect(scoreHeartRate(50)).toBe(1);
    expect(scoreHeartRate(51)).toBe(0);
    expect(scoreHeartRate(90)).toBe(0);
    expect(scoreHeartRate(91)).toBe(1);
    expect(scoreHeartRate(110)).toBe(1);
    expect(scoreHeartRate(111)).toBe(2);
    expect(scoreHeartRate(130)).toBe(2);
    expect(scoreHeartRate(131)).toBe(3);
  });

  it('scores ACVPU Consciousness where Alert = 0 and New Confusion/V/P/U = 3', () => {
    expect(scoreConsciousness('A')).toBe(0);
    expect(scoreConsciousness('C')).toBe(3);
    expect(scoreConsciousness('V')).toBe(3);
    expect(scoreConsciousness('P')).toBe(3);
    expect(scoreConsciousness('U')).toBe(3);
  });

  it('scores Body Temperature accurately including floating-point boundaries', () => {
    expect(scoreTemperature(35.0)).toBe(3);
    expect(scoreTemperature(34.2)).toBe(3);
    expect(scoreTemperature(35.1)).toBe(1);
    expect(scoreTemperature(36.0)).toBe(1);
    expect(scoreTemperature(36.1)).toBe(0);
    expect(scoreTemperature(38.0)).toBe(0);
    expect(scoreTemperature(38.1)).toBe(1);
    expect(scoreTemperature(39.0)).toBe(1);
    expect(scoreTemperature(39.1)).toBe(2);
    expect(scoreTemperature(40.4)).toBe(2);
  });

  it('throws RangeError on non-finite physiological inputs', () => {
    expect(() => scoreRespirationRate(Number.NaN)).toThrow(RangeError);
    expect(() => scoreSpO2(Number.POSITIVE_INFINITY, 1, false)).toThrow(RangeError);
    expect(() => scoreSystolicBp(Number.NaN)).toThrow(RangeError);
    expect(() => scoreHeartRate(Number.NaN)).toThrow(RangeError);
    expect(() => scoreTemperature(Number.NaN)).toThrow(RangeError);
  });
});

describe('RCP NEWS2 Aggregate Risk Tiers & Escalation Protocols', () => {
  it('returns score 0 (Low) for baseline healthy adult vitals', () => {
    const res = calculateNews2(BASELINE_NORMAL_VITALS);
    expect(res.totalScore).toBe(0);
    expect(res.riskLevel).toBe('low');
    expect(res.riskLabel).toBe('Low');
    expect(res.hasSingleRedScore).toBe(false);
    expect(res.redScoreParameters).toEqual([]);
    expect(res.monitoringFrequency).toContain('12 hours');
  });

  it('returns Low risk for aggregate score 1–4 when NO single parameter scores 3', () => {
    const res = calculateNews2({
      ...BASELINE_NORMAL_VITALS,
      heartRate: 102, // 1
      temperatureC: 38.5, // 1
      respirationRate: 22, // 2
    });
    expect(res.totalScore).toBe(4);
    expect(res.hasSingleRedScore).toBe(false);
    expect(res.riskLevel).toBe('low');
    expect(res.monitoringFrequency).toContain('4–6 hours');
  });

  it('triggers Low-Medium urgent ward escalation when aggregate <= 4 HAS a single score of 3', () => {
    const res = calculateNews2({
      ...BASELINE_NORMAL_VITALS,
      spo2: 91, // 3 (red score)
    });
    expect(res.totalScore).toBe(3);
    expect(res.hasSingleRedScore).toBe(true);
    expect(res.redScoreParameters).toEqual(['spo2']);
    expect(res.riskLevel).toBe('low_medium');
    expect(res.riskLabel).toBe('Low-Medium');
  });

  it('triggers Medium escalation for aggregate score 5 or 6', () => {
    const res = calculateNews2({
      ...BASELINE_NORMAL_VITALS,
      respirationRate: 22, // 2
      supplementalO2: true, // 2
      heartRate: 108, // 1
      temperatureC: 38.4, // 1
    });
    expect(res.totalScore).toBe(6);
    expect(res.riskLevel).toBe('medium');
    expect(res.riskLabel).toBe('Medium');
  });

  it('triggers High Urgent Response for aggregate score >= 7', () => {
    const res = calculateNews2({
      ...BASELINE_NORMAL_VITALS,
      respirationRate: 26, // 3
      spo2: 90, // 3
      supplementalO2: true, // 2
    });
    expect(res.totalScore).toBe(8);
    expect(res.riskLevel).toBe('high');
    expect(res.riskLabel).toBe('High Urgent Response');
  });

  it('reaches exact theoretical RCP NEWS2 maximum of 20', () => {
    const res = calculateNews2({
      respirationRate: 30, // 3
      spo2: 85, // 3
      spo2Scale: 1,
      supplementalO2: true, // 2
      systolicBp: 80, // 3
      diastolicBp: 48,
      heartRate: 145, // 3
      consciousness: 'U', // 3
      temperatureC: 34.5, // 3
    });
    expect(res.totalScore).toBe(20);
    expect(res.riskLevel).toBe('high');
    expect(res.redScoreParameters).toHaveLength(6);
  });

  it('calculates Mean Arterial Pressure (MAP) accurately', () => {
    expect(calculateMeanArterialPressure(120, 80)).toBe(93);
    expect(calculateMeanArterialPressure(88, 54)).toBe(65);
  });

  it('sorts the inpatient ward cohort strictly from Critical -> Stable', () => {
    const reversed = [...INITIAL_PATIENTS].reverse();
    const ranked = sortPatientsByAcuity(reversed);

    expect(ranked[0].patient.fullName).toBe('Elena Vance');
    expect(ranked[0].news2.totalScore).toBe(16);
    expect(ranked[0].news2.riskLevel).toBe('high');

    expect(ranked[1].patient.fullName).toBe('Marcus Chen');
    expect(ranked[1].news2.totalScore).toBe(10);
    expect(ranked[1].news2.riskLevel).toBe('high');

    expect(ranked[2].patient.fullName).toBe('Nguyen Minh Tuan');
    expect(ranked[2].news2.totalScore).toBe(6);
    expect(ranked[2].news2.riskLevel).toBe('medium');

    expect(ranked[3].patient.fullName).toBe('Sofia Lindqvist');
    expect(ranked[3].news2.totalScore).toBe(3);
    expect(ranked[3].news2.riskLevel).toBe('low_medium');

    expect(ranked[4].patient.fullName).toBe('David Okafor');
    expect(ranked[4].news2.totalScore).toBe(0);
    expect(ranked[4].news2.riskLevel).toBe('low');
  });
});
