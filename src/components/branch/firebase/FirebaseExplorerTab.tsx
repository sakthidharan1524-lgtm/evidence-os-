import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileSearch,
  Lock,
  Search,
  X,
} from 'lucide-react';
import {
  FIRESTORE_BRANCH_COLLECTIONS,
  FirebaseVerificationReport,
  FirestoreBranchCollectionName,
  FirestoreDocRecord,
} from '../../../services/firestoreBranchService';
import { formatFirestoreCellValue, getSummaryColumns } from './collectionTableConfig';

const PAGE_SIZE = 50;

const FLAGGED_FILTERABLE_COLLECTIONS = new Set<FirestoreBranchCollectionName>([
  'transactions',
  'accounts',
  'merchants',
  'fraud_alerts',
]);

interface FirebaseExplorerTabProps {
  report: FirebaseVerificationReport;
  firestoreDatabaseId: string;
}

export function FirebaseExplorerTab({ report, firestoreDatabaseId }: FirebaseExplorerTabProps) {
  const [selectedCollection, setSelectedCollection] =
    useState<FirestoreBranchCollectionName>('accounts');
  const [docSearch, setDocSearch] = useState<string>('');
  const [onlyFlagged, setOnlyFlagged] = useState<boolean>(false);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [inspectedDoc, setInspectedDoc] = useState<FirestoreDocRecord | null>(null);

  const collectionDocs = useMemo(() => {
    const list = report.rawCollections[selectedCollection] ?? [];
    const q = docSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (onlyFlagged) {
        if (selectedCollection === 'transactions' && !item.data.is_suspicious) return false;
        if (
          (selectedCollection === 'accounts' || selectedCollection === 'merchants') &&
          Number(item.data.risk_score ?? 0) < 60
        ) {
          return false;
        }
        if (selectedCollection === 'fraud_alerts' && item.data.status !== 'OPEN') return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) || JSON.stringify(item.data).toLowerCase().includes(q)
      );
    });
  }, [report.rawCollections, selectedCollection, docSearch, onlyFlagged]);

  const totalPages = Math.max(1, Math.ceil(collectionDocs.length / PAGE_SIZE));
  const safePage = Math.min(pageIndex, totalPages - 1);
  const pagedDocs = collectionDocs.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const columns = getSummaryColumns(selectedCollection);

  const selectedCollectionMeta = FIRESTORE_BRANCH_COLLECTIONS.find(
    (c) => c.name === selectedCollection
  );

  const handleSelectCollection = (name: FirestoreBranchCollectionName) => {
    setSelectedCollection(name);
    setPageIndex(0);
    setDocSearch('');
    setOnlyFlagged(false);
    setInspectedDoc(null);
  };

  return (
    <div className="space-y-4">
      {/* Collection Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
        {report.collectionSummaries.map((cs) => {
          const isSelected = selectedCollection === cs.collection;
          return (
            <button
              key={cs.collection}
              type="button"
              onClick={() => handleSelectCollection(cs.collection)}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-emerald-950/60 border-emerald-500 text-white'
                  : 'bg-[#0F172A] border-slate-800 hover:border-slate-700 text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] font-bold text-emerald-400 truncate">
                  /{cs.collection}
                </span>
                {cs.match ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                )}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between font-mono">
                <span className="text-base font-bold text-white">
                  {cs.firestoreCount.toLocaleString()}
                </span>
                <span className="text-[10px] text-slate-400">
                  dash: {cs.dashboardCount.toLocaleString()}
                </span>
              </div>
            </button>
          );
        })}

        {/* Locked Ground Truth Card */}
        <div className="p-3 rounded-xl border border-red-900/50 bg-red-950/15 text-left">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[11px] font-bold text-red-400 truncate">
              /evaluation_ground_truth
            </span>
            <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-[10px] font-mono text-red-300">
            Rule-locked (allow read: false)
          </div>
        </div>
      </div>

      {/* Explorer Toolbar + Data Table + JSON Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div
          className={`${
            inspectedDoc ? 'xl:col-span-8' : 'xl:col-span-12'
          } rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden`}
        >
          {/* Table Header & Search */}
          <div className="p-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-mono font-bold text-emerald-400 text-sm">
                /{selectedCollection}
              </div>
              <div className="text-[11px] text-slate-400">
                {selectedCollectionMeta?.description}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {FLAGGED_FILTERABLE_COLLECTIONS.has(selectedCollection) && (
                <label className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyFlagged}
                    onChange={(e) => {
                      setOnlyFlagged(e.target.checked);
                      setPageIndex(0);
                    }}
                    className="accent-emerald-500"
                  />
                  <span>
                    {selectedCollection === 'transactions'
                      ? 'Suspicious Only'
                      : selectedCollection === 'fraud_alerts'
                      ? 'OPEN Only'
                      : 'High Risk (≥60) Only'}
                  </span>
                </label>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => {
                    setDocSearch(e.target.value);
                    setPageIndex(0);
                  }}
                  placeholder={`Filter /${selectedCollection} docs...`}
                  className="h-8 pl-8 pr-3 w-56 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Table Body */}
          {collectionDocs.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-xs text-slate-400">
              <FileSearch className="w-7 h-7 text-slate-500 mx-auto" />
              <div className="font-semibold text-slate-200">
                No documents found in Cloud Firestore collection /{selectedCollection}
              </div>
              <p>
                {report.rawCollections[selectedCollection].length === 0
                  ? 'This collection is currently empty in Firebase for your account. Click "Sync Full Dataset to Firebase" above to populate it.'
                  : 'No documents match your active search or filter criteria.'}
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#0A0F1D] border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                      <th className="py-2.5 px-3">Firestore Doc ID</th>
                      {columns.map((col) => (
                        <th
                          key={col.key}
                          className={`py-2.5 px-3 ${col.align === 'right' ? 'text-right' : ''}`}
                        >
                          {col.label}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-right">JSON</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {pagedDocs.map((docRow) => {
                      const isSelectedRow = inspectedDoc?.id === docRow.id;
                      return (
                        <tr
                          key={docRow.id}
                          onClick={() => setInspectedDoc(docRow)}
                          className={`cursor-pointer transition-colors ${
                            isSelectedRow ? 'bg-emerald-950/50' : 'hover:bg-slate-900/70'
                          }`}
                        >
                          <td
                            className="py-2 px-3 font-mono text-[11px] text-slate-400 max-w-[160px] truncate"
                            title={docRow.id}
                          >
                            {docRow.id}
                          </td>
                          {columns.map((col) => {
                            const rawVal = docRow.data[col.key];
                            const formatted = formatFirestoreCellValue(col.key, rawVal);
                            const isRiskCol =
                              col.key === 'risk_score' ||
                              col.key === 'risk_level' ||
                              col.key === 'severity' ||
                              col.key === 'is_suspicious';
                            const highlightDanger =
                              (col.key === 'is_suspicious' && rawVal === true) ||
                              (col.key === 'risk_score' && Number(rawVal) >= 60) ||
                              rawVal === 'Critical' ||
                              rawVal === 'High';
                            return (
                              <td
                                key={col.key}
                                className={`py-2 px-3 ${
                                  col.align === 'right' ? 'text-right font-mono' : ''
                                } ${
                                  isRiskCol && highlightDanger
                                    ? 'text-red-400 font-bold font-mono'
                                    : col.key.endsWith('_id')
                                    ? 'font-mono text-emerald-300'
                                    : 'text-slate-200'
                                }`}
                              >
                                {formatted}
                              </td>
                            );
                          })}
                          <td className="py-2 px-3 text-right">
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 hover:underline">
                              <Code2 className="w-3 h-3" />
                              Inspect
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Bar */}
              <div className="px-4 py-2.5 border-t border-slate-800 bg-[#0A0F1D] flex items-center justify-between text-xs font-mono text-slate-400">
                <span>
                  Showing {(safePage * PAGE_SIZE + 1).toLocaleString()}–
                  {Math.min((safePage + 1) * PAGE_SIZE, collectionDocs.length).toLocaleString()} of{' '}
                  {collectionDocs.length.toLocaleString()} live Firestore docs
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage === 0}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span>
                    Page {safePage + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Raw Firestore Document JSON Inspector */}
        {inspectedDoc && (
          <div className="xl:col-span-4 rounded-xl bg-[#0F172A] border border-emerald-800/70 overflow-hidden sticky top-4">
            <div className="px-4 py-3 border-b border-slate-800 bg-[#0A0F1D] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase text-emerald-400">
                  RAW CLOUD FIRESTORE DOCUMENT
                </div>
                <div className="font-mono text-xs font-bold text-white truncate">
                  /{inspectedDoc.collection}/{inspectedDoc.id}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedDoc(null)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close document inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 text-[11px] font-mono text-emerald-200 overflow-auto max-h-[540px] leading-relaxed whitespace-pre-wrap break-all">
              {JSON.stringify(
                {
                  _firestoreDocumentPath: `databases/${firestoreDatabaseId}/documents/${inspectedDoc.collection}/${inspectedDoc.id}`,
                  ...inspectedDoc.data,
                },
                null,
                2
              )}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
