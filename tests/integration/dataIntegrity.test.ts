import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_DATASET_SEED,
  DEMO_BRANCH_ID,
  generateSyntheticBankDataset,
} from '../../shared/branchDatasetGenerator';
import { runFraudDetectionEngine } from '../../shared/fraudDetectionEngine';
import { evaluateFraudDetectionPerformance } from '../../shared/fraudEvaluationEngine';
import { seedOrResetBranchDataset } from '../../server/services/branchIntelligenceStore';
import {
  createTestAccount,
  createTestBranch,
  createTestTransaction,
  TEST_BRANCH_ID,
} from '../fixtures/syntheticBranchFixtures';
import { createTestApp } from '../helpers/testAppFactory';

describe('Data Integrity & Anti-Leakage Verification', () => {
  const app = createTestApp();

  beforeAll(() => {
    seedOrResetBranchDataset({ forceReset: true, transactionCount: 5000 });
  });

  afterAll(() => {
    seedOrResetBranchDataset({ forceReset: true, transactionCount: 5000 });
  });

  it('proves operational detection engine never imports or reads ground-truth labels', () => {
    const enginePath = path.resolve(process.cwd(), 'shared/fraudDetectionEngine.ts');
    const source = fs.readFileSync(enginePath, 'utf-8');
    // Strip comment lines before checking code references
    const codeOnly = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

    expect(codeOnly).not.toContain('evaluationGroundTruth');
    expect(codeOnly).not.toContain('suspiciousTransactionIds');
    expect(codeOnly).not.toContain('GroundTruthScenario');
  });

  it('produces bit-identical detection and evaluation metrics across repeated runs', () => {
    const dataset = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, 5000);
    const operationalInput = {
      branch: dataset.branch,
      accounts: dataset.accounts,
      merchants: dataset.merchants,
      devices: dataset.devices,
      beneficiaries: dataset.beneficiaries,
      transactions: dataset.transactions,
    };

    const run1 = runFraudDetectionEngine(operationalInput);
    const run2 = runFraudDetectionEngine(operationalInput);

    expect(run1.alerts.map((a) => ({ id: a.alert_id, score: a.risk_score, cat: a.alert_category }))).toEqual(
      run2.alerts.map((a) => ({ id: a.alert_id, score: a.risk_score, cat: a.alert_category }))
    );

    const eval1 = evaluateFraudDetectionPerformance(run1, dataset.evaluationGroundTruth);
    const eval2 = evaluateFraudDetectionPerformance(run2, dataset.evaluationGroundTruth);
    expect(eval1.graphEngineMetrics).toEqual(eval2.graphEngineMetrics);
    expect(eval1.baselineRuleEngineMetrics).toEqual(eval2.baselineRuleEngineMetrics);
    expect(eval1.scenarioDetectionBreakdown).toEqual(eval2.scenarioDetectionBreakdown);
  });

  it('handles missing / dangling entity references safely without corrupting calculations', () => {
    const loneAcc = createTestAccount('ACC-LONE-1');
    const danglingTx = createTestTransaction('TX-DANGLING-1', 'ACC-GHOST-SRC', 'ACC-GHOST-DST', {
      merchant_id: 'MER-GHOST-999',
      beneficiary_id: 'BEN-GHOST-999',
      device_id: 'DEV-GHOST-999',
      amount: 125000,
    });

    const result = runFraudDetectionEngine({
      branch: createTestBranch({ total_accounts: 1, total_transactions: 1 }),
      accounts: [loneAcc],
      merchants: [],
      devices: [],
      beneficiaries: [],
      transactions: [danglingTx],
    });

    expect(result.accounts).toHaveLength(1);
    expect(result.transactions).toHaveLength(1);
    expect(Number.isNaN(result.transactions[0].risk_score)).toBe(false);
    expect(Number.isNaN(result.accounts[0].risk_score)).toBe(false);
  });

  it('ensures failed API operations (400/404) never silently corrupt branch state', async () => {
    const beforeOverview = await request(app).get('/api/v1/branch/overview');
    const beforeAlertsCount = beforeOverview.body.alerts.length;
    const beforeCasesCount = beforeOverview.body.cases.length;
    const beforeTxCount = beforeOverview.body.metrics.totalTransactionsAnalysed;

    // Trigger several invalid operations
    await request(app).post('/api/v1/branch/cases').send({});
    await request(app).patch('/api/v1/branch/alerts/ALT-INVALID/status').send({ status: 'OPEN' });
    await request(app).post('/api/v1/branch/alerts/ALT-INVALID/remediate').send({});
    await request(app)
      .post('/api/v1/branch/dataset/correct')
      .send({ entityType: 'transaction', entityId: 'TX-NONEXISTENT', updates: { status: 'REVERSED' } });

    const afterOverview = await request(app).get('/api/v1/branch/overview');
    expect(afterOverview.body.alerts.length).toBe(beforeAlertsCount);
    expect(afterOverview.body.cases.length).toBe(beforeCasesCount);
    expect(afterOverview.body.metrics.totalTransactionsAnalysed).toBe(beforeTxCount);
  });

  it('ensures synthetic test fixtures are namespaced separately from production branch IDs', () => {
    expect(TEST_BRANCH_ID).not.toBe(DEMO_BRANCH_ID);
    const fixtureBranch = createTestBranch();
    expect(fixtureBranch.branch_id).toBe(TEST_BRANCH_ID);
    expect(fixtureBranch.branch_id).not.toBe(DEMO_BRANCH_ID);
  });
});
