/**
 * Synthetic, strictly fictional test fixtures for EvidenceOS unit & integration tests.
 * No real banking credentials, personal data, or production identifiers are used.
 */

import {
  BankAccountRecord,
  BankBranchRecord,
  BankTransactionRecord,
  BeneficiaryRecord,
  DeviceRecord,
  MerchantRecord,
} from '../../shared/branchIntelligenceTypes';
import { OperationalDatasetInput } from '../../shared/fraudDetectionEngine';

export const TEST_BRANCH_ID = 'BR-SYNTH-TEST-01';

export function createTestBranch(overrides: Partial<BankBranchRecord> = {}): BankBranchRecord {
  return {
    branch_id: TEST_BRANCH_ID,
    branch_name: 'Synthetic Unit-Test Rural Bank Branch',
    ifsc_code: 'SYNTH000001',
    region: 'West Test Region',
    district: 'Test District',
    state: 'Tamil Nadu',
    total_accounts: 10,
    total_transactions: 0,
    total_merchants: 0,
    total_devices: 0,
    total_beneficiaries: 0,
    synthetic_environment: true,
    dataset_version: 'v-test-1.0',
    generated_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

export function createTestAccount(
  accountId: string,
  overrides: Partial<BankAccountRecord> = {}
): BankAccountRecord {
  return {
    account_id: accountId,
    customer_name: `Synthetic Holder ${accountId}`,
    account_type: 'savings',
    branch_id: TEST_BRANCH_ID,
    opening_date: '2024-03-10',
    current_balance: 150000,
    average_monthly_balance: 85000,
    kyc_status: 'VERIFIED',
    occupation_or_business: 'Synthetic Dairy Farmer',
    city: 'Coimbatore - RS Puram',
    state: 'Tamil Nadu',
    registered_device_id: `DEV-TEST-${accountId.slice(-3)}`,
    risk_score: 0,
    risk_level: 'Low',
    status: 'ACTIVE',
    ...overrides,
  };
}

export function createTestDevice(
  deviceId: string,
  overrides: Partial<DeviceRecord> = {}
): DeviceRecord {
  return {
    device_id: deviceId,
    branch_id: TEST_BRANCH_ID,
    device_fingerprint: `FP-SYNTH-${deviceId}`,
    device_type: 'Android Mobile',
    os_version: 'Android 14',
    ip_subnet: '103.21.124.0/24',
    primary_location: 'Coimbatore - RS Puram',
    linked_account_ids: [],
    linked_account_count: 1,
    risk_score: 0,
    ...overrides,
  };
}

export function createTestMerchant(
  merchantId: string,
  settlementAccountId: string,
  overrides: Partial<MerchantRecord> = {}
): MerchantRecord {
  return {
    merchant_id: merchantId,
    branch_id: TEST_BRANCH_ID,
    merchant_name: `Synthetic Merchant ${merchantId}`,
    category: 'Retail Supermarket',
    settlement_account_id: settlementAccountId,
    city: 'Coimbatore - Peelamedu',
    risk_score: 0,
    risk_level: 'Low',
    total_volume: 0,
    transaction_count: 0,
    suspicious_tx_count: 0,
    high_risk_payer_count: 0,
    reversal_rate: 0,
    ...overrides,
  };
}

export function createTestBeneficiary(
  beneficiaryId: string,
  overrides: Partial<BeneficiaryRecord> = {}
): BeneficiaryRecord {
  return {
    beneficiary_id: beneficiaryId,
    branch_id: TEST_BRANCH_ID,
    beneficiary_name: `Synthetic Beneficiary ${beneficiaryId}`,
    bank_name: 'Synthetic State Bank',
    ifsc_prefix: 'SYN000',
    city: 'Coimbatore',
    linked_internal_account_id: 'ACC-TEST-001',
    risk_score: 0,
    linked_account_count: 1,
    ...overrides,
  };
}

export function createTestTransaction(
  txId: string,
  senderId: string,
  receiverId: string,
  overrides: Partial<BankTransactionRecord> = {}
): BankTransactionRecord {
  return {
    transaction_id: txId,
    branch_id: TEST_BRANCH_ID,
    sender_account_id: senderId,
    receiver_account_id: receiverId,
    receiver_type: 'account',
    merchant_id: '',
    beneficiary_id: '',
    amount: 12000,
    currency: 'INR',
    transaction_type: 'TRANSFER',
    channel: 'IMPS',
    timestamp: '2026-10-15T10:00:00.000Z',
    device_id: `DEV-TEST-${senderId.slice(-3)}`,
    location: 'Coimbatore - RS Puram',
    status: 'COMPLETED',
    balance_before: 180000,
    balance_after: 168000,
    risk_score: 0,
    is_suspicious: false,
    flag_reasons: [],
    ...overrides,
  };
}

export function createEmptyDataset(): OperationalDatasetInput {
  return {
    branch: createTestBranch({
      total_accounts: 0,
      total_transactions: 0,
      total_merchants: 0,
      total_devices: 0,
      total_beneficiaries: 0,
    }),
    accounts: [],
    merchants: [],
    devices: [],
    beneficiaries: [],
    transactions: [],
  };
}

/**
 * Builds an isolated synthetic Mule Fan-In & Rapid Pass-Through dataset:
 * 5 feeder accounts -> aggregator within 40 mins -> 96% forwarded to relay within 20 mins -> 2nd hop exit.
 */
export function buildMuleFanInDataset(): OperationalDatasetInput {
  const feeders = ['ACC-T-001', 'ACC-T-002', 'ACC-T-003', 'ACC-T-004', 'ACC-T-005'];
  const aggregator = 'ACC-T-100';
  const relay = 'ACC-T-101';
  const exitAcc = 'ACC-T-102';

  const accounts = [...feeders, aggregator, relay, exitAcc].map((id) => createTestAccount(id));
  const devices = accounts.map((a) => createTestDevice(a.registered_device_id));

  const baseMs = Date.UTC(2026, 9, 20, 10, 0, 0);
  const transactions: BankTransactionRecord[] = feeders.map((feederId, idx) =>
    createTestTransaction(`TX-MULE-IN-${idx + 1}`, feederId, aggregator, {
      amount: 35000,
      timestamp: new Date(baseMs + idx * 8 * 60 * 1000).toISOString(),
      channel: 'UPI',
    })
  );

  // Rapid pass-through (₹1,70,000 out of ₹1,75,000 = 97.1% forwarded within 15 mins of last inflow)
  transactions.push(
    createTestTransaction('TX-MULE-OUT-1', aggregator, relay, {
      amount: 170000,
      timestamp: new Date(baseMs + 48 * 60 * 1000).toISOString(),
      channel: 'IMPS',
    }),
    // Second-tier relay exit within 20 mins
    createTestTransaction('TX-MULE-OUT-2', relay, exitAcc, {
      amount: 165000,
      timestamp: new Date(baseMs + 68 * 60 * 1000).toISOString(),
      channel: 'IMPS',
    })
  );

  return {
    branch: createTestBranch({
      total_accounts: accounts.length,
      total_transactions: transactions.length,
      total_devices: devices.length,
    }),
    accounts,
    merchants: [],
    devices,
    beneficiaries: [],
    transactions,
  };
}

/**
 * Builds an isolated rapid 3-hop circular laundering loop (A -> B -> C -> A within 90 minutes, >= 95% returned).
 */
export function buildRapidCircularLoopDataset(): OperationalDatasetInput {
  const ids = ['ACC-C-001', 'ACC-C-002', 'ACC-C-003'];
  const accounts = ids.map((id) =>
    createTestAccount(id, { account_type: 'current', current_balance: 500000 })
  );
  const devices = accounts.map((a) => createTestDevice(a.registered_device_id));
  const baseMs = Date.UTC(2026, 9, 22, 11, 0, 0);

  const transactions: BankTransactionRecord[] = [
    createTestTransaction('TX-CYC-1', 'ACC-C-001', 'ACC-C-002', {
      amount: 140000,
      timestamp: new Date(baseMs).toISOString(),
      channel: 'NEFT',
    }),
    createTestTransaction('TX-CYC-2', 'ACC-C-002', 'ACC-C-003', {
      amount: 138000,
      timestamp: new Date(baseMs + 30 * 60 * 1000).toISOString(),
      channel: 'NEFT',
    }),
    createTestTransaction('TX-CYC-3', 'ACC-C-003', 'ACC-C-001', {
      amount: 136000,
      timestamp: new Date(baseMs + 65 * 60 * 1000).toISOString(),
      channel: 'NEFT',
    }),
  ];

  return {
    branch: createTestBranch({
      total_accounts: accounts.length,
      total_transactions: transactions.length,
      total_devices: devices.length,
    }),
    accounts,
    merchants: [],
    devices,
    beneficiaries: [],
    transactions,
  };
}

/**
 * Builds a legitimate multi-week trade cycle negative control (37 days apart, not rapid laundering).
 */
export function buildLegitimateTradeCycleDataset(): OperationalDatasetInput {
  const ids = ['ACC-LEG-001', 'ACC-LEG-002', 'ACC-LEG-003'];
  const accounts = ids.map((id) =>
    createTestAccount(id, { account_type: 'current', current_balance: 400000 })
  );
  const devices = accounts.map((a) => createTestDevice(a.registered_device_id));
  const dayMs = 24 * 3600 * 1000;
  const baseMs = Date.UTC(2026, 8, 1, 10, 0, 0);

  const transactions: BankTransactionRecord[] = [
    createTestTransaction('TX-LEG-1', 'ACC-LEG-001', 'ACC-LEG-002', {
      amount: 92000,
      timestamp: new Date(baseMs).toISOString(),
      channel: 'NEFT',
    }),
    createTestTransaction('TX-LEG-2', 'ACC-LEG-002', 'ACC-LEG-003', {
      amount: 88000,
      timestamp: new Date(baseMs + 18 * dayMs).toISOString(),
      channel: 'NEFT',
    }),
    createTestTransaction('TX-LEG-3', 'ACC-LEG-003', 'ACC-LEG-001', {
      amount: 86000,
      timestamp: new Date(baseMs + 37 * dayMs).toISOString(),
      channel: 'NEFT',
    }),
  ];

  return {
    branch: createTestBranch({
      total_accounts: accounts.length,
      total_transactions: transactions.length,
      total_devices: devices.length,
    }),
    accounts,
    merchants: [],
    devices,
    beneficiaries: [],
    transactions,
  };
}

/**
 * Builds a sub-₹50,000 structuring/smurfing burst (6 transfers in [₹47,500..₹49,800] within 60 minutes).
 */
export function buildStructuringDataset(): OperationalDatasetInput {
  const accounts = [createTestAccount('ACC-S-001'), createTestAccount('ACC-S-002')];
  const devices = accounts.map((a) => createTestDevice(a.registered_device_id));
  const baseMs = Date.UTC(2026, 9, 25, 14, 0, 0);

  const amounts = [48500, 49200, 47900, 49800, 48900, 49500];
  const transactions = amounts.map((amt, idx) =>
    createTestTransaction(`TX-STR-${idx + 1}`, 'ACC-S-001', 'ACC-S-002', {
      amount: amt,
      timestamp: new Date(baseMs + idx * 10 * 60 * 1000).toISOString(),
      channel: 'UPI',
    })
  );

  return {
    branch: createTestBranch({
      total_accounts: accounts.length,
      total_transactions: transactions.length,
      total_devices: devices.length,
    }),
    accounts,
    merchants: [],
    devices,
    beneficiaries: [],
    transactions,
  };
}

/**
 * Builds a Shared-Device Multi-Account Identity Cluster (5 distinct accounts on 1 device within 50 mins).
 */
export function buildSharedDeviceClusterDataset(): OperationalDatasetInput {
  const sharedDeviceId = 'DEV-SHARED-999';
  const senders = ['ACC-D-001', 'ACC-D-002', 'ACC-D-003', 'ACC-D-004', 'ACC-D-005'];
  const target = 'ACC-D-900';

  const accounts = [
    ...senders.map((id) => createTestAccount(id, { registered_device_id: sharedDeviceId })),
    createTestAccount(target),
  ];
  const devices = [
    createTestDevice(sharedDeviceId, {
      linked_account_ids: senders,
      linked_account_count: senders.length,
      ip_subnet: '185.220.101.0/24',
      primary_location: 'Remote Proxy Hub',
    }),
    createTestDevice(accounts[accounts.length - 1].registered_device_id),
  ];

  const baseMs = Date.UTC(2026, 9, 28, 22, 0, 0);
  const transactions = senders.map((senderId, idx) =>
    createTestTransaction(`TX-DEV-${idx + 1}`, senderId, target, {
      amount: 55000 + idx * 2000,
      device_id: sharedDeviceId,
      timestamp: new Date(baseMs + idx * 9 * 60 * 1000).toISOString(),
      channel: 'IMPS',
    })
  );

  return {
    branch: createTestBranch({
      total_accounts: accounts.length,
      total_transactions: transactions.length,
      total_devices: devices.length,
    }),
    accounts,
    merchants: [],
    devices,
    beneficiaries: [],
    transactions,
  };
}
