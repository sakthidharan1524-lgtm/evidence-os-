export type PageRoute =
  | 'overview'
  | 'transaction-network'
  | 'fraud-intelligence'
  | 'account-investigation'
  | 'merchant-intelligence'
  | 'investigation-copilot'
  | 'investigation-cases'
  | 'fraud-simulation-lab'
  | 'evaluation-metrics'
  | 'data-management'
  | 'evidence-network'
  | 'document-upload'
  | 'document-verification'
  | 'transaction-investigation'
  | 'ai-investigator'
  | 'reports'
  | 'audit-trail'
  | 'integrations'
  | 'settings'
  | 'help';

export type GraphMode = 'evidence' | 'transactions';

/**
 * Six Financial Evidence Document Categories for multi-source investigation & reconciliation.
 */
export type DocumentCategory =
  | 'financial_statements'
  | 'banking_documents'
  | 'gst_tax_documents'
  | 'transaction_documents'
  | 'registration_documents'
  | 'credit_history_documents';

export type VerificationStatus =
  | 'Extracted'
  | 'Complete'
  | 'Missing Information'
  | 'Unreadable'
  | 'Inconsistent'
  | 'Requires Manual Review'
  | 'Insufficient Evidence';

export type FindingStatus =
  | 'Critical'
  | 'Warning'
  | 'Information'
  | 'Resolved'
  | 'Requires Manual Review';

export type EvidenceVerificationCode =
  | 'CORROBORATED'
  | 'CONTRADICTED'
  | 'INSUFFICIENT_EVIDENCE'
  | 'REQUIRES_MANUAL_REVIEW'
  | 'REQUIRES_RECONCILIATION'
  | 'POSSIBLE_ANOMALY';

/**
 * All 18 required MSME lending Evidence Graph node types.
 */
export type GraphNodeType =
  | 'business'
  | 'financial_statement'
  | 'bank_account'
  | 'bank_transaction'
  | 'customer'
  | 'supplier'
  | 'invoice'
  | 'payment'
  | 'revenue'
  | 'expense'
  | 'liability'
  | 'asset'
  | 'loan'
  | 'lender'
  | 'gst_record'
  | 'tax_filing'
  | 'credit_report'
  | 'reporting_period';

export type GraphRelationshipType =
  | 'HAS_FINANCIAL_STATEMENT'
  | 'OWNS'
  | 'CONTAINS'
  | 'HAS_CUSTOMER'
  | 'HAS_SUPPLIER'
  | 'ASSOCIATED_WITH'
  | 'ISSUED'
  | 'SETTLED_BY'
  | 'HAS_LOAN'
  | 'ISSUED_BY'
  | 'FILED'
  | 'REPRESENTS'
  | 'REPORTS_REVENUE'
  | 'REPORTS_EXPENSE'
  | 'REPORTS_LIABILITY'
  | 'REPORTS_ASSET'
  | 'HAS_CREDIT_REPORT'
  | 'RECONCILIATION_REQUIRED'
  | 'CORROBORATES'
  | 'ISSUED_TO'
  | 'BELONGS_TO'
  | 'MENTIONS'
  | 'SUPPORTS'
  | 'MATCHES'
  | 'CONTRADICTS'
  | 'PAYS'
  | 'RECEIVES'
  | 'TRANSFERS_TO'
  | 'SOURCE_OF';

export interface BusinessWorkspace {
  id: string;
  name: string;
  sector: string;
  location: string;
  gstin: string;
  udyamId: string;
  panMasked: string;
  isDemo: boolean;
}

export interface ExtractedRecord {
  recordId: string;
  documentId: string;
  pageNumber: number;
  recordType: string;
  fieldLabel: string;
  counterparty?: string;
  dateOriginal?: string;
  dateISO?: string;
  amountOriginal?: string;
  amountNormalized?: string | null;
  currency?: string;
  direction?: 'credit' | 'debit' | 'neutral';
  evidenceText: string;
  normalizedValue: string | null;
  readability: 'clear' | 'partial' | 'illegible';
  confidencePct?: number;
  needsManualReview: boolean;
  correctedValue?: string;
  correctionReason?: string;
}

