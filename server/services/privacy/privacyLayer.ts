import {
  AccessRole,
  DocumentCategory,
  DocumentPrivacyMetadata,
  EvidenceDocumentItem,
  PiiCategory,
  PiiRedactionFinding,
} from '../../../src/types/evidenceos';

/**
 * EvidenceOS Privacy, Authorization & Data Minimisation Layer
 *
 * Enforces:
 * 1. Complete rejection of WhatsApp chat ingestion (exports, categories, webhook payloads).
 * 2. Explicit submitter authorization & declared business-analysis purpose validation.
 * 3. Role-Based Access Control (RBAC) & workspace/business boundary isolation.
 * 4. Personal Information (PII) detection and business-preserving redaction before OCR/AI agents.
 */

export const SUPPORTED_BUSINESS_CATEGORIES: ReadonlySet<DocumentCategory> = new Set<DocumentCategory>([
  'financial_statements',
  'banking_documents',
  'gst_tax_documents',
  'transaction_documents',
  'registration_documents',
  'credit_history_documents',
]);

export const DECLARED_PROCESSING_PURPOSES: ReadonlyArray<{ id: string; label: string }> = [
  {
    id: 'financial_evidence_verification',
    label: 'Business financial evidence verification & reconciliation',
  },
  {
    id: 'credit_readiness_assessment',
    label: 'Indicative credit readiness & cash-flow assessment',
  },
  {
    id: 'transaction_anomaly_investigation',
    label: 'Transaction integrity & counterparty reconciliation audit',
  },
  {
    id: 'operational_expense_substantiation',
    label: 'Operational expense, utility, rental & supplier contract verification',
  },
];

export interface RequestActorContext {
  userId: string;
  role: AccessRole;
  businessId: string;
}

export function extractActorContext(headers: Record<string, unknown>, fallbackBusinessId = 'kaveri_textiles'): RequestActorContext {
  const rawRole = String(headers['x-evidenceos-role'] || 'analyst').toLowerCase().trim();
  const role: AccessRole =
    rawRole === 'admin' || rawRole === 'reviewer' || rawRole === 'analyst' ? rawRole : 'analyst';
  const rawUser = String(headers['x-evidenceos-user'] || 'authorized-analyst').trim().slice(0, 128);
  const rawBiz = String(headers['x-evidenceos-business-id'] || fallbackBusinessId)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);

  return {
    userId: rawUser || 'authorized-analyst',
    role,
    businessId: rawBiz || fallbackBusinessId,
  };
}

