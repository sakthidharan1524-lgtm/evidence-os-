import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'python-backend', 'firestore.rules.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'json-summary', 'html'],
      reportsDirectory: './coverage',
      include: [
        'shared/branchDatasetGenerator.ts',
        'shared/fraudDetectionEngine.ts',
        'shared/fraud/**/*.ts',
        'shared/fraudEvaluationEngine.ts',
        'src/utils/graphEngine.ts',
        'src/utils/financialEngines.ts',
        'src/utils/formatters.ts',
        'src/components/branch/graph/cytoscapeLayout.ts',
        'server/routes/branchRoutes.ts',
      ],
      exclude: ['**/*.d.ts', '**/node_modules/**', 'tests/**'],
    },
  },
});
