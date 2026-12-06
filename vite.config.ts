import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DEFERRED_CHUNK_PREFIXES = [
  'vendor-three',
  'cardiac-stage-3d',
  'cpoe-workbench',
  'workbench-deep',
  'ProjectDocsDrawer',
] as const;

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 700,
    modulePreload: {
      polyfill: true,
      resolveDependencies(_filename, deps) {
        return deps.filter(
          (dep) =>
            !DEFERRED_CHUNK_PREFIXES.some((prefix) => dep.includes(prefix)),
        );
      },
    },
    rollupOptions: {
      output: {
        manualChunks(rawId) {
          const id = rawId.split('\\').join('/');

          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }

          if (id.includes('node_modules/three/')) {
            return 'vendor-three';
          }

          if (
            id.includes('/src/components/CardiacTwin3D') ||
            id.includes('/src/components/cardiacHeartGeometry') ||
            id.includes('/src/graphics/') ||
            id.includes('/src/engines/cardiacCodeBlueEngine') ||
            id.includes('/src/engines/clinicalActivityDirector') ||
            id.includes('/src/engines/cardiacGuidedTour')
          ) {
            return 'cardiac-stage-3d';
          }

          if (
            id.includes('/src/components/CpoeAndFhirPanel') ||
            id.includes('/src/engines/drugInteractionEngine')
          ) {
            return 'cpoe-workbench';
          }

          if (
            id.includes('/src/components/WorkbenchDeep') ||
            id.includes('/src/components/BiomedicalMonitor') ||
            id.includes('/src/components/ClinicalChartPanel') ||
            id.includes('/src/components/SepsisStewardshipPanel') ||
            id.includes('/src/components/LabTrends72hPanel') ||
            id.includes('/src/components/FhirInspector') ||
            id.includes('/src/components/AdmissionModal') ||
            id.includes('/src/components/FhirValidatorModal') ||
            id.includes('/src/components/ERxPrintModal') ||
            id.includes('/src/components/PrintablePrescription') ||
            id.includes('/src/engines/fhirExportEngine') ||
            id.includes('/src/engines/fhirValidatorEngine') ||
            id.includes('/src/engines/sepsisBundleEngine') ||
            id.includes('/src/engines/labTrendsEngine') ||
            id.includes('/src/engines/waveformEngine') ||
            id.includes('/src/engines/admissionEngine')
          ) {
            return 'workbench-deep';
          }

          if (
            id.includes('/src/components/WardQueueSidebar') ||
            id.includes('/src/components/Icons') ||
            id.includes('/src/engines/triageNews2Engine') ||
            id.includes('/src/engines/renalCalcEngine') ||
            id.includes('/src/engines/studioMotion') ||
            id.includes('/src/data/') ||
            id.includes('/src/i18n/')
          ) {
            return 'clinical-core';
          }

          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
    testTimeout: 15000,
  },
});
