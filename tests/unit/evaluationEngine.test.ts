import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATASET_SEED,
  DEFAULT_TRANSACTION_COUNT,
  generateSyntheticBankDataset,
} from '../../shared/branchDatasetGenerator';
import { FraudAnalysisOutput, runFraudDetectionEngine } from '../../shared/fraudDetectionEngine';
import { evaluateFraudDetectionPerformance } from '../../shared/fraudEvaluationEngine';
import {
  createTestAccount,
  createTestBranch,
  createTestTransaction,
} from '../fixtures/syntheticBranchFixtures';

function buildControlledAnalysis(
  txSpecs: Array<{ id: string; amount: number; isSuspicious: boolean }>
): FraudAnalysisOutput {
  const accA = createTestAccount('ACC-EVAL-1');
  const accB = createTestAccount('ACC-EVAL-2');
  const transactions = txSpecs.map((spec) =>
    createTestTransaction(spec.id, accA.account_id, accB.account_id, {
      amount: spec.amount,
      is_suspicious: spec.isSuspicious,
      risk_score: spec.isSuspicious ? 88 : 10,
    })
  );

  return {
    branch: createTestBranch({ total_accounts: 2, total_transactions: transactions.length }),
    accounts: [accA, accB],
    merchants: [],
    devices: [],
    beneficiaries: [],
    transactions,
    alerts: [],
    clusters: [],
    processingTimeMs: 15,
  };
}

