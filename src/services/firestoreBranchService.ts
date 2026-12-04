/**
 * EvidenceOS — Client-Side Cloud Firestore Sync, Dataset Explorer & Verification Audit Service
 * Reads and persists the synthetic Coimbatore Rural Bank – Demo Branch dataset across
 * Cloud Firestore collections (`branches`, `accounts`, `transactions`, `merchants`,
 * `beneficiaries`, `devices`, `fraud_alerts`, `investigations`, `investigation_notes`,
 * `simulation_runs`, `dataset_metadata`) and verifies every dashboard metric against live Firestore docs.
 */

import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BranchDashboardMetrics,
  FraudAlertRecord,
  InvestigationCaseRecord,
  MerchantRecord,
  RiskLevel,
  SimulationRunResult,
  TransactionChannel,
} from '../../shared/branchIntelligenceTypes';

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

export const FIRESTORE_BRANCH_COLLECTIONS: Array<{
  name: FirestoreBranchCollectionName;
  label: string;
  description: string;
  idField: string;
  deletable: boolean;
}> = [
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
    description: '1,000 synthetic savings, salary, current, and settlement accounts.',
    idField: 'account_id',
    deletable: true,
  },
  {
    name: 'transactions',
    label: 'Transactions',
    description: 'Full multi-channel ledger (UPI, IMPS, NEFT, ATM, POS, Internet banking).',
    idField: 'transaction_id',
    deletable: true,
  },
  {
    name: 'merchants',
    label: 'Merchants',
    description: '150 branch merchants with settlement links, volumes, and risk scores.',
    idField: 'merchant_id',
    deletable: true,
  },
  {
    name: 'beneficiaries',
    label: 'Beneficiaries',
    description: '120 external/internal beneficiary entities linked to branch transfers.',
    idField: 'beneficiary_id',
    deletable: true,
  },
  {
    name: 'devices',
    label: 'Devices',
    description: '100 synthetic mobile, browser, POS, and ATM device fingerprints.',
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
    description: 'Append-only analyst investigation notes (immutable in Firestore rules).',
    idField: 'note_id',
    deletable: false,
  },
  {
    name: 'simulation_runs',
    label: 'Simulation Runs',
    description: 'Isolated Fraud Simulation Lab scenario logs.',
    idField: 'run_id',
    deletable: true,
  },
];

