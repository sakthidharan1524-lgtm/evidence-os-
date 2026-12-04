import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  KAVERI_DOCUMENTS,
  KAVERI_EVIDENCE_EDGES,
  KAVERI_EVIDENCE_NODES,
  KAVERI_FINDINGS,
  KAVERI_TRANSACTION_EDGES,
} from './src/data/kaveriDemoData';
import {
  normalizeDocumentCategory,
  suggestMsmeClassification,
} from './src/data/msmeDocumentTaxonomy';
import { EvidenceDocumentItem } from './src/types/evidenceos';
import { buildEvidenceGraphFromDocuments } from './src/utils/evidenceGraphBuilder';
import { detectDirectedCycles } from './src/utils/financialEngines';
import {
  extractDocumentWithGemini,
  OCR_LITE_MODEL,
  REASONING_MODEL,
  recheckDocumentWithGemini,
  runInvestigatorAgent,
} from './server/services/geminiService';
import {
  addWorkspaceDocument,
  findDuplicateByHash,
  getRawDocumentBuffer,
  getWorkspaceDocuments,
  getWorkspaceGraph,
  removeWorkspaceDocument,
  replaceWorkspaceDocument,
  saveRawDocumentBuffer,
  updateWorkspaceDocumentClassification,
} from './server/services/documentStore';
import {
  AGENT_REGISTRY_METADATA,
  orchestrateMultiAgentInvestigation,
} from './server/services/multiAgent/orchestrator';
import { getMultiAgentRunById, listMultiAgentRuns } from './server/services/multiAgent/runStore';
import {
  MAX_UPLOAD_BYTES,
  resolveWorkspaceScope,
  RETENTION_POLICY_DAYS,
  validateUploadedFileIntegrity,
} from './server/services/privacy/privacyPolicy';
import {
  assertWorkspaceAccess,
  buildDocumentPrivacyMetadata,
  detectProhibitedWhatsAppPayload,
  extractActorContext,
  scanAndMinimizePersonalData,
} from './server/services/privacy/privacyLayer';
import {
  applyLegacyRecordDisposition,
  getRetentionPolicy,
  listDeletedDocumentIds,
  listLegacyQuarantinedRecords,
  markDocumentDeleted,
  updateRetentionPolicy,
} from './server/services/privacy/legacyMigrationStore';
import {
  addNoteToInvestigationCase,
  createInvestigationCase,
  ensureBranchInitialized,
  getAccountInvestigationDetail,
  getBranchDashboardOverview,
  getBranchEvaluationReport,
  getBranchGraph,
  queryBranchInvestigationCopilot,
  rerunBranchFraudDetection,
  resetBranchSimulation,
  seedOrResetBranchDataset,
  triggerBranchSimulationScenario,
  updateFraudAlertStatus,
  updateInvestigationCaseStatus,
} from './server/services/branchIntelligenceStore';
import { GraphViewMode, RiskLevel, SimulationScenarioType } from './shared/branchIntelligenceTypes';

const PORT = 3000;
const PYTHON_BACKEND_URL = (process.env.PYTHON_BACKEND_URL || '').trim();
const BACKEND_SERVICE_TOKEN = (process.env.BACKEND_SERVICE_TOKEN || '').trim();
const DEMO_MODE = process.env.DEMO_MODE !== 'false';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

/**
 * Optional proxy helper: forwards to external Python FastAPI backend if PYTHON_BACKEND_URL is configured.
 * Returns null if unconfigured or unreachable so the Node BFF handles the request directly.
 */
