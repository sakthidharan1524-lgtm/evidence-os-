/**
 * EvidenceOS — Deterministic Dataset Remediation & Record Correction Service
 *
 * Applies analyst-approved alert remediations and direct entity corrections
 * onto the live operational branch dataset before fraud re-detection runs.
 */

import {
  FOREIGN_PROXY_DEVICE_ID,
  GeneratedBranchDataset,
  SHARED_EMULATOR_DEVICE_ID,
} from '../../../shared/branchDatasetGenerator';
import type {
  BankAccountRecord,
  BankTransactionRecord,
  FraudAlertRecord,
} from '../../../shared/branchIntelligenceTypes';

const VALID_TX_STATUSES = new Set(['COMPLETED', 'FAILED', 'PENDING', 'REVERSED']);
const VALID_ACCOUNT_STATUSES = new Set(['ACTIVE', 'DORMANT', 'RESTRICTED', 'UNDER_REVIEW']);
const VALID_KYC_STATUSES = new Set(['VERIFIED', 'PENDING_REKYC', 'ENHANCED_DUE_DILIGENCE']);

export interface DatasetRecordCorrectionParams {
  entityType: 'transaction' | 'account' | 'merchant';
  entityId: string;
  updates: {
    status?: string;
    kyc_status?: string;
    registered_device_id?: string;
    current_balance?: number;
    amount?: number;
    device_id?: string;
  };
  reason?: string;
}

export function applyAlertRemediationToDataset(
  rawDataset: GeneratedBranchDataset,
  targetAlert: FraudAlertRecord,
  analystNote?: string
): { resolvedAlert: FraudAlertRecord; actionsApplied: string[] } {
  const actionsApplied: string[] = [];
  const txIdSet = new Set(targetAlert.related_transaction_ids);
  let reversedCount = 0;

  for (const tx of rawDataset.transactions) {
    if (txIdSet.has(tx.transaction_id) && tx.status !== 'REVERSED') {
      tx.status = 'REVERSED';
      reversedCount++;
    }
  }
  if (reversedCount > 0) {
    actionsApplied.push(
      `Reversed ${reversedCount} flagged transaction(s) in branch ledger (status -> REVERSED)`
    );
  }

  const primaryAcc = rawDataset.accounts.find(
    (a) => a.account_id === targetAlert.primary_account_id
  );

  if (targetAlert.alert_category === 'ACCOUNT_TAKEOVER') {
    if (primaryAcc) {
      primaryAcc.current_balance += targetAlert.total_flagged_amount;
      primaryAcc.kyc_status = 'VERIFIED';
      primaryAcc.status = 'ACTIVE';
      actionsApplied.push(
        `Restored drained balance of ₹${targetAlert.total_flagged_amount.toLocaleString('en-IN')} to victim account ${primaryAcc.account_id}`
      );
    }
    const devId = targetAlert.device_id || FOREIGN_PROXY_DEVICE_ID;
    for (const tx of rawDataset.transactions) {
      if (txIdSet.has(tx.transaction_id) && tx.device_id === devId && primaryAcc) {
        tx.device_id = primaryAcc.registered_device_id;
      }
    }
    actionsApplied.push(
      `Revoked unauthorized foreign proxy session (${devId}) and restored registered device binding`
    );
  } else if (targetAlert.alert_category === 'SHARED_DEVICE_IDENTITY') {
    const devId = targetAlert.device_id || SHARED_EMULATOR_DEVICE_ID;
    let unlinkedAccounts = 0;
    const maxNormalDevs = Math.max(1, rawDataset.devices.length - 2);
    targetAlert.related_account_ids.forEach((accId, idx) => {
      const acc = rawDataset.accounts.find((a) => a.account_id === accId);
      if (acc) {
        const replacementDevId = `DEV-CBE-${String((idx % maxNormalDevs) + 1).padStart(3, '0')}`;
        if (acc.registered_device_id === devId) {
          acc.registered_device_id = replacementDevId;
        }
        acc.kyc_status = 'ENHANCED_DUE_DILIGENCE';
        unlinkedAccounts++;
      }
    });
    for (const tx of rawDataset.transactions) {
      if (txIdSet.has(tx.transaction_id)) {
        const sender = rawDataset.accounts.find((a) => a.account_id === tx.sender_account_id);
        if (sender) {
          tx.device_id = sender.registered_device_id;
        }
      }
    }
    actionsApplied.push(
      `Unlinked shared emulator device ${devId} across ${unlinkedAccounts} accounts and enforced Enhanced Due Diligence`
    );
  } else if (primaryAcc) {
    primaryAcc.status = 'RESTRICTED';
    primaryAcc.kyc_status = 'ENHANCED_DUE_DILIGENCE';
    actionsApplied.push(
      `Restricted primary account ${primaryAcc.account_id} (status -> RESTRICTED, kyc_status -> ENHANCED_DUE_DILIGENCE)`
    );
  }

  const now = new Date().toISOString();
  const resolvedAlert: FraudAlertRecord = {
    ...targetAlert,
    status: 'RESOLVED',
    remediated_at: now,
    resolution_note:
      analystNote?.trim() ||
      `Dataset anomaly corrected and ${reversedCount} flagged transaction(s) reversed in branch ledger.`,
    remediation_actions_applied: actionsApplied,
  };

  return { resolvedAlert, actionsApplied };
}

