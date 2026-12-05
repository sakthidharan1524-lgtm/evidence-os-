/**
 * EvidenceOS — Cytoscape Branch Graph Layout, Elements & Stylesheet Builder
 *
 * Pure deterministic layout and styling utilities for rendering the
 * Coimbatore Commercial Bank transaction network in Cytoscape.js.
 */

import type cytoscape from 'cytoscape';
import type {
  BranchGraphEdge,
  BranchGraphNode,
  RiskLevel,
} from '../../../../shared/branchIntelligenceTypes';

export type LayoutMode = 'structured_clusters' | 'cose_force';

const LEGIT_CYCLE_IDS = new Set(['ACC-CBE-0109', 'ACC-CBE-0110', 'ACC-CBE-0111']);

export function getNodeColor(node: BranchGraphNode): { bg: string; border: string } {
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

export function getEdgeColor(edge: BranchGraphEdge): string {
  if (edge.edgeType === 'USES_DEVICE') return '#9333ea';
  if (edge.edgeType === 'SETTLEMENT_LINK') return '#1d4ed8';
  if (edge.status === 'REVERSED') return '#15803d';
  if (edge.isSuspicious || edge.riskScore >= 80) return '#dc2626';
  if (edge.riskScore >= 60) return '#ea580c';
  if (edge.riskScore >= 35) return '#d97706';
  return '#94a3b8';
}

export function getRiskBadgeStyle(level: RiskLevel): string {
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
export function computeStructuredClusterPositions(
  nodes: BranchGraphNode[],
  edges: BranchGraphEdge[]
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  if (nodes.length === 0) return positions;

  // Special handling for path or small ego view (<= 16 nodes)
  if (nodes.length <= 16) {
    const cx = 480;
    const cy = 320;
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
      if (n.entityType === 'merchant' || n.subType === 'merchant_settlement') {
        groupKey = 'CLU-NORM-MERCHANTS';
      } else if (n.subType === 'salary') {
        groupKey = 'CLU-NORM-SALARY';
      } else if (n.subType === 'current') {
        groupKey = 'CLU-NORM-COMMERCIAL';
      } else {
        const numericTail = Number(n.id.replace(/\D/g, '')) || 0;
        groupKey = numericTail % 2 === 0 ? 'CLU-NORM-RETAIL-A' : 'CLU-NORM-RETAIL-B';
      }
    }
    const list = clusterGroups.get(groupKey) ?? [];
    list.push(n);
    clusterGroups.set(groupKey, list);
  }

  // Order suspicious fraud clusters first (top rows), then legitimate negative control, then normal branch zones
  const activeGroups = Array.from(clusterGroups.entries())
    .filter(([, list]) => list.length > 0)
    .sort(([keyA], [keyB]) => {
      const rank = (k: string) =>
        k.startsWith('CLU-NORM') ? 2 : k === 'CLU-LEGIT-CYCLE' ? 1 : 0;
      const diff = rank(keyA) - rank(keyB);
      return diff !== 0 ? diff : keyA.localeCompare(keyB);
    });

  const cols = 4;
  const zoneWidth = 500;
  const zoneHeight = 430;

  activeGroups.forEach(([groupKey, groupNodes], groupIdx) => {
    const col = groupIdx % cols;
    const row = Math.floor(groupIdx / cols);
    const cx = col * zoneWidth + 260;
    const cy = row * zoneHeight + 225;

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

    const getCenterPriority = (node: BranchGraphNode) =>
      node.entityType === 'device'
        ? 300
        : node.entityType === 'merchant'
        ? 260
        : node.isBridgeNode
        ? 240
        : node.riskScore + (node.degree || 0) * 2;

    const sorted = [...groupNodes].sort((a, b) => getCenterPriority(b) - getCenterPriority(a));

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

export function buildCytoscapeElements(
  nodes: BranchGraphNode[],
  edges: BranchGraphEdge[]
): cytoscape.ElementDefinition[] {
  const positions = computeStructuredClusterPositions(nodes, edges);

  const cyNodes: cytoscape.ElementDefinition[] = nodes.map((n) => {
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

  const isLargeWholeBranchGraph = edges.length > 100;
  const cyEdges: cytoscape.ElementDefinition[] = edges.map((e) => ({
    data: {
      id: e.id,
      source: e.source,
      target: e.target,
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

  return [...cyNodes, ...cyEdges];
}

export function buildCytoscapeStylesheet(): cytoscape.StylesheetStyle[] {
  return [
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
  ];
}

export function buildCytoscapeLayoutConfig(layoutMode: LayoutMode): cytoscape.LayoutOptions {
  if (layoutMode === 'structured_clusters') {
    return {
      name: 'preset',
      fit: true,
      padding: 45,
    };
  }
  return {
    name: 'cose',
    animate: false,
    nodeRepulsion: () => 18000,
    idealEdgeLength: () => 110,
    edgeElasticity: () => 100,
    gravity: 0.35,
    numIter: 600,
    padding: 45,
  };
}