/**
 * Category-specific structured entities extracted directly from source documents.
 * Values remain undefined/null whenever not literally evidenced in the document.
 */
export interface ExtractedBankTransactionItem {
  reference?: string;
  date?: string;
  description: string;
  debit?: number | null;
  credit?: number | null;
  balance?: number | null;
  counterparty?: string;
  counterpartyRole?: 'customer' | 'supplier' | 'lender' | 'tax_authority' | 'other';
  invoiceRef?: string;
  pageNumber?: number;
}

export interface StructuredDocumentExtraction {
  businessName?: string;
  issuerBusinessName?: string;
  billedToName?: string;
  billingAddress?: string;
  documentTitle?: string;
  documentNumber?: string;
  gstin?: string;
  udyamId?: string;
  panMasked?: string;
  registrationNumber?: string;
  constitutionType?: string;
  reportingPeriod?: string;
  confidencePct?: number;
  financialStatement?: {
    statementType: string;
    assets?: number | null;
    liabilities?: number | null;
    currentAssets?: number | null;
    currentLiabilities?: number | null;
    borrowings?: number | null;
    netWorth?: number | null;
    revenue?: number | null;
    cogs?: number | null;
    operatingExpenses?: number | null;
    ebitda?: number | null;
    netProfit?: number | null;
    tradeReceivables?: number | null;
    tradePayables?: number | null;
    reportingPeriod?: string;
  };
  bankStatement?: {
    bankName?: string;
    accountNumberMasked?: string;
    accountType?: string;
    statementPeriod?: string;
    openingBalance?: number | null;
    closingBalance?: number | null;
    transactions?: ExtractedBankTransactionItem[];
  };
  gstReturn?: {
    returnType?: string; // GSTR-1, GSTR-3B, GST Registration
    gstin?: string;
    taxableTurnover?: number | null;
    outwardSupplies?: number | null;
    inputTaxCredit?: number | null;
    taxLiability?: number | null;
    filingPeriod?: string;
  };
  taxFiling?: {
    filingType?: string; // ITR, Tax Audit Report
    assessmentYear?: string;
    grossTotalIncome?: number | null;
    taxPayable?: number | null;
    filingDate?: string;
  };
  invoice?: {
    invoiceNumber?: string;
    invoiceDate?: string;
    invoiceRole?: 'sales' | 'purchase';
    counterpartyName?: string;
    invoiceAmount?: number | null;
    taxAmount?: number | null;
    paymentStatus?: 'paid' | 'partially_paid' | 'unpaid' | 'unknown';
    dueDate?: string;
  };
  paymentReceipt?: {
    receiptNumber?: string;
    receiptDate?: string;
    counterpartyName?: string;
    counterpartyRole?: 'customer' | 'supplier' | 'lender';
    amount?: number | null;
    paymentMode?: string;
    relatedInvoiceNumber?: string;
  };
  loanDocument?: {
    lenderName?: string;
    loanAccountRef?: string;
    facilityType?: string;
    loanAmount?: number | null;
    outstandingPrincipal?: number | null;
    interestRatePct?: number | null;
    emiAmount?: number | null;
    repaymentFrequency?: string;
    tenureMonths?: number | null;
  };
  creditReport?: {
    bureauName?: string;
    commercialRank?: string;
    reportDate?: string;
    activeFacilitiesCount?: number | null;
    totalOutstanding?: number | null;
    overdueAmount?: number | null;
    dpdStatus?: string;
    lendersReported?: string[];
  };
}

export interface CompletenessCheckItem {
  field: string;
  required: boolean;
  present: boolean;
  valuePreview?: string;
}

export interface DocumentRecheckFieldResult {
  recordId: string;
  fieldLabel: string;
  recordedValue: string | null;
  geminiRecheckedValue: string | null;
  matchScorePct: number;
  status: 'matched' | 'partial' | 'mismatch' | 'unreadable';
  note: string;
}

