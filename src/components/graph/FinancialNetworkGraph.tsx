import React, { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core, ElementDefinition } from 'cytoscape';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  ExternalLink,
  Eye,
  Filter,
  GitFork,
  Maximize2,
  Minimize2,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { MSME_DOCUMENT_CATEGORIES, getCategoryShortLabel } from '../../data/msmeDocumentTaxonomy';
import {
  EvidenceDocumentItem,
  EvidenceVerificationCode,
  GraphEdgeData,
  GraphMode,
  GraphNodeData,
  GraphNodeType,
} from '../../types/evidenceos';
import { detectDirectedCycles, formatINR } from '../../utils/financialEngines';
import {
  buildDeterministicGraphLayout,
  getCanonicalPositionForNode,
  NodePositionMap,
} from '../../utils/graphEngine';
import { OriginalDocumentModal } from '../common/OriginalDocumentModal';

interface FinancialNetworkGraphProps {
  forcedMode?: GraphMode;
  heightClass?: string;
}

interface NodeStyleEntry {
  label: string;
  bg: string;
  border: string;
  shape: string;
  glyph: string;
  darkText?: boolean;
}

const DEFAULT_NODE_STYLE: NodeStyleEntry = {
  label: 'Evidence Entity',
  bg: '#FFFFFF',
  border: '#64746B',
  shape: 'round-rectangle',
  glyph: 'DOC',
  darkText: true,
};

const NODE_STYLE_META: Record<GraphNodeType, NodeStyleEntry> = {
  business: {
    label: 'MSME Business',
    bg: '#104B32',
    border: '#104B32',
    shape: 'round-rectangle',
    glyph: 'B',
    darkText: false,
  },
  financial_statement: {
    label: 'Financial Statement',
    bg: '#FFFFFF',
    border: '#104B32',
    shape: 'cut-rectangle',
    glyph: 'FS',
    darkText: true,
  },
  bank_account: {
    label: 'Bank Account',
    bg: '#E8F3EC',
    border: '#176B45',
    shape: 'barrel',
    glyph: 'ACC',
    darkText: true,
  },
  bank_transaction: {
    label: 'Bank Transaction',
    bg: '#F0F5F1',
    border: '#176B45',
    shape: 'diamond',
    glyph: 'TXN',
    darkText: true,
  },
  customer: {
    label: 'Customer',
    bg: '#176B45',
    border: '#104B32',
    shape: 'ellipse',
    glyph: 'C',
    darkText: false,
  },
  supplier: {
    label: 'Supplier',
    bg: '#2C5E4F',
    border: '#17231E',
    shape: 'hexagon',
    glyph: 'S',
    darkText: false,
  },
  invoice: {
    label: 'Invoice',
    bg: '#FFFFFF',
    border: '#176B45',
    shape: 'rectangle',
    glyph: 'INV',
    darkText: true,
  },
  payment: {
    label: 'Payment / Receipt',
    bg: '#F3F8F5',
    border: '#248451',
    shape: 'round-diamond',
    glyph: 'PAY',
    darkText: true,
  },
  revenue: {
    label: 'Revenue',
    bg: '#EAF6EE',
    border: '#248451',
    shape: 'round-rectangle',
    glyph: 'REV',
    darkText: true,
  },
  expense: {
    label: 'Expense',
    bg: '#FDF7ED',
    border: '#D99124',
    shape: 'round-rectangle',
    glyph: 'EXP',
    darkText: true,
  },
  liability: {
    label: 'Liability / Borrowing',
    bg: '#FEF2F2',
    border: '#DC4545',
    shape: 'round-octagon',
    glyph: 'LIA',
    darkText: true,
  },
  asset: {
    label: 'Asset',
    bg: '#F0F7F4',
    border: '#176B45',
    shape: 'round-rectangle',
    glyph: 'AST',
    darkText: true,
  },
  loan: {
    label: 'Loan Facility',
    bg: '#FFFFFF',
    border: '#B52B2B',
    shape: 'octagon',
    glyph: 'LN',
    darkText: true,
  },
  lender: {
    label: 'Lender / Institution',
    bg: '#1F3A32',
    border: '#104B32',
    shape: 'pentagon',
    glyph: 'LND',
    darkText: false,
  },
  gst_record: {
    label: 'GST Record',
    bg: '#EDF5F1',
    border: '#104B32',
    shape: 'tag',
    glyph: 'GST',
    darkText: true,
  },
  tax_filing: {
    label: 'Tax Filing (ITR)',
    bg: '#FFFFFF',
    border: '#4B5D54',
    shape: 'tag',
    glyph: 'ITR',
    darkText: true,
  },
  credit_report: {
    label: 'Credit Bureau Report',
    bg: '#E9F1EE',
    border: '#104B32',
    shape: 'vee',
    glyph: 'CR',
    darkText: true,
  },
  reporting_period: {
    label: 'Reporting Period',
    bg: '#F7FAF8',
    border: '#64746B',
    shape: 'ellipse',
    glyph: 'PER',
    darkText: true,
  },
};

function getNodeStyleMeta(nodeType: GraphNodeType | string): NodeStyleEntry {
  return (NODE_STYLE_META as Record<string, NodeStyleEntry>)[nodeType] || DEFAULT_NODE_STYLE;
}

const STATUS_LABEL: Record<EvidenceVerificationCode, { label: string; color: string }> = {
  CORROBORATED: { label: 'Corroborated', color: '#248451' },
  CONTRADICTED: { label: 'Contradicted', color: '#DC4545' },
  REQUIRES_RECONCILIATION: { label: 'Reconciliation Needed', color: '#D99124' },
  INSUFFICIENT_EVIDENCE: { label: 'Insufficient Evidence', color: '#D99124' },
  REQUIRES_MANUAL_REVIEW: { label: 'Manual Review', color: '#D99124' },
  POSSIBLE_ANOMALY: { label: 'Possible Anomaly', color: '#DC4545' },
};

