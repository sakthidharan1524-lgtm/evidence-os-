/**
 * Shared TypeScript types, collection metadata, serialization helpers, and
 * connection diagnostics for the EvidenceOS Cloud Firestore service layer.
 */

import { Timestamp } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import { auth } from '../../lib/firebase';
import {
  BankAccountRecord,
  BankBranchRecord,
  BankTransactionRecord,
  BeneficiaryRecord,
  BranchDashboardMetrics,
  DeviceRecord,
  FraudAlertRecord,
  InvestigationCaseRecord,
  InvestigationNoteRecord,
  MerchantRecord,
  SuspiciousClusterRecord,
} from '../../../shared/branchIntelligenceTypes';

export interface SeedingProgressStep {
  phase: string;
  completedBatches: number;
  totalBatches: number;
  percent: number;
  recordsProcessed: number;
}

export type FirestoreBranchCollectionName =
  | 'dataset_metadata'
  | 'branches'
  | 'accounts'
  | 'transactions'
  | 'merchants'
  | 'beneficiaries'
  | 'devices'
  | 'fraud_alerts'
  | 'investigations'
  | 'investigation_notes'
  | 'simulation_runs';

export interface FirestoreCollectionMeta {
  name: FirestoreBranchCollectionName;
  label: string;
  description: string;
  idField: string;
  deletable: boolean;
}

export const FIRESTORE_BRANCH_COLLECTIONS: FirestoreCollectionMeta[] = [
  {
    name: 'dataset_metadata',
    label: 'Dataset Metadata',
    description: 'Dataset version, deterministic seed, and expected record totals.',
    idField: 'dataset_id',
    deletable: true,
  },
  {
    name: 'branches',
    label: 'Branches',
    description: 'Branch identity, IFSC, region, and ledger dimensions.',
    idField: 'branch_id',
    deletable: true,
  },
  {
    name: 'accounts',
    label: 'Bank Accounts',
    description: '120 synthetic savings, salary, current, and merchant settlement accounts.',
    idField: 'account_id',
    deletable: true,
  },
  {
    name: 'transactions',
    label: 'Transactions',
    description: 'Full 425-transaction multi-channel ledger (UPI, IMPS, NEFT, ATM, POS, Internet banking).',
    idField: 'transaction_id',
    deletable: true,
  },
  {
    name: 'merchants',
    label: 'Merchants',
    description: '20 branch merchants with settlement links, volumes, and risk scores.',
    idField: 'merchant_id',
    deletable: true,
  },
  {
    name: 'beneficiaries',
    label: 'Beneficiaries',
    description: '20 external/internal beneficiary entities linked to branch transfers.',
    idField: 'beneficiary_id',
    deletable: true,
  },
  {
    name: 'devices',
    label: 'Devices',
    description: '24 synthetic mobile, browser, POS, and ATM device fingerprints.',
    idField: 'device_id',
    deletable: true,
  },
  {
    name: 'fraud_alerts',
    label: 'Fraud Alerts',
    description: 'Deterministic Categories A–H alerts with risk scores and statuses.',
    idField: 'alert_id',
    deletable: true,
  },
  {
    name: 'investigations',
    label: 'Investigation Cases',
    description: 'Open, escalated, and resolved analyst investigation case records.',
    idField: 'case_id',
    deletable: true,
  },
  {
    name: 'investigation_notes',
    label: 'Investigation Notes',
    description: 'Non-editable analyst investigation notes (owner-deletable on full dataset reset).',
    idField: 'note_id',
    deletable: true,
  },
  {
    name: 'simulation_runs',
    label: 'Simulation Runs',
    description: 'Isolated Fraud Simulation Lab scenario logs.',
    idField: 'run_id',
    deletable: true,
  },
];

export type FirestoreJsonRecord = Record<string, unknown>;

export interface FirestoreDocRecord {
  id: string;
  collection: FirestoreBranchCollectionName;
  data: FirestoreJsonRecord;
}

