import { KAVERI_DOCUMENTS } from '../../src/data/kaveriDemoData';
import { DocumentCategory, EvidenceDocumentItem } from '../../src/types/evidenceos';
import {
  buildEvidenceGraphFromDocuments,
  BuiltEvidenceGraphResult,
} from '../../src/utils/evidenceGraphBuilder';
import { normalizeDocumentCategory } from '../../src/data/msmeDocumentTaxonomy';

interface WorkspaceDocumentBucket {
  businessId: string;
  businessName: string;
  documents: EvidenceDocumentItem[];
  graph: BuiltEvidenceGraphResult;
  updatedAt: string;
}

const workspaceBuckets = new Map<string, WorkspaceDocumentBucket>();

function resolveFallbackBusinessName(businessId: string): string {
  if (businessId === 'kaveri_textiles') return 'Kaveri Textiles';
  if (businessId === 'new_msme_application') return 'MSME Loan Applicant';
  return businessId
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getOrCreateBucket(scopeKey: string, businessId: string): WorkspaceDocumentBucket {
  const existing = workspaceBuckets.get(scopeKey);
  if (existing) return existing;

  const seedDocs: EvidenceDocumentItem[] =
    businessId === 'kaveri_textiles'
      ? KAVERI_DOCUMENTS.map((d) => ({ ...d, records: [...d.records] }))
      : [];

  const businessName = resolveFallbackBusinessName(businessId);
  const graph = buildEvidenceGraphFromDocuments(seedDocs, {
    fallbackBusinessName: businessName,
    fallbackBusinessId: businessId,
  });

  const bucket: WorkspaceDocumentBucket = {
    businessId,
    businessName,
    documents: seedDocs,
    graph,
    updatedAt: new Date().toISOString(),
  };
  workspaceBuckets.set(scopeKey, bucket);
  return bucket;
}

function rebuildBucketGraph(bucket: WorkspaceDocumentBucket): BuiltEvidenceGraphResult {
  bucket.graph = buildEvidenceGraphFromDocuments(bucket.documents, {
    fallbackBusinessName: bucket.businessName,
    fallbackBusinessId: bucket.businessId,
  });
  bucket.updatedAt = new Date().toISOString();
  return bucket.graph;
}

export function getWorkspaceDocuments(scopeKey: string, businessId: string): EvidenceDocumentItem[] {
  return getOrCreateBucket(scopeKey, businessId).documents;
}

export function getWorkspaceGraph(scopeKey: string, businessId: string): BuiltEvidenceGraphResult {
  return getOrCreateBucket(scopeKey, businessId).graph;
}

export function findDuplicateByHash(
  scopeKey: string,
  businessId: string,
  sha256Short: string,
  excludeDocumentId?: string
): EvidenceDocumentItem | undefined {
  const docs = getOrCreateBucket(scopeKey, businessId).documents;
  return docs.find(
    (d) =>
      d.sha256Short === sha256Short &&
      d.id !== excludeDocumentId &&
      d.uploadStatus === 'uploaded'
  );
}

export function addWorkspaceDocument(
  scopeKey: string,
  businessId: string,
  doc: EvidenceDocumentItem
): { document: EvidenceDocumentItem; graph: BuiltEvidenceGraphResult } {
  const bucket = getOrCreateBucket(scopeKey, businessId);
  bucket.documents = [doc, ...bucket.documents.filter((d) => d.id !== doc.id)];
  const graph = rebuildBucketGraph(bucket);
  return { document: doc, graph };
}

export function updateWorkspaceDocumentClassification(
  scopeKey: string,
  businessId: string,
  documentId: string,
  category: DocumentCategory | string,
  subcategory?: string
): { document: EvidenceDocumentItem; graph: BuiltEvidenceGraphResult } | null {
  const bucket = getOrCreateBucket(scopeKey, businessId);
  const idx = bucket.documents.findIndex((d) => d.id === documentId);
  if (idx === -1) return null;

  const normalizedCat = normalizeDocumentCategory(category);
  const current = bucket.documents[idx];
  const updated: EvidenceDocumentItem = {
    ...current,
    category: normalizedCat,
    subcategory: subcategory?.trim() || current.subcategory,
    classificationOverridden: true,
  };
  bucket.documents = [
    ...bucket.documents.slice(0, idx),
    updated,
    ...bucket.documents.slice(idx + 1),
  ];
  const graph = rebuildBucketGraph(bucket);
  return { document: updated, graph };
}

export function replaceWorkspaceDocument(
  scopeKey: string,
  businessId: string,
  targetDocumentId: string,
  replacement: EvidenceDocumentItem
): { document: EvidenceDocumentItem; graph: BuiltEvidenceGraphResult } | null {
  const bucket = getOrCreateBucket(scopeKey, businessId);
  const idx = bucket.documents.findIndex((d) => d.id === targetDocumentId);
  if (idx === -1) return null;

  const updated: EvidenceDocumentItem = {
    ...replacement,
    id: targetDocumentId,
    businessId,
  };
  bucket.documents = [
    ...bucket.documents.slice(0, idx),
    updated,
    ...bucket.documents.slice(idx + 1),
  ];
  const graph = rebuildBucketGraph(bucket);
  return { document: updated, graph };
}

const rawDocumentBufferCache = new Map<
  string,
  { buffer: Buffer; mimeType: string; fileName: string; storedAt: number }
>();
const MAX_CACHED_RAW_BUFFERS = 24;

function rawBufferKey(scopeKey: string, businessId: string, documentId: string): string {
  return `${scopeKey}::${businessId}::${documentId}`;
}

export function saveRawDocumentBuffer(
  scopeKey: string,
  businessId: string,
  documentId: string,
  buffer: Buffer,
  mimeType: string,
  fileName: string
): void {
  const key = rawBufferKey(scopeKey, businessId, documentId);
  rawDocumentBufferCache.delete(key);
  rawDocumentBufferCache.set(key, {
    buffer,
    mimeType,
    fileName,
    storedAt: Date.now(),
  });
  while (rawDocumentBufferCache.size > MAX_CACHED_RAW_BUFFERS) {
    const oldestKey = rawDocumentBufferCache.keys().next().value;
    if (!oldestKey) break;
    rawDocumentBufferCache.delete(oldestKey);
  }
}

export function getRawDocumentBuffer(
  scopeKey: string,
  businessId: string,
  documentId: string
): { buffer: Buffer; mimeType: string; fileName: string } | undefined {
  return rawDocumentBufferCache.get(rawBufferKey(scopeKey, businessId, documentId));
}

export function removeWorkspaceDocument(
  scopeKey: string,
  businessId: string,
  documentId: string
): { removed: boolean; graph: BuiltEvidenceGraphResult } {
  const bucket = getOrCreateBucket(scopeKey, businessId);
  const before = bucket.documents.length;
  bucket.documents = bucket.documents.filter((d) => d.id !== documentId);
  rawDocumentBufferCache.delete(rawBufferKey(scopeKey, businessId, documentId));
  const removed = bucket.documents.length < before;
  const graph = rebuildBucketGraph(bucket);
  return { removed, graph };
}