function getStatusMeta(code: EvidenceVerificationCode | string): { label: string; color: string } {
  return (
    (STATUS_LABEL as Record<string, { label: string; color: string }>)[code] || {
      label: String(code || 'Unverified'),
      color: '#64746B',
    }
  );
}

export function FinancialNetworkGraph({
  forcedMode,
  heightClass = 'h-full',
}: FinancialNetworkGraphProps) {
  const {
    activeWorkspace,
    setActiveWorkspaceId,
    graphMode,
    setGraphMode,
    documents,
    evidenceNodes,
    evidenceEdges,
    transactionNodes,
    transactionEdges,
    graphHighlight,
    setGraphHighlight,
    clearGraphHighlight,
    openDocumentInVerification,
    setActivePage,
    savedNodePositions,
    saveGraphPositions,
    resetSavedGraphPositions,
  } = useWorkspace();

  const activeMode = forcedMode ?? graphMode;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  const [entitySearch, setEntitySearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [entityTypeFilter, setEntityTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [relationshipFilter, setRelationshipFilter] = useState<string>('all');
  const [onlyUnverifiedOrReconcile, setOnlyUnverifiedOrReconcile] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);

  const [selectedNode, setSelectedNode] = useState<GraphNodeData | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdgeData | null>(null);
  const [previewProofDoc, setPreviewProofDoc] = useState<EvidenceDocumentItem | null>(null);
  const [collapsedBranchMode, setCollapsedBranchMode] = useState(false);
  const [hasUnsavedPositions, setHasUnsavedPositions] = useState(false);
  const [justSavedLayout, setJustSavedLayout] = useState(false);
  const pendingPositionsRef = useRef<NodePositionMap>({});

  const baseNodes = activeMode === 'evidence' ? evidenceNodes : transactionNodes;
  const baseEdges = activeMode === 'evidence' ? evidenceEdges : transactionEdges;

  const detectedCycles = useMemo(
    () => detectDirectedCycles(transactionEdges, 4),
    [transactionEdges]
  );

  const activeFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (entityTypeFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (relationshipFilter !== 'all' ? 1 : 0) +
    (onlyUnverifiedOrReconcile ? 1 : 0);

  const filteredData = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();

    const nodes = baseNodes.filter((n) => {
      // Keep central business node visible when filtering by document category so topology stays connected
      if (categoryFilter !== 'all' && n.nodeType !== 'business') {
        if (n.documentCategory !== categoryFilter) return false;
      }
      if (entityTypeFilter !== 'all' && n.nodeType !== entityTypeFilter) return false;
      if (statusFilter !== 'all' && n.verificationStatus !== statusFilter) return false;
      if (onlyUnverifiedOrReconcile && n.nodeType !== 'business') {
        if (n.verificationStatus === 'CORROBORATED') return false;
      }
      if (q) {
        const match =
          n.label.toLowerCase().includes(q) ||
          n.identifier.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          (n.sourceFileName || '').toLowerCase().includes(q) ||
          (n.sourceDocumentId || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    const nodeIdSet = new Set(nodes.map((n) => n.id));
    const edges = baseEdges.filter((e) => {
      if (!nodeIdSet.has(e.source) || !nodeIdSet.has(e.target)) return false;
      if (relationshipFilter !== 'all' && e.relationship !== relationshipFilter) return false;
      if (onlyUnverifiedOrReconcile && e.verificationStatus === 'CORROBORATED') {
        // Keep edges touching unverified nodes so context stays clear
        const srcNode = nodes.find((n) => n.id === e.source);
        const tgtNode = nodes.find((n) => n.id === e.target);
        if (
          srcNode?.verificationStatus === 'CORROBORATED' &&
          tgtNode?.verificationStatus === 'CORROBORATED'
        ) {
          return false;
        }
      }
      return true;
    });

    return { nodes, edges };
  }, [
    baseNodes,
    baseEdges,
    entitySearch,
    categoryFilter,
    entityTypeFilter,
    statusFilter,
    relationshipFilter,
    onlyUnverifiedOrReconcile,
  ]);

  const allRelationships = useMemo(
    () => Array.from(new Set(baseEdges.map((e) => e.relationship))).sort(),
    [baseEdges]
  );

  const presentEntityTypes = useMemo(() => {
    const types = new Set(baseNodes.map((n) => n.nodeType));
    return (Object.keys(NODE_STYLE_META) as GraphNodeType[]).filter(
      (k) => types.size === 0 || types.has(k)
    );
  }, [baseNodes]);

  const positionedNodes = useMemo(
    () =>
      buildDeterministicGraphLayout(
        filteredData.nodes,
        filteredData.edges,
        activeMode,
        savedNodePositions
      ),
    [filteredData.nodes, filteredData.edges, activeMode, savedNodePositions]
  );

  // Build Cytoscape elements with deterministic NetworkX-compatible preset coordinates
  useEffect(() => {
    if (!containerRef.current) return;

    if (positionedNodes.length === 0) {
      if (cyRef.current) {
        cyRef.current.destroy();
        cyRef.current = null;
      }
      return;
    }

    const elements: ElementDefinition[] = [
      ...positionedNodes.map((n) => {
        const meta = getNodeStyleMeta(n.nodeType);
        const amountLine = n.amount !== undefined ? `\n${formatINR(n.amount)}` : '';
        return {
          data: {
            id: n.id,
            label: `${n.label}${amountLine}`,
            nodeType: n.nodeType,
            bgColor: meta.bg,
            borderColor:
              n.verificationStatus === 'CONTRADICTED' || n.verificationStatus === 'POSSIBLE_ANOMALY'
                ? '#DC4545'
                : n.verificationStatus === 'REQUIRES_MANUAL_REVIEW' ||
                    n.verificationStatus === 'REQUIRES_RECONCILIATION'
                  ? '#D99124'
                  : meta.border,
            textColor: meta.darkText ? '#17231E' : '#FFFFFF',
            shape: meta.shape,
            verificationStatus: n.verificationStatus,
          },
          position: { x: n.position.x, y: n.position.y },
        };
      }),
      ...filteredData.edges.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.amount ? `${e.relationship} · ${formatINR(e.amount)}` : e.relationship,
          relationship: e.relationship,
          isCycle: e.isCycleEdge ? 'true' : 'false',
          isDiscrepancy: e.isDiscrepancyEdge ? 'true' : 'false',
          verificationStatus: e.verificationStatus,
        },
      })),
    ];

    if (cyRef.current) {
      cyRef.current.destroy();
      cyRef.current = null;
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.3,
      maxZoom: 2.5,
      wheelSensitivity: 0.25,
      style: [
        {
          selector: 'node',
          style: {
            shape: 'data(shape)' as any,
            'background-color': 'data(bgColor)',
            'border-width': 2,
            'border-color': 'data(borderColor)',
            color: 'data(textColor)',
            label: 'data(label)',
            'font-family': 'DM Sans, sans-serif',
            'font-size': 10.5,
            'font-weight': 600,
            'text-valign': 'center',
            'text-halign': 'center',
            'text-wrap': 'wrap',
            'text-max-width': '122px',
            width: 'label',
            height: 'label',
            padding: '11px',
            'overlay-opacity': 0,
            'transition-property': 'opacity, border-width, border-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'node[nodeType = "business"]',
          style: {
            'font-size': 12.5,
            'font-weight': 700,
            padding: '16px',
            'border-width': 2.5,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.7,
            'line-color': '#9FB6A7',
            'target-arrow-color': '#9FB6A7',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 0.85,
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-family': 'JetBrains Mono, monospace',
            'font-size': 9,
            color: '#4B5D54',
            'text-background-color': '#F7FAF8',
            'text-background-opacity': 0.92,
            'text-background-padding': '3px',
            'text-background-shape': 'roundrectangle',
            'text-rotation': 'autorotate',
            'transition-property': 'opacity, line-color, width',
            'transition-duration': 180,
          },
        },
        {
          selector: 'edge[verificationStatus = "CORROBORATED"]',
          style: {
            'line-color': '#248451',
            'target-arrow-color': '#248451',
          },
        },
        {
          selector: 'edge[verificationStatus = "REQUIRES_MANUAL_REVIEW"], edge[verificationStatus = "REQUIRES_RECONCILIATION"]',
          style: {
            'line-color': '#D99124',
            'target-arrow-color': '#D99124',
            'line-style': 'dashed',
            width: 2.2,
          },
        },
        {
          selector: 'edge[isDiscrepancy = "true"]',
          style: {
            'line-color': '#DC4545',
            'target-arrow-color': '#DC4545',
            width: 2.5,
            color: '#B52B2B',
          },
        },
        {
          selector: 'edge[isCycle = "true"]',
          style: {
            'line-color': '#DC4545',
            'target-arrow-color': '#DC4545',
            width: 2.8,
            'line-style': 'solid',
            color: '#B52B2B',
          },
        },
        {
          selector: '.faded',
          style: {
            opacity: 0.18,
          },
        },
        {
          selector: '.highlighted',
          style: {
            opacity: 1,
            'border-width': 3.5,
            'border-color': '#176B45',
            'z-index': 20,
          },
        },
        {
          selector: 'edge.highlighted',
          style: {
            opacity: 1,
            width: 3.2,
            'z-index': 20,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-width': 4,
            'border-color': '#104B32',
          },
        },
      ],
      layout: {
        name: 'preset',
        fit: true,
        padding: 44,
        animate: false,
      },
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      const found = filteredData.nodes.find((n) => n.id === id) || null;
      setSelectedEdge(null);
      setSelectedNode(found);
      setCollapsedBranchMode(false);

      cy.elements().removeClass('faded highlighted');
      const neighborhood = evt.target.closedNeighborhood();
      cy.elements().not(neighborhood).addClass('faded');
      neighborhood.addClass('highlighted');
    });

    cy.on('tap', 'edge', (evt) => {
      const id = evt.target.id();
      const found = filteredData.edges.find((e) => e.id === id) || null;
      setSelectedNode(null);
      setSelectedEdge(found);

      cy.elements().removeClass('faded highlighted');
      const related = evt.target.connectedNodes().union(evt.target);
      cy.elements().not(related).addClass('faded');
      related.addClass('highlighted');
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        setSelectedNode(null);
        setSelectedEdge(null);
        setCollapsedBranchMode(false);
        cy.elements().removeClass('faded highlighted');
        cy.elements().style('display', 'element');
      }
    });

    const initialPosById = new Map<string, { x: number; y: number }>(
      positionedNodes.map((n) => [n.id, n.position])
    );

    const markPositionsChanged = () => {
      const nextMap: NodePositionMap = {};
      let moved = false;
      cy.nodes().forEach((node) => {
        const pos = node.position();
        const rx = Math.round(pos.x * 10) / 10;
        const ry = Math.round(pos.y * 10) / 10;
        nextMap[node.id()] = { x: rx, y: ry };
        const orig = initialPosById.get(node.id());
        if (!orig || Math.abs(orig.x - rx) >= 0.5 || Math.abs(orig.y - ry) >= 0.5) {
          moved = true;
        }
      });
      pendingPositionsRef.current = nextMap;
      if (moved) {
        setHasUnsavedPositions(true);
        setJustSavedLayout(false);
      }
    };

    cy.on('drag', 'node', () => {
      setHasUnsavedPositions(true);
      setJustSavedLayout(false);
    });

    cy.on('dragfree', 'node', () => {
      markPositionsChanged();
    });

    cyRef.current = cy;
    setHasUnsavedPositions(false);

    setTimeout(() => {
      if (cyRef.current) {
        cyRef.current.resize();
        cyRef.current.fit(undefined, 36);
      }
    }, 40);

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [positionedNodes, filteredData.edges, filteredData.nodes, activeMode]);

  // Apply external highlight from Findings, Simulation, or AI Investigator
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.elements().removeClass('faded highlighted');
    cy.elements().style('display', 'element');

    if (graphHighlight.nodeIds.length === 0 && graphHighlight.edgeIds.length === 0) return;

    const matchedNodes = cy.nodes().filter((n) => graphHighlight.nodeIds.includes(n.id()));
    const matchedEdges = cy.edges().filter((e) => graphHighlight.edgeIds.includes(e.id()));
    const targetGroup = matchedNodes.union(matchedEdges).union(matchedEdges.connectedNodes());

    if (targetGroup.length > 0) {
      cy.elements().not(targetGroup).addClass('faded');
      targetGroup.addClass('highlighted');
      cy.animate({
        fit: { eles: targetGroup, padding: 65 },
        duration: 280,
      });
    }
  }, [graphHighlight, activeMode, filteredData]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.max(0.3, Math.min(2.5, cy.zoom() * factor)),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 36);
  };

  const handleSavePositions = async () => {
    const cy = cyRef.current;
    if (!cy) return;
    const captured: NodePositionMap = {};
    cy.nodes().forEach((node) => {
      const pos = node.position();
      captured[node.id()] = {
        x: Math.round(pos.x * 10) / 10,
        y: Math.round(pos.y * 10) / 10,
      };
    });
    const toSave = Object.keys(captured).length > 0 ? captured : pendingPositionsRef.current;
    await saveGraphPositions(toSave);
    setHasUnsavedPositions(false);
    setJustSavedLayout(true);
    setTimeout(() => setJustSavedLayout(false), 2400);
  };

  const handleResetLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    clearGraphHighlight();
    setSelectedNode(null);
    setSelectedEdge(null);
    setCollapsedBranchMode(false);
    setHasUnsavedPositions(false);
    setJustSavedLayout(false);
    resetSavedGraphPositions();
    cy.elements().removeClass('faded highlighted');
    cy.elements().style('display', 'element');
    const canonicalById = new Map<string, { x: number; y: number }>();
    filteredData.nodes.forEach((n, idx) => {
      canonicalById.set(n.id, getCanonicalPositionForNode(n.id, idx, n.nodeType));
    });
    cy.layout({
      name: 'preset',
      positions: (node: any) => canonicalById.get(node.id()) || { x: 0, y: 0 },
      fit: true,
      padding: 44,
      animate: true,
      animationDuration: 260,
    }).run();
  };

  const handleHighlightCycles = () => {
    if (activeMode !== 'transactions' && !forcedMode) {
      setGraphMode('transactions');
    }
    const cycleEdgeIds = transactionEdges.filter((e) => e.isCycleEdge).map((e) => e.id);
    const cycleNodeIds = Array.from(
      new Set(
        transactionEdges
          .filter((e) => e.isCycleEdge)
          .flatMap((e) => [e.source, e.target])
      )
    );
    setGraphHighlight({
      nodeIds: cycleNodeIds,
      edgeIds: cycleEdgeIds,
      reasonLabel:
        detectedCycles.length > 0
          ? `Circular path (${detectedCycles.length} loop detected): inspect counterparties`
          : 'No directed circular loops detected in current uploaded documents',
      source: 'cycle',
    });
  };

  const handleToggleCollapseBranch = () => {
    const cy = cyRef.current;
    if (!cy || !selectedNode) return;
    if (collapsedBranchMode) {
      cy.elements().style('display', 'element');
      setCollapsedBranchMode(false);
      cy.fit(undefined, 40);
    } else {
      const nodeEle = cy.getElementById(selectedNode.id);
      const neighborhood = nodeEle.closedNeighborhood();
      cy.elements().not(neighborhood).style('display', 'none');
      setCollapsedBranchMode(true);
      cy.fit(neighborhood, 60);
    }
  };

  const openOriginalProofById = (docId?: string) => {
    if (!docId) return;
    const doc = documents.find((d) => d.id === docId);
    if (doc) setPreviewProofDoc(doc);
  };

  const connectedEntitiesForSelected = useMemo(() => {
    if (!selectedNode) return [];
    return baseEdges
      .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
      .map((e) => {
        const otherId = e.source === selectedNode.id ? e.target : e.source;
        const otherNode = baseNodes.find((n) => n.id === otherId);
        return {
          edge: e,
          otherNode,
          direction: e.source === selectedNode.id ? 'outgoing' : 'incoming',
        };
      });
  }, [selectedNode, baseEdges, baseNodes]);

  return (
    <div
      className={`bg-white border border-[#DCE7DF] rounded-xl flex flex-col overflow-hidden relative ${heightClass}`}
    >
      {/* Compact Single-Row Graph Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-[#DCE7DF] bg-white flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
        {/* Title + Mode Selector */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <h2 className="font-display font-semibold text-[14px] text-[#17231E] leading-tight whitespace-nowrap">
              {activeMode === 'evidence'
                ? 'MSME Evidence Knowledge Graph'
                : 'Financial Transaction Graph'}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#64746B] mt-0.5">
              <span>
                Built from{' '}
                <strong className="text-[#17231E] font-mono tabular-nums">
                  {documents.length}
                </strong>{' '}
                {activeWorkspace.isDemo ? 'demo' : 'submitted'} doc
                {documents.length === 1 ? '' : 's'} ·{' '}
                <span className="font-mono tabular-nums">{baseNodes.length}</span> nodes ·{' '}
                <span className="font-mono tabular-nums">{baseEdges.length}</span> edges
              </span>
              {activeWorkspace.isDemo && (
                <button
                  type="button"
                  onClick={() => setActiveWorkspaceId('new_msme_application')}
                  className="text-[#176B45] hover:text-[#104B32] font-medium underline underline-offset-2 whitespace-nowrap"
                >
                  Start empty workspace
                </button>
              )}
            </div>
          </div>

          {!forcedMode && (
            <div className="inline-flex items-center p-0.5 bg-[#F0F5F1] border border-[#DCE7DF] rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => {
                  setGraphMode('evidence');
                  setSelectedNode(null);
                  setSelectedEdge(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeMode === 'evidence'
                    ? 'bg-white text-[#104B32] shadow-xs font-semibold'
                    : 'text-[#64746B] hover:text-[#17231E]'
                }`}
              >
                Evidence Network
              </button>
              <button
                type="button"
                onClick={() => {
                  setGraphMode('transactions');
                  setSelectedNode(null);
                  setSelectedEdge(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeMode === 'transactions'
                    ? 'bg-white text-[#104B32] shadow-xs font-semibold'
                    : 'text-[#64746B] hover:text-[#17231E]'
                }`}
              >
                Transactions
              </button>
            </div>
          )}
        </div>

        {/* Search, MSME Category / Entity Filters & Zoom Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#64746B] absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={entitySearch}
              onChange={(e) => setEntitySearch(e.target.value)}
              placeholder="Search entity or doc..."
              className="h-8 w-36 pl-7 pr-2 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg text-[#17231E] placeholder:text-[#64746B] focus:outline-none focus:border-[#176B45]"
            />
          </div>

          <select
            aria-label="Filter by MSME document category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-8 px-2 text-xs bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg text-[#17231E] focus:outline-none focus:border-[#176B45] max-w-[160px]"
          >
            <option value="all">All categories</option>
            {MSME_DOCUMENT_CATEGORIES.map((cat) => (
              <option key={cat.category} value={cat.category}>
                {cat.sectionCode}. {cat.shortTitle}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyUnverifiedOrReconcile((v) => !v)}
            className={`h-8 px-2.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              onlyUnverifiedOrReconcile
                ? 'bg-[#FDF7ED] border-[#D99124] text-[#9A6310]'
                : 'bg-[#F7FAF8] border-[#DCE7DF] text-[#17231E] hover:bg-[#F0F5F1]'
            }`}
            title="Show only unverified or reconciliation-needed entities"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-[#D99124]" />
            <span className="hidden md:inline">Reconcile / Unverified</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setFilterPopoverOpen((v) => !v)}
              className={`h-8 px-2.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                activeFilterCount > 0
                  ? 'bg-[#DDEFE3] border-[#176B45] text-[#104B32]'
                  : 'bg-[#F7FAF8] border-[#DCE7DF] text-[#17231E] hover:bg-[#F0F5F1]'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {filterPopoverOpen && (
              <div className="absolute right-0 top-9 w-72 bg-white border border-[#DCE7DF] rounded-xl shadow-lg p-3 z-40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#17231E]">Graph Filters</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('all');
                      setEntityTypeFilter('all');
                      setStatusFilter('all');
                      setRelationshipFilter('all');
                      setOnlyUnverifiedOrReconcile(false);
                    }}
                    className="text-[11px] text-[#176B45] hover:underline"
                  >
                    Reset all
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] text-[#64746B] mb-1">Entity Type</label>
                  <select
                    value={entityTypeFilter}
                    onChange={(e) => setEntityTypeFilter(e.target.value)}
                    className="w-full h-8 px-2 text-xs border border-[#DCE7DF] rounded-lg bg-[#F7FAF8]"
                  >
                    <option value="all">All entity types ({presentEntityTypes.length})</option>
                    {presentEntityTypes.map((k) => (
                      <option key={k} value={k}>
                        {NODE_STYLE_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#64746B] mb-1">Relationship</label>
                  <select
                    value={relationshipFilter}
                    onChange={(e) => setRelationshipFilter(e.target.value)}
                    className="w-full h-8 px-2 text-xs border border-[#DCE7DF] rounded-lg bg-[#F7FAF8]"
                  >
                    <option value="all">All relationships</option>
                    {allRelationships.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#64746B] mb-1">Verification Status</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full h-8 px-2 text-xs border border-[#DCE7DF] rounded-lg bg-[#F7FAF8]"
                  >
                    <option value="all">All statuses</option>
                    {Object.entries(STATUS_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleHighlightCycles}
            className="h-8 px-2.5 text-xs font-medium rounded-lg border border-[#DCE7DF] bg-[#F7FAF8] hover:bg-[#F0F5F1] text-[#17231E] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            title="Highlight detected circular transaction paths"
          >
            <GitFork className="w-3.5 h-3.5 text-[#DC4545]" />
            <span className="hidden sm:inline">Cycles ({detectedCycles.length})</span>
          </button>

          {hasUnsavedPositions && (
            <button
              type="button"
              onClick={handleSavePositions}
              className="h-8 px-3 text-xs font-semibold rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title="Save adjusted node positions across all graph views"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          )}

          {justSavedLayout && !hasUnsavedPositions && (
            <span className="h-8 px-2.5 text-xs font-semibold text-[#248451] inline-flex items-center gap-1 whitespace-nowrap">
              <Check className="w-3.5 h-3.5" />
              <span>Saved</span>
            </span>
          )}

          <div className="inline-flex items-center border border-[#DCE7DF] rounded-lg overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => handleZoom(1.22)}
              className="h-8 w-8 flex items-center justify-center text-[#17231E] hover:bg-[#F0F5F1] border-r border-[#DCE7DF]"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.82)}
              className="h-8 w-8 flex items-center justify-center text-[#17231E] hover:bg-[#F0F5F1] border-r border-[#DCE7DF]"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              className="h-8 w-8 flex items-center justify-center text-[#17231E] hover:bg-[#F0F5F1] border-r border-[#DCE7DF]"
              title="Fit graph"
              aria-label="Fit graph"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetLayout}
              className="h-8 w-8 flex items-center justify-center text-[#17231E] hover:bg-[#F0F5F1]"
              title="Reset layout to default positions"
              aria-label="Reset layout"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Active Highlight Context Banner */}
      {graphHighlight.reasonLabel && (
        <div className="px-3.5 py-1.5 bg-[#F0F5F1] border-b border-[#DCE7DF] flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-[#104B32] font-medium min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-[#176B45] shrink-0" />
            <span className="truncate">{graphHighlight.reasonLabel}</span>
          </div>
          <button
            type="button"
            onClick={clearGraphHighlight}
            className="text-[11px] font-medium text-[#64746B] hover:text-[#17231E] inline-flex items-center gap-1 shrink-0"
          >
            Clear highlight
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Cytoscape Interactive Canvas or Empty State */}
      <div className="relative flex-1 min-h-[420px] bg-[#FAFDFB]">
        {baseNodes.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#F0F5F1] border border-[#DCE7DF] flex items-center justify-center text-[#176B45] mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <h3 className="font-display font-semibold text-base text-[#17231E]">
              No Evidence Nodes Yet
            </h3>
            <p className="text-xs text-[#64746B] max-w-md mt-1 leading-relaxed">
              EvidenceOS constructs the lending graph strictly from verified uploaded documents.
              Upload Financial Statements, Bank Statements, GST Returns, Invoices, Registration
              Certificates, or Credit Reports to populate this graph automatically.
            </p>
            <button
              type="button"
              onClick={() => setActivePage('document-upload')}
              className="mt-4 px-4 py-2 rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload MSME Documents</span>
            </button>
          </div>
        ) : (
          <>
            <div
              ref={containerRef}
              className="absolute inset-0 w-full h-full"
              aria-label="Interactive MSME financial evidence network graph canvas"
            />

            {/* Compact Bottom-Left Legend */}
            <div className="absolute bottom-3 left-3 bg-white/95 border border-[#DCE7DF] rounded-lg px-3 py-2 text-[11px] text-[#64746B] pointer-events-auto max-w-[92%] z-10">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-[#17231E]">
                  Nodes ({filteredData.nodes.length}) · Edges ({filteredData.edges.length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#104B32] inline-block" />
                  MSME Business
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#176B45] inline-block" />
                  Counterparties &amp; Lenders
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs border border-[#176B45] bg-white inline-block" />
                  Statements / GST / Invoices
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-[#248451] inline-block" />
                  Corroborated
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-[#D99124] inline-block border-t border-dashed border-[#D99124]" />
                  Reconciliation / Review
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-0.5 bg-[#DC4545] inline-block" />
                  Discrepancy / Cycle
                </span>
              </div>
            </div>
          </>
        )}

        {/* Node or Edge Provenance Slide-Over Inspector */}
        {(selectedNode || selectedEdge) && (
          <div className="absolute top-3 right-3 bottom-3 w-80 max-w-[calc(100%-24px)] bg-white border border-[#DCE7DF] rounded-xl shadow-md flex flex-col overflow-hidden z-20">
            <div className="px-3.5 py-2.5 border-b border-[#DCE7DF] bg-[#F7FAF8] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#64746B]">
                  {selectedNode
                    ? getNodeStyleMeta(selectedNode.nodeType).label
                    : `Relationship · ${selectedEdge?.relationship}`}
                </div>
                <div className="font-display font-semibold text-sm text-[#17231E] truncate">
                  {selectedNode ? selectedNode.label : selectedEdge?.id}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedNode(null);
                  setSelectedEdge(null);
                  setCollapsedBranchMode(false);
                  cyRef.current?.elements().removeClass('faded highlighted');
                  cyRef.current?.elements().style('display', 'element');
                }}
                className="p-1 text-[#64746B] hover:text-[#17231E] rounded"
                aria-label="Close inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              {selectedNode && (
                <>
                  <div className="grid grid-cols-2 gap-2 pb-3 border-b border-[#DCE7DF]">
                    <div>
                      <div className="text-[11px] text-[#64746B]">Identifier</div>
                      <div className="font-mono-num font-medium text-[#17231E] mt-0.5 break-all">
                        {selectedNode.identifier}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#64746B]">Verification</div>
                      <div
                        className="font-semibold mt-0.5"
                        style={{ color: getStatusMeta(selectedNode.verificationStatus).color }}
                      >
                        {getStatusMeta(selectedNode.verificationStatus).label}
                      </div>
                    </div>
                    {selectedNode.amount !== undefined && (
                      <div>
                        <div className="text-[11px] text-[#64746B]">Extracted Value</div>
                        <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
                          {selectedNode.extractedValue || formatINR(selectedNode.amount)}
                        </div>
                      </div>
                    )}
                    {selectedNode.confidenceLevel !== undefined && (
                      <div>
                        <div className="text-[11px] text-[#64746B]">Confidence</div>
                        <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
                          {selectedNode.confidenceLevel}%
                        </div>
                      </div>
                    )}
                    {selectedNode.reportingPeriod && (
                      <div>
                        <div className="text-[11px] text-[#64746B]">Reporting Period</div>
                        <div className="font-mono-num text-[#17231E] mt-0.5">
                          {selectedNode.reportingPeriod}
                        </div>
                      </div>
                    )}
                    {selectedNode.date && (
                      <div>
                        <div className="text-[11px] text-[#64746B]">Document Date</div>
                        <div className="font-mono-num text-[#17231E] mt-0.5">{selectedNode.date}</div>
                      </div>
                    )}
                  </div>

                  {/* Section 6: Full Evidence Provenance */}
                  <div className="space-y-1.5 pb-3 border-b border-[#DCE7DF]">
                    <div className="text-[11px] font-semibold text-[#17231E]">
                      Evidence Provenance
                    </div>
                    <div className="space-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#64746B]">Document ID</span>
                        <span className="font-mono-num font-semibold text-[#104B32]">
                          {selectedNode.sourceDocumentId || 'Derived'}
                        </span>
                      </div>
                      {selectedNode.sourceFileName && (
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[#64746B] shrink-0">Source File</span>
                          <span className="font-medium text-[#17231E] text-right truncate">
                            {selectedNode.sourceFileName}
                          </span>
                        </div>
                      )}
                      {selectedNode.documentCategory && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#64746B]">Category</span>
                          <span className="font-medium text-[#17231E]">
                            {getCategoryShortLabel(selectedNode.documentCategory)}
                          </span>
                        </div>
                      )}
                      {selectedNode.sourcePage !== undefined && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#64746B]">Page Number</span>
                          <span className="font-mono-num text-[#17231E]">
                            Page {selectedNode.sourcePage}
                          </span>
                        </div>
                      )}
                      {selectedNode.extractionTimestamp && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#64746B]">Extracted At</span>
                          <span className="font-mono-num text-[#17231E]">
                            {selectedNode.extractionTimestamp.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                      )}
                      {selectedNode.sourceDocumentIds && selectedNode.sourceDocumentIds.length > 1 && (
                        <div className="flex items-start justify-between gap-2 pt-0.5">
                          <span className="text-[#64746B] shrink-0">Corroborated By</span>
                          <span className="font-mono-num text-[#176B45] text-right">
                            {selectedNode.sourceDocumentIds.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {selectedNode.metadata && Object.keys(selectedNode.metadata).length > 0 && (
                    <div className="space-y-1 pb-3 border-b border-[#DCE7DF]">
                      <div className="text-[11px] font-semibold text-[#17231E]">Entity Attributes</div>
                      {Object.entries(selectedNode.metadata).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#64746B] capitalize">
                            {k.replace(/([A-Z])/g, ' $1')}
                          </span>
                          <span className="font-medium text-[#17231E] text-right">{v}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Linked OCR Billing Header & Line-Item Drill-Down */}
                  {selectedNode.sourceDocumentId && (() => {
                    const srcDoc = documents.find((d) => d.id === selectedNode.sourceDocumentId);
                    if (!srcDoc) return null;
                    const labelLower = selectedNode.label.toLowerCase();
                    const matchingRecords = srcDoc.records
                      .filter((r) => {
                        if (selectedNode.nodeType === 'customer' || selectedNode.nodeType === 'supplier' || selectedNode.nodeType === 'lender') {
                          const cp = (r.counterparty || '').toLowerCase();
                          const ev = (r.evidenceText || '').toLowerCase();
                          const fl = (r.fieldLabel || '').toLowerCase();
                          const stem = labelLower.split('·')[0].trim();
                          return (
                            (stem.length >= 3 && (cp.includes(stem) || ev.includes(stem) || fl.includes(stem))) ||
                            (cp.length >= 3 && labelLower.includes(cp))
                          );
                        }
                        return true;
                      })
                      .slice(0, 6);

                    return (
                      <div className="space-y-1.5 pb-3 border-b border-[#DCE7DF]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#17231E]">
                            OCR Line-Item Citations
                          </span>
                          <span className="text-[10px] font-mono-num text-[#64746B]">
                            {srcDoc.ocrReport?.totalPages || srcDoc.pageCount}p · {srcDoc.records.length} rows
                          </span>
                        </div>
                        {(srcDoc.ocrReport?.issuerBusinessName || srcDoc.ocrReport?.billedToName) && (
                          <div className="text-[11px] text-[#42524A] bg-[#F7FAF8] border border-[#DCE7DF] rounded px-2 py-1 space-y-0.5">
                            {srcDoc.ocrReport.issuerBusinessName && (
                              <div className="truncate">
                                <span className="text-[#64746B]">Issuer: </span>
                                <strong className="text-[#17231E]">{srcDoc.ocrReport.issuerBusinessName}</strong>
                              </div>
                            )}
                            {srcDoc.ocrReport.billedToName && (
                              <div className="truncate">
                                <span className="text-[#64746B]">Billed To: </span>
                                <strong className="text-[#17231E]">{srcDoc.ocrReport.billedToName}</strong>
                              </div>
                            )}
                          </div>
                        )}
                        {matchingRecords.length > 0 && (
                          <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                            {matchingRecords.map((rec) => (
                              <div
                                key={rec.recordId}
                                className="p-1.5 rounded bg-[#FAFDFB] border border-[#DCE7DF] text-[10.5px]"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-medium text-[#17231E] truncate">
                                    {rec.fieldLabel}
                                  </span>
                                  <span className="font-mono-num font-semibold text-[#104B32] shrink-0">
                                    {rec.correctedValue || rec.normalizedValue || '—'}
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#64746B] font-mono-num flex items-center justify-between gap-2 mt-0.5">
                                  <span className="truncate">{rec.counterparty || rec.recordId}</span>
                                  <span className="shrink-0">p.{rec.pageNumber}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Actions: Preview Original Proof + Open Verification + Isolate Branch */}
                  <div className="space-y-1.5">
                    {selectedNode.sourceDocumentId && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => openOriginalProofById(selectedNode.sourceDocumentId)}
                          className="py-1.5 px-2 rounded-lg border border-[#176B45] bg-[#F0F5F1] hover:bg-[#DDEFE3] text-[#104B32] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Proof</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openDocumentInVerification(selectedNode.sourceDocumentId!)}
                          className="py-1.5 px-2 rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white font-medium inline-flex items-center justify-center gap-1 transition-colors"
                        >
                          <span>Verify Doc</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleCollapseBranch}
                      className="w-full py-1.5 px-2.5 rounded-lg border border-[#DCE7DF] bg-[#F7FAF8] hover:bg-[#F0F5F1] text-[#17231E] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Minimize2 className="w-3.5 h-3.5 text-[#176B45]" />
                      <span>{collapsedBranchMode ? 'Expand full graph' : 'Isolate entity branch'}</span>
                    </button>
                  </div>

                  {/* Connected Entities */}
                  <div>
                    <div className="text-[11px] font-semibold text-[#17231E] mb-1.5">
                      Connected Relationships ({connectedEntitiesForSelected.length})
                    </div>
                    <div className="space-y-1.5">
                      {connectedEntitiesForSelected.map(({ edge, otherNode, direction }) => (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => {
                            if (otherNode) {
                              setSelectedNode(otherNode);
                              const targetEle = cyRef.current?.getElementById(otherNode.id);
                              if (targetEle && cyRef.current) {
                                cyRef.current.elements().removeClass('faded highlighted');
                                const hood = targetEle.closedNeighborhood();
                                cyRef.current.elements().not(hood).addClass('faded');
                                hood.addClass('highlighted');
                              }
                            }
                          }}
                          className="w-full p-2 rounded-lg border border-[#DCE7DF] hover:border-[#176B45] bg-[#FAFDFB] text-left transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num text-[10px] font-semibold text-[#176B45]">
                              {direction === 'outgoing' ? '→ ' : '← '}
                              {edge.relationship}
                            </span>
                            {edge.amount !== undefined && (
                              <span className="font-mono-num text-[11px] font-semibold text-[#17231E]">
                                {formatINR(edge.amount)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 mt-0.5">
                            <span className="font-medium text-[#17231E] truncate">
                              {otherNode?.label || edge.target}
                            </span>
                            <ChevronRight className="w-3 h-3 text-[#64746B] shrink-0" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {selectedEdge && (
                <>
                  <div className="space-y-2 pb-3 border-b border-[#DCE7DF]">
                    <div className="text-[#17231E] leading-relaxed">{selectedEdge.description}</div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <div className="text-[11px] text-[#64746B]">Status</div>
                        <div
                          className="font-semibold mt-0.5"
                          style={{ color: getStatusMeta(selectedEdge.verificationStatus).color }}
                        >
                          {getStatusMeta(selectedEdge.verificationStatus).label}
                        </div>
                      </div>
                      {selectedEdge.amount !== undefined && (
                        <div>
                          <div className="text-[11px] text-[#64746B]">Extracted Value</div>
                          <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
                            {selectedEdge.extractedValue || formatINR(selectedEdge.amount)}
                          </div>
                        </div>
                      )}
                      {selectedEdge.confidenceLevel !== undefined && (
                        <div>
                          <div className="text-[11px] text-[#64746B]">Confidence</div>
                          <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
                            {selectedEdge.confidenceLevel}%
                          </div>
                        </div>
                      )}
                      {selectedEdge.reportingPeriod && (
                        <div>
                          <div className="text-[11px] text-[#64746B]">Reporting Period</div>
                          <div className="font-mono-num text-[#17231E] mt-0.5">
                            {selectedEdge.reportingPeriod}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {selectedEdge.reconciliationFactors &&
                    selectedEdge.reconciliationFactors.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-[#FDF7ED] border border-[#D99124]/30 space-y-1">
                        <div className="text-[11px] font-semibold text-[#9A6310]">
                          Reconciliation Factors to Consider (Not Proof of Fraud)
                        </div>
                        <ul className="list-disc pl-4 text-[11px] text-[#64746B] space-y-0.5">
                          {selectedEdge.reconciliationFactors.map((factor) => (
                            <li key={factor}>{factor}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#17231E]">
                      Relationship Provenance
                    </div>
                    <div className="text-[11px] text-[#64746B] space-y-1">
                      <div>
                        Source Document:{' '}
                        <span className="font-mono-num font-medium text-[#17231E]">
                          {selectedEdge.sourceDocumentId}
                          {selectedEdge.sourcePage ? ` (p.${selectedEdge.sourcePage})` : ''}
                        </span>
                      </div>
                      {selectedEdge.sourceFileName && (
                        <div>
                          File:{' '}
                          <span className="font-medium text-[#17231E]">
                            {selectedEdge.sourceFileName}
                          </span>
                        </div>
                      )}
                      {selectedEdge.documentCategory && (
                        <div>
                          Category:{' '}
                          <span className="font-medium text-[#17231E]">
                            {getCategoryShortLabel(selectedEdge.documentCategory)}
                          </span>
                        </div>
                      )}
                      {selectedEdge.extractedRecordId && (
                        <div>
                          Extracted Record:{' '}
                          <span className="font-mono-num font-medium text-[#17231E]">
                            {selectedEdge.extractedRecordId}
                          </span>
                        </div>
                      )}
                      <div>
                        Matching Method:{' '}
                        <span className="font-mono-num text-[#17231E]">
                          {selectedEdge.matchingMethod}
                        </span>
                      </div>
                      <div className="pt-1 text-[#17231E] leading-relaxed">
                        {selectedEdge.matchRationale}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => openOriginalProofById(selectedEdge.sourceDocumentId)}
                      className="py-2 px-2.5 rounded-lg border border-[#176B45] bg-[#F0F5F1] hover:bg-[#DDEFE3] text-[#104B32] font-semibold inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Proof</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openDocumentInVerification(selectedEdge.sourceDocumentId)}
                      className="py-2 px-2.5 rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white font-medium inline-flex items-center justify-center gap-1 transition-colors"
                    >
                      <span>Open Doc</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Original Document Proof Modal opened directly from Graph Inspector */}
      {previewProofDoc && (
        <OriginalDocumentModal
          document={previewProofDoc}
          onClose={() => setPreviewProofDoc(null)}
        />
      )}
    </div>
  );
}
