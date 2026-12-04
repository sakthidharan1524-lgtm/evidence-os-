/**
 * EvidenceOS — Deterministic Synthetic Bank Branch Dataset Generator
 * Generates the simulated "Coimbatore Rural Bank – Demo Branch" environment:
 * - 1,000 Bank Accounts (600 savings, 200 salary, 150 current, 50 merchant settlement)
 * - 150 Merchants
 * - 100 Synthetic Devices
 * - 120 Beneficiaries
 * - 5,000 Financial Transactions (expandable to 10,000-20,000) across 90 days
 *
 * CRITICAL INTEGRITY RULE:
 * All operational records are emitted with neutral risk_score=0, is_suspicious=false, flag_reasons=[].
 * Ground-truth scenario labels are returned in a separate `evaluationGroundTruth` object that is
 * NEVER passed to the Fraud Detection Engine.
 */

import {
  AccountType,
  BankAccountRecord,
  BankBranchRecord,
  BankTransactionRecord,
  BeneficiaryRecord,
  DeviceRecord,
  GroundTruthScenario,
  KycStatus,
  MerchantRecord,
  TransactionChannel,
  TransactionStatus,
  TransactionType,
} from './branchIntelligenceTypes';

export const DEMO_BRANCH_ID = 'BR-CBE-RURAL-01';
export const DEMO_BRANCH_NAME = 'Coimbatore Rural Bank – Demo Branch';
export const DEMO_DATASET_VERSION = 'v2.4-CBE-RURAL-5000';
export const DEFAULT_DATASET_SEED = 20261118;

class Mulberry32PRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  nextInt(min: number, maxInclusive: number): number {
    return Math.floor(this.next() * (maxInclusive - min + 1)) + min;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[this.nextInt(0, arr.length - 1)];
  }
}

const FIRST_NAMES = [
  'Karthik', 'Senthil', 'Murugan', 'Anitha', 'Kavitha', 'Ramesh', 'Suresh', 'Lakshmi',
  'Prakash', 'Saravanan', 'Deepa', 'Meenakshi', 'Vignesh', 'Arun', 'Nandhini', 'Priya',
  'Gokul', 'Dinesh', 'Balamurugan', 'Revathi', 'Selvam', 'Muthu', 'Sathish', 'Divya',
  'Rajesh', 'Mohan', 'Gayathri', 'Harish', 'Janani', 'Kumaran', 'Naveen', 'Pavithra',
  'Radhakrishnan', 'Shanmugam', 'Thangavel', 'Uma', 'Vasudevan', 'Yogesh', 'Abirami', 'Bharathi',
] as const;

const LAST_NAMES = [
  'Subramanian', 'Gounder', 'Natarajan', 'Palanisamy', 'Ramasamy', 'Krishnamurthy', 'Sundaram',
  'Velusamy', 'Chinnasamy', 'Arumugam', 'Kandasamy', 'Muthusamy', 'Rangasamy', 'Sivakumar',
  'Venkatesan', 'Balasubramanian', 'Govindaraj', 'Devaraj', 'Periyasamy', 'Duraisamy',
] as const;

const BUSINESS_PREFIXES = [
  'Kovai', 'Kongu', 'Noyyal', 'Siruvani', 'Marudhamalai', 'Pollachi', 'Anamalai', 'Nilgiri',
  'TexValley', 'Kurinji', 'Bharath', 'Sakthi', 'Bannari', 'Velliangiri', 'Cheran',
] as const;

const BUSINESS_SUFFIXES = [
  'Textiles & Spinning Mills', 'Agro Traders', 'Foundry & Castings', 'Pumps & Motors',
  'Coir Exports', 'Poultry Farms', 'Cotton Ginning Press', 'Dairy & Milk Products',
  'Auto Components', 'Transport & Logistics', 'Turmeric & Spice Mandi', 'Engineering Works',
] as const;

const MERCHANT_CATEGORIES = [
  'Agri Inputs & Fertilizers', 'Textile Wholesale', 'Retail Supermarket', 'Fuel & Petroleum Station',
  'Gold & Jewellery Bullion', 'Pump & Motor Spares', 'Medical & Pharmacy', 'Hardware & Electricals',
  'Logistics & Freight', 'Produce & Coconut Mandi', 'Electronics & Mobile Store', 'Dairy & Cold Chain',
] as const;

const COIMBATORE_LOCATIONS = [
  'Coimbatore - RS Puram', 'Coimbatore - Gandhipuram', 'Coimbatore - Peelamedu',
  'Coimbatore - Saravanampatti', 'Pollachi Market Road', 'Mettupalayam Main Rd',
  'Sulur Industrial Belt', 'Annur Textile Park', 'Perur Bypass', 'Kinathukadavu Junction',
  'Karamadai Town', 'Thondamuthur Agro Hub',
] as const;

const OCCUPATIONS_SAVINGS = [
  'Agricultural Landowner', 'Dairy Farmer', 'Powerloom Weaver', 'Coconut Grove Cultivator',
  'Small Shopkeeper', 'Retired Teacher', 'Self-Employed Artisan', 'Transport Driver',
  'Horticulture Grower', 'Poultry Farm Supervisor',
] as const;

const OCCUPATIONS_SALARY = [
  'CNC Machine Operator', 'Textile Mill Supervisor', 'Foundry Technician', 'Pump Assembly Engineer',
  'Rural School Teacher', 'Primary Health Nurse', 'Cooperative Clerk', 'Logistics Coordinator',
  'IT Support Analyst', 'Quality Inspector',
] as const;

const EXTERNAL_BANKS = [
  { name: 'Tamilnad Mercantile Bank', ifsc: 'TMBL000' },
  { name: 'Karur Vysya Bank', ifsc: 'KVBL000' },
  { name: 'City Union Bank', ifsc: 'CIUB000' },
  { name: 'Canara Bank Regional', ifsc: 'CNRB000' },
  { name: 'Indian Overseas Bank', ifsc: 'IOBA000' },
  { name: 'State Bank of India', ifsc: 'SBIN000' },
] as const;

export interface GeneratedBranchDataset {
  branch: BankBranchRecord;
  accounts: BankAccountRecord[];
  merchants: MerchantRecord[];
  devices: DeviceRecord[];
  beneficiaries: BeneficiaryRecord[];
  transactions: BankTransactionRecord[];
  evaluationGroundTruth: {
    scenarios: GroundTruthScenario[];
    suspiciousAccountIds: string[];
    suspiciousTransactionIds: string[];
    suspiciousMerchantIds: string[];
    legitimateNegativeControlTxIds: string[];
    legitimateNegativeControlAccountIds: string[];
  };
}

