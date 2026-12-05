import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  CheckCircle2,
  Crosshair,
  Eye,
  Filter,
  GitCommit,
  Layers,
  Maximize2,
  RotateCcw,
  ShieldAlert,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BranchGraphEdge,
  BranchGraphHighlight,
  BranchGraphNode,
  BranchGraphPayload,
  RiskLevel,
} from '../../../shared/branchIntelligenceTypes';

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

type LayoutMode = 'structured_clusters' | 'cose_force';

function scoreToLevel(score: number): RiskLevel {
  if (score >= 80) return 'Critical';
  if (score >= 60) return 'High';
  if (score >= 35) return 'Medium';
  return 'Low';
}

function getNodeColor(node: BranchGraphNode): { bg: string; border: string } {
  if (node.entityType === 'merchant') {
    return node.riskScore >= 60
      ? { bg: '#b91c1c', border: '#7f1d1d' }
      : { bg: '#1e3a8a', border: '#172554' };
  }
  if (node.entityType === 'device') {
    return node.riskScore >= 60
      ? { bg: '#9333ea', border: '#581c87' }
      : { bg: '#475569', border: '#1e293b' };
  }
  if (node.entityType === 'beneficiary') {
    return { bg: '#0369a1', border: '#0c4a6e' };
  }
  if (node.riskLevel === 'Critical') return { bg: '#dc2626', border: '#7f1d1d' };
  if (node.riskLevel === 'High') return { bg: '#ea580c', border: '#9a3412' };
  if (node.riskLevel === 'Medium') return { bg: '#d97706', border: '#92400e' };
  return { bg: '#14532d', border: '#052e16' };
}

function getEdgeColor(edge: BranchGraphEdge): string {
  if (edge.edgeType === 'USES_DEVICE') return '#9333ea';
  if (edge.edgeType === 'SETTLEMENT_LINK') return '#1d4ed8';
  if (edge.status === 'REVERSED') return '#15803d';
  if (edge.isSuspicious || edge.riskScore >= 80) return '#dc2626';
  if (edge.riskScore >= 60) return '#ea580c';
  if (edge.riskScore >= 35) return '#d97706';
  return '#94a3b8';
}

function getRiskBadgeStyle(level: RiskLevel): string {
  if (level === 'Critical') return 'bg-red-50 text-red-700 border-red-200';
  if (level === 'High') return 'bg-orange-50 text-orange-700 border-orange-200';
  if (level === 'Medium') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-emerald-50 text-emerald-800 border-emerald-200';
}

/**
 * Computes deterministic, non-overlapping cluster coordinates so the entire branch
 * transaction network is organized by topology (Mule hubs, Circular rings, Structuring hubs,
 * Merchant spikes, ATO proxy drains, Shared device ring, and Legitimate trade cycle).
 */
