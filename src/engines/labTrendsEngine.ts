import type { PatientRecord } from './types';

export type IcuBiomarkerKey = 'lactate' | 'wbc' | 'creatinine' | 'troponin_i';

export interface Lab72hPoint {
  hoursAgo: number; // 72, 60, 48, 36, 24, 12, 0
  label: string; // "-72h", "-60h", ..., "Now"
  timestamp: string;
  value: number;
}

export interface LabBiomarker72hSeries {
  key: IcuBiomarkerKey;
  name: string;
  shortName: string;
  loincCode: string;
  unit: string;
  referenceLow: number;
  referenceHigh: number;
  criticalHigh: number;
  criticalLow?: number;
  points: Lab72hPoint[];
}

export interface LabVelocitySummary {
  baselineValue: number;
  latestValue: number;
  absoluteDelta: number;
  percentDelta: number;
  direction: 'rising' | 'falling' | 'stable';
  clinicalTrend: 'worsening' | 'improving' | 'stable';
  badgeText: string;
  status: 'critical_high' | 'elevated' | 'normal' | 'low';
}

export interface SparklinePointGeometry {
  x: number;
  y: number;
  value: number;
  label: string;
  hoursAgo: number;
  timestamp: string;
  isCriticalHigh: boolean;
  isOutOfRange: boolean;
}

export interface SparklineGeometry {
  width: number;
  height: number;
  yMin: number;
  yMax: number;
  points: SparklinePointGeometry[];
  polylinePoints: string;
  areaPath: string;
  normalBand: { y: number; height: number };
  criticalHighZone: { y: number; height: number; lineY: number };
}

const HOURS_SCHEDULE = [72, 60, 48, 36, 24, 12, 0] as const;

function buildPoints(
  values: readonly number[],
  anchorIso: string
): Lab72hPoint[] {
  const anchorMs = Date.parse(anchorIso);
  const safeAnchorMs = Number.isFinite(anchorMs)
    ? anchorMs
    : Date.parse('2026-11-27T08:00:00Z');

  return values.map((val, idx) => {
    const hoursAgo = HOURS_SCHEDULE[idx] ?? Math.max(0, (values.length - 1 - idx) * 12);
    const ts = new Date(safeAnchorMs - hoursAgo * 3600_000).toISOString();
    return {
      hoursAgo,
      label: hoursAgo === 0 ? 'Now' : `-${hoursAgo}h`,
      timestamp: ts,
      value: Math.round(val * 100) / 100,
    };
  });
}

/**
 * Returns the 4 critical ICU biomarkers across a 72-hour longitudinal window:
 * 1. Serum Lactate (mmol/L)
 * 2. WBC (x10^9/L)
 * 3. Serum Creatinine (mg/dL)
 * 4. High-Sensitivity Troponin-I (ng/L)
 */
