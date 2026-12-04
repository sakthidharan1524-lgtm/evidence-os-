import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import {
  DEMO_WORKSPACES,
  KAVERI_BASELINE_FINANCIALS,
  KAVERI_DOCUMENTS,
  KAVERI_FINDINGS,
  KAVERI_INITIAL_AUDIT_EVENTS,
} from '../data/kaveriDemoData';
import { normalizeDocumentCategory } from '../data/msmeDocumentTaxonomy';
import {
  AccessRole,
  AuditEventItem,
  BusinessWorkspace,
  DocumentAuthenticityReport,
  DocumentCategory,
  EvidenceDocumentItem,
  FinancialBaselineInputs,
  FindingStatus,
  GraphEdgeData,
  GraphMode,
  GraphNodeData,
  InvestigationCardResponse,
  LegacyQuarantinedRecord,
  PageRoute,
  RetentionPolicyConfig,
  VerificationFinding,
} from '../types/evidenceos';
import { MultiAgentRunResult } from '../types/multiAgent';
import { buildEvidenceGraphFromDocuments } from '../utils/evidenceGraphBuilder';

export interface GraphHighlightState {
  nodeIds: string[];
  edgeIds: string[];
  reasonLabel: string | null;
  source: 'finding' | 'simulation' | 'investigator' | 'cycle' | null;
}

interface BackendHealthState {
  nodeServerReachable: boolean;
  pythonBackendConfigured: boolean;
  pythonBackendReachable: boolean;
  demoMode: boolean;
  privacyLayerEnabled: boolean;
  whatsappDecommissioned: boolean;
  paddleOcrEnabled: boolean;
  geminiModel: string;
  geminiReasoningModel: string;
}

interface WorkspaceContextValue {
  activePage: PageRoute;
  setActivePage: (page: PageRoute) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;

  // Auth & Firebase status
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Workspace, Access Control & Privacy Governance
  workspaces: BusinessWorkspace[];
  activeWorkspace: BusinessWorkspace;
  setActiveWorkspaceId: (id: string) => void;
  activeRole: AccessRole;
  setActiveRole: (role: AccessRole) => void;
  getAuthHeaders: () => Record<string, string>;
  retentionPolicy: RetentionPolicyConfig;
  updateWorkspaceRetentionPolicy: (
    updates: Partial<
      Pick<
        RetentionPolicyConfig,
        | 'defaultRetentionDays'
        | 'autoRedactPersonalIdentifiers'
        | 'requireSubmitterAuthorization'
        | 'restrictRawDocumentToPrivilegedRoles'
      >
    >
  ) => Promise<void>;
  legacyQuarantinedRecords: LegacyQuarantinedRecord[];
  disposeLegacyRecord: (
    recordId: string,
    disposition: 'archive_compliance_receipt' | 'purge_authorized',
    note?: string
  ) => Promise<void>;
  backendHealth: BackendHealthState;
  globalSearchQuery: string;
  setGlobalSearchQuery: (q: string) => void;

  // Documents & Verification
  documents: EvidenceDocumentItem[];
  selectedDocumentId: string;
  setSelectedDocumentId: (id: string) => void;
  openDocumentInVerification: (docId: string) => void;
  addUploadedDocument: (docItem: EvidenceDocumentItem) => Promise<void>;
  updateDocumentClassification: (
    docId: string,
    category: DocumentCategory,
    subcategory: string
  ) => Promise<void>;
  replaceWorkspaceDocument: (
    oldDocId: string,
    replacementDoc: EvidenceDocumentItem
  ) => Promise<void>;
  deleteWorkspaceDocument: (docId: string, reason?: string) => Promise<void>;
  applyManualCorrection: (
    docId: string,
    recordId: string,
    fieldName: string,
    originalValue: string,
    correctedValue: string,
    reason: string
  ) => Promise<void>;
  updateDocumentAuthenticityReport: (
    docId: string,
    report: DocumentAuthenticityReport
  ) => Promise<void>;
  reextractWorkspaceDocument: (docId: string) => Promise<EvidenceDocumentItem>;

  // Graph & Highlights
  graphMode: GraphMode;
  setGraphMode: (mode: GraphMode) => void;
  evidenceNodes: GraphNodeData[];
  evidenceEdges: GraphEdgeData[];
  transactionNodes: GraphNodeData[];
  transactionEdges: GraphEdgeData[];
  graphHighlight: GraphHighlightState;
  setGraphHighlight: (highlight: GraphHighlightState) => void;
  clearGraphHighlight: () => void;
  savedNodePositions: Record<string, { x: number; y: number }>;
  saveGraphPositions: (positions: Record<string, { x: number; y: number }>) => Promise<void>;
  resetSavedGraphPositions: () => void;

  // Findings
  findings: VerificationFinding[];
  selectedFindingId: string | null;
  selectFindingAndHighlight: (finding: VerificationFinding) => void;
  updateFindingReview: (findingId: string, status: FindingStatus, analystNote: string) => Promise<void>;

  // Financial Baseline
  financialBaseline: FinancialBaselineInputs;
  setFinancialBaseline: React.Dispatch<React.SetStateAction<FinancialBaselineInputs>>;

  // AI Investigator & Multi-Agent Orchestrator
  investigations: InvestigationCardResponse[];
  addInvestigationResult: (card: InvestigationCardResponse) => Promise<void>;
  multiAgentRuns: MultiAgentRunResult[];
  addMultiAgentRun: (run: MultiAgentRunResult) => Promise<void>;

  // Audit Trail
  auditEvents: AuditEventItem[];
  logAuditEvent: (
    sourceCategory: AuditEventItem['sourceCategory'],
    eventType: string,
    affectedRecord: string,
    actionResult: string,
    detail: string
  ) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function sanitizeFirestoreId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `id_${Date.now()}`;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [activePage, setActivePage] = useState<PageRoute>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  // Firebase Auth
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Business Workspace
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('kaveri_textiles');
  const activeWorkspace = useMemo(
    () => DEMO_WORKSPACES.find((w) => w.id === activeWorkspaceId) || DEMO_WORKSPACES[0],
    [activeWorkspaceId]
  );