function computeStructuredClusterPositions(
  nodes: BranchGraphNode[],
  edges: BranchGraphEdge[]
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  if (nodes.length === 0) return positions;

  // Special handling for path or small ego view (<= 16 nodes)
  if (nodes.length <= 16) {
    const cx = 480;
    const cy = 320;
    // In account_investigation ego-graphs, the focal account is emitted first by buildBranchGraphPayload
    const hub = nodes[0];
    positions[hub.id] = { x: cx, y: cy };
    const others = nodes.filter((n) => n.id !== hub.id);
    const radius = Math.max(150, others.length * 24);
    others.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, others.length) - Math.PI / 2;
      positions[n.id] = {
        x: Math.round(cx + radius * Math.cos(angle)),
        y: Math.round(cy + radius * Math.sin(angle)),
      };
    });
    return positions;
  }

  const LEGIT_CYCLE_IDS = new Set(['ACC-CBE-0109', 'ACC-CBE-0110', 'ACC-CBE-0111']);
  const nodeById = new Map<string, BranchGraphNode>();
  nodes.forEach((n) => nodeById.set(n.id, n));

  // Build adjacency so 1-hop context nodes connected directly to a suspicious cluster sit neatly with it
  const neighborClusterMap = new Map<string, string>();
  for (const e of edges) {
    const src = nodeById.get(e.source);
    const tgt = nodeById.get(e.target);
    if (src?.clusterId && !tgt?.clusterId && e.isSuspicious) {
      neighborClusterMap.set(e.target, src.clusterId);
    } else if (tgt?.clusterId && !src?.clusterId && e.isSuspicious) {
      neighborClusterMap.set(e.source, tgt.clusterId);
    }
  }

  const clusterGroups = new Map<string, BranchGraphNode[]>();
  for (const n of nodes) {
    let groupKey = n.clusterId || neighborClusterMap.get(n.id) || '';
    if (LEGIT_CYCLE_IDS.has(n.id)) {
      groupKey = 'CLU-LEGIT-CYCLE';
    }
    if (!groupKey) {
      // Partition normal branch network entities into clean commercial zones so a full 140+ node graph stays crisp
      if (n.entityType === 'merchant' || n.subType === 'merchant_settlement') {
        groupKey = 'CLU-NORM-MERCHANTS';
      } else if (n.subType === 'salary') {
        groupKey = 'CLU-NORM-SALARY';
      } else if (n.subType === 'current') {
        groupKey = 'CLU-NORM-COMMERCIAL';
      } else {
        // Split retail savings customers into 2 balanced hubs for readable spacing
        const numericTail = Number(n.id.replace(/\D/g, '')) || 0;
        groupKey = numericTail % 2 === 0 ? 'CLU-NORM-RETAIL-A' : 'CLU-NORM-RETAIL-B';
      }
    }
    const list = clusterGroups.get(groupKey) ?? [];
    list.push(n);
    clusterGroups.set(groupKey, list);
  }

  // Order suspicious fraud clusters first (top rows), then legitimate negative control, then normal branch commercial zones
  const activeGroups = Array.from(clusterGroups.entries())
    .filter(([, list]) => list.length > 0)
    .sort(([keyA], [keyB]) => {
      const rank = (k: string) =>
        k.startsWith('CLU-NORM') ? 2 : k === 'CLU-LEGIT-CYCLE' ? 1 : 0;
      const diff = rank(keyA) - rank(keyB);
      return diff !== 0 ? diff : keyA.localeCompare(keyB);
    });

  // Arrange cluster centers in a compact, well-spaced 4-column grid with suspicious clusters prominently at top
  const cols = 4;
  const zoneWidth = 500;
  const zoneHeight = 430;

  activeGroups.forEach(([groupKey, groupNodes], groupIdx) => {
    const col = groupIdx % cols;
    const row = Math.floor(groupIdx / cols);
    const cx = col * zoneWidth + 260;
    const cy = row * zoneHeight + 225;

    // For circular transaction rings (3-hop, 4-hop, or legitimate trade cycle), place nodes in a clean polygon loop
    const isCycleGroup =
      groupKey === 'CLU-LEGIT-CYCLE' ||
      (!groupKey.startsWith('CLU-NORM') &&
        groupNodes.length >= 3 &&
        groupNodes.length <= 6 &&
        groupNodes.every((n) => n.entityType === 'account'));

    if (isCycleGroup) {
      const sorted = [...groupNodes].sort((a, b) => a.id.localeCompare(b.id));
      const loopNodes = sorted.filter((n) => n.isSuspicious || LEGIT_CYCLE_IDS.has(n.id));
      const contextExtras = sorted.filter((n) => !loopNodes.includes(n));

      const loopRadius = loopNodes.length <= 3 ? 115 : 135;
      loopNodes.forEach((n, idx) => {
        const angle = (2 * Math.PI * idx) / Math.max(1, loopNodes.length) - Math.PI / 2;
        positions[n.id] = {
          x: Math.round(cx + loopRadius * Math.cos(angle)),
          y: Math.round(cy + loopRadius * Math.sin(angle)),
        };
      });

      contextExtras.forEach((n, idx) => {
        const angle = (2 * Math.PI * idx) / Math.max(1, contextExtras.length) + Math.PI / 4;
        positions[n.id] = {
          x: Math.round(cx + (loopRadius + 85) * Math.cos(angle)),
          y: Math.round(cy + (loopRadius + 85) * Math.sin(angle)),
        };
      });
      return;
    }

    // For hub-based clusters & commercial branch zones, place highest-priority hub at center and concentric rings outside
    const sorted = [...groupNodes].sort((a, b) => {
      const aPriority =
        a.entityType === 'device'
          ? 300
          : a.entityType === 'merchant'
          ? 260
          : a.isBridgeNode
          ? 240
          : a.riskScore + (a.degree || 0) * 2;
      const bPriority =
        b.entityType === 'device'
          ? 300
          : b.entityType === 'merchant'
          ? 260
          : b.isBridgeNode
          ? 240
          : b.riskScore + (b.degree || 0) * 2;
      return bPriority - aPriority;
    });

    const centerNode = sorted[0];
    if (centerNode) {
      positions[centerNode.id] = { x: cx, y: cy };
    }

    const satellites = sorted.slice(1);
    const innerRing = satellites.slice(0, 10);
    const middleRing = satellites.slice(10, 26);
    const outerRing = satellites.slice(26);

    const innerRadius = Math.max(115, Math.min(165, innerRing.length * 16));
    innerRing.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, innerRing.length) - Math.PI / 2;
      positions[n.id] = {
        x: Math.round(cx + innerRadius * Math.cos(angle)),
        y: Math.round(cy + innerRadius * Math.sin(angle)),
      };
    });

    const middleRadius = innerRadius + 78;
    middleRing.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, middleRing.length) + Math.PI / 8;
      positions[n.id] = {
        x: Math.round(cx + middleRadius * Math.cos(angle)),
        y: Math.round(cy + middleRadius * Math.sin(angle)),
      };
    });

    const outerRadius = middleRadius + 75;
    outerRing.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, outerRing.length);
      positions[n.id] = {
        x: Math.round(cx + outerRadius * Math.cos(angle)),
        y: Math.round(cy + outerRadius * Math.sin(angle)),
      };
    });
  });

  return positions;
}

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

  const elements = useMemo(() => {
    const positions = computeStructuredClusterPositions(
      activeGraphData.nodes,
      activeGraphData.edges
    );

    const nodes = activeGraphData.nodes.map((n) => {
      const colors = getNodeColor(n);
      const size =
        n.entityType === 'merchant' || n.entityType === 'device'
          ? 42
          : n.riskLevel === 'Critical'
          ? 44
          : n.riskLevel === 'High'
          ? 38
          : 30;
      const shape =
        n.entityType === 'merchant'
          ? 'round-rectangle'
          : n.entityType === 'device'
          ? 'diamond'
          : n.entityType === 'beneficiary'
          ? 'hexagon'
          : 'ellipse';

      return {
        data: {
          id: n.id,
          label: n.label,
          shortLabel: n.id,
          bgColor: colors.bg,
          borderColor: colors.border,
          size,
          shape,
          isSuspicious: n.isSuspicious ? 'yes' : 'no',
          raw: n,
        },
        position: positions[n.id] || { x: 400, y: 300 },
      };
    });

    const isLargeWholeBranchGraph = activeGraphData.edges.length > 100;
    const edges = activeGraphData.edges.map((e) => ({
      data: {
        id: e.id,
        source: e.source,
        target: e.target,
        // Keep suspicious, device, settlement, and high-value labels crisp; hide noisy small retail labels when >100 edges
        label:
          e.status === 'REVERSED'
            ? `REVERSED • ${e.label}`
            : !isLargeWholeBranchGraph ||
              e.isSuspicious ||
              e.edgeType === 'USES_DEVICE' ||
              e.edgeType === 'SETTLEMENT_LINK' ||
              e.amount >= 150000
            ? e.label
            : '',
        edgeColor: getEdgeColor(e),
        edgeOpacity:
          e.isSuspicious || e.edgeType === 'USES_DEVICE' || e.edgeType === 'SETTLEMENT_LINK'
            ? 0.96
            : isLargeWholeBranchGraph
            ? 0.26
            : 0.8,
        width:
          e.edgeType === 'SETTLEMENT_LINK'
            ? 2.6
            : e.isSuspicious
            ? 3.4
            : e.amount >= 150000
            ? 2.0
            : 1.15,
        lineStyle:
          e.edgeType === 'USES_DEVICE' || e.status === 'REVERSED'
            ? 'dashed'
            : e.edgeType === 'SETTLEMENT_LINK'
            ? 'dotted'
            : 'solid',
        isSuspicious: e.isSuspicious ? 'yes' : 'no',
        raw: e,
      },
    }));

    return [...nodes, ...edges];
  }, [activeGraphData]);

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
      style: [
        {
          selector: 'node',
          style: {
            'background-color': 'data(bgColor)',
            'border-color': 'data(borderColor)',
            'border-width': 2.5,
            width: 'data(size)',
            height: 'data(size)',
            shape: 'data(shape)' as unknown as cytoscape.Css.NodeShape,
            label: 'data(label)',
            color: '#0f172a',
            'font-size': 9,
            'font-weight': 700,
            'text-wrap': 'wrap',
            'text-max-width': '115px',
            'text-valign': 'bottom',
            'text-halign': 'center',
            'text-margin-y': 5,
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.9,
            'text-background-padding': '2px',
            'text-background-shape': 'roundrectangle',
            'transition-property': 'opacity, border-width, border-color, width, height',
            'transition-duration': 220,
          },
        },
        {
          selector: 'node[isSuspicious = "yes"]',
          style: {
            'border-width': 4,
            'font-size': 11,
            'z-index': 60,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-width': 5,
            'border-color': '#0f172a',
            'overlay-color': '#14532d',
            'overlay-padding': 6,
            'overlay-opacity': 0.18,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(width)',
            opacity: 'data(edgeOpacity)' as unknown as number,
            'line-color': 'data(edgeColor)',
            'line-style': 'data(lineStyle)' as unknown as cytoscape.Css.LineStyle,
            'target-arrow-color': 'data(edgeColor)',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'arrow-scale': 0.85,
            label: 'data(label)',
            'font-size': 8,
            'font-weight': 700,
            color: '#1e293b',
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.9,
            'text-background-padding': '1.5px',
            'transition-property': 'opacity, width, line-color',
            'transition-duration': 220,
          },
        },
        {
          selector: 'edge[isSuspicious = "yes"]',
          style: {
            opacity: 1,
            'font-size': 8.5,
            color: '#991b1b',
            'z-index': 50,
          },
        },
        {
          selector: 'edge:selected',
          style: {
            width: 4.5,
            'line-color': '#0f172a',
            'target-arrow-color': '#0f172a',
          },
        },
        // Whole-graph highlight classes
        {
          selector: '.faded',
          style: {
            opacity: 0.14,
            'text-opacity': 0.25,
          },
        },
        {
          selector: 'node.highlighted',
          style: {
            opacity: 1,
            'border-width': 5.5,
            'border-color': '#0f172a',
            'overlay-color': '#dc2626',
            'overlay-padding': 7,
            'overlay-opacity': 0.22,
            'font-size': 10.5,
            'z-index': 999,
          },
        },
        {
          selector: 'edge.highlighted',
          style: {
            opacity: 1,
            width: 4.4,
            'arrow-scale': 1.15,
            'font-size': 9.5,
            'z-index': 998,
          },
        },
      ],
      layout:
        layoutMode === 'structured_clusters'
          ? {
              name: 'preset',
              fit: true,
              padding: 45,
            }
          : {
              name: 'cose',
              animate: false,
              nodeRepulsion: () => 18000,
              idealEdgeLength: () => 110,
              edgeElasticity: () => 100,
              gravity: 0.35,
              numIter: 600,
              padding: 45,
            },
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

      // Match edges either explicitly by id, by underlying transactionIds, incident to a single focal account, or connecting two highlighted nodes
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

      // Also include endpoints of matched edges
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

      {/* Active Problem Highlight Banner (Shows which part of the whole graph is currently highlighted) */}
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
      {(selectedNode || selectedEdge) && (
        <div className="absolute bottom-3 right-3 z-20 w-84 bg-white border border-slate-200 rounded-lg shadow-lg p-3.5 text-xs">
          <div className="flex items-start justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                {selectedNode ? `GRAPH NODE (${selectedNode.entityType})` : `GRAPH EDGE (${selectedEdge?.edgeType})`}
              </span>
              <h4 className="font-bold text-slate-900 text-sm">
                {selectedNode ? selectedNode.id : selectedEdge?.transactionIds[0] || selectedEdge?.id}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedNode(null);
                setSelectedEdge(null);
              }}
              className="text-slate-400 hover:text-slate-600 text-xs font-semibold px-1.5 py-0.5"
            >
              ✕
            </button>
          </div>

          {selectedNode && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Entity Name:</span>
                <span className="font-semibold text-slate-900 text-right">
                  {String(
                    selectedNode.metadata.customer_name ||
                      selectedNode.metadata.merchant_name ||
                      selectedNode.metadata.device_fingerprint ||
                      selectedNode.label.replace('\n', ' ')
                  )}
                </span>
              </div>
              {selectedNode.subType && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Category / Type:</span>
                  <span className="font-medium text-slate-800">{selectedNode.subType}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Risk Score:</span>
                <span
                  className={`px-2 py-0.5 rounded border font-semibold text-[11px] ${getRiskBadgeStyle(
                    selectedNode.riskLevel
                  )}`}
                >
                  {selectedNode.riskScore}/100 ({selectedNode.riskLevel})
                </span>
              </div>
              {selectedNode.metadata.current_balance !== undefined && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Current Balance:</span>
                  <span className="font-mono font-semibold text-slate-900">
                    ₹{Number(selectedNode.metadata.current_balance).toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              {selectedNode.metadata.settlement_account_id && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Settlement Account:</span>
                  <span className="font-mono font-semibold text-emerald-900">
                    {String(selectedNode.metadata.settlement_account_id)}
                  </span>
                </div>
              )}
              {selectedNode.metadata.status && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Dataset Status:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {String(selectedNode.metadata.status)} ({String(selectedNode.metadata.kyc_status || 'VERIFIED')})
                  </span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 text-[11px]">
                <div className="bg-slate-50 p-1.5 rounded">
                  <div className="text-slate-400">Transactions / Degree</div>
                  <div className="font-semibold text-slate-800">
                    {selectedNode.transactionCount} tx • Degree {selectedNode.degree}
                  </div>
                </div>
                <div className="bg-slate-50 p-1.5 rounded">
                  <div className="text-slate-400">Total Flow Volume</div>
                  <div className="font-semibold text-slate-800">
                    ₹{(selectedNode.totalVolume / 100000).toFixed(2)}L
                  </div>
                </div>
              </div>

              {/* Direct Dataset Correction Actions for Node */}
              {onCorrectDatasetRecord &&
                (selectedNode.entityType === 'account' ||
                  selectedNode.entityType === 'merchant') && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                      <Wrench className="w-3 h-3 text-emerald-800" /> Correct Entity in Dataset
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={correctingRecord}
                        onClick={() => handleQuickCorrectNode(selectedNode, 'RESTRICTED')}
                        className="px-2 py-1.5 rounded text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition-colors disabled:opacity-50"
                      >
                        Restrict & EDD
                      </button>
                      <button
                        type="button"
                        disabled={correctingRecord}
                        onClick={() => handleQuickCorrectNode(selectedNode, 'ACTIVE')}
                        className="px-2 py-1.5 rounded text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 transition-colors disabled:opacity-50"
                      >
                        Verify Active
                      </button>
                    </div>
                  </div>
                )}

              {selectedNode.entityType === 'account' && onSelectAccount && (
                <button
                  type="button"
                  onClick={() => onSelectAccount(selectedNode.id)}
                  className="w-full mt-1.5 py-1.5 px-3 bg-emerald-900 hover:bg-emerald-800 text-white font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Investigate Account {selectedNode.id}
                </button>
              )}
            </div>
          )}

          {selectedEdge && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Flow:</span>
                <span className="font-mono font-semibold text-slate-900">
                  {selectedEdge.source} → {selectedEdge.target}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Amount & Channel:</span>
                <span className="font-mono font-bold text-slate-900">
                  ₹{selectedEdge.amount.toLocaleString('en-IN')} ({selectedEdge.channel})
                </span>
              </div>
              {selectedEdge.status && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Ledger Status:</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      selectedEdge.status === 'REVERSED'
                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {selectedEdge.status}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Timestamp:</span>
                <span className="font-mono text-[11px] text-slate-700">
                  {new Date(selectedEdge.timestamp).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Risk Score:</span>
                <span
                  className={`px-2 py-0.5 rounded border font-semibold text-[11px] ${getRiskBadgeStyle(
                    scoreToLevel(selectedEdge.riskScore)
                  )}`}
                >
                  {selectedEdge.riskScore}/100 ({scoreToLevel(selectedEdge.riskScore)})
                </span>
              </div>
              {selectedEdge.flagReasons.length > 0 && (
                <div className="pt-1">
                  <div className="text-[10px] font-semibold uppercase text-red-700 mb-1 flex items-center gap-1">
                    <GitCommit className="w-3 h-3" /> Edge Evidence Flags
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-700 bg-red-50/60 border border-red-100 p-2 rounded max-h-24 overflow-y-auto">
                    {selectedEdge.flagReasons.map((r, idx) => (
                      <li key={idx}>• {r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Direct Dataset Correction Actions for Transaction Edge */}
              {onCorrectDatasetRecord &&
                selectedEdge.edgeType !== 'USES_DEVICE' &&
                selectedEdge.edgeType !== 'SETTLEMENT_LINK' && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                      <Wrench className="w-3 h-3 text-emerald-800" /> Correct Transaction in Dataset
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={correctingRecord || selectedEdge.status === 'REVERSED'}
                        onClick={() => handleQuickCorrectEdge(selectedEdge, 'REVERSED')}
                        className="px-2 py-1.5 rounded text-[11px] font-semibold bg-emerald-900 hover:bg-emerald-800 text-white transition-colors disabled:opacity-40 inline-flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" /> Reverse Txn
                      </button>
                      <button
                        type="button"
                        disabled={correctingRecord || selectedEdge.status === 'COMPLETED'}
                        onClick={() => handleQuickCorrectEdge(selectedEdge, 'COMPLETED')}
                        className="px-2 py-1.5 rounded text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-colors disabled:opacity-40"
                      >
                        Restore Active
                      </button>
                    </div>
                  </div>
                )}

              {handleSelectTx &&
                selectedEdge.transactionIds.length > 0 &&
                selectedEdge.edgeType !== 'USES_DEVICE' &&
                selectedEdge.edgeType !== 'SETTLEMENT_LINK' && (
                  <button
                    type="button"
                    onClick={() => handleSelectTx(selectedEdge.transactionIds[0])}
                    className="w-full mt-1.5 py-1.5 px-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Inspect Ledger Record ({selectedEdge.transactionIds[0]})
                  </button>
                )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