export function getPatient72hBiomarkers(
  patient: PatientRecord
): LabBiomarker72hSeries[] {
  const anchor = patient.soapNote?.updatedAt ?? '2026-11-27T08:45:00Z';
  const crRefLow = patient.sex === 'female' ? 0.6 : 0.7;
  const crRefHigh = patient.sex === 'female' ? 1.1 : 1.3;

  let lactateVals: number[];
  let wbcVals: number[];
  let crVals: number[];
  let tropVals: number[];

  switch (patient.id) {
    case 'pat-elena-vance':
      lactateVals = [1.6, 1.9, 2.3, 2.8, 3.4, 3.9, 4.3];
      wbcVals = [10.4, 11.6, 13.1, 14.8, 16.2, 17.5, 18.8];
      crVals = [1.2, 1.3, 1.4, 1.5, 1.7, 1.8, patient.serumCreatinineMgDl];
      tropVals = [28, 62, 185, 490, 840, 1190, 1480];
      break;
    case 'pat-marcus-chen':
      lactateVals = [2.6, 2.5, 2.3, 2.1, 2.0, 1.9, 1.8];
      wbcVals = [11.8, 11.4, 10.9, 10.4, 9.9, 9.6, 9.3];
      crVals = [1.55, 1.52, 1.49, 1.46, 1.44, 1.42, patient.serumCreatinineMgDl];
      tropVals = [54, 48, 42, 36, 31, 27, 24];
      break;
    case 'pat-nguyen-minh-tuan':
      lactateVals = [2.7, 2.5, 2.3, 2.1, 1.9, 1.8, 1.6];
      wbcVals = [19.4, 18.2, 16.9, 15.6, 14.4, 13.5, 12.6];
      crVals = [1.2, 1.18, 1.16, 1.15, 1.13, 1.12, patient.serumCreatinineMgDl];
      tropVals = [16, 15, 14, 13, 12, 11, 10];
      break;
    case 'pat-sofia-lindqvist':
      lactateVals = [2.1, 2.0, 1.9, 1.8, 1.7, 1.6, 1.5];
      wbcVals = [15.4, 14.9, 14.2, 13.6, 13.1, 12.5, 12.1];
      crVals = [0.95, 0.94, 0.93, 0.92, 0.91, 0.9, patient.serumCreatinineMgDl];
      tropVals = [11, 11, 10, 10, 9, 9, 8];
      break;
    case 'pat-david-okafor':
      lactateVals = [1.0, 1.0, 0.9, 0.9, 1.0, 0.9, 0.9];
      wbcVals = [7.4, 7.3, 7.2, 7.1, 7.2, 7.1, 7.0];
      crVals = [0.89, 0.88, 0.87, 0.87, 0.86, 0.86, patient.serumCreatinineMgDl];
      tropVals = [9, 9, 8, 8, 8, 7, 7];
      break;
    default: {
      const crNow = patient.serumCreatinineMgDl;
      const isShockLike =
        patient.vitals.systolicBp <= 95 || patient.vitals.heartRate >= 120;
      lactateVals = isShockLike
        ? [1.5, 1.8, 2.2, 2.7, 3.2, 3.7, 4.1]
        : [1.1, 1.1, 1.2, 1.1, 1.2, 1.1, 1.2];
      wbcVals = isShockLike
        ? [11.2, 12.4, 13.8, 15.1, 16.5, 17.8, 19.2]
        : [8.4, 8.3, 8.2, 8.1, 8.0, 7.9, 7.8];
      crVals = [
        Math.max(0.6, Math.round(crNow * 0.72 * 100) / 100),
        Math.max(0.6, Math.round(crNow * 0.78 * 100) / 100),
        Math.max(0.6, Math.round(crNow * 0.83 * 100) / 100),
        Math.max(0.6, Math.round(crNow * 0.88 * 100) / 100),
        Math.max(0.6, Math.round(crNow * 0.92 * 100) / 100),
        Math.max(0.6, Math.round(crNow * 0.96 * 100) / 100),
        crNow,
      ];
      tropVals = isShockLike
        ? [18, 26, 42, 68, 95, 124, 156]
        : [8, 8, 9, 8, 8, 9, 8];
      break;
    }
  }

  return [
    {
      key: 'lactate',
      name: 'Serum Lactate',
      shortName: 'Lactate',
      loincCode: '2518-9',
      unit: 'mmol/L',
      referenceLow: 0.5,
      referenceHigh: 2.0,
      criticalHigh: 4.0,
      points: buildPoints(lactateVals, anchor),
    },
    {
      key: 'wbc',
      name: 'White Blood Cells (WBC)',
      shortName: 'WBC',
      loincCode: '6690-2',
      unit: 'x10^9/L',
      referenceLow: 4.5,
      referenceHigh: 11.0,
      criticalHigh: 18.0,
      criticalLow: 2.0,
      points: buildPoints(wbcVals, anchor),
    },
    {
      key: 'creatinine',
      name: 'Serum Creatinine',
      shortName: 'Creatinine',
      loincCode: '2160-0',
      unit: 'mg/dL',
      referenceLow: crRefLow,
      referenceHigh: crRefHigh,
      criticalHigh: 2.0,
      points: buildPoints(crVals, anchor),
    },
    {
      key: 'troponin_i',
      name: 'High-Sensitivity Troponin-I',
      shortName: 'hs-Troponin I',
      loincCode: '89579-7',
      unit: 'ng/L',
      referenceLow: 0,
      referenceHigh: 14,
      criticalHigh: 100,
      points: buildPoints(tropVals, anchor),
    },
  ];
}

/**
 * Computes 72h velocity percentage delta, clinical trajectory (RISING vs IMPROVING vs STABLE),
 * and critical-high classification for an ICU biomarker series.
 */
