import { describe, expect, it } from 'vitest';
import {
  buildSparklineGeometry,
  computeBiomarkerVelocity,
  getPatient72hBiomarkers,
} from '../labTrendsEngine';
import { INITIAL_PATIENTS } from '../../data/patients';
import { createAdmittedPatientRecord } from '../admissionEngine';

describe('72-Hour Longitudinal ICU Biomarker Trends & Sparkline Geometry Engine', () => {
  it('generates all 4 critical ICU biomarkers over 72h for every ward cohort patient', () => {
    for (const patient of INITIAL_PATIENTS) {
      const seriesList = getPatient72hBiomarkers(patient);
      expect(seriesList).toHaveLength(4);
      expect(seriesList.map((s) => s.key)).toEqual([
        'lactate',
        'wbc',
        'creatinine',
        'troponin_i',
      ]);
      for (const s of seriesList) {
        expect(s.points).toHaveLength(7);
        expect(s.points[0].hoursAgo).toBe(72);
        expect(s.points[0].label).toBe('-72h');
        expect(s.points[6].hoursAgo).toBe(0);
        expect(s.points[6].label).toBe('Now');
      }
    }
  });

  it('uses canonical LOINC codes for Lactate (2518-9), WBC (6690-2), Creatinine (2160-0), and hs-Troponin-I (89579-7)', () => {
    const series = getPatient72hBiomarkers(INITIAL_PATIENTS[0]);
    expect(series.map((s) => s.loincCode)).toEqual([
      '2518-9',
      '6690-2',
      '2160-0',
      '89579-7',
    ]);
  });

  it('detects RISING critical-high velocity alerts for Cardiac ICU patient Elena Vance', () => {
    const series = getPatient72hBiomarkers(INITIAL_PATIENTS[0]);
    const lactateVel = computeBiomarkerVelocity(series[0]);
    const wbcVel = computeBiomarkerVelocity(series[1]);
    const tropVel = computeBiomarkerVelocity(series[3]);

    expect(lactateVel.status).toBe('critical_high');
    expect(lactateVel.direction).toBe('rising');
    expect(lactateVel.clinicalTrend).toBe('worsening');
    expect(lactateVel.badgeText).toMatch(/^\+\d+% RISING$/);

    expect(wbcVel.status).toBe('critical_high');
    expect(wbcVel.clinicalTrend).toBe('worsening');

    expect(tropVel.status).toBe('critical_high');
    expect(tropVel.percentDelta).toBeGreaterThan(1000);
  });

  it('detects IMPROVING negative velocity badges for Nguyen Minh Tuan resolving COPD infection', () => {
    const series = getPatient72hBiomarkers(INITIAL_PATIENTS[2]);
    const lactateVel = computeBiomarkerVelocity(series[0]);
    const wbcVel = computeBiomarkerVelocity(series[1]);

    expect(lactateVel.direction).toBe('falling');
    expect(lactateVel.clinicalTrend).toBe('improving');
    expect(lactateVel.badgeText).toMatch(/^-\d+% IMPROVING$/);

    expect(wbcVel.direction).toBe('falling');
    expect(wbcVel.clinicalTrend).toBe('improving');
    expect(wbcVel.badgeText).toMatch(/^-\d+% IMPROVING$/);
  });

  it('detects STABLE normal status across all 4 biomarkers for stable patient David Okafor', () => {
    const series = getPatient72hBiomarkers(INITIAL_PATIENTS[4]);
    for (const item of series) {
      const vel = computeBiomarkerVelocity(item);
      expect(vel.status).toBe('normal');
    }
    expect(computeBiomarkerVelocity(series[2]).clinicalTrend).toBe('stable');
    expect(computeBiomarkerVelocity(series[2]).badgeText).toContain('STABLE');
  });

  it('computes bounded SVG sparkline coordinates, normal reference band, and critical-high alert zone', () => {
    const series = getPatient72hBiomarkers(INITIAL_PATIENTS[0])[0]; // Elena Lactate
    const geo = buildSparklineGeometry(series, 240, 76, 10, 8);

    expect(geo.points).toHaveLength(7);
    expect(geo.points[0].x).toBe(10);
    expect(geo.points[6].x).toBe(230);
    for (const pt of geo.points) {
      expect(pt.y).toBeGreaterThanOrEqual(8);
      expect(pt.y).toBeLessThanOrEqual(68);
    }

    // Normal band must lie strictly below critical-high zone (larger Y = lower on SVG)
    expect(geo.normalBand.height).toBeGreaterThan(0);
    expect(geo.criticalHighZone.height).toBeGreaterThan(0);
    expect(geo.normalBand.y).toBeGreaterThan(geo.criticalHighZone.lineY);
    expect(geo.points[6].isCriticalHigh).toBe(true);
    expect(geo.polylinePoints.split(' ')).toHaveLength(7);
    expect(geo.areaPath.startsWith('M ')).toBe(true);
    expect(geo.areaPath.endsWith(' Z')).toBe(true);
  });

  it('synthesizes 72h critical biomarker trends dynamically for newly admitted shock patients', () => {
    const admitted = createAdmittedPatientRecord(
      {
        fullName: 'Shock Admission Test',
        ageYears: 66,
        sex: 'male',
        weightKg: 78,
        serumCreatinineMgDl: 2.4,
        allergies: [],
        vitals: {
          respirationRate: 28,
          spo2: 89,
          spo2Scale: 1,
          supplementalO2: true,
          systolicBp: 84,
          diastolicBp: 50,
          heartRate: 132,
          consciousness: 'C',
          temperatureC: 39.1,
        },
      },
      { nowIso: '2026-11-27T10:00:00Z', mrnSeed: 77777 }
    );

    const series = getPatient72hBiomarkers(admitted.patient);
    expect(series).toHaveLength(4);
    expect(series[0].points[6].value).toBeGreaterThanOrEqual(4.0);
    expect(series[2].points[6].value).toBe(2.4);
    expect(computeBiomarkerVelocity(series[0]).status).toBe('critical_high');
  });

  it('applies sex-specific serum creatinine reference ceilings (female 1.1 vs male 1.3)', () => {
    const femaleCr = getPatient72hBiomarkers(INITIAL_PATIENTS[0])[2];
    const maleCr = getPatient72hBiomarkers(INITIAL_PATIENTS[1])[2];
    expect(femaleCr.referenceHigh).toBe(1.1);
    expect(maleCr.referenceHigh).toBe(1.3);
  });
});
