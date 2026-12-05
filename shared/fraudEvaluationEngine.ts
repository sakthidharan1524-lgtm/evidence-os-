/**
 * EvidenceOS — Separate Evaluation & Metrics Module
 *
 * Strictly isolated from the detection engine:
 * Takes the already-computed `FraudAnalysisOutput` from `runFraudDetectionEngine()`
 * and compares it against the server-restricted `evaluationGroundTruth` and a
 * naive Fixed-Threshold Rule Baseline (amount >= ₹75,000).
 */

import { EvaluationMetricsReport, GroundTruthScenario } from './branchIntelligenceTypes';
import { FraudAnalysisOutput } from './fraudDetectionEngine';

export function evaluateFraudDetectionPerformance(
  analysis: FraudAnalysisOutput,
  groundTruth: {
    scenarios: GroundTruthScenario[];
    suspiciousAccountIds: string[];
    suspiciousTransactionIds: string[];
    suspiciousMerchantIds: string[];
    legitimateNegativeControlTxIds: string[];
    legitimateNegativeControlAccountIds: string[];
  }
): EvaluationMetricsReport {
  const gtTxSet = new Set(groundTruth.suspiciousTransactionIds);
  const gtAccSet = new Set(groundTruth.suspiciousAccountIds);

  let graphTP = 0;
  let graphFP = 0;
  let graphTN = 0;
  let graphFN = 0;

  let baseTP = 0;
  let baseFP = 0;
  let baseTN = 0;
  let baseFN = 0;

  // Baseline rule: any single transaction with amount >= ₹75,000 is flagged
  const BASELINE_THRESHOLD = 75000;

  for (const tx of analysis.transactions) {
    const isActuallyFraud = gtTxSet.has(tx.transaction_id);
    const predictedByGraph = tx.is_suspicious;
    const predictedByBaseline = tx.amount >= BASELINE_THRESHOLD;

    if (predictedByGraph && isActuallyFraud) graphTP++;
    else if (predictedByGraph && !isActuallyFraud) graphFP++;
    else if (!predictedByGraph && !isActuallyFraud) graphTN++;
    else graphFN++;

    if (predictedByBaseline && isActuallyFraud) baseTP++;
    else if (predictedByBaseline && !isActuallyFraud) baseFP++;
    else if (!predictedByBaseline && !isActuallyFraud) baseTN++;
    else baseFN++;
  }

  const computeRates = (tp: number, fp: number, tn: number, fn: number) => {
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1Score =
      precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    const falsePositiveRate = fp + tn > 0 ? fp / (fp + tn) : 0;
    return {
      truePositives: tp,
      falsePositives: fp,
      trueNegatives: tn,
      falseNegatives: fn,
      precision: Number((precision * 100).toFixed(2)),
      recall: Number((recall * 100).toFixed(2)),
      f1Score: Number((f1Score * 100).toFixed(2)),
      falsePositiveRate: Number((falsePositiveRate * 100).toFixed(3)),
    };
  };

  const txMap = new Map(analysis.transactions.map((t) => [t.transaction_id, t]));

  const scenarioDetectionBreakdown = groundTruth.scenarios.map((sc) => {
    const plantedCount = sc.involved_transaction_ids.length;
    let detectedGraph = 0;
    let detectedBase = 0;
    for (const txId of sc.involved_transaction_ids) {
      const tx = txMap.get(txId);
      if (!tx) continue;
      if (tx.is_suspicious) detectedGraph++;
      if (tx.amount >= BASELINE_THRESHOLD) detectedBase++;
    }
    const graphRate = plantedCount > 0 ? Number(((detectedGraph / plantedCount) * 100).toFixed(1)) : 0;
    const baseRate = plantedCount > 0 ? Number(((detectedBase / plantedCount) * 100).toFixed(1)) : 0;
    const status: 'DETECTED' | 'PARTIAL' | 'MISSED' =
      graphRate >= 80 ? 'DETECTED' : graphRate > 0 ? 'PARTIAL' : 'MISSED';

    return {
      scenarioId: sc.scenario_id,
      scenarioType: sc.scenario_type,
      title: sc.title,
      plantedTxCount: plantedCount,
      detectedByGraphEngine: detectedGraph,
      detectedByBaseline: detectedBase,
      graphDetectionRate: graphRate,
      baselineDetectionRate: baseRate,
      status,
    };
  });

  // Verify legitimate multi-week trade cycle negative control
  const negControlFlagged = groundTruth.legitimateNegativeControlTxIds.filter(
    (id) => txMap.get(id)?.is_suspicious
  );
  const negAccs = groundTruth.legitimateNegativeControlAccountIds;
  const negCycleLabel =
    negAccs.length > 0 ? `${negAccs.join(' → ')} → ${negAccs[0]}` : 'Legitimate Trade Cycle';
  const totalNegTxs = groundTruth.legitimateNegativeControlTxIds.length;

  return {
    evaluatedAt: new Date().toISOString(),
    processingTimeMs: analysis.processingTimeMs,
    accountsAnalysed: analysis.accounts.length,
    transactionsAnalysed: analysis.transactions.length,
    merchantsAnalysed: analysis.merchants.length,
    groundTruthScenarioCount: groundTruth.scenarios.length,
    groundTruthSuspiciousTxCount: gtTxSet.size,
    groundTruthSuspiciousAccountCount: gtAccSet.size,
    graphEngineMetrics: computeRates(graphTP, graphFP, graphTN, graphFN),
    baselineRuleEngineMetrics: {
      ruleDescription: 'Static Single-Transaction Amount Threshold (amount >= ₹75,000)',
      ...computeRates(baseTP, baseFP, baseTN, baseFN),
    },
    scenarioDetectionBreakdown,
    negativeControlCheck: {
      description: `Legitimate 38-day recurring agro-cotton & textile trade cycle (${negCycleLabel})`,
      passed: negControlFlagged.length === 0,
      detail:
        negControlFlagged.length === 0
          ? `0 of ${totalNegTxs} legitimate recurring commercial cycle transactions were falsely flagged as rapid circular laundering.`
          : `${negControlFlagged.length} of ${totalNegTxs} negative control transactions were falsely flagged.`,
    },
  };
}