export function computeBiomarkerVelocity(
  series: LabBiomarker72hSeries
): LabVelocitySummary {
  if (series.points.length === 0) {
    throw new Error(`Biomarker series "${series.name}" has no data points.`);
  }

  const baselineValue = series.points[0].value;
  const latestValue = series.points[series.points.length - 1].value;
  const absoluteDelta = Math.round((latestValue - baselineValue) * 100) / 100;
  const percentDelta =
    baselineValue === 0
      ? latestValue > 0
        ? 100
        : 0
      : Math.round(((latestValue - baselineValue) / Math.abs(baselineValue)) * 100);

  let status: LabVelocitySummary['status'];
  if (latestValue >= series.criticalHigh) {
    status = 'critical_high';
  } else if (latestValue > series.referenceHigh) {
    status = 'elevated';
  } else if (latestValue < series.referenceLow) {
    status = 'low';
  } else {
    status = 'normal';
  }

  let direction: LabVelocitySummary['direction'];
  if (percentDelta >= 6) direction = 'rising';
  else if (percentDelta <= -6) direction = 'falling';
  else direction = 'stable';

  let clinicalTrend: LabVelocitySummary['clinicalTrend'];
  let badgeText: string;

  if (direction === 'stable') {
    clinicalTrend = 'stable';
    badgeText = `${percentDelta >= 0 ? '+' : ''}${percentDelta}% STABLE`;
  } else if (direction === 'rising') {
    if (latestValue > series.referenceHigh) {
      clinicalTrend = 'worsening';
      badgeText = `+${percentDelta}% RISING`;
    } else if (baselineValue < series.referenceLow) {
      clinicalTrend = 'improving';
      badgeText = `+${percentDelta}% IMPROVING`;
    } else {
      clinicalTrend = 'stable';
      badgeText = `+${percentDelta}% RISING`;
    }
  } else {
    // Falling
    if (baselineValue > series.referenceHigh && latestValue >= series.referenceLow) {
      clinicalTrend = 'improving';
      badgeText = `${percentDelta}% IMPROVING`;
    } else if (latestValue < series.referenceLow) {
      clinicalTrend = 'worsening';
      badgeText = `${percentDelta}% FALLING`;
    } else {
      clinicalTrend = 'improving';
      badgeText = `${percentDelta}% IMPROVING`;
    }
  }

  return {
    baselineValue,
    latestValue,
    absoluteDelta,
    percentDelta,
    direction,
    clinicalTrend,
    badgeText,
    status,
  };
}

/**
 * Computes pure SVG sparkline geometry with normal reference band and critical-high alert zone.
 */
export function buildSparklineGeometry(
  series: LabBiomarker72hSeries,
  width = 240,
  height = 76,
  padX = 10,
  padY = 8
): SparklineGeometry {
  const vals = series.points.map((p) => p.value);
  const rawMin = Math.min(...vals, series.referenceLow);
  const rawMax = Math.max(...vals, series.referenceHigh, series.criticalHigh * 1.08);
  const span = Math.max(0.001, rawMax - rawMin);
  const yMin = Math.max(0, rawMin - span * 0.08);
  const yMax = rawMax + span * 0.1;
  const ySpan = Math.max(0.001, yMax - yMin);

  const plotW = Math.max(1, width - padX * 2);
  const plotH = Math.max(1, height - padY * 2);

  const toY = (val: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, val));
    return padY + (1 - (clamped - yMin) / ySpan) * plotH;
  };

  const count = series.points.length;
  const xStep = count > 1 ? plotW / (count - 1) : 0;

  const points: SparklinePointGeometry[] = series.points.map((pt, idx) => ({
    x: Math.round((padX + idx * xStep) * 10) / 10,
    y: Math.round(toY(pt.value) * 10) / 10,
    value: pt.value,
    label: pt.label,
    hoursAgo: pt.hoursAgo,
    timestamp: pt.timestamp,
    isCriticalHigh: pt.value >= series.criticalHigh,
    isOutOfRange: pt.value > series.referenceHigh || pt.value < series.referenceLow,
  }));

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const bottomY = padY + plotH;
  const areaPath =
    points.length > 0
      ? `M ${points[0].x},${bottomY} ` +
        points.map((p) => `L ${p.x},${p.y}`).join(' ') +
        ` L ${points[points.length - 1].x},${bottomY} Z`
      : '';

  const refTopY = toY(series.referenceHigh);
  const refBottomY = toY(series.referenceLow);
  const normalBand = {
    y: Math.round(refTopY * 10) / 10,
    height: Math.round(Math.max(2, refBottomY - refTopY) * 10) / 10,
  };

  const critLineY = toY(series.criticalHigh);
  const criticalHighZone = {
    y: padY,
    height: Math.round(Math.max(2, critLineY - padY) * 10) / 10,
    lineY: Math.round(critLineY * 10) / 10,
  };

  return {
    width,
    height,
    yMin,
    yMax,
    points,
    polylinePoints,
    areaPath,
    normalBand,
    criticalHighZone,
  };
}
