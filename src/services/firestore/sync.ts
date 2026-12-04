/**
 * Cloud Firestore write & synchronization operations:
 * - Full-dataset rule-validated batch sync (all 11 branch collections)
 * - Deterministic branch dataset reset/reseed orchestration
 * - Incremental persistence for cases, alert status transitions, and simulation runs
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  FraudAlertRecord,
  InvestigationCaseRecord,
  SimulationRunResult,
} from '../../../shared/branchIntelligenceTypes';
import {
  BranchFirestorePayload,
  BranchSeedOverviewResponse,
  FirestoreBranchCollectionName,
  SeedingProgressStep,
} from './types';

const FIRESTORE_BATCH_CHUNK_SIZE = 400;

const DELETABLE_BRANCH_COLLECTIONS: FirestoreBranchCollectionName[] = [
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

interface BatchWriteOp {
  collectionName: FirestoreBranchCollectionName;
  docId: string;
  data: Record<string, unknown>;
}

/**
 * Clamps a numeric risk score into the valid [0, 100] range required by Firestore rules.
 */
function clampRiskScore(score: number | undefined): number {
  return Math.max(0, Math.min(100, Number(score ?? 0)));
}

/**
 * Truncates and bounds string arrays to stay within Firestore security-rule limits.
 */
function sanitizeStringList(
  values: string[] | undefined,
  maxItems: number,
  maxLength: number
): string[] {
  return (values || []).slice(0, maxItems).map((s) => String(s).slice(0, maxLength));
}

/**
 * Transforms the server payload into rule-validated Cloud Firestore write operations.
 */
function buildFirestoreWriteOps(
  uid: string,
  payload: BranchFirestorePayload,
  existingNoteIds: Set<string>
): BatchWriteOp[] {
  const ops: BatchWriteOp[] = [];
  const fullTransactions = Array.isArray(payload.transactions)
    ? payload.transactions
    : payload.transactionsSampleForClientBatch || [];
  const allNotes = Array.isArray(payload.investigation_notes) ? payload.investigation_notes : [];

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

  // All Bank Accounts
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
        risk_score: clampRiskScore(acc.risk_score),
        risk_level: acc.risk_level,
        status: acc.status,
        createdAt: serverTimestamp(),
      },
    });
  }

  // All Merchants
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
        risk_score: clampRiskScore(mer.risk_score),
        risk_level: mer.risk_level,
        total_volume: Math.max(0, Number(mer.total_volume ?? 0)),
        transaction_count: Math.max(0, Number(mer.transaction_count ?? 0)),
        createdAt: serverTimestamp(),
      },
    });
  }

  // All Devices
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
        risk_score: clampRiskScore(dev.risk_score),
        createdAt: serverTimestamp(),
      },
    });
  }

  // All Beneficiaries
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
        risk_score: clampRiskScore(ben.risk_score),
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
        risk_score: clampRiskScore(al.risk_score),
        severity: al.severity,
        primary_account_id: al.primary_account_id,
        related_account_ids: sanitizeStringList(al.related_account_ids, 25, 64),
        related_transaction_ids: sanitizeStringList(al.related_transaction_ids, 25, 64),
        detection_reason: String(
          al.detection_reason || 'Deterministic graph anomaly detected.'
        ).slice(0, 1450),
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
        linked_alert_ids: sanitizeStringList(c.linked_alert_ids, 25, 64),
        linked_account_ids: sanitizeStringList(c.linked_account_ids, 25, 64),
        linked_transaction_ids: sanitizeStringList(c.linked_transaction_ids, 25, 64),
        summary: String(c.summary || 'Branch fraud investigation case.').slice(0, 1950),
        assigned_investigator: String(c.assigned_investigator || 'Branch Fraud Analyst').slice(
          0,
          120
        ),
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

  // Full Transaction Ledger (5,000+ records)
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
        risk_score: clampRiskScore(tx.risk_score),
        is_suspicious: Boolean(tx.is_suspicious),
        flag_reasons: sanitizeStringList(tx.flag_reasons, 8, 155),
        createdAt: serverTimestamp(),
      },
    });
  }

  return ops;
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
  const payload = (await payloadRes.json()) as BranchFirestorePayload;

  // Step 1: Clear existing user-owned docs in re-seedable collections so batch.set satisfies allow create rules
  const existingRefsToDelete: Array<{ col: string; ref: ReturnType<typeof doc> }> = [];
  onProgress?.({
    phase: 'Scanning existing Cloud Firestore records to prevent duplicate/rule conflicts...',
    completedBatches: 2,
    totalBatches: 20,
    percent: 10,
    recordsProcessed: 0,
  });

  for (const colName of DELETABLE_BRANCH_COLLECTIONS) {
    try {
      const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', uid)));
      for (const d of snap.docs) {
        existingRefsToDelete.push({ col: colName, ref: d.ref });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  }

  // Track existing append-only investigation_notes IDs so we never attempt to overwrite them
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

  if (existingRefsToDelete.length > 0) {
    const deleteChunks = Math.ceil(existingRefsToDelete.length / FIRESTORE_BATCH_CHUNK_SIZE);
    for (let i = 0; i < deleteChunks; i++) {
      const slice = existingRefsToDelete.slice(
        i * FIRESTORE_BATCH_CHUNK_SIZE,
        (i + 1) * FIRESTORE_BATCH_CHUNK_SIZE
      );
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
        recordsProcessed: (i + 1) * FIRESTORE_BATCH_CHUNK_SIZE,
      });
    }
  }

  // Step 2: Assemble and commit chunked write batches
  const ops = buildFirestoreWriteOps(uid, payload, existingNoteIds);
  const fullTransactions = Array.isArray(payload.transactions)
    ? payload.transactions
    : payload.transactionsSampleForClientBatch || [];
  const allNotes = Array.isArray(payload.investigation_notes) ? payload.investigation_notes : [];

  const totalChunks = Math.ceil(ops.length / FIRESTORE_BATCH_CHUNK_SIZE);
  for (let c = 0; c < totalChunks; c++) {
    const slice = ops.slice(
      c * FIRESTORE_BATCH_CHUNK_SIZE,
      (c + 1) * FIRESTORE_BATCH_CHUNK_SIZE
    );
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.set(doc(collection(db, item.collectionName), item.docId), item.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, slice[0]?.collectionName ?? 'branches');
    }
    const processed = Math.min(ops.length, (c + 1) * FIRESTORE_BATCH_CHUNK_SIZE);
    onProgress?.({
      phase: `Committing Cloud Firestore batch ${c + 1} of ${totalChunks} (${processed.toLocaleString()} / ${ops.length.toLocaleString()} docs)...`,
      completedBatches: c + 1,
      totalBatches: totalChunks,
      percent: Math.min(99, 28 + Math.round(((c + 1) / totalChunks) * 71)),
      recordsProcessed: processed,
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
  overview: BranchSeedOverviewResponse;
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
  const seedData = (await seedRes.json()) as BranchSeedOverviewResponse;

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

  const baseMessage = String(seedData.message || 'Dataset refreshed.');
  return {
    alreadyExisted: Boolean(seedData.alreadyExisted) && !firestoreWritten,
    message: firestoreWritten
      ? `${baseMessage} Full dataset synchronized to Cloud Firestore.`
      : baseMessage,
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