export function assertWorkspaceAccess(
  actor: RequestActorContext,
  targetBusinessId: string,
  action: 'read' | 'read_raw' | 'upload' | 'delete' | 'investigate' | 'manage_policy'
): { allowed: true } | { allowed: false; status: number; error: string } {
  const normalizedTarget = String(targetBusinessId || '').trim();
  if (normalizedTarget && actor.businessId && normalizedTarget !== actor.businessId && actor.role !== 'admin') {
    return {
      allowed: false,
      status: 403,
      error: `Cross-business access denied: actor scoped to "${actor.businessId}" cannot access "${normalizedTarget}".`,
    };
  }

  if (actor.role === 'reviewer') {
    if (action === 'upload' || action === 'delete' || action === 'read_raw' || action === 'manage_policy') {
      return {
        allowed: false,
        status: 403,
        error: `Role "reviewer" is not authorized for "${action}". Elevated analyst or admin permissions are required.`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Detects WhatsApp chat exports, WhatsApp-tagged categories, or WhatsApp message formats.
 * WhatsApp ingestion is permanently decommissioned under EvidenceOS privacy policy.
 */
export function detectProhibitedWhatsAppPayload(params: {
  fileName?: string;
  category?: string;
  subcategory?: string;
  textContent?: string;
}): { prohibited: boolean; reason?: string } {
  const cat = String(params.category || '').toLowerCase().trim();
  const sub = String(params.subcategory || '').toLowerCase().trim();
  const name = String(params.fileName || '').toLowerCase().trim();
  const text = String(params.textContent || '');

  if (cat === 'communication' || cat.includes('whatsapp') || sub.includes('whatsapp')) {
    return {
      prohibited: true,
      reason:
        'WhatsApp chat ingestion has been permanently removed from EvidenceOS. Please upload authorized business documents (invoices, bank statements, GST records, utility/operational bills, or contracts).',
    };
  }

  if (/whatsapp|wa_chat|_chat\.txt/i.test(name)) {
    return {
      prohibited: true,
      reason:
        'WhatsApp export files are blocked by EvidenceOS privacy policy. Upload official business transaction or financial records instead.',
    };
  }

  // Detect standard WhatsApp .txt export format headers or timestamps
  const whatsappTextSignatures = [
    /messages and calls are end-to-end encrypted/i,
    /wamid\.[a-zA-Z0-9_-]{8,}/,
    /^\s*\[\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?\]\s*[^:\n]{1,50}:/im,
    /^\s*\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}\s*(?:am|pm)?\s*-\s*[^:\n]{1,50}:/im,
  ];
  if (text && whatsappTextSignatures.some((rx) => rx.test(text))) {
    return {
      prohibited: true,
      reason:
        'Private messaging / WhatsApp chat export content detected and rejected. EvidenceOS only processes authorized business financial, transaction, and operational documents.',
    };
  }

  return { prohibited: false };
}

export function validateUploadAuthorization(params: {
  category: string;
  authorizedBySubmitter: unknown;
  processingPurpose: unknown;
}): { valid: true; category: DocumentCategory; purpose: string } | { valid: false; status: number; error: string } {
  const isAuthorized =
    params.authorizedBySubmitter === true ||
    params.authorizedBySubmitter === 'true' ||
    params.authorizedBySubmitter === '1';

  if (!isAuthorized) {
    return {
      valid: false,
      status: 403,
      error:
        'Processing authorization required: submitter must explicitly confirm legal authorization to upload and process this business document.',
    };
  }

  const purpose = String(params.processingPurpose || '').trim();
  if (purpose.length < 5 || purpose.length > 240) {
    return {
      valid: false,
      status: 400,
      error:
        'A declared business processing purpose (5–240 characters) is required prior to evidence ingestion.',
    };
  }

  const normalizedCat = String(params.category || '').trim() as DocumentCategory;
  if (!SUPPORTED_BUSINESS_CATEGORIES.has(normalizedCat)) {
    return {
      valid: false,
      status: 400,
      error: `Unsupported document category "${normalizedCat}". Use financial_statements, banking_documents, gst_tax_documents, transaction_documents, registration_documents, or credit_history_documents.`,
    };
  }

  return { valid: true, category: normalizedCat, purpose };
}

export interface PiiScanAndRedactResult {
  redactedText: string;
  containsPersonalInfo: boolean;
  detectedPiiTypes: PiiCategory[];
  redactedFieldCount: number;
  findings: PiiRedactionFinding[];
}

/**
 * Deterministic Personal Information Detector & Business-Preserving Redactor.
 * - Masks unnecessary personal identifiers (personal phones, personal emails, residential addresses,
 *   Aadhaar / personal government IDs, full individual bank accounts, employee personal fields).
 * - Preserves business-critical verification tokens (15-char GSTIN, Udyam IDs, invoice IDs,
 *   NEFT/UTR references, masked account last-4 digits, and financial figures).
 */
export function scanAndMinimizePersonalData(
  inputText: string,
  options?: { applyRedaction?: boolean }
): PiiScanAndRedactResult {
  const applyRedaction = options?.applyRedaction !== false;
  let text = String(inputText || '');
  const findingsMap = new Map<PiiCategory, PiiRedactionFinding>();

  const recordFinding = (
    category: PiiCategory,
    label: string,
    sampleMasked: string,
    action: PiiRedactionFinding['action'] = 'masked'
  ) => {
    const prev = findingsMap.get(category);
    if (prev) {
      prev.count += 1;
    } else {
      findingsMap.set(category, {
        category,
        label,
        count: 1,
        sampleMasked,
        action,
      });
    }
  };

  // 1. Government IDs: Aadhaar (12 digits spaced or dashed, e.g. 4219 8812 3401)
  const aadhaarRx = /\b(?:\d{4}[\s-]\d{4}[\s-]\d{4})\b/g;
  text = text.replace(aadhaarRx, (match) => {
    const last4 = match.slice(-4);
    const masked = `XXXX-XXXX-${last4}`;
    recordFinding('government_id', 'Aadhaar / Government ID', masked);
    return applyRedaction ? `[REDACTED_GOV_ID:${masked}]` : match;
  });

  // 2. Personal PAN (10-char PAN where 4th char is 'P' = Individual/Person; preserve Company 'C' / Firm 'F' or mask mid chars)
  // Note: Does NOT match inside 15-char GSTIN because of negative lookbehind/lookahead for alphanumeric chars
  const personalPanRx = /(?<![A-Z0-9])[A-Z]{3}P[A-Z]\d{4}[A-Z](?![A-Z0-9])/g;
  text = text.replace(personalPanRx, (match) => {
    const masked = `${match.slice(0, 2)}XXXXX${match.slice(-2)}`;
    recordFinding('government_id', 'Personal PAN Identifier', masked);
    return applyRedaction ? `[REDACTED_PERSONAL_PAN:${masked}]` : match;
  });

  // 3. Personal Phone Numbers (+91 or 10-digit mobile numbers starting 6-9, not inside GSTIN/account/invoice codes)
  const phoneRx = /(?<![A-Z0-9/])(?:\+91[\s-]?|0)?([6-9]\d{9})(?![A-Z0-9])/g;
  text = text.replace(phoneRx, (match, digits: string) => {
    const masked = `XXXXXX${digits.slice(-4)}`;
    recordFinding('personal_phone', 'Personal Mobile / Phone Number', masked);
    return applyRedaction ? `[REDACTED_PHONE:${masked}]` : match;
  });

  // 4. Personal Email Addresses (gmail, yahoo, outlook, hotmail, icloud, live, rediffmail, protonmail)
  const personalEmailRx =
    /\b([a-zA-Z0-9._%+-]+)@(gmail\.com|yahoo\.com|yahoo\.co\.in|outlook\.com|hotmail\.com|icloud\.com|rediffmail\.com|protonmail\.com|live\.com)\b/gi;
  text = text.replace(personalEmailRx, (match, local: string, domain: string) => {
    const masked = `${local.slice(0, 2)}***@${domain.toLowerCase()}`;
    recordFinding('personal_email', 'Personal Email Address', masked);
    return applyRedaction ? `[REDACTED_EMAIL:${masked}]` : match;
  });

  // 5. Individual Bank Account Numbers (11–18 continuous digits, typically labelled Account / A/c / Acct)
  const bankAcctRx = /\b(A\/c|Account\s*(?:No\.?|Number)?|Acct\.?)\s*[:#-]?\s*(\d{9,18})\b/gi;
  text = text.replace(bankAcctRx, (match, prefix: string, acctNum: string) => {
    const last4 = acctNum.slice(-4);
    const masked = `${prefix} XXXXXX${last4}`;
    recordFinding('individual_bank_account', 'Bank Account Number (minimized to last 4)', `XXXXXX${last4}`);
    return applyRedaction ? masked : match;
  });

  // 6. Residential / Home Addresses (explicit residential markers)
  const residentialRx =
    /\b(?:Residential\s+Address|Home\s+Address|Residence|Flat\s*No\.?|House\s*No\.?|S\/o|D\/o|W\/o)\s*[:#-]?\s*([^\n;]{6,90})/gi;
  text = text.replace(residentialRx, (match) => {
    const masked = '[REDACTED_RESIDENTIAL_ADDRESS]';
    recordFinding('residential_address', 'Residential / Home Address', masked);
    return applyRedaction ? masked : match;
  });

  // 7. Employee Personal Info (DOB, UAN, PF No, Personal Emergency Contact)
  const employeePiiRx =
    /\b(?:Date\s+of\s+Birth|DOB|UAN|PF\s*Number|Emergency\s+Contact|Employee\s+Home)\s*[:#-]?\s*([^\n;,]{4,45})/gi;
  text = text.replace(employeePiiRx, (match, _val: string) => {
    const masked = '[REDACTED_EMPLOYEE_PII]';
    recordFinding('employee_personal_info', 'Employee Personal Information', masked);
    return applyRedaction ? masked : match;
  });

  const findings = Array.from(findingsMap.values());
  const redactedFieldCount = findings.reduce((acc, f) => acc + f.count, 0);

  return {
    redactedText: text,
    containsPersonalInfo: findings.length > 0,
    detectedPiiTypes: findings.map((f) => f.category),
    redactedFieldCount,
    findings,
  };
}

export function buildDocumentPrivacyMetadata(params: {
  authorizedBy: string;
  processingPurpose: string;
  containsThirdPartyPiiDeclared: boolean;
  scanResult: PiiScanAndRedactResult;
  retentionPolicyDays: number;
  applyRedaction: boolean;
}): DocumentPrivacyMetadata {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + params.retentionPolicyDays * 24 * 60 * 60 * 1000);
  return {
    authorizationConfirmed: true,
    authorizedBy: params.authorizedBy,
    authorizedAt: now.toISOString(),
    processingPurpose: params.processingPurpose,
    containsThirdPartyPii: params.containsThirdPartyPiiDeclared || params.scanResult.containsPersonalInfo,
    detectedPiiTypes: params.scanResult.detectedPiiTypes,
    redactedFieldCount: params.applyRedaction ? params.scanResult.redactedFieldCount : 0,
    redactionApplied: params.applyRedaction && params.scanResult.redactedFieldCount > 0,
    redactionFindings: params.scanResult.findings,
    retentionPolicyDays: params.retentionPolicyDays,
    retentionExpiresAt: expiresAt.toISOString(),
    accessScope: 'workspace_authorized_only',
  };
}

/**
 * Enforces the Privacy Layer before any AI Agent receives workspace evidence.
 * - Filters out restricted/quarantined or prohibited WhatsApp documents.
 * - Minimizes any residual personal identifiers from document summaries, preview text, and records.
 */
export function sanitizeDocumentForAgents(doc: EvidenceDocumentItem): {
  allowed: boolean;
  sanitizedDoc?: EvidenceDocumentItem;
  piiRedactedCount: number;
} {
  if (doc.privacyMetadata?.processingRestricted) {
    return { allowed: false, piiRedactedCount: 0 };
  }
  const prohibitedCheck = detectProhibitedWhatsAppPayload({
    fileName: doc.fileName,
    category: doc.category,
    subcategory: doc.subcategory,
  });
  if (prohibitedCheck.prohibited) {
    return { allowed: false, piiRedactedCount: 0 };
  }

  let totalRedacted = 0;
  const summaryScan = scanAndMinimizePersonalData(doc.extractedSummary, { applyRedaction: true });
  totalRedacted += summaryScan.redactedFieldCount;
  const previewScan = scanAndMinimizePersonalData(doc.previewText, { applyRedaction: true });
  totalRedacted += previewScan.redactedFieldCount;

  const sanitizedRecords = doc.records.map((rec) => {
    const evScan = scanAndMinimizePersonalData(rec.evidenceText, { applyRedaction: true });
    totalRedacted += evScan.redactedFieldCount;
    return {
      ...rec,
      evidenceText: evScan.redactedText,
    };
  });

  return {
    allowed: true,
    piiRedactedCount: totalRedacted,
    sanitizedDoc: {
      ...doc,
      extractedSummary: summaryScan.redactedText,
      previewText: previewScan.redactedText,
      records: sanitizedRecords,
    },
  };
}