export interface DocumentAuthenticityReport {
  isAiGeneratedOrSynthetic: boolean;
  originClassification:
    | 'Synthetic Demo Document'
    | 'AI-Generated / Synthetic Indicators Detected'
    | 'Likely Authentic / Human-Authored'
    | 'Inconclusive — Manual Review Needed';
  syntheticLikelihoodPct: number;
  geminiMatchPercentage: number;
  matchedFieldsCount: number;
  totalFieldsChecked: number;
  recheckSource: 'baseline_demo' | 'live_gemini_recheck';
  modelUsed: string;
  lastCheckedAt: string;
  forensicSignals: string[];
  fieldComparisons: DocumentRecheckFieldResult[];
  summaryNote: string;
}

export interface OcrReportPage {
  pageNumber: number;
  sectionTitle: string;
  text: string;
  extractedEntriesCount: number;
}

export interface DocumentOcrReport {
  issuerBusinessName?: string;
  billedToName?: string;
  billingAddress?: string;
  documentTitle?: string;
  documentNumber?: string;
  reportingPeriod?: string;
  totalPages: number;
  extractionPassesRun: number;
  ocrModelUsed: string;
  extractedAt: string;
  pages: OcrReportPage[];
}

export type AccessRole = 'analyst' | 'admin' | 'reviewer';

export type PiiCategory =
  | 'personal_phone'
  | 'personal_email'
  | 'aadhaar'
  | 'personal_pan'
  | 'government_id'
  | 'residential_address'
  | 'individual_bank_account'
  | 'employee_personal_info';

export interface PiiRedactionFinding {
  category: PiiCategory;
  label: string;
  count: number;
  sampleMasked?: string;
  action?: 'masked' | 'removed' | 'flagged';
}

export interface DocumentPrivacyMetadata {
  authorizedChannel?: string;
  authorizationConfirmed?: boolean;
  authorizedBy?: string;
  authorizedAt?: string;
  processingPurpose?: string;
  containsThirdPartyPii?: boolean;
  detectedPiiTypes?: PiiCategory[];
  redactedFieldCount?: number;
  redactionApplied?: boolean;
  piiRedacted?: boolean;
  redactionFindings?: PiiRedactionFinding[];
  retentionPolicyDays?: number;
  retentionExpiresAt?: string;
  accessScope?: 'workspace_authorized_only' | 'restricted_owner_only';
  processingRestricted?: boolean;
}

