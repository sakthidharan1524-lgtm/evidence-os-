/**
 * Column descriptors and cell-formatting helpers for browsing each
 * Cloud Firestore branch collection in the Dataset Explorer table.
 */

import { AuditSectionName, FirestoreBranchCollectionName } from '../../../services/firestoreBranchService';
import { formatIndianNumber, formatINRCompact, truncateText } from '../../../utils/formatters';

export interface CollectionColumnDef {
  key: string;
  label: string;
  align?: 'right';
}

export const AUDIT_SECTIONS: ReadonlyArray<'ALL' | AuditSectionName> = [
  'ALL',
  'Branch Identity',
  'Collection Counts',
  'Dashboard KPIs',
  'Alert Severities',
  'Account Types',
  'Channel Breakdown',
  'Risk Distribution',
  'Volume Timeline',
  'Alerts Parity',
  'Accounts Parity',
  'Merchants Parity',
  'Cases Parity',
];

const CURRENCY_KEYS = new Set(['amount', 'current_balance', 'total_volume']);

const COLLECTION_COLUMNS: Record<FirestoreBranchCollectionName, CollectionColumnDef[]> = {
  accounts: [
    { key: 'account_id', label: 'Account ID' },
    { key: 'customer_name', label: 'Customer Name' },
    { key: 'account_type', label: 'Type' },
    { key: 'current_balance', label: 'Balance (₹)', align: 'right' },
    { key: 'risk_score', label: 'Risk', align: 'right' },
    { key: 'risk_level', label: 'Level' },
    { key: 'status', label: 'Status' },
  ],
  transactions: [
    { key: 'transaction_id', label: 'Tx ID' },
    { key: 'sender_account_id', label: 'Sender' },
    { key: 'receiver_account_id', label: 'Receiver' },
    { key: 'amount', label: 'Amount (₹)', align: 'right' },
    { key: 'channel', label: 'Channel' },
    { key: 'risk_score', label: 'Risk', align: 'right' },
    { key: 'is_suspicious', label: 'Suspicious' },
    { key: 'status', label: 'Status' },
  ],
  merchants: [
    { key: 'merchant_id', label: 'Merchant ID' },
    { key: 'merchant_name', label: 'Merchant Name' },
    { key: 'category', label: 'Category' },
    { key: 'total_volume', label: 'Volume (₹)', align: 'right' },
    { key: 'transaction_count', label: 'Txns', align: 'right' },
    { key: 'risk_score', label: 'Risk', align: 'right' },
    { key: 'risk_level', label: 'Level' },
  ],
  fraud_alerts: [
    { key: 'alert_id', label: 'Alert ID' },
    { key: 'title', label: 'Alert Title' },
    { key: 'primary_account_id', label: 'Primary Account' },
    { key: 'risk_score', label: 'Risk', align: 'right' },
    { key: 'severity', label: 'Severity' },
    { key: 'status', label: 'Status' },
  ],
  devices: [
    { key: 'device_id', label: 'Device ID' },
    { key: 'device_type', label: 'Type' },
    { key: 'os_version', label: 'OS' },
    { key: 'primary_location', label: 'Location' },
    { key: 'linked_account_count', label: 'Linked Accs', align: 'right' },
    { key: 'risk_score', label: 'Risk', align: 'right' },
  ],
  beneficiaries: [
    { key: 'beneficiary_id', label: 'Beneficiary ID' },
    { key: 'beneficiary_name', label: 'Name' },
    { key: 'bank_name', label: 'Bank' },
    { key: 'city', label: 'City' },
    { key: 'linked_account_count', label: 'Linked Accs', align: 'right' },
    { key: 'risk_score', label: 'Risk', align: 'right' },
  ],
  investigations: [
    { key: 'case_id', label: 'Case ID' },
    { key: 'title', label: 'Title' },
    { key: 'primary_account_id', label: 'Account' },
    { key: 'priority', label: 'Priority' },
    { key: 'status', label: 'Status' },
    { key: 'assigned_investigator', label: 'Investigator' },
  ],
  investigation_notes: [
    { key: 'note_id', label: 'Note ID' },
    { key: 'case_id', label: 'Case ID' },
    { key: 'author', label: 'Author' },
    { key: 'note_text', label: 'Note' },
  ],
  branches: [
    { key: 'branch_id', label: 'Branch ID' },
    { key: 'branch_name', label: 'Branch Name' },
    { key: 'ifsc_code', label: 'IFSC' },
    { key: 'total_accounts', label: 'Accounts', align: 'right' },
    { key: 'total_transactions', label: 'Transactions', align: 'right' },
    { key: 'total_merchants', label: 'Merchants', align: 'right' },
  ],
  dataset_metadata: [
    { key: 'dataset_id', label: 'Dataset ID' },
    { key: 'version', label: 'Version' },
    { key: 'seed', label: 'Seed', align: 'right' },
    { key: 'account_count', label: 'Accounts', align: 'right' },
    { key: 'transaction_count', label: 'Transactions', align: 'right' },
    { key: 'alert_count', label: 'Alerts', align: 'right' },
  ],
  simulation_runs: [
    { key: 'run_id', label: 'Run ID' },
    { key: 'scenario_type', label: 'Scenario' },
    { key: 'injected_transaction_count', label: 'Injected Tx', align: 'right' },
    { key: 'detected_alert_count', label: 'Detected Alerts', align: 'right' },
    { key: 'max_risk_score', label: 'Max Risk', align: 'right' },
  ],
};

export function getSummaryColumns(
  collectionName: FirestoreBranchCollectionName
): CollectionColumnDef[] {
  return COLLECTION_COLUMNS[collectionName];
}

export function formatFirestoreCellValue(key: string, val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'YES' : 'NO';
  if (typeof val === 'number') {
    return CURRENCY_KEYS.has(key) ? formatINRCompact(val) : formatIndianNumber(val);
  }
  return truncateText(String(val), 70);
}
