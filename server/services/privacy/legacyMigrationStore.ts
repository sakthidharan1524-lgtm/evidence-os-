import {
  LegacyQuarantinedRecord,
  RetentionPolicyConfig,
} from '../../../src/types/evidenceos';

/**
 * Non-Destructive Legacy WhatsApp Migration, Retention Policy & Authorized Deletion Store.
 *
 * Historical WhatsApp records (e.g., DOC003 from earlier EvidenceOS versions) are NOT silently
 * deleted and are strictly blocked from active extraction, graph construction, findings, and AI agents.
 * They are quarantined here for explicit compliance disposition (archive compliance receipt or authorized purge).
 */

export interface GovernanceAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  target: string;
  outcome: string;
  detail: string;
}

let activeRetentionPolicy: RetentionPolicyConfig = {
  defaultRetentionDays: 365,
  autoRedactPersonalIdentifiers: true,
  requireSubmitterAuthorization: true,
  restrictRawDocumentToPrivilegedRoles: true,
  updatedAt: '2026-11-20T09:00:00Z',
  updatedBy: 'system-privacy-baseline',
};

const quarantinedLegacyRecords: LegacyQuarantinedRecord[] = [
  {
    recordId: 'LEG-WA-DOC003',
    originalDocumentId: 'DOC003',
    businessId: 'kaveri_textiles',
    legacySourceType: 'whatsapp_chat_export',
    fileNameMasked: 'WhatsApp_***_Nov16.txt (content restricted)',
    ingestedAt: '2026-11-18T09:22:00Z',
    quarantinedAt: '2026-11-20T09:00:00Z',
    processingRestricted: true,
    retentionStatus: 'quarantined_pending_disposition',
    quarantineReason:
      'WhatsApp chat ingestion decommissioned under EvidenceOS Privacy Policy. Excluded from OCR, graph traversal, findings, and all 5 AI agents pending authorized retention disposition.',
  },
];

// Tracks document IDs explicitly deleted via authorized retention/deletion workflow in this runtime
const deletedDocumentIds = new Set<string>();

const governanceAuditLog: GovernanceAuditEntry[] = [
  {
    id: 'GOV-AUD-001',
    timestamp: '2026-11-20T09:00:00Z',
    actor: 'system-privacy-baseline',
    role: 'admin',
    action: 'LEGACY_WHATSAPP_QUARANTINED',
    target: 'DOC003',
    outcome: 'PROCESSING_RESTRICTED',
    detail:
      'Migrated historical WhatsApp record DOC003 out of active EvidenceOS graph, findings, and AI pipelines into non-destructive quarantine awaiting authorized disposition.',
  },
];

export function getRetentionPolicy(): RetentionPolicyConfig {
  return { ...activeRetentionPolicy };
}

export function updateRetentionPolicy(
  updates: Partial<Pick<
    RetentionPolicyConfig,
    | 'defaultRetentionDays'
    | 'autoRedactPersonalIdentifiers'
    | 'requireSubmitterAuthorization'
    | 'restrictRawDocumentToPrivilegedRoles'
  >>,
  actor: { userId: string; role: string }
): RetentionPolicyConfig {
  const days =
    typeof updates.defaultRetentionDays === 'number' && Number.isFinite(updates.defaultRetentionDays)
      ? Math.max(30, Math.min(2555, Math.round(updates.defaultRetentionDays)))
      : activeRetentionPolicy.defaultRetentionDays;

  activeRetentionPolicy = {
    defaultRetentionDays: days,
    autoRedactPersonalIdentifiers:
      updates.autoRedactPersonalIdentifiers !== undefined
        ? Boolean(updates.autoRedactPersonalIdentifiers)
        : activeRetentionPolicy.autoRedactPersonalIdentifiers,
    requireSubmitterAuthorization:
      updates.requireSubmitterAuthorization !== undefined
        ? Boolean(updates.requireSubmitterAuthorization)
        : activeRetentionPolicy.requireSubmitterAuthorization,
    restrictRawDocumentToPrivilegedRoles:
      updates.restrictRawDocumentToPrivilegedRoles !== undefined
        ? Boolean(updates.restrictRawDocumentToPrivilegedRoles)
        : activeRetentionPolicy.restrictRawDocumentToPrivilegedRoles,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.userId,
  };

  appendGovernanceAudit({
    actor: actor.userId,
    role: actor.role,
    action: 'RETENTION_POLICY_UPDATED',
    target: 'workspace_retention_policy',
    outcome: `RETENTION_${days}D`,
    detail: `Updated retention to ${days} days; auto-redaction=${activeRetentionPolicy.autoRedactPersonalIdentifiers}; raw-access-restricted=${activeRetentionPolicy.restrictRawDocumentToPrivilegedRoles}.`,
  });

  return getRetentionPolicy();
}