export interface FirestoreDocRecord {
  id: string;
  collection: FirestoreBranchCollectionName;
  data: Record<string, any>;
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

function serializeFirestoreValue(val: any): any {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && typeof val.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {
      return String(val);
    }
  }
  if (Array.isArray(val)) {
    return val.map(serializeFirestoreValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

function formatINRCompact(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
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

/**
 * Fetches live document counts for every branch collection owned by the signed-in user.
 */
export async function fetchFirestoreCollectionCounts(): Promise<
  Record<FirestoreBranchCollectionName, number>
> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to inspect Cloud Firestore collections.');
  }

  const counts = {} as Record<FirestoreBranchCollectionName, number>;
  await Promise.all(
    FIRESTORE_BRANCH_COLLECTIONS.map(async ({ name }) => {
      try {
        const q = query(collection(db, name), where('ownerId', '==', user.uid));
        const snap = await getCountFromServer(q);
        counts[name] = snap.data().count;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, name);
      }
    })
  );
  return counts;
}

/**
 * Fetches live documents from a single Cloud Firestore collection for the signed-in user.
 */
export async function fetchFirestoreCollectionDocuments(
  collectionName: FirestoreBranchCollectionName,
  maxDocs: number = 500
): Promise<FirestoreDocRecord[]> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to browse Cloud Firestore documents.');
  }
  try {
    const q = query(
      collection(db, collectionName),
      where('ownerId', '==', user.uid),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      collection: collectionName,
      data: serializeFirestoreValue(d.data()),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}

/**
 * Syncs the COMPLETE active branch dataset (all 1,000 accounts, all 5,000+ transactions,
 * 150 merchants, 120 beneficiaries, 100 devices, alerts, cases, notes, branch, metadata)
 * into Cloud Firestore while strictly honoring all Firestore security rules.
 */
export async function syncFullBranchDatasetToFirestore(options?: {
  onProgress?: (progress: SeedingProgressStep) => void;
}): Promise<{
  totalWritten: number;
  collectionCounts: Record<string, number>;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified Google Sign-In is required to write to Cloud Firestore.');
  }

  const uid = user.uid;
  const onProgress = options?.onProgress;

  onProgress?.({
    phase: 'Fetching complete branch dataset snapshot from analytical engine...',
    completedBatches: 1,
    totalBatches: 20,
    percent: 4,
    recordsProcessed: 0,
  });

  const payloadRes = await fetch('/api/v1/branch/firestore-payload');
  if (!payloadRes.ok) {
    throw new Error('Failed to retrieve branch dataset payload from server.');
  }
  const payload = await payloadRes.json();

  // Step 1: Delete existing user-owned docs in mutable/re-seedable collections so batch.set always satisfies allow create rules
  const deletableCollections: FirestoreBranchCollectionName[] = [
    'branches',
    'dataset_metadata',
    'accounts',
    'transactions',
    'merchants',
    'beneficiaries',
    'devices',
    'fraud_alerts',
    'investigations',
  ];

  const existingRefsToDelete: Array<{ col: string; ref: ReturnType<typeof doc> }> = [];
  onProgress?.({
    phase: 'Scanning existing Cloud Firestore records to prevent duplicate/rule conflicts...',
    completedBatches: 2,
    totalBatches: 20,
    percent: 10,
    recordsProcessed: 0,
  });

  for (const colName of deletableCollections) {
    try {
      const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', uid)));
      for (const d of snap.docs) {
        existingRefsToDelete.push({ col: colName, ref: d.ref });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  }

  // Also check existing append-only investigation_notes IDs so we don't try to overwrite them
  const existingNoteIds = new Set<string>();
  try {
    const noteSnap = await getDocs(
      query(collection(db, 'investigation_notes'), where('ownerId', '==', uid))
    );
    for (const d of noteSnap.docs) {
      existingNoteIds.add(d.id);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'investigation_notes');
  }

  const CHUNK_SIZE = 400;
  if (existingRefsToDelete.length > 0) {
    const deleteChunks = Math.ceil(existingRefsToDelete.length / CHUNK_SIZE);
    for (let i = 0; i < deleteChunks; i++) {
      const slice = existingRefsToDelete.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.delete(item.ref);
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, slice[0]?.col ?? 'accounts');
      }
      onProgress?.({
        phase: `Clearing stale Firestore batch ${i + 1} of ${deleteChunks}...`,
        completedBatches: i + 1,
        totalBatches: deleteChunks + 18,
        percent: Math.min(28, 10 + Math.round(((i + 1) / deleteChunks) * 18)),
        recordsProcessed: (i + 1) * CHUNK_SIZE,
      });
    }
  }

  // Step 2: Assemble strictly rule-validated write operations for ALL collections
  type BatchOp = { collectionName: FirestoreBranchCollectionName; docId: string; data: Record<string, any> };
  const ops: BatchOp[] = [];
  const fullTransactions: any[] = Array.isArray(payload.transactions)
    ? payload.transactions
    : payload.transactionsSampleForClientBatch || [];
  const allNotes: any[] = Array.isArray(payload.investigation_notes)
    ? payload.investigation_notes
    : [];

  // Branch record
  ops.push({
    collectionName: 'branches',
    docId: `${uid}_${payload.branch.branch_id}`,
    data: {
      ownerId: uid,
      branch_id: payload.branch.branch_id,
      branch_name: payload.branch.branch_name,
      ifsc_code: payload.branch.ifsc_code,
      region: payload.branch.region,
      district: payload.branch.district,
      state: payload.branch.state,
      total_accounts: payload.branch.total_accounts,
      total_transactions: fullTransactions.length,
      total_merchants: payload.branch.total_merchants,
      total_devices: payload.branch.total_devices,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  });

  // Dataset metadata record
  ops.push({
    collectionName: 'dataset_metadata',
    docId: `${uid}_BR-CBE-RURAL-01`,
    data: {
      ownerId: uid,
      dataset_id: 'CBE-RURAL-V2',
      branch_id: payload.branch.branch_id,
      branch_name: payload.branch.branch_name,
      version: String(payload.version || 'v2.4').slice(0, 40),
      seed: Number(payload.seed || 20261118),
      account_count: payload.accounts.length,
      transaction_count: fullTransactions.length,
      merchant_count: payload.merchants.length,
      device_count: payload.devices.length,
      beneficiary_count: payload.beneficiaries.length,
      alert_count: payload.alerts.length,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  });

  // All 1,000 Accounts
  for (const acc of payload.accounts) {
    ops.push({
      collectionName: 'accounts',
      docId: `${uid}_${acc.account_id}`,
      data: {
        ownerId: uid,
        account_id: acc.account_id,
        customer_name: String(acc.customer_name || 'Account Holder').slice(0, 120),
        account_type: acc.account_type,
        branch_id: acc.branch_id,
        opening_date: String(acc.opening_date || '2024-01-01').slice(0, 40),
        current_balance: Number(acc.current_balance ?? 0),
        average_monthly_balance: Number(acc.average_monthly_balance ?? 0),
        kyc_status: acc.kyc_status,
        occupation_or_business: String(acc.occupation_or_business || 'General').slice(0, 120),
        city: String(acc.city || 'Coimbatore').slice(0, 80),
        state: String(acc.state || 'Tamil Nadu').slice(0, 80),
        registered_device_id: acc.registered_device_id,
        risk_score: Math.max(0, Math.min(100, Number(acc.risk_score ?? 0))),
        risk_level: acc.risk_level,
        status: acc.status,
        createdAt: serverTimestamp(),
      },
    });
  }

  // All 150 Merchants
  for (const mer of payload.merchants) {
    ops.push({
      collectionName: 'merchants',
      docId: `${uid}_${mer.merchant_id}`,
      data: {
        ownerId: uid,
        merchant_id: mer.merchant_id,
        branch_id: mer.branch_id,
        merchant_name: String(mer.merchant_name || 'Merchant').slice(0, 120),
        category: String(mer.category || 'Retail').slice(0, 80),
        settlement_account_id: mer.settlement_account_id,
        city: String(mer.city || 'Coimbatore').slice(0, 80),
        risk_score: Math.max(0, Math.min(100, Number(mer.risk_score ?? 0))),
        risk_level: mer.risk_level,
        total_volume: Math.max(0, Number(mer.total_volume ?? 0)),
        transaction_count: Math.max(0, Number(mer.transaction_count ?? 0)),
        createdAt: serverTimestamp(),
      },
    });
  }

  // All 100 Devices
  for (const dev of payload.devices) {
    ops.push({
      collectionName: 'devices',
      docId: `${uid}_${dev.device_id}`,
      data: {
        ownerId: uid,
        device_id: dev.device_id,
        branch_id: dev.branch_id,
        device_fingerprint: String(dev.device_fingerprint || 'FP-UNKNOWN').slice(0, 120),
        device_type: dev.device_type,
        os_version: String(dev.os_version || 'Android 14').slice(0, 60),
        ip_subnet: String(dev.ip_subnet || '103.21.124.0/24').slice(0, 40),
        primary_location: String(dev.primary_location || 'Coimbatore, TN').slice(0, 120),
        linked_account_count: Math.max(0, Number(dev.linked_account_count ?? 0)),
        risk_score: Math.max(0, Math.min(100, Number(dev.risk_score ?? 0))),
        createdAt: serverTimestamp(),
      },
    });
  }

  // All 120 Beneficiaries
  for (const ben of payload.beneficiaries) {
    ops.push({
      collectionName: 'beneficiaries',
      docId: `${uid}_${ben.beneficiary_id}`,
      data: {
        ownerId: uid,
        beneficiary_id: ben.beneficiary_id,
        branch_id: ben.branch_id,
        beneficiary_name: String(ben.beneficiary_name || 'Beneficiary').slice(0, 120),
        bank_name: String(ben.bank_name || 'State Bank of India').slice(0, 120),
        ifsc_prefix: String(ben.ifsc_prefix || 'SBIN0').slice(0, 20),
        city: String(ben.city || 'Coimbatore').slice(0, 80),
        risk_score: Math.max(0, Math.min(100, Number(ben.risk_score ?? 0))),
        linked_account_count: Math.max(0, Number(ben.linked_account_count ?? 0)),
        createdAt: serverTimestamp(),
      },
    });
  }

  // All Fraud Alerts
  for (const al of payload.alerts) {
    ops.push({
      collectionName: 'fraud_alerts',
      docId: `${uid}_${al.alert_id}`,
      data: {
        ownerId: uid,
        alert_id: al.alert_id,
        branch_id: al.branch_id,
        alert_category: String(al.alert_category || 'ANOMALY').slice(0, 80),
        title: String(al.title || 'Fraud Alert').slice(0, 200),
        risk_score: Math.max(0, Math.min(100, Number(al.risk_score ?? 0))),
        severity: al.severity,
        primary_account_id: al.primary_account_id,
        related_account_ids: (al.related_account_ids || []).slice(0, 25).map((s: string) => String(s).slice(0, 64)),
        related_transaction_ids: (al.related_transaction_ids || []).slice(0, 25).map((s: string) => String(s).slice(0, 64)),
        detection_reason: String(al.detection_reason || 'Deterministic graph anomaly detected.').slice(0, 1450),
        status: al.status,
        detected_at: String(al.detected_at || new Date().toISOString()).slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  // All Investigation Cases
  for (const c of payload.cases) {
    ops.push({
      collectionName: 'investigations',
      docId: `${uid}_${c.case_id}`,
      data: {
        ownerId: uid,
        case_id: c.case_id,
        branch_id: c.branch_id,
        title: String(c.title || 'Investigation Case').slice(0, 200),
        status: c.status,
        priority: c.priority,
        primary_account_id: c.primary_account_id,
        linked_alert_ids: (c.linked_alert_ids || []).slice(0, 25).map((s: string) => String(s).slice(0, 64)),
        linked_account_ids: (c.linked_account_ids || []).slice(0, 25).map((s: string) => String(s).slice(0, 64)),
        linked_transaction_ids: (c.linked_transaction_ids || []).slice(0, 25).map((s: string) => String(s).slice(0, 64)),
        summary: String(c.summary || 'Branch fraud investigation case.').slice(0, 1950),
        assigned_investigator: String(c.assigned_investigator || 'Branch Fraud Analyst').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  // Append-only Investigation Notes (skip already existing docIds)
  for (const n of allNotes) {
    const noteDocId = `${uid}_${n.note_id}`;
    if (existingNoteIds.has(noteDocId)) continue;
    ops.push({
      collectionName: 'investigation_notes',
      docId: noteDocId,
      data: {
        ownerId: uid,
        note_id: n.note_id,
        case_id: n.case_id,
        author: String(n.author || 'Branch Analyst').slice(0, 120),
        note_text: String(n.note_text || 'Analyst review note.').slice(0, 1950),
        createdAt: serverTimestamp(),
      },
    });
  }

  // ALL Transactions (full 5,000+ ledger)
  for (const tx of fullTransactions) {
    ops.push({
      collectionName: 'transactions',
      docId: `${uid}_${tx.transaction_id}`,
      data: {
        ownerId: uid,
        transaction_id: tx.transaction_id,
        branch_id: tx.branch_id,
        sender_account_id: tx.sender_account_id,
        receiver_account_id: tx.receiver_account_id,
        receiver_type: tx.receiver_type,
        merchant_id: String(tx.merchant_id || '').slice(0, 64),
        beneficiary_id: String(tx.beneficiary_id || '').slice(0, 64),
        amount: Math.max(1, Number(tx.amount ?? 1)),
        currency: 'INR',
        transaction_type: tx.transaction_type,
        channel: tx.channel,
        timestamp: String(tx.timestamp || new Date().toISOString()).slice(0, 40),
        device_id: tx.device_id,
        location: String(tx.location || 'Coimbatore, TN').slice(0, 120),
        status: tx.status,
        balance_before: Number(tx.balance_before ?? 0),
        balance_after: Number(tx.balance_after ?? 0),
        risk_score: Math.max(0, Math.min(100, Number(tx.risk_score ?? 0))),
        is_suspicious: Boolean(tx.is_suspicious),
        flag_reasons: (tx.flag_reasons || []).slice(0, 8).map((r: string) => String(r).slice(0, 155)),
        createdAt: serverTimestamp(),
      },
    });
  }

  const totalChunks = Math.ceil(ops.length / CHUNK_SIZE);
  for (let c = 0; c < totalChunks; c++) {
    const slice = ops.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.set(doc(collection(db, item.collectionName), item.docId), item.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, slice[0]?.collectionName ?? 'branches');
    }
    onProgress?.({
      phase: `Committing Cloud Firestore batch ${c + 1} of ${totalChunks} (${Math.min(ops.length, (c + 1) * CHUNK_SIZE).toLocaleString()} / ${ops.length.toLocaleString()} docs)...`,
      completedBatches: c + 1,
      totalBatches: totalChunks,
      percent: Math.min(99, 28 + Math.round(((c + 1) / totalChunks) * 71)),
      recordsProcessed: Math.min(ops.length, (c + 1) * CHUNK_SIZE),
    });
  }

  onProgress?.({
    phase: `Synced all ${ops.length.toLocaleString()} branch records into Cloud Firestore.`,
    completedBatches: totalChunks,
    totalBatches: totalChunks,
    percent: 100,
    recordsProcessed: ops.length,
  });

  return {
    totalWritten: ops.length,
    collectionCounts: {
      branches: 1,
      dataset_metadata: 1,
      accounts: payload.accounts.length,
      transactions: fullTransactions.length,
      merchants: payload.merchants.length,
      beneficiaries: payload.beneficiaries.length,
      devices: payload.devices.length,
      fraud_alerts: payload.alerts.length,
      investigations: payload.cases.length,
      investigation_notes: allNotes.length,
    },
  };
}

/**
 * Executes a full live verification audit: reads ALL user-owned documents directly from
 * Cloud Firestore and compares EVERY SINGLE dashboard KPI, distribution, chart timeline,
 * alert, top suspicious account, merchant, and case against the live Firebase dataset.
 */
export async function runDashboardVsFirestoreAudit(params: {
  metrics: BranchDashboardMetrics;
  alerts: FraudAlertRecord[];
  cases: InvestigationCaseRecord[];
  merchants: MerchantRecord[];
  metadata: {
    version: string;
    seed: number;
    firestoreCollectionCounts: Record<string, number>;
  } | null;
  onProgress?: (label: string) => void;
}): Promise<FirebaseVerificationReport> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to audit live Cloud Firestore records.');
  }

  const startedAt = performance.now();
  const uid = user.uid;
  const { metrics, alerts, cases, merchants, metadata, onProgress } = params;

  const rawCollections = {} as Record<FirestoreBranchCollectionName, FirestoreDocRecord[]>;

  for (const colMeta of FIRESTORE_BRANCH_COLLECTIONS) {
    onProgress?.(`Reading live /${colMeta.name} from Cloud Firestore...`);
    try {
      const snap = await getDocs(
        query(collection(db, colMeta.name), where('ownerId', '==', uid))
      );
      rawCollections[colMeta.name] = snap.docs.map((d) => ({
        id: d.id,
        collection: colMeta.name,
        data: serializeFirestoreValue(d.data()),
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colMeta.name);
    }
  }

  onProgress?.('Recomputing all dashboard KPIs, charts, and entity parity from Firestore docs...');

  const fsBranches = rawCollections.branches.map((d) => d.data);
  const fsMeta = rawCollections.dataset_metadata.map((d) => d.data);
  const fsAccounts = rawCollections.accounts.map((d) => d.data);
  const fsTransactions = rawCollections.transactions.map((d) => d.data);
  const fsMerchants = rawCollections.merchants.map((d) => d.data);
  const fsBeneficiaries = rawCollections.beneficiaries.map((d) => d.data);
  const fsDevices = rawCollections.devices.map((d) => d.data);
  const fsAlerts = rawCollections.fraud_alerts.map((d) => d.data);
  const fsCases = rawCollections.investigations.map((d) => d.data);
  const fsNotes = rawCollections.investigation_notes.map((d) => d.data);
  const fsSims = rawCollections.simulation_runs.map((d) => d.data);

  const firestoreTotalDocuments = Object.values(rawCollections).reduce(
    (sum, list) => sum + list.length,
    0
  );
  const firestoreIsEmpty = firestoreTotalDocuments === 0;

  const expectedCounts: Record<FirestoreBranchCollectionName, number> = {
    dataset_metadata: metadata?.firestoreCollectionCounts?.dataset_metadata ?? 1,
    branches: metadata?.firestoreCollectionCounts?.branches ?? 1,
    accounts: metrics.totalAccounts,
    transactions: metrics.totalTransactionsAnalysed,
    merchants: merchants.length || metrics.branch.total_merchants,
    beneficiaries: metadata?.firestoreCollectionCounts?.beneficiaries ?? 120,
    devices: metrics.branch.total_devices,
    fraud_alerts: alerts.length,
    investigations: cases.length,
    investigation_notes: cases.reduce((sum, c) => sum + (c.notes?.length ?? 0), 0),
    simulation_runs: metadata?.firestoreCollectionCounts?.simulation_runs ?? 0,
  };

  const collectionSummaries: CollectionParitySummary[] = FIRESTORE_BRANCH_COLLECTIONS.map((col) => {
    const fsCount = rawCollections[col.name].length;
    const dashCount = expectedCounts[col.name];
    return {
      collection: col.name,
      label: col.label,
      firestoreCount: fsCount,
      dashboardCount: dashCount,
      match: fsCount === dashCount,
    };
  });

  const checks: VerificationCheckItem[] = [];
  const pushNumericCheck = (
    id: string,
    section: AuditSectionName,
    label: string,
    dashVal: number,
    fsVal: number,
    options?: { isCurrency?: boolean; missing?: boolean; detailOverride?: string }
  ) => {
    const fmt = (v: number) =>
      options?.isCurrency ? formatINRCompact(v) : v.toLocaleString('en-IN');
    const diff = fsVal - dashVal;
    const isMatch = !options?.missing && Math.abs(diff) < 0.5;
    checks.push({
      id,
      section,
      label,
      dashboardValue: fmt(dashVal),
      firestoreValue: options?.missing ? 'Not found in Firestore' : fmt(fsVal),
      delta: options?.missing
        ? 'Missing'
        : isMatch
        ? '0 (Exact Match)'
        : `${diff > 0 ? '+' : ''}${fmt(diff)}`,
      status: options?.missing ? 'MISSING_IN_FIREBASE' : isMatch ? 'MATCH' : 'MISMATCH',
      detail:
        options?.detailOverride ??
        (options?.missing
          ? 'No matching documents stored in Cloud Firestore yet.'
          : isMatch
          ? 'Dashboard value matches live Cloud Firestore aggregation exactly.'
          : `Difference of ${fmt(Math.abs(diff))} between Dashboard and live Cloud Firestore.`),
    });
  };

  const pushStringCheck = (
    id: string,
    section: AuditSectionName,
    label: string,
    dashVal: string,
    fsVal: string | undefined | null,
    detailMatch: string
  ) => {
    const missing = fsVal === undefined || fsVal === null || fsVal === '';
    const isMatch = !missing && String(dashVal) === String(fsVal);
    checks.push({
      id,
      section,
      label,
      dashboardValue: dashVal,
      firestoreValue: missing ? 'Not found in Firestore' : String(fsVal),
      delta: missing ? 'Missing' : isMatch ? 'Exact Match' : 'Mismatch',
      status: missing ? 'MISSING_IN_FIREBASE' : isMatch ? 'MATCH' : 'MISMATCH',
      detail: missing
        ? 'Collection document not yet written to Cloud Firestore.'
        : isMatch
        ? detailMatch
        : `Dashboard displays "${dashVal}" while Cloud Firestore stores "${fsVal}".`,
    });
  };

  // 1. Branch Identity & Dataset Metadata
  const primaryBranch = fsBranches[0];
  const primaryMeta = fsMeta[0];
  pushStringCheck(
    'branch-id',
    'Branch Identity',
    'Branch ID',
    metrics.branch.branch_id,
    primaryBranch?.branch_id,
    'Matches /branches document branch_id.'
  );
  pushStringCheck(
    'branch-name',
    'Branch Identity',
    'Branch Name',
    metrics.branch.branch_name,
    primaryBranch?.branch_name,
    'Matches /branches document branch_name.'
  );
  pushStringCheck(
    'branch-ifsc',
    'Branch Identity',
    'Branch IFSC Code',
    metrics.branch.ifsc_code,
    primaryBranch?.ifsc_code,
    'Matches /branches document ifsc_code.'
  );
  if (metadata) {
    pushStringCheck(
      'meta-version',
      'Branch Identity',
      'Dataset Version',
      metadata.version,
      primaryMeta?.version,
      'Matches /dataset_metadata version.'
    );
    pushNumericCheck(
      'meta-seed',
      'Branch Identity',
      'Deterministic Seed',
      metadata.seed,
      Number(primaryMeta?.seed ?? 0),
      { missing: !primaryMeta }
    );
  }

  // 2. Collection Counts (all 10 core collections + simulation_runs)
  for (const cs of collectionSummaries) {
    pushNumericCheck(
      `count-${cs.collection}`,
      'Collection Counts',
      `/${cs.collection} Document Count`,
      cs.dashboardCount,
      cs.firestoreCount,
      {
        missing: cs.dashboardCount > 0 && cs.firestoreCount === 0,
        detailOverride:
          cs.firestoreCount === cs.dashboardCount
            ? `Exact match: ${cs.firestoreCount.toLocaleString()} documents in /${cs.collection}.`
            : cs.firestoreCount === 0 && cs.dashboardCount > 0
            ? `Collection /${cs.collection} is empty in Firestore (0 docs) while Dashboard uses ${cs.dashboardCount.toLocaleString()} records.`
            : `Firestore /${cs.collection} has ${cs.firestoreCount.toLocaleString()} docs vs Dashboard ${cs.dashboardCount.toLocaleString()} records.`,
      }
    );
  }

  // 3. Dashboard KPI Cards (recomputed directly from Firestore docs)
  const fsTotalTxValue = fsTransactions.reduce((s, t) => s + Number(t.amount ?? 0), 0);
  const fsSuspiciousTxs = fsTransactions.filter((t) => Boolean(t.is_suspicious));
  const fsSuspiciousTxValue = fsSuspiciousTxs.reduce((s, t) => s + Number(t.amount ?? 0), 0);
  const fsAccountsRequiringInv = fsAccounts.filter((a) => Number(a.risk_score ?? 0) >= 60).length;
  const fsHighRiskMerchants = fsMerchants.filter((m) => Number(m.risk_score ?? 0) >= 60).length;
  const fsActiveCases = fsCases.filter(
    (c) => c.status !== 'Closed' && c.status !== 'Resolved'
  ).length;
  const dashOpenAlerts = alerts.filter((a) => a.status === 'OPEN').length;
  const fsOpenAlerts = fsAlerts.filter((a) => a.status === 'OPEN').length;

  pushNumericCheck('kpi-total-accounts', 'Dashboard KPIs', 'Total Branch Accounts', metrics.totalAccounts, fsAccounts.length, { missing: fsAccounts.length === 0 });
  pushNumericCheck('kpi-total-tx', 'Dashboard KPIs', 'Total Transactions Analysed', metrics.totalTransactionsAnalysed, fsTransactions.length, { missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-total-volume', 'Dashboard KPIs', 'Total Transaction Volume (INR)', metrics.totalTransactionValue, fsTotalTxValue, { isCurrency: true, missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-susp-tx-count', 'Dashboard KPIs', 'Suspicious Transactions Flagged', metrics.suspiciousTransactionCount, fsSuspiciousTxs.length, { missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-susp-tx-val', 'Dashboard KPIs', 'Suspicious Transaction Volume (INR)', metrics.suspiciousTransactionValue, fsSuspiciousTxValue, { isCurrency: true, missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-risk-accounts', 'Dashboard KPIs', 'Accounts Requiring Investigation (Risk ≥ 60)', metrics.accountsRequiringInvestigation, fsAccountsRequiringInv, { missing: fsAccounts.length === 0 });
  pushNumericCheck('kpi-risk-merchants', 'Dashboard KPIs', 'High-Risk Merchants (Risk ≥ 60)', metrics.highRiskMerchantCount, fsHighRiskMerchants, { missing: fsMerchants.length === 0 });
  pushNumericCheck('kpi-active-cases', 'Dashboard KPIs', 'Active Investigation Cases', metrics.activeInvestigationCount, fsActiveCases, { missing: cases.length > 0 && fsCases.length === 0 });
  pushNumericCheck('kpi-open-alerts', 'Dashboard KPIs', 'Open Fraud Alerts', dashOpenAlerts, fsOpenAlerts, { missing: alerts.length > 0 && fsAlerts.length === 0 });

  // 4. Alert Severity Breakdown
  const severities: RiskLevel[] = ['Critical', 'High', 'Medium', 'Low'];
  for (const sev of severities) {
    const dashSev = metrics.alertCountBySeverity[sev] ?? 0;
    const fsSev = fsAlerts.filter((a) => a.severity === sev).length;
    pushNumericCheck(
      `sev-${sev}`,
      'Alert Severities',
      `${sev} Severity Alerts`,
      dashSev,
      fsSev,
      { missing: alerts.length > 0 && fsAlerts.length === 0 }
    );
  }

  // 5. Account Type Distribution
  const typeKeyMap: Array<{ key: string; labelPrefix: string }> = [
    { key: 'savings', labelPrefix: 'Savings' },
    { key: 'salary', labelPrefix: 'Salary' },
    { key: 'current', labelPrefix: 'Current' },
    { key: 'merchant_settlement', labelPrefix: 'Merchant Settlement' },
  ];
  for (const { key, labelPrefix } of typeKeyMap) {
    const dashRow = metrics.accountTypeDistribution.find((r) =>
      r.type.toLowerCase().startsWith(labelPrefix.toLowerCase())
    );
    if (!dashRow) continue;
    const fsMatching = fsAccounts.filter((a) => a.account_type === key);
    const fsSusp = fsMatching.filter((a) => Number(a.risk_score ?? 0) >= 60).length;
    pushNumericCheck(
      `acctype-${key}`,
      'Account Types',
      `${labelPrefix} Accounts Count`,
      dashRow.count,
      fsMatching.length,
      { missing: fsAccounts.length === 0 }
    );
    pushNumericCheck(
      `acctype-susp-${key}`,
      'Account Types',
      `${labelPrefix} High-Risk Accounts`,
      dashRow.suspiciousCount,
      fsSusp,
      { missing: fsAccounts.length === 0 }
    );
  }

  // 6. Channel Distribution (counts & volumes)
  const channels: TransactionChannel[] = ['UPI', 'IMPS', 'NEFT', 'POS', 'ATM', 'Internet banking'];
  for (const ch of channels) {
    const dashCh = metrics.channelDistribution.find((c) => c.channel === ch);
    if (!dashCh) continue;
    const fsChTxs = fsTransactions.filter((t) => t.channel === ch);
    const fsChVol = fsChTxs.reduce((s, t) => s + Number(t.amount ?? 0), 0);
    pushNumericCheck(
      `chan-count-${ch}`,
      'Channel Breakdown',
      `${ch} Transaction Count`,
      dashCh.totalCount,
      fsChTxs.length,
      { missing: fsTransactions.length === 0 }
    );
    pushNumericCheck(
      `chan-vol-${ch}`,
      'Channel Breakdown',
      `${ch} Channel Volume (INR)`,
      dashCh.totalVolume,
      fsChVol,
      { isCurrency: true, missing: fsTransactions.length === 0 }
    );
  }

  // 7. Risk Distribution Buckets (Accounts, Transactions, Merchants)
  const bucketDefs = [
    { label: 'Low (0–34)', min: 0, max: 34 },
    { label: 'Medium (35–59)', min: 35, max: 59 },
    { label: 'High (60–79)', min: 60, max: 79 },
    { label: 'Critical (80–100)', min: 80, max: 100 },
  ];
  for (const b of bucketDefs) {
    const dashB = metrics.riskDistribution.find((r) => r.bucket === b.label);
    if (!dashB) continue;
    const fsAccB = fsAccounts.filter(
      (a) => Number(a.risk_score ?? 0) >= b.min && Number(a.risk_score ?? 0) <= b.max
    ).length;
    const fsTxB = fsTransactions.filter(
      (t) => Number(t.risk_score ?? 0) >= b.min && Number(t.risk_score ?? 0) <= b.max
    ).length;
    const fsMerB = fsMerchants.filter(
      (m) => Number(m.risk_score ?? 0) >= b.min && Number(m.risk_score ?? 0) <= b.max
    ).length;

    pushNumericCheck(`risk-acc-${b.min}`, 'Risk Distribution', `Accounts in ${b.label}`, dashB.accounts, fsAccB, { missing: fsAccounts.length === 0 });
    pushNumericCheck(`risk-tx-${b.min}`, 'Risk Distribution', `Transactions in ${b.label}`, dashB.transactions, fsTxB, { missing: fsTransactions.length === 0 });
    pushNumericCheck(`risk-mer-${b.min}`, 'Risk Distribution', `Merchants in ${b.label}`, dashB.merchants, fsMerB, { missing: fsMerchants.length === 0 });
  }

  // 8. Volume Timeline Parity (Daily dates & summed daily volumes)
  const fsDateMap = new Map<string, { normalCount: number; suspiciousCount: number; volume: number }>();
  for (const tx of fsTransactions) {
    const dk = String(tx.timestamp || '').slice(0, 10);
    if (!dk) continue;
    const cur = fsDateMap.get(dk) ?? { normalCount: 0, suspiciousCount: 0, volume: 0 };
    if (tx.is_suspicious) cur.suspiciousCount += 1;
    else cur.normalCount += 1;
    cur.volume += Number(tx.amount ?? 0);
    fsDateMap.set(dk, cur);
  }
  const dashTimelineTxTotal = metrics.volumeOverTime.reduce(
    (s, d) => s + d.normalCount + d.suspiciousCount,
    0
  );
  const fsTimelineTxTotal = Array.from(fsDateMap.values()).reduce(
    (s, d) => s + d.normalCount + d.suspiciousCount,
    0
  );
  pushNumericCheck(
    'timeline-days',
    'Volume Timeline',
    'Timeline Active Calendar Days',
    metrics.volumeOverTime.length,
    fsDateMap.size,
    { missing: fsTransactions.length === 0 }
  );
  pushNumericCheck(
    'timeline-tx-sum',
    'Volume Timeline',
    'Timeline Summed Daily Transactions',
    dashTimelineTxTotal,
    fsTimelineTxTotal,
    { missing: fsTransactions.length === 0 }
  );

  // 9. Record-by-Record Fraud Alerts Parity
  const fsAlertMap = new Map(fsAlerts.map((a) => [a.alert_id, a]));
  let matchedAlerts = 0;
  const alertDiffDetails: string[] = [];
  for (const al of alerts) {
    const fsAl = fsAlertMap.get(al.alert_id);
    if (!fsAl) {
      alertDiffDetails.push(`${al.alert_id} missing in Firestore`);
      continue;
    }
    const same =
      Number(fsAl.risk_score) === Number(al.risk_score) &&
      fsAl.severity === al.severity &&
      fsAl.status === al.status &&
      fsAl.primary_account_id === al.primary_account_id;
    if (same) matchedAlerts += 1;
    else {
      alertDiffDetails.push(
        `${al.alert_id} differs (Dash: ${al.status}/${al.risk_score} vs FS: ${fsAl.status}/${fsAl.risk_score})`
      );
    }
  }
  pushNumericCheck(
    'parity-alerts',
    'Alerts Parity',
    'Exact Record Match: Fraud Alerts (ID, Risk, Severity, Status)',
    alerts.length,
    matchedAlerts,
    {
      missing: alerts.length > 0 && fsAlerts.length === 0,
      detailOverride:
        matchedAlerts === alerts.length
          ? `All ${alerts.length} dashboard fraud alerts match /fraud_alerts in Firestore field-for-field.`
          : alertDiffDetails.slice(0, 3).join('; '),
    }
  );

  // 10. Record-by-Record Top Suspicious Accounts Parity
  const fsAccountMap = new Map(fsAccounts.map((a) => [a.account_id, a]));
  let matchedTopAccounts = 0;
  const accDiffDetails: string[] = [];
  for (const acc of metrics.topSuspiciousAccounts) {
    const fsAcc = fsAccountMap.get(acc.account_id);
    if (!fsAcc) {
      accDiffDetails.push(`${acc.account_id} missing`);
      continue;
    }
    const same =
      Number(fsAcc.risk_score) === Number(acc.risk_score) &&
      fsAcc.risk_level === acc.risk_level &&
      fsAcc.status === acc.status &&
      Math.abs(Number(fsAcc.current_balance) - Number(acc.current_balance)) < 1;
    if (same) matchedTopAccounts += 1;
    else {
      accDiffDetails.push(
        `${acc.account_id} differs (Dash: risk ${acc.risk_score}/${acc.status} vs FS: ${fsAcc.risk_score}/${fsAcc.status})`
      );
    }
  }
  pushNumericCheck(
    'parity-top-accounts',
    'Accounts Parity',
    'Exact Record Match: Top Suspicious Accounts (Risk, Level, Balance, Status)',
    metrics.topSuspiciousAccounts.length,
    matchedTopAccounts,
    {
      missing: fsAccounts.length === 0,
      detailOverride:
        matchedTopAccounts === metrics.topSuspiciousAccounts.length
          ? `All ${metrics.topSuspiciousAccounts.length} top suspicious accounts match /accounts in Firestore exactly.`
          : accDiffDetails.slice(0, 3).join('; '),
    }
  );

  // 11. Record-by-Record Merchants Parity
  const fsMerchantMap = new Map(fsMerchants.map((m) => [m.merchant_id, m]));
  let matchedMerchants = 0;
  const merDiffDetails: string[] = [];
  const dashMerchantsToVerify = merchants.length > 0 ? merchants : metrics.topSuspiciousMerchants;
  for (const mer of dashMerchantsToVerify) {
    const fsMer = fsMerchantMap.get(mer.merchant_id);
    if (!fsMer) {
      merDiffDetails.push(`${mer.merchant_id} missing`);
      continue;
    }
    const same =
      Number(fsMer.risk_score) === Number(mer.risk_score) &&
      fsMer.risk_level === mer.risk_level &&
      Math.abs(Number(fsMer.total_volume) - Number(mer.total_volume)) < 1 &&
      Number(fsMer.transaction_count) === Number(mer.transaction_count);
    if (same) matchedMerchants += 1;
    else {
      merDiffDetails.push(`${mer.merchant_id} risk/volume mismatch`);
    }
  }
  pushNumericCheck(
    'parity-merchants',
    'Merchants Parity',
    'Exact Record Match: All Branch Merchants (Risk, Volume, Tx Count)',
    dashMerchantsToVerify.length,
    matchedMerchants,
    {
      missing: fsMerchants.length === 0,
      detailOverride:
        matchedMerchants === dashMerchantsToVerify.length
          ? `All ${dashMerchantsToVerify.length} branch merchants match /merchants in Firestore exactly.`
          : merDiffDetails.slice(0, 3).join('; '),
    }
  );

  // 12. Record-by-Record Investigation Cases Parity
  const fsCaseMap = new Map(fsCases.map((c) => [c.case_id, c]));
  let matchedCases = 0;
  const caseDiffDetails: string[] = [];
  for (const c of cases) {
    const fsC = fsCaseMap.get(c.case_id);
    if (!fsC) {
      caseDiffDetails.push(`${c.case_id} missing`);
      continue;
    }
    const same =
      fsC.status === c.status &&
      fsC.priority === c.priority &&
      fsC.primary_account_id === c.primary_account_id;
    if (same) matchedCases += 1;
    else {
      caseDiffDetails.push(`${c.case_id} differs (Dash: ${c.status} vs FS: ${fsC.status})`);
    }
  }
  pushNumericCheck(
    'parity-cases',
    'Cases Parity',
    'Exact Record Match: Investigation Cases (Status, Priority, Account)',
    cases.length,
    matchedCases,
    {
      missing: cases.length > 0 && fsCases.length === 0,
      detailOverride:
        matchedCases === cases.length
          ? `All ${cases.length} investigation cases match /investigations in Firestore exactly.`
          : caseDiffDetails.slice(0, 3).join('; '),
    }
  );

  // Also cross-check beneficiaries & devices presence
  if (fsBeneficiaries.length > 0 || fsDevices.length > 0 || fsNotes.length > 0 || fsSims.length > 0) {
    // Already verified in collection counts above
  }

  const passedChecks = checks.filter((c) => c.status === 'MATCH').length;
  const mismatchedChecks = checks.filter((c) => c.status === 'MISMATCH').length;
  const missingChecks = checks.filter((c) => c.status === 'MISSING_IN_FIREBASE').length;
  const totalChecks = checks.length;
  const passRatePct = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;

  const overallStatus: FirebaseVerificationReport['summary']['overallStatus'] = firestoreIsEmpty
    ? 'FIREBASE_EMPTY'
    : mismatchedChecks === 0 && missingChecks === 0
    ? 'VERIFIED'
    : 'DISCREPANCY_FOUND';

  return {
    auditedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - startedAt),
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
    ownerUid: uid,
    ownerEmail: user.email || uid,
    firestoreTotalDocuments,
    firestoreIsEmpty,
    collectionSummaries,
    checks,
    summary: {
      totalChecks,
      passedChecks,
      mismatchedChecks,
      missingChecks,
      passRatePct,
      overallStatus,
    },
    rawCollections,
  };
}

/**
 * Resets/regenerates the synthetic bank branch dataset on the analytical engine and
 * syncs the full dataset to Cloud Firestore when authenticated.
 */
export async function executeBranchDatasetSeed(options: {
  forceReset?: boolean;
  transactionCount?: number;
  onProgress?: (progress: SeedingProgressStep) => void;
}): Promise<{
  alreadyExisted: boolean;
  message: string;
  firestoreWritten: boolean;
  overview: any;
}> {
  const { forceReset = false, transactionCount = 5000, onProgress } = options;
  const user = auth.currentUser;

  onProgress?.({
    phase: `Preparing synthetic branch ledger (1,000 accounts, ${transactionCount.toLocaleString()} transactions)...`,
    completedBatches: 1,
    totalBatches: 10,
    percent: 10,
    recordsProcessed: 0,
  });

  const seedRes = await fetch('/api/v1/branch/seed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      forceReset,
      transactionCount,
      firestoreSynced: Boolean(user && user.emailVerified),
    }),
  });

  if (!seedRes.ok) {
    throw new Error('Failed to update synthetic bank dataset on server.');
  }
  const seedData = await seedRes.json();

  let firestoreWritten = false;
  if (user && user.emailVerified) {
    try {
      await syncFullBranchDatasetToFirestore({ onProgress });
      firestoreWritten = true;
    } catch (err) {
      console.warn('[EvidenceOS Firestore Sync] Notice:', err);
    }
  }

  onProgress?.({
    phase: 'Completed dataset update, graph construction, and Cloud Firestore synchronization.',
    completedBatches: 10,
    totalBatches: 10,
    percent: 100,
    recordsProcessed: 6370,
  });

  return {
    alreadyExisted: Boolean(seedData.alreadyExisted) && !firestoreWritten,
    message: firestoreWritten
      ? `${seedData.message} Full dataset synchronized to Cloud Firestore.`
      : seedData.message,
    firestoreWritten,
    overview: seedData,
  };
}

export async function syncCaseToFirestore(caseRecord: InvestigationCaseRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = `${user.uid}_${caseRecord.case_id}`;
  const ref = doc(db, 'investigations', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (snap.data()?.status === 'Closed') return;
      await updateDoc(ref, {
        status: caseRecord.status,
        priority: caseRecord.priority,
        summary: caseRecord.summary.slice(0, 1900),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        case_id: caseRecord.case_id,
        branch_id: caseRecord.branch_id,
        title: caseRecord.title.slice(0, 200),
        status: caseRecord.status,
        priority: caseRecord.priority,
        primary_account_id: caseRecord.primary_account_id,
        linked_alert_ids: caseRecord.linked_alert_ids.slice(0, 25),
        linked_account_ids: caseRecord.linked_account_ids.slice(0, 25),
        linked_transaction_ids: caseRecord.linked_transaction_ids.slice(0, 25),
        summary: caseRecord.summary.slice(0, 1900),
        assigned_investigator: caseRecord.assigned_investigator.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `investigations/${docId}`);
  }
}

export async function syncAlertStatusToFirestore(alert: FraudAlertRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = `${user.uid}_${alert.alert_id}`;
  const ref = doc(db, 'fraud_alerts', docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status: alert.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: user.uid,
        alert_id: alert.alert_id,
        branch_id: alert.branch_id,
        alert_category: alert.alert_category,
        title: alert.title.slice(0, 200),
        risk_score: alert.risk_score,
        severity: alert.severity,
        primary_account_id: alert.primary_account_id,
        related_account_ids: alert.related_account_ids.slice(0, 25),
        related_transaction_ids: alert.related_transaction_ids.slice(0, 25),
        detection_reason: alert.detection_reason.slice(0, 1400),
        status: alert.status,
        detected_at: alert.detected_at,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `fraud_alerts/${docId}`);
  }
}

export async function syncSimulationRunToFirestore(sim: SimulationRunResult): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = `${user.uid}_${sim.run_id}`;
  try {
    await setDoc(doc(db, 'simulation_runs', docId), {
      ownerId: user.uid,
      run_id: sim.run_id,
      branch_id: sim.branch_id,
      scenario_type: sim.scenario_type,
      injected_transaction_count: sim.injected_transactions.length,
      detected_alert_count: sim.detected_alerts.length,
      max_risk_score: sim.max_risk_score,
      is_isolated_simulation: true,
      summary: sim.scenario_description.slice(0, 950),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `simulation_runs/${docId}`);
  }
}
