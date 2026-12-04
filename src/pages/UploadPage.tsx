import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  Eye,
  FileText,
  Image as ImageIcon,
  Lock,
  Maximize2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  ALLOWED_MSME_EXTENSIONS,
  getCategoryLabel,
  getCategoryShortLabel,
  MSME_CATEGORY_BY_ID,
  MSME_DOCUMENT_CATEGORIES,
  suggestMsmeClassification,
} from '../data/msmeDocumentTaxonomy';
import { DocumentCategory, EvidenceDocumentItem } from '../types/evidenceos';
import {
  OriginalDocumentModal,
  isImagePreviewUrl,
  isPdfPreviewUrl,
} from '../components/common/OriginalDocumentModal';

const PROCESSING_PURPOSES = [
  'Financial evidence verification & transaction investigation',
  'Cash-flow & banking turnover reconciliation',
  'GST, tax & statutory compliance verification',
  'Counterparty relationship & obligation verification',
];

const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB

interface StagedUploadItem {
  localId: string;
  file: File;
  category: DocumentCategory;
  subcategory: string;
  suggestedCategory: DocumentCategory;
  suggestedSubcategory: string;
  classificationConfidence: number;
  classificationOverridden: boolean;
  previewUrl: string | null;
  sha256Short: string | null;
  duplicateOfDocId: string | null;
  duplicateOfFileName: string | null;
  status: 'queued' | 'uploading' | 'extracting' | 'completed' | 'error';
  extractStageLabel?: string;
  errorMessage?: string;
  isCorruptedOrUnreadable?: boolean;
  resultDocId?: string;
  resultSummary?: string;
  billingEntityDetected?: string;
  pagesRead?: number;
}

async function computeFileSha256Short(file: File): Promise<string | null> {
  try {
    if (!window.crypto?.subtle) return null;
    const buf = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex.slice(0, 12);
  } catch {
    return null;
  }
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function prepareImageForUpload(
  file: File
): Promise<{ fileName: string; mimeType: string; dataUrl: string }> {
  const rawDataUrl = await fileToDataUrl(file);
  // Preserve original quality untouched for crisp small/medium scans up to 1.5 MB
  if (file.size <= 1.5 * 1024 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/png')) {
    return {
      fileName: file.name,
      mimeType: file.type,
      dataUrl: rawDataUrl,
    };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image file appears corrupted or unreadable.'));
      el.src = rawDataUrl;
    });
    // Preserve high horizontal & vertical pixel density for tall multi-column ledger scans
    const maxW = 2400;
    const maxH = 3600;
    const scaleW = img.width > maxW ? maxW / img.width : 1;
    const scaleH = img.height > maxH ? maxH / img.height : 1;
    const scale = Math.min(1, scaleW, scaleH);
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { fileName: file.name, mimeType: file.type || 'image/jpeg', dataUrl: rawDataUrl };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    return {
      fileName: file.name,
      mimeType: 'image/jpeg',
      dataUrl: compressedDataUrl,
    };
  } catch {
    return {
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      dataUrl: rawDataUrl,
    };
  }
}

