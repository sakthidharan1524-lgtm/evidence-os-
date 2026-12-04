import { describe, expect, it } from 'vitest';
import { runFraudDetectionEngine, scoreToRiskLevel } from '../../shared/fraudDetectionEngine';
import {
  formatIndianNumber,
  formatINR,
  formatINRCompact,
  getRiskBadgeClasses,
  getRiskScoreBadgeClasses,
  truncateText,
} from '../../src/utils/formatters';
import {
  buildMuleFanInDataset,
  buildStructuringDataset,
  createTestAccount,
  createTestBranch,
  createTestDevice,
  createTestTransaction,
} from '../fixtures/syntheticBranchFixtures';

describe('Risk Scoring & Explainability Guarantees', () => {
  it('maps boundary risk scores to exact RiskLevel categories', () => {
    expect(scoreToRiskLevel(0)).toBe('Low');
    expect(scoreToRiskLevel(34)).toBe('Low');
    expect(scoreToRiskLevel(35)).toBe('Medium');
    expect(scoreToRiskLevel(59)).toBe('Medium');
    expect(scoreToRiskLevel(60)).toBe('High');
    expect(scoreToRiskLevel(79)).toBe('High');
    expect(scoreToRiskLevel(80)).toBe('Critical');
    expect(scoreToRiskLevel(99)).toBe('Critical');
    expect(scoreToRiskLevel(100)).toBe('Critical');
  });

  it('maintains consistent explainable feature contributions on flagged entities', () => {
    const input = buildMuleFanInDataset();
    const result = runFraudDetectionEngine(input);

    const flaggedTx = result.transactions.filter((t) => t.is_suspicious);
    expect(flaggedTx.length).toBeGreaterThan(0);

    for (const tx of flaggedTx) {
      expect(tx.risk_score).toBeGreaterThanOrEqual(60);
      expect(tx.risk_score).toBeLessThanOrEqual(99);
      expect(tx.risk_breakdown).toBeDefined();
      expect(tx.risk_breakdown?.score).toBe(tx.risk_score);
      expect(tx.risk_breakdown?.level).toBe(scoreToRiskLevel(tx.risk_score));
      expect(tx.risk_breakdown?.contributingFeatures.length).toBeGreaterThan(0);
      expect(tx.risk_breakdown?.explanation.length).toBeGreaterThan(10);
      expect(tx.flag_reasons.length).toBeGreaterThan(0);
    }

    const aggregator = result.accounts.find((a) => a.account_id === 'ACC-T-100');
    expect(aggregator?.risk_breakdown).toBeDefined();
    expect(aggregator?.risk_breakdown?.score).toBe(aggregator?.risk_score);
    expect(aggregator?.risk_breakdown?.level).toBe(aggregator?.risk_level);
  });

  it('applies KYC risk boost (+4, capped at 99) for flagged non-VERIFIED accounts', () => {
    const verifiedInput = buildStructuringDataset();
    verifiedInput.accounts[0].kyc_status = 'VERIFIED';
    const verifiedOut = runFraudDetectionEngine(verifiedInput);

    const pendingKycInput = buildStructuringDataset();
    pendingKycInput.accounts[0].kyc_status = 'PENDING_REKYC';
    const pendingOut = runFraudDetectionEngine(pendingKycInput);

    const verifiedScore = verifiedOut.accounts.find((a) => a.account_id === 'ACC-S-001')!.risk_score;
    const pendingScore = pendingOut.accounts.find((a) => a.account_id === 'ACC-S-001')!.risk_score;
    expect(pendingScore).toBe(Math.min(99, verifiedScore + 4));
  });

  it('handles missing features / neutral entities safely and suppresses REVERSED transactions', () => {
    const accA = createTestAccount('ACC-REV-1');
    const accB = createTestAccount('ACC-REV-2');
    const reversedTx = createTestTransaction('TX-REV-1', accA.account_id, accB.account_id, {
      amount: 150000,
      status: 'REVERSED',
      balance_before: 0,
    });

    const result = runFraudDetectionEngine({
      branch: createTestBranch({ total_accounts: 2, total_transactions: 1 }),
      accounts: [accA, accB],
      merchants: [],
      devices: [createTestDevice(accA.registered_device_id)],
      beneficiaries: [],
      transactions: [reversedTx],
    });

    expect(result.transactions[0].risk_score).toBe(8);
    expect(result.transactions[0].is_suspicious).toBe(false);
    expect(result.accounts.every((a) => a.risk_score >= 0 && a.risk_score <= 22)).toBe(true);
  });

  it('is pure and repeatable across repeated executions without mutating caller inputs', () => {
    const input = buildMuleFanInDataset();
    const snapshotBefore = JSON.stringify(input);

    const run1 = runFraudDetectionEngine(input);
    const run2 = runFraudDetectionEngine(input);

    expect(JSON.stringify(input)).toBe(snapshotBefore);
    expect(run1.alerts).toEqual(run2.alerts);
    expect(run1.clusters).toEqual(run2.clusters);
    expect(run1.accounts.map((a) => [a.account_id, a.risk_score, a.status])).toEqual(
      run2.accounts.map((a) => [a.account_id, a.risk_score, a.status])
    );
    expect(run1.transactions.map((t) => [t.transaction_id, t.risk_score, t.is_suspicious])).toEqual(
      run2.transactions.map((t) => [t.transaction_id, t.risk_score, t.is_suspicious])
    );
  });

  it('formats INR amounts, counts, truncations, and risk badges deterministically', () => {
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINRCompact(125000.7)).toBe('₹1,25,001');
    expect(formatINR(null)).toBe('₹0');
    expect(formatIndianNumber(5000)).toBe('5,000');
    expect(truncateText('Short text', 20)).toBe('Short text');
    expect(truncateText('A'.repeat(80), 20)).toBe(`${'A'.repeat(17)}...`);

    expect(getRiskBadgeClasses('Critical')).toContain('text-red-400');
    expect(getRiskBadgeClasses('High')).toContain('text-amber-400');
    expect(getRiskBadgeClasses('Medium')).toContain('text-yellow-300');
    expect(getRiskBadgeClasses('Low')).toContain('text-emerald-400');
    expect(getRiskScoreBadgeClasses(85)).toContain('text-red-400');
    expect(getRiskScoreBadgeClasses(60)).toContain('text-amber-400');
    expect(getRiskScoreBadgeClasses(40)).toContain('text-yellow-300');
    expect(getRiskScoreBadgeClasses(10)).toContain('text-emerald-400');
  });
});
