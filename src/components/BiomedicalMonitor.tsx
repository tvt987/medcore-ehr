import { useEffect, useRef, useState } from 'react';
import type {
  ConsciousnessLevel,
  News2Assessment,
  PatientRecord,
  RhythmPreset,
  VitalSigns,
} from '../engines/types';
import { sampleBiomedicalTelemetry } from '../engines/waveformEngine';
import type { ClinicalCopy } from '../i18n/translations';
import {
  AlertTriangleIcon,
  HeartPulseIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  SlidersIcon,
} from './Icons';

interface BiomedicalMonitorProps {
  patient: PatientRecord;
  news2: News2Assessment;
  onUpdateVitals: (vitals: VitalSigns) => void;
  onUpdateRhythm: (rhythm: RhythmPreset) => void;
  onResetVitals: () => void;
  copy: ClinicalCopy;
  darkMode: boolean;
}

const SWEEP_SECONDS = 5.0; // Authentic clinical 25 mm/s multi-beat telemetry strip
const ERASE_GAP_PX = 24;

export function BiomedicalMonitor({
  patient,
  news2,
  onUpdateVitals,
  onUpdateRhythm,
  onResetVitals,
  copy,
  darkMode,
}: BiomedicalMonitorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isPaused, setIsPaused] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);

  // Store latest live telemetry params in a ref so the 60fps loop updates instantaneously without tearing down canvas
  const configRef = useRef({
    heartRateBpm: patient.vitals.heartRate,
    spo2Percent: patient.vitals.spo2,
    rhythm: patient.rhythmPreset,
    isPaused,
  });

  useEffect(() => {
    configRef.current = {
      heartRateBpm: patient.vitals.heartRate,
      spo2Percent: patient.vitals.spo2,
      rhythm: patient.rhythmPreset,
      isPaused,
    };
  }, [patient.vitals.heartRate, patient.vitals.spo2, patient.rhythmPreset, isPaused]);

  // Persistent oscilloscope sweep buffers
  const ecgBufferRef = useRef<Float32Array>(new Float32Array(0));
  const ppgBufferRef = useRef<Float32Array>(new Float32Array(0));
  const simTimeRef = useRef<number>(0);
  const sweepColRef = useRef<number>(0);

  // Reset waveform phase cleanly when switching patients so the new rhythm/BPM paints immediately
  useEffect(() => {
    const bufLen = ecgBufferRef.current.length;
    if (bufLen > 0) {
      const cfg = {
        heartRateBpm: patient.vitals.heartRate,
        spo2Percent: patient.vitals.spo2,
        rhythm: patient.rhythmPreset,
      };
      // Pre-fill trace left-to-right so there is never an empty blank canvas on patient switch
      for (let x = 0; x < bufLen; x++) {
        const t = (x / bufLen) * SWEEP_SECONDS;
        const sample = sampleBiomedicalTelemetry(t, cfg);
        ecgBufferRef.current[x] = sample.ecgMv;
        ppgBufferRef.current[x] = sample.ppgNorm;
      }
      simTimeRef.current = SWEEP_SECONDS;
      sweepColRef.current = bufLen - 1;
    }
  }, [patient.id, patient.rhythmPreset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cssWidth = Math.max(280, Math.floor(container.clientWidth));
    const cssHeight = 204;

    const initBuffers = (w: number) => {
      const ecg = new Float32Array(w);
      const ppg = new Float32Array(w);
      const cfg = configRef.current;
      for (let x = 0; x < w; x++) {
        const t = (x / w) * SWEEP_SECONDS;
        const s = sampleBiomedicalTelemetry(t, cfg);
        ecg[x] = s.ecgMv;
        ppg[x] = s.ppgNorm;
      }
      ecgBufferRef.current = ecg;
      ppgBufferRef.current = ppg;
      simTimeRef.current = SWEEP_SECONDS;
      sweepColRef.current = Math.floor(w * 0.72);
    };

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      cssWidth = Math.max(260, Math.floor(rect.width));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(cssWidth * dpr);
      canvas.height = Math.floor(cssHeight * dpr);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (ecgBufferRef.current.length !== cssWidth) {
        initBuffers(cssWidth);
      }
    };

    resizeCanvas();
    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(container);

    let rafId = 0;
    let lastFrameMs = performance.now();

    const drawGrid = (w: number, h: number) => {
      ctx.fillStyle = '#060E18';
      ctx.fillRect(0, 0, w, h);

      // Fine 1mm clinical grid
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const minor = 12;
      for (let x = 0; x < w; x += minor) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y < h; y += minor) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();

      // Major 5mm calibration grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      const major = minor * 5;
      for (let x = 0; x < w; x += major) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y < h; y += major) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();

      // Channel divider
      const dividerY = Math.round(h * 0.58) + 0.5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.beginPath();
      ctx.moveTo(0, dividerY);
      ctx.lineTo(w, dividerY);
      ctx.stroke();
    };

    const renderFrame = (nowMs: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;

      const cfg = configRef.current;
      const w = ecgBufferRef.current.length;
      if (w > 0 && !cfg.isPaused) {
        const pxPerSec = w / SWEEP_SECONDS;
        const deltaCols = dtSec * pxPerSec;
        const prevCol = sweepColRef.current;
        const nextColFloat = prevCol + deltaCols;
        const steps = Math.max(1, Math.floor(nextColFloat) - Math.floor(prevCol));

        if (steps > 0 && deltaCols > 0) {
          const stepDt = dtSec / steps;
          for (let s = 1; s <= steps; s++) {
            simTimeRef.current += stepDt;
            const colIdx = (Math.floor(prevCol) + s) % w;
            const sample = sampleBiomedicalTelemetry(simTimeRef.current, cfg);
            ecgBufferRef.current[colIdx] = sample.ecgMv;
            ppgBufferRef.current[colIdx] = sample.ppgNorm;
          }
          sweepColRef.current = nextColFloat % w;
        }
      }

      drawGrid(cssWidth, cssHeight);

      if (w > 0) {
        const headCol = Math.floor(sweepColRef.current);
        const ecgColor = cfg.rhythm === 'st_elevation' ? '#FB7185' : '#10B981';
        const ppgColor = '#38BDF8';

        const ecgBaselineY = cssHeight * 0.42;
        const ecgScaleY = cssHeight * 0.25;
        const ppgBottomY = cssHeight * 0.91;
        const ppgHeight = cssHeight * 0.26;

        const isInEraseGap = (x: number) => {
          const distAhead = (x - headCol + w) % w;
          return distAhead > 0 && distAhead < ERASE_GAP_PX;
        };

        // Channel 1: Lead-II ECG trace
        ctx.strokeStyle = ecgColor;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        let penDown = false;
        for (let x = 0; x < w; x++) {
          if (isInEraseGap(x)) {
            penDown = false;
            continue;
          }
          const y = ecgBaselineY - ecgBufferRef.current[x] * ecgScaleY;
          if (!penDown) {
            ctx.moveTo(x, y);
            penDown = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();

        // Channel 2: SpO2 Photoplethysmogram trace
        ctx.strokeStyle = ppgColor;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        penDown = false;
        for (let x = 0; x < w; x++) {
          if (isInEraseGap(x)) {
            penDown = false;
            continue;
          }
          const y = ppgBottomY - ppgBufferRef.current[x] * ppgHeight;
          if (!penDown) {
            ctx.moveTo(x, y);
            penDown = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();

        // Glowing leading cursor dots
        const headEcgY = ecgBaselineY - ecgBufferRef.current[headCol] * ecgScaleY;
        const headPpgY = ppgBottomY - ppgBufferRef.current[headCol] * ppgHeight;

        ctx.fillStyle = ecgColor;
        ctx.beginPath();
        ctx.arc(headCol, headEcgY, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = ppgColor;
        ctx.beginPath();
        ctx.arc(headCol, headPpgY, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp inline channel annotations
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle =
        cfg.rhythm === 'st_elevation'
          ? 'rgba(251, 113, 133, 0.95)'
          : 'rgba(16, 185, 129, 0.92)';
      ctx.fillText(copy.leadII, 10, 16);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.fillText(copy.spo2Pleth, 10, Math.round(cssHeight * 0.58) + 15);

      // Calibration pulse 1mV tag on right
      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
      ctx.fillText('1.0 mV / 10 mm', cssWidth - 96, 16);

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, [copy.leadII, copy.spo2Pleth]);

  const rhythmOptions: Array<{ id: RhythmPreset; label: string }> = [
    { id: 'normal_sinus', label: copy.rhythmNormalSinus },
    { id: 'sinus_tachycardia', label: copy.rhythmSinusTach },
    { id: 'atrial_fibrillation', label: copy.rhythmAfib },
    { id: 'st_elevation', label: copy.rhythmStemi },
  ];

  const handleRhythmSelect = (preset: RhythmPreset) => {
    onUpdateRhythm(preset);
    if (preset === 'sinus_tachycardia' && patient.vitals.heartRate < 110) {
      onUpdateVitals({ ...patient.vitals, heartRate: 124 });
    } else if (preset === 'normal_sinus' && patient.vitals.heartRate > 105) {
      onUpdateVitals({ ...patient.vitals, heartRate: 76 });
    }
  };

  const cardBg = darkMode
    ? 'bg-[#111B2E] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-[#0F172A]';

  return (
    <section
      aria-label={copy.monitorTitle}
      className={`rounded-xl border shadow-xs overflow-hidden ${cardBg}`}
    >
      {/* Monitor Top Control Bar */}
      <div
        className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
          darkMode ? 'border-slate-800 bg-[#0D1627]' : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <HeartPulseIcon
            className={`w-4 h-4 shrink-0 ${
              patient.rhythmPreset === 'st_elevation'
                ? 'text-[#E11D48]'
                : 'text-[#059669]'
            }`}
          />
          <h2 className="text-sm font-semibold tracking-tight truncate">
            {copy.monitorTitle}
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              isPaused
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : 'bg-emerald-500/15 text-[#059669] dark:text-emerald-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isPaused ? 'bg-amber-500' : 'bg-[#059669] animate-pulse'
              }`}
            />
            {isPaused ? copy.paused : copy.liveStream}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              darkMode
                ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isPaused ? (
              <>
                <PlayIcon className="w-3.5 h-3.5" />
                {copy.resume}
              </>
            ) : (
              <>
                <PauseIcon className="w-3.5 h-3.5" />
                {copy.pause}
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="toggle-vitals-simulator"
            onClick={() => setShowSimulator((s) => !s)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              showSimulator
                ? 'bg-[#0369A1] border-[#0369A1] text-white'
                : darkMode
                  ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersIcon className="w-3.5 h-3.5" />
            {showSimulator ? copy.hideSimulator : copy.simulateVitals}
          </button>
        </div>
      </div>

      {/* ST-Elevation Critical Banner */}
      {patient.rhythmPreset === 'st_elevation' && (
        <div
          role="alert"
          className="px-4 py-1.5 bg-[#E11D48] text-white text-xs font-semibold flex items-center gap-2 tracking-wide"
        >
          <AlertTriangleIcon className="w-4 h-4 shrink-0" />
          <span>{copy.stemiBanner}</span>
        </div>
      )}

      {/* Telemetry Canvas + Live Digital Readouts */}
      <div className="p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <div className="lg:col-span-8 flex flex-col gap-2 min-w-0">
          <div
            ref={containerRef}
            className="w-full rounded-lg overflow-hidden border border-slate-800 bg-[#060E18]"
          >
            <canvas
              ref={canvasRef}
              data-testid="biomedical-ecg-canvas"
              className="block w-full"
              aria-label="Live Lead-II ECG and SpO2 Plethysmograph Monitor"
            />
          </div>

          {/* Rhythm Presets Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-[11px] font-medium mr-1 ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {copy.rhythmPreset}:
            </span>
            {rhythmOptions.map((opt) => {
              const active = patient.rhythmPreset === opt.id;
              const isStemi = opt.id === 'st_elevation';
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`rhythm-preset-${opt.id}`}
                  onClick={() => handleRhythmSelect(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? isStemi
                        ? 'bg-[#E11D48] border-[#E11D48] text-white'
                        : 'bg-[#0369A1] border-[#0369A1] text-white'
                      : darkMode
                        ? 'border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Numeric Telemetry Readouts Grid */}
        <div className="lg:col-span-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
          {/* Heart Rate */}
          <div className="rounded-lg bg-[#060E18] border border-slate-800 p-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold text-emerald-400">
                HR (bpm)
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                +{news2.breakdown.heartRate}
              </span>
            </div>
            <div
              data-testid="telemetry-hr"
              className={`font-mono text-2xl font-bold leading-none mt-1 ${
                patient.rhythmPreset === 'st_elevation' ||
                news2.breakdown.heartRate >= 2
                  ? 'text-[#FB7185]'
                  : 'text-[#10B981]'
              }`}
            >
              {patient.vitals.heartRate}
            </div>
          </div>

          {/* SpO2 */}
          <div className="rounded-lg bg-[#060E18] border border-slate-800 p-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold text-sky-400">
                SpO2 (%)
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                S{patient.vitals.spo2Scale}
              </span>
            </div>
            <div
              data-testid="telemetry-spo2"
              className={`font-mono text-2xl font-bold leading-none mt-1 ${
                news2.breakdown.spo2 >= 2 ? 'text-[#FB7185]' : 'text-[#38BDF8]'
              }`}
            >
              {patient.vitals.spo2}
              <span className="text-xs font-medium ml-0.5">%</span>
            </div>
          </div>

          {/* NIBP & MAP */}
          <div className="rounded-lg bg-[#060E18] border border-slate-800 p-2.5 flex flex-col justify-between col-span-2 sm:col-span-1 lg:col-span-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold text-amber-300">
                NIBP (mmHg)
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                MAP {news2.meanArterialPressure}
              </span>
            </div>
            <div
              className={`font-mono text-xl font-bold leading-none mt-1 ${
                news2.breakdown.systolicBp >= 2
                  ? 'text-[#FB7185]'
                  : 'text-slate-100'
              }`}
            >
              {patient.vitals.systolicBp}/{patient.vitals.diastolicBp}
            </div>
          </div>

          {/* Resp Rate */}
          <div className="rounded-lg bg-[#060E18] border border-slate-800 p-2.5 flex flex-col justify-between">
            <span className="font-mono text-[10px] font-semibold text-slate-300">
              RESP (/min)
            </span>
            <div
              className={`font-mono text-xl font-bold leading-none mt-1 ${
                news2.breakdown.respirationRate >= 2
                  ? 'text-[#FBBF24]'
                  : 'text-slate-100'
              }`}
            >
              {patient.vitals.respirationRate}
            </div>
          </div>

          {/* Temp */}
          <div className="rounded-lg bg-[#060E18] border border-slate-800 p-2.5 flex flex-col justify-between">
            <span className="font-mono text-[10px] font-semibold text-slate-300">
              TEMP (°C)
            </span>
            <div
              className={`font-mono text-xl font-bold leading-none mt-1 ${
                news2.breakdown.temperatureC >= 2
                  ? 'text-[#FBBF24]'
                  : 'text-slate-100'
              }`}
            >
              {patient.vitals.temperatureC.toFixed(1)}
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Clinical Vitals Stress Simulator */}
      {showSimulator && (
        <div
          className={`px-4 py-3 border-t ${
            darkMode
              ? 'border-slate-800 bg-[#0D1627]'
              : 'border-slate-200 bg-[#F4F8FB]'
          }`}
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-[#0369A1] dark:text-sky-300">
              {copy.simulateVitals} (Live NEWS2 + ECG Recalculation)
            </span>
            <button
              type="button"
              onClick={onResetVitals}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#0369A1] cursor-pointer"
            >
              <RefreshIcon className="w-3 h-3" />
              {copy.resetVitals}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="flex justify-between font-mono text-[11px]">
                <span>{copy.paramHr}</span>
                <strong>{patient.vitals.heartRate} bpm</strong>
              </span>
              <input
                type="range"
                min={35}
                max={165}
                value={patient.vitals.heartRate}
                onChange={(e) =>
                  onUpdateVitals({
                    ...patient.vitals,
                    heartRate: Number(e.target.value),
                  })
                }
                className="accent-[#0369A1]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex justify-between font-mono text-[11px]">
                <span>{copy.paramSpo2}</span>
                <strong>{patient.vitals.spo2}%</strong>
              </span>
              <input
                type="range"
                min={78}
                max={100}
                value={patient.vitals.spo2}
                onChange={(e) =>
                  onUpdateVitals({
                    ...patient.vitals,
                    spo2: Number(e.target.value),
                  })
                }
                className="accent-[#0369A1]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex justify-between font-mono text-[11px]">
                <span>{copy.paramSbp}</span>
                <strong>{patient.vitals.systolicBp} mmHg</strong>
              </span>
              <input
                type="range"
                min={70}
                max={235}
                value={patient.vitals.systolicBp}
                onChange={(e) =>
                  onUpdateVitals({
                    ...patient.vitals,
                    systolicBp: Number(e.target.value),
                  })
                }
                className="accent-[#0369A1]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex justify-between font-mono text-[11px]">
                <span>{copy.paramRr}</span>
                <strong>{patient.vitals.respirationRate} /min</strong>
              </span>
              <input
                type="range"
                min={6}
                max={34}
                value={patient.vitals.respirationRate}
                onChange={(e) =>
                  onUpdateVitals({
                    ...patient.vitals,
                    respirationRate: Number(e.target.value),
                  })
                }
                className="accent-[#0369A1]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex justify-between font-mono text-[11px]">
                <span>{copy.paramTemp}</span>
                <strong>{patient.vitals.temperatureC.toFixed(1)} °C</strong>
              </span>
              <input
                type="range"
                min={34.5}
                max={40.5}
                step={0.1}
                value={patient.vitals.temperatureC}
                onChange={(e) =>
                  onUpdateVitals({
                    ...patient.vitals,
                    temperatureC: Number(e.target.value),
                  })
                }
                className="accent-[#0369A1]"
              />
            </label>

            <div className="flex items-center gap-2 flex-wrap pt-1">
              <select
                aria-label="ACVPU Consciousness"
                value={patient.vitals.consciousness}
                onChange={(e) =>
                  onUpdateVitals({
                    ...patient.vitals,
                    consciousness: e.target.value as ConsciousnessLevel,
                  })
                }
                className={`px-2 py-1 rounded border text-xs font-mono ${
                  darkMode
                    ? 'bg-slate-900 border-slate-700 text-slate-100'
                    : 'bg-white border-slate-300 text-slate-900'
                }`}
              >
                <option value="A">ACVPU: A (Alert)</option>
                <option value="C">ACVPU: C (Confusion)</option>
                <option value="V">ACVPU: V (Voice)</option>
                <option value="P">ACVPU: P (Pain)</option>
                <option value="U">ACVPU: U (Unresp)</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  onUpdateVitals({
                    ...patient.vitals,
                    supplementalO2: !patient.vitals.supplementalO2,
                  })
                }
                className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                  patient.vitals.supplementalO2
                    ? 'bg-[#0369A1] text-white border-[#0369A1]'
                    : darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-300'
                      : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                {patient.vitals.supplementalO2 ? copy.suppO2 : copy.roomAir}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateVitals({
                    ...patient.vitals,
                    spo2Scale: patient.vitals.spo2Scale === 1 ? 2 : 1,
                  })
                }
                className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                  patient.vitals.spo2Scale === 2
                    ? 'bg-[#D97706] text-white border-[#D97706]'
                    : darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-300'
                      : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                {patient.vitals.spo2Scale === 2 ? copy.scale2Copd : copy.scale1}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