async function tryProxyPythonBackend(
  endpoint: string,
  method: string,
  body?: unknown
): Promise<{ status: number; data: unknown } | null> {
  if (!PYTHON_BACKEND_URL) return null;
  try {
    const res = await fetch(`${PYTHON_BACKEND_URL.replace(/\/$/, '')}${endpoint}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(BACKEND_SERVICE_TOKEN ? { Authorization: `Bearer ${BACKEND_SERVICE_TOKEN}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    return { status: res.status, data };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health Endpoint (both /health and /api/health)
  const healthHandler = async (_req: express.Request, res: express.Response) => {
    const pyCheck = await tryProxyPythonBackend('/health', 'GET');
    res.json({
      status: 'ok',
      service: 'evidenceos-node-bff',
      demoMode: !pyCheck && DEMO_MODE,
      pythonBackendConfigured: Boolean(PYTHON_BACKEND_URL),
      pythonBackendReachable: Boolean(pyCheck && pyCheck.status === 200),
      privacyLayerEnabled: true,
      whatsappDecommissioned: true,
      paddleOcrEnabled: process.env.ENABLE_PADDLE_OCR === 'true',
      geminiModel: OCR_LITE_MODEL,
      geminiReasoningModel: REASONING_MODEL,
      retentionPolicyDays: getRetentionPolicy().defaultRetentionDays || RETENTION_POLICY_DAYS,
      allowedUploadFormats: ['PDF', 'JPG', 'JPEG', 'PNG'],
      timestamp: new Date().toISOString(),
    });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Privacy, Retention Policy & Non-Destructive Legacy WhatsApp Quarantine Endpoints
  app.get('/api/v1/privacy/policy', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'read');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    return res.json({
      businessId: scope.businessId,
      retentionPolicy: getRetentionPolicy(),
      deletedDocumentIds: listDeletedDocumentIds(),
    });
  });

  app.put('/api/v1/privacy/retention', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'manage_policy');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const nextPolicy = updateRetentionPolicy(
      {
        defaultRetentionDays: req.body?.defaultRetentionDays,
        autoRedactPersonalIdentifiers: req.body?.autoRedactPersonalIdentifiers,
        requireSubmitterAuthorization: req.body?.requireSubmitterAuthorization,
        restrictRawDocumentToPrivilegedRoles: req.body?.restrictRawDocumentToPrivilegedRoles,
      },
      { userId: actor.userId, role: actor.role }
    );
    return res.json({ retentionPolicy: nextPolicy });
  });

  app.get('/api/v1/privacy/legacy-migration', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'read');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    return res.json({
      businessId: scope.businessId,
      records: listLegacyQuarantinedRecords(scope.businessId),
    });
  });

  app.post('/api/v1/privacy/legacy-migration/:recordId/disposition', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'manage_policy');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const disposition =
      req.body?.disposition === 'purge_authorized'
        ? 'purge_authorized'
        : 'archive_compliance_receipt';
    const updated = applyLegacyRecordDisposition({
      recordId: String(req.params.recordId || ''),
      disposition,
      note: String(req.body?.note || ''),
      actor: { userId: actor.userId, role: actor.role },
    });
    if (!updated) {
      return res.status(404).json({ error: 'Legacy quarantined record not found.' });
    }
    return res.json({ record: updated });
  });

  // Instant MSME Document Classification Suggestion Endpoint
  app.post('/api/v1/documents/classify', (req, res) => {
    const fileName = String(req.body?.fileName || '').trim();
    const textHint = typeof req.body?.textHint === 'string' ? req.body.textHint : undefined;
    if (!fileName) {
      return res.status(400).json({ error: 'fileName is required for classification suggestion.' });
    }
    const suggestion = suggestMsmeClassification(fileName, textHint);
    return res.json({
      suggestedCategory: suggestion.category,
      suggestedSubcategory: suggestion.subcategory,
      confidence: suggestion.confidencePct,
    });
  });

  // Workspace-isolated Documents API
  app.get('/api/v1/documents', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/documents', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const documents = getWorkspaceDocuments(scope.scopeKey, scope.businessId);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      documents,
    });
  });

  app.get('/api/v1/documents/:documentId', async (req, res) => {
    const proxied = await tryProxyPythonBackend(`/api/v1/documents/${req.params.documentId}`, 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const docs = getWorkspaceDocuments(scope.scopeKey, scope.businessId);
    const found = docs.find((d) => d.id === req.params.documentId);
    if (!found) return res.status(404).json({ error: 'Document not found in this workspace.' });
    return res.json({ businessId: scope.businessId, document: found });
  });

  /**
   * Shared upload processor: validates magic bytes / corruption, detects SHA-256 duplicates,
   * runs category-aware Gemini extraction, stores in workspace-isolated store, and rebuilds graph.
   */
  const processUploadedBuffer = async (params: {
    req: express.Request;
    fileBuffer: Buffer;
    originalName: string;
    mimeType: string;
    category?: string;
    subcategory?: string;
    autoClassify?: boolean;
    replaceDocumentId?: string;
    allowDuplicate?: boolean;
  }) => {
    const scope = resolveWorkspaceScope(params.req);
    const actor = extractActorContext(params.req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'upload');
    if (!access.allowed) {
      const err: any = new Error(access.error);
      err.statusCode = access.status;
      throw err;
    }

    const whatsappCheck = detectProhibitedWhatsAppPayload({
      fileName: params.originalName,
      category: params.category,
      subcategory: params.subcategory,
    });
    if (whatsappCheck.prohibited) {
      const err: any = new Error(whatsappCheck.reason || 'WhatsApp and personal chat uploads are not permitted.');
      err.statusCode = 403;
      throw err;
    }

    // 1. Validate format and detect corrupted/empty/truncated files before OCR
    const integrity = validateUploadedFileIntegrity(
      params.fileBuffer,
      params.originalName,
      params.mimeType
    );
    if (!integrity.valid) {
      const err: any = new Error(integrity.reason || 'File failed integrity validation.');
      err.statusCode = 422;
      err.isCorruptedOrUnreadable = Boolean(integrity.isCorruptedOrUnreadable);
      throw err;
    }

    const detectedMime = integrity.detectedMimeType || params.mimeType || 'application/pdf';
    const sha256Short = crypto
      .createHash('sha256')
      .update(params.fileBuffer)
      .digest('hex')
      .slice(0, 12);

    // 2. Duplicate detection within the isolated workspace
    const existingDuplicate = findDuplicateByHash(
      scope.scopeKey,
      scope.businessId,
      sha256Short,
      params.replaceDocumentId
    );

    const filenameHint = suggestMsmeClassification(params.originalName);
    const userSelectedCategory = params.category
      ? normalizeDocumentCategory(params.category)
      : filenameHint.category;
    const documentId =
      params.replaceDocumentId || `DOC-${Date.now().toString(36).toUpperCase()}`;

    // 3. Multimodal Gemini OCR & MSME Category Extraction
    const extraction = await extractDocumentWithGemini({
      documentId,
      fileName: params.originalName,
      category: userSelectedCategory,
      subcategory: params.subcategory || filenameHint.subcategory,
      mimeType: detectedMime,
      fileBuffer: params.fileBuffer,
    });

    const useAiMatch = Boolean(params.autoClassify) && extraction.isFinancialDocument;
    const finalCategory = useAiMatch
      ? extraction.suggestedCategory
      : params.category
        ? normalizeDocumentCategory(params.category)
        : extraction.suggestedCategory;
    const finalSubcategory = useAiMatch
      ? extraction.suggestedSubcategory || params.subcategory?.trim() || filenameHint.subcategory
      : params.subcategory?.trim() || extraction.suggestedSubcategory || filenameHint.subcategory;

    const policy = getRetentionPolicy();
    const piiScan = scanAndMinimizePersonalData(
      `${extraction.summary}\n${extraction.extractedText}`,
      { applyRedaction: policy.autoRedactPersonalIdentifiers }
    );
    const privacyMetadata = {
      ...buildDocumentPrivacyMetadata({
        authorizedBy: actor.userId,
        processingPurpose: String(
          params.req.body?.processingPurpose ||
            'MSME credit underwriting & financial evidence verification'
        ).slice(0, 240),
        containsThirdPartyPiiDeclared:
          params.req.body?.containsThirdPartyPii === true ||
          params.req.body?.containsThirdPartyPii === 'true',
        scanResult: piiScan,
        retentionPolicyDays:
          Number(params.req.body?.retentionPolicyDays) || policy.defaultRetentionDays,
        applyRedaction: policy.autoRedactPersonalIdentifiers,
      }),
      authorizedChannel: 'direct_lender_portal' as const,
      piiRedacted: true,
    };

    const newDoc: EvidenceDocumentItem = {
      id: documentId,
      businessId: scope.businessId,
      fileName: params.originalName,
      category: finalCategory,
      subcategory: finalSubcategory,
      suggestedCategory: extraction.suggestedCategory,
      suggestedSubcategory: extraction.suggestedSubcategory,
      classificationConfidence: extraction.classificationConfidence,
      classificationOverridden: Boolean(
        params.category && normalizeDocumentCategory(params.category) !== extraction.suggestedCategory
      ),
      uploadDate: new Date().toISOString(),
      fileSize: params.fileBuffer.length,
      mimeType: detectedMime,
      uploadStatus: 'uploaded',
      ocrStatus: extraction.isFinancialDocument ? 'completed' : 'failed',
      verificationStatus: extraction.verificationStatus,
      language: extraction.language,
      pageCount: extraction.pageCount,
      sha256Short,
      isDuplicate: Boolean(existingDuplicate),
      duplicateOfDocumentId: existingDuplicate?.id,
      isCorruptedOrUnreadable: false,
      reportingPeriod: extraction.reportingPeriod,
      extractedSummary: extraction.summary,
      previewText: extraction.extractedText,
      isDemo: false,
      records: extraction.records,
      structuredExtraction: extraction.structuredExtraction,
      completenessChecks: [
        {
          field: 'File Integrity & Format',
          required: true,
          present: true,
          valuePreview: detectedMime,
        },
        {
          field: 'MSME Category Match',
          required: true,
          present: extraction.isFinancialDocument,
          valuePreview: extraction.isFinancialDocument
            ? `${finalSubcategory} (${extraction.classificationConfidence}%)`
            : 'Not a supported lending document',
        },
        {
          field: 'Structured Records Extracted',
          required: true,
          present: extraction.records.length > 0,
          valuePreview: `${extraction.records.length} record(s)`,
        },
        {
          field: 'Billing Entity / Document Header',
          required: false,
          present: Boolean(
            extraction.ocrReport?.issuerBusinessName || extraction.ocrReport?.billedToName
          ),
          valuePreview:
            extraction.ocrReport?.issuerBusinessName ||
            extraction.ocrReport?.billedToName ||
            'Not printed on header',
        },
      ],
      internalConsistencyNotes: [
        ...extraction.consistencyNotes,
        ...(existingDuplicate
          ? [
              `Duplicate file detected: matches SHA-256 fingerprint of ${existingDuplicate.id} (${existingDuplicate.fileName}).`,
            ]
          : []),
      ],
      authenticityReport: extraction.authenticityReport,
      ocrReport: extraction.ocrReport,
      privacyMetadata,
    };

    saveRawDocumentBuffer(
      scope.scopeKey,
      scope.businessId,
      documentId,
      params.fileBuffer,
      detectedMime,
      params.originalName
    );

    const mutation = params.replaceDocumentId
      ? replaceWorkspaceDocument(scope.scopeKey, scope.businessId, params.replaceDocumentId, newDoc) ||
        addWorkspaceDocument(scope.scopeKey, scope.businessId, newDoc)
      : addWorkspaceDocument(scope.scopeKey, scope.businessId, newDoc);

    return {
      documentId,
      sha256Short,
      isDuplicate: Boolean(existingDuplicate),
      duplicateOfDocumentId: existingDuplicate?.id || null,
      duplicateOfFileName: existingDuplicate?.fileName || null,
      isFinancialDocument: extraction.isFinancialDocument,
      suggestedCategory: extraction.suggestedCategory,
      suggestedSubcategory: extraction.suggestedSubcategory,
      classificationConfidence: extraction.classificationConfidence,
      reportingPeriod: extraction.reportingPeriod,
      ocrStatus: newDoc.ocrStatus,
      verificationStatus: extraction.verificationStatus,
      language: extraction.language,
      pageCount: extraction.pageCount,
      modelUsed: extraction.modelUsed,
      summary: extraction.summary,
      extractedText: extraction.extractedText,
      consistencyNotes: newDoc.internalConsistencyNotes,
      records: extraction.records,
      structuredExtraction: extraction.structuredExtraction,
      authenticityReport: extraction.authenticityReport,
      ocrReport: extraction.ocrReport,
      privacyMetadata,
      document: mutation.document,
      graphSummary: mutation.graph.stats,
    };
  };

  // Standard Multipart Document Upload (PDF, JPG, JPEG, PNG)
  app.post('/api/v1/documents/upload', (req, res) => {
    upload.single('file')(req, res, async (multerErr: any) => {
      if (multerErr) {
        const status = multerErr.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        return res.status(status).json({
          error:
            multerErr.code === 'LIMIT_FILE_SIZE'
              ? 'File exceeds 20 MB server limit. Please compress or use a smaller file.'
              : multerErr.message || 'Invalid multipart upload request.',
        });
      }
      try {
        const file = req.file;
        if (!file) {
          return res.status(400).json({ error: 'No file attached to upload request.' });
        }
        const payload = await processUploadedBuffer({
          req,
          fileBuffer: file.buffer,
          originalName: file.originalname,
          mimeType: file.mimetype || 'application/octet-stream',
          category: typeof req.body?.category === 'string' ? req.body.category : undefined,
          subcategory: typeof req.body?.subcategory === 'string' ? req.body.subcategory : undefined,
          autoClassify: req.body?.autoClassify === 'true' || req.body?.autoClassify === true,
        });
        return res.json(payload);
      } catch (err: any) {
        const status = Number(err?.statusCode) || 500;
        return res.status(status).json({
          error: err instanceof Error ? err.message : 'Document extraction failed.',
          isCorruptedOrUnreadable: Boolean(err?.isCorruptedOrUnreadable),
        });
      }
    });
  });

  // Base64 JSON upload endpoint (reliable through proxies & multi-file batch queue)
  app.post('/api/v1/documents/upload-base64', async (req, res) => {
    try {
      const {
        fileName,
        mimeType,
        category,
        subcategory,
        autoClassify,
        fileBase64,
        replaceDocumentId,
      } = req.body || {};
      if (!fileBase64 || typeof fileBase64 !== 'string') {
        return res.status(400).json({ error: 'Missing base64 file content.' });
      }
      const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
      const fileBuffer = Buffer.from(cleanBase64, 'base64');
      const payload = await processUploadedBuffer({
        req,
        fileBuffer,
        originalName: String(fileName || 'uploaded-document.pdf'),
        mimeType: String(mimeType || 'application/pdf'),
        category: typeof category === 'string' ? category : undefined,
        subcategory: typeof subcategory === 'string' ? subcategory : undefined,
        autoClassify: Boolean(autoClassify),
        replaceDocumentId: typeof replaceDocumentId === 'string' ? replaceDocumentId : undefined,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = Number(err?.statusCode) || 500;
      return res.status(status).json({
        error: err instanceof Error ? err.message : 'Document extraction failed.',
        isCorruptedOrUnreadable: Boolean(err?.isCorruptedOrUnreadable),
      });
    }
  });

  // 1-Click Re-Run Two-Pass Full OCR & Rebuild Evidence Graph for an existing document
  app.post('/api/v1/documents/:documentId/reextract', async (req, res) => {
    try {
      const scope = resolveWorkspaceScope(req);
      const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
      const access = assertWorkspaceAccess(actor, scope.businessId, 'upload');
      if (!access.allowed) return res.status(access.status).json({ error: access.error });

      const docId = String(req.params.documentId || '').trim();
      const existingDocs = getWorkspaceDocuments(scope.scopeKey, scope.businessId);
      const existing = existingDocs.find((d) => d.id === docId);

      const cachedRaw = getRawDocumentBuffer(scope.scopeKey, scope.businessId, docId);
      let fileBuffer: Buffer | undefined = cachedRaw?.buffer;
      let mimeType =
        cachedRaw?.mimeType ||
        existing?.mimeType ||
        (typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'application/pdf');
      const fileName =
        cachedRaw?.fileName ||
        existing?.fileName ||
        (typeof req.body?.fileName === 'string' ? req.body.fileName : `${docId}.pdf`);

      // Allow client-supplied previewDataUrl if server restarted since initial upload
      if (!fileBuffer && typeof req.body?.fileDataUrl === 'string' && req.body.fileDataUrl.startsWith('data:')) {
        const match = req.body.fileDataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          mimeType = match[1];
          fileBuffer = Buffer.from(match[2], 'base64');
        }
      }

      const fallbackText =
        typeof req.body?.textContent === 'string' && req.body.textContent.trim()
          ? req.body.textContent.trim()
          : existing?.originalRawText || existing?.previewText || existing?.extractedSummary;

      if (!fileBuffer && !fallbackText) {
        return res.status(400).json({
          error:
            'Original file binary is no longer cached in server memory. Please use Replace Document to re-upload the original file for full OCR.',
        });
      }

      const category =
        (typeof req.body?.category === 'string' && req.body.category) ||
        existing?.category ||
        'transaction_documents';
      const subcategory =
        (typeof req.body?.subcategory === 'string' && req.body.subcategory) ||
        existing?.subcategory;

      const extraction = await extractDocumentWithGemini({
        documentId: docId,
        fileName,
        category,
        subcategory,
        mimeType,
        fileBuffer,
        textContent: fileBuffer ? undefined : fallbackText,
      });

      const updatedDoc: EvidenceDocumentItem = {
        ...(existing || {
          id: docId,
          businessId: scope.businessId,
          fileName,
          category: extraction.suggestedCategory,
          subcategory: extraction.suggestedSubcategory,
          uploadDate: new Date().toISOString(),
          fileSize: fileBuffer?.length || 0,
          mimeType,
          uploadStatus: 'uploaded' as const,
          ocrStatus: 'completed' as const,
          verificationStatus: extraction.verificationStatus,
          language: extraction.language,
          pageCount: extraction.pageCount,
          sha256Short: 'reextracted',
          isDemo: false,
          extractedSummary: extraction.summary,
          previewText: extraction.extractedText,
          records: extraction.records,
          completenessChecks: [],
          internalConsistencyNotes: extraction.consistencyNotes,
        }),
        category: existing?.classificationOverridden
          ? existing.category
          : extraction.suggestedCategory,
        subcategory: existing?.classificationOverridden
          ? existing.subcategory
          : extraction.suggestedSubcategory,
        suggestedCategory: extraction.suggestedCategory,
        suggestedSubcategory: extraction.suggestedSubcategory,
        classificationConfidence: extraction.classificationConfidence,
        reportingPeriod: extraction.reportingPeriod || existing?.reportingPeriod,
        ocrStatus: extraction.isFinancialDocument ? 'completed' : 'failed',
        verificationStatus: extraction.verificationStatus,
        language: extraction.language,
        pageCount: extraction.pageCount,
        extractedSummary: extraction.summary,
        previewText: extraction.extractedText,
        records: extraction.records,
        structuredExtraction: extraction.structuredExtraction,
        authenticityReport: extraction.authenticityReport,
        ocrReport: extraction.ocrReport,
        internalConsistencyNotes: extraction.consistencyNotes,
        completenessChecks: [
          {
            field: 'File Integrity & Format',
            required: true,
            present: true,
            valuePreview: mimeType,
          },
          {
            field: 'MSME Category Match',
            required: true,
            present: extraction.isFinancialDocument,
            valuePreview: extraction.isFinancialDocument
              ? `${extraction.suggestedSubcategory} (${extraction.classificationConfidence}%)`
              : 'Not a supported lending document',
          },
          {
            field: 'Structured Records Extracted',
            required: true,
            present: extraction.records.length > 0,
            valuePreview: `${extraction.records.length} record(s)`,
          },
          {
            field: 'Billing Entity / Document Header',
            required: false,
            present: Boolean(
              extraction.ocrReport?.issuerBusinessName || extraction.ocrReport?.billedToName
            ),
            valuePreview:
              extraction.ocrReport?.issuerBusinessName ||
              extraction.ocrReport?.billedToName ||
              'Not printed on header',
          },
        ],
      };

      const mutation =
        replaceWorkspaceDocument(scope.scopeKey, scope.businessId, docId, updatedDoc) ||
        addWorkspaceDocument(scope.scopeKey, scope.businessId, updatedDoc);

      return res.json({
        documentId: docId,
        modelUsed: extraction.modelUsed,
        pageCount: extraction.pageCount,
        recordsCount: extraction.records.length,
        ocrReport: extraction.ocrReport,
        document: mutation.document,
        graphSummary: mutation.graph.stats,
      });
    } catch (err: any) {
      const status = Number(err?.statusCode) || 500;
      return res.status(status).json({
        error: err instanceof Error ? err.message : 'Two-pass OCR re-extraction failed.',
      });
    }
  });

  // Allow user to correct document classification post-upload and rebuild evidence graph
  app.patch('/api/v1/documents/:documentId/classification', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'upload');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });

    const { category, subcategory } = req.body || {};
    if (!category || typeof category !== 'string') {
      return res.status(400).json({ error: 'Valid MSME document category is required.' });
    }
    const updated = updateWorkspaceDocumentClassification(
      scope.scopeKey,
      scope.businessId,
      String(req.params.documentId),
      category,
      typeof subcategory === 'string' ? subcategory : undefined
    );
    if (!updated) {
      return res.status(404).json({ error: 'Document not found in this workspace.' });
    }
    return res.json({
      document: updated.document,
      graphSummary: updated.graph.stats,
    });
  });

  // Authorized document replacement (base64 JSON)
  app.put('/api/v1/documents/:documentId/replace', async (req, res) => {
    try {
      const { fileName, mimeType, category, subcategory, fileBase64 } = req.body || {};
      if (!fileBase64 || typeof fileBase64 !== 'string') {
        return res.status(400).json({ error: 'Missing replacement base64 file content.' });
      }
      const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
      const fileBuffer = Buffer.from(cleanBase64, 'base64');
      const payload = await processUploadedBuffer({
        req,
        fileBuffer,
        originalName: String(fileName || 'replacement-document.pdf'),
        mimeType: String(mimeType || 'application/pdf'),
        category: typeof category === 'string' ? category : undefined,
        subcategory: typeof subcategory === 'string' ? subcategory : undefined,
        replaceDocumentId: String(req.params.documentId),
      });
      return res.json(payload);
    } catch (err: any) {
      const status = Number(err?.statusCode) || 500;
      return res.status(status).json({
        error: err instanceof Error ? err.message : 'Document replacement failed.',
        isCorruptedOrUnreadable: Boolean(err?.isCorruptedOrUnreadable),
      });
    }
  });

  // Authorized document removal + dynamic graph rebuild
  app.delete('/api/v1/documents/:documentId', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'delete');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });

    const docId = String(req.params.documentId);
    const reason = String(req.body?.reason || 'Authorized retention / deletion request');
    const result = removeWorkspaceDocument(scope.scopeKey, scope.businessId, docId);
    markDocumentDeleted(docId, scope.businessId, reason, {
      userId: actor.userId,
      role: actor.role,
    });
    return res.json({
      removed: result.removed,
      documentId: docId,
      graphSummary: result.graph.stats,
    });
  });

  // OCR Re-extraction Endpoint
  app.post('/api/v1/ocr/extract', async (req, res) => {
    try {
      const { documentId, fileName, category, textContent } = req.body || {};
      const extraction = await extractDocumentWithGemini({
        documentId: String(documentId || 'DOC-ADHOC'),
        fileName: String(fileName || 'document.pdf'),
        category: normalizeDocumentCategory(category),
        mimeType: 'text/plain',
        textContent: String(textContent || ''),
      });
      return res.json(extraction);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OCR extraction failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Independent Gemini Authenticity & Field-Match Recheck Endpoint (Free-tier Gemini)
  app.post('/api/v1/ocr/recheck', async (req, res) => {
    try {
      const {
        documentId,
        fileName,
        category,
        isDemo,
        textContent,
        imageDataUrl,
        existingRecords,
      } = req.body || {};
      const hasText = Boolean(textContent && String(textContent).trim());
      const hasImage = Boolean(imageDataUrl && String(imageDataUrl).startsWith('data:image/'));
      if (!hasText && !hasImage) {
        return res.status(400).json({
          error: 'Document text or image content is required to run Gemini authenticity and match recheck.',
        });
      }
      const report = await recheckDocumentWithGemini({
        documentId: String(documentId || 'DOC-ADHOC'),
        fileName: String(fileName || 'document.pdf'),
        category: normalizeDocumentCategory(category),
        isDemo: Boolean(isDemo),
        textContent: String(textContent || ''),
        imageDataUrl: hasImage ? String(imageDataUrl) : undefined,
        existingRecords: Array.isArray(existingRecords) ? existingRecords : [],
      });
      return res.json({ report });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini document recheck failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Verification Findings
  app.get('/api/v1/verification/findings', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/verification/findings', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    const findings =
      scope.businessId === 'kaveri_textiles' ? KAVERI_FINDINGS : graph.reconciliationFindings;
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      findings,
    });
  });

  app.post('/api/v1/verification/run', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/verification/run', 'POST');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    const findings =
      scope.businessId === 'kaveri_textiles' ? KAVERI_FINDINGS : graph.reconciliationFindings;
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      findingsCount: findings.length,
      findings,
    });
  });

  // Dynamic Workspace-Isolated Graph Endpoints (built from actual uploaded documents)
  app.get('/api/v1/graph/evidence', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/graph/evidence', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      graphType: 'evidence_knowledge_graph',
      nodes: graph.evidenceNodes,
      edges: graph.evidenceEdges,
      stats: graph.stats,
    });
  });

  app.get('/api/v1/graph/transactions', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/graph/transactions', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      graphType: 'financial_transaction_graph',
      nodes: graph.transactionNodes,
      edges: graph.transactionEdges,
      stats: graph.stats,
    });
  });

  // Stateless on-demand graph builder from client documents
  app.post('/api/v1/graph/build', (req, res) => {
    const docs = Array.isArray(req.body?.documents)
      ? (req.body.documents as EvidenceDocumentItem[])
      : [];
    const businessName =
      typeof req.body?.businessName === 'string' ? req.body.businessName : undefined;
    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId : undefined;
    const built = buildEvidenceGraphFromDocuments(docs, {
      fallbackBusinessName: businessName,
      fallbackBusinessId: businessId,
    });
    return res.json(built);
  });

  app.post('/api/v1/graph/detect-cycles', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/graph/detect-cycles', 'POST');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    const cycles = detectDirectedCycles(graph.transactionEdges, 4);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      engine: 'EvidenceOS-CycleDetector (NetworkX-compatible)',
      cycleCount: cycles.length,
      cycles,
    });
  });

  // AI Investigator Agent Endpoint
  app.post('/api/v1/investigations/:investigationId/query', async (req, res) => {
    try {
      const queryText = String(req.body?.query || '').trim();
      if (!queryText) {
        return res.status(400).json({ error: 'Investigation query cannot be empty.' });
      }
      if (queryText.length > 1000) {
        return res.status(400).json({ error: 'Investigation query exceeds 1000 character limit.' });
      }
      const mode =
        req.body?.mode === 'fast_lite' || req.body?.mode === 'search_grounded'
          ? req.body.mode
          : 'deep_thinking';

      const investigation = await runInvestigatorAgent({ query: queryText, mode });
      return res.json({ investigation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI Investigator failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Multi-Agent AI Architecture Metadata & Connected EvidenceOS Stats
  app.get('/api/v1/multi-agent/architecture', (_req, res) => {
    return res.json({
      orchestratorVersion: 'evidenceos-multi-agent-v1',
      agentCount: AGENT_REGISTRY_METADATA.length,
      agents: AGENT_REGISTRY_METADATA,
      connectedInfrastructure: {
        graphEngine: 'NetworkX-compatible MultiDiGraph (src/utils/graphEngine.ts)',
        cycleDetector: 'Deterministic Directed Cycle Detector (src/utils/financialEngines.ts)',
        reconciliationEngine: 'Deterministic Cross-Document Reconciliation Engine',
        aiModels: {
          fastStructured: OCR_LITE_MODEL,
          reasoning: REASONING_MODEL,
        },
        canonicalCounts: {
          documents: KAVERI_DOCUMENTS.length,
          evidenceNodes: KAVERI_EVIDENCE_NODES.length,
          evidenceEdges: KAVERI_EVIDENCE_EDGES.length,
          transactionEdges: KAVERI_TRANSACTION_EDGES.length,
          findings: KAVERI_FINDINGS.length,
        },
      },
      persistedRunsCount: listMultiAgentRuns().length,
    });
  });

  // Multi-Agent Orchestrated Investigation (Standard JSON response)
  app.post('/api/v1/multi-agent/investigate', async (req, res) => {
    try {
      const queryText = String(req.body?.query || '').trim();
      if (!queryText) {
        return res.status(400).json({ error: 'Investigation query cannot be empty.' });
      }
      if (queryText.length > 1000) {
        return res.status(400).json({ error: 'Investigation query exceeds 1000 character limit.' });
      }

      const runtime = {
        businessId: typeof req.body?.businessId === 'string' ? req.body.businessId : 'kaveri_textiles',
        documents: Array.isArray(req.body?.documents) ? req.body.documents : undefined,
        findings: Array.isArray(req.body?.findings) ? req.body.findings : undefined,
        financialBaseline:
          req.body?.financialBaseline && typeof req.body.financialBaseline === 'object'
            ? req.body.financialBaseline
            : undefined,
      };

      const run = await orchestrateMultiAgentInvestigation({ query: queryText, runtime });
      return res.json({ run });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Multi-agent orchestration failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Multi-Agent Orchestrated Investigation (Server-Sent Events real-time per-agent progress stream)
  app.post('/api/v1/multi-agent/investigate/stream', async (req, res) => {
    const queryText = String(req.body?.query || '').trim();
    if (!queryText) {
      return res.status(400).json({ error: 'Investigation query cannot be empty.' });
    }
    if (queryText.length > 1000) {
      return res.status(400).json({ error: 'Investigation query exceeds 1000 character limit.' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (eventName: string, payload: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const runtime = {
        businessId: typeof req.body?.businessId === 'string' ? req.body.businessId : 'kaveri_textiles',
        documents: Array.isArray(req.body?.documents) ? req.body.documents : undefined,
        findings: Array.isArray(req.body?.findings) ? req.body.findings : undefined,
        financialBaseline:
          req.body?.financialBaseline && typeof req.body.financialBaseline === 'object'
            ? req.body.financialBaseline
            : undefined,
      };

      const run = await orchestrateMultiAgentInvestigation({
        query: queryText,
        runtime,
        onProgress: (evt) => writeEvent('progress', evt),
      });

      writeEvent('result', { run });
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Multi-agent orchestration failed.';
      writeEvent('error', { error: message });
      res.end();
    }
  });

  // Persisted Multi-Agent Execution History
  app.get('/api/v1/multi-agent/runs', (req, res) => {
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId : undefined;
    return res.json({ runs: listMultiAgentRuns(businessId) });
  });

  app.get('/api/v1/multi-agent/runs/:runId', (req, res) => {
    const run = getMultiAgentRunById(String(req.params.runId || ''));
    if (!run) {
      return res.status(404).json({ error: 'Multi-agent run not found.' });
    }
    return res.json({ run });
  });

  // ============================================================================
  // FINANCIAL FRAUD INTELLIGENCE NETWORK — COIMBATORE RURAL BANK – DEMO BRANCH
  // ============================================================================

  // 1. Branch Overview, KPIs, Charts, Clusters, Alerts & Metadata
  app.get('/api/v1/branch/overview', (req, res) => {
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const overview = getBranchDashboardOverview({ startDate, endDate, channel });
    const state = ensureBranchInitialized();
    return res.json({
      ...overview,
      cases: state.cases,
      activeSimulation: state.activeSimulation,
      simulationHistory: state.simulationHistory,
    });
  });

  // 2. Seed / Generate Demo Bank Dataset (Idempotent unless forceReset=true)
  app.post('/api/v1/branch/seed', (req, res) => {
    const forceReset = Boolean(req.body?.forceReset);
    const seed = typeof req.body?.seed === 'number' ? req.body.seed : undefined;
    const transactionCount =
      typeof req.body?.transactionCount === 'number' ? req.body.transactionCount : 5000;
    const firestoreSynced = Boolean(req.body?.firestoreSynced);

    const result = seedOrResetBranchDataset({
      seed,
      transactionCount,
      forceReset,
      firestoreSynced,
    });
    const overview = getBranchDashboardOverview();
    return res.json({
      alreadyExisted: result.alreadyExisted,
      message: result.message,
      ...overview,
      cases: result.state.cases,
    });
  });

  // 3. Re-run Deterministic Fraud Detection & Graph Analysis
  app.post('/api/v1/branch/rerun-detection', (_req, res) => {
    const state = rerunBranchFraudDetection();
    const overview = getBranchDashboardOverview();
    return res.json({
      message: `Re-evaluated ${state.analysis.accounts.length.toLocaleString()} accounts and ${state.analysis.transactions.length.toLocaleString()} transactions in ${state.analysis.processingTimeMs}ms.`,
      ...overview,
      cases: state.cases,
    });
  });

  // 4. Firestore Sync Payload Endpoint (returns full records for client Firestore batch seeding)
  app.get('/api/v1/branch/firestore-payload', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({
      branch: state.analysis.branch,
      version: state.version,
      seed: state.seed,
      accounts: state.analysis.accounts,
      merchants: state.analysis.merchants,
      devices: state.analysis.devices,
      beneficiaries: state.analysis.beneficiaries,
      alerts: state.analysis.alerts,
      cases: state.cases,
      // Provide top 400 representative transactions (all suspicious + representative normal) for fast browser batch sync while full 5,000 reside in branch analysis
      transactionsSampleForClientBatch: [
        ...state.analysis.transactions.filter((t) => t.is_suspicious),
        ...state.analysis.transactions.filter((t) => !t.is_suspicious).slice(0, 250),
      ],
      totalTransactionsCount: state.analysis.transactions.length,
    });
  });

  // 5. Transaction Network Graph Builder (4 Views)
  app.get('/api/v1/branch/graph', (req, res) => {
    const viewMode = (req.query.viewMode as GraphViewMode) || 'branch_overview';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId : undefined;
    const hopDepth =
      typeof req.query.hopDepth === 'string' ? parseInt(req.query.hopDepth, 10) : undefined;
    const sourceAccountId =
      typeof req.query.sourceAccountId === 'string' ? req.query.sourceAccountId : undefined;
    const targetAccountId =
      typeof req.query.targetAccountId === 'string' ? req.query.targetAccountId : undefined;
    const clusterId = typeof req.query.clusterId === 'string' ? req.query.clusterId : undefined;
    const channelFilter =
      typeof req.query.channelFilter === 'string' ? req.query.channelFilter : undefined;
    const minRiskLevel =
      typeof req.query.minRiskLevel === 'string' ? req.query.minRiskLevel : undefined;
    const searchQuery =
      typeof req.query.searchQuery === 'string' ? req.query.searchQuery : undefined;

    const graph = getBranchGraph({
      viewMode,
      accountId,
      hopDepth,
      sourceAccountId,
      targetAccountId,
      clusterId,
      channelFilter,
      minRiskLevel,
      searchQuery,
    });
    return res.json({ graph });
  });

  // 6. Accounts Directory & Paginated Search
  app.get('/api/v1/branch/accounts', (req, res) => {
    const state = ensureBranchInitialized();
    const search = String(req.query.search || '').trim().toLowerCase();
    const typeFilter = String(req.query.type || 'ALL');
    const riskFilter = String(req.query.risk || 'ALL');
    const limit = Math.min(1000, Math.max(10, parseInt(String(req.query.limit || '200'), 10)));

    let list = state.analysis.accounts;
    if (search) {
      list = list.filter(
        (a) =>
          a.account_id.toLowerCase().includes(search) ||
          a.customer_name.toLowerCase().includes(search) ||
          a.city.toLowerCase().includes(search)
      );
    }
    if (typeFilter !== 'ALL') {
      list = list.filter((a) => a.account_type === typeFilter);
    }
    if (riskFilter !== 'ALL') {
      list = list.filter((a) => a.risk_level === riskFilter);
    }

    const sorted = [...list].sort((a, b) => b.risk_score - a.risk_score);
    return res.json({
      totalMatched: sorted.length,
      accounts: sorted.slice(0, limit),
    });
  });

  // 7. Single Account Deep Investigation Workspace
  app.get('/api/v1/branch/accounts/:accountId', (req, res) => {
    const detail = getAccountInvestigationDetail(String(req.params.accountId || '').toUpperCase());
    if (!detail) {
      return res.status(404).json({ error: 'Account not found in Coimbatore Rural Bank – Demo Branch.' });
    }
    return res.json(detail);
  });

  // 8. Single Transaction Inspector
  app.get('/api/v1/branch/transactions/:transactionId', (req, res) => {
    const state = ensureBranchInitialized();
    const txId = String(req.params.transactionId || '').toUpperCase();
    const tx = state.analysis.transactions.find((t) => t.transaction_id === txId);
    if (!tx) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }
    const sender = state.analysis.accounts.find((a) => a.account_id === tx.sender_account_id);
    const receiver = state.analysis.accounts.find((a) => a.account_id === tx.receiver_account_id);
    const merchant = tx.merchant_id
      ? state.analysis.merchants.find((m) => m.merchant_id === tx.merchant_id)
      : null;
    const device = state.analysis.devices.find((d) => d.device_id === tx.device_id);
    return res.json({
      transaction: tx,
      sender,
      receiver,
      merchant,
      device,
    });
  });

  // 9. Merchant Intelligence Directory & Inspector
  app.get('/api/v1/branch/merchants', (req, res) => {
    const state = ensureBranchInitialized();
    const search = String(req.query.search || '').trim().toLowerCase();
    const riskFilter = String(req.query.risk || 'ALL');
    let list = state.analysis.merchants;
    if (search) {
      list = list.filter(
        (m) =>
          m.merchant_id.toLowerCase().includes(search) ||
          m.merchant_name.toLowerCase().includes(search) ||
          m.category.toLowerCase().includes(search) ||
          m.settlement_account_id.toLowerCase().includes(search)
      );
    }
    if (riskFilter !== 'ALL') {
      list = list.filter((m) => m.risk_level === riskFilter);
    }
    const sorted = [...list].sort(
      (a, b) => b.risk_score - a.risk_score || b.total_volume - a.total_volume
    );
    return res.json({
      totalMerchants: sorted.length,
      merchants: sorted,
    });
  });

  // 10. Fraud Intelligence Alerts Register & Status Updates
  app.get('/api/v1/branch/alerts', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({
      alerts: state.analysis.alerts,
      clusters: state.analysis.clusters,
    });
  });

  app.patch('/api/v1/branch/alerts/:alertId/status', (req, res) => {
    const status = req.body?.status;
    if (!['OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'DISMISSED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid alert status.' });
    }
    const updated = updateFraudAlertStatus(String(req.params.alertId || ''), status);
    if (!updated) return res.status(404).json({ error: 'Alert not found.' });
    return res.json({ alert: updated });
  });

  // 11. Investigation Case Management
  app.get('/api/v1/branch/cases', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({ cases: state.cases });
  });

  app.post('/api/v1/branch/cases', (req, res) => {
    const primaryAcc = String(req.body?.primary_account_id || '').trim();
    if (!primaryAcc) {
      return res.status(400).json({ error: 'primary_account_id is required to open a case.' });
    }
    const created = createInvestigationCase({
      title: String(req.body?.title || `Fraud Investigation: ${primaryAcc}`),
      primary_account_id: primaryAcc,
      priority: (req.body?.priority as RiskLevel) || 'High',
      summary: String(req.body?.summary || 'Opened from Fraud Intelligence alert workspace.'),
      assigned_investigator: req.body?.assigned_investigator,
      linked_alert_ids: Array.isArray(req.body?.linked_alert_ids) ? req.body.linked_alert_ids : [],
      linked_account_ids: Array.isArray(req.body?.linked_account_ids)
        ? req.body.linked_account_ids
        : [],
      linked_transaction_ids: Array.isArray(req.body?.linked_transaction_ids)
        ? req.body.linked_transaction_ids
        : [],
    });
    return res.json({ caseRecord: created });
  });

  app.patch('/api/v1/branch/cases/:caseId/status', (req, res) => {
    try {
      const status = req.body?.status;
      if (!['Open', 'Under Review', 'Escalated', 'Resolved', 'Closed'].includes(status)) {
        return res.status(400).json({ error: 'Invalid case status.' });
      }
      const updated = updateInvestigationCaseStatus(
        String(req.params.caseId || ''),
        status,
        req.body?.actor
      );
      if (!updated) return res.status(404).json({ error: 'Case not found.' });
      return res.json({ caseRecord: updated });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Status update failed.' });
    }
  });

  app.post('/api/v1/branch/cases/:caseId/notes', (req, res) => {
    const noteText = String(req.body?.note_text || '').trim();
    if (!noteText) return res.status(400).json({ error: 'Note text cannot be empty.' });
    const updated = addNoteToInvestigationCase(
      String(req.params.caseId || ''),
      String(req.body?.author || 'Branch Fraud Investigator'),
      noteText
    );
    if (!updated) return res.status(404).json({ error: 'Case not found.' });
    return res.json({ caseRecord: updated });
  });

  // 12. Fraud Simulation Lab (Isolated Sandbox)
  app.post('/api/v1/branch/simulate', (req, res) => {
    const scenarioType = (req.body?.scenarioType as SimulationScenarioType) || 'mule_network';
    const simulation = triggerBranchSimulationScenario(scenarioType);
    return res.json({ simulation });
  });

  app.post('/api/v1/branch/simulate/reset', (_req, res) => {
    resetBranchSimulation();
    return res.json({ status: 'reset', activeSimulation: null });
  });

  // 13. Separate Evaluation & Metrics Engine Report
  app.get('/api/v1/branch/evaluation', (_req, res) => {
    const report = getBranchEvaluationReport();
    return res.json({ report });
  });

  // 14. Grounded AI Investigation Copilot
  app.post('/api/v1/branch/copilot', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'Question is required.' });
      }
      const response = await queryBranchInvestigationCopilot({
        question,
        focusAccountId: req.body?.focusAccountId,
        focusAlertId: req.body?.focusAlertId,
      });
      return res.json(response);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Investigation Copilot failed.',
      });
    }
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EvidenceOS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