export type AuditSectionName =
  | 'Branch Identity'
  | 'Collection Counts'
  | 'Dashboard KPIs'
  | 'Alert Severities'
  | 'Account Types'
  | 'Channel Breakdown'
  | 'Risk Distribution'
  | 'Volume Timeline'
  | 'Alerts Parity'
  | 'Accounts Parity'
  | 'Merchants Parity'
  | 'Cases Parity';

export interface VerificationCheckItem {
  id: string;
  section: AuditSectionName;
  label: string;
  dashboardValue: string;
  firestoreValue: string;
  delta: string;
  status: 'MATCH' | 'MISMATCH' | 'MISSING_IN_FIREBASE';
  detail: string;
}

export interface CollectionParitySummary {
  collection: FirestoreBranchCollectionName;
  label: string;
  firestoreCount: number;
  dashboardCount: number;
  match: boolean;
}

export interface FirebaseVerificationReport {
  auditedAt: string;
  durationMs: number;
  projectId: string;
  databaseId: string;
  ownerUid: string;
  ownerEmail: string;
  firestoreTotalDocuments: number;
  firestoreIsEmpty: boolean;
  collectionSummaries: CollectionParitySummary[];
  checks: VerificationCheckItem[];
  summary: {
    totalChecks: number;
    passedChecks: number;
    mismatchedChecks: number;
    missingChecks: number;
    passRatePct: number;
    overallStatus: 'VERIFIED' | 'DISCREPANCY_FOUND' | 'FIREBASE_EMPTY';
  };
  rawCollections: Record<FirestoreBranchCollectionName, FirestoreDocRecord[]>;
}

/**
 * Shape returned by GET /api/v1/branch/firestore-payload.
 */
export interface BranchFirestorePayload {
  branch: BankBranchRecord;
  version: string;
  seed: number;
  accounts: BankAccountRecord[];
  merchants: MerchantRecord[];
  devices: DeviceRecord[];
  beneficiaries: BeneficiaryRecord[];
  alerts: FraudAlertRecord[];
  cases: InvestigationCaseRecord[];
  investigation_notes?: InvestigationNoteRecord[];
  transactions?: BankTransactionRecord[];
  transactionsSampleForClientBatch?: BankTransactionRecord[];
  totalTransactionsCount?: number;
}

/**
 * Typed shape returned by POST /api/v1/branch/seed.
 */
export interface BranchSeedOverviewResponse {
  alreadyExisted?: boolean;
  message?: string;
  metrics: BranchDashboardMetrics;
  clusters?: SuspiciousClusterRecord[];
  alerts?: FraudAlertRecord[];
  cases?: InvestigationCaseRecord[];
  metadata?: {
    version: string;
    seed: number;
    lastSeededAt: string;
    lastDetectionRunAt: string;
    processingTimeMs: number;
    firestoreSynced: boolean;
    firestoreCollectionCounts: Record<string, number>;
  } | null;
}

/**
 * Recursively converts Firestore Timestamp instances into ISO strings so
 * documents can be rendered, serialized, and compared safely in React UI.
 */
export function serializeFirestoreValue(val: unknown): unknown {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val !== null &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return String(val);
    }
  }
  if (Array.isArray(val)) {
    return val.map(serializeFirestoreValue);
  }
  if (val !== null && typeof val === 'object') {
    const out: FirestoreJsonRecord = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

export function serializeFirestoreDocument(raw: Record<string, unknown>): FirestoreJsonRecord {
  return serializeFirestoreValue(raw) as FirestoreJsonRecord;
}

export function getFirebaseConnectionSummary() {
  const currentUser = auth.currentUser;
  return {
    projectId: firebaseConfig.projectId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    isAuthenticated: Boolean(currentUser),
    userEmail: currentUser?.email ?? null,
    emailVerified: Boolean(currentUser?.emailVerified),
    uid: currentUser?.uid ?? null,
  };
}
