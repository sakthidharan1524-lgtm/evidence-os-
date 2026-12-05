import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  Crosshair,
  Filter,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BranchGraphEdge,
  BranchGraphHighlight,
  BranchGraphNode,
  BranchGraphPayload,
} from '../../../shared/branchIntelligenceTypes';
import {
  buildCytoscapeElements,
  buildCytoscapeLayoutConfig,
  buildCytoscapeStylesheet,
  LayoutMode,
} from './graph/cytoscapeLayout';
import { GraphEntityInspector } from './graph/GraphEntityInspector';

interface BranchCytoscapeCanvasProps {
  graph: BranchGraphPayload | null;
  loading?: boolean;
  heightClass?: string;
  highlight?: BranchGraphHighlight | null;
  onClearHighlight?: () => void;
  onSelectAccount?: (accountId: string) => void;
  onSelectTransaction?: (transactionId: string) => void;
  onInspectTransaction?: (transactionId: string) => void;
  onCorrectDatasetRecord?: (params: {
    entityType: 'transaction' | 'account' | 'merchant';
    entityId: string;
    updates: Record<string, unknown>;
    reason?: string;
  }) => Promise<void>;
}

const CYTOSCAPE_STYLESHEET = buildCytoscapeStylesheet();

export function BranchCytoscapeCanvas({
  graph,
  loading = false,
  heightClass = 'h-[620px]',
  highlight = null,
  onClearHighlight,
  onSelectAccount,
  onSelectTransaction,
  onInspectTransaction,
  onCorrectDatasetRecord,
}: BranchCytoscapeCanvasProps) {
  const handleSelectTx = onSelectTransaction || onInspectTransaction;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const onSelectAccountRef = useRef(onSelectAccount);
  useEffect(() => {
    onSelectAccountRef.current = onSelectAccount;
  }, [onSelectAccount]);

  const [selectedNode, setSelectedNode] = useState<BranchGraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<BranchGraphEdge | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('structured_clusters');
  const [isolateSubgraph, setIsolateSubgraph] = useState<boolean>(false);
  const [correctingRecord, setCorrectingRecord] = useState<boolean>(false);

  // Reset isolation when highlight is cleared
  useEffect(() => {
    if (!highlight) {
      setIsolateSubgraph(false);
    }
  }, [highlight]);

  // Filter elements when "Isolate Problem Subgraph" is toggled on, or keep whole graph
  const activeGraphData = useMemo(() => {
    if (!graph) return { nodes: [], edges: [] };
    if (!highlight || !isolateSubgraph) {
      return { nodes: graph.nodes, edges: graph.edges };
    }
    const highlightNodeSet = new Set(highlight.nodeIds);
    const highlightEdgeSet = new Set(highlight.edgeIds);
    const isSingleFocalAccountHighlight =
      highlight.nodeIds.length === 1 && highlight.edgeIds.length === 0;

    const edges = graph.edges.filter((e) => {
      if (highlightEdgeSet.has(e.id)) return true;
      if (e.transactionIds.some((txId) => highlightEdgeSet.has(txId))) return true;
      if (isSingleFocalAccountHighlight) {
        return highlightNodeSet.has(e.source) || highlightNodeSet.has(e.target);
      }
      return highlightNodeSet.has(e.source) && highlightNodeSet.has(e.target);
    });
    for (const e of edges) {
      highlightNodeSet.add(e.source);
      highlightNodeSet.add(e.target);
    }
    const nodes = graph.nodes.filter((n) => highlightNodeSet.has(n.id));
    return { nodes, edges };
  }, [graph, highlight, isolateSubgraph]);

  const elements = useMemo(
    () => buildCytoscapeElements(activeGraphData.nodes, activeGraphData.edges),
    [activeGraphData]
  );

  // Build Cytoscape instance
  useEffect(() => {
    if (!containerRef.current || !graph) return;

    if (cyRef.current) {
      cyRef.current.destroy();
      cyRef.current = null;
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.16,
      maxZoom: 3.2,
      wheelSensitivity: 0.2,
      style: CYTOSCAPE_STYLESHEET,
      layout: buildCytoscapeLayoutConfig(layoutMode),
    });

    cy.on('tap', 'node', (evt) => {
      const raw = evt.target.data('raw') as BranchGraphNode;
      setSelectedNode(raw);
      setSelectedEdge(null);
    });

    cy.on('dbltap', 'node', (evt) => {
      const raw = evt.target.data('raw') as BranchGraphNode;
      if (raw && raw.entityType === 'account' && onSelectAccountRef.current) {
        onSelectAccountRef.current(raw.id);
      }
    });

    cy.on('tap', 'edge', (evt) => {
      const raw = evt.target.data('raw') as BranchGraphEdge;
      setSelectedEdge(raw);
      setSelectedNode(null);
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        setSelectedNode(null);
        setSelectedEdge(null);
      }
    });

    cyRef.current = cy;

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [elements, graph, layoutMode]);

  // Apply whole-graph highlight & smooth focus whenever `highlight` changes
  const applyHighlightOnCanvas = useCallback(
    (animateFit: boolean = true) => {
      const cy = cyRef.current;
      if (!cy) return;

      cy.elements().removeClass('faded highlighted');

      if (!highlight || (highlight.nodeIds.length === 0 && highlight.edgeIds.length === 0)) {
        return;
      }

      const nodeSet = new Set(highlight.nodeIds);
      const edgeSet = new Set(highlight.edgeIds);
      const isSingleFocalAccountHighlight =
        highlight.nodeIds.length === 1 && highlight.edgeIds.length === 0;

      const matchedEdges = cy.edges().filter((ele) => {
        const id = ele.id();
        const src = ele.data('source');
        const tgt = ele.data('target');
        const rawEdge = ele.data('raw') as BranchGraphEdge | undefined;
        if (edgeSet.has(id)) return true;
        if (rawEdge?.transactionIds?.some((txId) => edgeSet.has(txId))) return true;
        if (isSingleFocalAccountHighlight && (nodeSet.has(src) || nodeSet.has(tgt))) {
          return true;
        }
        if (
          nodeSet.has(src) &&
          nodeSet.has(tgt) &&
          (edgeSet.size === 0 ||
            rawEdge?.isSuspicious ||
            rawEdge?.edgeType === 'SETTLEMENT_LINK' ||
            rawEdge?.edgeType === 'USES_DEVICE')
        ) {
          return true;
        }
        return false;
      });

      matchedEdges.forEach((edge) => {
        nodeSet.add(edge.data('source'));
        nodeSet.add(edge.data('target'));
      });

      const matchedNodes = cy.nodes().filter((ele) => nodeSet.has(ele.id()));
      const highlightedEles = matchedNodes.union(matchedEdges);

      if (highlightedEles.length > 0) {
        if (!isolateSubgraph) {
          cy.elements().difference(highlightedEles).addClass('faded');
        }
        highlightedEles.addClass('highlighted');

        if (animateFit) {
          cy.animate({
            fit: {
              eles: highlightedEles,
              padding: 85,
            },
            duration: 380,
          });
        }
      }
    },
    [highlight, isolateSubgraph]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      applyHighlightOnCanvas(true);
    }, 60);
    return () => clearTimeout(timer);
  }, [applyHighlightOnCanvas, elements]);

  const handleZoomIn = () => {
    if (!cyRef.current) return;
    cyRef.current.zoom(cyRef.current.zoom() * 1.25);
  };

  const handleZoomOut = () => {
    if (!cyRef.current) return;
    cyRef.current.zoom(cyRef.current.zoom() * 0.8);
  };

  const handleFitWholeGraph = () => {
    if (!cyRef.current) return;
    cyRef.current.animate({
      fit: { eles: cyRef.current.elements(), padding: 40 },
      duration: 320,
    });
  };

  const handleFocusHighlight = () => {
    applyHighlightOnCanvas(true);
  };

  const handleQuickCorrectEdge = async (
    edge: BranchGraphEdge,
    nextStatus: 'REVERSED' | 'COMPLETED'
  ) => {
    if (!onCorrectDatasetRecord) return;
    const primaryTxId = edge.transactionIds[0] || edge.id;
    try {
      setCorrectingRecord(true);
      for (const txId of edge.transactionIds.length > 0 ? edge.transactionIds : [primaryTxId]) {
        await onCorrectDatasetRecord({
          entityType: 'transaction',
          entityId: txId,
          updates: { status: nextStatus },
          reason: `Analyst updated transaction ${txId} status to ${nextStatus} from graph inspector.`,
        });
      }
      setSelectedEdge({
        ...edge,
        status: nextStatus,
        isSuspicious: nextStatus === 'REVERSED' ? false : edge.isSuspicious,
      });
    } finally {
      setCorrectingRecord(false);
    }
  };

  const handleQuickCorrectNode = async (
    node: BranchGraphNode,
    nextStatus: 'RESTRICTED' | 'ACTIVE'
  ) => {
    if (!onCorrectDatasetRecord) return;
    try {
      setCorrectingRecord(true);
      if (node.entityType === 'merchant') {
        await onCorrectDatasetRecord({
          entityType: 'merchant',
          entityId: node.id,
          updates: { status: nextStatus },
          reason: `Analyst updated merchant ${node.id} settlement account controls to ${nextStatus}.`,
        });
      } else if (node.entityType === 'account') {
        await onCorrectDatasetRecord({
          entityType: 'account',
          entityId: node.id,
          updates: {
            status: nextStatus,
            kyc_status: nextStatus === 'RESTRICTED' ? 'ENHANCED_DUE_DILIGENCE' : 'VERIFIED',
          },
          reason: `Analyst updated account ${node.id} status to ${nextStatus} from graph inspector.`,
        });
      }
    } finally {
      setCorrectingRecord(false);
    }
  };

  const suspiciousNodeCount = useMemo(
    () => activeGraphData.nodes.filter((n) => n.isSuspicious).length,
    [activeGraphData.nodes]
  );
  const suspiciousEdgeCount = useMemo(
    () => activeGraphData.edges.filter((e) => e.isSuspicious).length,
    [activeGraphData.edges]
  );

  return (
    <div
      className={`relative w-full ${heightClass} bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs`}
    >
      {/* Top-Left Legend & Topology Summary */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 bg-white/95 backdrop-blur-xs border border-slate-200 px-3 py-1.5 rounded-md shadow-xs text-[11px]">
        <span className="font-semibold text-slate-800 mr-1">Topology Legend:</span>
        <span className="inline-flex items-center gap-1 text-slate-700">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Critical
        </span>
        <span className="inline-flex items-center gap-1 text-slate-700">
          <span className="w-2.5 h-2.5 rounded-full bg-orange-600 inline-block" /> High Risk
        </span>
        <span className="inline-flex items-center gap-1 text-slate-700">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" /> Medium
        </span>
        <span className="inline-flex items-center gap-1 text-slate-700">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-900 inline-block" /> Normal / Cleared
        </span>
        <span className="inline-flex items-center gap-1 text-slate-700">
          <span className="w-2.5 h-2.5 rounded-xs bg-blue-900 inline-block" /> Merchant
        </span>
        <span className="inline-flex items-center gap-1 text-slate-700">
          <span className="w-2.5 h-2.5 rotate-45 bg-purple-600 inline-block" /> Shared / Proxy Device
        </span>
      </div>

      {/* Top-Right Layout Switcher & Zoom Controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
        <div className="flex items-center bg-white/95 border border-slate-200 rounded-md shadow-xs p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setLayoutMode('structured_clusters')}
            className={`px-2 py-1 rounded font-semibold transition-colors ${
              layoutMode === 'structured_clusters'
                ? 'bg-emerald-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="Organize whole branch network into distinct, non-overlapping cluster topologies"
          >
            Cluster Map
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('cose_force')}
            className={`px-2 py-1 rounded font-semibold transition-colors ${
              layoutMode === 'cose_force'
                ? 'bg-emerald-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
            title="Force-directed physics layout"
          >
            Force Layout
          </button>
        </div>

        <div className="flex items-center gap-1 bg-white/95 border border-slate-200 p-1 rounded-md shadow-xs">
          <button
            type="button"
            onClick={handleZoomIn}
            title="Zoom In"
            className="p-1.5 text-slate-700 hover:bg-slate-100 rounded transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Zoom Out"
            className="p-1.5 text-slate-700 hover:bg-slate-100 rounded transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFitWholeGraph}
            title="Fit Entire Branch Graph"
            className="p-1.5 text-slate-700 hover:bg-slate-100 rounded transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Active Problem Highlight Banner */}
      {highlight && (
        <div className="absolute top-14 left-3 right-3 z-10 bg-slate-900/95 text-white px-3.5 py-2.5 rounded-md shadow-md border border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-1.5 rounded bg-red-500/20 border border-red-400/40 text-red-300 shrink-0">
              <Crosshair className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  {isolateSubgraph ? 'Isolated Problem Subgraph' : 'Highlighted in Whole Graph'}
                </span>
                <span className="text-xs font-bold truncate">{highlight.title}</span>
              </div>
              {highlight.subtitle && (
                <p className="text-[11px] text-slate-300 truncate mt-0.5">
                  {highlight.subtitle} • {highlight.nodeIds.length} nodes &{' '}
                  {highlight.edgeIds.length} transactions highlighted
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleFocusHighlight}
              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 inline-flex items-center gap-1"
            >
              <Crosshair className="w-3 h-3" /> Zoom to Problem
            </button>
            <button
              type="button"
              onClick={() => setIsolateSubgraph((prev) => !prev)}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                isolateSubgraph
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600'
              }`}
            >
              <Filter className="w-3 h-3" />
              {isolateSubgraph ? 'Show in Whole Graph' : 'Isolate Problem Only'}
            </button>
            <button
              type="button"
              onClick={handleFitWholeGraph}
              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600"
            >
              View Full Map
            </button>
            {onClearHighlight && (
              <button
                type="button"
                onClick={onClearHighlight}
                className="p-1 rounded bg-slate-800 hover:bg-red-900/60 text-slate-300 hover:text-white border border-slate-600"
                title="Clear Graph Highlight"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cytoscape Viewport */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex items-center justify-center z-20">
          <div className="flex items-center gap-2.5 px-4 py-2.5 bg-white border border-slate-200 rounded-md shadow-sm text-xs font-medium text-slate-700">
            <RotateCcw className="w-4 h-4 animate-spin text-emerald-800" />
            Constructing branch graph topology from dataset records...
          </div>
        </div>
      )}

      {/* Bottom-Left Graph Metrics Footer */}
      {graph && (
        <div className="absolute bottom-3 left-3 z-10 bg-white/95 backdrop-blur-xs border border-slate-200 px-3 py-1.5 rounded-md shadow-xs text-[11px] text-slate-600 flex flex-wrap items-center gap-3">
          <span>
            Nodes: <strong className="text-slate-900">{activeGraphData.nodes.length}</strong>
          </span>
          <span>
            Edges: <strong className="text-slate-900">{activeGraphData.edges.length}</strong>
          </span>
          <span>
            Suspicious Nodes: <strong className="text-red-700">{suspiciousNodeCount}</strong>
          </span>
          <span>
            Suspicious Edges: <strong className="text-red-700">{suspiciousEdgeCount}</strong>
          </span>
        </div>
      )}

      {/* Selected Node or Edge Floating Inspector + Direct Dataset Fix Controls */}
      <GraphEntityInspector
        selectedNode={selectedNode}
        selectedEdge={selectedEdge}
        correctingRecord={correctingRecord}
        canCorrectDataset={Boolean(onCorrectDatasetRecord)}
        onClose={() => {
          setSelectedNode(null);
          setSelectedEdge(null);
        }}
        onSelectAccount={onSelectAccount}
        onSelectTransaction={handleSelectTx}
        onQuickCorrectNode={handleQuickCorrectNode}
        onQuickCorrectEdge={handleQuickCorrectEdge}
      />
    </div>
  );
}
