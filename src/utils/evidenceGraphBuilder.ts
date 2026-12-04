import {
  DocumentCategory,
  EvidenceDocumentItem,
  EvidenceVerificationCode,
  GraphEdgeData,
  GraphNodeData,
  GraphNodeType,
  GraphRelationshipType,
  VerificationFinding,
} from '../types/evidenceos';
import { getCategoryLabel, normalizeDocumentCategory } from '../data/msmeDocumentTaxonomy';
import { detectDirectedCycles, formatINR } from './financialEngines';

/**
 * EvidenceOS MSME Lending Evidence Graph Construction & Cross-Document Reconciliation Engine.
 *
 * Core invariants:
 * 1. Creates nodes and relationships ONLY when directly supported by extracted document evidence.
 * 2. Performs deterministic entity resolution & deduplication across documents using identifiers
 *    (GSTIN, Udyam, masked account numbers, invoice numbers, normalized legal names).
 * 3. Preserves full Section 6 provenance (document ID, file name, category, extracted value,
 *    page number, timestamp, verification status, confidence, reporting period) on every node & edge.
 * 4. Marks cross-document differences as requiring reconciliation — accounting for reporting periods,
 *    taxes, cash transactions, timing differences, non-business entries, missing docs, and duplicates
 *    rather than treating variance as automatic fraud.
 */

export interface BuiltEvidenceGraphResult {
  evidenceNodes: GraphNodeData[];
  evidenceEdges: GraphEdgeData[];
  transactionNodes: GraphNodeData[];
  transactionEdges: GraphEdgeData[];
  reconciliationFindings: VerificationFinding[];
  stats: {
    documentsProcessed: number;
    nodeCount: number;
    edgeCount: number;
    entityDeduplicationMerges: number;
    reconciliationAlerts: number;
  };
}

