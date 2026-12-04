/**
 * EvidenceOS — Client-Side Cloud Firestore Sync & Batch Seeding Service
 * Persists the synthetic Coimbatore Rural Bank – Demo Branch records into
 * Cloud Firestore collections (`branches`, `accounts`, `transactions`, `merchants`,
 * `beneficiaries`, `devices`, `fraud_alerts`, `investigations`, `investigation_notes`,
 * `simulation_runs`, `dataset_metadata`) using batched writes and structured error handling.
 */

import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  FraudAlertRecord,
  InvestigationCaseRecord,
  SimulationRunResult,
} from '../../shared/branchIntelligenceTypes';

export interface SeedingProgressStep {
  phase: string;
  completedBatches: number;
  totalBatches: number;
  percent: number;
  recordsProcessed: number;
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
 * Seeds or updates the synthetic bank branch dataset in Cloud Firestore (when authenticated)
 * and synchronizes with the EvidenceOS server-side branch engine.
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
    phase: 'Generating deterministic synthetic branch ledger (1,000 accounts, 5,000 transactions)...',
    completedBatches: 1,
    totalBatches: 10,
    percent: 12,
    recordsProcessed: 0,
  });

  // 1. Trigger deterministic generation & graph fraud detection on the server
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
    throw new Error('Failed to generate synthetic bank dataset on server.');
  }
  const seedData = await seedRes.json();

  if (seedData.alreadyExisted && !forceReset) {
    onProgress?.({
      phase: 'Dataset already seeded and verified.',
      completedBatches: 10,
      totalBatches: 10,
      percent: 100,
      recordsProcessed: 6370,
    });
    return {
      alreadyExisted: true,
      message: seedData.message,
      firestoreWritten: Boolean(user && user.emailVerified),
      overview: seedData,
    };
  }

  // 2. If signed in with verified Google Auth, persist records directly into Cloud Firestore via writeBatch
  let firestoreWritten = false;
  if (user && user.emailVerified) {
    try {
      const payloadRes = await fetch('/api/v1/branch/firestore-payload');
      const payload = await payloadRes.json();
      const uid = user.uid;
      const metaDocId = `${uid}_BR-CBE-RURAL-01`;

      // Check existing dataset_metadata in Firestore if not forceReset
      if (!forceReset) {
        try {
          const existingMeta = await getDoc(doc(db, 'dataset_metadata', metaDocId));
          if (existingMeta.exists()) {
            onProgress?.({
              phase: 'Verified existing dataset in Cloud Firestore.',
              completedBatches: 10,
              totalBatches: 10,
              percent: 100,
              recordsProcessed: 6370,
            });
            return {
              alreadyExisted: true,
              message: 'Dataset already exists in Cloud Firestore. Use Reset & Reseed to overwrite.',
              firestoreWritten: true,
              overview: seedData,
            };
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `dataset_metadata/${metaDocId}`);
        }
      }

      // Prepare operations to commit in chunks of 400 (well under Firestore's 500-op batch limit)
      type BatchOp = { collectionName: string; docId: string; data: Record<string, any> };
      const ops: BatchOp[] = [];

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
          total_transactions: payload.branch.total_transactions,
          total_merchants: payload.branch.total_merchants,
          total_devices: payload.branch.total_devices,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });

      // Dataset metadata record
      ops.push({
        collectionName: 'dataset_metadata',
        docId: metaDocId,
        data: {
          ownerId: uid,
          dataset_id: 'CBE-RURAL-V2',
          branch_id: payload.branch.branch_id,
          branch_name: payload.branch.branch_name,
          version: payload.version,
          seed: payload.seed,
          account_count: payload.accounts.length,
          transaction_count: payload.totalTransactionsCount,
          merchant_count: payload.merchants.length,
          device_count: payload.devices.length,
          beneficiary_count: payload.beneficiaries.length,
          alert_count: payload.alerts.length,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });

      // 1,000 Accounts
      for (const acc of payload.accounts) {
        ops.push({
          collectionName: 'accounts',
          docId: `${uid}_${acc.account_id}`,
          data: {
            ownerId: uid,
            account_id: acc.account_id,
            customer_name: acc.customer_name,
            account_type: acc.account_type,
            branch_id: acc.branch_id,
            opening_date: acc.opening_date,
            current_balance: acc.current_balance,
            average_monthly_balance: acc.average_monthly_balance,
            kyc_status: acc.kyc_status,
            occupation_or_business: acc.occupation_or_business,
            city: acc.city,
            state: acc.state,
            registered_device_id: acc.registered_device_id,
            risk_score: acc.risk_score,
            risk_level: acc.risk_level,
            status: acc.status,
            createdAt: serverTimestamp(),
          },
        });
      }

      // 150 Merchants
      for (const mer of payload.merchants) {
        ops.push({
          collectionName: 'merchants',
          docId: `${uid}_${mer.merchant_id}`,
          data: {
            ownerId: uid,
            merchant_id: mer.merchant_id,
            branch_id: mer.branch_id,
            merchant_name: mer.merchant_name,
            category: mer.category,
            settlement_account_id: mer.settlement_account_id,
            city: mer.city,
            risk_score: mer.risk_score,
            risk_level: mer.risk_level,
            total_volume: mer.total_volume,
            transaction_count: mer.transaction_count,
            createdAt: serverTimestamp(),
          },
        });
      }

      // 100 Devices
      for (const dev of payload.devices) {
        ops.push({
          collectionName: 'devices',
          docId: `${uid}_${dev.device_id}`,
          data: {
            ownerId: uid,
            device_id: dev.device_id,
            branch_id: dev.branch_id,
            device_fingerprint: dev.device_fingerprint,
            device_type: dev.device_type,
            os_version: dev.os_version,
            ip_subnet: dev.ip_subnet,
            primary_location: dev.primary_location,
            linked_account_count: dev.linked_account_count,
            risk_score: dev.risk_score,
            createdAt: serverTimestamp(),
          },
        });
      }

      // 120 Beneficiaries
      for (const ben of payload.beneficiaries) {
        ops.push({
          collectionName: 'beneficiaries',
          docId: `${uid}_${ben.beneficiary_id}`,
          data: {
            ownerId: uid,
            beneficiary_id: ben.beneficiary_id,
            branch_id: ben.branch_id,
            beneficiary_name: ben.beneficiary_name,
            bank_name: ben.bank_name,
            ifsc_prefix: ben.ifsc_prefix,
            city: ben.city,
            risk_score: ben.risk_score,
            linked_account_count: ben.linked_account_count,
            createdAt: serverTimestamp(),
          },
        });
      }

      // Fraud Alerts
      for (const al of payload.alerts) {
        ops.push({
          collectionName: 'fraud_alerts',
          docId: `${uid}_${al.alert_id}`,
          data: {
            ownerId: uid,
            alert_id: al.alert_id,
            branch_id: al.branch_id,
            alert_category: al.alert_category,
            title: al.title.slice(0, 200),
            risk_score: al.risk_score,
            severity: al.severity,
            primary_account_id: al.primary_account_id,
            related_account_ids: al.related_account_ids.slice(0, 25),
            related_transaction_ids: al.related_transaction_ids.slice(0, 25),
            detection_reason: al.detection_reason.slice(0, 1400),
            status: al.status,
            detected_at: al.detected_at,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      // Investigation Cases
      for (const c of payload.cases) {
        ops.push({
          collectionName: 'investigations',
          docId: `${uid}_${c.case_id}`,
          data: {
            ownerId: uid,
            case_id: c.case_id,
            branch_id: c.branch_id,
            title: c.title.slice(0, 200),
            status: c.status,
            priority: c.priority,
            primary_account_id: c.primary_account_id,
            linked_alert_ids: c.linked_alert_ids.slice(0, 25),
            linked_account_ids: c.linked_account_ids.slice(0, 25),
            linked_transaction_ids: c.linked_transaction_ids.slice(0, 25),
            summary: c.summary.slice(0, 1900),
            assigned_investigator: c.assigned_investigator.slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      // Representative & Suspicious Transactions batch
      for (const tx of payload.transactionsSampleForClientBatch) {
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
            merchant_id: tx.merchant_id || '',
            beneficiary_id: tx.beneficiary_id || '',
            amount: tx.amount,
            currency: 'INR',
            transaction_type: tx.transaction_type,
            channel: tx.channel,
            timestamp: tx.timestamp,
            device_id: tx.device_id,
            location: tx.location.slice(0, 120),
            status: tx.status,
            balance_before: tx.balance_before,
            balance_after: tx.balance_after,
            risk_score: tx.risk_score,
            is_suspicious: tx.is_suspicious,
            flag_reasons: (tx.flag_reasons || []).slice(0, 8),
            createdAt: serverTimestamp(),
          },
        });
      }

      const CHUNK_SIZE = 400;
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
          handleFirestoreError(err, OperationType.WRITE, slice[0]?.collectionName ?? 'branches');
        }
        onProgress?.({
          phase: `Committed Cloud Firestore batch ${c + 1} of ${totalChunks}...`,
          completedBatches: c + 2,
          totalBatches: totalChunks + 2,
          percent: Math.min(98, Math.round(((c + 2) / (totalChunks + 2)) * 100)),
          recordsProcessed: Math.min(ops.length, (c + 1) * CHUNK_SIZE),
        });
      }

      firestoreWritten = true;
    } catch (err) {
      console.warn('[EvidenceOS Firestore Seeder] Non-fatal client batch sync notice:', err);
    }
  }

  onProgress?.({
    phase: 'Completed dataset seeding, graph construction, and fraud risk scoring.',
    completedBatches: 10,
    totalBatches: 10,
    percent: 100,
    recordsProcessed: 6370,
  });

  return {
    alreadyExisted: false,
    message: seedData.message,
    firestoreWritten,
    overview: seedData,
  };
}

export async function syncCaseToFirestore(caseRecord: InvestigationCaseRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = `${user.uid}_${caseRecord.case_id}`;
  try {
    await setDoc(doc(db, 'investigations', docId), {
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
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `investigations/${docId}`);
  }
}

export async function syncAlertStatusToFirestore(alert: FraudAlertRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = `${user.uid}_${alert.alert_id}`;
  try {
    await setDoc(doc(db, 'fraud_alerts', docId), {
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