function padId(prefix: string, num: number, width: number): string {
  return `${prefix}${String(num).padStart(width, '0')}`;
}

export function generateSyntheticBankDataset(
  seed: number = DEFAULT_DATASET_SEED,
  targetTransactionCount: number = 5000
): GeneratedBranchDataset {
  const rng = new Mulberry32PRNG(seed);
  const totalTxCount = Math.max(5000, Math.min(20000, targetTransactionCount));

  // Base 90-day timeline: 2026-08-15T00:00:00Z to 2026-11-12T23:59:59Z
  const startEpochMs = Date.UTC(2026, 7, 15, 4, 0, 0);
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;

  // 1. Generate 100 Synthetic Devices (DEV-CBE-001 to DEV-CBE-100)
  const devices: DeviceRecord[] = [];
  const deviceTypes: DeviceRecord['device_type'][] = [
    'Android Mobile', 'Android Mobile', 'Android Mobile', 'iOS Mobile', 'Web Browser', 'POS Terminal', 'ATM Terminal',
  ];

  for (let i = 1; i <= 100; i++) {
    const devId = padId('DEV-CBE-', i, 3);
    const isHighRiskProxy = i >= 98;
    const dType = i === 98 ? 'Android Mobile' : i === 99 ? 'Web Browser' : rng.pick(deviceTypes);
    const osVersion =
      dType === 'Android Mobile'
        ? `Android ${rng.nextInt(12, 15)}.0`
        : dType === 'iOS Mobile'
        ? `iOS ${rng.nextInt(16, 18)}.2`
        : dType === 'Web Browser'
        ? 'Chrome 130 / Linux x86_64'
        : dType === 'POS Terminal'
        ? 'Ingenico POS OS v4.8'
        : 'NCR SelfServ ATM v6.1';

    devices.push({
      device_id: devId,
      branch_id: DEMO_BRANCH_ID,
      device_fingerprint: `FP-${seed.toString(16).toUpperCase()}-${padId('', i * 7919, 6)}`,
      device_type: dType,
      os_version: osVersion,
      ip_subnet: isHighRiskProxy
        ? `185.220.${100 + (i - 98)}.0/24`
        : `103.${42 + (i % 15)}.${10 + (i % 80)}.0/24`,
      primary_location:
        i === 99
          ? 'Remote Proxy / Unverified NCR Hub'
          : i === 98
          ? 'Emulator Cluster / Coimbatore North'
          : rng.pick(COIMBATORE_LOCATIONS),
      linked_account_count: 0,
      linked_account_ids: [],
      risk_score: 0,
    });
  }

  // 2. Generate 1,000 Bank Accounts
  // 1..600: savings (600)
  // 601..800: salary (200)
  // 801..950: current (150)
  // 951..1000: merchant_settlement (50)
  const accounts: BankAccountRecord[] = [];
  for (let i = 1; i <= 1000; i++) {
    const accId = padId('ACC-CBE-', i, 4);
    let accountType: AccountType = 'savings';
    if (i > 600 && i <= 800) accountType = 'salary';
    else if (i > 800 && i <= 950) accountType = 'current';
    else if (i > 950) accountType = 'merchant_settlement';

    const isBusiness = accountType === 'current' || accountType === 'merchant_settlement';
    const customerName = isBusiness
      ? `${rng.pick(BUSINESS_PREFIXES)} ${rng.pick(BUSINESS_SUFFIXES)} #${i - 800}`
      : `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;

    const baseBalance =
      accountType === 'savings'
        ? rng.nextInt(18000, 420000)
        : accountType === 'salary'
        ? rng.nextInt(25000, 280000)
        : accountType === 'current'
        ? rng.nextInt(180000, 2400000)
        : rng.nextInt(350000, 3800000);

    const avgMonthlyBalance = Math.round(baseBalance * (0.75 + rng.next() * 0.35));
    const openYear = rng.nextInt(2017, 2025);
    const openMonth = String(rng.nextInt(1, 12)).padStart(2, '0');
    const openDay = String(rng.nextInt(1, 28)).padStart(2, '0');

    // Assign registered device
    // Accounts 560..565 intentionally share DEV-CBE-098 (Shared Device / Multi-Account Identity ring)
    let regDeviceIdx = (i % 95) + 1;
    if (i === 45) regDeviceIdx = 12;
    if (i === 640) regDeviceIdx = 34;
    if (i >= 560 && i <= 565) regDeviceIdx = 98;

    const regDeviceId = padId('DEV-CBE-', regDeviceIdx, 3);
    const devRecord = devices[regDeviceIdx - 1];
    devRecord.linked_account_count += 1;
    if (!devRecord.linked_account_ids.includes(accId)) {
      devRecord.linked_account_ids.push(accId);
    }

    const kycStatus: KycStatus =
      (i >= 101 && i <= 109) || (i >= 560 && i <= 565)
        ? 'PENDING_REKYC'
        : i === 995 || i === 998
        ? 'ENHANCED_DUE_DILIGENCE'
        : 'VERIFIED';

    const occupation =
      accountType === 'savings'
        ? rng.pick(OCCUPATIONS_SAVINGS)
        : accountType === 'salary'
        ? rng.pick(OCCUPATIONS_SALARY)
        : accountType === 'current'
        ? rng.pick(BUSINESS_SUFFIXES)
        : 'Registered Merchant Settlement Entity';

    accounts.push({
      account_id: accId,
      customer_name: customerName,
      account_type: accountType,
      branch_id: DEMO_BRANCH_ID,
      opening_date: `${openYear}-${openMonth}-${openDay}`,
      current_balance: baseBalance,
      average_monthly_balance: avgMonthlyBalance,
      kyc_status: kycStatus,
      occupation_or_business: occupation,
      city: rng.pick(COIMBATORE_LOCATIONS),
      state: 'Tamil Nadu',
      registered_device_id: regDeviceId,
      risk_score: 0,
      risk_level: 'Low',
      status: 'ACTIVE',
    });
  }

  // 3. Generate 150 Merchants (MER-CBE-001 to MER-CBE-150) linked to the 50 settlement accounts (ACC-CBE-0951..1000)
  const merchants: MerchantRecord[] = [];
  for (let i = 1; i <= 150; i++) {
    const merId = padId('MER-CBE-', i, 3);
    let settlementAccIndex = 951 + ((i - 1) % 50);
    if (i === 142) settlementAccIndex = 995;
    if (i === 148) settlementAccIndex = 998;
    const settlementAccId = padId('ACC-CBE-', settlementAccIndex, 4);

    const merchantName =
      i === 142
        ? 'Kovai Gold & Bullion Traders'
        : i === 148
        ? 'Noyyal Agro Machinery Exports'
        : `${rng.pick(BUSINESS_PREFIXES)} ${rng.pick(MERCHANT_CATEGORIES)} #${i}`;

    const category =
      i === 142
        ? 'Gold & Jewellery Bullion'
        : i === 148
        ? 'Agri Inputs & Fertilizers'
        : rng.pick(MERCHANT_CATEGORIES);

    merchants.push({
      merchant_id: merId,
      branch_id: DEMO_BRANCH_ID,
      merchant_name: merchantName,
      category,
      settlement_account_id: settlementAccId,
      city: rng.pick(COIMBATORE_LOCATIONS),
      risk_score: 0,
      risk_level: 'Low',
      total_volume: 0,
      transaction_count: 0,
    });
  }

  // 4. Generate 120 Beneficiaries (BEN-CBE-001 to BEN-CBE-120)
  const beneficiaries: BeneficiaryRecord[] = [];
  for (let i = 1; i <= 120; i++) {
    const benId = padId('BEN-CBE-', i, 3);
    const extBank = rng.pick(EXTERNAL_BANKS);
    const linkedInternalIndex = i === 118 ? 945 : i === 119 ? 890 : 801 + (i % 140);
    beneficiaries.push({
      beneficiary_id: benId,
      branch_id: DEMO_BRANCH_ID,
      beneficiary_name:
        i === 118
          ? 'Apex Bullion Clearing House LLP'
          : i === 119
          ? 'Delta Offshore Logistics Services'
          : `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)} (${extBank.name})`,
      bank_name: extBank.name,
      ifsc_prefix: `${extBank.ifsc}${String(100 + i).slice(0, 3)}`,
      city: i >= 118 ? 'Mumbai / Regional Clearing' : rng.pick(COIMBATORE_LOCATIONS),
      linked_internal_account_id: padId('ACC-CBE-', linkedInternalIndex, 4),
      risk_score: 0,
      linked_account_count: 1 + (i % 4),
    });
  }

  // Track running balances so every transaction has realistic balance_before and balance_after
  const runningBalances = new Map<string, number>();
  for (const acc of accounts) {
    runningBalances.set(acc.account_id, acc.current_balance);
  }

  const rawTransactions: Array<Omit<BankTransactionRecord, 'transaction_id'>> = [];
  const scenarios: GroundTruthScenario[] = [];
  const suspiciousTxTempIndexes = new Set<number>();
  const suspiciousAccountIds = new Set<string>();
  const suspiciousMerchantIds = new Set<string>();
  const negativeControlTxTempIndexes = new Set<number>();
  const negativeControlAccountIds = new Set<string>();

  const addPlantedTx = (
    tx: Omit<BankTransactionRecord, 'transaction_id' | 'branch_id' | 'currency' | 'balance_before' | 'balance_after' | 'risk_score' | 'is_suspicious' | 'flag_reasons'>,
    isGroundTruthFraud: boolean,
    isNegativeControl: boolean = false
  ): number => {
    const currentBal = runningBalances.get(tx.sender_account_id) ?? 250000;
    const balanceBefore = Math.max(currentBal, tx.amount + 12500);
    const balanceAfter =
      tx.status === 'COMPLETED' ? Math.max(1500, balanceBefore - tx.amount) : balanceBefore;
    runningBalances.set(tx.sender_account_id, balanceAfter);

    const receiverBal = runningBalances.get(tx.receiver_account_id) ?? 180000;
    if (tx.status === 'COMPLETED') {
      runningBalances.set(tx.receiver_account_id, receiverBal + tx.amount);
    }

    const idx = rawTransactions.length;
    rawTransactions.push({
      ...tx,
      branch_id: DEMO_BRANCH_ID,
      currency: 'INR',
      balance_before: Math.round(balanceBefore),
      balance_after: Math.round(balanceAfter),
      risk_score: 0,
      is_suspicious: false,
      flag_reasons: [],
    });

    if (isGroundTruthFraud) {
      suspiciousTxTempIndexes.add(idx);
      suspiciousAccountIds.add(tx.sender_account_id);
      suspiciousAccountIds.add(tx.receiver_account_id);
      if (tx.merchant_id) suspiciousMerchantIds.add(tx.merchant_id);
    }
    if (isNegativeControl) {
      negativeControlTxTempIndexes.add(idx);
      negativeControlAccountIds.add(tx.sender_account_id);
      negativeControlAccountIds.add(tx.receiver_account_id);
    }
    return idx;
  };

  // ============================================================================
  // PLANTED FRAUD SCENARIO 1: Mule-Account Funnel Network #1 (GT-MULE-RING-01)
  // 7 feeder accounts (ACC-CBE-0101..0107) -> aggregator mule ACC-CBE-0108
  // -> rapid pass-through within 25 mins to ACC-CBE-0109 -> drain to ACC-CBE-0945 (BEN-CBE-118)
  // ============================================================================
  const mule1BaseTime = Date.UTC(2026, 10, 4, 9, 10, 0); // 2026-11-04
  const mule1TempIdxs: number[] = [];
  let mule1TotalInflow = 0;
  for (let f = 101; f <= 107; f++) {
    const feederId = padId('ACC-CBE-', f, 4);
    const amt = 38500 + (f - 101) * 1400;
    mule1TotalInflow += amt;
    const tMs = mule1BaseTime + (f - 101) * 7 * 60 * 1000;
    mule1TempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: feederId,
          receiver_account_id: 'ACC-CBE-0108',
          receiver_type: 'account',
          merchant_id: '',
          beneficiary_id: '',
          amount: amt,
          transaction_type: 'TRANSFER',
          channel: f % 2 === 0 ? 'UPI' : 'IMPS',
          timestamp: new Date(tMs).toISOString(),
          device_id: accounts[f - 1].registered_device_id,
          location: 'Pollachi Market Road',
          status: 'COMPLETED',
        },
        true
      )
    );
  }
  // Rapid pass-through from ACC-CBE-0108 -> ACC-CBE-0109 (retaining < 2%)
  const mule1ForwardAmt = Math.round(mule1TotalInflow * 0.985);
  mule1TempIdxs.push(
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0108',
        receiver_account_id: 'ACC-CBE-0109',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: mule1ForwardAmt,
        transaction_type: 'TRANSFER',
        channel: 'IMPS',
        timestamp: new Date(mule1BaseTime + 62 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-098',
        location: 'Coimbatore - Gandhipuram',
        status: 'COMPLETED',
      },
      true
    )
  );
  // Rapid exit from ACC-CBE-0109 -> ACC-CBE-0945 (linked to BEN-CBE-118)
  mule1TempIdxs.push(
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0109',
        receiver_account_id: 'ACC-CBE-0945',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-118',
        amount: Math.round(mule1ForwardAmt * 0.99),
        transaction_type: 'SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(mule1BaseTime + 79 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-098',
        location: 'Coimbatore - Gandhipuram',
        status: 'COMPLETED',
      },
      true
    )
  );

  // ============================================================================
  // PLANTED FRAUD SCENARIO 2: Mule-Account Funnel Network #2 (GT-MULE-RING-02)
  // 6 feeder accounts (ACC-CBE-0210..0215) -> aggregator mule ACC-CBE-0216
  // -> rapid pass-through to ACC-CBE-0217 -> exit to ACC-CBE-0890 (BEN-CBE-119)
  // ============================================================================
  const mule2BaseTime = Date.UTC(2026, 10, 7, 13, 15, 0);
  const mule2TempIdxs: number[] = [];
  let mule2TotalInflow = 0;
  for (let f = 210; f <= 215; f++) {
    const feederId = padId('ACC-CBE-', f, 4);
    const amt = 41000 + (f - 210) * 1250;
    mule2TotalInflow += amt;
    const tMs = mule2BaseTime + (f - 210) * 6 * 60 * 1000;
    mule2TempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: feederId,
          receiver_account_id: 'ACC-CBE-0216',
          receiver_type: 'account',
          merchant_id: '',
          beneficiary_id: '',
          amount: amt,
          transaction_type: 'TRANSFER',
          channel: 'IMPS',
          timestamp: new Date(tMs).toISOString(),
          device_id: accounts[f - 1].registered_device_id,
          location: 'Sulur Industrial Belt',
          status: 'COMPLETED',
        },
        true
      )
    );
  }
  const mule2ForwardAmt = Math.round(mule2TotalInflow * 0.98);
  mule2TempIdxs.push(
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0216',
        receiver_account_id: 'ACC-CBE-0217',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: mule2ForwardAmt,
        transaction_type: 'TRANSFER',
        channel: 'IMPS',
        timestamp: new Date(mule2BaseTime + 48 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-098',
        location: 'Coimbatore - Peelamedu',
        status: 'COMPLETED',
      },
      true
    )
  );
  mule2TempIdxs.push(
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0217',
        receiver_account_id: 'ACC-CBE-0890',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-119',
        amount: Math.round(mule2ForwardAmt * 0.985),
        transaction_type: 'SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(mule2BaseTime + 64 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-098',
        location: 'Coimbatore - Peelamedu',
        status: 'COMPLETED',
      },
      true
    )
  );

  // ============================================================================
  // PLANTED FRAUD SCENARIO 3: 3-Hop Rapid Circular Transfer Loop (GT-CIRCULAR-LOOP-01)
  // ACC-CBE-0812 -> ACC-CBE-0813 -> ACC-CBE-0814 -> ACC-CBE-0812 within 6 hours
  // ============================================================================
  const loop1BaseTime = Date.UTC(2026, 10, 8, 10, 0, 0);
  const loop1TempIdxs: number[] = [
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0812',
        receiver_account_id: 'ACC-CBE-0813',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 440000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(loop1BaseTime).toISOString(),
        device_id: accounts[811].registered_device_id,
        location: 'Coimbatore - RS Puram',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0813',
        receiver_account_id: 'ACC-CBE-0814',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 435000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'IMPS',
        timestamp: new Date(loop1BaseTime + 2 * 3600 * 1000).toISOString(),
        device_id: accounts[812].registered_device_id,
        location: 'Coimbatore - Gandhipuram',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0814',
        receiver_account_id: 'ACC-CBE-0812',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 431000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(loop1BaseTime + 5 * 3600 * 1000).toISOString(),
        device_id: accounts[813].registered_device_id,
        location: 'Coimbatore - Peelamedu',
        status: 'COMPLETED',
      },
      true
    ),
  ];

  // ============================================================================
  // PLANTED FRAUD SCENARIO 4: 4-Hop Rapid Circular Transfer Loop (GT-CIRCULAR-LOOP-02)
  // ACC-CBE-0840 -> ACC-CBE-0841 -> ACC-CBE-0842 -> ACC-CBE-0843 -> ACC-CBE-0840 within 12 hours
  // ============================================================================
  const loop2BaseTime = Date.UTC(2026, 10, 9, 8, 30, 0);
  const loop2TempIdxs: number[] = [
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0840',
        receiver_account_id: 'ACC-CBE-0841',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 620000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(loop2BaseTime).toISOString(),
        device_id: accounts[839].registered_device_id,
        location: 'Annur Textile Park',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0841',
        receiver_account_id: 'ACC-CBE-0842',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 612000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(loop2BaseTime + 3 * 3600 * 1000).toISOString(),
        device_id: accounts[840].registered_device_id,
        location: 'Annur Textile Park',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0842',
        receiver_account_id: 'ACC-CBE-0843',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 605000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'IMPS',
        timestamp: new Date(loop2BaseTime + 6 * 3600 * 1000).toISOString(),
        device_id: accounts[841].registered_device_id,
        location: 'Sulur Industrial Belt',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0843',
        receiver_account_id: 'ACC-CBE-0840',
        receiver_type: 'account',
        merchant_id: '',
        beneficiary_id: '',
        amount: 598000,
        transaction_type: 'INVOICE_SETTLEMENT',
        channel: 'NEFT',
        timestamp: new Date(loop2BaseTime + 9 * 3600 * 1000).toISOString(),
        device_id: accounts[842].registered_device_id,
        location: 'Annur Textile Park',
        status: 'COMPLETED',
      },
      true
    ),
  ];

  // ============================================================================
  // LEGITIMATE NEGATIVE CONTROL: Multi-week normal trade cycle (ACC-CBE-0870 -> 0871 -> 0872 -> 0870)
  // Spaced 18 days apart with different commercial values — must NOT be flagged as rapid circular fraud
  // ============================================================================
  const legitBaseTime = Date.UTC(2026, 8, 5, 11, 0, 0);
  addPlantedTx(
    {
      sender_account_id: 'ACC-CBE-0870',
      receiver_account_id: 'ACC-CBE-0871',
      receiver_type: 'account',
      merchant_id: '',
      beneficiary_id: '',
      amount: 145000,
      transaction_type: 'INVOICE_SETTLEMENT',
      channel: 'NEFT',
      timestamp: new Date(legitBaseTime).toISOString(),
      device_id: accounts[869].registered_device_id,
      location: 'Pollachi Market Road',
      status: 'COMPLETED',
    },
    false,
    true
  );
  addPlantedTx(
    {
      sender_account_id: 'ACC-CBE-0871',
      receiver_account_id: 'ACC-CBE-0872',
      receiver_type: 'account',
      merchant_id: '',
      beneficiary_id: '',
      amount: 82000,
      transaction_type: 'INVOICE_SETTLEMENT',
      channel: 'NEFT',
      timestamp: new Date(legitBaseTime + 18 * 24 * 3600 * 1000).toISOString(),
      device_id: accounts[870].registered_device_id,
      location: 'Pollachi Market Road',
      status: 'COMPLETED',
    },
    false,
    true
  );
  addPlantedTx(
    {
      sender_account_id: 'ACC-CBE-0872',
      receiver_account_id: 'ACC-CBE-0870',
      receiver_type: 'account',
      merchant_id: '',
      beneficiary_id: '',
      amount: 64000,
      transaction_type: 'INVOICE_SETTLEMENT',
      channel: 'NEFT',
      timestamp: new Date(legitBaseTime + 37 * 24 * 3600 * 1000).toISOString(),
      device_id: accounts[871].registered_device_id,
      location: 'Pollachi Market Road',
      status: 'COMPLETED',
    },
    false,
    true
  );

  // ============================================================================
  // PLANTED FRAUD SCENARIO 5 & 6: Transaction Splitting / Structuring (< ₹50,000 threshold)
  // Structuring 1: ACC-CBE-0320 -> ACC-CBE-0880 (8 transfers of ₹48,100..₹49,850 within 75 mins)
  // Structuring 2: ACC-CBE-0415 -> ACC-CBE-0912 (7 transfers of ₹47,900..₹49,700 within 60 mins)
  // ============================================================================
  const struct1BaseTime = Date.UTC(2026, 10, 10, 14, 0, 0);
  const struct1TempIdxs: number[] = [];
  for (let s = 0; s < 8; s++) {
    const amt = 48150 + s * 210;
    struct1TempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: 'ACC-CBE-0320',
          receiver_account_id: 'ACC-CBE-0880',
          receiver_type: 'account',
          merchant_id: '',
          beneficiary_id: '',
          amount: amt,
          transaction_type: 'TRANSFER',
          channel: s % 2 === 0 ? 'IMPS' : 'UPI',
          timestamp: new Date(struct1BaseTime + s * 8 * 60 * 1000).toISOString(),
          device_id: accounts[319].registered_device_id,
          location: 'Coimbatore - Gandhipuram',
          status: 'COMPLETED',
        },
        true
      )
    );
  }

  const struct2BaseTime = Date.UTC(2026, 10, 10, 16, 30, 0);
  const struct2TempIdxs: number[] = [];
  for (let s = 0; s < 7; s++) {
    const amt = 47950 + s * 260;
    struct2TempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: 'ACC-CBE-0415',
          receiver_account_id: 'ACC-CBE-0912',
          receiver_type: 'account',
          merchant_id: '',
          beneficiary_id: '',
          amount: amt,
          transaction_type: 'TRANSFER',
          channel: 'IMPS',
          timestamp: new Date(struct2BaseTime + s * 7 * 60 * 1000).toISOString(),
          device_id: accounts[414].registered_device_id,
          location: 'Mettupalayam Main Rd',
          status: 'COMPLETED',
        },
        true
      )
    );
  }

  // ============================================================================
  // PLANTED FRAUD SCENARIO 7 & 8: Suspicious Merchant Activity (MER-CBE-142 & MER-CBE-148)
  // MER-CBE-142 (settlement ACC-CBE-0995): 12 high-value midnight POS/UPI bursts + reversals
  // MER-CBE-148 (settlement ACC-CBE-0998): 10 high-value inflows from mule-linked accounts
  // ============================================================================
  const mer1BaseTime = Date.UTC(2026, 10, 11, 1, 15, 0); // Odd hours 01:15 UTC
  const mer1TempIdxs: number[] = [];
  for (let m = 0; m < 12; m++) {
    const payerNum = 510 + (m % 6);
    const payerId = padId('ACC-CBE-', payerNum, 4);
    const amt = 94000 + m * 4200;
    mer1TempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: payerId,
          receiver_account_id: 'ACC-CBE-0995',
          receiver_type: 'merchant',
          merchant_id: 'MER-CBE-142',
          beneficiary_id: '',
          amount: amt,
          transaction_type: 'MERCHANT_PAYMENT',
          channel: m % 3 === 0 ? 'POS' : 'IMPS',
          timestamp: new Date(mer1BaseTime + m * 11 * 60 * 1000).toISOString(),
          device_id: 'DEV-CBE-095',
          location: 'Coimbatore - RS Puram',
          status: m % 4 === 3 ? 'REVERSED' : 'COMPLETED',
        },
        true
      )
    );
  }

  const mer2BaseTime = Date.UTC(2026, 10, 11, 10, 0, 0);
  const mer2TempIdxs: number[] = [];
  const mer2Payers = ['ACC-CBE-0108', 'ACC-CBE-0216', 'ACC-CBE-0540', 'ACC-CBE-0541', 'ACC-CBE-0542'];
  for (let m = 0; m < 10; m++) {
    const payerId = mer2Payers[m % mer2Payers.length];
    const amt = 112000 + m * 5500;
    mer2TempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: payerId,
          receiver_account_id: 'ACC-CBE-0998',
          receiver_type: 'merchant',
          merchant_id: 'MER-CBE-148',
          beneficiary_id: '',
          amount: amt,
          transaction_type: 'MERCHANT_PAYMENT',
          channel: 'NEFT',
          timestamp: new Date(mer2BaseTime + m * 14 * 60 * 1000).toISOString(),
          device_id: 'DEV-CBE-098',
          location: 'Sulur Industrial Belt',
          status: m % 5 === 4 ? 'REVERSED' : 'COMPLETED',
        },
        true
      )
    );
  }

  // ============================================================================
  // PLANTED FRAUD SCENARIO 9 & 10: Account Takeover (ATO) with Device Change & Rapid Drain
  // ATO 1: ACC-CBE-0045 switches from DEV-CBE-012 (Pollachi) to DEV-CBE-099 (Remote Proxy)
  //        and executes 3 high-value outflows within 18 minutes.
  // ATO 2: ACC-CBE-0640 switches from DEV-CBE-034 to DEV-CBE-099 and drains balance in 22 minutes.
  // ============================================================================
  const ato1BaseTime = Date.UTC(2026, 10, 12, 2, 10, 0);
  const ato1TempIdxs: number[] = [
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0045',
        receiver_account_id: 'ACC-CBE-0945',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-118',
        amount: 185000,
        transaction_type: 'TRANSFER',
        channel: 'Internet banking',
        timestamp: new Date(ato1BaseTime).toISOString(),
        device_id: 'DEV-CBE-099',
        location: 'Remote Proxy / Unverified NCR Hub',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0045',
        receiver_account_id: 'ACC-CBE-0945',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-118',
        amount: 178000,
        transaction_type: 'TRANSFER',
        channel: 'IMPS',
        timestamp: new Date(ato1BaseTime + 7 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-099',
        location: 'Remote Proxy / Unverified NCR Hub',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0045',
        receiver_account_id: 'ACC-CBE-0890',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-119',
        amount: 164000,
        transaction_type: 'TRANSFER',
        channel: 'Internet banking',
        timestamp: new Date(ato1BaseTime + 15 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-099',
        location: 'Remote Proxy / Unverified NCR Hub',
        status: 'COMPLETED',
      },
      true
    ),
  ];

  const ato2BaseTime = Date.UTC(2026, 10, 12, 3, 5, 0);
  const ato2TempIdxs: number[] = [
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0640',
        receiver_account_id: 'ACC-CBE-0890',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-119',
        amount: 142000,
        transaction_type: 'TRANSFER',
        channel: 'Internet banking',
        timestamp: new Date(ato2BaseTime).toISOString(),
        device_id: 'DEV-CBE-099',
        location: 'Remote Proxy / Unverified NCR Hub',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0640',
        receiver_account_id: 'ACC-CBE-0890',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-119',
        amount: 138000,
        transaction_type: 'TRANSFER',
        channel: 'IMPS',
        timestamp: new Date(ato2BaseTime + 9 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-099',
        location: 'Remote Proxy / Unverified NCR Hub',
        status: 'COMPLETED',
      },
      true
    ),
    addPlantedTx(
      {
        sender_account_id: 'ACC-CBE-0640',
        receiver_account_id: 'ACC-CBE-0945',
        receiver_type: 'beneficiary',
        merchant_id: '',
        beneficiary_id: 'BEN-CBE-118',
        amount: 129000,
        transaction_type: 'TRANSFER',
        channel: 'Internet banking',
        timestamp: new Date(ato2BaseTime + 19 * 60 * 1000).toISOString(),
        device_id: 'DEV-CBE-099',
        location: 'Remote Proxy / Unverified NCR Hub',
        status: 'COMPLETED',
      },
      true
    ),
  ];

  // ============================================================================
  // PLANTED FRAUD SCENARIO 11: Shared Device / Multi-Account Identity Cluster (DEV-CBE-098)
  // Accounts ACC-CBE-0560..0565 all share DEV-CBE-098 and execute coordinated transfers
  // ============================================================================
  const sharedDevBaseTime = Date.UTC(2026, 10, 11, 18, 0, 0);
  const sharedDevTempIdxs: number[] = [];
  for (let a = 560; a <= 565; a++) {
    const senderId = padId('ACC-CBE-', a, 4);
    sharedDevTempIdxs.push(
      addPlantedTx(
        {
          sender_account_id: senderId,
          receiver_account_id: 'ACC-CBE-0930',
          receiver_type: 'account',
          merchant_id: '',
          beneficiary_id: '',
          amount: 54000 + (a - 560) * 1800,
          transaction_type: 'TRANSFER',
          channel: 'IMPS',
          timestamp: new Date(sharedDevBaseTime + (a - 560) * 5 * 60 * 1000).toISOString(),
          device_id: 'DEV-CBE-098',
          location: 'Emulator Cluster / Coimbatore North',
          status: 'COMPLETED',
        },
        true
      )
    );
  }

  // ============================================================================
  // Fill remaining transactions up to `totalTxCount` (5,000) with realistic rural & semi-urban
  // normal banking activity across the 90-day period
  // ============================================================================
  const normalChannels: TransactionChannel[] = [
    'UPI', 'UPI', 'UPI', 'UPI', 'IMPS', 'IMPS', 'POS', 'POS', 'NEFT', 'ATM', 'Internet banking',
  ];

  while (rawTransactions.length < totalTxCount) {
    const senderIdx = rng.nextInt(1, 950);
    // Avoid using our planted ATO or structuring accounts for random high-value noise so their baselines remain clean
    const senderAcc = accounts[senderIdx - 1];
    const channel = rng.pick(normalChannels);

    let receiverAccId = '';
    let receiverType: 'account' | 'merchant' | 'beneficiary' = 'account';
    let merchantId = '';
    let beneficiaryId = '';
    let txType: TransactionType = 'TRANSFER';
    let amount = 1200;

    const roll = rng.next();
    if (channel === 'POS' || (channel === 'UPI' && roll < 0.42)) {
      // Merchant payment (avoiding planted suspicious merchants 142 & 148 for normal traffic except occasional small retail)
      const merIdx = rng.nextInt(1, 140);
      const mer = merchants[merIdx - 1];
      merchantId = mer.merchant_id;
      receiverAccId = mer.settlement_account_id;
      receiverType = 'merchant';
      txType = 'MERCHANT_PAYMENT';
      amount = rng.nextInt(180, 14500);
    } else if (channel === 'ATM') {
      receiverAccId = senderAcc.account_id;
      receiverType = 'account';
      txType = 'CASH_WITHDRAWAL';
      amount = rng.nextInt(1, 20) * 500;
    } else if (roll < 0.15) {
      const benIdx = rng.nextInt(1, 115);
      const ben = beneficiaries[benIdx - 1];
      beneficiaryId = ben.beneficiary_id;
      receiverAccId = ben.linked_internal_account_id;
      receiverType = 'beneficiary';
      txType = senderAcc.account_type === 'current' ? 'INVOICE_SETTLEMENT' : 'TRANSFER';
      amount =
        senderAcc.account_type === 'current'
          ? rng.nextInt(12000, 68000)
          : rng.nextInt(800, 18500);
    } else {
      let recIdx = rng.nextInt(1, 950);
      if (recIdx === senderIdx) recIdx = (recIdx % 949) + 1;
      receiverAccId = padId('ACC-CBE-', recIdx, 4);
      receiverType = 'account';
      txType =
        senderAcc.account_type === 'current'
          ? 'INVOICE_SETTLEMENT'
          : senderAcc.account_type === 'salary' && roll > 0.85
          ? 'SALARY_CREDIT'
          : 'TRANSFER';
      amount =
        senderAcc.account_type === 'current'
          ? rng.nextInt(8500, 64000)
          : senderAcc.account_type === 'salary'
          ? rng.nextInt(450, 19500)
          : rng.nextInt(250, 16000);
    }

    const offsetMs = Math.floor(rng.next() * ninetyDaysMs);
    const txDate = new Date(startEpochMs + offsetMs);
    // Keep normal transactions mostly during daytime/evening hours (06:00 - 22:00)
    txDate.setUTCHours(rng.nextInt(6, 21), rng.nextInt(0, 59), rng.nextInt(0, 59));

    const statusRoll = rng.next();
    const status: TransactionStatus =
      statusRoll > 0.985
        ? 'FAILED'
        : statusRoll > 0.975
        ? 'PENDING'
        : 'COMPLETED';

    addPlantedTx(
      {
        sender_account_id: senderAcc.account_id,
        receiver_account_id: receiverAccId,
        receiver_type: receiverType,
        merchant_id: merchantId,
        beneficiary_id: beneficiaryId,
        amount,
        transaction_type: txType,
        channel,
        timestamp: txDate.toISOString(),
        device_id: senderAcc.registered_device_id,
        location: senderAcc.city,
        status,
      },
      false
    );
  }

  // Sort chronologically by timestamp and assign deterministic transaction_id TXN-CBE-00001..05000
  const indexedRaw = rawTransactions.map((tx, originalIdx) => ({ tx, originalIdx }));
  indexedRaw.sort((a, b) => a.tx.timestamp.localeCompare(b.tx.timestamp));

  const originalToFinalTxId = new Map<number, string>();
  const transactions: BankTransactionRecord[] = indexedRaw.map((entry, sortedIdx) => {
    const txId = padId('TXN-CBE-', sortedIdx + 1, 5);
    originalToFinalTxId.set(entry.originalIdx, txId);
    return {
      transaction_id: txId,
      ...entry.tx,
    };
  });

  // Roll up merchant volumes and transaction counts from actual transactions
  const merchantById = new Map<string, MerchantRecord>();
  for (const mer of merchants) {
    merchantById.set(mer.merchant_id, mer);
  }
  for (const tx of transactions) {
    if (tx.merchant_id) {
      const mer = merchantById.get(tx.merchant_id);
      if (mer) {
        mer.transaction_count += 1;
        if (tx.status === 'COMPLETED') {
          mer.total_volume += tx.amount;
        }
      }
    }
  }

  // Map planted scenario temp indexes to final sorted transaction IDs for isolated ground truth
  const mapIdxs = (idxs: number[]): string[] =>
    idxs.map((i) => originalToFinalTxId.get(i) ?? '').filter(Boolean);

  scenarios.push(
    {
      scenario_id: 'GT-MULE-RING-01',
      scenario_type: 'MULE_ACCOUNT_NETWORK',
      title: 'Pollachi Feeder-to-Mule Pass-Through Funnel (ACC-CBE-0108 / ACC-CBE-0109)',
      description:
        '7 savings accounts funnel ₹2.99L into aggregator mule ACC-CBE-0108 within 42 minutes, followed by 98.5% rapid pass-through to ACC-CBE-0109 and external settlement.',
      involved_account_ids: [
        'ACC-CBE-0101', 'ACC-CBE-0102', 'ACC-CBE-0103', 'ACC-CBE-0104',
        'ACC-CBE-0105', 'ACC-CBE-0106', 'ACC-CBE-0107', 'ACC-CBE-0108',
        'ACC-CBE-0109', 'ACC-CBE-0945',
      ],
      involved_transaction_ids: mapIdxs(mule1TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-MULE-RING-02',
      scenario_type: 'MULE_ACCOUNT_NETWORK',
      title: 'Sulur Industrial Mule Aggregation Ring (ACC-CBE-0216 / ACC-CBE-0217)',
      description:
        '6 feeder accounts funnel ₹2.64L into ACC-CBE-0216, which forwards 98% within 48 minutes to ACC-CBE-0217 and drains to external clearing.',
      involved_account_ids: [
        'ACC-CBE-0210', 'ACC-CBE-0211', 'ACC-CBE-0212', 'ACC-CBE-0213',
        'ACC-CBE-0214', 'ACC-CBE-0215', 'ACC-CBE-0216', 'ACC-CBE-0217',
        'ACC-CBE-0890',
      ],
      involved_transaction_ids: mapIdxs(mule2TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-CIRCULAR-LOOP-01',
      scenario_type: 'CIRCULAR_TRANSACTION',
      title: '3-Hop Rapid Round-Trip Circular Loop (ACC-CBE-0812 → 0813 → 0814 → 0812)',
      description:
        'Directed 3-hop cycle rotating ₹4.40L back to origin account ACC-CBE-0812 within 5 hours with 97.9% principal retention.',
      involved_account_ids: ['ACC-CBE-0812', 'ACC-CBE-0813', 'ACC-CBE-0814'],
      involved_transaction_ids: mapIdxs(loop1TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-CIRCULAR-LOOP-02',
      scenario_type: 'CIRCULAR_TRANSACTION',
      title: '4-Hop Rapid Layering Circular Loop (ACC-CBE-0840 → 0841 → 0842 → 0843 → 0840)',
      description:
        'Directed 4-hop cycle rotating ₹6.20L across 4 current accounts within 9 hours with 96.4% principal retention.',
      involved_account_ids: ['ACC-CBE-0840', 'ACC-CBE-0841', 'ACC-CBE-0842', 'ACC-CBE-0843'],
      involved_transaction_ids: mapIdxs(loop2TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-STRUCTURING-01',
      scenario_type: 'TRANSACTION_STRUCTURING',
      title: 'Sub-₹50k Smurfing / Structuring Burst (ACC-CBE-0320 → ACC-CBE-0880)',
      description:
        '8 consecutive transfers between ₹48,150 and ₹49,620 within 56 minutes totalling ₹3.91L to evade the ₹50,000 reporting threshold.',
      involved_account_ids: ['ACC-CBE-0320', 'ACC-CBE-0880'],
      involved_transaction_ids: mapIdxs(struct1TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-STRUCTURING-02',
      scenario_type: 'TRANSACTION_STRUCTURING',
      title: 'Sub-₹50k Threshold Splitting Sequence (ACC-CBE-0415 → ACC-CBE-0912)',
      description:
        '7 consecutive IMPS transfers between ₹47,950 and ₹49,510 within 42 minutes totalling ₹3.41L just below ₹50,000.',
      involved_account_ids: ['ACC-CBE-0415', 'ACC-CBE-0912'],
      involved_transaction_ids: mapIdxs(struct2TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-MERCHANT-SPIKE-01',
      scenario_type: 'SUSPICIOUS_MERCHANT',
      title: 'Midnight Bullion Settlement Surge & Reversal Anomaly (MER-CBE-142)',
      description:
        '12 high-value midnight transactions (₹94k–₹1.40L) into Kovai Gold & Bullion Traders (ACC-CBE-0995) with 25% rapid reversal rate.',
      involved_account_ids: [
        'ACC-CBE-0995', 'ACC-CBE-0510', 'ACC-CBE-0511', 'ACC-CBE-0512',
        'ACC-CBE-0513', 'ACC-CBE-0514', 'ACC-CBE-0515',
      ],
      involved_transaction_ids: mapIdxs(mer1TempIdxs),
      involved_merchant_ids: ['MER-CBE-142'],
    },
    {
      scenario_id: 'GT-MERCHANT-SPIKE-02',
      scenario_type: 'SUSPICIOUS_MERCHANT',
      title: 'Mule-Connected Merchant Volume Spike (MER-CBE-148)',
      description:
        '10 high-value NEFT settlements into Noyyal Agro Machinery Exports (ACC-CBE-0998) originating from flagged mule aggregators.',
      involved_account_ids: [
        'ACC-CBE-0998', 'ACC-CBE-0108', 'ACC-CBE-0216',
        'ACC-CBE-0540', 'ACC-CBE-0541', 'ACC-CBE-0542',
      ],
      involved_transaction_ids: mapIdxs(mer2TempIdxs),
      involved_merchant_ids: ['MER-CBE-148'],
    },
    {
      scenario_id: 'GT-ATO-01',
      scenario_type: 'ACCOUNT_TAKEOVER',
      title: 'Device-Switch & Remote Proxy Balance Drain (ACC-CBE-0045)',
      description:
        'Unrecognized proxy device DEV-CBE-099 replaces registered Pollachi device DEV-CBE-012 and drains ₹5.27L across 3 rapid transfers in 15 minutes.',
      involved_account_ids: ['ACC-CBE-0045', 'ACC-CBE-0945', 'ACC-CBE-0890'],
      involved_transaction_ids: mapIdxs(ato1TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-ATO-02',
      scenario_type: 'ACCOUNT_TAKEOVER',
      title: 'Salary Account Credential Compromise & Rapid Drain (ACC-CBE-0640)',
      description:
        'Foreign device DEV-CBE-099 executes 3 consecutive high-value outflows totalling ₹4.09L within 19 minutes during off-hours.',
      involved_account_ids: ['ACC-CBE-0640', 'ACC-CBE-0890', 'ACC-CBE-0945'],
      involved_transaction_ids: mapIdxs(ato2TempIdxs),
      involved_merchant_ids: [],
    },
    {
      scenario_id: 'GT-SHARED-DEVICE-01',
      scenario_type: 'SHARED_DEVICE_IDENTITY',
      title: 'Emulator Device Shared Across 6 Coordinated Accounts (DEV-CBE-098)',
      description:
        'Single Android device fingerprint DEV-CBE-098 operates 6 distinct customer accounts executing synchronized IMPS outflows to ACC-CBE-0930.',
      involved_account_ids: [
        'ACC-CBE-0560', 'ACC-CBE-0561', 'ACC-CBE-0562', 'ACC-CBE-0563',
        'ACC-CBE-0564', 'ACC-CBE-0565', 'ACC-CBE-0930',
      ],
      involved_transaction_ids: mapIdxs(sharedDevTempIdxs),
      involved_merchant_ids: [],
    }
  );

  const suspiciousTransactionIds = Array.from(suspiciousTxTempIndexes)
    .map((idx) => originalToFinalTxId.get(idx) ?? '')
    .filter(Boolean);

  const legitimateNegativeControlTxIds = Array.from(negativeControlTxTempIndexes)
    .map((idx) => originalToFinalTxId.get(idx) ?? '')
    .filter(Boolean);

  const branch: BankBranchRecord = {
    branch_id: DEMO_BRANCH_ID,
    branch_name: DEMO_BRANCH_NAME,
    ifsc_code: 'CRBK0004102',
    region: 'Kongu Nadu Western Zone',
    district: 'Coimbatore',
    state: 'Tamil Nadu',
    total_accounts: accounts.length,
    total_transactions: transactions.length,
    total_merchants: merchants.length,
    total_devices: devices.length,
    total_beneficiaries: beneficiaries.length,
    synthetic_environment: true,
    dataset_version: DEMO_DATASET_VERSION,
    generated_at: new Date().toISOString(),
  };

  return {
    branch,
    accounts,
    merchants,
    devices,
    beneficiaries,
    transactions,
    evaluationGroundTruth: {
      scenarios,
      suspiciousAccountIds: Array.from(suspiciousAccountIds),
      suspiciousTransactionIds,
      suspiciousMerchantIds: Array.from(suspiciousMerchantIds),
      legitimateNegativeControlTxIds,
      legitimateNegativeControlAccountIds: Array.from(negativeControlAccountIds),
    },
  };
}
