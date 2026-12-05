/**
 * EvidenceOS — Deterministic Synthetic Bank Branch Dataset Generator (v3.0 Fresh 425-Tx Baseline)
 * Generates the simulated "Coimbatore Commercial Bank – RS Puram Branch" environment:
 * - 120 Bank Accounts (68 savings, 24 salary, 20 current, 8 merchant settlement)
 * - 20 Merchants
 * - 24 Synthetic Devices
 * - 20 Beneficiaries
 * - 425 Financial Transactions (configurable 400–20,000) across a 60-day commercial window
 *
 * CRITICAL INTEGRITY RULE:
 * All operational records are emitted with neutral risk_score=0, is_suspicious=false, flag_reasons=[].
 * Ground-truth scenario labels are returned in a separate `evaluationGroundTruth` object that is
 * NEVER passed to the Fraud Detection Engine.
 * All records are synthetic demonstration data and do not represent real banking customers.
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
export const DEMO_BRANCH_NAME = 'Coimbatore Commercial Bank – RS Puram Branch';
export const DEMO_DATASET_VERSION = 'v3.0-CBE-FRESH-425';
export const DEFAULT_DATASET_SEED = 20261204;
export const DEFAULT_TRANSACTION_COUNT = 425;

export const LEGIT_NEGATIVE_CONTROL_ACCOUNTS = [
  'ACC-CBE-0109',
  'ACC-CBE-0110',
  'ACC-CBE-0111',
] as const;

export const SHARED_EMULATOR_DEVICE_ID = 'DEV-CBE-023';
export const FOREIGN_PROXY_DEVICE_ID = 'DEV-CBE-024';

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
  'Aravind', 'Bhuvaneswari', 'Chandrasekar', 'Dharani', 'Elangovan', 'Gowtham', 'Hemalatha',
  'Ilango', 'Jeyanthi', 'Kalaiselvan', 'Logeswari', 'Manikandan', 'Nithya', 'Oviya',
  'Palanisamy', 'Raghuram', 'Sandhya', 'Tamilselvan', 'Udhayakumar', 'Vidya', 'Yuvraj',
  'Subramanian', 'Keerthana', 'Pradeep', 'Aishwarya', 'Kandasamy', 'Malathi', 'Natarajan',
  'Preethi', 'Sivakumar', 'Thenmozhi', 'Venkatesh', 'Madhavan', 'Chitra', 'Ganesan',
  'Indira', 'Jayakumar', 'Karpagam', 'Mahendran', 'Parvathi',
] as const;

const LAST_NAMES = [
  'Balasubramanian', 'Krishnamoorthy', 'Nallusamy', 'Ramasamy', 'Soundararajan',
  'Velusamy', 'Chinnasamy', 'Perumal', 'Arumugam', 'Marimuthu', 'Thirumalai',
  'Sengottaiyan', 'Kuppusamy', 'Gopalakrishnan', 'Venkatachalam', 'Somasundaram',
  'Ponnusamy', 'Nachimuthu', 'Chelladurai', 'Rajendran',
] as const;

const OCCUPATIONS_SAVINGS = [
  'Coconut Grove Farmer', 'Handloom Weaver', 'Dairy Co-op Member', 'Retail Kirana Owner',
  'Tailoring Workshop', 'Auto-Rickshaw Fleet Owner', 'Retired State Teacher', 'Postgraduate Student',
  'Independent Accountant', 'Pharmacy Assistant', 'Poultry Farm Operator', 'Home Bakery Proprietor',
] as const;

const OCCUPATIONS_SALARY = [
  'Senior Software Engineer', 'Spinning Mill Floor Supervisor', 'Staff Nurse – KMCH',
  'Polytechnic Assistant Professor', 'Precision Foundry Engineer', 'Regional Sales Executive',
  'Hospital Lab Technologist', 'EV Component Quality Lead', 'Logistics Coordinator',
] as const;

const CURRENT_BUSINESS_NAMES = [
  'RS Puram Cotton Yarn Traders',
  'Noyyal Precision Pumps Pvt Ltd',
  'Marudhamalai Agro Exports',
  'Siruvani Cold Chain Logistics',
  'Kongu Foundry & Castings',
  'Velliangiri Solar EPC Solutions',
  'Peelamedu CNC Automations',
  'Pollachi Coir & Fibre Mills',
  'Avinashi Knitwear Sourcing',
  'Mettupalayam Spice Auctions',
  'Erode Turmeric Processing Co.',
  'Singanallur Steel Fabricators',
  'Ganapathy Electrical Motors',
  'Saravanampatti Medical Depot',
  'Udumalpet Wind Energy Spares',
  'Sulur Packaging Industries',
  'Coimbatore Cotton Growers Co-op',
  'Pollachi Spinning Mills',
  'Tiruppur Export Apparel House',
  'Kovai Industrial Bearings Ltd',
] as const;

const MERCHANT_DIRECTORY: ReadonlyArray<{
  name: string;
  category: string;
  city: string;
  settlementIndex: number;
}> = [
  { name: 'Annapoorna Veg Kitchen – RS Puram', category: 'Restaurant & Dining', city: 'Coimbatore', settlementIndex: 0 },
  { name: 'Kovai Pazhamudir Nilayam', category: 'Fresh Groceries', city: 'Coimbatore', settlementIndex: 0 },
  { name: 'Ganga Medical & Diagnostics', category: 'Healthcare & Pharmacy', city: 'Peelamedu', settlementIndex: 1 },
  { name: 'Sri Murugan Silk Emporium', category: 'Textiles & Apparel', city: 'Coimbatore', settlementIndex: 1 },
  { name: 'Brookefields Mobility Hub', category: 'Fuel & EV Charging', city: 'Coimbatore', settlementIndex: 2 },
  { name: 'Pollachi Agro Seeds & Fertilisers', category: 'Agricultural Supplies', city: 'Pollachi', settlementIndex: 2 },
  { name: 'Peelamedu Tech & Peripherals', category: 'Electronics & IT', city: 'Peelamedu', settlementIndex: 3 },
  { name: 'Tiruppur Cotton Garment Mart', category: 'Wholesale Apparel', city: 'Tiruppur', settlementIndex: 3 },
  { name: 'Mettupalayam Spice Bazaar', category: 'Wholesale Produce', city: 'Mettupalayam', settlementIndex: 4 },
  { name: 'Avinashi Hardware & Tools', category: 'Industrial Hardware', city: 'Avinashi', settlementIndex: 4 },
  { name: 'Saravanampatti Supermart', category: 'Supermarket', city: 'Saravanampatti', settlementIndex: 5 },
  { name: 'Ganapathy Pump Spares Depot', category: 'Machinery Parts', city: 'Ganapathy', settlementIndex: 5 },
  { name: 'Singanallur Dairy & Sweets', category: 'Food & Bakery', city: 'Singanallur', settlementIndex: 0 },
  { name: 'Race Course Opticals & Care', category: 'Healthcare & Opticals', city: 'Coimbatore', settlementIndex: 1 },
  { name: 'Sulur Highway Diesel Point', category: 'Fuel Station', city: 'Sulur', settlementIndex: 2 },
  { name: 'Erode Handloom Co-op Outlet', category: 'Textiles & Handloom', city: 'Erode', settlementIndex: 3 },
  { name: 'Kovai Books & Academic Press', category: 'Education & Stationery', city: 'Coimbatore', settlementIndex: 4 },
  { name: 'Nilgiri Tea & Coffee Roasters', category: 'Specialty Food Retail', city: 'Coonoor', settlementIndex: 5 },
  { name: 'Kongu Bullion & Gold Exports', category: 'Bullion & High-Value Goods', city: 'Coimbatore', settlementIndex: 6 },
  { name: 'Nilgiri Heavy Machinery & Spares', category: 'Industrial Equipment', city: 'Coimbatore', settlementIndex: 7 },
];

const CITIES = [
  'Coimbatore',
  'Peelamedu',
  'RS Puram',
  'Pollachi',
  'Tiruppur',
  'Mettupalayam',
  'Avinashi',
  'Saravanampatti',
  'Sulur',
  'Erode',
] as const;

const EXTERNAL_BANKS = [
  { name: 'State Bank of India', ifscPrefix: 'SBIN0' },
  { name: 'HDFC Bank', ifscPrefix: 'HDFC0' },
  { name: 'ICICI Bank', ifscPrefix: 'ICIC0' },
  { name: 'Indian Bank', ifscPrefix: 'IDIB0' },
  { name: 'Canara Bank', ifscPrefix: 'CNRB0' },
  { name: 'Karur Vysya Bank', ifscPrefix: 'KVBL0' },
  { name: 'Axis Bank', ifscPrefix: 'UTIB0' },
] as const;

const DEVICE_SPECS: ReadonlyArray<{ type: DeviceRecord['device_type']; os: string }> = [
  { type: 'Android Mobile', os: 'Android 14' },
  { type: 'Android Mobile', os: 'Android 15' },
  { type: 'iOS Mobile', os: 'iOS 18.1' },
  { type: 'Web Browser', os: 'Chrome 130 / Windows 11' },
  { type: 'POS Terminal', os: 'Verifone Embedded 5.2' },
  { type: 'ATM Terminal', os: 'NCR APTRA 8.4' },
];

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
  return `${prefix}-${String(num).padStart(width, '0')}`;
}

export function generateSyntheticBankDataset(
  seed: number = DEFAULT_DATASET_SEED,
  targetTransactionCount: number = DEFAULT_TRANSACTION_COUNT
): GeneratedBranchDataset {
  const rng = new Mulberry32PRNG(seed);
  const txTarget = Math.max(400, Math.min(20000, Math.floor(targetTransactionCount)));

  // 60-day realistic commercial banking window: Oct 5, 2026 to Dec 4, 2026
  const WINDOW_START_MS = Date.UTC(2026, 9, 5, 4, 0, 0);
  const DAY_MS = 24 * 3600 * 1000;
  const HOUR_MS = 3600 * 1000;
  const MIN_MS = 60 * 1000;

  const isoAt = (dayOffset: number, hourUtc: number, minute: number, second = 0): string =>
    new Date(
      WINDOW_START_MS + dayOffset * DAY_MS + hourUtc * HOUR_MS + minute * MIN_MS + second * 1000
    ).toISOString();

  // ============================================================================
  // 1. GENERATE 24 SYNTHETIC DEVICES (DEV-CBE-001..024)
  // ============================================================================
  const devices: DeviceRecord[] = [];
  for (let i = 1; i <= 24; i++) {
    const devId = padId('DEV-CBE', i, 3);
    if (devId === SHARED_EMULATOR_DEVICE_ID) {
      devices.push({
        device_id: devId,
        branch_id: DEMO_BRANCH_ID,
        device_fingerprint: 'FP-EMU-X904-SHRD',
        device_type: 'Android Mobile',
        os_version: 'Android 13 (Emulator)',
        ip_subnet: '103.88.142.0/24',
        primary_location: 'Tiruppur Shared Hub, TN',
        linked_account_count: 6,
        linked_account_ids: [],
        risk_score: 0,
      });
    } else if (devId === FOREIGN_PROXY_DEVICE_ID) {
      devices.push({
        device_id: devId,
        branch_id: DEMO_BRANCH_ID,
        device_fingerprint: 'FP-PRX-FRA-7712',
        device_type: 'Web Browser',
        os_version: 'Linux Headless / Proxy',
        ip_subnet: '185.220.101.0/24',
        primary_location: 'Frankfurt Exit Proxy (Foreign)',
        linked_account_count: 0,
        linked_account_ids: [],
        risk_score: 0,
      });
    } else {
      const spec = DEVICE_SPECS[(i - 1) % DEVICE_SPECS.length];
      const city = CITIES[(i - 1) % CITIES.length];
      devices.push({
        device_id: devId,
        branch_id: DEMO_BRANCH_ID,
        device_fingerprint: `FP-CBE-${String(seed % 1000).padStart(3, '0')}-${String(i * 19 + 7).padStart(4, '0')}`,
        device_type: spec.type,
        os_version: spec.os,
        ip_subnet: `103.42.${10 + i}.0/24`,
        primary_location: `${city}, Tamil Nadu`,
        linked_account_count: 0,
        linked_account_ids: [],
        risk_score: 0,
      });
    }
  }

  // ============================================================================
  // 2. GENERATE 120 SYNTHETIC BANK ACCOUNTS (ACC-CBE-0001..0120)
  //    - 0001..0068 (68) savings
  //    - 0069..0092 (24) salary
  //    - 0093..0112 (20) current
  //    - 0113..0120 (8)  merchant_settlement
  // ============================================================================
  const accounts: BankAccountRecord[] = [];
  const sharedDeviceRingAccountIds = new Set([
    'ACC-CBE-0041',
    'ACC-CBE-0042',
    'ACC-CBE-0043',
    'ACC-CBE-0044',
    'ACC-CBE-0045',
    'ACC-CBE-0046',
  ]);

  const merchantSettlementNames = [
    'Annapoorna & Kovai Retail Settlement A/c',
    'Ganga Healthcare & Silk Settlement A/c',
    'Brookefields & Pollachi Agro Settlement A/c',
    'Peelamedu Tech & Tiruppur Mart Settlement A/c',
    'Mettupalayam Spice & Hardware Settlement A/c',
    'Saravanampatti & Nilgiri Retail Settlement A/c',
    'Kongu Bullion & Gold Exports Settlement A/c',
    'Nilgiri Heavy Machinery Settlement A/c',
  ];

  for (let i = 1; i <= 120; i++) {
    const accId = padId('ACC-CBE', i, 4);
    let accountType: AccountType = 'savings';
    let customerName = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    let occupation: string = rng.pick(OCCUPATIONS_SAVINGS);
    let balance = rng.nextInt(18000, 265000);
    let avgMonthlyBalance = Math.round(balance * (0.78 + rng.next() * 0.35));

    if (i >= 69 && i <= 92) {
      accountType = 'salary';
      occupation = rng.pick(OCCUPATIONS_SALARY);
      balance = rng.nextInt(42000, 340000);
      avgMonthlyBalance = Math.round(balance * (0.82 + rng.next() * 0.25));
    } else if (i >= 93 && i <= 112) {
      accountType = 'current';
      const bizIdx = i - 93;
      customerName = CURRENT_BUSINESS_NAMES[bizIdx] ?? `Kovai Enterprise ${bizIdx + 1}`;
      occupation = 'SME Commercial Current Account';
      balance = rng.nextInt(450000, 2650000);
      avgMonthlyBalance = Math.round(balance * (0.85 + rng.next() * 0.22));
    } else if (i >= 113) {
      accountType = 'merchant_settlement';
      const mIdx = i - 113;
      customerName = merchantSettlementNames[mIdx] ?? `Merchant Settlement Account ${mIdx + 1}`;
      occupation = 'Merchant Settlement Pool';
      balance = rng.nextInt(620000, 3400000);
      avgMonthlyBalance = Math.round(balance * 0.9);
    }

    // Specific realistic balances for ATO victim account so balance drain is realistic
    if (accId === 'ACC-CBE-0007') {
      balance = 415000;
      avgMonthlyBalance = 390000;
      occupation = 'Retired Engineering Superintendent';
    }

    // Assign registered device (shared emulator for the 6 coordinated identity accounts; normal devices 001..022 otherwise)
    const registeredDeviceId = sharedDeviceRingAccountIds.has(accId)
      ? SHARED_EMULATOR_DEVICE_ID
      : padId('DEV-CBE', ((i - 1) % 22) + 1, 3);

    const kycRoll = rng.next();
    const kycStatus: KycStatus =
      kycRoll > 0.09 ? 'VERIFIED' : kycRoll > 0.03 ? 'PENDING_REKYC' : 'ENHANCED_DUE_DILIGENCE';

    const openYear = rng.nextInt(2019, 2025);
    const openMonth = String(rng.nextInt(1, 12)).padStart(2, '0');
    const openDay = String(rng.nextInt(1, 28)).padStart(2, '0');
    const city = CITIES[(i + rng.nextInt(0, 3)) % CITIES.length];

    accounts.push({
      account_id: accId,
      customer_name: customerName,
      account_type: accountType,
      branch_id: DEMO_BRANCH_ID,
      opening_date: `${openYear}-${openMonth}-${openDay}`,
      current_balance: balance,
      average_monthly_balance: avgMonthlyBalance,
      kyc_status: kycStatus,
      occupation_or_business: occupation,
      city,
      state: 'Tamil Nadu',
      registered_device_id: registeredDeviceId,
      risk_score: 0,
      risk_level: 'Low',
      status: 'ACTIVE',
    });
  }

  // Link accounts to their registered devices
  const deviceMap = new Map(devices.map((d) => [d.device_id, d]));
  const accountMap = new Map(accounts.map((a) => [a.account_id, a]));
  for (const acc of accounts) {
    const dev = deviceMap.get(acc.registered_device_id);
    if (dev) {
      dev.linked_account_ids.push(acc.account_id);
      dev.linked_account_count = dev.linked_account_ids.length;
    }
  }

  // ============================================================================
  // 3. GENERATE 20 MERCHANTS (MER-CBE-001..020)
  // ============================================================================
  const merchants: MerchantRecord[] = MERCHANT_DIRECTORY.map((item, idx) => ({
    merchant_id: padId('MER-CBE', idx + 1, 3),
    branch_id: DEMO_BRANCH_ID,
    merchant_name: item.name,
    category: item.category,
    settlement_account_id: padId('ACC-CBE', 113 + item.settlementIndex, 4),
    city: item.city,
    risk_score: 0,
    risk_level: 'Low',
    total_volume: 0,
    transaction_count: 0,
    reversal_rate: 0,
    high_risk_payer_count: 0,
  }));

  // ============================================================================
  // 4. GENERATE 20 BENEFICIARIES (BEN-CBE-001..020)
  // ============================================================================
  const beneficiaries: BeneficiaryRecord[] = [];
  for (let i = 1; i <= 20; i++) {
    const bank = EXTERNAL_BANKS[(i - 1) % EXTERNAL_BANKS.length];
    beneficiaries.push({
      beneficiary_id: padId('BEN-CBE', i, 3),
      branch_id: DEMO_BRANCH_ID,
      beneficiary_name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)} (Ext)`,
      bank_name: bank.name,
      ifsc_prefix: bank.ifscPrefix,
      city: CITIES[(i + 2) % CITIES.length],
      linked_internal_account_id: padId('ACC-CBE', ((i - 1) % 68) + 1, 4),
      risk_score: 0,
      linked_account_count: rng.nextInt(1, 4),
    });
  }

  // ============================================================================
  // 5. TRANSACTION BUILDER (Strictly Neutral Operational Records)
  // ============================================================================
  const transactions: BankTransactionRecord[] = [];
  let txSeq = 1;

  const pushTx = (params: {
    senderId: string;
    receiverId: string;
    amount: number;
    channel: TransactionChannel;
    timestamp: string;
    transactionType?: TransactionType;
    receiverType?: 'account' | 'merchant' | 'beneficiary';
    merchantId?: string;
    beneficiaryId?: string;
    deviceId?: string;
    location?: string;
    status?: TransactionStatus;
  }): string => {
    const txId = padId('TXN-CBE', txSeq++, 5);
    const sender = accountMap.get(params.senderId);
    const balBefore = Math.max(
      params.amount + rng.nextInt(6000, 48000),
      sender?.current_balance ?? 120000
    );
    const balAfter = Math.max(1500, balBefore - params.amount);

    transactions.push({
      transaction_id: txId,
      branch_id: DEMO_BRANCH_ID,
      sender_account_id: params.senderId,
      receiver_account_id: params.receiverId,
      receiver_type: params.receiverType ?? (params.merchantId ? 'merchant' : 'account'),
      merchant_id: params.merchantId ?? '',
      beneficiary_id: params.beneficiaryId ?? '',
      amount: Math.round(params.amount),
      currency: 'INR',
      transaction_type:
        params.transactionType ?? (params.merchantId ? 'MERCHANT_PAYMENT' : 'TRANSFER'),
      channel: params.channel,
      timestamp: params.timestamp,
      device_id: params.deviceId ?? sender?.registered_device_id ?? 'DEV-CBE-001',
      location: params.location ?? `${sender?.city ?? 'Coimbatore'}, Tamil Nadu`,
      status: params.status ?? 'COMPLETED',
      balance_before: Math.round(balBefore),
      balance_after: Math.round(balAfter),
      risk_score: 0,
      is_suspicious: false,
      flag_reasons: [],
    });
    return txId;
  };

  // ============================================================================
  // 6. PLANT 8 DISTINCT FRAUD SCENARIOS + 1 LEGITIMATE NEGATIVE CONTROL
  //    Ground-truth metadata is kept strictly separate in `evaluationGroundTruth`.
  // ============================================================================
  const scenarios: GroundTruthScenario[] = [];
  const gtSuspiciousTxIds: string[] = [];
  const gtSuspiciousAccIds = new Set<string>();
  const gtSuspiciousMerchantIds = new Set<string>();

  const registerScenario = (sc: GroundTruthScenario) => {
    scenarios.push(sc);
    for (const txId of sc.involved_transaction_ids) gtSuspiciousTxIds.push(txId);
    for (const accId of sc.involved_account_ids) gtSuspiciousAccIds.add(accId);
    for (const mId of sc.involved_merchant_ids) gtSuspiciousMerchantIds.add(mId);
  };

  // SCENARIO 1: Mule Aggregation & 2-Tier Pass-Through Ring (Day 42)
  // 6 feeder accounts -> ACC-CBE-0020 (Mule Hub) -> ACC-CBE-0021 (Tier-2 Relay) -> ACC-CBE-0098 (Exit Current)
  {
    const feeders = [
      'ACC-CBE-0011',
      'ACC-CBE-0012',
      'ACC-CBE-0013',
      'ACC-CBE-0014',
      'ACC-CBE-0015',
      'ACC-CBE-0016',
    ];
    const muleHub = 'ACC-CBE-0020';
    const tier2Relay = 'ACC-CBE-0021';
    const exitCurrent = 'ACC-CBE-0098';
    const sTxIds: string[] = [];
    let inflowTotal = 0;

    feeders.forEach((fId, idx) => {
      const amt = 34500 + idx * 1300;
      inflowTotal += amt;
      sTxIds.push(
        pushTx({
          senderId: fId,
          receiverId: muleHub,
          amount: amt,
          channel: idx % 2 === 0 ? 'UPI' : 'IMPS',
          timestamp: isoAt(42, 9, 5 + idx * 7),
        })
      );
    });

    const relayAmt = Math.round(inflowTotal * 0.98);
    sTxIds.push(
      pushTx({
        senderId: muleHub,
        receiverId: tier2Relay,
        amount: relayAmt,
        channel: 'IMPS',
        timestamp: isoAt(42, 9, 54),
      })
    );

    const exitAmt = Math.round(relayAmt * 0.98);
    sTxIds.push(
      pushTx({
        senderId: tier2Relay,
        receiverId: exitCurrent,
        amount: exitAmt,
        channel: 'NEFT',
        timestamp: isoAt(42, 10, 15),
      })
    );

    registerScenario({
      scenario_id: 'SCEN-MULE-01',
      scenario_type: 'MULE_ACCOUNT_NETWORK',
      title: '6-Feeder Mule Aggregation & 2-Tier Pass-Through Ring (ACC-CBE-0020 → 0021 → 0098)',
      description: '6 savings feeders funnel ₹2.26L into mule hub ACC-CBE-0020 within 40 minutes, relayed 98% via ACC-CBE-0021 to exit account ACC-CBE-0098.',
      involved_account_ids: [...feeders, muleHub, tier2Relay, exitCurrent],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 2: Secondary Salary-Account Mule Collector & Rapid IMPS Relay (Day 47)
  // 5 feeders (ACC-CBE-0071..0075) -> ACC-CBE-0078 -> ACC-CBE-0099
  {
    const feeders = [
      'ACC-CBE-0071',
      'ACC-CBE-0072',
      'ACC-CBE-0073',
      'ACC-CBE-0074',
      'ACC-CBE-0075',
    ];
    const muleCollector = 'ACC-CBE-0078';
    const exitAccount = 'ACC-CBE-0099';
    const sTxIds: string[] = [];
    let inflowTotal = 0;

    feeders.forEach((fId, idx) => {
      const amt = 29500 + idx * 1400;
      inflowTotal += amt;
      sTxIds.push(
        pushTx({
          senderId: fId,
          receiverId: muleCollector,
          amount: amt,
          channel: 'UPI',
          timestamp: isoAt(47, 11, 10 + idx * 9),
        })
      );
    });

    sTxIds.push(
      pushTx({
        senderId: muleCollector,
        receiverId: exitAccount,
        amount: Math.round(inflowTotal * 0.972),
        channel: 'IMPS',
        timestamp: isoAt(47, 12, 4),
      })
    );

    registerScenario({
      scenario_id: 'SCEN-MULE-02',
      scenario_type: 'MULE_ACCOUNT_NETWORK',
      title: 'Salary-Account Mule Collector & Rapid IMPS Exit (ACC-CBE-0078 → ACC-CBE-0099)',
      description: '5 salary feeders converge on ACC-CBE-0078 before an immediate 97.2% IMPS sweep into ACC-CBE-0099.',
      involved_account_ids: [...feeders, muleCollector, exitAccount],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 3: 3-Hop Rapid Round-Trip Circular Layering Loop (Day 36)
  // ACC-CBE-0093 -> ACC-CBE-0094 -> ACC-CBE-0095 -> ACC-CBE-0093 within 1.9 hours
  {
    const sTxIds = [
      pushTx({
        senderId: 'ACC-CBE-0093',
        receiverId: 'ACC-CBE-0094',
        amount: 380000,
        channel: 'NEFT',
        transactionType: 'INVOICE_SETTLEMENT',
        timestamp: isoAt(36, 6, 15),
      }),
      pushTx({
        senderId: 'ACC-CBE-0094',
        receiverId: 'ACC-CBE-0095',
        amount: 374000,
        channel: 'IMPS',
        transactionType: 'TRANSFER',
        timestamp: isoAt(36, 7, 10),
      }),
      pushTx({
        senderId: 'ACC-CBE-0095',
        receiverId: 'ACC-CBE-0093',
        amount: 369500,
        channel: 'NEFT',
        transactionType: 'INVOICE_SETTLEMENT',
        timestamp: isoAt(36, 8, 10),
      }),
    ];

    registerScenario({
      scenario_id: 'SCEN-CIRC-01',
      scenario_type: 'CIRCULAR_TRANSACTION',
      title: '3-Hop Rapid Round-Trip Layering Cycle (ACC-CBE-0093 → 0094 → 0095 → 0093)',
      description: '₹3.80L round-tripped through 3 current accounts within 1.9 hours via NEFT/IMPS.',
      involved_account_ids: ['ACC-CBE-0093', 'ACC-CBE-0094', 'ACC-CBE-0095'],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 4: 4-Hop Rapid Commercial Layering Ring (Day 50)
  // ACC-CBE-0101 -> ACC-CBE-0102 -> ACC-CBE-0103 -> ACC-CBE-0104 -> ACC-CBE-0101 within 4.8 hours
  {
    const sTxIds = [
      pushTx({
        senderId: 'ACC-CBE-0101',
        receiverId: 'ACC-CBE-0102',
        amount: 640000,
        channel: 'NEFT',
        transactionType: 'INVOICE_SETTLEMENT',
        timestamp: isoAt(50, 5, 0),
      }),
      pushTx({
        senderId: 'ACC-CBE-0102',
        receiverId: 'ACC-CBE-0103',
        amount: 631000,
        channel: 'NEFT',
        transactionType: 'INVOICE_SETTLEMENT',
        timestamp: isoAt(50, 6, 30),
      }),
      pushTx({
        senderId: 'ACC-CBE-0103',
        receiverId: 'ACC-CBE-0104',
        amount: 624000,
        channel: 'IMPS',
        transactionType: 'TRANSFER',
        timestamp: isoAt(50, 8, 5),
      }),
      pushTx({
        senderId: 'ACC-CBE-0104',
        receiverId: 'ACC-CBE-0101',
        amount: 618000,
        channel: 'NEFT',
        transactionType: 'INVOICE_SETTLEMENT',
        timestamp: isoAt(50, 9, 50),
      }),
    ];

    registerScenario({
      scenario_id: 'SCEN-CIRC-02',
      scenario_type: 'CIRCULAR_TRANSACTION',
      title: '4-Hop Rapid Layering Loop (ACC-CBE-0101 → 0102 → 0103 → 0104 → 0101)',
      description: '₹6.40L rotated across 4 commercial current accounts within 4.8 hours with minor fee decay.',
      involved_account_ids: ['ACC-CBE-0101', 'ACC-CBE-0102', 'ACC-CBE-0103', 'ACC-CBE-0104'],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 5: Sub-₹50,000 Reporting-Threshold Structuring Burst (Day 44)
  // ACC-CBE-0031 -> ACC-CBE-0106 (6 consecutive split transfers ₹47.8k–₹49.7k within 48 minutes)
  {
    const splitAmounts = [47800, 48400, 49100, 48900, 49450, 49700];
    const sTxIds = splitAmounts.map((amt, idx) =>
      pushTx({
        senderId: 'ACC-CBE-0031',
        receiverId: 'ACC-CBE-0106',
        amount: amt,
        channel: idx % 2 === 0 ? 'IMPS' : 'UPI',
        timestamp: isoAt(44, 14, 12 + idx * 8),
      })
    );

    registerScenario({
      scenario_id: 'SCEN-STRUCT-01',
      scenario_type: 'TRANSACTION_STRUCTURING',
      title: 'Sub-₹50,000 Reporting-Threshold Smurfing Burst (ACC-CBE-0031 → ACC-CBE-0106)',
      description: '6 consecutive transfers between ₹47,800 and ₹49,700 executed in 48 minutes to stay under ₹50,000 reporting limit.',
      involved_account_ids: ['ACC-CBE-0031', 'ACC-CBE-0106'],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 6: Midnight Account Takeover & Foreign Proxy Drain (Day 52)
  // ACC-CBE-0007 (home DEV-CBE-007) hijacked via DEV-CBE-024 (Frankfurt Proxy) draining ₹3,45,000 in 18 mins
  {
    const sTxIds = [
      pushTx({
        senderId: 'ACC-CBE-0007',
        receiverId: 'ACC-CBE-0105',
        amount: 125000,
        channel: 'Internet banking',
        deviceId: FOREIGN_PROXY_DEVICE_ID,
        location: 'Frankfurt Exit Proxy (Foreign)',
        timestamp: isoAt(52, 1, 40),
      }),
      pushTx({
        senderId: 'ACC-CBE-0007',
        receiverId: 'ACC-CBE-0105',
        amount: 115000,
        channel: 'IMPS',
        deviceId: FOREIGN_PROXY_DEVICE_ID,
        location: 'Frankfurt Exit Proxy (Foreign)',
        timestamp: isoAt(52, 1, 49),
      }),
      pushTx({
        senderId: 'ACC-CBE-0007',
        receiverId: 'ACC-CBE-0107',
        amount: 105000,
        channel: 'Internet banking',
        deviceId: FOREIGN_PROXY_DEVICE_ID,
        location: 'Frankfurt Exit Proxy (Foreign)',
        timestamp: isoAt(52, 1, 58),
      }),
    ];

    registerScenario({
      scenario_id: 'SCEN-ATO-01',
      scenario_type: 'ACCOUNT_TAKEOVER',
      title: 'Midnight Account Takeover & Foreign Proxy Drain (ACC-CBE-0007 via DEV-CBE-024)',
      description: 'Foreign exit proxy DEV-CBE-024 hijacks ACC-CBE-0007 at 01:40 UTC and drains ₹3.45L across 3 rapid transfers.',
      involved_account_ids: ['ACC-CBE-0007', 'ACC-CBE-0105', 'ACC-CBE-0107'],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 7: Shared-Device Coordinated Identity Ring (Day 49)
  // DEV-CBE-023 operating 6 accounts (ACC-CBE-0041..0046) sending synchronized transfers to ACC-CBE-0108
  {
    const ringAccounts = [
      'ACC-CBE-0041',
      'ACC-CBE-0042',
      'ACC-CBE-0043',
      'ACC-CBE-0044',
      'ACC-CBE-0045',
      'ACC-CBE-0046',
    ];
    const targetAcc = 'ACC-CBE-0108';
    const sTxIds = ringAccounts.map((accId, idx) =>
      pushTx({
        senderId: accId,
        receiverId: targetAcc,
        amount: 51000 + idx * 1000,
        channel: idx % 2 === 0 ? 'UPI' : 'IMPS',
        deviceId: SHARED_EMULATOR_DEVICE_ID,
        location: 'Tiruppur Shared Hub, TN',
        timestamp: isoAt(49, 13, 5 + idx * 6),
      })
    );

    registerScenario({
      scenario_id: 'SCEN-DEVICE-01',
      scenario_type: 'SHARED_DEVICE_IDENTITY',
      title: 'Shared-Device Coordinated Identity Ring (DEV-CBE-023 across 6 Accounts)',
      description: 'Emulator device DEV-CBE-023 operates 6 distinct savings accounts (ACC-CBE-0041..0046) in synchronized outflows to ACC-CBE-0108.',
      involved_account_ids: [...ringAccounts, targetAcc],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [],
    });
  }

  // SCENARIO 8: Collusive High-Ticket Midnight Merchant Surge & Reversal Spike (Day 54)
  // MER-CBE-019 (Kongu Bullion & Gold Exports, settlement ACC-CBE-0119)
  // 9 completed high-ticket midnight POS/UPI payments (>= ₹94k) + 2 reversed payments
  {
    const merchant = merchants.find((m) => m.merchant_id === 'MER-CBE-019')!;
    const payers = [
      'ACC-CBE-0051',
      'ACC-CBE-0052',
      'ACC-CBE-0053',
      'ACC-CBE-0054',
      'ACC-CBE-0055',
      'ACC-CBE-0056',
      'ACC-CBE-0057',
      'ACC-CBE-0058',
      'ACC-CBE-0020', // Cross-links mule hub to collusive bullion merchant
    ];
    const sTxIds: string[] = [];

    payers.forEach((payerId, idx) => {
      sTxIds.push(
        pushTx({
          senderId: payerId,
          receiverId: merchant.settlement_account_id,
          receiverType: 'merchant',
          merchantId: merchant.merchant_id,
          amount: 94000 + idx * 3200,
          channel: idx % 2 === 0 ? 'POS' : 'UPI',
          transactionType: 'MERCHANT_PAYMENT',
          timestamp: isoAt(54, 1 + Math.floor(idx / 4), 10 + (idx % 4) * 12),
          status: 'COMPLETED',
        })
      );
    });

    // 2 anomalous reversals on the same merchant (not counted as suspicious COMPLETED txs by engine, so keep separate from gtSuspiciousTxIds)
    pushTx({
      senderId: 'ACC-CBE-0059',
      receiverId: merchant.settlement_account_id,
      receiverType: 'merchant',
      merchantId: merchant.merchant_id,
      amount: 98500,
      channel: 'POS',
      transactionType: 'MERCHANT_PAYMENT',
      timestamp: isoAt(54, 2, 42),
      status: 'REVERSED',
    });
    pushTx({
      senderId: 'ACC-CBE-0060',
      receiverId: merchant.settlement_account_id,
      receiverType: 'merchant',
      merchantId: merchant.merchant_id,
      amount: 104000,
      channel: 'POS',
      transactionType: 'MERCHANT_PAYMENT',
      timestamp: isoAt(54, 3, 5),
      status: 'REVERSED',
    });

    registerScenario({
      scenario_id: 'SCEN-MERCH-01',
      scenario_type: 'SUSPICIOUS_MERCHANT',
      title: 'Collusive High-Ticket Midnight Merchant Surge (MER-CBE-019 / ACC-CBE-0119)',
      description: 'Kongu Bullion & Gold Exports (MER-CBE-019) settles 9 midnight high-value tickets (>= ₹94k) plus 2 reversals, cross-linked with mule hub ACC-CBE-0020.',
      involved_account_ids: [...payers, merchant.settlement_account_id],
      involved_transaction_ids: sTxIds,
      involved_merchant_ids: [merchant.merchant_id],
    });
  }

  // NEGATIVE CONTROL: Legitimate 38-Day Recurring Agro-Cotton & Textile Trade Cycle
  // ACC-CBE-0109 -> ACC-CBE-0110 -> ACC-CBE-0111 -> ACC-CBE-0109 spaced 19 days apart (MUST NOT BE FLAGGED)
  const legitimateNegativeControlAccountIds = [...LEGIT_NEGATIVE_CONTROL_ACCOUNTS];
  const legitimateNegativeControlTxIds = [
    pushTx({
      senderId: 'ACC-CBE-0109',
      receiverId: 'ACC-CBE-0110',
      amount: 240000,
      channel: 'NEFT',
      transactionType: 'INVOICE_SETTLEMENT',
      timestamp: isoAt(5, 6, 30),
    }),
    pushTx({
      senderId: 'ACC-CBE-0110',
      receiverId: 'ACC-CBE-0111',
      amount: 228000,
      channel: 'NEFT',
      transactionType: 'INVOICE_SETTLEMENT',
      timestamp: isoAt(24, 7, 15),
    }),
    pushTx({
      senderId: 'ACC-CBE-0111',
      receiverId: 'ACC-CBE-0109',
      amount: 215000,
      channel: 'NEFT',
      transactionType: 'INVOICE_SETTLEMENT',
      timestamp: isoAt(43, 8, 10),
    }),
  ];

  // ============================================================================
  // 7. GENERATE REALISTIC NORMAL BANKING ACTIVITY TO REACH EXACT `txTarget` (425)
  //    Structured to connect ALL 120 accounts and ALL 20 merchants into a rich,
  //    authentic branch graph while guaranteeing ZERO accidental false positives.
  // ============================================================================
  const legitMerchants = merchants.filter((m) => m.merchant_id !== 'MER-CBE-019');
  const payrollEmployers = ['ACC-CBE-0096', 'ACC-CBE-0097', 'ACC-CBE-0100', 'ACC-CBE-0112'];
  const nonCycleCurrents = [
    'ACC-CBE-0096',
    'ACC-CBE-0097',
    'ACC-CBE-0098',
    'ACC-CBE-0099',
    'ACC-CBE-0100',
    'ACC-CBE-0105',
    'ACC-CBE-0106',
    'ACC-CBE-0107',
    'ACC-CBE-0108',
    'ACC-CBE-0112',
  ];

  // Track which accounts already have at least one edge so every single branch account appears in the full graph
  const touchedAccounts = new Set<string>();
  for (const t of transactions) {
    touchedAccounts.add(t.sender_account_id);
    touchedAccounts.add(t.receiver_account_id);
  }

  // 7a. Monthly Payroll / Salary Credits (24 salary accounts across 2 payroll cycles = 48 txs)
  for (let monthIdx = 0; monthIdx < 2 && transactions.length < txTarget; monthIdx++) {
    const payDay = monthIdx === 0 ? 4 : 34;
    for (let s = 69; s <= 92 && transactions.length < txTarget; s++) {
      const salAccId = padId('ACC-CBE', s, 4);
      const employerId = payrollEmployers[(s - 69) % payrollEmployers.length];
      // Salary amount ₹24,000–₹42,500 (strictly below ₹45k structuring band and ₹50k cycle threshold)
      const salAmt = 24000 + rng.nextInt(0, 185) * 100;
      pushTx({
        senderId: employerId,
        receiverId: salAccId,
        amount: salAmt,
        channel: 'NEFT',
        transactionType: 'SALARY_CREDIT',
        timestamp: isoAt(payDay + (s % 2), 4 + (s % 6), rng.nextInt(0, 59)),
      });
      touchedAccounts.add(employerId);
      touchedAccounts.add(salAccId);
    }
  }

  // 7b. Ensure every untouched savings/current/settlement account has active normal transactions
  //     connecting into the branch merchant & retail backbone
  for (let i = 1; i <= 120 && transactions.length < txTarget; i++) {
    const acc = accounts[i - 1];
    if (sharedDeviceRingAccountIds.has(acc.account_id)) continue; // keep ring accounts clean outside planted burst
    if (touchedAccounts.has(acc.account_id)) continue;

    const merchant = legitMerchants[i % legitMerchants.length];
    const amt = rng.nextInt(650, 14800);
    pushTx({
      senderId: acc.account_id,
      receiverId: merchant.settlement_account_id,
      receiverType: 'merchant',
      merchantId: merchant.merchant_id,
      amount: amt,
      channel: i % 3 === 0 ? 'POS' : 'UPI',
      transactionType: 'MERCHANT_PAYMENT',
      timestamp: isoAt(rng.nextInt(1, 56), rng.nextInt(4, 15), rng.nextInt(0, 59)),
    });
    touchedAccounts.add(acc.account_id);
    touchedAccounts.add(merchant.settlement_account_id);
  }

  // 7c. Ensure every legitimate merchant (MER-CBE-001..018, 020) has healthy retail activity
  for (let mIdx = 0; mIdx < legitMerchants.length && transactions.length < txTarget; mIdx++) {
    const mer = legitMerchants[mIdx];
    const paymentsForMer = 5;
    for (let k = 0; k < paymentsForMer && transactions.length < txTarget; k++) {
      // Pick retail/salary customer accounts (1..92) excluding shared-device ring accounts
      let custNum = ((mIdx * 5 + k * 7 + rng.nextInt(1, 15)) % 92) + 1;
      if (custNum >= 41 && custNum <= 46) custNum = ((custNum + 10) % 92) + 1;
      const senderId = padId('ACC-CBE', custNum, 4);
      const amt =
        mer.merchant_id === 'MER-CBE-020'
          ? rng.nextInt(18000, 39000)
          : rng.nextInt(450, 19500);
      pushTx({
        senderId,
        receiverId: mer.settlement_account_id,
        receiverType: 'merchant',
        merchantId: mer.merchant_id,
        amount: amt,
        channel: k % 3 === 0 ? 'POS' : 'UPI',
        transactionType: 'MERCHANT_PAYMENT',
        timestamp: isoAt(rng.nextInt(1, 57), rng.nextInt(4, 16), rng.nextInt(0, 59)),
        status: rng.next() > 0.03 ? 'COMPLETED' : 'FAILED',
      });
    }
  }

  // 7d. Normal B2B Commercial Invoice Settlements (strictly DAG order low->high index so zero accidental cycles)
  const b2bTargetCount = Math.min(28, Math.max(0, txTarget - transactions.length));
  for (let b = 0; b < b2bTargetCount && transactions.length < txTarget; b++) {
    const idxA = b % (nonCycleCurrents.length - 1);
    const idxB = Math.min(nonCycleCurrents.length - 1, idxA + 1 + (b % 3));
    if (idxA === idxB) continue;
    const senderId = nonCycleCurrents[idxA];
    const receiverId = nonCycleCurrents[idxB];
    // Spread across different days (day 2..55) so no velocity/mule trigger occurs
    const day = 2 + ((b * 2) % 54);
    const amt = rng.nextInt(54000, 138000);
    pushTx({
      senderId,
      receiverId,
      amount: amt,
      channel: b % 2 === 0 ? 'NEFT' : 'IMPS',
      transactionType: 'INVOICE_SETTLEMENT',
      timestamp: isoAt(day, rng.nextInt(5, 13), rng.nextInt(0, 59)),
    });
  }

  // 7e. Remaining normal retail P2P transfers, beneficiary payouts, and ATM withdrawals up to exact `txTarget`
  let safetyLoop = 0;
  while (transactions.length < txTarget && safetyLoop < txTarget * 4) {
    safetyLoop++;
    const roll = rng.next();

    // Pick a normal sender from savings/salary/current accounts (1..112), excluding shared-device ring accounts
    let senderNum = rng.nextInt(1, 112);
    if (senderNum >= 41 && senderNum <= 46) senderNum = rng.nextInt(1, 40);
    const senderId = padId('ACC-CBE', senderNum, 4);
    const day = rng.nextInt(0, 58);
    const hour = rng.nextInt(4, 16); // Normal daytime IST banking hours (09:30–21:30 IST)
    const minute = rng.nextInt(0, 59);

    if (roll < 0.34) {
      // Merchant payment (retail UPI/POS, ₹350–₹18,500)
      const mer = rng.pick(legitMerchants);
      pushTx({
        senderId,
        receiverId: mer.settlement_account_id,
        receiverType: 'merchant',
        merchantId: mer.merchant_id,
        amount: rng.nextInt(350, 18500),
        channel: roll < 0.24 ? 'UPI' : 'POS',
        transactionType: 'MERCHANT_PAYMENT',
        timestamp: isoAt(day, hour, minute),
        status: rng.next() > 0.025 ? 'COMPLETED' : 'FAILED',
      });
    } else if (roll < 0.72) {
      // P2P retail/family transfer (₹800–₹32,000, safely below structuring & cycle thresholds)
      let recvNum = rng.nextInt(1, 112);
      if (recvNum === senderNum || (recvNum >= 41 && recvNum <= 46)) {
        recvNum = (senderNum % 40) + 1;
        if (recvNum === senderNum) recvNum = (recvNum % 40) + 1;
      }
      // Keep receivers off mule hubs on their attack days to avoid inflating fan-in counts
      const receiverId = padId('ACC-CBE', recvNum, 4);
      if ((receiverId === 'ACC-CBE-0020' && day === 42) || (receiverId === 'ACC-CBE-0078' && day === 47)) {
        continue;
      }
      const ch: TransactionChannel =
        roll < 0.54 ? 'UPI' : roll < 0.65 ? 'IMPS' : 'Internet banking';
      pushTx({
        senderId,
        receiverId,
        amount: rng.nextInt(800, 32000),
        channel: ch,
        transactionType: 'TRANSFER',
        timestamp: isoAt(day, hour, minute),
        status: rng.next() > 0.02 ? 'COMPLETED' : 'PENDING',
      });
    } else if (roll < 0.88) {
      // External beneficiary remittance (NEFT/IMPS, ₹3,500–₹36,000)
      const ben = rng.pick(beneficiaries);
      const internalTransitAcc = padId('ACC-CBE', rng.nextInt(96, 112), 4);
      if (internalTransitAcc === senderId) continue;
      pushTx({
        senderId,
        receiverId: internalTransitAcc,
        receiverType: 'beneficiary',
        beneficiaryId: ben.beneficiary_id,
        amount: rng.nextInt(3500, 36000),
        channel: roll < 0.8 ? 'NEFT' : 'IMPS',
        transactionType: 'TRANSFER',
        timestamp: isoAt(day, hour, minute),
      });
    } else {
      // ATM cash withdrawal (self-account, ₹1,000–₹15,000)
      pushTx({
        senderId,
        receiverId: senderId,
        amount: rng.nextInt(2, 30) * 500,
        channel: 'ATM',
        transactionType: 'CASH_WITHDRAWAL',
        timestamp: isoAt(day, hour, minute),
      });
    }
  }

  // Sort transactions chronologically for realistic bank ledger ordering while keeping stable IDs
  transactions.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const branch: BankBranchRecord = {
    branch_id: DEMO_BRANCH_ID,
    branch_name: DEMO_BRANCH_NAME,
    ifsc_code: 'CCAB0004218',
    region: 'Western Tamil Nadu',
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
      suspiciousAccountIds: Array.from(gtSuspiciousAccIds),
      suspiciousTransactionIds: gtSuspiciousTxIds,
      suspiciousMerchantIds: Array.from(gtSuspiciousMerchantIds),
      legitimateNegativeControlTxIds,
      legitimateNegativeControlAccountIds,
    },
  };
}