describe('Fraud Evaluation Engine — Metrics & Baseline Comparisons', () => {
  it('computes exact TP, FP, TN, FN, Precision, Recall, F1, and False-Positive Rate', () => {
    // 10 transactions:
    // Ground truth fraud: TX-1, TX-2, TX-3, TX-4 (4 actual fraud)
    // Legitimate: TX-5..TX-10 (6 actual clean)
    // Graph predictions:
    //   TP = 3 (TX-1, TX-2, TX-3)
    //   FN = 1 (TX-4)
    //   FP = 1 (TX-5)
    //   TN = 5 (TX-6..TX-10)
    // Expected Graph metrics:
    //   Precision = 3/4 = 75.00%
    //   Recall    = 3/4 = 75.00%
    //   F1        = 75.00%
    //   FPR       = 1/6 = 16.667%
    const analysis = buildControlledAnalysis([
      { id: 'TX-1', amount: 48000, isSuspicious: true }, // TP (below ₹75k baseline -> baseline FN)
      { id: 'TX-2', amount: 90000, isSuspicious: true }, // TP (baseline TP)
      { id: 'TX-3', amount: 49000, isSuspicious: true }, // TP (baseline FN)
      { id: 'TX-4', amount: 120000, isSuspicious: false }, // FN (baseline TP)
      { id: 'TX-5', amount: 15000, isSuspicious: true }, // FP (baseline TN)
      { id: 'TX-6', amount: 85000, isSuspicious: false }, // TN (baseline FP)
      { id: 'TX-7', amount: 95000, isSuspicious: false }, // TN (baseline FP)
      { id: 'TX-8', amount: 5000, isSuspicious: false }, // TN (baseline TN)
      { id: 'TX-9', amount: 12000, isSuspicious: false }, // TN (baseline TN)
      { id: 'TX-10', amount: 22000, isSuspicious: false }, // TN (baseline TN)
    ]);

    const report = evaluateFraudDetectionPerformance(analysis, {
      scenarios: [
        {
          scenario_id: 'SC-DETECTED',
          scenario_type: 'TRANSACTION_STRUCTURING',
          title: 'Fully Detected Scenario',
          involved_account_ids: ['ACC-EVAL-1'],
          involved_transaction_ids: ['TX-1', 'TX-2', 'TX-3'],
          involved_merchant_ids: [],
          description: 'All 3 caught by graph',
        },
        {
          scenario_id: 'SC-PARTIAL',
          scenario_type: 'MULE_ACCOUNT_NETWORK',
          title: 'Partially Detected Scenario',
          involved_account_ids: ['ACC-EVAL-1'],
          involved_transaction_ids: ['TX-3', 'TX-4'],
          involved_merchant_ids: [],
          description: '1 of 2 caught by graph (50%)',
        },
        {
          scenario_id: 'SC-MISSED',
          scenario_type: 'CIRCULAR_TRANSACTION',
          title: 'Missed Scenario',
          involved_account_ids: ['ACC-EVAL-1'],
          involved_transaction_ids: ['TX-4'],
          involved_merchant_ids: [],
          description: '0 of 1 caught by graph (0%)',
        },
      ],
      suspiciousAccountIds: ['ACC-EVAL-1'],
      suspiciousTransactionIds: ['TX-1', 'TX-2', 'TX-3', 'TX-4'],
      suspiciousMerchantIds: [],
      legitimateNegativeControlTxIds: ['TX-8', 'TX-9'],
      legitimateNegativeControlAccountIds: ['ACC-EVAL-2'],
    });

    // Graph confusion matrix & rates
    expect(report.graphEngineMetrics.truePositives).toBe(3);
    expect(report.graphEngineMetrics.falsePositives).toBe(1);
    expect(report.graphEngineMetrics.trueNegatives).toBe(5);
    expect(report.graphEngineMetrics.falseNegatives).toBe(1);
    expect(report.graphEngineMetrics.precision).toBe(75);
    expect(report.graphEngineMetrics.recall).toBe(75);
    expect(report.graphEngineMetrics.f1Score).toBe(75);
    expect(report.graphEngineMetrics.falsePositiveRate).toBe(16.667);

    // Baseline static threshold (amount >= ₹75,000):
    // TP=2 (TX-2, TX-4), FN=2 (TX-1, TX-3), FP=2 (TX-6, TX-7), TN=4 (TX-5, TX-8, TX-9, TX-10)
    expect(report.baselineRuleEngineMetrics.truePositives).toBe(2);
    expect(report.baselineRuleEngineMetrics.falsePositives).toBe(2);
    expect(report.baselineRuleEngineMetrics.trueNegatives).toBe(4);
    expect(report.baselineRuleEngineMetrics.falseNegatives).toBe(2);
    expect(report.baselineRuleEngineMetrics.precision).toBe(50);
    expect(report.baselineRuleEngineMetrics.recall).toBe(50);
    expect(report.baselineRuleEngineMetrics.f1Score).toBe(50);

    // Scenario-level statuses
    expect(report.scenarioDetectionBreakdown[0].status).toBe('DETECTED');
    expect(report.scenarioDetectionBreakdown[0].graphDetectionRate).toBe(100);
    expect(report.scenarioDetectionBreakdown[1].status).toBe('PARTIAL');
    expect(report.scenarioDetectionBreakdown[1].graphDetectionRate).toBe(50);
    expect(report.scenarioDetectionBreakdown[2].status).toBe('MISSED');
    expect(report.scenarioDetectionBreakdown[2].graphDetectionRate).toBe(0);

    // Negative control passed
    expect(report.negativeControlCheck.passed).toBe(true);
  });

  it('flags negative control failure when a legitimate control transaction is marked suspicious', () => {
    const analysis = buildControlledAnalysis([
      { id: 'TX-NEG-1', amount: 90000, isSuspicious: true },
    ]);

    const report = evaluateFraudDetectionPerformance(analysis, {
      scenarios: [],
      suspiciousAccountIds: [],
      suspiciousTransactionIds: [],
      suspiciousMerchantIds: [],
      legitimateNegativeControlTxIds: ['TX-NEG-1'],
      legitimateNegativeControlAccountIds: [],
    });

    expect(report.negativeControlCheck.passed).toBe(false);
    expect(report.negativeControlCheck.detail).toContain('1 of 1 negative control');
  });

  it('handles empty datasets and zero-division cases cleanly', () => {
    const emptyAnalysis = buildControlledAnalysis([]);
    const report = evaluateFraudDetectionPerformance(emptyAnalysis, {
      scenarios: [],
      suspiciousAccountIds: [],
      suspiciousTransactionIds: [],
      suspiciousMerchantIds: [],
      legitimateNegativeControlTxIds: [],
      legitimateNegativeControlAccountIds: [],
    });

    expect(report.graphEngineMetrics.precision).toBe(0);
    expect(report.graphEngineMetrics.recall).toBe(0);
    expect(report.graphEngineMetrics.f1Score).toBe(0);
    expect(report.graphEngineMetrics.falsePositiveRate).toBe(0);
    expect(report.negativeControlCheck.passed).toBe(true);
  });

  it('verifies real end-to-end evaluation metrics on the deterministic 425-tx RS Puram Branch dataset', () => {
    const dataset = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, DEFAULT_TRANSACTION_COUNT);
    const analysis = runFraudDetectionEngine({
      branch: dataset.branch,
      accounts: dataset.accounts,
      merchants: dataset.merchants,
      devices: dataset.devices,
      beneficiaries: dataset.beneficiaries,
      transactions: dataset.transactions,
    });

    const report = evaluateFraudDetectionPerformance(analysis, dataset.evaluationGroundTruth);

    expect(report.accountsAnalysed).toBe(120);
    expect(report.transactionsAnalysed).toBe(425);
    expect(report.merchantsAnalysed).toBe(20);
    expect(report.negativeControlCheck.passed).toBe(true);
    expect(report.scenarioDetectionBreakdown).toHaveLength(8);

    // Graph engine must meaningfully outperform the naive ₹75k threshold rule
    expect(report.graphEngineMetrics.f1Score).toBeGreaterThan(
      report.baselineRuleEngineMetrics.f1Score
    );
    expect(report.graphEngineMetrics.falsePositiveRate).toBeLessThan(
      report.baselineRuleEngineMetrics.falsePositiveRate
    );
    expect(report.graphEngineMetrics.precision).toBeGreaterThanOrEqual(80);
    expect(report.graphEngineMetrics.recall).toBeGreaterThanOrEqual(80);
  });
});