export interface RetentionPolicyConfig {
  defaultRetentionDays: number;
  autoRedactPersonalIdentifiers: boolean;
  requireSubmitterAuthorization: boolean;
  restrictRawDocumentToPrivilegedRoles: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface LegacyQuarantinedRecord {
  recordId: string;
  originalDocumentId: string;
  businessId: string;
  legacySourceType: 'whatsapp_chat_export' | 'legacy_communication_record';
  fileNameMasked: string;
  ingestedAt: string;
  quarantinedAt: string;
  processingRestricted: boolean;
  retentionStatus:
    | 'quarantined_pending_disposition'
    | 'archived_compliance_receipt'
    | 'purged_authorized';
  quarantineReason: string;
  dispositionAt?: string;
  dispositionBy?: string;
  dispositionNote?: string;
}

export interface EvidenceDocumentItem {
  id: string;
  businessId: string;
  fileName: string;
  category: DocumentCategory;
  subcategory: string;
  suggestedCategory?: DocumentCategory;
  suggestedSubcategory?: string;
  classificationConfidence?: number;
  classificationOverridden?: boolean;
  reportingPeriod?: string;
  uploadDate: string;
  fileSize: number;
  mimeType: string;
  uploadStatus: 'uploaded' | 'processing' | 'failed';
  ocrStatus: 'pending' | 'completed' | 'partial' | 'failed' | 'not_applicable';
  verificationStatus: VerificationStatus;
  language: string;
  pageCount: number;
  sha256Short: string;
  isDuplicate?: boolean;
  duplicateOfDocumentId?: string;
  isCorruptedOrUnreadable?: boolean;
  extractionError?: string;
  extractedSummary: string;
  previewText: string;
  previewDataUrl?: string;
  originalFileUrl?: string;
  originalRawText?: string;
  isDemo: boolean;
  authorizedChannel?: string;
  retentionPolicyDays?: number;
  piiRedacted?: boolean;
  privacyMetadata?: DocumentPrivacyMetadata;
  records: ExtractedRecord[];
  structuredExtraction?: StructuredDocumentExtraction;
  completenessChecks: CompletenessCheckItem[];
  internalConsistencyNotes: string[];
  authenticityReport?: DocumentAuthenticityReport;
  ocrReport?: DocumentOcrReport;
}

export interface GraphNodeData {
  id: string;
  label: string;
  nodeType: GraphNodeType;
  identifier: string;
  amount?: number;
  currency?: string;
  date?: string;
  verificationStatus: EvidenceVerificationCode;
  // Section 6: Evidence Provenance
  sourceDocumentId?: string;
  sourceDocumentIds?: string[];
  sourceFileName?: string;
  documentCategory?: DocumentCategory;
  extractedValue?: string;
  sourcePage?: number;
  extractionTimestamp?: string;
  confidenceLevel?: number;
  reportingPeriod?: string;
  metadata?: Record<string, string>;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  relationship: GraphRelationshipType;
  amount?: number;
  currency?: string;
  date?: string;
  description: string;
  // Section 6: Evidence Provenance
  sourceDocumentId: string;
  sourceFileName?: string;
  documentCategory?: DocumentCategory;
  extractedValue?: string;
  sourcePage?: number;
  extractionTimestamp?: string;
  confidenceLevel?: number;
  reportingPeriod?: string;
  extractedRecordId?: string;
  matchingMethod: string;
  matchRationale: string;
  verificationStatus: EvidenceVerificationCode;
  reconciliationFactors?: string[];
  isCycleEdge?: boolean;
  isDiscrepancyEdge?: boolean;
}

export interface VerificationFinding {
  id: string;
  findingType: string;
  title: string;
  severity: 'Critical' | 'Warning' | 'Information';
  status: FindingStatus;
  evidenceStatus: EvidenceVerificationCode;
  affectedEntity: string;
  affectedAmount?: number;
  comparison?: {
    labelA: string;
    valueA: number;
    labelB: string;
    valueB: number;
    difference: number;
  };
  reason: string;
  detectionRule: string;
  sourceDocumentIds: string[];
  affectedNodeIds: string[];
  affectedEdgeIds: string[];
  analystNote?: string;
  resolutionGuide?: {
    summary: string;
    requiredProof: string;
    steps: string[];
    primaryActionLabel: string;
    primaryActionTarget: 'document-verification' | 'document-upload' | 'ai-investigator';
    primaryDocumentId?: string;
    clearingEffect: string;
  };
  isDemo: boolean;
}

export interface FinancialBaselineInputs {
  monthlyRevenue: number;
  fixedOperatingExpenses: number;
  variableOperatingExpenses: number;
  outstandingReceivables: number;
  existingMonthlyObligations: number;
  cashReserves: number;
  revenueVariancePct: number;
  receivableCollectionRatePct: number;
  evidenceCompletenessPct: number;
  interestRateAnnualPct: number;
  repaymentTermMonths: number;
  affordabilityRatio: number;
  dataSufficient: boolean;
}

export interface InvestigatorToolTrace {
  toolName: string;
  arguments: Record<string, unknown>;
  resultSummary: string;
}

export interface InvestigationCardResponse {
  id: string;
  query: string;
  timestamp: string;
  modelUsed: string;
  thinkingMode: boolean;
  searchGrounded: boolean;
  summary: string;
  riskLevel: 'low' | 'moderate' | 'elevated' | 'high';
  verifiedFacts: string[];
  assumptionsAndGaps: string[];
  citedDocumentIds: string[];
  citedRecordIds: string[];
  highlightedNodeIds: string[];
  toolTraces: InvestigatorToolTrace[];
  groundingSources?: { title: string; uri: string }[];
  recommendations: string[];
}

export interface AuditEventItem {
  id: string;
  userId: string;
  timestamp: string;
  sourceCategory:
    | 'ai_generated'
    | 'user_modification'
    | 'hypothetical_simulation'
    | 'system_ingestion'
    | 'privacy_governance';
  eventType: string;
  affectedRecord: string;
  actionResult: string;
  detail: string;
  persistedInFirestore?: boolean;
}