export function UploadPage() {
  const {
    documents,
    activeWorkspace,
    setActiveWorkspaceId,
    activeRole,
    getAuthHeaders,
    retentionPolicy,
    addUploadedDocument,
    updateDocumentClassification,
    replaceWorkspaceDocument,
    deleteWorkspaceDocument,
    openDocumentInVerification,
    setActivePage,
  } = useWorkspace();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedCategory, setSelectedCategory] =
    useState<DocumentCategory>('financial_statements');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('Balance Sheet');
  const [useAutoSuggest, setUseAutoSuggest] = useState<boolean>(true);
  const [dragActive, setDragActive] = useState(false);

  // Multi-file staging queue
  const [stagedFiles, setStagedFiles] = useState<StagedUploadItem[]>([]);
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Privacy & Authorization controls
  const [authorizedBySubmitter, setAuthorizedBySubmitter] = useState(true);
  const [processingPurpose, setProcessingPurpose] = useState<string>(PROCESSING_PURPOSES[0]);
  const [containsThirdPartyPii, setContainsThirdPartyPii] = useState(false);
  const [retentionDaysOverride, setRetentionDaysOverride] = useState<number>(
    retentionPolicy.defaultRetentionDays
  );

  // Post-upload inline reclassification, replacement & removal
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<DocumentCategory>('financial_statements');
  const [editSubcategory, setEditSubcategory] = useState<string>('Balance Sheet');
  const [savingEditDocId, setSavingEditDocId] = useState<string | null>(null);

  const [replaceTargetDoc, setReplaceTargetDoc] = useState<EvidenceDocumentItem | null>(null);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);

  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);
  const [tableActionError, setTableActionError] = useState<string | null>(null);

  const [previewModalDoc, setPreviewModalDoc] = useState<EvidenceDocumentItem | null>(null);

  // Uploaded documents table search, filter, sort, pagination
  const [tableSearch, setTableSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<'uploadDate' | 'fileName' | 'fileSize'>('uploadDate');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const activeCategoryDef = useMemo(
    () => MSME_CATEGORY_BY_ID[selectedCategory] || MSME_DOCUMENT_CATEGORIES[0],
    [selectedCategory]
  );

  const docCountByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of documents) {
      counts[d.category] = (counts[d.category] || 0) + 1;
    }
    return counts;
  }, [documents]);

  const stageIncomingFiles = async (fileList: FileList | File[]) => {
    setBannerError(null);
    setBannerSuccess(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const errors: string[] = [];
    const newlyStaged: StagedUploadItem[] = [];
    const seenHashesInBatch = new Map<string, { id: string; name: string }>();

    // Seed hash lookup from existing workspace documents & currently staged files
    for (const doc of documents) {
      if (doc.sha256Short) {
        seenHashesInBatch.set(doc.sha256Short, { id: doc.id, name: doc.fileName });
      }
    }
    for (const staged of stagedFiles) {
      if (staged.sha256Short) {
        seenHashesInBatch.set(staged.sha256Short, {
          id: staged.resultDocId || 'staged queue',
          name: staged.file.name,
        });
      }
    }

    for (const file of incoming) {
      const lowerName = file.name.toLowerCase();

      if (/whatsapp|wa_chat|_chat\.txt|personal.?chat/i.test(lowerName)) {
        errors.push(
          `"${file.name}": WhatsApp and personal chat files are not supported in financial evidence investigation.`
        );
        continue;
      }

      const extOk = ALLOWED_MSME_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
      if (!extOk) {
        errors.push(
          `"${file.name}": Unsupported format. Allowed formats are PDF, JPG, JPEG, and PNG only.`
        );
        continue;
      }

      if (file.size === 0) {
        errors.push(
          `"${file.name}": File is empty (0 bytes) or corrupted and cannot be extracted.`
        );
        continue;
      }

      if (file.size > MAX_FILE_BYTES) {
        errors.push(
          `"${file.name}": Exceeds 20 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`
        );
        continue;
      }

      const suggestion = suggestMsmeClassification(file.name);
      const chosenCategory =
        useAutoSuggest && suggestion.confidencePct >= 65 ? suggestion.category : selectedCategory;
      const chosenSubcategory =
        useAutoSuggest && suggestion.confidencePct >= 65
          ? suggestion.subcategory
          : selectedSubcategory;

      const sha256Short = await computeFileSha256Short(file);
      const dupMatch = sha256Short ? seenHashesInBatch.get(sha256Short) : undefined;
      if (sha256Short && !dupMatch) {
        seenHashesInBatch.set(sha256Short, { id: 'staged queue', name: file.name });
      }

      const previewUrl =
        file.type.startsWith('image/') ||
        file.type === 'application/pdf' ||
        lowerName.endsWith('.pdf')
          ? URL.createObjectURL(file)
          : null;

      newlyStaged.push({
        localId: `STG-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        category: chosenCategory,
        subcategory: chosenSubcategory,
        suggestedCategory: suggestion.category,
        suggestedSubcategory: suggestion.subcategory,
        classificationConfidence: suggestion.confidencePct,
        classificationOverridden: chosenCategory !== suggestion.category,
        previewUrl,
        sha256Short,
        duplicateOfDocId: dupMatch?.id || null,
        duplicateOfFileName: dupMatch?.name || null,
        status: 'queued',
      });
    }

    if (errors.length > 0) {
      setBannerError(errors.join(' '));
    }
    if (newlyStaged.length > 0) {
      setStagedFiles((prev) => [...newlyStaged, ...prev]);
    }
  };

  const updateStagedItemClassification = (
    localId: string,
    category: DocumentCategory,
    subcategory?: string
  ) => {
    const catDef = MSME_CATEGORY_BY_ID[category];
    const nextSub =
      subcategory && catDef.subcategories.includes(subcategory)
        ? subcategory
        : catDef.subcategories[0];

    setStagedFiles((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? {
              ...item,
              category,
              subcategory: nextSub,
              classificationOverridden: category !== item.suggestedCategory,
            }
          : item
      )
    );
  };

  const removeStagedItem = (localId: string) => {
    setStagedFiles((prev) => prev.filter((item) => item.localId !== localId));
  };

  const uploadSingleFileToApi = async (params: {
    file: File;
    category: DocumentCategory;
    subcategory: string;
    autoClassify?: boolean;
    replaceDocumentId?: string;
    previewUrl?: string | null;
    onStageChange?: (label: string) => void;
  }): Promise<EvidenceDocumentItem> => {
    const lowerName = params.file.name.toLowerCase();
    const isPdf = params.file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isImage =
      !isPdf &&
      (params.file.type.startsWith('image/') ||
        lowerName.endsWith('.jpg') ||
        lowerName.endsWith('.jpeg') ||
        lowerName.endsWith('.png'));

    let sendFileName = params.file.name;
    let sendMimeType = params.file.type || (isPdf ? 'application/pdf' : 'image/jpeg');
    let persistentPreviewUrl: string | undefined = params.previewUrl || undefined;

    params.onStageChange?.(
      isPdf
        ? 'Pass 1: Uploading binary PDF & reading all pages + billing headers...'
        : 'Pass 1: Preparing high-res scan & reading billing headers...'
    );

    let res: Response;

    if (isPdf && !params.replaceDocumentId) {
      // Binary multipart upload for multi-page PDFs (avoids ~33% Base64 payload expansion up to 20 MB)
      persistentPreviewUrl = params.previewUrl || URL.createObjectURL(params.file);
      const formData = new FormData();
      formData.append('file', params.file, params.file.name);
      formData.append('category', params.category);
      formData.append('subcategory', params.subcategory);
      formData.append('autoClassify', String(Boolean(params.autoClassify)));
      formData.append('businessId', activeWorkspace.id);
      formData.append('authorizedBySubmitter', String(authorizedBySubmitter));
      formData.append('processingPurpose', processingPurpose);
      formData.append('containsThirdPartyPii', String(containsThirdPartyPii));
      formData.append('retentionPolicyDays', String(retentionDaysOverride));

      res = await fetch('/api/v1/documents/upload', {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
        },
        body: formData,
      });
    } else {
      let dataUrl = '';
      if (isImage) {
        const prepared = await prepareImageForUpload(params.file);
        sendFileName = prepared.fileName;
        sendMimeType = prepared.mimeType;
        dataUrl = prepared.dataUrl;
        persistentPreviewUrl = prepared.dataUrl;
      } else {
        dataUrl = await fileToDataUrl(params.file);
        persistentPreviewUrl = params.previewUrl || URL.createObjectURL(params.file);
      }

      const endpoint = params.replaceDocumentId
        ? `/api/v1/documents/${encodeURIComponent(params.replaceDocumentId)}/replace`
        : '/api/v1/documents/upload-base64';

      res = await fetch(endpoint, {
        method: params.replaceDocumentId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          fileName: sendFileName,
          mimeType: sendMimeType,
          category: params.category,
          subcategory: params.subcategory,
          autoClassify: Boolean(params.autoClassify),
          businessId: activeWorkspace.id,
          authorizedBySubmitter,
          processingPurpose,
          containsThirdPartyPii,
          retentionPolicyDays: retentionDaysOverride,
          fileBase64: dataUrl,
          ...(params.replaceDocumentId ? { replaceDocumentId: params.replaceDocumentId } : {}),
        }),
      });
    }

    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const err: any = new Error(
        parsed?.error || `Document processing failed (HTTP ${res.status}).`
      );
      err.isCorruptedOrUnreadable = Boolean(parsed?.isCorruptedOrUnreadable);
      throw err;
    }

    const serverDoc = parsed?.document as EvidenceDocumentItem | undefined;
    const uploadedDoc: EvidenceDocumentItem = {
      id: parsed.documentId || serverDoc?.id || `DOC-${Date.now().toString(36).toUpperCase()}`,
      businessId: activeWorkspace.id,
      fileName: params.file.name,
      category: serverDoc?.category || params.category,
      subcategory: serverDoc?.subcategory || params.subcategory,
      suggestedCategory: parsed.suggestedCategory || params.category,
      suggestedSubcategory: parsed.suggestedSubcategory || params.subcategory,
      classificationConfidence: parsed.classificationConfidence ?? 80,
      classificationOverridden: params.category !== (parsed.suggestedCategory || params.category),
      uploadDate: serverDoc?.uploadDate || new Date().toISOString(),
      fileSize: params.file.size,
      mimeType: sendMimeType,
      uploadStatus: 'uploaded',
      ocrStatus: parsed.ocrStatus || 'completed',
      verificationStatus: parsed.verificationStatus || 'Extracted',
      language: parsed.language || 'English',
      pageCount: parsed.pageCount || parsed.ocrReport?.totalPages || 1,
      sha256Short: parsed.sha256Short || serverDoc?.sha256Short || 'local-upload',
      isDuplicate: Boolean(parsed.isDuplicate),
      duplicateOfDocumentId: parsed.duplicateOfDocumentId || undefined,
      isCorruptedOrUnreadable: false,
      reportingPeriod: parsed.reportingPeriod || parsed.ocrReport?.reportingPeriod || undefined,
      extractedSummary:
        parsed.summary ||
        'Document uploaded and processed by EvidenceOS MSME two-pass extraction pipeline.',
      previewText:
        parsed.extractedText ||
        parsed.summary ||
        'Extracted content available in Document Verification.',
      previewDataUrl: persistentPreviewUrl,
      originalFileUrl: persistentPreviewUrl,
      isDemo: false,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      structuredExtraction: parsed.structuredExtraction || serverDoc?.structuredExtraction,
      ocrReport: parsed.ocrReport || serverDoc?.ocrReport,
      completenessChecks: serverDoc?.completenessChecks || [
        {
          field: 'File Integrity & Format',
          required: true,
          present: true,
          valuePreview: sendMimeType,
        },
        {
          field: 'MSME Lending Document Match',
          required: true,
          present: parsed.isFinancialDocument !== false,
          valuePreview:
            parsed.isFinancialDocument === false
              ? 'Not a recognized MSME lending document'
              : `${params.subcategory} (${parsed.classificationConfidence ?? 80}%)`,
        },
      ],
      internalConsistencyNotes: Array.isArray(parsed.consistencyNotes)
        ? parsed.consistencyNotes
        : ['Extracted via server-side two-pass Gemini OCR pipeline.'],
      authenticityReport: parsed.authenticityReport || undefined,
      privacyMetadata: parsed.privacyMetadata || undefined,
    };

    return uploadedDoc;
  };

  const handleUploadAllStaged = async () => {
    const pending = stagedFiles.filter((f) => f.status === 'queued' || f.status === 'error');
    if (pending.length === 0) return;

    if (activeRole === 'reviewer') {
      setBannerError(
        'Access control restriction: Reviewer role is read-only. Switch to Analyst or Admin in Settings to upload MSME documents.'
      );
      return;
    }

    if (!authorizedBySubmitter) {
      setBannerError(
        'Please confirm authorization to submit these business documents for financial evidence verification.'
      );
      return;
    }

    setBannerError(null);
    setBannerSuccess(null);
    setBatchProcessing(true);

    let successCount = 0;
    let failCount = 0;

    for (const item of pending) {
      setStagedFiles((prev) =>
        prev.map((s) =>
          s.localId === item.localId
            ? {
                ...s,
                status: 'extracting',
                extractStageLabel:
                  'Pass 1: Reading Pages & Billing Headers → Pass 2: Extracting Structured Entries & Building Graph Branch',
                errorMessage: undefined,
              }
            : s
        )
      );

      // Update label to Pass 2 after initial upload/Pass 1 window so analyst sees live two-pass progression
      const pass2Timer = window.setTimeout(() => {
        setStagedFiles((prev) =>
          prev.map((s) =>
            s.localId === item.localId && s.status === 'extracting'
              ? {
                  ...s,
                  extractStageLabel:
                    'Pass 2: Extracting structured ledger/invoice rows & building exact billing-name graph branch...',
                }
              : s
          )
        );
      }, 3200);

      try {
        const uploadedDoc = await uploadSingleFileToApi({
          file: item.file,
          category: item.category,
          subcategory: item.subcategory,
          autoClassify: useAutoSuggest && !item.classificationOverridden,
          previewUrl: item.previewUrl,
          onStageChange: (stageLabel) => {
            setStagedFiles((prev) =>
              prev.map((s) =>
                s.localId === item.localId && s.status === 'extracting'
                  ? { ...s, extractStageLabel: stageLabel }
                  : s
              )
            );
          },
        });
        window.clearTimeout(pass2Timer);

        await addUploadedDocument(uploadedDoc);
        successCount += 1;

        const detectedBilling =
          uploadedDoc.ocrReport?.issuerBusinessName ||
          uploadedDoc.ocrReport?.billedToName ||
          uploadedDoc.structuredExtraction?.issuerBusinessName ||
          uploadedDoc.structuredExtraction?.businessName ||
          undefined;
        const pagesCount = uploadedDoc.ocrReport?.totalPages || uploadedDoc.pageCount || 1;

        setStagedFiles((prev) =>
          prev.map((s) =>
            s.localId === item.localId
              ? {
                  ...s,
                  category: uploadedDoc.category,
                  subcategory: uploadedDoc.subcategory,
                  suggestedCategory: uploadedDoc.suggestedCategory || uploadedDoc.category,
                  suggestedSubcategory: uploadedDoc.suggestedSubcategory || uploadedDoc.subcategory,
                  status: 'completed',
                  extractStageLabel: undefined,
                  resultDocId: uploadedDoc.id,
                  billingEntityDetected: detectedBilling,
                  pagesRead: pagesCount,
                  resultSummary: `${uploadedDoc.subcategory} · ${pagesCount} page${pagesCount === 1 ? '' : 's'} read${
                    detectedBilling ? ` · Billing: ${detectedBilling}` : ''
                  } · ${uploadedDoc.records.length} record(s) branched into graph${
                    uploadedDoc.isDuplicate ? ' · Duplicate SHA-256 flagged' : ''
                  }`,
                }
              : s
          )
        );
      } catch (err: any) {
        window.clearTimeout(pass2Timer);
        failCount += 1;
        setStagedFiles((prev) =>
          prev.map((s) =>
            s.localId === item.localId
              ? {
                  ...s,
                  status: 'error',
                  extractStageLabel: undefined,
                  errorMessage: err instanceof Error ? err.message : 'Document extraction failed.',
                  isCorruptedOrUnreadable: Boolean(err?.isCorruptedOrUnreadable),
                }
              : s
          )
        );
      }
    }

    setBatchProcessing(false);
    if (successCount > 0) {
      setBannerSuccess(
        `Processed ${successCount} document${successCount === 1 ? '' : 's'} into "${activeWorkspace.name}" and rebuilt the Evidence Graph.${
          failCount > 0 ? ` ${failCount} file(s) failed validation or extraction — see details below.` : ''
        }`
      );
    } else if (failCount > 0) {
      setBannerError(
        `${failCount} file(s) could not be extracted. Review the error messages in the upload queue below.`
      );
    }
  };

  const handleSaveInlineClassification = async (docId: string) => {
    setSavingEditDocId(docId);
    setTableActionError(null);
    try {
      await updateDocumentClassification(docId, editCategory, editSubcategory);
      setEditingDocId(null);
    } catch (err) {
      setTableActionError(
        err instanceof Error ? err.message : 'Unable to update document classification.'
      );
    } finally {
      setSavingEditDocId(null);
    }
  };

  const handleTriggerReplace = (doc: EvidenceDocumentItem) => {
    setTableActionError(null);
    setReplaceTargetDoc(doc);
    replaceInputRef.current?.click();
  };

  const handleReplaceFileSelected = async (file: File | null) => {
    if (!file || !replaceTargetDoc) {
      setReplaceTargetDoc(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const extOk = ALLOWED_MSME_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!extOk || file.size === 0 || file.size > MAX_FILE_BYTES) {
      setTableActionError(
        !extOk
          ? `Replacement "${file.name}" rejected: only PDF, JPG, JPEG, and PNG files are allowed.`
          : file.size === 0
            ? `Replacement "${file.name}" is empty (0 bytes) or corrupted.`
            : `Replacement "${file.name}" exceeds 20 MB limit.`
      );
      setReplaceTargetDoc(null);
      return;
    }

    const target = replaceTargetDoc;
    setReplacingDocId(target.id);
    setTableActionError(null);
    try {
      const previewUrl = URL.createObjectURL(file);
      const replacedDoc = await uploadSingleFileToApi({
        file,
        category: target.category,
        subcategory: target.subcategory,
        replaceDocumentId: target.id,
        previewUrl,
      });
      await replaceWorkspaceDocument(target.id, replacedDoc);
      setBannerSuccess(
        `Replaced ${target.id} with "${file.name}" and dynamically updated the Evidence Graph.`
      );
    } catch (err) {
      setTableActionError(
        err instanceof Error ? err.message : 'Document replacement failed.'
      );
    } finally {
      setReplacingDocId(null);
      setReplaceTargetDoc(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleConfirmDelete = async (docId: string) => {
    setDeletingDocId(docId);
    setTableActionError(null);
    try {
      await deleteWorkspaceDocument(docId, 'Authorized removal from MSME Document Upload');
      setConfirmDeleteDocId(null);
    } catch (err) {
      setTableActionError(err instanceof Error ? err.message : 'Unable to remove document.');
    } finally {
      setDeletingDocId(null);
    }
  };

  // Filtered, sorted, paginated table
  const filteredQueue = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = documents.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && d.verificationStatus !== statusFilter) return false;
      if (q) {
        return (
          d.fileName.toLowerCase().includes(q) ||
          d.id.toLowerCase().includes(q) ||
          d.subcategory.toLowerCase().includes(q) ||
          getCategoryLabel(d.category).toLowerCase().includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'fileName') cmp = a.fileName.localeCompare(b.fileName);
      else if (sortField === 'fileSize') cmp = a.fileSize - b.fileSize;
      else cmp = a.uploadDate.localeCompare(b.uploadDate);
      return sortAsc ? cmp : -cmp;
    });
  }, [documents, tableSearch, categoryFilter, statusFilter, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredQueue.length / pageSize));
  const paginatedDocs = filteredQueue.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc((v) => !v);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const pendingStagedCount = stagedFiles.filter(
    (s) => s.status === 'queued' || s.status === 'error'
  ).length;

  return (
    <div className="p-5 max-w-[1440px] mx-auto space-y-5">
      {/* Hidden input for per-row authorized document replacement */}
      <input
        ref={replaceInputRef}
        type="file"
        accept={ALLOWED_MSME_EXTENSIONS.join(',')}
        onChange={(e) => handleReplaceFileSelected(e.target.files?.[0] || null)}
        className="hidden"
      />

      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#17231E]">
            Financial Evidence Document Upload
          </h2>
          <p className="text-sm text-[#64746B] mt-0.5">
            Upload financial statements, bank ledgers, tax filings, and transaction documents for{' '}
            <strong className="text-[#17231E]">{activeWorkspace.name}</strong> to run two-pass OCR
            extraction and build the Evidence &amp; Transaction Knowledge Graphs.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#104B32] bg-[#F0F5F1] border border-[#DCE7DF] rounded-lg px-3 py-2">
          <ShieldCheck className="w-4 h-4 text-[#176B45] shrink-0" />
          <span>
            Authorized financial documents only (PDF, JPG, JPEG, PNG). Auto-classification &amp; PII
            minimisation active.
          </span>
        </div>
      </div>

      {/* Workspace Mode Notice when in Demo Pack */}
      {activeWorkspace.isDemo && (
        <div className="px-4 py-3 rounded-xl bg-[#F7FAF8] border border-[#DCE7DF] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#42524A] leading-relaxed">
            <strong className="text-[#17231E]">Demo Pack Active:</strong> This workspace is
            pre-loaded with {documents.length} sample Kaveri Textiles MSME documents. Uploads here
            merge directly into this graph — or switch to a clean application to build an evidence
            graph 100% from only your own submitted files.
          </div>
          <button
            type="button"
            onClick={() => setActiveWorkspaceId('new_msme_application')}
            className="px-3 py-1.5 rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Switch to New MSME Application (0 docs)
          </button>
        </div>
      )}

      {/* Role restriction notice for Reviewer role */}
      {activeRole === 'reviewer' && (
        <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#DC4545]/30 flex items-center gap-2 text-xs text-[#DC4545]">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Current workspace role is <strong>Reviewer (read-only)</strong>. Document upload,
            reclassification, replacement, and removal require Analyst or Admin permissions.
          </span>
        </div>
      )}

      {/* Six MSME Lending Categories + Multi-File Dropzone */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 5 cols: Six MSME Lending Document Categories (A–F) */}
        <div className="lg:col-span-5 bg-white border border-[#DCE7DF] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#17231E]">
              1. MSME Lending Document Categories (A–F)
            </div>
            <span className="text-[11px] text-[#64746B]">Optional · Lender-dependent</span>
          </div>

          <div className="space-y-2">
            {MSME_DOCUMENT_CATEGORIES.map((cat) => {
              const isActive = selectedCategory === cat.category;
              const uploadedCount = docCountByCategory[cat.category] || 0;
              return (
                <div
                  key={cat.category}
                  className={`rounded-lg border p-3 transition-colors ${
                    isActive
                      ? 'border-[#176B45] bg-[#F0F5F1]'
                      : 'border-[#DCE7DF] bg-white hover:bg-[#F7FAF8]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.category);
                      setSelectedSubcategory(cat.subcategories[0]);
                    }}
                    className="w-full text-left flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[11px] font-bold text-[#176B45]">
                          {cat.sectionCode}.
                        </span>
                        <span className="text-[13px] font-semibold text-[#17231E]">
                          {cat.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64746B] mt-0.5 leading-snug">
                        {cat.description}
                      </p>
                    </div>
                    <span className="font-mono-num text-[11px] font-semibold text-[#104B32] shrink-0">
                      {uploadedCount} uploaded
                    </span>
                  </button>

                  {isActive && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 pt-2.5 border-t border-[#DCE7DF]">
                      {cat.subcategories.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => setSelectedSubcategory(sub)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                            selectedSubcategory === sub
                              ? 'bg-[#176B45] text-white'
                              : 'bg-white border border-[#DCE7DF] text-[#17231E] hover:border-[#176B45]'
                          }`}
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right 7 cols: Multi-File Upload, Staging Queue & Authorization */}
        <div className="lg:col-span-7 bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#17231E]">
              2. Upload Files · Default:{' '}
              <span className="text-[#176B45]">
                {activeCategoryDef.sectionCode}. {activeCategoryDef.shortTitle} · {selectedSubcategory}
              </span>
            </div>
            <span className="text-[11px] text-[#64746B] font-mono-num">
              PDF · JPG · JPEG · PNG (Max 20 MB each)
            </span>
          </div>

          {/* Multi-file Drag-and-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) {
                stageIncomingFiles(e.dataTransfer.files);
              }
            }}
            className={`border-2 border-dashed rounded-xl p-7 text-center transition-colors ${
              dragActive
                ? 'border-[#176B45] bg-[#DDEFE3]/40'
                : 'border-[#DCE7DF] bg-[#F7FAF8] hover:border-[#176B45]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ALLOWED_MSME_EXTENSIONS.join(',')}
              onChange={(e) => {
                if (e.target.files?.length) {
                  stageIncomingFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <UploadCloud className="w-9 h-9 text-[#176B45] mx-auto mb-2" />
            <div className="text-sm font-semibold text-[#17231E]">
              Drag and drop one or multiple MSME lending documents
            </div>
            <p className="text-xs text-[#64746B] mt-1 max-w-lg mx-auto">
              Upload Balance Sheets, P&amp;L, Bank Statements (6–12 months), GSTR-1/3B, ITR, Sales
              &amp; Purchase Invoices, Udyam/PAN/Incorporation docs, or Commercial Credit Bureau
              Reports.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-lg bg-white border border-[#DCE7DF] hover:border-[#176B45] text-xs font-semibold text-[#17231E] transition-colors"
              >
                Select PDF / JPG / PNG files
              </button>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#64746B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAutoSuggest}
                  onChange={(e) => setUseAutoSuggest(e.target.checked)}
                  className="accent-[#176B45]"
                />
                <Sparkles className="w-3.5 h-3.5 text-[#176B45]" />
                <span>Auto-suggest category from file name</span>
              </label>
            </div>
          </div>

          {/* Validation / Success Banners */}
          {bannerError && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#DC4545]/30 flex items-start gap-2 text-xs text-[#DC4545]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{bannerError}</span>
            </div>
          )}

          {bannerSuccess && (
            <div className="p-3 rounded-lg bg-[#DDEFE3]/60 border border-[#248451]/30 flex flex-wrap items-center justify-between gap-2 text-xs text-[#104B32]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#248451] shrink-0" />
                <span>{bannerSuccess}</span>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('evidence-network')}
                className="font-semibold underline text-[#176B45] hover:text-[#104B32]"
              >
                Inspect Updated Evidence Graph →
              </button>
            </div>
          )}

          {/* Staged Multi-File Queue with Category Override & Duplicate Detection */}
          {stagedFiles.length > 0 && (
            <div className="border border-[#DCE7DF] rounded-xl overflow-hidden bg-[#FAFDFB]">
              <div className="px-4 py-2.5 border-b border-[#DCE7DF] bg-[#F0F5F1] flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#104B32]">
                  Staged Files ({stagedFiles.length}) — Review or Correct Classification Before
                  Extraction
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={batchProcessing}
                    onClick={() => setStagedFiles([])}
                    className="text-[11px] font-medium text-[#64746B] hover:text-[#DC4545]"
                  >
                    Clear Queue
                  </button>
                  <button
                    type="button"
                    disabled={
                      batchProcessing ||
                      pendingStagedCount === 0 ||
                      !authorizedBySubmitter ||
                      activeRole === 'reviewer'
                    }
                    onClick={handleUploadAllStaged}
                    className="px-3.5 py-1.5 rounded-lg bg-[#176B45] hover:bg-[#104B32] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                  >
                    {batchProcessing
                      ? 'Extracting Documents...'
                      : `Upload & Extract ${pendingStagedCount} File${pendingStagedCount === 1 ? '' : 's'}`}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#DCE7DF] max-h-[380px] overflow-y-auto">
                {stagedFiles.map((item) => {
                  const catDef = MSME_CATEGORY_BY_ID[item.category];
                  return (
                    <div key={item.localId} className="p-3.5 bg-white space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#F0F5F1] border border-[#DCE7DF] text-[#176B45] flex items-center justify-center shrink-0">
                            {item.file.type.startsWith('image/') ? (
                              <ImageIcon className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#17231E] truncate">
                              {item.file.name}
                            </div>
                            <div className="text-[11px] text-[#64746B] font-mono-num flex flex-wrap items-center gap-2 mt-0.5">
                              <span>{(item.file.size / 1024).toFixed(1)} KB</span>
                              {item.sha256Short && <span>· SHA {item.sha256Short}</span>}
                              <span>
                                · Suggested: {getCategoryShortLabel(item.suggestedCategory)} (
                                {item.classificationConfidence}%)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[11px] font-semibold ${
                              item.status === 'completed'
                                ? 'text-[#248451]'
                                : item.status === 'error'
                                  ? 'text-[#DC4545]'
                                  : item.status === 'extracting' || item.status === 'uploading'
                                    ? 'text-[#176B45]'
                                    : 'text-[#64746B]'
                            }`}
                          >
                            {item.status === 'queued'
                              ? 'Ready'
                              : item.status === 'extracting'
                                ? 'Extracting...'
                                : item.status === 'completed'
                                  ? 'Extracted'
                                  : item.status === 'error'
                                    ? 'Failed'
                                    : 'Uploading...'}
                          </span>
                          <button
                            type="button"
                            disabled={batchProcessing && item.status === 'extracting'}
                            onClick={() => removeStagedItem(item.localId)}
                            className="p-1 text-[#64746B] hover:text-[#DC4545] rounded"
                            title="Remove from staging queue"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Editable Category & Subcategory Override */}
                      {item.status !== 'completed' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-10">
                          <div>
                            <label className="block text-[10px] font-medium text-[#64746B] mb-0.5">
                              Document Category
                            </label>
                            <select
                              value={item.category}
                              disabled={batchProcessing}
                              onChange={(e) =>
                                updateStagedItemClassification(
                                  item.localId,
                                  e.target.value as DocumentCategory
                                )
                              }
                              className="w-full h-8 px-2 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg text-[#17231E]"
                            >
                              {MSME_DOCUMENT_CATEGORIES.map((c) => (
                                <option key={c.category} value={c.category}>
                                  {c.sectionCode}. {c.title}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-medium text-[#64746B] mb-0.5">
                              Document Type / Subcategory
                            </label>
                            <select
                              value={item.subcategory}
                              disabled={batchProcessing}
                              onChange={(e) =>
                                updateStagedItemClassification(
                                  item.localId,
                                  item.category,
                                  e.target.value
                                )
                              }
                              className="w-full h-8 px-2 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg text-[#17231E]"
                            >
                              {catDef.subcategories.map((sub) => (
                                <option key={sub} value={sub}>
                                  {sub}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {/* Duplicate Detection Warning */}
                      {item.duplicateOfFileName && (
                        <div className="ml-10 px-2.5 py-1.5 rounded-md bg-[#FFF8EB] border border-[#D99124]/40 text-[11px] text-[#9A6312] flex items-center gap-1.5">
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Duplicate file detected (matches SHA-256 of{' '}
                            <strong>{item.duplicateOfFileName}</strong> in {item.duplicateOfDocId}).
                            You may remove it or proceed if intentional.
                          </span>
                        </div>
                      )}

                      {/* Extraction / Corrupted File Failure Message */}
                      {item.errorMessage && (
                        <div className="ml-10 px-2.5 py-1.5 rounded-md bg-[#FEF2F2] border border-[#DC4545]/30 text-[11px] text-[#DC4545] flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            {item.isCorruptedOrUnreadable ? 'Unreadable / Corrupted File: ' : ''}
                            {item.errorMessage}
                          </span>
                        </div>
                      )}

                      {/* Live Two-Pass Extraction Progress */}
                      {item.status === 'extracting' && item.extractStageLabel && (
                        <div className="ml-10 px-2.5 py-2 rounded-md bg-[#F0F5F1] border border-[#176B45]/25 text-[11px] text-[#104B32] flex items-center gap-2">
                          <RefreshCw className="w-3.5 h-3.5 text-[#176B45] animate-spin shrink-0" />
                          <span>{item.extractStageLabel}</span>
                        </div>
                      )}

                      {/* Extraction Completed Summary */}
                      {item.status === 'completed' && item.resultSummary && (
                        <div className="ml-10 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#F0F5F1] border border-[#DCE7DF] text-[11px] text-[#104B32]">
                          <span>{item.resultSummary}</span>
                          {item.resultDocId && (
                            <button
                              type="button"
                              onClick={() => openDocumentInVerification(item.resultDocId!)}
                              className="font-semibold underline text-[#176B45]"
                            >
                              Inspect Full OCR Report
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Privacy, Processing Purpose & Submitter Authorization Controls */}
          <div className="border border-[#DCE7DF] rounded-xl p-4 bg-[#FAFDFB] space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[#104B32] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#176B45]" />
                <span>3. Authorization, Privacy &amp; Retention Policy</span>
              </div>
              <span className="text-[11px] font-mono-num text-[#64746B]">
                PII Redaction: {retentionPolicy.autoRedactPersonalIdentifiers ? 'ON' : 'OFF'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#17231E] mb-1">
                  Declared Lending Processing Purpose
                </label>
                <select
                  value={processingPurpose}
                  onChange={(e) => setProcessingPurpose(e.target.value)}
                  className="w-full h-8 px-2.5 text-xs bg-white border border-[#DCE7DF] rounded-lg text-[#17231E]"
                >
                  {PROCESSING_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#17231E] mb-1">
                  Retention Window
                </label>
                <select
                  value={retentionDaysOverride}
                  onChange={(e) => setRetentionDaysOverride(Number(e.target.value))}
                  className="w-full h-8 px-2.5 text-xs bg-white border border-[#DCE7DF] rounded-lg text-[#17231E] font-mono-num"
                >
                  <option value={90}>90 days</option>
                  <option value={180}>180 days</option>
                  <option value={365}>365 days (Default)</option>
                  <option value={730}>730 days (2 years)</option>
                  <option value={1825}>1825 days (5 years)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorizedBySubmitter}
                  onChange={(e) => setAuthorizedBySubmitter(e.target.checked)}
                  className="mt-0.5 accent-[#176B45]"
                />
                <span className="text-[#17231E] leading-snug">
                  <strong>Authorized Submission:</strong> These documents were lawfully obtained
                  from the borrower or authorized bureau/tax channels for MSME credit evaluation.
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={containsThirdPartyPii}
                  onChange={(e) => setContainsThirdPartyPii(e.target.checked)}
                  className="mt-0.5 accent-[#176B45]"
                />
                <span className="text-[#64746B] leading-snug">
                  Mask non-essential personal identifiers (personal phones, personal emails,
                  Aadhaar, residential addresses) before extraction and graph construction.
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Uploaded Documents Registry Table */}
      <section className="bg-white border border-[#DCE7DF] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#DCE7DF] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-[#17231E]">
              Workspace Document Pack ({filteredQueue.length})
            </h3>
            <p className="text-xs text-[#64746B] mt-0.5">
              {activeWorkspace.isDemo
                ? 'MSME lending demonstration pack for Kaveri Textiles Pvt Ltd plus any uploaded files. Reclassify, replace, or remove documents to dynamically update the Evidence Graph.'
                : `Active documents for ${activeWorkspace.name}. Every entity in the Evidence Graph is derived strictly from this pack.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64746B] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => {
                  setTableSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search file, category or ID..."
                className="h-8 pl-8 pr-3 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg focus:outline-none focus:border-[#176B45]"
              />
            </div>

            <select
              aria-label="Filter by MSME category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg"
            >
              <option value="all">All 6 MSME categories</option>
              {MSME_DOCUMENT_CATEGORIES.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.sectionCode}. {c.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by verification status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2.5 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg"
            >
              <option value="all">All verification states</option>
              <option value="Complete">Complete</option>
              <option value="Extracted">Extracted</option>
              <option value="Inconsistent">Inconsistent</option>
              <option value="Missing Information">Missing Information</option>
              <option value="Requires Manual Review">Requires Manual Review</option>
              <option value="Unreadable">Unreadable</option>
            </select>
          </div>
        </div>

        {tableActionError && (
          <div className="mx-4 my-2.5 p-2.5 rounded-lg bg-[#FEF2F2] border border-[#DC4545]/30 text-xs text-[#DC4545] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{tableActionError}</span>
          </div>
        )}

        {filteredQueue.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-[#64746B] mx-auto" />
            <div className="text-sm font-semibold text-[#17231E]">
              {documents.length === 0
                ? 'No MSME documents uploaded yet in this workspace'
                : 'No documents match your active filter'}
            </div>
            <p className="text-xs text-[#64746B] max-w-md mx-auto">
              {documents.length === 0
                ? 'Upload Financial Statements, Bank Statements, GST/ITR returns, Invoices, Registration certificates, or Commercial Credit Bureau reports above to construct the Evidence Graph.'
                : 'Clear the search or category filter to view all uploaded documents.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7FAF8] border-b border-[#DCE7DF] text-[#64746B]">
                    <th className="py-2.5 px-4 font-semibold">
                      <button
                        type="button"
                        onClick={() => toggleSort('fileName')}
                        className="inline-flex items-center gap-1 hover:text-[#17231E]"
                      >
                        Document Name <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">MSME Category &amp; Type</th>
                    <th className="py-2.5 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => toggleSort('uploadDate')}
                        className="inline-flex items-center gap-1 hover:text-[#17231E]"
                      >
                        Uploaded <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('fileSize')}
                        className="inline-flex items-center gap-1 hover:text-[#17231E]"
                      >
                        Size <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Upload</th>
                    <th className="py-2.5 px-3 font-semibold">Processing</th>
                    <th className="py-2.5 px-3 font-semibold">Verification</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE7DF]">
                  {paginatedDocs.map((doc) => {
                    const sourceUrl = doc.originalFileUrl || doc.previewDataUrl;
                    const hasThumb = isImagePreviewUrl(sourceUrl, doc.mimeType);
                    const isPdf = !hasThumb && isPdfPreviewUrl(sourceUrl, doc.mimeType);
                    const isEditing = editingDocId === doc.id;
                    const editCatDef = MSME_CATEGORY_BY_ID[editCategory];

                    return (
                      <tr key={doc.id} className="hover:bg-[#F7FAF8] transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setPreviewModalDoc(doc)}
                              title={`Preview original file: ${doc.fileName}`}
                              className="w-9 h-11 rounded border border-[#DCE7DF] hover:border-[#176B45] bg-[#FAFDFB] overflow-hidden shrink-0 flex items-center justify-center transition-colors group"
                            >
                              {hasThumb && sourceUrl ? (
                                <img
                                  src={sourceUrl}
                                  alt={`Thumbnail of ${doc.fileName}`}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                              ) : isPdf ? (
                                <FileText className="w-4 h-4 text-[#DC4545]" />
                              ) : (
                                <FileText className="w-4 h-4 text-[#176B45]" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="font-medium text-[#17231E] truncate max-w-[260px]">
                                {doc.fileName}
                              </div>
                              <div className="text-[11px] font-mono-num text-[#64746B] flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span>{doc.id}</span>
                                <span>· {doc.records.length} rec</span>
                                {doc.reportingPeriod && <span>· {doc.reportingPeriod}</span>}
                                {doc.isDuplicate && (
                                  <span className="text-[#D99124] font-semibold">
                                    · Duplicate
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          {isEditing ? (
                            <div className="space-y-1.5 min-w-[210px]">
                              <select
                                value={editCategory}
                                onChange={(e) => {
                                  const nextCat = e.target.value as DocumentCategory;
                                  setEditCategory(nextCat);
                                  setEditSubcategory(
                                    MSME_CATEGORY_BY_ID[nextCat].subcategories[0]
                                  );
                                }}
                                className="w-full h-7 px-2 text-[11px] bg-white border border-[#176B45] rounded"
                              >
                                {MSME_DOCUMENT_CATEGORIES.map((c) => (
                                  <option key={c.category} value={c.category}>
                                    {c.sectionCode}. {c.title}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={editSubcategory}
                                onChange={(e) => setEditSubcategory(e.target.value)}
                                className="w-full h-7 px-2 text-[11px] bg-white border border-[#DCE7DF] rounded"
                              >
                                {editCatDef.subcategories.map((sub) => (
                                  <option key={sub} value={sub}>
                                    {sub}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingEditDocId === doc.id}
                                  onClick={() => handleSaveInlineClassification(doc.id)}
                                  className="px-2 py-0.5 rounded bg-[#176B45] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{savingEditDocId === doc.id ? 'Saving...' : 'Save'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingDocId(null)}
                                  className="px-2 py-0.5 text-[11px] text-[#64746B] hover:text-[#17231E]"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-medium text-[#17231E]">
                                  {getCategoryLabel(doc.category)}
                                </div>
                                <div className="text-[11px] text-[#64746B]">
                                  {doc.subcategory}
                                  {doc.classificationOverridden && (
                                    <span className="ml-1 text-[#176B45]">(Corrected)</span>
                                  )}
                                </div>
                              </div>
                              {activeRole !== 'reviewer' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDocId(doc.id);
                                    setEditCategory(doc.category);
                                    setEditSubcategory(doc.subcategory);
                                  }}
                                  title="Correct document category or type"
                                  className="p-1 text-[#64746B] hover:text-[#176B45] rounded"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 font-mono-num text-[#64746B] whitespace-nowrap">
                          {new Date(doc.uploadDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>

                        <td className="py-3 px-3 font-mono-num text-right text-[#64746B] whitespace-nowrap">
                          {(doc.fileSize / 1024).toFixed(0)} KB
                        </td>

                        <td className="py-3 px-3 capitalize font-medium text-[#248451]">
                          {doc.uploadStatus}
                        </td>

                        <td className="py-3 px-3 capitalize">
                          <span
                            className={`font-medium ${
                              doc.ocrStatus === 'completed'
                                ? 'text-[#248451]'
                                : doc.ocrStatus === 'partial'
                                  ? 'text-[#D99124]'
                                  : 'text-[#DC4545]'
                            }`}
                          >
                            {doc.ocrStatus}
                          </span>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              doc.verificationStatus === 'Complete'
                                ? 'text-[#248451]'
                                : doc.verificationStatus === 'Inconsistent' ||
                                    doc.verificationStatus === 'Unreadable'
                                  ? 'text-[#DC4545]'
                                  : 'text-[#D99124]'
                            }`}
                          >
                            {doc.verificationStatus}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewModalDoc(doc)}
                              className="px-2 py-1 rounded-md border border-[#DCE7DF] bg-white hover:border-[#176B45] text-[11px] font-medium text-[#17231E] inline-flex items-center gap-1"
                              title="View original document proof"
                            >
                              <Maximize2 className="w-3 h-3 text-[#176B45]" />
                              <span>Proof</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openDocumentInVerification(doc.id)}
                              className="px-2 py-1 rounded-md border border-[#DCE7DF] bg-white hover:border-[#176B45] text-[11px] font-medium text-[#17231E] inline-flex items-center gap-1"
                              title="Inspect extracted fields & provenance"
                            >
                              <Eye className="w-3 h-3 text-[#176B45]" />
                              <span>Verify</span>
                            </button>

                            {activeRole !== 'reviewer' && (
                              <button
                                type="button"
                                disabled={replacingDocId === doc.id}
                                onClick={() => handleTriggerReplace(doc)}
                                className="px-2 py-1 rounded-md border border-[#DCE7DF] bg-white hover:border-[#176B45] disabled:opacity-50 text-[11px] font-medium text-[#17231E] inline-flex items-center gap-1"
                                title="Replace document with a newer or corrected file"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 text-[#176B45] ${
                                    replacingDocId === doc.id ? 'animate-spin' : ''
                                  }`}
                                />
                                <span>{replacingDocId === doc.id ? '...' : 'Replace'}</span>
                              </button>
                            )}

                            {confirmDeleteDocId === doc.id ? (
                              <span className="inline-flex items-center gap-1 ml-1">
                                <button
                                  type="button"
                                  disabled={deletingDocId === doc.id}
                                  onClick={() => handleConfirmDelete(doc.id)}
                                  className="px-2 py-1 rounded-md bg-[#DC4545] text-white text-[11px] font-semibold"
                                >
                                  {deletingDocId === doc.id ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDocId(null)}
                                  className="px-1.5 py-1 text-[11px] text-[#64746B]"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={activeRole === 'reviewer'}
                                onClick={() => setConfirmDeleteDocId(doc.id)}
                                title={
                                  activeRole === 'reviewer'
                                    ? 'Reviewer role cannot remove documents'
                                    : 'Remove document & rebuild evidence graph'
                                }
                                className="p-1.5 rounded-md border border-[#DCE7DF] bg-white hover:border-[#DC4545] hover:text-[#DC4545] disabled:opacity-40 text-[#64746B]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-[#DCE7DF] bg-[#FAFDFB] flex items-center justify-between text-xs text-[#64746B]">
                <span className="font-mono-num">
                  Page {page} of {totalPages} ({filteredQueue.length} document
                  {filteredQueue.length === 1 ? '' : 's'})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded border border-[#DCE7DF] bg-white disabled:opacity-40 hover:border-[#176B45]"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded border border-[#DCE7DF] bg-white disabled:opacity-40 hover:border-[#176B45]"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Original Document Proof Modal */}
      {previewModalDoc && (
        <OriginalDocumentModal
          document={previewModalDoc}
          onClose={() => setPreviewModalDoc(null)}
        />
      )}
    </div>
  );
}
