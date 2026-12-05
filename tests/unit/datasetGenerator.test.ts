import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATASET_SEED,
  DEFAULT_TRANSACTION_COUNT,
  DEMO_BRANCH_ID,
  DEMO_BRANCH_NAME,
  generateSyntheticBankDataset,
} from '../../shared/branchDatasetGenerator';

describe('Synthetic Bank Dataset Generator', () => {
  const datasetA = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, DEFAULT_TRANSACTION_COUNT);
  const datasetB = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, DEFAULT_TRANSACTION_COUNT);

  it('produces strictly deterministic output for identical seeds', () => {
    const { generated_at: _tsA, ...branchA } = datasetA.branch;
    const { generated_at: _tsB, ...branchB } = datasetB.branch;
    expect(branchA).toEqual(branchB);
    expect(datasetA.accounts).toEqual(datasetB.accounts);
    expect(datasetA.merchants).toEqual(datasetB.merchants);
    expect(datasetA.devices).toEqual(datasetB.devices);
    expect(datasetA.beneficiaries).toEqual(datasetB.beneficiaries);
    expect(datasetA.transactions).toEqual(datasetB.transactions);
    expect(datasetA.evaluationGroundTruth).toEqual(datasetB.evaluationGroundTruth);
  });

  it('generates distinct transactional sequences for different seeds', () => {
    const otherSeedDataset = generateSyntheticBankDataset(
      DEFAULT_DATASET_SEED + 77,
      DEFAULT_TRANSACTION_COUNT
    );
    expect(otherSeedDataset.accounts[0].customer_name).not.toBe(
      datasetA.accounts[0].customer_name
    );
    expect(otherSeedDataset.transactions[0].amount).not.toBe(datasetA.transactions[0].amount);
  });

  it('creates exact branch dimensions and account type distribution', () => {
    expect(datasetA.branch.branch_id).toBe(DEMO_BRANCH_ID);
    expect(datasetA.branch.branch_name).toBe(DEMO_BRANCH_NAME);
    expect(datasetA.accounts).toHaveLength(120);
    expect(datasetA.merchants).toHaveLength(20);
    expect(datasetA.devices).toHaveLength(24);
    expect(datasetA.beneficiaries).toHaveLength(20);
    expect(datasetA.transactions).toHaveLength(425);

    const byType = datasetA.accounts.reduce<Record<string, number>>((acc, item) => {
      acc[item.account_type] = (acc[item.account_type] ?? 0) + 1;
      return acc;
    }, {});
    expect(byType.savings).toBe(68);
    expect(byType.salary).toBe(24);
    expect(byType.current).toBe(20);
    expect(byType.merchant_settlement).toBe(8);
  });

  it('guarantees globally unique account, transaction, merchant, device, and beneficiary IDs', () => {
    expect(new Set(datasetA.accounts.map((a) => a.account_id)).size).toBe(
      datasetA.accounts.length
    );
    expect(new Set(datasetA.transactions.map((t) => t.transaction_id)).size).toBe(
      datasetA.transactions.length
    );
    expect(new Set(datasetA.merchants.map((m) => m.merchant_id)).size).toBe(
      datasetA.merchants.length
    );
    expect(new Set(datasetA.devices.map((d) => d.device_id)).size).toBe(datasetA.devices.length);
    expect(new Set(datasetA.beneficiaries.map((b) => b.beneficiary_id)).size).toBe(
      datasetA.beneficiaries.length
    );
  });

  it('maintains valid entity references across accounts, merchants, devices, and transactions', () => {
    const accountIds = new Set(datasetA.accounts.map((a) => a.account_id));
    const merchantIds = new Set(datasetA.merchants.map((m) => m.merchant_id));
    const deviceIds = new Set(datasetA.devices.map((d) => d.device_id));
    const beneficiaryIds = new Set(datasetA.beneficiaries.map((b) => b.beneficiary_id));

    for (const acc of datasetA.accounts) {
      expect(deviceIds.has(acc.registered_device_id)).toBe(true);
      expect(acc.branch_id).toBe(DEMO_BRANCH_ID);
    }

    for (const mer of datasetA.merchants) {
      expect(accountIds.has(mer.settlement_account_id)).toBe(true);
    }

    for (const tx of datasetA.transactions) {
      expect(accountIds.has(tx.sender_account_id)).toBe(true);
      expect(deviceIds.has(tx.device_id)).toBe(true);
      if (tx.receiver_type === 'account' || tx.receiver_type === 'merchant') {
        expect(accountIds.has(tx.receiver_account_id)).toBe(true);
      }
      if (tx.merchant_id) {
        expect(merchantIds.has(tx.merchant_id)).toBe(true);
      }
      if (tx.beneficiary_id) {
        expect(beneficiaryIds.has(tx.beneficiary_id)).toBe(true);
      }
    }
  });

  it('emits valid transaction structures with positive amounts, valid channels, and ISO timestamps', () => {
    const allowedChannels = new Set(['UPI', 'IMPS', 'NEFT', 'ATM', 'POS', 'Internet banking']);
    const allowedStatuses = new Set(['COMPLETED', 'FAILED', 'REVERSED', 'PENDING']);

    for (const tx of datasetA.transactions) {
      expect(tx.amount).toBeGreaterThan(0);
      expect(tx.currency).toBe('INR');
      expect(allowedChannels.has(tx.channel)).toBe(true);
      expect(allowedStatuses.has(tx.status)).toBe(true);
      expect(Number.isNaN(Date.parse(tx.timestamp))).toBe(false);
    }
  });

  it('keeps ground-truth labels strictly isolated from operational records', () => {
    // Operational records must be emitted completely neutral (no leaked labels or pre-computed flags)
    for (const acc of datasetA.accounts) {
      expect(acc.risk_score).toBe(0);
      expect(acc.risk_level).toBe('Low');
      expect('ground_truth' in acc).toBe(false);
    }
    for (const tx of datasetA.transactions) {
      expect(tx.risk_score).toBe(0);
      expect(tx.is_suspicious).toBe(false);
      expect(tx.flag_reasons).toEqual([]);
      expect('is_ground_truth_fraud' in tx).toBe(false);
    }

    // Ground truth object must reference valid IDs in the generated dataset
    const txIds = new Set(datasetA.transactions.map((t) => t.transaction_id));
    const accIds = new Set(datasetA.accounts.map((a) => a.account_id));
    expect(datasetA.evaluationGroundTruth.scenarios).toHaveLength(8);
    expect(datasetA.evaluationGroundTruth.suspiciousTransactionIds.length).toBeGreaterThan(0);
    for (const gtTx of datasetA.evaluationGroundTruth.suspiciousTransactionIds) {
      expect(txIds.has(gtTx)).toBe(true);
    }
    for (const gtAcc of datasetA.evaluationGroundTruth.suspiciousAccountIds) {
      expect(accIds.has(gtAcc)).toBe(true);
    }
    expect(datasetA.evaluationGroundTruth.legitimateNegativeControlTxIds.length).toBeGreaterThan(0);
  });

  it('supports expandable dataset scale and clamps transaction targets safely', () => {
    const clampedMin = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, 100);
    expect(clampedMin.transactions).toHaveLength(400);

    const expanded = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, 10000);
    expect(expanded.transactions).toHaveLength(10000);
    expect(new Set(expanded.transactions.map((t) => t.transaction_id)).size).toBe(10000);
  });
});