export function listLegacyQuarantinedRecords(businessId?: string): LegacyQuarantinedRecord[] {
  return quarantinedLegacyRecords
    .filter((r) => !businessId || r.businessId === businessId)
    .map((r) => ({ ...r }));
}

export function applyLegacyRecordDisposition(params: {
  recordId: string;
  disposition: 'archive_compliance_receipt' | 'purge_authorized';
  note: string;
  actor: { userId: string; role: string };
}): LegacyQuarantinedRecord | null {
  const rec = quarantinedLegacyRecords.find((r) => r.recordId === params.recordId);
  if (!rec) return null;

  rec.retentionStatus =
    params.disposition === 'archive_compliance_receipt'
      ? 'archived_compliance_receipt'
      : 'purged_authorized';
  rec.dispositionAt = new Date().toISOString();
  rec.dispositionBy = params.actor.userId;
  rec.dispositionNote =
    params.note.trim() ||
    (params.disposition === 'archive_compliance_receipt'
      ? 'Metadata-only compliance receipt archived; raw message body remains restricted.'
      : 'Authorized permanent purge of historical WhatsApp record executed.');

  appendGovernanceAudit({
    actor: params.actor.userId,
    role: params.actor.role,
    action:
      params.disposition === 'archive_compliance_receipt'
        ? 'LEGACY_WHATSAPP_ARCHIVED'
        : 'LEGACY_WHATSAPP_PURGED',
    target: `${rec.recordId} (${rec.originalDocumentId})`,
    outcome: rec.retentionStatus.toUpperCase(),
    detail: rec.dispositionNote,
  });

  return { ...rec };
}

export function markDocumentDeleted(
  documentId: string,
  businessId: string,
  reason: string,
  actor: { userId: string; role: string }
): void {
  deletedDocumentIds.add(documentId);
  appendGovernanceAudit({
    actor: actor.userId,
    role: actor.role,
    action: 'AUTHORIZED_DOCUMENT_DELETED',
    target: `${documentId} (${businessId})`,
    outcome: 'CASCADE_PURGED',
    detail: `Deleted document ${documentId} and purged associated extracted records, graph links, and derived references. Reason: ${reason}`,
  });
}

export function isDocumentDeleted(documentId: string): boolean {
  return deletedDocumentIds.has(documentId);
}

export function listDeletedDocumentIds(): string[] {
  return Array.from(deletedDocumentIds);
}

export function appendGovernanceAudit(entry: Omit<GovernanceAuditEntry, 'id' | 'timestamp'>): GovernanceAuditEntry {
  const full: GovernanceAuditEntry = {
    id: `GOV-AUD-${Date.now().toString(36).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  governanceAuditLog.unshift(full);
  if (governanceAuditLog.length > 200) governanceAuditLog.length = 200;
  return full;
}

export function listGovernanceAuditEntries(): GovernanceAuditEntry[] {
  return governanceAuditLog.map((e) => ({ ...e }));
}