  // Access Control & Privacy Governance State
  const [activeRole, setActiveRole] = useState<AccessRole>('analyst');
  const [deletedDocIds, setDeletedDocIds] = useState<string[]>([]);
  const [retentionPolicy, setRetentionPolicy] = useState<RetentionPolicyConfig>({
    defaultRetentionDays: 365,
    autoRedactPersonalIdentifiers: true,
    requireSubmitterAuthorization: true,
    restrictRawDocumentToPrivilegedRoles: true,
    updatedAt: '2026-11-20T09:00:00Z',
    updatedBy: 'system-privacy-baseline',
  });
  const [legacyQuarantinedRecords, setLegacyQuarantinedRecords] = useState<
    LegacyQuarantinedRecord[]
  >([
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
  ]);

  const getAuthHeaders = (): Record<string, string> => ({
    'X-EvidenceOS-User': user?.email || user?.uid || 'authorized-analyst',
    'X-EvidenceOS-Role': activeRole,
    'X-EvidenceOS-Business-Id': activeWorkspace.id,
  });

  // Backend Health
  const [backendHealth, setBackendHealth] = useState<BackendHealthState>({
    nodeServerReachable: true,
    pythonBackendConfigured: false,
    pythonBackendReachable: false,
    demoMode: true,
    privacyLayerEnabled: true,
    whatsappDecommissioned: true,
    paddleOcrEnabled: false,
    geminiModel: 'gemini-3.1-flash-lite',
    geminiReasoningModel: 'gemini-4-hydrogen',
  });

