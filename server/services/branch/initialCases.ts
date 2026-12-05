/**
 * EvidenceOS — Initial Investigation Case Seeder
 *
 * Generates starter investigation dossiers linked to the top detected fraud alerts
 * when a branch dataset is seeded or reset.
 */

import {
  DEMO_BRANCH_ID,
  FOREIGN_PROXY_DEVICE_ID,
  SHARED_EMULATOR_DEVICE_ID,
} from '../../../shared/branchDatasetGenerator';
import type {
  FraudAlertRecord,
  InvestigationCaseRecord,
} from '../../../shared/branchIntelligenceTypes';

export function createInitialCases(alerts: FraudAlertRecord[]): InvestigationCaseRecord[] {
  const now = new Date().toISOString();
  if (alerts.length === 0) return [];

  const cases: InvestigationCaseRecord[] = [];

  const muleAlert = alerts.find((a) => a.alert_category === 'MULE_ACCOUNT_NETWORK') ?? alerts[0];
  if (muleAlert) {
    cases.push({
      case_id: 'CASE-CBE-101',
      branch_id: DEMO_BRANCH_ID,
      title: `Mule Ring & 2-Tier Relay Probe: ${muleAlert.primary_account_id}`,
      status: 'Under Review',
      priority: 'Critical',
      primary_account_id: muleAlert.primary_account_id,
      linked_alert_ids: [muleAlert.alert_id],
      linked_account_ids: muleAlert.related_account_ids.slice(0, 12),
      linked_transaction_ids: muleAlert.related_transaction_ids.slice(0, 15),
      summary: muleAlert.detection_reason,
      assigned_investigator: 'N. Soundararajan (Senior Financial Crime Analyst)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-101',
          case_id: 'CASE-CBE-101',
          author: 'N. Soundararajan',
          note_text: `Confirmed 6-feeder fan-in into ${muleAlert.primary_account_id} followed by immediate 98% IMPS/NEFT layering exit. Debit freeze verification initiated pending KYC source-of-funds review.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'EvidenceOS Detection Engine',
          action: 'CASE_INITIALIZED',
          detail: `Auto-generated case from alert ${muleAlert.alert_id} (Risk Score ${muleAlert.risk_score}/100).`,
        },
      ],
    });
  }

  const circularAlert =
    alerts.find((a) => a.alert_category === 'CIRCULAR_TRANSACTION' && a.related_account_ids.length >= 4) ??
    alerts.find((a) => a.alert_category === 'CIRCULAR_TRANSACTION');
  if (circularAlert) {
    cases.push({
      case_id: 'CASE-CBE-102',
      branch_id: DEMO_BRANCH_ID,
      title: `Rapid Circular Layering Investigation: ${circularAlert.primary_account_id}`,
      status: 'Escalated',
      priority: 'Critical',
      primary_account_id: circularAlert.primary_account_id,
      linked_alert_ids: [circularAlert.alert_id],
      linked_account_ids: circularAlert.related_account_ids,
      linked_transaction_ids: circularAlert.related_transaction_ids,
      summary: circularAlert.detection_reason,
      assigned_investigator: 'P. Dharani (Regional AML & FIU Compliance Lead)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-102',
          case_id: 'CASE-CBE-102',
          author: 'P. Dharani',
          note_text: `Directed cycle returned >96% capital within <6 hours across commercial current accounts with no corresponding GST e-way bills. Escalated for statutory STR assessment.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'P. Dharani',
          action: 'STATUS_ESCALATED',
          detail: `Escalated circular transfer ring ${circularAlert.alert_id} to Regional AML Desk.`,
        },
      ],
    });
  }

  const atoAlert = alerts.find((a) => a.alert_category === 'ACCOUNT_TAKEOVER');
  if (atoAlert) {
    cases.push({
      case_id: 'CASE-CBE-103',
      branch_id: DEMO_BRANCH_ID,
      title: `Midnight ATO & Proxy Drain: ${atoAlert.primary_account_id}`,
      status: 'Open',
      priority: 'Critical',
      primary_account_id: atoAlert.primary_account_id,
      linked_alert_ids: [atoAlert.alert_id],
      linked_account_ids: atoAlert.related_account_ids,
      linked_transaction_ids: atoAlert.related_transaction_ids,
      summary: atoAlert.detection_reason,
      assigned_investigator: 'M. Gowtham (Cyber & Digital Channels Specialist)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-103',
          case_id: 'CASE-CBE-103',
          author: 'M. Gowtham',
          note_text: `Foreign proxy ${atoAlert.device_id ?? FOREIGN_PROXY_DEVICE_ID} bypassed customer registered mobile telemetry at 01:40 UTC and drained ₹${atoAlert.total_flagged_amount.toLocaleString('en-IN')}. Customer callback requested.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'EvidenceOS Detection Engine',
          action: 'CASE_OPENED',
          detail: `Flagged device switch to foreign proxy ${atoAlert.device_id ?? FOREIGN_PROXY_DEVICE_ID} on ${atoAlert.primary_account_id}.`,
        },
      ],
    });
  }

  const sharedDevAlert = alerts.find((a) => a.alert_category === 'SHARED_DEVICE_IDENTITY');
  if (sharedDevAlert) {
    cases.push({
      case_id: 'CASE-CBE-104',
      branch_id: DEMO_BRANCH_ID,
      title: `Shared-Emulator Coordinated Identity Ring (${sharedDevAlert.device_id ?? SHARED_EMULATOR_DEVICE_ID})`,
      status: 'Open',
      priority: 'Critical',
      primary_account_id: sharedDevAlert.primary_account_id,
      linked_alert_ids: [sharedDevAlert.alert_id],
      linked_account_ids: sharedDevAlert.related_account_ids.slice(0, 12),
      linked_transaction_ids: sharedDevAlert.related_transaction_ids.slice(0, 15),
      summary: sharedDevAlert.detection_reason,
      assigned_investigator: 'M. Gowtham (Cyber & Digital Channels Specialist)',
      created_at: now,
      updated_at: now,
      notes: [],
      audit_trail: [
        {
          timestamp: now,
          actor: 'EvidenceOS Detection Engine',
          action: 'CASE_OPENED',
          detail: `Detected shared device fingerprint ${sharedDevAlert.device_id ?? SHARED_EMULATOR_DEVICE_ID} operating ${sharedDevAlert.related_account_ids.length} linked accounts.`,
        },
      ],
    });
  }

  const merchAlert = alerts.find((a) => a.alert_category === 'SUSPICIOUS_MERCHANT');
  if (merchAlert) {
    cases.push({
      case_id: 'CASE-CBE-105',
      branch_id: DEMO_BRANCH_ID,
      title: `Collusive Midnight Bullion Merchant Review (${merchAlert.merchant_id ?? 'MER-CBE-019'})`,
      status: 'Under Review',
      priority: 'Critical',
      primary_account_id: merchAlert.primary_account_id,
      linked_alert_ids: [merchAlert.alert_id],
      linked_account_ids: merchAlert.related_account_ids.slice(0, 12),
      linked_transaction_ids: merchAlert.related_transaction_ids.slice(0, 15),
      summary: merchAlert.detection_reason,
      assigned_investigator: 'S. Bhuvaneswari (Merchant Risk & Acquiring Officer)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-104',
          case_id: 'CASE-CBE-105',
          author: 'S. Bhuvaneswari',
          note_text: `Auditing midnight POS/UPI ticket surge and elevated reversal rate on ${merchAlert.merchant_id ?? 'MER-CBE-019'} (settlement ${merchAlert.primary_account_id}). Cross-overlap with mule account detected.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'S. Bhuvaneswari',
          action: 'EDD_INITIATED',
          detail: `Placed settlement account ${merchAlert.primary_account_id} under Enhanced Due Diligence review.`,
        },
      ],
    });
  }

  return cases;
}
