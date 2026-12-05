import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATASET_SEED,
  DEFAULT_TRANSACTION_COUNT,
  generateSyntheticBankDataset,
} from '../../shared/branchDatasetGenerator';
import {
  computeBranchDashboardMetrics,
  runFraudDetectionEngine,
  runIsolatedFraudSimulation,
} from '../../shared/fraudDetectionEngine';
import {
  buildLegitimateTradeCycleDataset,
  buildMuleFanInDataset,
  buildRapidCircularLoopDataset,
  buildSharedDeviceClusterDataset,
  buildStructuringDataset,
  createEmptyDataset,
  createTestAccount,
  createTestBranch,
  createTestDevice,
  createTestMerchant,
  createTestTransaction,
} from '../fixtures/syntheticBranchFixtures';

describe('Fraud Detection Engine — Pattern & Edge-Case Tests', () => {
  it('detects mule-account fan-in and rapid pass-through with 2nd-tier relay', () => {
    const input = buildMuleFanInDataset();
    const result = runFraudDetectionEngine(input);

    const muleAlerts = result.alerts.filter((a) => a.alert_category === 'MULE_ACCOUNT_NETWORK');
    expect(muleAlerts).toHaveLength(1);
    expect(muleAlerts[0].primary_account_id).toBe('ACC-T-100');
    expect(muleAlerts[0].severity).toBe('Critical');
    expect(muleAlerts[0].risk_score).toBeGreaterThanOrEqual(80);

    const aggregator = result.accounts.find((a) => a.account_id === 'ACC-T-100');
    expect(aggregator?.betweenness_score).toBeGreaterThan(0.8);
    expect(aggregator?.risk_level).toBe('Critical');
    expect(aggregator?.status).toBe('RESTRICTED');

    const relayTx = result.transactions.find((t) => t.transaction_id === 'TX-MULE-OUT-2');
    expect(relayTx?.is_suspicious).toBe(true);
  });

  it('detects rapid 3-hop circular transaction loops', () => {
    const input = buildRapidCircularLoopDataset();
    const result = runFraudDetectionEngine(input);

    const circularAlerts = result.alerts.filter((a) => a.alert_category === 'CIRCULAR_TRANSACTION');
    expect(circularAlerts.length).toBeGreaterThanOrEqual(1);
    expect(circularAlerts[0].severity).toBe('Critical');
    expect(circularAlerts[0].related_account_ids).toEqual(
      expect.arrayContaining(['ACC-C-001', 'ACC-C-002', 'ACC-C-003'])
    );
    expect(result.transactions.every((t) => t.is_suspicious)).toBe(true);
  });

  it('does NOT falsely flag legitimate multi-week recurring commercial trade cycles', () => {
    const input = buildLegitimateTradeCycleDataset();
    const result = runFraudDetectionEngine(input);

    expect(result.alerts).toHaveLength(0);
    expect(result.clusters).toHaveLength(0);
    expect(result.transactions.every((t) => !t.is_suspicious)).toBe(true);
    expect(result.accounts.every((a) => a.risk_level === 'Low')).toBe(true);
  });

  it('detects suspicious sub-₹50,000 transaction splitting / structuring bursts', () => {
    const input = buildStructuringDataset();
    const result = runFraudDetectionEngine(input);

    const structuringAlerts = result.alerts.filter(
      (a) => a.alert_category === 'TRANSACTION_STRUCTURING'
    );
    expect(structuringAlerts).toHaveLength(1);
    expect(structuringAlerts[0].primary_account_id).toBe('ACC-S-001');
    expect(structuringAlerts[0].related_transaction_ids).toHaveLength(6);
    expect(result.transactions.every((t) => t.is_suspicious)).toBe(true);
  });

  it('detects shared-device multi-account coordinated identity clusters', () => {
    const input = buildSharedDeviceClusterDataset();
    const result = runFraudDetectionEngine(input);

    const sharedDeviceAlerts = result.alerts.filter(
      (a) => a.alert_category === 'SHARED_DEVICE_IDENTITY'
    );
    expect(sharedDeviceAlerts).toHaveLength(1);
    expect(sharedDeviceAlerts[0].device_id).toBe('DEV-SHARED-999');

    const sharedDev = result.devices.find((d) => d.device_id === 'DEV-SHARED-999');
    expect(sharedDev?.risk_score).toBeGreaterThanOrEqual(90);
  });

  it('detects Account Takeover (ATO) via foreign device switch and rapid balance drain', () => {
    const victim = createTestAccount('ACC-ATO-001', {
      registered_device_id: 'DEV-HOME-001',
      current_balance: 350000,
    });
    const dest = createTestAccount('ACC-ATO-999');
    const homeDev = createTestDevice('DEV-HOME-001');
    const proxyDev = createTestDevice('DEV-PROXY-099', {
      ip_subnet: '185.220.101.0/24',
      primary_location: 'Remote Proxy Exit Node',
    });

    const result = runFraudDetectionEngine({
      branch: createTestBranch({ total_accounts: 2, total_transactions: 2, total_devices: 2 }),
      accounts: [victim, dest],
      merchants: [],
      devices: [homeDev, proxyDev],
      beneficiaries: [],
      transactions: [
        createTestTransaction('TX-ATO-1', 'ACC-ATO-001', 'ACC-ATO-999', {
          amount: 120000,
          device_id: 'DEV-PROXY-099',
          timestamp: '2026-10-19T02:10:00.000Z',
        }),
        createTestTransaction('TX-ATO-2', 'ACC-ATO-001', 'ACC-ATO-999', {
          amount: 115000,
          device_id: 'DEV-PROXY-099',
          timestamp: '2026-10-19T02:22:00.000Z',
        }),
      ],
    });

    const atoAlerts = result.alerts.filter((a) => a.alert_category === 'ACCOUNT_TAKEOVER');
    expect(atoAlerts).toHaveLength(1);
    expect(atoAlerts[0].primary_account_id).toBe('ACC-ATO-001');
    expect(atoAlerts[0].device_id).toBe('DEV-PROXY-099');
  });

  it('detects suspicious high-value merchant settlement anomalies', () => {
    const settlementAcc = createTestAccount('ACC-MER-SET-1', {
      account_type: 'merchant_settlement',
    });
    const payers = Array.from({ length: 8 }, (_, i) => createTestAccount(`ACC-PAY-00${i + 1}`));
    const merchant = createTestMerchant('MER-TEST-001', settlementAcc.account_id);
    const devices = [settlementAcc, ...payers].map((a) => createTestDevice(a.registered_device_id));

    const txs = payers.map((p, idx) =>
      createTestTransaction(`TX-MER-${idx + 1}`, p.account_id, settlementAcc.account_id, {
        receiver_type: 'merchant',
        merchant_id: merchant.merchant_id,
        amount: 95000 + idx * 1500,
        transaction_type: 'MERCHANT_PAYMENT',
        channel: 'POS',
        timestamp: `2026-10-21T01:${String(10 + idx * 3).padStart(2, '0')}:00.000Z`,
      })
    );

    const result = runFraudDetectionEngine({
      branch: createTestBranch({
        total_accounts: payers.length + 1,
        total_merchants: 1,
        total_transactions: txs.length,
        total_devices: devices.length,
      }),
      accounts: [settlementAcc, ...payers],
      merchants: [merchant],
      devices,
      beneficiaries: [],
      transactions: txs,
    });

    const merAlerts = result.alerts.filter((a) => a.alert_category === 'SUSPICIOUS_MERCHANT');
    expect(merAlerts).toHaveLength(1);
    expect(merAlerts[0].merchant_id).toBe('MER-TEST-001');
    expect(result.merchants[0].risk_level).toBe('Critical');
  });

  it('handles completely empty datasets safely without throwing', () => {
    const result = runFraudDetectionEngine(createEmptyDataset());
    expect(result.accounts).toEqual([]);
    expect(result.transactions).toEqual([]);
    expect(result.merchants).toEqual([]);
    expect(result.alerts).toEqual([]);
    expect(result.clusters).toEqual([]);
    expect(result.processingTimeMs).toBeGreaterThanOrEqual(0);
  });

  it('handles duplicate transactions and duplicate transaction IDs without crashing', () => {
    const accA = createTestAccount('ACC-DUP-1');
    const accB = createTestAccount('ACC-DUP-2');
    const dupTx = createTestTransaction('TX-DUP-001', 'ACC-DUP-1', 'ACC-DUP-2', { amount: 4500 });

    const result = runFraudDetectionEngine({
      branch: createTestBranch({ total_accounts: 2, total_transactions: 2 }),
      accounts: [accA, accB],
      merchants: [],
      devices: [createTestDevice(accA.registered_device_id)],
      beneficiaries: [],
      transactions: [dupTx, { ...dupTx }],
    });

    expect(result.transactions).toHaveLength(2);
    expect(result.transactions.every((t) => t.risk_score >= 0 && t.risk_score <= 99)).toBe(true);
    expect(result.alerts).toHaveLength(0);
  });

  it('handles invalid/malformed timestamps gracefully without throwing NaN crashes', () => {
    const input = buildStructuringDataset();
    input.transactions[0] = { ...input.transactions[0], timestamp: 'NOT-A-VALID-ISO-DATE' };
    input.transactions[1] = { ...input.transactions[1], timestamp: '' };

    const result = runFraudDetectionEngine(input);
    expect(result.transactions).toHaveLength(input.transactions.length);
    for (const tx of result.transactions) {
      expect(Number.isNaN(tx.risk_score)).toBe(false);
      expect(tx.risk_score).toBeGreaterThanOrEqual(0);
      expect(tx.risk_score).toBeLessThanOrEqual(99);
    }
  });

  it('enforces risk-score boundaries [0, 99] and keeps legitimate retail transactions unflagged', () => {
    const accA = createTestAccount('ACC-NORM-1');
    const accB = createTestAccount('ACC-NORM-2');
    const normalTxs = [
      createTestTransaction('TX-N-1', 'ACC-NORM-1', 'ACC-NORM-2', { amount: 1850, channel: 'UPI' }),
      createTestTransaction('TX-N-2', 'ACC-NORM-2', 'ACC-NORM-1', { amount: 4200, channel: 'POS' }),
      createTestTransaction('TX-N-3', 'ACC-NORM-1', 'ACC-NORM-1', {
        amount: 5000,
        transaction_type: 'CASH_WITHDRAWAL',
        channel: 'ATM',
      }),
    ];

    const result = runFraudDetectionEngine({
      branch: createTestBranch({ total_accounts: 2, total_transactions: 3 }),
      accounts: [accA, accB],
      merchants: [],
      devices: [
        createTestDevice(accA.registered_device_id),
        createTestDevice(accB.registered_device_id),
      ],
      beneficiaries: [],
      transactions: normalTxs,
    });

    expect(result.alerts).toHaveLength(0);
    for (const tx of result.transactions) {
      expect(tx.is_suspicious).toBe(false);
      expect(tx.risk_score).toBeGreaterThanOrEqual(0);
      expect(tx.risk_score).toBeLessThanOrEqual(24);
    }
    for (const acc of result.accounts) {
      expect(acc.risk_score).toBeGreaterThanOrEqual(0);
      expect(acc.risk_score).toBeLessThanOrEqual(22);
      expect(acc.risk_level).toBe('Low');
    }
  });

  it('computes accurate dashboard metrics and isolated simulations on the full generated dataset', () => {
    const dataset = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, DEFAULT_TRANSACTION_COUNT);
    const analysis = runFraudDetectionEngine({
      branch: dataset.branch,
      accounts: dataset.accounts,
      merchants: dataset.merchants,
      devices: dataset.devices,
      beneficiaries: dataset.beneficiaries,
      transactions: dataset.transactions,
    });

    const metrics = computeBranchDashboardMetrics(analysis, []);
    expect(metrics.totalAccounts).toBe(120);
    expect(metrics.totalTransactionsAnalysed).toBe(425);
    expect(metrics.suspiciousTransactionCount).toBeGreaterThan(0);
    expect(metrics.channelDistribution.reduce((s, c) => s + c.totalCount, 0)).toBe(425);

    // Filtered dashboard metrics (UPI only)
    const upiMetrics = computeBranchDashboardMetrics(analysis, [], { channel: 'UPI' });
    expect(upiMetrics.totalTransactionsAnalysed).toBeLessThan(425);
    expect(upiMetrics.totalTransactionsAnalysed).toBeGreaterThan(0);

    // Run isolated fraud simulation scenarios without mutating baseline analysis
    const baseTxCount = analysis.transactions.length;
    const simTypes = [
      'mule_network',
      'circular_transfer',
      'account_takeover',
      'transaction_structuring',
      'suspicious_merchant',
      'velocity_spike',
    ] as const;

    for (const scType of simTypes) {
      const sim = runIsolatedFraudSimulation(analysis, scType);
      expect(sim.is_isolated_simulation).toBe(true);
      expect(sim.scenario_type).toBe(scType);
      expect(sim.injected_transactions.length).toBeGreaterThan(0);
      expect(sim.detected_alerts.length).toBeGreaterThan(0);
      expect(sim.max_risk_score).toBeGreaterThanOrEqual(60);
    }
    expect(analysis.transactions).toHaveLength(baseTxCount);
  });
});