  // Core State (strictly isolated per borrower workspace; user-uploaded docs persisted locally + server-side)
  const loadCachedUploads = (wsId: string): EvidenceDocumentItem[] => {
    try {
      const raw = localStorage.getItem(`evidenceos_uploaded_docs_${wsId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as EvidenceDocumentItem[]) : [];
    } catch {
      return [];
    }
  };

  const persistWorkspaceUploads = (wsId: string, docs: EvidenceDocumentItem[]) => {
    try {
      const userDocs = docs
        .filter((d) => !d.isDemo)
        .map((d) => ({
          ...d,
          // Avoid blowing localStorage quota with multi-MB inline data URLs
          previewDataUrl:
            d.previewDataUrl && d.previewDataUrl.length < 180_000 ? d.previewDataUrl : undefined,
          originalFileUrl:
            d.originalFileUrl && d.originalFileUrl.length < 180_000 && !d.originalFileUrl.startsWith('blob:')
              ? d.originalFileUrl
              : undefined,
          ocrReport: d.ocrReport
            ? {
                ...d.ocrReport,
                pages: (d.ocrReport.pages || []).slice(0, 40).map((p) => ({
                  ...p,
                  text: p.text.length > 6000 ? `${p.text.slice(0, 6000)}\n…[truncated in local cache]` : p.text,
                })),
              }
            : undefined,
        }));
      localStorage.setItem(`evidenceos_uploaded_docs_${wsId}`, JSON.stringify(userDocs));
    } catch {
      // Ignore storage quota errors
    }
  };

  const [docsByWorkspace, setDocsByWorkspace] = useState<Record<string, EvidenceDocumentItem[]>>(
    () => ({
      kaveri_textiles: [...loadCachedUploads('kaveri_textiles'), ...KAVERI_DOCUMENTS],
      new_msme_application: loadCachedUploads('new_msme_application'),
    })
  );
  const [findingsByWorkspace, setFindingsByWorkspace] = useState<
    Record<string, VerificationFinding[]>
  >({
    kaveri_textiles: KAVERI_FINDINGS,
    new_msme_application: [],
  });

  const documents = useMemo(
    () => docsByWorkspace[activeWorkspaceId] ?? [],
    [docsByWorkspace, activeWorkspaceId]
  );

  const setDocuments: React.Dispatch<React.SetStateAction<EvidenceDocumentItem[]>> = (updater) => {
    setDocsByWorkspace((prev) => {
      const current = prev[activeWorkspaceId] ?? [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      persistWorkspaceUploads(activeWorkspaceId, next);
      return { ...prev, [activeWorkspaceId]: next };
    });
  };

  const [selectedDocumentId, setSelectedDocumentId] = useState<string>('DOC001');
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>('FND-001');

  useEffect(() => {
    const wsDocs = docsByWorkspace[activeWorkspaceId] ?? [];
    setSelectedDocumentId((prev) =>
      wsDocs.some((d) => d.id === prev) ? prev : wsDocs[0]?.id || ''
    );
    const wsFindings = findingsByWorkspace[activeWorkspaceId] ?? [];
    setSelectedFindingId((prev) =>
      prev && wsFindings.some((f) => f.id === prev) ? prev : wsFindings[0]?.id || null
    );
  }, [activeWorkspaceId]);

  const setFindings: React.Dispatch<React.SetStateAction<VerificationFinding[]>> = (updater) => {
    setFindingsByWorkspace((prev) => {
      const current = prev[activeWorkspaceId] ?? [];
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [activeWorkspaceId]: next };
    });
  };

  const [graphMode, setGraphMode] = useState<GraphMode>('evidence');
  const [graphHighlight, setGraphHighlight] = useState<GraphHighlightState>({
    nodeIds: [],
    edgeIds: [],
    reasonLabel: null,
    source: null,
  });

  const graphPosStorageKey = `evidenceos_graph_positions_${activeWorkspaceId}`;
  const [savedNodePositions, setSavedNodePositions] = useState<
    Record<string, { x: number; y: number }>
  >(() => {
    try {
      const raw = localStorage.getItem(`evidenceos_graph_positions_kaveri_textiles`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(graphPosStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          setSavedNodePositions(parsed);
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    setSavedNodePositions({});
  }, [graphPosStorageKey]);

  const [financialBaseline, setFinancialBaseline] = useState<FinancialBaselineInputs>(
    KAVERI_BASELINE_FINANCIALS
  );
  const [investigations, setInvestigations] = useState<InvestigationCardResponse[]>([]);
  const [multiAgentRuns, setMultiAgentRuns] = useState<MultiAgentRunResult[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>(KAVERI_INITIAL_AUDIT_EVENTS);

  // Hydrate persisted multi-agent runs, privacy policy & legacy migration records from Node BFF
  useEffect(() => {
    const hdrs = {
      'X-EvidenceOS-User': user?.email || user?.uid || 'authorized-analyst',
      'X-EvidenceOS-Role': activeRole,
      'X-EvidenceOS-Business-Id': activeWorkspaceId,
    };

    // Hydrate workspace documents from Node BFF (preserves full records & structuredExtraction for graph building)
    fetch(`/api/v1/documents?businessId=${encodeURIComponent(activeWorkspaceId)}`, {
      headers: hdrs,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.documents) && data.documents.length > 0) {
          setDocsByWorkspace((prev) => {
            const existing = prev[activeWorkspaceId] ?? [];
            const byId = new Map<string, EvidenceDocumentItem>();
            for (const d of existing) byId.set(d.id, d);
            for (const serverDoc of data.documents as EvidenceDocumentItem[]) {
              const local = byId.get(serverDoc.id);
              if (!local) {
                byId.set(serverDoc.id, serverDoc);
              } else {
                // Keep richer preview URLs from local state while enriching records/structuredExtraction from server
                byId.set(serverDoc.id, {
                  ...serverDoc,
                  previewDataUrl: local.previewDataUrl || serverDoc.previewDataUrl,
                  originalFileUrl: local.originalFileUrl || serverDoc.originalFileUrl,
                  records:
                    local.records.length > 0 ? local.records : serverDoc.records || [],
                  structuredExtraction:
                    serverDoc.structuredExtraction || local.structuredExtraction,
                  ocrReport: serverDoc.ocrReport || local.ocrReport,
                });
              }
            }
            return { ...prev, [activeWorkspaceId]: Array.from(byId.values()) };
          });
        }
      })
      .catch(() => {
        // Keep local cache / defaults
      });

    fetch(`/api/v1/multi-agent/runs?businessId=${encodeURIComponent(activeWorkspaceId)}`, {
      headers: hdrs,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.runs) && data.runs.length > 0) {
          setMultiAgentRuns((prev) => {
            const seen = new Set(prev.map((r) => r.runId));
            const merged = [...prev];
            for (const run of data.runs as MultiAgentRunResult[]) {
              if (!seen.has(run.runId)) merged.push(run);
            }
            return merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          });
        }
      })
      .catch(() => {
        // Non-fatal hydration skip
      });

    fetch(`/api/v1/privacy/policy?businessId=${encodeURIComponent(activeWorkspaceId)}`, {
      headers: hdrs,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.retentionPolicy) setRetentionPolicy(data.retentionPolicy);
        if (Array.isArray(data?.deletedDocumentIds) && data.deletedDocumentIds.length > 0) {
          setDeletedDocIds((prev) => Array.from(new Set([...prev, ...data.deletedDocumentIds])));
          setDocuments((prev) => prev.filter((d) => !data.deletedDocumentIds.includes(d.id)));
        }
      })
      .catch(() => {
        // Keep local defaults
      });

    fetch(`/api/v1/privacy/legacy-migration?businessId=${encodeURIComponent(activeWorkspaceId)}`, {
      headers: hdrs,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.records) && data.records.length > 0) {
          setLegacyQuarantinedRecords((prev) => {
            const byId = new Map(prev.map((r) => [r.recordId, r]));
            for (const rec of data.records as LegacyQuarantinedRecord[]) {
              byId.set(rec.recordId, rec);
            }
            return Array.from(byId.values());
          });
        }
      })
      .catch(() => {
        // Keep local quarantine list
      });
  }, [activeWorkspaceId, activeRole, user?.email, user?.uid]);

  // Poll Node BFF health once on boot
  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setBackendHealth({
            nodeServerReachable: true,
            pythonBackendConfigured: Boolean(data.pythonBackendConfigured),
            pythonBackendReachable: Boolean(data.pythonBackendReachable),
            demoMode: data.demoMode !== false,
            privacyLayerEnabled: data.privacyLayerEnabled !== false,
            whatsappDecommissioned: data.whatsappDecommissioned !== false,
            paddleOcrEnabled: Boolean(data.paddleOcrEnabled),
            geminiModel: data.geminiModel || 'gemini-3.1-flash-lite',
            geminiReasoningModel: data.geminiReasoningModel || 'gemini-4-hydrogen',
          });
        }
      })
      .catch(() => {
        // Keep defaults
      });
  }, []);

  // Auth listener + User Profile sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser && currentUser.emailVerified) {
        const userDocPath = `users/${currentUser.uid}`;
        try {
          const ref = doc(db, 'users', currentUser.uid);
          const snap = await getDoc(ref);
          if (!snap.exists()) {
            await setDoc(ref, {
              uid: currentUser.uid,
              email: (currentUser.email || 'analyst@evidenceos.app').slice(0, 254),
              displayName: (currentUser.displayName || 'EvidenceOS Analyst').slice(0, 120),
              businessName: activeWorkspace.name.slice(0, 120),
              role: 'analyst',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          // Non-fatal profile sync log
          console.warn('User profile sync skipped:', userDocPath, err);
        }
      }
    });
    return () => unsub();
  }, [activeWorkspace.name]);

  // Firestore real-time listeners (strictly gated on authReady && authenticated user)
  useEffect(() => {
    if (!authReady || !user) return;

    const docsQuery = query(collection(db, 'documents'), where('ownerId', '==', user.uid));
    const unsubDocs = onSnapshot(
      docsQuery,
      (snap) => {
        const remoteActiveDocs: EvidenceDocumentItem[] = [];
        const remoteLegacyWhatsApp: LegacyQuarantinedRecord[] = [];

        for (const d of snap.docs) {
          const data = d.data();
          const rawCat = String(data.category || '').toLowerCase();
          const rawFile = String(data.fileName || '');
          // Non-destructive quarantine for any pre-existing historical WhatsApp Firestore docs
          if (rawCat === 'communication' || /whatsapp|wa_chat/i.test(rawFile)) {
            remoteLegacyWhatsApp.push({
              recordId: `LEG-FS-${d.id.slice(0, 12)}`,
              originalDocumentId: d.id,
              businessId: String(data.businessId || 'kaveri_textiles'),
              legacySourceType: 'legacy_communication_record',
              fileNameMasked: `${rawFile.slice(0, 12)}*** (restricted)`,
              ingestedAt: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
              quarantinedAt: new Date().toISOString(),
              processingRestricted: true,
              retentionStatus: 'quarantined_pending_disposition',
              quarantineReason:
                'Historical communication record quarantined automatically on sync. Blocked from OCR, graph, findings, and AI agents.',
            });
            continue;
          }

          remoteActiveDocs.push({
            id: d.id,
            businessId: String(data.businessId || 'kaveri_textiles'),
            fileName: rawFile || 'Uploaded Document',
            category: normalizeDocumentCategory(data.category),
            subcategory: String(data.subcategory || 'Uploaded Evidence'),
            uploadDate: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            fileSize: Number(data.fileSize || 0),
            mimeType: String(data.mimeType || 'application/octet-stream'),
            uploadStatus: data.uploadStatus || 'uploaded',
            ocrStatus: data.ocrStatus || 'completed',
            verificationStatus: data.verificationStatus || 'Extracted',
            language: 'Auto-detected',
            pageCount: 1,
            sha256Short: d.id.slice(0, 12),
            extractedSummary: String(data.extractedSummary || ''),
            previewText: String(data.extractedSummary || 'Document stored in workspace.'),
            isDemo: Boolean(data.isDemo),
            records: [],
            completenessChecks: [
              {
                field: 'Document Readability',
                required: true,
                present: true,
                valuePreview: 'Verified via Gemini OCR',
              },
            ],
            internalConsistencyNotes: ['Persisted to your Firebase workspace.'],
            privacyMetadata: data.processingPurpose
              ? {
                  authorizationConfirmed: Boolean(data.authorizedBySubmitter),
                  authorizedBy: user.email || user.uid,
                  authorizedAt:
                    data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
                  processingPurpose: String(data.processingPurpose),
                  containsThirdPartyPii: Boolean(data.containsThirdPartyPii),
                  detectedPiiTypes: [],
                  redactedFieldCount: 0,
                  redactionApplied: Boolean(data.piiRedactionApplied),
                  redactionFindings: [],
                  retentionPolicyDays: Number(data.retentionPolicyDays || 365),
                  retentionExpiresAt: new Date(
                    Date.now() + Number(data.retentionPolicyDays || 365) * 86400000
                  ).toISOString(),
                  accessScope:
                    data.accessScope === 'restricted_owner_only'
                      ? 'restricted_owner_only'
                      : 'workspace_authorized_only',
                }
              : undefined,
          });
        }

        if (remoteLegacyWhatsApp.length > 0) {
          setLegacyQuarantinedRecords((prev) => {
            const byOrig = new Set(prev.map((r) => r.originalDocumentId));
            const next = [...prev];
            for (const rec of remoteLegacyWhatsApp) {
              if (!byOrig.has(rec.originalDocumentId)) next.push(rec);
            }
            return next;
          });
        }

        setDocsByWorkspace((prev) => {
          const next = { ...prev };
          for (const rd of remoteActiveDocs) {
            const wsKey = rd.businessId || 'kaveri_textiles';
            const existing = next[wsKey] ? [...next[wsKey]] : [];
            if (!existing.some((p) => p.id === rd.id)) {
              existing.unshift(rd);
              next[wsKey] = existing;
            }
          }
          return next;
        });
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'documents')
    );

    const auditQuery = query(collection(db, 'auditEvents'), where('ownerId', '==', user.uid));
    const unsubAudit = onSnapshot(
      auditQuery,
      (snap) => {
        const remoteEvents: AuditEventItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: user.email || user.uid,
            timestamp: data.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            sourceCategory: data.sourceCategory || 'user_modification',
            eventType: String(data.eventType || 'ACTION'),
            affectedRecord: String(data.affectedRecord || ''),
            actionResult: String(data.actionResult || ''),
            detail: String(data.detail || ''),
            persistedInFirestore: true,
          };
        });
        if (remoteEvents.length > 0) {
          setAuditEvents((prev) => {
            const ids = new Set(prev.map((a) => a.id));
            const next = [...prev];
            for (const ev of remoteEvents) {
              if (!ids.has(ev.id)) next.unshift(ev);
            }
            return next.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
          });
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'auditEvents')
    );

    const reviewQuery = query(collection(db, 'findingReviews'), where('ownerId', '==', user.uid));
    const unsubReviews = onSnapshot(
      reviewQuery,
      (snap) => {
        if (snap.empty) return;
        const reviewMap = new Map<string, { status: FindingStatus; analystNote: string }>();
        snap.docs.forEach((d) => {
          const data = d.data();
          reviewMap.set(String(data.findingId), {
            status: data.status as FindingStatus,
            analystNote: String(data.analystNote || ''),
          });
        });
        setFindings((prev) =>
          prev.map((f) => {
            const ov = reviewMap.get(f.id);
            return ov ? { ...f, status: ov.status, analystNote: ov.analystNote } : f;
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'findingReviews')
    );

    return () => {
      unsubDocs();
      unsubAudit();
      unsubReviews();
    };
  }, [authReady, user]);

  const loginWithGoogle = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    setAuthLoading(true);
    try {
      await signOutUser();
    } finally {
      setAuthLoading(false);
    }
  };

  const logAuditEvent = async (
    sourceCategory: AuditEventItem['sourceCategory'],
    eventType: string,
    affectedRecord: string,
    actionResult: string,
    detail: string
  ) => {
    const evtId = sanitizeFirestoreId(`AUD_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    const newEvt: AuditEventItem = {
      id: evtId,
      userId: user?.email || 'demo-analyst',
      timestamp: new Date().toISOString(),
      sourceCategory,
      eventType,
      affectedRecord,
      actionResult,
      detail,
      persistedInFirestore: Boolean(user && user.emailVerified),
    };
    setAuditEvents((prev) => [newEvt, ...prev]);

    if (user && user.emailVerified) {
      const path = `auditEvents/${evtId}`;
      try {
        await setDoc(doc(db, 'auditEvents', evtId), {
          ownerId: user.uid,
          sourceCategory,
          eventType: eventType.slice(0, 80),
          affectedRecord: affectedRecord.slice(0, 120),
          actionResult: actionResult.slice(0, 60),
          detail: detail.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
  };

  const addUploadedDocument = async (docItem: EvidenceDocumentItem) => {
    setDocuments((prev) => [docItem, ...prev]);
    setSelectedDocumentId(docItem.id);

    if (user && user.emailVerified) {
      const safeId = sanitizeFirestoreId(docItem.id);
      const path = `documents/${safeId}`;
      try {
        await setDoc(doc(db, 'documents', safeId), {
          ownerId: user.uid,
          businessId: sanitizeFirestoreId(docItem.businessId).slice(0, 64),
          fileName: docItem.fileName.slice(0, 200),
          category: docItem.category,
          subcategory: docItem.subcategory.slice(0, 100),
          fileSize: Math.min(52428800, Math.max(0, Number(docItem.fileSize) || 0)),
          mimeType: docItem.mimeType.slice(0, 100),
          uploadStatus: docItem.uploadStatus,
          ocrStatus: docItem.ocrStatus,
          verificationStatus: docItem.verificationStatus,
          extractedSummary: docItem.extractedSummary.slice(0, 2000),
          isDemo: docItem.isDemo,
          processingPurpose: (
            docItem.privacyMetadata?.processingPurpose ||
            'Business financial evidence verification & reconciliation'
          ).slice(0, 240),
          authorizedBySubmitter: docItem.privacyMetadata?.authorizationConfirmed ?? true,
          containsThirdPartyPii: Boolean(docItem.privacyMetadata?.containsThirdPartyPii),
          piiRedactionApplied: Boolean(docItem.privacyMetadata?.redactionApplied),
          retentionPolicyDays: Math.min(
            2555,
            Math.max(30, Number(docItem.privacyMetadata?.retentionPolicyDays || retentionPolicy.defaultRetentionDays))
          ),
          accessScope: docItem.privacyMetadata?.accessScope || 'workspace_authorized_only',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    await logAuditEvent(
      'system_ingestion',
      'DOCUMENT_UPLOAD_AND_EXTRACT',
      `${docItem.id} (${docItem.fileName})`,
      docItem.privacyMetadata?.redactionApplied ? 'PII_MINIMIZED_EXTRACTED' : docItem.verificationStatus.toUpperCase().replace(/\s+/g, '_'),
      `Ingested ${docItem.subcategory} (${(docItem.fileSize / 1024).toFixed(1)} KB); Purpose: ${docItem.privacyMetadata?.processingPurpose || 'Financial evidence verification & transaction investigation'}; PII redacted: ${docItem.privacyMetadata?.redactedFieldCount || 0}.`
    );
  };

  const updateDocumentClassification = async (
    docId: string,
    category: DocumentCategory,
    subcategory: string
  ) => {
    const res = await fetch(`/api/v1/documents/${encodeURIComponent(docId)}/classification`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ businessId: activeWorkspace.id, category, subcategory }),
    });
    if (!res.ok && res.status !== 404) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Classification update denied (HTTP ${res.status})`);
    }

    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              category,
              subcategory,
              classificationOverridden: true,
            }
          : d
      )
    );

    if (user && user.emailVerified) {
      const safeId = sanitizeFirestoreId(docId);
      try {
        const ref = doc(db, 'documents', safeId);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await setDoc(ref, {
            ...snap.data(),
            category,
            subcategory: subcategory.slice(0, 100),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-fatal if demo document isn't stored in Firestore
      }
    }

    await logAuditEvent(
      'user_modification',
      'DOCUMENT_CLASSIFICATION_UPDATED',
      docId,
      category.toUpperCase(),
      `Updated document classification for ${docId} to ${category} · ${subcategory} and rebuilt evidence graph.`
    );
  };

  const replaceWorkspaceDocument = async (
    oldDocId: string,
    replacementDoc: EvidenceDocumentItem
  ) => {
    setDocuments((prev) => {
      const idx = prev.findIndex((d) => d.id === oldDocId);
      if (idx === -1) return [replacementDoc, ...prev];
      const next = [...prev];
      next[idx] = { ...replacementDoc, id: oldDocId };
      return next;
    });
    setSelectedDocumentId(oldDocId);

    if (user && user.emailVerified) {
      const safeId = sanitizeFirestoreId(oldDocId);
      const path = `documents/${safeId}`;
      try {
        await setDoc(doc(db, 'documents', safeId), {
          ownerId: user.uid,
          businessId: sanitizeFirestoreId(replacementDoc.businessId).slice(0, 64),
          fileName: replacementDoc.fileName.slice(0, 200),
          category: replacementDoc.category,
          subcategory: replacementDoc.subcategory.slice(0, 100),
          fileSize: Math.min(52428800, Math.max(0, Number(replacementDoc.fileSize) || 0)),
          mimeType: replacementDoc.mimeType.slice(0, 100),
          uploadStatus: replacementDoc.uploadStatus,
          ocrStatus: replacementDoc.ocrStatus,
          verificationStatus: replacementDoc.verificationStatus,
          extractedSummary: replacementDoc.extractedSummary.slice(0, 2000),
          isDemo: false,
          processingPurpose: (
            replacementDoc.privacyMetadata?.processingPurpose ||
            'Financial evidence verification & transaction investigation'
          ).slice(0, 240),
          authorizedBySubmitter: replacementDoc.privacyMetadata?.authorizationConfirmed ?? true,
          containsThirdPartyPii: Boolean(replacementDoc.privacyMetadata?.containsThirdPartyPii),
          piiRedactionApplied: Boolean(replacementDoc.privacyMetadata?.redactionApplied),
          retentionPolicyDays: Math.min(
            2555,
            Math.max(
              30,
              Number(
                replacementDoc.privacyMetadata?.retentionPolicyDays ||
                  retentionPolicy.defaultRetentionDays
              )
            )
          ),
          accessScope: replacementDoc.privacyMetadata?.accessScope || 'workspace_authorized_only',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }

    await logAuditEvent(
      'user_modification',
      'DOCUMENT_REPLACED',
      `${oldDocId} (${replacementDoc.fileName})`,
      'REPLACED_AND_REBUILT',
      `Replaced ${oldDocId} with ${replacementDoc.fileName} (${replacementDoc.subcategory}) and rebuilt the evidence graph.`
    );
  };

  const deleteWorkspaceDocument = async (
    docId: string,
    reason = 'Authorized retention / deletion request'
  ) => {
    const res = await fetch(`/api/v1/documents/${encodeURIComponent(docId)}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ businessId: activeWorkspace.id, reason }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Document deletion denied (HTTP ${res.status})`);
    }

    setDeletedDocIds((prev) => Array.from(new Set([...prev, docId])));
    setDocuments((prev) => {
      const remaining = prev.filter((d) => d.id !== docId);
      if (selectedDocumentId === docId) {
        setSelectedDocumentId(remaining[0]?.id || '');
      }
      return remaining;
    });

    if (user && user.emailVerified) {
      const safeId = sanitizeFirestoreId(docId);
      try {
        await deleteDoc(doc(db, 'documents', safeId));
      } catch {
        // Non-fatal if doc was a local demo item not stored in Firestore
      }
    }

    await logAuditEvent(
      'privacy_governance',
      'AUTHORIZED_DOCUMENT_DELETED',
      docId,
      'CASCADE_PURGED',
      `Deleted document ${docId} and removed linked graph nodes, edges, and extracted records. Reason: ${reason}`
    );
  };

  const updateWorkspaceRetentionPolicy = async (
    updates: Partial<
      Pick<
        RetentionPolicyConfig,
        | 'defaultRetentionDays'
        | 'autoRedactPersonalIdentifiers'
        | 'requireSubmitterAuthorization'
        | 'restrictRawDocumentToPrivilegedRoles'
      >
    >
  ) => {
    const res = await fetch('/api/v1/privacy/retention', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ ...updates, businessId: activeWorkspace.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Retention policy update denied (HTTP ${res.status})`);
    }
    const nextPolicy = data.retentionPolicy as RetentionPolicyConfig;
    setRetentionPolicy(nextPolicy);

    if (user && user.emailVerified) {
      const policyId = sanitizeFirestoreId(`${user.uid.slice(0, 24)}_${activeWorkspace.id}`);
      const path = `privacyPolicies/${policyId}`;
      try {
        await setDoc(doc(db, 'privacyPolicies', policyId), {
          ownerId: user.uid,
          businessId: sanitizeFirestoreId(activeWorkspace.id).slice(0, 64),
          defaultRetentionDays: nextPolicy.defaultRetentionDays,
          autoRedactPersonalIdentifiers: nextPolicy.autoRedactPersonalIdentifiers,
          requireSubmitterAuthorization: nextPolicy.requireSubmitterAuthorization,
          restrictRawDocumentToPrivilegedRoles: nextPolicy.restrictRawDocumentToPrivilegedRoles,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }

    await logAuditEvent(
      'privacy_governance',
      'RETENTION_POLICY_UPDATED',
      activeWorkspace.id,
      `RETENTION_${nextPolicy.defaultRetentionDays}D`,
      `Updated retention to ${nextPolicy.defaultRetentionDays} days; auto-redaction=${nextPolicy.autoRedactPersonalIdentifiers}; raw-access-restricted=${nextPolicy.restrictRawDocumentToPrivilegedRoles}.`
    );
  };

  const disposeLegacyRecord = async (
    recordId: string,
    disposition: 'archive_compliance_receipt' | 'purge_authorized',
    note = ''
  ) => {
    const res = await fetch(
      `/api/v1/privacy/legacy-migration/${encodeURIComponent(recordId)}/disposition`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ businessId: activeWorkspace.id, disposition, note }),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Legacy disposition denied (HTTP ${res.status})`);
    }
    const updated = data.record as LegacyQuarantinedRecord;
    setLegacyQuarantinedRecords((prev) =>
      prev.map((r) => (r.recordId === recordId ? updated : r))
    );

    await logAuditEvent(
      'privacy_governance',
      disposition === 'archive_compliance_receipt'
        ? 'LEGACY_WHATSAPP_ARCHIVED'
        : 'LEGACY_WHATSAPP_PURGED',
      `${recordId} (${updated.originalDocumentId})`,
      updated.retentionStatus.toUpperCase(),
      updated.dispositionNote || `Executed ${disposition} on quarantined historical record.`
    );
  };

  const applyManualCorrection = async (
    docId: string,
    recordId: string,
    fieldName: string,
    originalValue: string,
    correctedValue: string,
    reason: string
  ) => {
    setDocuments((prev) =>
      prev.map((d) => {
        if (d.id !== docId) return d;
        return {
          ...d,
          verificationStatus: 'Extracted',
          records: d.records.map((r) =>
            r.recordId === recordId
              ? {
                  ...r,
                  correctedValue,
                  correctionReason: reason,
                  needsManualReview: false,
                }
              : r
          ),
        };
      })
    );

    if (user && user.emailVerified) {
      const corId = sanitizeFirestoreId(`COR_${Date.now().toString(36)}`);
      const path = `manualCorrections/${corId}`;
      try {
        await setDoc(doc(db, 'manualCorrections', corId), {
          ownerId: user.uid,
          documentId: sanitizeFirestoreId(docId).slice(0, 64),
          recordId: sanitizeFirestoreId(recordId).slice(0, 64),
          fieldName: fieldName.slice(0, 80),
          originalValue: (originalValue || '').slice(0, 500),
          correctedValue: correctedValue.slice(0, 500),
          reason: reason.slice(0, 400),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    await logAuditEvent(
      'user_modification',
      'MANUAL_OCR_CORRECTION',
      `${docId} · ${recordId}`,
      'CORRECTED_PRESERVING_ORIGINAL',
      `Updated ${fieldName} from "${originalValue || 'null'}" to "${correctedValue}". Reason: ${reason}`
    );

    // Auto-clear matching unreadable-entry manual review finding when root OCR record is corrected
    if (docId === 'DOC004' && recordId === 'REC009') {
      await updateFindingReview(
        'FND-003',
        'Resolved',
        `Cleared automatically after manual OCR correction of ${recordId} to "${correctedValue}" (${reason}).`
      );
    }
  };

  const updateDocumentAuthenticityReport = async (
    docId: string,
    report: DocumentAuthenticityReport
  ) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, authenticityReport: report } : d))
    );

    await logAuditEvent(
      'ai_generated',
      'GEMINI_DOCUMENT_RECHECK',
      docId,
      `${report.geminiMatchPercentage}%_MATCH`,
      `Origin: ${report.originClassification} (synthetic likelihood ${report.syntheticLikelihoodPct}%); ${report.matchedFieldsCount}/${report.totalFieldsChecked} fields matched via ${report.modelUsed}.`
    );
  };

  const reextractWorkspaceDocument = async (docId: string): Promise<EvidenceDocumentItem> => {
    const existing = documents.find((d) => d.id === docId);
    const res = await fetch(`/api/v1/documents/${encodeURIComponent(docId)}/reextract`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        businessId: activeWorkspace.id,
        fileName: existing?.fileName,
        mimeType: existing?.mimeType,
        category: existing?.category,
        subcategory: existing?.subcategory,
        fileDataUrl: existing?.previewDataUrl?.startsWith('data:')
          ? existing.previewDataUrl
          : undefined,
        textContent: existing?.originalRawText || existing?.previewText || existing?.extractedSummary,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.document) {
      throw new Error(data?.error || `Two-pass OCR re-extraction failed (HTTP ${res.status}).`);
    }

    const serverDoc = data.document as EvidenceDocumentItem;
    const mergedDoc: EvidenceDocumentItem = {
      ...(existing || serverDoc),
      ...serverDoc,
      id: docId,
      businessId: activeWorkspace.id,
      previewDataUrl: existing?.previewDataUrl || serverDoc.previewDataUrl,
      originalFileUrl: existing?.originalFileUrl || serverDoc.originalFileUrl,
      ocrReport: data.ocrReport || serverDoc.ocrReport,
    };

    setDocuments((prev) => {
      const idx = prev.findIndex((d) => d.id === docId);
      if (idx === -1) return [mergedDoc, ...prev];
      const next = [...prev];
      next[idx] = mergedDoc;
      return next;
    });

    const billingLabel =
      mergedDoc.ocrReport?.issuerBusinessName ||
      mergedDoc.ocrReport?.billedToName ||
      mergedDoc.structuredExtraction?.businessName ||
      mergedDoc.fileName;

    await logAuditEvent(
      'ai_generated',
      'TWO_PASS_OCR_REEXTRACTED',
      `${docId} (${mergedDoc.fileName})`,
      `${mergedDoc.records.length}_RECORDS_${mergedDoc.pageCount}P`,
      `Completed two-pass OCR via ${data.modelUsed || mergedDoc.ocrReport?.ocrModelUsed || 'gemini-4-hydrogen'}: read ${mergedDoc.pageCount} page(s), detected billing entity "${billingLabel}", extracted ${mergedDoc.records.length} record(s), and rebuilt the Evidence Graph.`
    );

    return mergedDoc;
  };

  const selectFindingAndHighlight = (finding: VerificationFinding) => {
    setSelectedFindingId(finding.id);
    if (finding.findingType === 'circular_transaction_pattern') {
      setGraphMode('transactions');
    }
    setGraphHighlight({
      nodeIds: finding.affectedNodeIds,
      edgeIds: finding.affectedEdgeIds,
      reasonLabel: finding.title,
      source: 'finding',
    });
  };

  const updateFindingReview = async (
    findingId: string,
    status: FindingStatus,
    analystNote: string
  ) => {
    setFindings((prev) =>
      prev.map((f) => (f.id === findingId ? { ...f, status, analystNote } : f))
    );

    if (user && user.emailVerified) {
      const reviewId = sanitizeFirestoreId(`${user.uid.slice(0, 24)}_${findingId}`);
      const path = `findingReviews/${reviewId}`;
      try {
        const ref = doc(db, 'findingReviews', reviewId);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            ownerId: user.uid,
            findingId: sanitizeFirestoreId(findingId).slice(0, 64),
            status,
            analystNote: analystNote.slice(0, 1000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (snap.data()?.status !== 'Resolved') {
          await setDoc(
            ref,
            {
              ...snap.data(),
              status,
              analystNote: analystNote.slice(0, 1000),
              updatedAt: serverTimestamp(),
            }
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }

    await logAuditEvent(
      'user_modification',
      'FINDING_STATUS_UPDATED',
      findingId,
      status.toUpperCase().replace(/\s+/g, '_'),
      analystNote || `Updated finding status to ${status}.`
    );
  };

  // Dynamically build the Evidence & Transaction Graphs strictly from uploaded workspace documents
  const deletedSet = useMemo(() => new Set(deletedDocIds), [deletedDocIds]);
  const activeDocuments = useMemo(
    () => documents.filter((d) => !deletedSet.has(d.id)),
    [documents, deletedSet]
  );

  const builtEvidenceGraph = useMemo(
    () =>
      buildEvidenceGraphFromDocuments(activeDocuments, {
        fallbackBusinessName: activeWorkspace.name,
        fallbackBusinessId: activeWorkspace.id,
      }),
    [activeDocuments, activeWorkspace.name, activeWorkspace.id]
  );

  // Combine workspace baseline findings (for Kaveri) with live cross-document reconciliation findings
  const findings = useMemo(() => {
    const manualOrBaseline = findingsByWorkspace[activeWorkspaceId] ?? [];
    if (activeWorkspaceId === 'kaveri_textiles') {
      const existingIds = new Set(manualOrBaseline.map((f) => f.id));
      const extraReconciliations = builtEvidenceGraph.reconciliationFindings.filter(
        (f) => !existingIds.has(f.id)
      );
      return [...manualOrBaseline, ...extraReconciliations];
    }
    // For new MSME applications, show only real cross-document findings derived from uploaded docs
    const reviewById = new Map(manualOrBaseline.map((f) => [f.id, f]));
    return builtEvidenceGraph.reconciliationFindings.map((rf) => {
      const saved = reviewById.get(rf.id);
      return saved ? { ...rf, status: saved.status, analystNote: saved.analystNote } : rf;
    });
  }, [findingsByWorkspace, activeWorkspaceId, builtEvidenceGraph.reconciliationFindings]);

  const addInvestigationResult = async (card: InvestigationCardResponse) => {
    setInvestigations((prev) => [card, ...prev]);

    if (user && user.emailVerified) {
      const invId = sanitizeFirestoreId(card.id);
      const path = `investigations/${invId}`;
      try {
        await setDoc(doc(db, 'investigations', invId), {
          ownerId: user.uid,
          businessId: sanitizeFirestoreId(activeWorkspace.id).slice(0, 64),
          query: card.query.slice(0, 600),
          summary: card.summary.slice(0, 4000),
          riskLevel: card.riskLevel,
          citedDocumentIds: card.citedDocumentIds.slice(0, 20).map((s) => s.slice(0, 64)),
          toolTraceCount: Math.min(50, card.toolTraces.length),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    await logAuditEvent(
      'ai_generated',
      'AI_INVESTIGATOR_QUERY',
      card.id,
      `RISK_${card.riskLevel.toUpperCase()}`,
      `Investigated "${card.query.slice(0, 120)}" using ${card.toolTraces.length} tool call(s) across ${card.citedDocumentIds.length} document(s).`
    );
  };

  const addMultiAgentRun = async (run: MultiAgentRunResult) => {
    let persisted = false;
    if (user && user.emailVerified) {
      const safeRunId = sanitizeFirestoreId(run.runId);
      const path = `multiAgentRuns/${safeRunId}`;
      try {
        await setDoc(doc(db, 'multiAgentRuns', safeRunId), {
          ownerId: user.uid,
          businessId: sanitizeFirestoreId(activeWorkspace.id).slice(0, 64),
          query: run.query.slice(0, 600),
          finalSummary: (run.finalSummary || 'Multi-agent investigation completed.').slice(0, 4000),
          status: run.status,
          riskLevel: run.riskLevel,
          validationGatePassed: Boolean(run.validationGatePassed),
          verifiedCount: Math.min(100, Math.max(0, run.agents.verificationValidator.verifiedObservations.length)),
          rejectedCount: Math.min(100, Math.max(0, run.agents.verificationValidator.rejectedClaims.length)),
          recommendationCount: Math.min(50, Math.max(0, run.agents.recommendationStrategist.recommendations.length)),
          orchestratorIterations: Math.min(5, Math.max(1, run.orchestratorIterations)),
          totalDurationMs: Math.min(300000, Math.max(0, Math.round(run.totalDurationMs))),
          citedDocumentIds: run.citedDocumentIds.slice(0, 20).map((s) => s.slice(0, 64)),
          createdAt: serverTimestamp(),
        });
        persisted = true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    const enriched: MultiAgentRunResult = { ...run, persistedInFirestore: persisted };
    setMultiAgentRuns((prev) => [enriched, ...prev.filter((r) => r.runId !== run.runId)]);

    await logAuditEvent(
      'ai_generated',
      'MULTI_AGENT_INVESTIGATION',
      run.runId,
      run.validationGatePassed ? 'VALIDATED' : 'NEEDS_EVIDENCE',
      `5-agent run (${run.orchestratorIterations} pass, ${(run.totalDurationMs / 1000).toFixed(1)}s): ${run.agents.verificationValidator.verifiedObservations.length} verified, ${run.agents.verificationValidator.rejectedClaims.length} rejected, ${run.agents.recommendationStrategist.recommendations.length} recommendation(s).`
    );
  };

  const openDocumentInVerification = (docId: string) => {
    setSelectedDocumentId(docId);
    setActivePage('document-verification');
  };

  const clearGraphHighlight = () =>
    setGraphHighlight({ nodeIds: [], edgeIds: [], reasonLabel: null, source: null });

  const saveGraphPositions = async (positions: Record<string, { x: number; y: number }>) => {
    let mergedCount = 0;
    setSavedNodePositions((prev) => {
      const merged = { ...prev, ...positions };
      mergedCount = Object.keys(merged).length;
      try {
        localStorage.setItem(graphPosStorageKey, JSON.stringify(merged));
      } catch {
        // Ignore storage quota errors
      }
      return merged;
    });

    await logAuditEvent(
      'user_modification',
      'GRAPH_LAYOUT_SAVED',
      activeWorkspace.id,
      'SAVED',
      `Saved custom positions for ${Object.keys(positions).length} graph node(s) (${mergedCount} total persisted across views).`
    );
  };

  const resetSavedGraphPositions = () => {
    setSavedNodePositions({});
    try {
      localStorage.removeItem(graphPosStorageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const value: WorkspaceContextValue = {
    activePage,
    setActivePage,
    sidebarCollapsed,
    setSidebarCollapsed,
    user,
    authReady,
    authLoading,
    authError,
    loginWithGoogle,
    logout,
    workspaces: DEMO_WORKSPACES,
    activeWorkspace,
    setActiveWorkspaceId,
    activeRole,
    setActiveRole,
    getAuthHeaders,
    retentionPolicy,
    updateWorkspaceRetentionPolicy,
    legacyQuarantinedRecords,
    disposeLegacyRecord,
    backendHealth,
    globalSearchQuery,
    setGlobalSearchQuery,
    documents: activeDocuments,
    selectedDocumentId,
    setSelectedDocumentId,
    openDocumentInVerification,
    addUploadedDocument,
    updateDocumentClassification,
    replaceWorkspaceDocument,
    deleteWorkspaceDocument,
    applyManualCorrection,
    updateDocumentAuthenticityReport,
    reextractWorkspaceDocument,
    graphMode,
    setGraphMode,
    evidenceNodes: builtEvidenceGraph.evidenceNodes,
    evidenceEdges: builtEvidenceGraph.evidenceEdges,
    transactionNodes: builtEvidenceGraph.transactionNodes,
    transactionEdges: builtEvidenceGraph.transactionEdges,
    graphHighlight,
    setGraphHighlight,
    clearGraphHighlight,
    savedNodePositions,
    saveGraphPositions,
    resetSavedGraphPositions,
    findings,
    selectedFindingId,
    selectFindingAndHighlight,
    updateFindingReview,
    financialBaseline,
    setFinancialBaseline,
    investigations,
    addInvestigationResult,
    multiAgentRuns,
    addMultiAgentRun,
    auditEvents,
    logAuditEvent,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