export function applyRecordCorrectionToDataset(
  rawDataset: GeneratedBranchDataset,
  params: DatasetRecordCorrectionParams
): { updatedEntity: unknown; summary: string } | null {
  const id = params.entityId.trim().toUpperCase();

  if (params.entityType === 'transaction') {
    const tx = rawDataset.transactions.find((t) => t.transaction_id === id);
    if (!tx) return null;
    if (params.updates.status && VALID_TX_STATUSES.has(params.updates.status)) {
      tx.status = params.updates.status as BankTransactionRecord['status'];
    }
    if (typeof params.updates.amount === 'number' && params.updates.amount > 0) {
      tx.amount = params.updates.amount;
    }
    if (typeof params.updates.device_id === 'string' && params.updates.device_id.trim()) {
      tx.device_id = params.updates.device_id.trim().toUpperCase();
    }
    return {
      updatedEntity: tx,
      summary: `Updated transaction ${tx.transaction_id} (status: ${tx.status}, amount: ₹${tx.amount.toLocaleString('en-IN')}) and recomputed branch network graph.`,
    };
  }

  if (params.entityType === 'account') {
    const acc = rawDataset.accounts.find((a) => a.account_id === id);
    if (!acc) return null;
    if (params.updates.status && VALID_ACCOUNT_STATUSES.has(params.updates.status)) {
      acc.status = params.updates.status as BankAccountRecord['status'];
    }
    if (params.updates.kyc_status && VALID_KYC_STATUSES.has(params.updates.kyc_status)) {
      acc.kyc_status = params.updates.kyc_status as BankAccountRecord['kyc_status'];
    }
    if (
      typeof params.updates.registered_device_id === 'string' &&
      params.updates.registered_device_id.trim()
    ) {
      acc.registered_device_id = params.updates.registered_device_id.trim().toUpperCase();
    }
    if (typeof params.updates.current_balance === 'number' && params.updates.current_balance >= 0) {
      acc.current_balance = params.updates.current_balance;
    }
    return {
      updatedEntity: acc,
      summary: `Updated account ${acc.account_id} (status: ${acc.status}, KYC: ${acc.kyc_status}) and recomputed branch network graph.`,
    };
  }

  const mer = rawDataset.merchants.find((m) => m.merchant_id === id);
  if (!mer) return null;
  const settleAcc = rawDataset.accounts.find((a) => a.account_id === mer.settlement_account_id);
  if (settleAcc && params.updates.status && VALID_ACCOUNT_STATUSES.has(params.updates.status)) {
    settleAcc.status = params.updates.status as BankAccountRecord['status'];
    settleAcc.kyc_status = 'ENHANCED_DUE_DILIGENCE';
  }
  return {
    updatedEntity: mer,
    summary: `Updated merchant ${mer.merchant_id} settlement controls (${mer.settlement_account_id}) and recomputed branch network graph.`,
  };
}