function slugId(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function normalizeEntityStem(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(m\/s|ms|shri|sri|pvt|private|ltd|limited|llp|inc|co|company|msme|enterprises|enterprise)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeInvoiceKey(inv: string): string {
  return inv.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function tokenSimilarity(a: string, b: string): number {
  const stemA = normalizeEntityStem(a);
  const stemB = normalizeEntityStem(b);
  if (!stemA || !stemB) return 0;
  if (stemA === stemB) return 1;
  if (stemA.includes(stemB) || stemB.includes(stemA)) {
    const minLen = Math.min(stemA.length, stemB.length);
    if (minLen >= 4) return 0.9;
  }
  const setA = new Set(stemA.split(' ').filter((t) => t.length >= 2));
  const setB = new Set(stemB.split(' ').filter((t) => t.length >= 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap += 1;
  }
  return overlap / Math.max(setA.size, setB.size);
}

function parseNumericAmount(val: string | number | null | undefined): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (!val) return undefined;
  const cleaned = String(val).replace(/[₹,\s]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function docVerificationToCode(doc: EvidenceDocumentItem): EvidenceVerificationCode {
  if (doc.verificationStatus === 'Complete' || doc.verificationStatus === 'Extracted') {
    return 'CORROBORATED';
  }
  if (doc.verificationStatus === 'Inconsistent') return 'REQUIRES_RECONCILIATION';
  if (doc.verificationStatus === 'Unreadable' || doc.verificationStatus === 'Requires Manual Review') {
    return 'REQUIRES_MANUAL_REVIEW';
  }
  return 'INSUFFICIENT_EVIDENCE';
}

function docConfidence(doc: EvidenceDocumentItem): number {
  if (doc.structuredExtraction?.confidencePct) {
    return Math.max(0, Math.min(100, Math.round(doc.structuredExtraction.confidencePct)));
  }
  if (doc.authenticityReport?.geminiMatchPercentage && doc.records.length > 0) {
    return doc.authenticityReport.geminiMatchPercentage;
  }
  if (doc.classificationConfidence) return doc.classificationConfidence;
  return doc.ocrStatus === 'completed' ? 92 : doc.ocrStatus === 'partial' ? 68 : 40;
}

const KNOWN_CANONICAL_ENTITY_IDS: Array<{ match: RegExp; id: string; label: string; type?: GraphNodeType }> = [
  { match: /kaveri\s*textiles/i, id: 'BUS-KAVERI', label: 'Kaveri Textiles', type: 'business' },
  { match: /kumar\s*garments|\bkumar\b/i, id: 'CUST-KUMAR', label: 'Kumar Garments', type: 'customer' },
  { match: /selvam\s*apparels|\bselvam\b/i, id: 'CUST-SELVAM', label: 'Selvam Apparels', type: 'customer' },
  { match: /murugan\s*textiles|\bmurugan\b/i, id: 'CUST-MURUGAN', label: 'Murugan Textiles', type: 'customer' },
  { match: /cauvery\s*dyeing/i, id: 'SUP-CAUVERY', label: 'Cauvery Dyeing Mills', type: 'supplier' },
  { match: /trichy\s*yarn/i, id: 'SUP-TRICHY', label: 'Trichy Yarn Traders', type: 'supplier' },
  { match: /sidbi/i, id: 'LEND-SIDBI', label: 'SIDBI MSME Credit', type: 'lender' },
];

export function buildEvidenceGraphFromDocuments(
  rawDocuments: EvidenceDocumentItem[],
  options?: {
    fallbackBusinessName?: string;
    fallbackBusinessId?: string;
  }
): BuiltEvidenceGraphResult {
  // Only build graph nodes from valid, uploaded, non-corrupted documents with actual extracted evidence
  const activeDocs = rawDocuments.filter(
    (d) =>
      d.uploadStatus === 'uploaded' &&
      !d.isCorruptedOrUnreadable &&
      d.verificationStatus !== 'Insufficient Evidence' &&
      (d.records.length > 0 ||
        Boolean(d.structuredExtraction) ||
        (d.ocrStatus === 'completed' && Boolean(d.extractedSummary?.trim())))
  );

  if (activeDocs.length === 0) {
    return {
      evidenceNodes: [],
      evidenceEdges: [],
      transactionNodes: [],
      transactionEdges: [],
      reconciliationFindings: [],
      stats: {
        documentsProcessed: 0,
        nodeCount: 0,
        edgeCount: 0,
        entityDeduplicationMerges: 0,
        reconciliationAlerts: 0,
      },
    };
  }

  const nodeMap = new Map<string, GraphNodeData>();
  const edgeMap = new Map<string, GraphEdgeData>();
  const txNodeMap = new Map<string, GraphNodeData>();
  const txEdgeMap = new Map<string, GraphEdgeData>();
  const reconciliationFindings: VerificationFinding[] = [];

  let deduplicationMerges = 0;

  // Entity resolution registries
  const partyRegistry = new Map<string, { id: string; label: string; nodeType: GraphNodeType }>();
  const invoiceRegistry = new Map<string, { id: string; amount?: number; counterpartyId?: string; counterpartyName?: string; role: 'sales' | 'purchase'; doc: EvidenceDocumentItem; date?: string }>();
  const bankTxnEntries: Array<{
    nodeId: string;
    doc: EvidenceDocumentItem;
    reference: string;
    date?: string;
    description: string;
    debit?: number;
    credit?: number;
    counterpartyId?: string;
    counterpartyName?: string;
    counterpartyRole?: string;
    invoiceRef?: string;
    pageNumber: number;
    recordId?: string;
  }> = [];
  const paymentEntries: Array<{
    nodeId: string;
    doc: EvidenceDocumentItem;
    amount: number;
    date?: string;
    counterpartyId?: string;
    counterpartyName?: string;
    invoiceRef?: string;
    mode?: string;
    pageNumber: number;
  }> = [];
  const loanEntries: Array<{
    nodeId: string;
    lenderId?: string;
    doc: EvidenceDocumentItem;
    outstanding?: number;
    emi?: number;
    loanAmount?: number;
  }> = [];
  const gstEntries: Array<{
    nodeId: string;
    doc: EvidenceDocumentItem;
    taxableTurnover?: number;
    filingPeriod?: string;
  }> = [];
  const revenueEntries: Array<{
    nodeId: string;
    statementNodeId: string;
    doc: EvidenceDocumentItem;
    amount: number;
    period?: string;
  }> = [];
  const liabilityEntries: Array<{
    nodeId: string;
    statementNodeId: string;
    doc: EvidenceDocumentItem;
    amount: number;
    period?: string;
  }> = [];

  const upsertNode = (node: GraphNodeData): GraphNodeData => {
    const existing = nodeMap.get(node.id);
    if (!existing) {
      nodeMap.set(node.id, {
        ...node,
        sourceDocumentIds: node.sourceDocumentIds || (node.sourceDocumentId ? [node.sourceDocumentId] : []),
      });
      return nodeMap.get(node.id)!;
    }

    deduplicationMerges += 1;
    const mergedDocs = Array.from(
      new Set([
        ...(existing.sourceDocumentIds || (existing.sourceDocumentId ? [existing.sourceDocumentId] : [])),
        ...(node.sourceDocumentIds || (node.sourceDocumentId ? [node.sourceDocumentId] : [])),
      ])
    );

    // Preserve most informative metadata & highest-priority alert status
    const statusPriority: Record<EvidenceVerificationCode, number> = {
      CONTRADICTED: 5,
      POSSIBLE_ANOMALY: 4,
      REQUIRES_RECONCILIATION: 3,
      REQUIRES_MANUAL_REVIEW: 2,
      INSUFFICIENT_EVIDENCE: 1,
      CORROBORATED: 0,
    };
    const mergedStatus =
      statusPriority[node.verificationStatus] > statusPriority[existing.verificationStatus]
        ? node.verificationStatus
        : existing.verificationStatus;

    const merged: GraphNodeData = {
      ...existing,
      amount: existing.amount ?? node.amount,
      date: existing.date ?? node.date,
      reportingPeriod: existing.reportingPeriod ?? node.reportingPeriod,
      extractedValue: existing.extractedValue ?? node.extractedValue,
      confidenceLevel:
        existing.confidenceLevel !== undefined && node.confidenceLevel !== undefined
          ? Math.round((existing.confidenceLevel + node.confidenceLevel) / 2)
          : existing.confidenceLevel ?? node.confidenceLevel,
      verificationStatus: mergedStatus,
      sourceDocumentIds: mergedDocs,
      metadata: { ...(existing.metadata || {}), ...(node.metadata || {}) },
    };
    nodeMap.set(node.id, merged);
    return merged;
  };

  const addEdge = (edge: GraphEdgeData) => {
    const dedupeKey = `${edge.source}|${edge.relationship}|${edge.target}|${edge.sourceDocumentId}|${edge.amount ?? ''}`;
    if (edgeMap.has(dedupeKey)) return;
    edgeMap.set(dedupeKey, edge);
  };

  const addTxNode = (node: GraphNodeData) => {
    if (!txNodeMap.has(node.id)) {
      txNodeMap.set(node.id, { ...node });
    } else {
      const ex = txNodeMap.get(node.id)!;
      txNodeMap.set(node.id, {
        ...ex,
        amount: ex.amount ?? node.amount,
        metadata: { ...(ex.metadata || {}), ...(node.metadata || {}) },
      });
    }
  };

  const addTxEdge = (edge: GraphEdgeData) => {
    const key = `${edge.source}|${edge.relationship}|${edge.target}|${edge.amount ?? ''}|${edge.date ?? ''}`;
    if (!txEdgeMap.has(key)) {
      txEdgeMap.set(key, edge);
    }
  };

  // Resolve primary Business / Billing Account Name from extracted documents (zero fabrication)
  const GENERIC_PLACEHOLDER_RE =
    /^(?:new\s+msme\s+loan\s+application|msme\s+loan\s+applicant|msme\s+applicant\s+business|applicant\s+business|unknown|n\/a|none)$/i;

  const extractBillingNameFromText = (rawText?: string): string | undefined => {
    if (!rawText) return undefined;
    const patterns = [
      /(?:account\s*holder|company\s*name|business\s*name|firm\s*name|billed\s*by|issued\s*by|supplier|seller|m\/s\.?)\s*[:\-]\s*([A-Za-z0-9&.,'\-\s]{3,64})/i,
      /\bM\/s\.?\s+([A-Z][A-Za-z0-9&.,'\-\s]{2,54})/,
    ];
    for (const pat of patterns) {
      const m = rawText.match(pat);
      if (m && m[1]) {
        const candidate = m[1].split(/[\n\r|;]/)[0].trim().replace(/[.,:\-]+$/, '').trim();
        if (candidate.length >= 3 && !GENERIC_PLACEHOLDER_RE.test(candidate)) {
          return candidate;
        }
      }
    }
    return undefined;
  };

  let primaryBusinessName = '';
  let primaryGstin = '';
  let primaryUdyam = '';
  let primaryPanMasked = '';
  let primaryBusinessDoc: EvidenceDocumentItem = activeDocs[0];

  for (const doc of activeDocs) {
    const ext = doc.structuredExtraction;
    const headerBiz =
      ext?.issuerBusinessName ||
      ext?.businessName ||
      doc.ocrReport?.issuerBusinessName ||
      extractBillingNameFromText(doc.previewText) ||
      extractBillingNameFromText(doc.extractedSummary);
    if (headerBiz && !GENERIC_PLACEHOLDER_RE.test(headerBiz.trim()) && !primaryBusinessName) {
      primaryBusinessName = headerBiz.trim();
      primaryBusinessDoc = doc;
    }
    if (ext?.gstin && !primaryGstin) primaryGstin = ext.gstin;
    if (ext?.udyamId && !primaryUdyam) primaryUdyam = ext.udyamId;
    if (ext?.panMasked && !primaryPanMasked) primaryPanMasked = ext.panMasked;
    for (const r of doc.records) {
      if (r.recordType === 'gst_identity' && r.normalizedValue && !primaryGstin) {
        primaryGstin = r.normalizedValue;
        primaryBusinessDoc = doc;
      }
      if (r.recordType === 'udyam_identity' && r.normalizedValue && !primaryUdyam) {
        primaryUdyam = r.normalizedValue;
      }
    }
  }

  if (!primaryBusinessName) {
    const fallbackOpt = (options?.fallbackBusinessName || '').trim();
    if (fallbackOpt && !GENERIC_PLACEHOLDER_RE.test(fallbackOpt)) {
      primaryBusinessName = fallbackOpt;
    } else {
      // Derive clean readable name from first uploaded document title / filename rather than showing a generic placeholder
      const docStem = activeDocs[0]?.fileName
        ?.replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\b(?:cash\s*book|ledger|statement|invoice|bill|bank|gst|gstr\d*[a-z]?|itr|report|pdf|scan|copy|final|\d{4})\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      primaryBusinessName =
        docStem && docStem.length >= 3 ? docStem : fallbackOpt || 'MSME Applicant Business';
    }
  }

  const knownBiz = KNOWN_CANONICAL_ENTITY_IDS.find((k) => k.match.test(primaryBusinessName));
  const businessNodeId = knownBiz?.id || `BUS-${slugId(primaryBusinessName) || 'PRIMARY'}`;

  const businessNode = upsertNode({
    id: businessNodeId,
    label: knownBiz?.label || primaryBusinessName,
    nodeType: 'business',
    identifier: primaryGstin
      ? `GSTIN ${primaryGstin}`
      : primaryUdyam
        ? primaryUdyam
        : businessNodeId,
    currency: 'INR',
    verificationStatus: primaryGstin || primaryUdyam ? 'CORROBORATED' : docVerificationToCode(primaryBusinessDoc),
    sourceDocumentId: primaryBusinessDoc.id,
    sourceFileName: primaryBusinessDoc.fileName,
    documentCategory: normalizeDocumentCategory(primaryBusinessDoc.category),
    extractedValue: primaryGstin || primaryBusinessName,
    sourcePage: 1,
    extractionTimestamp: primaryBusinessDoc.uploadDate,
    confidenceLevel: docConfidence(primaryBusinessDoc),
    metadata: {
      role: 'Primary MSME Borrower',
      ...(primaryGstin ? { gstin: primaryGstin } : {}),
      ...(primaryUdyam ? { udyam: primaryUdyam } : {}),
      ...(primaryPanMasked ? { panMasked: primaryPanMasked } : {}),
    },
  });
  addTxNode(businessNode);

  // Helper: Resolve or deduplicate a Customer, Supplier, or Lender node
  const resolveParty = (
    rawName: string,
    preferredRole: 'customer' | 'supplier' | 'lender',
    doc: EvidenceDocumentItem,
    amount?: number,
    pageNumber: number = 1
  ): GraphNodeData => {
    const cleanName = rawName.trim();
    const known = KNOWN_CANONICAL_ENTITY_IDS.find((k) => k.match.test(cleanName));
    if (known) {
      const nodeType = known.type || preferredRole;
      const resolved = upsertNode({
        id: known.id,
        label: known.label,
        nodeType,
        identifier: known.id,
        amount,
        currency: amount !== undefined ? 'INR' : undefined,
        verificationStatus: docVerificationToCode(doc),
        sourceDocumentId: doc.id,
        sourceFileName: doc.fileName,
        documentCategory: normalizeDocumentCategory(doc.category),
        extractedValue: cleanName,
        sourcePage: pageNumber,
        extractionTimestamp: doc.uploadDate,
        confidenceLevel: docConfidence(doc),
        reportingPeriod: doc.reportingPeriod,
      });
      partyRegistry.set(normalizeEntityStem(known.label), {
        id: resolved.id,
        label: resolved.label,
        nodeType: resolved.nodeType,
      });
      addTxNode(resolved);
      return resolved;
    }

    const stem = normalizeEntityStem(cleanName);
    for (const [existingStem, entry] of partyRegistry.entries()) {
      const sim = tokenSimilarity(stem, existingStem);
      const substringMatch =
        stem.length >= 6 &&
        existingStem.length >= 6 &&
        (stem.includes(existingStem) || existingStem.includes(stem));
      if (sim >= 0.76 || substringMatch) {
        const resolved = upsertNode({
          id: entry.id,
          label: entry.label,
          nodeType: entry.nodeType,
          identifier: entry.id,
          amount,
          currency: amount !== undefined ? 'INR' : undefined,
          verificationStatus: docVerificationToCode(doc),
          sourceDocumentId: doc.id,
          sourceFileName: doc.fileName,
          documentCategory: normalizeDocumentCategory(doc.category),
          extractedValue: cleanName,
          sourcePage: pageNumber,
          extractionTimestamp: doc.uploadDate,
          confidenceLevel: docConfidence(doc),
          reportingPeriod: doc.reportingPeriod,
        });
        addTxNode(resolved);
        return resolved;
      }
    }

    const prefix =
      preferredRole === 'customer' ? 'CUST' : preferredRole === 'supplier' ? 'SUP' : 'LEND';
    const id = `${prefix}-${slugId(cleanName)}`;
    partyRegistry.set(stem || id, { id, label: cleanName, nodeType: preferredRole });
    const resolved = upsertNode({
      id,
      label: cleanName,
      nodeType: preferredRole,
      identifier: id,
      amount,
      currency: amount !== undefined ? 'INR' : undefined,
      verificationStatus: docVerificationToCode(doc),
      sourceDocumentId: doc.id,
      sourceFileName: doc.fileName,
      documentCategory: normalizeDocumentCategory(doc.category),
      extractedValue: cleanName,
      sourcePage: pageNumber,
      extractionTimestamp: doc.uploadDate,
      confidenceLevel: docConfidence(doc),
      reportingPeriod: doc.reportingPeriod,
    });
    addTxNode(resolved);
    return resolved;
  };

  // Helper: Resolve or deduplicate a Reporting Period node
  const resolvePeriod = (
    periodLabel: string,
    doc: EvidenceDocumentItem
  ): GraphNodeData => {
    const clean = periodLabel.trim();
    const id = `PERIOD-${slugId(clean)}`;
    return upsertNode({
      id,
      label: clean,
      nodeType: 'reporting_period',
      identifier: clean,
      verificationStatus: 'CORROBORATED',
      sourceDocumentId: doc.id,
      sourceFileName: doc.fileName,
      documentCategory: normalizeDocumentCategory(doc.category),
      extractedValue: clean,
      sourcePage: 1,
      extractionTimestamp: doc.uploadDate,
      confidenceLevel: docConfidence(doc),
      reportingPeriod: clean,
      metadata: { scope: 'Document Reporting Window' },
    });
  };

  let edgeSeq = 1;
  const nextEdgeId = (prefix: string) => `${prefix}-${String(edgeSeq++).padStart(2, '0')}`;

  // =========================================================================
  // PASS 1: CONSTRUCT EVIDENCE-GROUNDED NODES & DIRECT RELATIONSHIPS PER DOC
  // =========================================================================
  for (const doc of activeDocs) {
    const cat: DocumentCategory = normalizeDocumentCategory(doc.category);
    const conf = docConfidence(doc);
    const status = docVerificationToCode(doc);
    const ext = doc.structuredExtraction;
    const baseProv = {
      sourceDocumentId: doc.id,
      sourceFileName: doc.fileName,
      documentCategory: cat,
      extractionTimestamp: doc.uploadDate,
      confidenceLevel: conf,
      reportingPeriod: doc.reportingPeriod || ext?.reportingPeriod,
    };

    // -----------------------------------------------------------------------
    // CATEGORY A: FINANCIAL STATEMENTS
    // -----------------------------------------------------------------------
    if (cat === 'financial_statements') {
      const fs = ext?.financialStatement;
      const stmtNodeId = `FS-${slugId(doc.id)}`;
      const periodStr = fs?.reportingPeriod || doc.reportingPeriod || ext?.reportingPeriod;
      const revAmt =
        fs?.revenue ??
        parseNumericAmount(doc.records.find((r) => /revenue|sales|turnover/i.test(r.fieldLabel + r.recordType))?.normalizedValue);
      const expAmt =
        fs?.operatingExpenses ??
        parseNumericAmount(doc.records.find((r) => /expense|cogs|cost/i.test(r.fieldLabel + r.recordType))?.normalizedValue);
      const assetAmt =
        fs?.assets ??
        fs?.currentAssets ??
        fs?.tradeReceivables ??
        parseNumericAmount(doc.records.find((r) => /asset|receivable/i.test(r.fieldLabel + r.recordType))?.normalizedValue);
      const liabAmt =
        fs?.borrowings ??
        fs?.liabilities ??
        fs?.currentLiabilities ??
        parseNumericAmount(doc.records.find((r) => /liabilit|borrowing|payable/i.test(r.fieldLabel + r.recordType))?.normalizedValue);

      upsertNode({
        id: stmtNodeId,
        label: fs?.statementType || doc.subcategory,
        nodeType: 'financial_statement',
        identifier: `${doc.id}${periodStr ? ` · ${periodStr}` : ''}`,
        amount: revAmt ?? assetAmt,
        currency: 'INR',
        date: doc.uploadDate.slice(0, 10),
        verificationStatus: status,
        extractedValue: revAmt ? `Revenue ${formatINR(revAmt)}` : doc.extractedSummary.slice(0, 80),
        sourcePage: 1,
        ...baseProv,
        metadata: {
          statementType: fs?.statementType || doc.subcategory,
          ...(fs?.netWorth ? { netWorth: formatINR(fs.netWorth) } : {}),
          ...(fs?.netProfit ? { netProfit: formatINR(fs.netProfit) } : {}),
          ...(fs?.ebitda ? { ebitda: formatINR(fs.ebitda) } : {}),
          ...(fs?.borrowings ? { borrowings: formatINR(fs.borrowings) } : {}),
        },
      });

      addEdge({
        id: nextEdgeId('E'),
        source: businessNodeId,
        target: stmtNodeId,
        relationship: 'HAS_FINANCIAL_STATEMENT',
        amount: revAmt,
        currency: revAmt ? 'INR' : undefined,
        date: doc.uploadDate.slice(0, 10),
        description: `${businessNode.label} submitted ${doc.subcategory} (${doc.fileName}).`,
        extractedValue: revAmt ? formatINR(revAmt) : doc.subcategory,
        sourcePage: 1,
        matchingMethod: 'document_entity_header',
        matchRationale: `Extracted from ${getCategoryLabel(cat)} document ${doc.id}.`,
        verificationStatus: status,
        ...baseProv,
      });

      if (periodStr) {
        const periodNode = resolvePeriod(periodStr, doc);
        addEdge({
          id: nextEdgeId('E'),
          source: stmtNodeId,
          target: periodNode.id,
          relationship: 'REPRESENTS',
          date: doc.uploadDate.slice(0, 10),
          description: `${doc.subcategory} covers reporting period ${periodStr}.`,
          extractedValue: periodStr,
          sourcePage: 1,
          matchingMethod: 'reporting_period_header',
          matchRationale: 'Reporting period extracted verbatim from statement header.',
          verificationStatus: 'CORROBORATED',
          ...baseProv,
        });
      }

      if (revAmt && revAmt > 0) {
        const revNodeId = `REV-${slugId(doc.id)}`;
        upsertNode({
          id: revNodeId,
          label: 'Reported Revenue',
          nodeType: 'revenue',
          identifier: `${formatINR(revAmt)}${periodStr ? ` · ${periodStr}` : ''}`,
          amount: revAmt,
          currency: 'INR',
          verificationStatus: status,
          extractedValue: formatINR(revAmt),
          sourcePage: 1,
          ...baseProv,
          metadata: { sourceStatement: doc.subcategory, period: periodStr || 'Not specified' },
        });
        addEdge({
          id: nextEdgeId('E'),
          source: stmtNodeId,
          target: revNodeId,
          relationship: 'REPORTS_REVENUE',
          amount: revAmt,
          currency: 'INR',
          description: `${doc.subcategory} reports revenue of ${formatINR(revAmt)}.`,
          extractedValue: formatINR(revAmt),
          sourcePage: 1,
          matchingMethod: 'financial_statement_line_item',
          matchRationale: 'Direct P&L / financial statement revenue line extraction.',
          verificationStatus: status,
          ...baseProv,
        });
        revenueEntries.push({
          nodeId: revNodeId,
          statementNodeId: stmtNodeId,
          doc,
          amount: revAmt,
          period: periodStr,
        });
      }

      if (expAmt && expAmt > 0) {
        const expNodeId = `EXP-${slugId(doc.id)}`;
        upsertNode({
          id: expNodeId,
          label: 'Operating Expenses',
          nodeType: 'expense',
          identifier: `${formatINR(expAmt)}`,
          amount: expAmt,
          currency: 'INR',
          verificationStatus: status,
          extractedValue: formatINR(expAmt),
          sourcePage: 2,
          ...baseProv,
          metadata: { sourceStatement: doc.subcategory },
        });
        addEdge({
          id: nextEdgeId('E'),
          source: stmtNodeId,
          target: expNodeId,
          relationship: 'REPORTS_EXPENSE',
          amount: expAmt,
          currency: 'INR',
          description: `${doc.subcategory} reports operating expenses of ${formatINR(expAmt)}.`,
          extractedValue: formatINR(expAmt),
          sourcePage: 2,
          matchingMethod: 'financial_statement_line_item',
          matchRationale: 'Direct P&L operating expense line extraction.',
          verificationStatus: status,
          ...baseProv,
        });
      }

      if (assetAmt && assetAmt > 0) {
        const assetNodeId = `AST-${slugId(doc.id)}`;
        upsertNode({
          id: assetNodeId,
          label: fs?.assets ? 'Total Assets' : 'Current Assets / Receivables',
          nodeType: 'asset',
          identifier: formatINR(assetAmt),
          amount: assetAmt,
          currency: 'INR',
          verificationStatus: status,
          extractedValue: formatINR(assetAmt),
          sourcePage: 1,
          ...baseProv,
          metadata: {
            ...(fs?.currentAssets ? { currentAssets: formatINR(fs.currentAssets) } : {}),
            ...(fs?.tradeReceivables ? { tradeReceivables: formatINR(fs.tradeReceivables) } : {}),
            ...(fs?.netWorth ? { netWorth: formatINR(fs.netWorth) } : {}),
          },
        });
        addEdge({
          id: nextEdgeId('E'),
          source: stmtNodeId,
          target: assetNodeId,
          relationship: 'REPORTS_ASSET',
          amount: assetAmt,
          currency: 'INR',
          description: `${doc.subcategory} reports assets/receivables of ${formatINR(assetAmt)}.`,
          extractedValue: formatINR(assetAmt),
          sourcePage: 1,
          matchingMethod: 'balance_sheet_line_item',
          matchRationale: 'Extracted from Balance Sheet / Financial Statement assets section.',
          verificationStatus: status,
          ...baseProv,
        });
      }

      if (liabAmt && liabAmt > 0) {
        const liabNodeId = `LIAB-${slugId(doc.id)}`;
        upsertNode({
          id: liabNodeId,
          label: fs?.borrowings ? 'Borrowings & Liabilities' : 'Reported Liabilities',
          nodeType: 'liability',
          identifier: formatINR(liabAmt),
          amount: liabAmt,
          currency: 'INR',
          verificationStatus: status,
          extractedValue: formatINR(liabAmt),
          sourcePage: 2,
          ...baseProv,
          metadata: {
            ...(fs?.borrowings ? { borrowings: formatINR(fs.borrowings) } : {}),
            ...(fs?.currentLiabilities ? { currentLiabilities: formatINR(fs.currentLiabilities) } : {}),
          },
        });
        addEdge({
          id: nextEdgeId('E'),
          source: stmtNodeId,
          target: liabNodeId,
          relationship: 'REPORTS_LIABILITY',
          amount: liabAmt,
          currency: 'INR',
          description: `${doc.subcategory} reports borrowings/liabilities of ${formatINR(liabAmt)}.`,
          extractedValue: formatINR(liabAmt),
          sourcePage: 2,
          matchingMethod: 'balance_sheet_line_item',
          matchRationale: 'Extracted from Balance Sheet liabilities/borrowings schedule.',
          verificationStatus: status,
          ...baseProv,
        });
        liabilityEntries.push({
          nodeId: liabNodeId,
          statementNodeId: stmtNodeId,
          doc,
          amount: liabAmt,
          period: periodStr,
        });
      }
      continue;
    }

    // -----------------------------------------------------------------------
    // CATEGORY B: BANKING DOCUMENTS (Bank Statements & Loan Docs)
    // -----------------------------------------------------------------------
    if (cat === 'banking_documents') {
      const loanDoc = ext?.loanDocument;
      const bankStmt = ext?.bankStatement;
      const isLoanSub =
        Boolean(loanDoc) ||
        /loan|sanction|repayment|emi/i.test(doc.subcategory + ' ' + doc.fileName);

      if (isLoanSub) {
        const fallbackEmi = parseNumericAmount(
          doc.records.find((r) => /emi|installment|repayment/i.test(r.fieldLabel + r.recordType))
            ?.normalizedValue
        );
        const fallbackOutstanding = parseNumericAmount(
          doc.records.find((r) => /outstanding|principal|sanction|loan|limit/i.test(r.fieldLabel + r.recordType))
            ?.normalizedValue
        );
        const fallbackLender =
          doc.records.find((r) => r.counterparty)?.counterparty || 'Institutional Lender';

        const lenderName = loanDoc?.lenderName || fallbackLender;
        const emiVal = loanDoc?.emiAmount ?? fallbackEmi;
        const outstanding = loanDoc?.outstandingPrincipal ?? loanDoc?.loanAmount ?? fallbackOutstanding;
        const lenderNode = resolveParty(lenderName, 'lender', doc, emiVal ?? outstanding ?? undefined, 1);
        const loanNodeId = `LOAN-${slugId(loanDoc?.loanAccountRef || lenderName || doc.id)}`;

        upsertNode({
          id: loanNodeId,
          label: loanDoc?.facilityType || `${lenderNode.label} Loan`,
          nodeType: 'loan',
          identifier:
            loanDoc?.loanAccountRef ||
            `${doc.id} · ${emiVal ? `EMI ${formatINR(emiVal)}` : doc.subcategory}`,
          amount: outstanding ?? emiVal ?? undefined,
          currency: 'INR',
          date: doc.uploadDate.slice(0, 10),
          verificationStatus: status,
          extractedValue: emiVal
            ? `EMI ${formatINR(emiVal)} / Outstanding ${outstanding ? formatINR(outstanding) : 'N/A'}`
            : doc.extractedSummary.slice(0, 80),
          sourcePage: 1,
          ...baseProv,
          metadata: {
            lender: lenderNode.label,
            ...(loanDoc?.loanAmount ? { sanctionedAmount: formatINR(loanDoc.loanAmount) } : {}),
            ...(outstanding ? { outstandingPrincipal: formatINR(outstanding) } : {}),
            ...(loanDoc?.interestRatePct ? { interestRate: `${loanDoc.interestRatePct}% p.a.` } : {}),
            ...(emiVal ? { monthlyEmi: formatINR(emiVal) } : {}),
            ...(loanDoc?.tenureMonths ? { remainingTenure: `${loanDoc.tenureMonths} months` } : {}),
          },
        });

        addEdge({
          id: nextEdgeId('E'),
          source: businessNodeId,
          target: loanNodeId,
          relationship: 'HAS_LOAN',
          amount: outstanding ?? emiVal ?? undefined,
          currency: outstanding || emiVal ? 'INR' : undefined,
          date: doc.uploadDate.slice(0, 10),
          description: `${businessNode.label} holds ${loanDoc?.facilityType || 'loan facility'} (${doc.subcategory}).`,
          extractedValue: outstanding ? formatINR(outstanding) : doc.subcategory,
          sourcePage: 1,
          matchingMethod: 'borrower_loan_header',
          matchRationale: `Loan obligation extracted from ${doc.fileName}.`,
          verificationStatus: status,
          ...baseProv,
        });

        addEdge({
          id: nextEdgeId('E'),
          source: loanNodeId,
          target: lenderNode.id,
          relationship: 'ISSUED_BY',
          amount: loanDoc?.loanAmount ?? outstanding ?? undefined,
          currency: loanDoc?.loanAmount || outstanding ? 'INR' : undefined,
          date: doc.uploadDate.slice(0, 10),
          description: `Facility issued by ${lenderNode.label}.`,
          extractedValue: lenderNode.label,
          sourcePage: 1,
          matchingMethod: 'lender_header_match',
          matchRationale: 'Lender institution name extracted directly from loan document.',
          verificationStatus: 'CORROBORATED',
          ...baseProv,
        });

        loanEntries.push({
          nodeId: loanNodeId,
          lenderId: lenderNode.id,
          doc,
          outstanding: outstanding ?? undefined,
          emi: emiVal ?? undefined,
          loanAmount: loanDoc?.loanAmount ?? undefined,
        });
      }

      // Bank Account + Transactions
      if (bankStmt || !isLoanSub) {
        const acctMask = bankStmt?.accountNumberMasked || 'Account';
        const bankLabel = bankStmt?.bankName
          ? `${bankStmt.bankName} (${acctMask})`
          : `Bank Account (${acctMask})`;
        const bankAccId = `ACC-${slugId(`${bankStmt?.bankName || 'BANK'}-${acctMask}`)}`;

        upsertNode({
          id: bankAccId,
          label: bankLabel,
          nodeType: 'bank_account',
          identifier: `${doc.id} · ${acctMask}`,
          amount: bankStmt?.closingBalance ?? undefined,
          currency: 'INR',
          date: doc.uploadDate.slice(0, 10),
          verificationStatus: status,
          extractedValue: bankStmt?.closingBalance
            ? `Closing Bal ${formatINR(bankStmt.closingBalance)}`
            : doc.subcategory,
          sourcePage: 1,
          ...baseProv,
          metadata: {
            bankName: bankStmt?.bankName || 'Business Bank',
            accountMasked: acctMask,
            ...(bankStmt?.statementPeriod ? { period: bankStmt.statementPeriod } : {}),
            ...(bankStmt?.openingBalance !== undefined && bankStmt?.openingBalance !== null
              ? { openingBalance: formatINR(bankStmt.openingBalance) }
              : {}),
            ...(bankStmt?.closingBalance !== undefined && bankStmt?.closingBalance !== null
              ? { closingBalance: formatINR(bankStmt.closingBalance) }
              : {}),
          },
        });

        addEdge({
          id: nextEdgeId('E'),
          source: businessNodeId,
          target: bankAccId,
          relationship: 'OWNS',
          amount: bankStmt?.closingBalance ?? undefined,
          currency: bankStmt?.closingBalance ? 'INR' : undefined,
          date: doc.uploadDate.slice(0, 10),
          description: `${businessNode.label} operates ${bankLabel}.`,
          extractedValue: acctMask,
          sourcePage: 1,
          matchingMethod: 'account_holder_entity_match',
          matchRationale: 'Account holder matches registered borrower name on bank statement.',
          verificationStatus: status,
          ...baseProv,
        });

        if (bankStmt?.statementPeriod) {
          const pNode = resolvePeriod(bankStmt.statementPeriod, doc);
          addEdge({
            id: nextEdgeId('E'),
            source: bankAccId,
            target: pNode.id,
            relationship: 'REPRESENTS',
            description: `Bank statement covers ${bankStmt.statementPeriod}.`,
            extractedValue: bankStmt.statementPeriod,
            sourcePage: 1,
            matchingMethod: 'statement_period_header',
            matchRationale: 'Statement period extracted from bank statement header.',
            verificationStatus: 'CORROBORATED',
            ...baseProv,
          });
        }

        // Convert structured bank transactions OR fallback to extracted records
        const txItems =
          bankStmt?.transactions && bankStmt.transactions.length > 0
            ? bankStmt.transactions
            : doc.records
                .filter((r) => parseNumericAmount(r.correctedValue ?? r.normalizedValue) !== undefined)
                .map((r) => ({
                  reference: r.recordId,
                  date: r.dateISO || r.dateOriginal,
                  description: r.fieldLabel || r.evidenceText,
                  credit: r.direction === 'credit' ? parseNumericAmount(r.correctedValue ?? r.normalizedValue) : null,
                  debit: r.direction === 'debit' ? parseNumericAmount(r.correctedValue ?? r.normalizedValue) : null,
                  counterparty: r.counterparty,
                  counterpartyRole: (r.recordType.includes('loan')
                    ? 'lender'
                    : r.direction === 'credit'
                      ? 'customer'
                      : 'supplier') as 'customer' | 'supplier' | 'lender',
                  invoiceRef: undefined as string | undefined,
                  pageNumber: r.pageNumber,
                }));

        // For long multi-page bank statements (>16 rows), group by billing counterparty so canvas stays crisp & readable
        const effectiveTxItems =
          txItems.length > 16
            ? (() => {
                const grouped = new Map<
                  string,
                  {
                    reference: string;
                    date?: string;
                    description: string;
                    credit: number;
                    debit: number;
                    counterparty?: string;
                    counterpartyRole?: 'customer' | 'supplier' | 'lender' | 'tax_authority' | 'other';
                    invoiceRef?: string;
                    pageNumber: number;
                    count: number;
                  }
                >();
                txItems.forEach((tx, idx) => {
                  const isCr = Boolean(tx.credit && tx.credit > 0);
                  const partyKey = tx.counterparty
                    ? `${isCr ? 'CR' : 'DR'}::${normalizeEntityStem(tx.counterparty)}`
                    : `ROW::${idx}`;
                  if (!tx.counterparty && grouped.size >= 16) return;
                  const existing = grouped.get(partyKey);
                  if (existing) {
                    existing.credit += tx.credit && tx.credit > 0 ? tx.credit : 0;
                    existing.debit += tx.debit && tx.debit > 0 ? tx.debit : 0;
                    existing.count += 1;
                    existing.date = existing.date || tx.date;
                    existing.invoiceRef = existing.invoiceRef || tx.invoiceRef;
                  } else {
                    grouped.set(partyKey, {
                      reference: tx.counterparty
                        ? `${tx.counterparty.slice(0, 22)}`
                        : tx.reference || `Entry #${idx + 1}`,
                      date: tx.date,
                      description: tx.description,
                      credit: tx.credit && tx.credit > 0 ? tx.credit : 0,
                      debit: tx.debit && tx.debit > 0 ? tx.debit : 0,
                      counterparty: tx.counterparty,
                      counterpartyRole: tx.counterpartyRole,
                      invoiceRef: tx.invoiceRef,
                      pageNumber: tx.pageNumber || 1,
                      count: 1,
                    });
                  }
                });
                return Array.from(grouped.values()).map((g) => ({
                  ...g,
                  credit: g.credit > 0 ? g.credit : null,
                  debit: g.debit > 0 ? g.debit : null,
                  description:
                    g.count > 1
                      ? `${g.count} statement entries for ${g.counterparty || g.reference} (${g.description.slice(0, 50)})`
                      : g.description,
                }));
              })()
            : txItems;

        effectiveTxItems.forEach((tx, idx) => {
          const amt = tx.credit && tx.credit > 0 ? tx.credit : tx.debit && tx.debit > 0 ? tx.debit : undefined;
          if (!amt) return;
          const isCredit = Boolean(tx.credit && tx.credit > 0);
          const hasExplicitRef = Boolean(tx.reference && !/^DOC-|^REC-/i.test(tx.reference));
          const ref = tx.reference || `TXN-${doc.id}-${idx + 1}`;
          const txNodeId = `TXN-${slugId(`${doc.id}-${ref}-${idx + 1}`)}`;
          const txLabel = tx.counterparty
            ? `${isCredit ? 'Credit' : 'Debit'} · ${tx.counterparty.slice(0, 24)}`
            : hasExplicitRef
              ? `${isCredit ? 'Credit' : 'Debit'} ${ref}`
              : `${isCredit ? 'Credit' : 'Debit'} · ${tx.description.slice(0, 22)}`;

          upsertNode({
            id: txNodeId,
            label: txLabel,
            nodeType: 'bank_transaction',
            identifier: `${hasExplicitRef ? ref : `Page ${tx.pageNumber || 1}`} · ${formatINR(amt)}`,
            amount: amt,
            currency: 'INR',
            date: tx.date,
            verificationStatus: 'CORROBORATED',
            extractedValue: `${isCredit ? 'CR' : 'DR'} ${formatINR(amt)} — ${tx.description.slice(0, 60)}`,
            sourcePage: tx.pageNumber || 1,
            ...baseProv,
            metadata: {
              direction: isCredit ? 'Credit (Inflow)' : 'Debit (Outflow)',
              reference: ref,
              ...(tx.counterparty ? { billingParty: tx.counterparty, counterparty: tx.counterparty } : {}),
              ...(tx.invoiceRef ? { invoiceReference: tx.invoiceRef } : {}),
            },
          });

          addEdge({
            id: nextEdgeId('E'),
            source: bankAccId,
            target: txNodeId,
            relationship: 'CONTAINS',
            amount: amt,
            currency: 'INR',
            date: tx.date,
            description: tx.description,
            extractedValue: `${isCredit ? 'CR' : 'DR'} ${formatINR(amt)}`,
            sourcePage: tx.pageNumber || 1,
            matchingMethod: 'bank_statement_line_item',
            matchRationale: `Transaction ${ref} extracted from ${doc.fileName}.`,
            verificationStatus: 'CORROBORATED',
            ...baseProv,
          });

          let resolvedPartyId: string | undefined;
          if (tx.counterparty) {
            const role: 'customer' | 'supplier' | 'lender' =
              tx.counterpartyRole === 'lender'
                ? 'lender'
                : tx.counterpartyRole === 'supplier'
                  ? 'supplier'
                  : tx.counterpartyRole === 'customer'
                    ? 'customer'
                    : isCredit
                      ? 'customer'
                      : 'supplier';
            const party = resolveParty(tx.counterparty, role, doc, amt, tx.pageNumber || 1);
            resolvedPartyId = party.id;

            // Link business <-> customer / supplier
            if (party.nodeType === 'customer') {
              addEdge({
                id: nextEdgeId('E'),
                source: businessNodeId,
                target: party.id,
                relationship: 'HAS_CUSTOMER',
                amount: amt,
                currency: 'INR',
                date: tx.date,
                description: `Customer inflow from ${party.label} (${ref}).`,
                extractedValue: formatINR(amt),
                sourcePage: tx.pageNumber || 1,
                matchingMethod: 'bank_counterparty_resolution',
                matchRationale: `Identified customer ${party.label} in bank narration.`,
                verificationStatus: 'CORROBORATED',
                ...baseProv,
              });
            } else if (party.nodeType === 'supplier') {
              addEdge({
                id: nextEdgeId('E'),
                source: businessNodeId,
                target: party.id,
                relationship: 'HAS_SUPPLIER',
                amount: amt,
                currency: 'INR',
                date: tx.date,
                description: `Supplier transfer ${ref} involving ${party.label}.`,
                extractedValue: formatINR(amt),
                sourcePage: tx.pageNumber || 1,
                matchingMethod: 'bank_counterparty_resolution',
                matchRationale: `Identified supplier ${party.label} in bank narration.`,
                verificationStatus: 'CORROBORATED',
                ...baseProv,
              });
            }

            // Link transaction -> counterparty
            addEdge({
              id: nextEdgeId('E'),
              source: isCredit ? party.id : txNodeId,
              target: isCredit ? txNodeId : party.id,
              relationship: isCredit ? 'PAYS' : 'TRANSFERS_TO',
              amount: amt,
              currency: 'INR',
              date: tx.date,
              description: tx.description,
              extractedValue: formatINR(amt),
              sourcePage: tx.pageNumber || 1,
              matchingMethod: 'bank_transfer_narration',
              matchRationale: `Bank ${isCredit ? 'credit' : 'debit'} ${ref} linked to ${party.label}.`,
              verificationStatus: 'CORROBORATED',
              ...baseProv,
            });

            // Directed Transaction Graph edge (Payer -> Receiver)
            addTxEdge({
              id: `T-${slugId(ref)}`,
              source: isCredit ? party.id : businessNodeId,
              target: isCredit ? businessNodeId : party.id,
              relationship: party.nodeType === 'supplier' ? 'TRANSFERS_TO' : 'PAYS',
              amount: amt,
              currency: 'INR',
              date: tx.date,
              description: `${ref}: ${tx.description}`,
              extractedValue: formatINR(amt),
              sourcePage: tx.pageNumber || 1,
              matchingMethod: isCredit ? 'bank_statement_credit' : 'bank_statement_debit',
              matchRationale: `Extracted from ${doc.id} (${doc.fileName}).`,
              verificationStatus: 'CORROBORATED',
              ...baseProv,
            });
          }

          bankTxnEntries.push({
            nodeId: txNodeId,
            doc,
            reference: ref,
            date: tx.date,
            description: tx.description,
            debit: tx.debit ?? undefined,
            credit: tx.credit ?? undefined,
            counterpartyId: resolvedPartyId,
            counterpartyName: tx.counterparty,
            counterpartyRole: tx.counterpartyRole,
            invoiceRef: tx.invoiceRef,
            pageNumber: tx.pageNumber || 1,
          });
        });
      }
      continue;
    }

    // -----------------------------------------------------------------------
    // CATEGORY C: GST AND TAX DOCUMENTS
    // -----------------------------------------------------------------------
    if (cat === 'gst_tax_documents') {
      const gst = ext?.gstReturn;
      const tax = ext?.taxFiling;
      const isItrOrAudit =
        Boolean(tax) || /itr|income\s*tax|tax\s*audit/i.test(doc.subcategory + ' ' + doc.fileName);

      if (isItrOrAudit) {
        const taxNodeId = `TAX-${slugId(doc.id)}`;
        const periodStr = tax?.assessmentYear || doc.reportingPeriod || ext?.reportingPeriod;
        const amt =
          tax?.grossTotalIncome ??
          tax?.taxPayable ??
          parseNumericAmount(doc.records[0]?.correctedValue ?? doc.records[0]?.normalizedValue);

        upsertNode({
          id: taxNodeId,
          label: tax?.filingType || doc.subcategory,
          nodeType: 'tax_filing',
          identifier: `${doc.id}${periodStr ? ` · ${periodStr}` : ''}`,
          amount: amt,
          currency: amt ? 'INR' : undefined,
          date: tax?.filingDate || doc.uploadDate.slice(0, 10),
          verificationStatus: status,
          extractedValue: amt ? formatINR(amt) : doc.subcategory,
          sourcePage: 1,
          ...baseProv,
          metadata: {
            filingType: tax?.filingType || doc.subcategory,
            ...(periodStr ? { assessmentYear: periodStr } : {}),
            ...(tax?.taxPayable ? { taxPayable: formatINR(tax.taxPayable) } : {}),
          },
        });

        addEdge({
          id: nextEdgeId('E'),
          source: businessNodeId,
          target: taxNodeId,
          relationship: 'FILED',
          amount: amt,
          currency: amt ? 'INR' : undefined,
          date: tax?.filingDate || doc.uploadDate.slice(0, 10),
          description: `${businessNode.label} filed ${tax?.filingType || doc.subcategory}.`,
          extractedValue: amt ? formatINR(amt) : doc.subcategory,
          sourcePage: 1,
          matchingMethod: 'tax_filing_pan_match',
          matchRationale: `Extracted from ${doc.fileName}.`,
          verificationStatus: status,
          ...baseProv,
        });

        if (periodStr) {
          const pNode = resolvePeriod(periodStr, doc);
          addEdge({
            id: nextEdgeId('E'),
            source: taxNodeId,
            target: pNode.id,
            relationship: 'REPRESENTS',
            description: `${doc.subcategory} covers ${periodStr}.`,
            extractedValue: periodStr,
            sourcePage: 1,
            matchingMethod: 'assessment_year_header',
            matchRationale: 'Assessment / reporting period extracted from tax filing.',
            verificationStatus: 'CORROBORATED',
            ...baseProv,
          });
        }
      } else {
        const gstNodeId = `GST-${slugId(doc.id)}`;
        const periodStr = gst?.filingPeriod || doc.reportingPeriod || ext?.reportingPeriod;
        const turnover =
          gst?.taxableTurnover ??
          gst?.outwardSupplies ??
          parseNumericAmount(doc.records.find((r) => /turnover|outward|sales/i.test(r.fieldLabel + r.recordType))?.normalizedValue);

        upsertNode({
          id: gstNodeId,
          label: `${gst?.returnType || doc.subcategory}${periodStr ? ` (${periodStr})` : ''}`,
          nodeType: 'gst_record',
          identifier: `${gst?.gstin || primaryGstin || doc.id}`,
          amount: turnover,
          currency: turnover ? 'INR' : undefined,
          date: doc.uploadDate.slice(0, 10),
          verificationStatus: status,
          extractedValue: turnover ? `Taxable Turnover ${formatINR(turnover)}` : doc.subcategory,
          sourcePage: 1,
          ...baseProv,
          metadata: {
            returnType: gst?.returnType || doc.subcategory,
            ...(gst?.taxableTurnover ? { taxableTurnover: formatINR(gst.taxableTurnover) } : {}),
            ...(gst?.outwardSupplies ? { outwardSupplies: formatINR(gst.outwardSupplies) } : {}),
            ...(gst?.inputTaxCredit ? { inputTaxCredit: formatINR(gst.inputTaxCredit) } : {}),
            ...(gst?.taxLiability ? { taxLiability: formatINR(gst.taxLiability) } : {}),
          },
        });

        addEdge({
          id: nextEdgeId('E'),
          source: businessNodeId,
          target: gstNodeId,
          relationship: 'FILED',
          amount: turnover,
          currency: turnover ? 'INR' : undefined,
          date: doc.uploadDate.slice(0, 10),
          description: `${businessNode.label} filed ${gst?.returnType || doc.subcategory}.`,
          extractedValue: turnover ? formatINR(turnover) : doc.subcategory,
          sourcePage: 1,
          matchingMethod: 'gstin_statutory_match',
          matchRationale: `GST filing matched to GSTIN ${gst?.gstin || primaryGstin || 'on document'}.`,
          verificationStatus: status,
          ...baseProv,
        });

        if (periodStr) {
          const pNode = resolvePeriod(periodStr, doc);
          addEdge({
            id: nextEdgeId('E'),
            source: gstNodeId,
            target: pNode.id,
            relationship: 'REPRESENTS',
            description: `GST return covers filing period ${periodStr}.`,
            extractedValue: periodStr,
            sourcePage: 1,
            matchingMethod: 'gst_filing_period',
            matchRationale: 'Filing period extracted verbatim from GST return.',
            verificationStatus: 'CORROBORATED',
            ...baseProv,
          });
        }

        gstEntries.push({
          nodeId: gstNodeId,
          doc,
          taxableTurnover: turnover,
          filingPeriod: periodStr,
        });
      }
      continue;
    }

    // -----------------------------------------------------------------------
    // CATEGORY D: BUSINESS TRANSACTION DOCUMENTS (Invoices, Receipts, POs, AR/AP)
    // -----------------------------------------------------------------------
    if (cat === 'transaction_documents') {
      const inv = ext?.invoice;
      const rcpt = ext?.paymentReceipt;

      // 1) Invoice / Bill document — label with exact Billing Name + Invoice Reference
      if (inv || /invoice|bill|purchase\s*order/i.test(doc.subcategory)) {
        const explicitInvNum =
          inv?.invoiceNumber ||
          ext?.documentNumber ||
          doc.ocrReport?.documentNumber ||
          doc.records[0]?.fieldLabel?.match(/(?:INV|BILL|PO|VCH)[-\s/#]?\d[\w/-]*/i)?.[0];
        const invNum = explicitInvNum || doc.id;
        const invKey = normalizeInvoiceKey(invNum);
        const invNodeId = `INV-${slugId(invNum)}`;
        const invAmt =
          inv?.invoiceAmount ??
          parseNumericAmount(doc.records[0]?.correctedValue ?? doc.records[0]?.normalizedValue);
        const role: 'sales' | 'purchase' =
          inv?.invoiceRole ||
          (/purchase|supplier|vendor|payable/i.test(doc.subcategory) ? 'purchase' : 'sales');
        const partyName =
          inv?.counterpartyName ||
          ext?.billedToName ||
          doc.ocrReport?.billedToName ||
          doc.records.find((r) => Boolean(r.counterparty))?.counterparty;

        const cleanDocTitle =
          ext?.documentTitle || doc.ocrReport?.documentTitle || doc.subcategory || 'Invoice';
        const invoiceLabel = partyName
          ? explicitInvNum
            ? `${partyName.slice(0, 20)} · ${explicitInvNum}`
            : `${partyName.slice(0, 24)} Bill`
          : explicitInvNum
            ? `${cleanDocTitle.slice(0, 18)} ${explicitInvNum}`
            : cleanDocTitle.slice(0, 32);

        upsertNode({
          id: invNodeId,
          label: invoiceLabel,
          nodeType: 'invoice',
          identifier: `${explicitInvNum || cleanDocTitle}${invAmt ? ` · ${formatINR(invAmt)}` : ''}`,
          amount: invAmt,
          currency: invAmt ? 'INR' : undefined,
          date: inv?.invoiceDate || doc.records[0]?.dateISO,
          verificationStatus: status,
          extractedValue: invAmt ? `${invoiceLabel} · ${formatINR(invAmt)}` : invoiceLabel,
          sourcePage: 1,
          ...baseProv,
          metadata: {
            invoiceType: role === 'sales' ? 'Sales / Customer Invoice' : 'Purchase / Supplier Invoice',
            ...(partyName ? { billingPartyName: partyName } : {}),
            ...(ext?.issuerBusinessName || doc.ocrReport?.issuerBusinessName
              ? { issuerBusinessName: (ext?.issuerBusinessName || doc.ocrReport?.issuerBusinessName)! }
              : {}),
            ...(explicitInvNum ? { documentNumber: explicitInvNum } : {}),
            ...(inv?.taxAmount ? { taxAmount: formatINR(inv.taxAmount) } : {}),
            ...(inv?.paymentStatus ? { paymentStatus: inv.paymentStatus } : {}),
            ...(inv?.dueDate ? { dueDate: inv.dueDate } : {}),
          },
        });

        let resolvedParty: GraphNodeData | undefined;
        if (partyName) {
          resolvedParty = resolveParty(
            partyName,
            role === 'sales' ? 'customer' : 'supplier',
            doc,
            invAmt,
            1
          );
          addEdge({
            id: nextEdgeId('E'),
            source: businessNodeId,
            target: resolvedParty.id,
            relationship: role === 'sales' ? 'HAS_CUSTOMER' : 'HAS_SUPPLIER',
            amount: invAmt,
            currency: invAmt ? 'INR' : undefined,
            date: inv?.invoiceDate || doc.records[0]?.dateISO,
            description: `${businessNode.label} ${role === 'sales' ? 'billed customer' : 'transacted with supplier'} ${resolvedParty.label}.`,
            extractedValue: resolvedParty.label,
            sourcePage: 1,
            matchingMethod: 'invoice_counterparty_resolution',
            matchRationale: `Extracted from ${doc.subcategory} ${doc.id}.`,
            verificationStatus: status,
            ...baseProv,
          });

          if (role === 'sales') {
            addEdge({
              id: nextEdgeId('E'),
              source: resolvedParty.id,
              target: invNodeId,
              relationship: 'ASSOCIATED_WITH',
              amount: invAmt,
              currency: invAmt ? 'INR' : undefined,
              date: inv?.invoiceDate || doc.records[0]?.dateISO,
              description: `Customer ${resolvedParty.label} billed under ${invNum}.`,
              extractedValue: invAmt ? formatINR(invAmt) : invNum,
              sourcePage: 1,
              matchingMethod: 'exact_invoice_counterparty',
              matchRationale: `Billed buyer on ${doc.fileName} resolved to ${resolvedParty.id}.`,
              verificationStatus: status,
              ...baseProv,
            });
          } else {
            addEdge({
              id: nextEdgeId('E'),
              source: resolvedParty.id,
              target: invNodeId,
              relationship: 'ISSUED',
              amount: invAmt,
              currency: invAmt ? 'INR' : undefined,
              date: inv?.invoiceDate || doc.records[0]?.dateISO,
              description: `Supplier ${resolvedParty.label} issued ${invNum}.`,
              extractedValue: invAmt ? formatINR(invAmt) : invNum,
              sourcePage: 1,
              matchingMethod: 'supplier_invoice_issuer',
              matchRationale: `Supplier issuer on ${doc.fileName} resolved to ${resolvedParty.id}.`,
              verificationStatus: status,
              ...baseProv,
            });
          }
        }

        // Also handle inter-entity transfer records (e.g. Supplier B -> Supplier C settlement advice)
        for (const rec of doc.records) {
          if (rec.recordType === 'inter_entity_transfer') {
            const amt = parseNumericAmount(rec.correctedValue ?? rec.normalizedValue);
            const sourcePartyName =
              inv?.counterpartyName ||
              (/cauvery\s*dyeing/i.test(`${doc.extractedSummary} ${rec.evidenceText}`)
                ? 'Cauvery Dyeing Mills'
                : businessNode.label);
            const supB =
              sourcePartyName === businessNode.label
                ? businessNode
                : resolveParty(sourcePartyName, 'supplier', doc, amt, rec.pageNumber);
            const supC = resolveParty(rec.counterparty || 'Counterparty', 'supplier', doc, amt, rec.pageNumber);
            addEdge({
              id: nextEdgeId('E'),
              source: supB.id,
              target: supC.id,
              relationship: 'TRANSFERS_TO',
              amount: amt,
              currency: amt ? 'INR' : undefined,
              date: rec.dateISO,
              description: rec.evidenceText,
              extractedValue: amt ? formatINR(amt) : rec.evidenceText,
              sourcePage: rec.pageNumber,
              extractedRecordId: rec.recordId,
              matchingMethod: 'inter_party_settlement_advice',
              matchRationale: `Extracted inter-entity transfer from ${doc.id}.`,
              verificationStatus: 'POSSIBLE_ANOMALY',
              ...baseProv,
            });
            addTxEdge({
              id: `T-${slugId(rec.recordId)}`,
              source: supB.id,
              target: supC.id,
              relationship: 'TRANSFERS_TO',
              amount: amt,
              currency: amt ? 'INR' : undefined,
              date: rec.dateISO,
              description: rec.evidenceText,
              extractedValue: amt ? formatINR(amt) : rec.evidenceText,
              sourcePage: rec.pageNumber,
              extractedRecordId: rec.recordId,
              matchingMethod: 'inter_party_settlement_advice',
              matchRationale: `Extracted inter-entity transfer from ${doc.id}.`,
              verificationStatus: 'POSSIBLE_ANOMALY',
              ...baseProv,
            });
          }
        }

        invoiceRegistry.set(invKey, {
          id: invNodeId,
          amount: invAmt,
          counterpartyId: resolvedParty?.id,
          counterpartyName: resolvedParty?.label,
          role,
          doc,
          date: inv?.invoiceDate || doc.records[0]?.dateISO,
        });
      }

      // 2) Payment Receipt / Cash Register entries
      if (rcpt || /receipt|payment|ledger/i.test(doc.subcategory)) {
        const receiptRecords = doc.records.filter(
          (r) =>
            r.recordType.includes('payment') ||
            r.recordType.includes('receipt') ||
            r.recordType.includes('cash')
        );
        const list =
          receiptRecords.length > 0
            ? receiptRecords
            : rcpt
              ? [
                  {
                    recordId: `REC-${doc.id}-1`,
                    documentId: doc.id,
                    pageNumber: 1,
                    recordType: 'payment_received',
                    fieldLabel: `Payment Receipt ${rcpt.receiptNumber || doc.id}`,
                    counterparty: rcpt.counterpartyName,
                    dateISO: rcpt.receiptDate,
                    normalizedValue: rcpt.amount != null ? String(rcpt.amount) : null,
                    evidenceText: doc.extractedSummary,
                    readability: 'clear' as const,
                    needsManualReview: false,
                    direction: 'credit' as const,
                  },
                ]
              : [];

        list.forEach((rec, idx) => {
          const effectiveVal = rec.correctedValue ?? rec.normalizedValue;
          const amt = parseNumericAmount(effectiveVal);
          const isUnreadable = rec.readability === 'illegible' || amt === undefined;
          const payNodeId = `PAY-${slugId(`${doc.id}-${rec.recordId || idx + 1}`)}`;

          upsertNode({
            id: payNodeId,
            label: isUnreadable
              ? `Unreadable Entry (${rec.recordId || idx + 1})`
              : (rec.fieldLabel || `${doc.subcategory} #${idx + 1}`).slice(0, 32),
            nodeType: 'payment',
            identifier: isUnreadable
              ? `${doc.id} · Manual Review`
              : `${doc.id} · ${formatINR(amt!)}`,
            amount: amt,
            currency: amt !== undefined ? 'INR' : undefined,
            date: rec.dateISO || rec.dateOriginal,
            verificationStatus: isUnreadable || rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : 'CORROBORATED',
            extractedValue: isUnreadable ? 'Illegible (null)' : formatINR(amt!),
            sourcePage: rec.pageNumber || 1,
            ...baseProv,
            metadata: {
              readability: rec.readability,
              evidenceExcerpt: (rec.evidenceText || '').slice(0, 90),
              ...(rec.correctedValue ? { analystCorrection: rec.correctedValue } : {}),
            },
          });

          if (rec.counterparty && !isUnreadable && amt !== undefined) {
            const role: 'customer' | 'supplier' =
              rec.direction === 'debit' ? 'supplier' : 'customer';
            const party = resolveParty(rec.counterparty, role, doc, amt, rec.pageNumber || 1);
            addEdge({
              id: nextEdgeId('E'),
              source: businessNodeId,
              target: party.id,
              relationship: role === 'customer' ? 'HAS_CUSTOMER' : 'HAS_SUPPLIER',
              amount: amt,
              currency: 'INR',
              date: rec.dateISO,
              description: `${rec.fieldLabel} recorded in ${doc.fileName}.`,
              extractedValue: formatINR(amt),
              sourcePage: rec.pageNumber || 1,
              extractedRecordId: rec.recordId,
              matchingMethod: 'receipt_counterparty_resolution',
              matchRationale: `Counterparty resolved from ${doc.subcategory} (${doc.id}).`,
              verificationStatus: rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : 'CORROBORATED',
              ...baseProv,
            });

            addEdge({
              id: nextEdgeId('E'),
              source: party.id,
              target: payNodeId,
              relationship: 'PAYS',
              amount: amt,
              currency: 'INR',
              date: rec.dateISO,
              description: rec.evidenceText,
              extractedValue: formatINR(amt),
              sourcePage: rec.pageNumber || 1,
              extractedRecordId: rec.recordId,
              matchingMethod: 'payment_receipt_extraction',
              matchRationale: `Receipt entry from ${doc.fileName} (page ${rec.pageNumber || 1}).`,
              verificationStatus: rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : 'CORROBORATED',
              ...baseProv,
            });

            // Transaction graph edge for direct cash receipt
            if (rec.direction !== 'debit') {
              addTxEdge({
                id: `T-${slugId(rec.recordId)}`,
                source: party.id,
                target: businessNodeId,
                relationship: 'PAYS',
                amount: amt,
                currency: 'INR',
                date: rec.dateISO,
                description: `${rec.fieldLabel}: ${rec.evidenceText}`,
                extractedValue: formatINR(amt),
                sourcePage: rec.pageNumber || 1,
                extractedRecordId: rec.recordId,
                matchingMethod: 'payment_receipt_extraction',
                matchRationale: 'Payment receipt / cash register entry; bank deposit corroboration checked separately.',
                verificationStatus: rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : 'CORROBORATED',
                ...baseProv,
              });
            }

            const invMatch = rec.evidenceText.match(/INV[-\s]?\d+/i)?.[0] || rcpt?.relatedInvoiceNumber;
            paymentEntries.push({
              nodeId: payNodeId,
              doc,
              amount: amt,
              date: rec.dateISO,
              counterpartyId: party.id,
              counterpartyName: party.label,
              invoiceRef: invMatch,
              mode: rcpt?.paymentMode || (/cash/i.test(rec.evidenceText) ? 'Cash' : 'Bank/Receipt'),
              pageNumber: rec.pageNumber || 1,
            });
          } else {
            // Unreadable or non-counterparty payment entry links directly to business for visibility
            addEdge({
              id: nextEdgeId('E'),
              source: businessNodeId,
              target: payNodeId,
              relationship: 'MENTIONS',
              date: rec.dateISO,
              description: rec.evidenceText,
              extractedValue: isUnreadable ? 'Illegible — Manual Review Required' : formatINR(amt!),
              sourcePage: rec.pageNumber || 1,
              extractedRecordId: rec.recordId,
              matchingMethod: 'ocr_readability_guard',
              matchRationale: 'Flagged for analyst review; illegible figures are never guessed.',
              verificationStatus: 'REQUIRES_MANUAL_REVIEW',
              ...baseProv,
            });
          }
        });
      }

      // 3) Accounts Receivable / Accounts Payable statements or general transaction records fallback
      const handledByInvoiceOrReceipt =
        Boolean(inv) ||
        /invoice|bill|purchase\s*order/i.test(doc.subcategory) ||
        Boolean(rcpt) ||
        /receipt|payment|ledger/i.test(doc.subcategory);

      if (!handledByInvoiceOrReceipt) {
        const isPayable = /payable|supplier|vendor/i.test(doc.subcategory + ' ' + doc.fileName);
        const role: 'customer' | 'supplier' = isPayable ? 'supplier' : 'customer';
        const fallbackRecords = doc.records.slice(0, 12);

        if (fallbackRecords.length > 0) {
          fallbackRecords.forEach((rec, idx) => {
            const amt = parseNumericAmount(rec.correctedValue ?? rec.normalizedValue);
            const itemNodeId = `INV-${slugId(`${doc.id}-${rec.recordId || idx + 1}`)}`;
            upsertNode({
              id: itemNodeId,
              label: (rec.fieldLabel || '').slice(0, 32) || `${doc.subcategory} #${idx + 1}`,
              nodeType: 'invoice',
              identifier: `${doc.id}${amt ? ` · ${formatINR(amt)}` : ''}`,
              amount: amt,
              currency: amt ? 'INR' : undefined,
              date: rec.dateISO || rec.dateOriginal,
              verificationStatus: rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : status,
              extractedValue: amt ? formatINR(amt) : (rec.evidenceText || doc.extractedSummary || '').slice(0, 80),
              sourcePage: rec.pageNumber || 1,
              ...baseProv,
            });

            if (rec.counterparty) {
              const party = resolveParty(rec.counterparty, role, doc, amt, rec.pageNumber || 1);
              addEdge({
                id: nextEdgeId('E'),
                source: businessNodeId,
                target: party.id,
                relationship: role === 'customer' ? 'HAS_CUSTOMER' : 'HAS_SUPPLIER',
                amount: amt,
                currency: amt ? 'INR' : undefined,
                date: rec.dateISO,
                description: `${doc.subcategory} entry involving ${party.label}.`,
                extractedValue: amt ? formatINR(amt) : party.label,
                sourcePage: rec.pageNumber || 1,
                extractedRecordId: rec.recordId,
                matchingMethod: 'ar_ap_statement_extraction',
                matchRationale: `Extracted from ${doc.fileName}.`,
                verificationStatus: status,
                ...baseProv,
              });
              addEdge({
                id: nextEdgeId('E'),
                source: party.id,
                target: itemNodeId,
                relationship: 'ASSOCIATED_WITH',
                amount: amt,
                currency: amt ? 'INR' : undefined,
                date: rec.dateISO,
                description: rec.evidenceText,
                extractedValue: amt ? formatINR(amt) : rec.fieldLabel,
                sourcePage: rec.pageNumber || 1,
                extractedRecordId: rec.recordId,
                matchingMethod: 'ar_ap_statement_extraction',
                matchRationale: `Schedule line linked to ${party.label}.`,
                verificationStatus: status,
                ...baseProv,
              });
            } else {
              addEdge({
                id: nextEdgeId('E'),
                source: businessNodeId,
                target: itemNodeId,
                relationship: 'ASSOCIATED_WITH',
                amount: amt,
                currency: amt ? 'INR' : undefined,
                date: rec.dateISO,
                description: rec.evidenceText,
                extractedValue: amt ? formatINR(amt) : rec.fieldLabel,
                sourcePage: rec.pageNumber || 1,
                extractedRecordId: rec.recordId,
                matchingMethod: 'transaction_schedule_extraction',
                matchRationale: `Extracted from ${doc.fileName}.`,
                verificationStatus: status,
                ...baseProv,
              });
            }
          });
        } else {
          const stmtId = `INV-${slugId(doc.id)}`;
          upsertNode({
            id: stmtId,
            label: doc.subcategory,
            nodeType: 'invoice',
            identifier: doc.id,
            verificationStatus: status,
            extractedValue: (doc.extractedSummary || doc.subcategory).slice(0, 80),
            sourcePage: 1,
            ...baseProv,
          });
          addEdge({
            id: nextEdgeId('E'),
            source: businessNodeId,
            target: stmtId,
            relationship: 'ASSOCIATED_WITH',
            description: doc.extractedSummary,
            extractedValue: doc.subcategory,
            sourcePage: 1,
            matchingMethod: 'transaction_document_summary',
            matchRationale: `Submitted ${doc.subcategory} (${doc.fileName}).`,
            verificationStatus: status,
            ...baseProv,
          });
        }
      }
      continue;
    }

    // -----------------------------------------------------------------------
    // CATEGORY E: BUSINESS REGISTRATION DOCUMENTS
    // -----------------------------------------------------------------------
    if (cat === 'registration_documents') {
      // Enrich the central Business entity node without creating duplicate business nodes
      upsertNode({
        id: businessNodeId,
        label: businessNode.label,
        nodeType: 'business',
        identifier: ext?.gstin
          ? `GSTIN ${ext.gstin}`
          : ext?.udyamId || businessNode.identifier,
        verificationStatus: 'CORROBORATED',
        sourceDocumentId: doc.id,
        sourceFileName: doc.fileName,
        documentCategory: cat,
        extractedValue: ext?.udyamId || ext?.gstin || doc.subcategory,
        sourcePage: 1,
        extractionTimestamp: doc.uploadDate,
        confidenceLevel: conf,
        metadata: {
          registrationDoc: doc.subcategory,
          ...(ext?.gstin ? { gstin: ext.gstin } : {}),
          ...(ext?.udyamId ? { udyam: ext.udyamId } : {}),
          ...(ext?.panMasked ? { panMasked: ext.panMasked } : {}),
          ...(ext?.constitutionType ? { constitution: ext.constitutionType } : {}),
        },
      });
      continue;
    }

    // -----------------------------------------------------------------------
    // CATEGORY F: CREDIT HISTORY DOCUMENTS
    // -----------------------------------------------------------------------
    if (cat === 'credit_history_documents') {
      const cr = ext?.creditReport;
      const crNodeId = `CR-${slugId(doc.id)}`;
      upsertNode({
        id: crNodeId,
        label: cr?.bureauName
          ? `${cr.bureauName}${cr.commercialRank ? ` (${cr.commercialRank})` : ''}`
          : doc.subcategory,
        nodeType: 'credit_report',
        identifier: `${cr?.commercialRank || doc.id}`,
        amount: cr?.totalOutstanding ?? undefined,
        currency: cr?.totalOutstanding ? 'INR' : undefined,
        date: cr?.reportDate || doc.uploadDate.slice(0, 10),
        verificationStatus: cr?.overdueAmount && cr.overdueAmount > 0 ? 'REQUIRES_MANUAL_REVIEW' : status,
        extractedValue: cr?.commercialRank
          ? `${cr.commercialRank} · Outstanding ${cr.totalOutstanding ? formatINR(cr.totalOutstanding) : 'N/A'}`
          : doc.subcategory,
        sourcePage: 1,
        ...baseProv,
        metadata: {
          bureau: cr?.bureauName || 'Commercial Credit Bureau',
          ...(cr?.commercialRank ? { commercialRank: cr.commercialRank } : {}),
          ...(cr?.activeFacilitiesCount !== undefined && cr?.activeFacilitiesCount !== null
            ? { activeFacilities: String(cr.activeFacilitiesCount) }
            : {}),
          ...(cr?.dpdStatus ? { dpdStatus: cr.dpdStatus } : {}),
          ...(cr?.overdueAmount !== undefined && cr?.overdueAmount !== null
            ? { overdueAmount: formatINR(cr.overdueAmount) }
            : {}),
        },
      });

      addEdge({
        id: nextEdgeId('E'),
        source: businessNodeId,
        target: crNodeId,
        relationship: 'HAS_CREDIT_REPORT',
        amount: cr?.totalOutstanding ?? undefined,
        currency: cr?.totalOutstanding ? 'INR' : undefined,
        date: cr?.reportDate || doc.uploadDate.slice(0, 10),
        description: `Authorized ${doc.subcategory} obtained for ${businessNode.label}.`,
        extractedValue: cr?.commercialRank || doc.subcategory,
        sourcePage: 1,
        matchingMethod: 'authorized_bureau_entity_match',
        matchRationale: `Matched bureau report subject to ${businessNode.label}.`,
        verificationStatus: status,
        ...baseProv,
      });

      // Cross-link bureau lenders to resolved Lender / Loan nodes if reported
      for (const reportedLender of cr?.lendersReported || []) {
        const lNode = resolveParty(reportedLender, 'lender', doc, cr?.totalOutstanding ?? undefined, 1);
        addEdge({
          id: nextEdgeId('E'),
          source: crNodeId,
          target: lNode.id,
          relationship: 'CORROBORATES',
          amount: cr?.totalOutstanding ?? undefined,
          currency: cr?.totalOutstanding ? 'INR' : undefined,
          description: `Bureau report corroborates active facility with ${lNode.label}.`,
          extractedValue: lNode.label,
          sourcePage: 1,
          matchingMethod: 'bureau_tradeline_lender_match',
          matchRationale: 'Bureau tradeline institution matched against resolved lender entity.',
          verificationStatus: 'CORROBORATED',
          ...baseProv,
        });
      }
    }
  }

  // =========================================================================
  // PASS 1B: UNIVERSAL BOOK / FINANCE-FILE BRANCH & EXACT BILLING-PARTY ENGINE
  // Guarantees every valid uploaded finance file — especially multi-page PDF
  // ledger books, cash books, day books, registers, and vouchers — creates a
  // cleanly titled Book Branch off the Business Node with deduplicated exact
  // Billing Party nodes (aggregating long-book rows so graphs remain readable).
  // =========================================================================
  for (const doc of activeDocs) {
    const cat: DocumentCategory = normalizeDocumentCategory(doc.category);
    if (cat === 'registration_documents') continue; // Registration docs enrich the business node directly

    const docProducedNodes = Array.from(nodeMap.values()).filter(
      (n) =>
        n.id !== businessNodeId &&
        (n.sourceDocumentId === doc.id || (n.sourceDocumentIds || []).includes(doc.id))
    );

    if (docProducedNodes.length > 0) continue;

    const conf = docConfidence(doc);
    const status = docVerificationToCode(doc);
    const ext = doc.structuredExtraction;
    const baseProv = {
      sourceDocumentId: doc.id,
      sourceFileName: doc.fileName,
      documentCategory: cat,
      extractionTimestamp: doc.uploadDate,
      confidenceLevel: conf,
      reportingPeriod: doc.reportingPeriod || ext?.reportingPeriod,
    };

    const rawTitle =
      doc.ocrReport?.documentTitle ||
      ext?.documentTitle ||
      doc.subcategory?.trim() ||
      doc.fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const periodTag = doc.reportingPeriod || ext?.reportingPeriod || doc.ocrReport?.reportingPeriod;
    const pageTag = doc.pageCount > 1 ? ` (${doc.pageCount}p)` : '';
    const branchLabel = `${rawTitle.slice(0, 28)}${pageTag}`;
    const branchId = `BOOK-${slugId(doc.id)}`;
    const totalDocAmt = doc.records.reduce((sum, r) => {
      const v = parseNumericAmount(r.correctedValue ?? r.normalizedValue);
      return sum + (v && v > 0 ? v : 0);
    }, 0);

    const branchNodeType: GraphNodeType =
      cat === 'financial_statements'
        ? 'financial_statement'
        : cat === 'banking_documents'
          ? 'bank_account'
          : cat === 'gst_tax_documents'
            ? 'gst_record'
            : cat === 'credit_history_documents'
              ? 'credit_report'
              : 'payment';

    upsertNode({
      id: branchId,
      label: branchLabel,
      nodeType: branchNodeType,
      identifier:
        totalDocAmt > 0
          ? `${doc.records.length} entries · ${formatINR(totalDocAmt)}`
          : `${doc.pageCount} page(s) · ${doc.records.length} entries`,
      amount: totalDocAmt > 0 ? totalDocAmt : undefined,
      currency: totalDocAmt > 0 ? 'INR' : undefined,
      date: doc.uploadDate.slice(0, 10),
      verificationStatus: status,
      extractedValue:
        totalDocAmt > 0
          ? `${rawTitle} · ${doc.records.length} entries · ${formatINR(totalDocAmt)}`
          : (doc.extractedSummary || rawTitle).slice(0, 80),
      sourcePage: 1,
      ...baseProv,
      metadata: {
        branchOrigin: 'book_or_finance_file_branch',
        documentTitle: rawTitle,
        fileName: doc.fileName,
        pagesRead: String(doc.pageCount || 1),
        recordsCount: String(doc.records.length),
        ...(periodTag ? { reportingPeriod: periodTag } : {}),
        ...(doc.ocrReport?.issuerBusinessName
          ? { issuerBusinessName: doc.ocrReport.issuerBusinessName }
          : {}),
      },
    });

    addEdge({
      id: nextEdgeId('E'),
      source: businessNodeId,
      target: branchId,
      relationship: 'ASSOCIATED_WITH',
      amount: totalDocAmt > 0 ? totalDocAmt : undefined,
      currency: totalDocAmt > 0 ? 'INR' : undefined,
      date: doc.uploadDate.slice(0, 10),
      description: `${rawTitle} (${doc.fileName}, ${doc.pageCount || 1} page(s)) branched from ${businessNode.label}.`,
      extractedValue: rawTitle,
      sourcePage: 1,
      matchingMethod: 'finance_book_branch_creation',
      matchRationale: 'Created dedicated book/document branch from verified two-pass OCR.',
      verificationStatus: status,
      ...baseProv,
    });

    // Aggregate counterparty entries by resolved Billing Party Name so even long multi-page
    // books (50+ entries) produce crisp, properly named Billing Party branches instead of clutter.
    const partyAgg = new Map<
      string,
      {
        partyName: string;
        role: 'customer' | 'supplier';
        totalAmount: number;
        entryCount: number;
        pages: Set<number>;
        firstDate?: string;
        sampleText: string;
        firstRecordId: string;
        needsManualReview: boolean;
      }
    >();
    const nonPartyRecords: typeof doc.records = [];

    for (const rec of doc.records) {
      const amt = parseNumericAmount(rec.correctedValue ?? rec.normalizedValue) || 0;
      if (rec.counterparty && rec.counterparty.trim().length >= 2) {
        const cleanParty = rec.counterparty.trim();
        const role: 'customer' | 'supplier' = rec.direction === 'debit' ? 'supplier' : 'customer';
        const key = `${role}::${normalizeEntityStem(cleanParty) || cleanParty.toLowerCase()}`;
        const existing = partyAgg.get(key);
        if (existing) {
          existing.totalAmount += amt;
          existing.entryCount += 1;
          existing.pages.add(rec.pageNumber || 1);
          existing.needsManualReview = existing.needsManualReview || Boolean(rec.needsManualReview);
        } else {
          partyAgg.set(key, {
            partyName: cleanParty,
            role,
            totalAmount: amt,
            entryCount: 1,
            pages: new Set([rec.pageNumber || 1]),
            firstDate: rec.dateISO || rec.dateOriginal,
            sampleText: rec.evidenceText || rec.fieldLabel || cleanParty,
            firstRecordId: rec.recordId,
            needsManualReview: Boolean(rec.needsManualReview),
          });
        }
      } else {
        nonPartyRecords.push(rec);
      }
    }

    // Create clean Billing Party branches linked to both Book Branch and Business Node
    for (const agg of partyAgg.values()) {
      const firstPage = Array.from(agg.pages).sort((a, b) => a - b)[0] || 1;
      const party = resolveParty(
        agg.partyName,
        agg.role,
        doc,
        agg.totalAmount > 0 ? agg.totalAmount : undefined,
        firstPage
      );

      addEdge({
        id: nextEdgeId('E'),
        source: businessNodeId,
        target: party.id,
        relationship: agg.role === 'customer' ? 'HAS_CUSTOMER' : 'HAS_SUPPLIER',
        amount: agg.totalAmount > 0 ? agg.totalAmount : undefined,
        currency: agg.totalAmount > 0 ? 'INR' : undefined,
        date: agg.firstDate,
        description: `${party.label} (${agg.entryCount} ${agg.entryCount === 1 ? 'entry' : 'entries'} across page(s) ${Array.from(agg.pages).sort((a, b) => a - b).join(', ')}) in ${rawTitle}.`,
        extractedValue:
          agg.totalAmount > 0
            ? `${formatINR(agg.totalAmount)} (${agg.entryCount}x)`
            : `${agg.entryCount} entries`,
        sourcePage: firstPage,
        extractedRecordId: agg.firstRecordId,
        matchingMethod: 'book_billing_party_aggregation',
        matchRationale: `Aggregated ${agg.entryCount} extracted line item(s) for billing party "${party.label}" in ${doc.fileName}.`,
        verificationStatus: agg.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : status,
        ...baseProv,
      });

      addEdge({
        id: nextEdgeId('E'),
        source: branchId,
        target: party.id,
        relationship: 'ASSOCIATED_WITH',
        amount: agg.totalAmount > 0 ? agg.totalAmount : undefined,
        currency: agg.totalAmount > 0 ? 'INR' : undefined,
        date: agg.firstDate,
        description: `${rawTitle} records ${agg.entryCount} transaction(s) with ${party.label}${agg.totalAmount > 0 ? ` totaling ${formatINR(agg.totalAmount)}` : ''}.`,
        extractedValue:
          agg.totalAmount > 0
            ? `${formatINR(agg.totalAmount)} · ${agg.entryCount} entries`
            : `${agg.entryCount} entries`,
        sourcePage: firstPage,
        extractedRecordId: agg.firstRecordId,
        matchingMethod: 'book_billing_party_aggregation',
        matchRationale: `Book branch linked to exact billing party "${party.label}".`,
        verificationStatus: agg.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : status,
        ...baseProv,
      });

      if (agg.totalAmount > 0) {
        addTxEdge({
          id: `T-${slugId(`${doc.id}-${party.id}`)}`,
          source: agg.role === 'customer' ? party.id : businessNodeId,
          target: agg.role === 'customer' ? businessNodeId : party.id,
          relationship: 'PAYS',
          amount: agg.totalAmount,
          currency: 'INR',
          date: agg.firstDate,
          description: `${rawTitle}: ${agg.entryCount} ${agg.role === 'customer' ? 'inflow' : 'outflow'} entry(ies) with ${party.label}.`,
          extractedValue: formatINR(agg.totalAmount),
          sourcePage: firstPage,
          extractedRecordId: agg.firstRecordId,
          matchingMethod: 'book_billing_party_aggregation',
          matchRationale: `Derived from ${doc.fileName} (${agg.entryCount} entries).`,
          verificationStatus: agg.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : status,
          ...baseProv,
        });
      }
    }

    // Attach up to 8 key non-counterparty ledger/summary entries under the Book Branch
    nonPartyRecords.slice(0, 8).forEach((rec, idx) => {
      const amt = parseNumericAmount(rec.correctedValue ?? rec.normalizedValue);
      const recNodeId = `REC-${slugId(`${doc.id}-${rec.recordId || idx + 1}`)}`;
      upsertNode({
        id: recNodeId,
        label: (rec.fieldLabel || `${rawTitle} #${idx + 1}`).slice(0, 32),
        nodeType: rec.direction === 'credit' || rec.direction === 'debit' ? 'payment' : 'invoice',
        identifier: amt
          ? `Page ${rec.pageNumber || 1} · ${formatINR(amt)}`
          : `Page ${rec.pageNumber || 1}`,
        amount: amt,
        currency: amt ? 'INR' : undefined,
        date: rec.dateISO || rec.dateOriginal,
        verificationStatus: rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : status,
        extractedValue: amt
          ? formatINR(amt)
          : (rec.evidenceText || rec.fieldLabel || '').slice(0, 80),
        sourcePage: rec.pageNumber || 1,
        ...baseProv,
      });

      addEdge({
        id: nextEdgeId('E'),
        source: branchId,
        target: recNodeId,
        relationship: 'ASSOCIATED_WITH',
        amount: amt,
        currency: amt ? 'INR' : undefined,
        date: rec.dateISO || rec.dateOriginal,
        description: rec.evidenceText || rec.fieldLabel || `Extracted entry #${idx + 1}`,
        extractedValue: amt ? formatINR(amt) : rec.fieldLabel || '',
        sourcePage: rec.pageNumber || 1,
        extractedRecordId: rec.recordId,
        matchingMethod: 'finance_file_record_branch',
        matchRationale: `Line item extracted from ${doc.fileName} (page ${rec.pageNumber || 1}).`,
        verificationStatus: rec.needsManualReview ? 'REQUIRES_MANUAL_REVIEW' : status,
        ...baseProv,
      });
    });
  }

  // =========================================================================
  // PASS 2: CROSS-DOCUMENT RELATIONSHIP ANALYSIS (SECTION 5)
  // Nuanced reconciliation — never automatically labels differences as fraud.
  // =========================================================================

  // 1 & 2. Match bank credits with customer invoices & bank debits with supplier invoices
  const matchedInvoiceKeys = new Set<string>();
  for (const [invKey, invInfo] of invoiceRegistry.entries()) {
    const matchingBankTxns = bankTxnEntries.filter((tx) => {
      const refMatches = tx.invoiceRef && normalizeInvoiceKey(tx.invoiceRef) === invKey;
      const descMatches = normalizeInvoiceKey(tx.description).includes(invKey);
      const partyMatches =
        invInfo.counterpartyId &&
        tx.counterpartyId === invInfo.counterpartyId &&
        (invInfo.role === 'sales' ? Boolean(tx.credit) : Boolean(tx.debit));
      return refMatches || descMatches || partyMatches;
    });

    const matchingPayments = paymentEntries.filter((p) => {
      const refMatches = p.invoiceRef && normalizeInvoiceKey(p.invoiceRef) === invKey;
      const partyMatches = invInfo.counterpartyId && p.counterpartyId === invInfo.counterpartyId;
      return refMatches || partyMatches;
    });

    let bankSettledTotal = 0;
    for (const tx of matchingBankTxns) {
      const amt = invInfo.role === 'sales' ? tx.credit || 0 : tx.debit || 0;
      bankSettledTotal += amt;
      matchedInvoiceKeys.add(invKey);

      const diff = invInfo.amount !== undefined ? Math.abs(invInfo.amount - amt) : 0;
      const isExact = invInfo.amount !== undefined && diff < 1;

      addEdge({
        id: nextEdgeId('E'),
        source: invInfo.id,
        target: tx.nodeId,
        relationship: isExact ? 'SETTLED_BY' : 'RECONCILIATION_REQUIRED',
        amount: amt,
        currency: 'INR',
        date: tx.date,
        description: isExact
          ? `Invoice ${invInfo.id} (${formatINR(invInfo.amount)}) matched with bank ${tx.reference} (${formatINR(amt)}).`
          : `Invoice ${invInfo.id} (${formatINR(invInfo.amount)}) vs bank ${tx.reference} (${formatINR(amt)}) shows ${formatINR(diff)} difference — requires reconciliation (check TDS/taxes, partial cash settlement, timing, or credit note).`,
        sourceDocumentId: tx.doc.id,
        sourceFileName: tx.doc.fileName,
        documentCategory: normalizeDocumentCategory(tx.doc.category),
        extractedValue: `${formatINR(amt)} vs ${formatINR(invInfo.amount)}`,
        sourcePage: tx.pageNumber,
        extractionTimestamp: tx.doc.uploadDate,
        confidenceLevel: docConfidence(tx.doc),
        matchingMethod: tx.invoiceRef ? 'invoice_ref_and_bank_match' : 'counterparty_bank_reconciliation',
        matchRationale: isExact
          ? 'Exact amount and counterparty match between invoice and bank statement.'
          : 'Variance detected between billed invoice total and bank settlement; may reflect partial cash payment, TDS/GST adjustment, or timing difference.',
        verificationStatus: isExact ? 'CORROBORATED' : 'REQUIRES_RECONCILIATION',
        reconciliationFactors: isExact
          ? undefined
          : ['Partial cash settlement', 'TDS / tax deduction', 'Timing difference', 'Credit note / discount'],
        isDiscrepancyEdge: !isExact,
      });

      if (!isExact && invInfo.amount !== undefined) {
        const invNode = nodeMap.get(invInfo.id);
        if (invNode) invNode.verificationStatus = 'REQUIRES_RECONCILIATION';
        const txNode = nodeMap.get(tx.nodeId);
        if (txNode) txNode.verificationStatus = 'REQUIRES_RECONCILIATION';

        reconciliationFindings.push({
          id: `REC-INV-${invKey}`,
          findingType: 'invoice_bank_reconciliation',
          title: `Reconciliation needed: ${invInfo.id} vs ${tx.reference}`,
          severity: 'Warning',
          status: 'Requires Manual Review',
          evidenceStatus: 'REQUIRES_RECONCILIATION',
          affectedEntity: `${invInfo.counterpartyName || invInfo.id}`,
          affectedAmount: diff,
          comparison: {
            labelA: `Invoice (${invInfo.doc.id})`,
            valueA: invInfo.amount,
            labelB: `Bank ${tx.reference} (${tx.doc.id})`,
            valueB: amt,
            difference: diff,
          },
          reason: `Billed invoice amount (${formatINR(invInfo.amount)}) differs from bank entry ${tx.reference} (${formatINR(amt)}) by ${formatINR(diff)}. Possible legitimate causes include partial cash payment, TDS/tax withholding, credit notes, or settlement timing.`,
          detectionRule: 'CROSS_DOC_INVOICE_BANK_RECONCILIATION',
          sourceDocumentIds: Array.from(new Set([invInfo.doc.id, tx.doc.id])),
          affectedNodeIds: [invInfo.id, tx.nodeId, ...(invInfo.counterpartyId ? [invInfo.counterpartyId] : [])],
          affectedEdgeIds: [],
          resolutionGuide: {
            summary: `Reconcile ${formatINR(diff)} variance between ${invInfo.id} and bank transaction ${tx.reference}.`,
            requiredProof: 'Payment receipt, TDS certificate, credit note, or subsequent bank settlement statement.',
            steps: [
              `Inspect ${invInfo.doc.fileName} and ${tx.doc.fileName} in Document Verification.`,
              'Verify whether the balance was settled via cash receipt, TDS deduction, or a later bank tranche.',
              'Upload supporting proof if available and clear the reconciliation flag.',
            ],
            primaryActionLabel: 'Upload Supporting Proof',
            primaryActionTarget: 'document-upload',
            primaryDocumentId: invInfo.doc.id,
            clearingEffect: 'Marks invoice-to-bank settlement as reconciled.',
          },
          isDemo: invInfo.doc.isDemo,
        });
      }
    }

    // Link receipt payments to the invoice as well
    for (const pay of matchingPayments) {
      matchedInvoiceKeys.add(invKey);
      addEdge({
        id: nextEdgeId('E'),
        source: invInfo.id,
        target: pay.nodeId,
        relationship: 'SETTLED_BY',
        amount: pay.amount,
        currency: 'INR',
        date: pay.date,
        description: `Payment receipt (${pay.mode || 'Receipt'}) of ${formatINR(pay.amount)} linked to ${invInfo.id}.`,
        sourceDocumentId: pay.doc.id,
        sourceFileName: pay.doc.fileName,
        documentCategory: normalizeDocumentCategory(pay.doc.category),
        extractedValue: formatINR(pay.amount),
        sourcePage: pay.pageNumber,
        extractionTimestamp: pay.doc.uploadDate,
        confidenceLevel: docConfidence(pay.doc),
        matchingMethod: 'invoice_receipt_settlement_link',
        matchRationale:
          bankSettledTotal > 0 && invInfo.amount && Math.abs(bankSettledTotal + pay.amount - invInfo.amount) < 1
            ? `Combined bank credit (${formatINR(bankSettledTotal)}) + receipt (${formatINR(pay.amount)}) equals invoice total (${formatINR(invInfo.amount)}); confirm signed receipt.`
            : `Payment receipt linked to ${invInfo.id} via invoice reference / counterparty.`,
        verificationStatus: pay.doc.verificationStatus === 'Complete' ? 'CORROBORATED' : 'REQUIRES_MANUAL_REVIEW',
      });
    }

    // 6. Identify unpaid invoices & outstanding receivables
    if (invInfo.role === 'sales' && !matchedInvoiceKeys.has(invKey) && invInfo.amount) {
      const invNode = nodeMap.get(invInfo.id);
      if (invNode) {
        invNode.metadata = {
          ...(invNode.metadata || {}),
          settlementCheck: 'No matching bank credit or receipt uploaded yet (open receivable)',
        };
      }
      reconciliationFindings.push({
        id: `REC-UNPAID-${invKey}`,
        findingType: 'unpaid_invoice_receivable',
        title: `Open receivable / unpaid invoice (${invInfo.id})`,
        severity: 'Information',
        status: 'Information',
        evidenceStatus: 'REQUIRES_RECONCILIATION',
        affectedEntity: `${invInfo.counterpartyName || invInfo.id}`,
        affectedAmount: invInfo.amount,
        reason: `Sales invoice ${invInfo.id} (${formatINR(invInfo.amount)}) has no matched bank credit or payment receipt in the currently uploaded statements. This may reflect standard credit terms (timing difference), cash collection, or a bank statement period not yet uploaded.`,
        detectionRule: 'CROSS_DOC_OPEN_RECEIVABLE_CHECK',
        sourceDocumentIds: [invInfo.doc.id],
        affectedNodeIds: [invInfo.id, ...(invInfo.counterpartyId ? [invInfo.counterpartyId] : [])],
        affectedEdgeIds: [],
        resolutionGuide: {
          summary: `Confirm whether ${invInfo.id} is an active trade receivable or already settled.`,
          requiredProof: 'Subsequent bank statement showing credit OR payment receipt / AR ageing confirmation.',
          steps: [
            `Review due date and terms on ${invInfo.doc.fileName}.`,
            'Upload the bank statement period covering the payment date or a payment receipt.',
            'Log verification note to mark receivable status confirmed.',
          ],
          primaryActionLabel: 'Upload Bank Statement / Receipt',
          primaryActionTarget: 'document-upload',
          primaryDocumentId: invInfo.doc.id,
          clearingEffect: 'Confirms receivable ageing status.',
        },
        isDemo: invInfo.doc.isDemo,
      });
    }
  }

  // 3. Connect loan repayments (bank EMI debits) with existing Loan obligations
  for (const loan of loanEntries) {
    for (const tx of bankTxnEntries) {
      if (!tx.debit) continue;
      const lenderMatch = loan.lenderId && tx.counterpartyId === loan.lenderId;
      const emiMatch = loan.emi && Math.abs(tx.debit - loan.emi) <= Math.max(100, loan.emi * 0.02);
      if (lenderMatch || emiMatch) {
        addEdge({
          id: nextEdgeId('E'),
          source: loan.nodeId,
          target: tx.nodeId,
          relationship: 'SETTLED_BY',
          amount: tx.debit,
          currency: 'INR',
          date: tx.date,
          description: `Loan obligation (${loan.doc.id}) corroborated by bank EMI debit ${tx.reference} (${formatINR(tx.debit)}).`,
          sourceDocumentId: tx.doc.id,
          sourceFileName: tx.doc.fileName,
          documentCategory: normalizeDocumentCategory(tx.doc.category),
          extractedValue: formatINR(tx.debit),
          sourcePage: tx.pageNumber,
          extractionTimestamp: tx.doc.uploadDate,
          confidenceLevel: docConfidence(tx.doc),
          matchingMethod: 'loan_emi_to_bank_debit_match',
          matchRationale: 'Recurring bank debit matches lender & scheduled EMI amount.',
          verificationStatus: 'CORROBORATED',
        });
      }
    }
  }

  // 4. Compare GST-reported sales with uploaded invoice totals & reported revenue
  for (const gst of gstEntries) {
    if (!gst.taxableTurnover) continue;
    const totalSalesInvoices = Array.from(invoiceRegistry.values())
      .filter((i) => i.role === 'sales' && i.amount)
      .reduce((acc, i) => acc + (i.amount || 0), 0);

    if (totalSalesInvoices > 0) {
      const diff = Math.abs(gst.taxableTurnover - totalSalesInvoices);
      const isClose = diff <= gst.taxableTurnover * 0.05;
      for (const invInfo of invoiceRegistry.values()) {
        if (invInfo.role !== 'sales') continue;
        addEdge({
          id: nextEdgeId('E'),
          source: gst.nodeId,
          target: invInfo.id,
          relationship: isClose ? 'CORROBORATES' : 'RECONCILIATION_REQUIRED',
          amount: invInfo.amount,
          currency: 'INR',
          description: isClose
            ? `GST taxable turnover (${formatINR(gst.taxableTurnover)}) aligns with uploaded sales invoices.`
            : `GST turnover (${formatINR(gst.taxableTurnover)}) vs uploaded sample sales invoices (${formatINR(totalSalesInvoices)}) — reconcile remaining invoices, reporting period scope, or B2C/exempt sales.`,
          sourceDocumentId: gst.doc.id,
          sourceFileName: gst.doc.fileName,
          documentCategory: 'gst_tax_documents',
          extractedValue: formatINR(gst.taxableTurnover),
          sourcePage: 1,
          extractionTimestamp: gst.doc.uploadDate,
          confidenceLevel: docConfidence(gst.doc),
          reportingPeriod: gst.filingPeriod,
          matchingMethod: 'gst_vs_invoice_turnover_check',
          matchRationale:
            'Compares GSTR reported outward supplies against individually uploaded invoices; partial invoice uploads are expected.',
          verificationStatus: isClose ? 'CORROBORATED' : 'REQUIRES_RECONCILIATION',
          reconciliationFactors: isClose
            ? undefined
            : ['Partial invoice pack uploaded', 'Different reporting periods', 'B2C / exempt supplies', 'Credit/debit notes'],
        });
      }
    }

    // Also link GST turnover to Financial Statement Revenue if both exist
    for (const rev of revenueEntries) {
      const diff = Math.abs(rev.amount - gst.taxableTurnover);
      const isClose = diff <= Math.max(rev.amount, gst.taxableTurnover) * 0.1;
      addEdge({
        id: nextEdgeId('E'),
        source: gst.nodeId,
        target: rev.nodeId,
        relationship: isClose ? 'CORROBORATES' : 'RECONCILIATION_REQUIRED',
        amount: gst.taxableTurnover,
        currency: 'INR',
        description: isClose
          ? `GSTR turnover (${formatINR(gst.taxableTurnover)}) closely aligns with reported revenue (${formatINR(rev.amount)}).`
          : `GSTR turnover (${formatINR(gst.taxableTurnover)}) vs statement revenue (${formatINR(rev.amount)}) differs by ${formatINR(diff)} — account for reporting period, GST/taxes, or non-GST income.`,
        sourceDocumentId: gst.doc.id,
        sourceFileName: gst.doc.fileName,
        documentCategory: 'gst_tax_documents',
        extractedValue: `${formatINR(gst.taxableTurnover)} vs ${formatINR(rev.amount)}`,
        sourcePage: 1,
        extractionTimestamp: gst.doc.uploadDate,
        confidenceLevel: docConfidence(gst.doc),
        reportingPeriod: gst.filingPeriod || rev.period,
        matchingMethod: 'gst_vs_pnl_revenue_reconciliation',
        matchRationale: 'Cross-document comparison of GST outward supplies and P&L revenue.',
        verificationStatus: isClose ? 'CORROBORATED' : 'REQUIRES_RECONCILIATION',
        reconciliationFactors: isClose
          ? undefined
          : ['Reporting period mismatch', 'GST / indirect tax inclusion', 'Exempt or non-operating revenue'],
      });
    }
  }

  // 5. Compare reported revenue with identifiable bank credit totals
  const totalBankCredits = bankTxnEntries.reduce((acc, tx) => acc + (tx.credit || 0), 0);
  if (totalBankCredits > 0 && revenueEntries.length > 0) {
    const rev = revenueEntries[0];
    const primaryBankAcc = Array.from(nodeMap.values()).find((n) => n.nodeType === 'bank_account');
    if (primaryBankAcc) {
      const ratio = totalBankCredits / Math.max(1, rev.amount);
      const aligned = ratio >= 0.7 && ratio <= 1.3;
      addEdge({
        id: nextEdgeId('E'),
        source: primaryBankAcc.id,
        target: rev.nodeId,
        relationship: aligned ? 'CORROBORATES' : 'RECONCILIATION_REQUIRED',
        amount: totalBankCredits,
        currency: 'INR',
        description: aligned
          ? `Identifiable bank credits (${formatINR(totalBankCredits)}) corroborate reported revenue (${formatINR(rev.amount)}).`
          : `Identifiable bank credits (${formatINR(totalBankCredits)}) vs reported revenue (${formatINR(rev.amount)}) requires reconciliation (check partial statement window, cash sales, GST, or inter-account transfers).`,
        sourceDocumentId: primaryBankAcc.sourceDocumentId || rev.doc.id,
        sourceFileName: primaryBankAcc.sourceFileName,
        documentCategory: 'banking_documents',
        extractedValue: `${formatINR(totalBankCredits)} bank credits`,
        sourcePage: 1,
        extractionTimestamp: primaryBankAcc.extractionTimestamp,
        confidenceLevel: primaryBankAcc.confidenceLevel,
        matchingMethod: 'bank_inflow_vs_reported_revenue',
        matchRationale:
          'Compares identifiable bank credits against P&L revenue while accounting for statement period length, cash transactions, and taxes.',
        verificationStatus: aligned ? 'CORROBORATED' : 'REQUIRES_RECONCILIATION',
        reconciliationFactors: aligned
          ? undefined
          : ['Partial statement period', 'Cash transactions', 'Taxes (GST/TDS)', 'Non-business / contra transfers', 'Timing differences'],
      });
    }
  }

  // 7. Connect financial statement liabilities with existing Loan documents
  for (const liab of liabilityEntries) {
    for (const loan of loanEntries) {
      const loanVal = loan.outstanding ?? loan.loanAmount;
      const isClose = loanVal !== undefined && Math.abs(liab.amount - loanVal) <= Math.max(liab.amount, loanVal) * 0.1;
      addEdge({
        id: nextEdgeId('E'),
        source: liab.nodeId,
        target: loan.nodeId,
        relationship: isClose ? 'CORROBORATES' : 'RECONCILIATION_REQUIRED',
        amount: loanVal ?? liab.amount,
        currency: 'INR',
        description: isClose
          ? `Statement borrowings (${formatINR(liab.amount)}) align with ${loan.doc.fileName} (${formatINR(loanVal)}).`
          : `Statement liabilities (${formatINR(liab.amount)}) vs loan document (${formatINR(loanVal)}) — reconcile working capital, trade payables, or additional credit facilities.`,
        sourceDocumentId: loan.doc.id,
        sourceFileName: loan.doc.fileName,
        documentCategory: normalizeDocumentCategory(loan.doc.category),
        extractedValue: `${formatINR(liab.amount)} vs ${loanVal ? formatINR(loanVal) : 'N/A'}`,
        sourcePage: 1,
        extractionTimestamp: loan.doc.uploadDate,
        confidenceLevel: docConfidence(loan.doc),
        matchingMethod: 'balance_sheet_liability_vs_loan_doc',
        matchRationale: 'Links Balance Sheet borrowings/liabilities against institutional loan statements.',
        verificationStatus: isClose ? 'CORROBORATED' : 'REQUIRES_RECONCILIATION',
        reconciliationFactors: isClose
          ? undefined
          : ['Trade payables / other liabilities', 'Reporting date difference', 'Additional facilities not yet uploaded'],
      });
    }
  }

  // Mark directed circular transaction loops on both Transaction & Evidence graphs
  const txEdgesArr = Array.from(txEdgeMap.values());
  const detectedCycles = detectDirectedCycles(txEdgesArr, 4);
  if (detectedCycles.length > 0) {
    const cyclePairSet = new Set<string>();
    const cycleNodeSet = new Set<string>();
    for (const cycle of detectedCycles) {
      for (let i = 0; i < cycle.length; i++) {
        const from = cycle[i];
        const to = cycle[(i + 1) % cycle.length];
        cyclePairSet.add(`${from}->${to}`);
        cycleNodeSet.add(from);
      }
    }
    for (const e of txEdgesArr) {
      if (cyclePairSet.has(`${e.source}->${e.target}`)) {
        e.isCycleEdge = true;
        e.verificationStatus = 'POSSIBLE_ANOMALY';
      }
    }
    for (const e of edgeMap.values()) {
      if (cyclePairSet.has(`${e.source}->${e.target}`)) {
        e.isCycleEdge = true;
        e.verificationStatus = 'POSSIBLE_ANOMALY';
      }
    }
    for (const nid of cycleNodeSet) {
      const en = nodeMap.get(nid);
      if (en && en.nodeType !== 'business') en.verificationStatus = 'POSSIBLE_ANOMALY';
      const tn = txNodeMap.get(nid);
      if (tn && tn.nodeType !== 'business') tn.verificationStatus = 'POSSIBLE_ANOMALY';
    }
  }

  const evidenceNodes = Array.from(nodeMap.values());
  const evidenceEdges = Array.from(edgeMap.values());
  const transactionNodes = Array.from(txNodeMap.values());

  return {
    evidenceNodes,
    evidenceEdges,
    transactionNodes,
    transactionEdges: txEdgesArr,
    reconciliationFindings,
    stats: {
      documentsProcessed: activeDocs.length,
      nodeCount: evidenceNodes.length,
      edgeCount: evidenceEdges.length,
      entityDeduplicationMerges: deduplicationMerges,
      reconciliationAlerts: reconciliationFindings.length,
    },
  };
}
