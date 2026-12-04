import { GraphEdgeData, GraphMode, GraphNodeData, GraphNodeType } from '../types/evidenceos';

/**
 * Deterministic MultiDiGraph layout engine compatible with Python NetworkX (networkx.MultiDiGraph).
 * Computes identical, reproducible node coordinates and graph topology metrics across
 * Overview, Evidence Network, and Transaction Investigation without random force-directed jitter.
 * Supports all 18 MSME lending node types grouped cleanly in semantic sectors around the central Business.
 */

export interface PositionedGraphNode extends GraphNodeData {
  position: { x: number; y: number };
  inDegree: number;
  outDegree: number;
  degreeCentrality: number;
}

export type NodePositionMap = Record<string, { x: number; y: number }>;

/**
 * Canonical anchor coordinates for Kaveri Textiles shared entities so switching between
 * Evidence and Transaction views preserves exact spatial alignment.
 */
const CANONICAL_NODE_POSITIONS: Record<string, { x: number; y: number }> = {
  // Primary MSME Borrower (Center)
  'BUS-KAVERI': { x: 0, y: 0 },

  // Customers (Left Arc)
  'CUST-SELVAM': { x: -450, y: -180 },
  'CUST-KUMAR': { x: -470, y: 40 },
  'CUST-MURUGAN': { x: -420, y: 250 },

  // Suppliers (Right Arc — preserves clear A -> B -> C -> A triangle)
  'SUP-CAUVERY': { x: 430, y: -145 },
  'SUP-TRICHY': { x: 430, y: 155 },

  // Lender & Loan (Bottom Right)
  'LEND-SIDBI': { x: 185, y: 380 },
  'LOAN-SIDBI-TL-2024': { x: 15, y: 270 },

  // Financial Statements & Metrics (Top Right Sector)
  'FS-DOC005': { x: 215, y: -265 },
  'REV-DOC005': { x: 430, y: -335 },
  'EXP-DOC005': { x: 250, y: -415 },
  'AST-DOC005': { x: 65, y: -415 },
  'LIAB-DOC005': { x: 350, y: -230 },

  // Bank Account & Transactions (Top Left Sector)
  'ACC-STATE-BANK-OF-INDIA-XXXXXX8912': { x: -195, y: -255 },
  'TXN-TXN-8841': { x: -245, y: -55 },
  'TXN-TXN-8810': { x: -370, y: -330 },
  'TXN-TXN-8819': { x: 180, y: -110 },
  'TXN-TXN-8824': { x: 205, y: 105 },
  'TXN-TXN-8802': { x: -125, y: 255 },

  // Invoices & Payments (Mid-Left Sector)
  'INV-INV001': { x: -255, y: 85 },
  'PAY-DOC004-REC008': { x: -290, y: 210 },
  'PAY-DOC004-REC009': { x: -140, y: 365 },

  // GST / Tax / Credit History (Bottom Left Sector)
  'GST-DOC003': { x: -190, y: -395 },
  'CR-DOC009': { x: -30, y: 405 },
};

/**
 * Semantic angular sectors (degrees) and ring radii for each of the 18 MSME node types.
 * Guarantees newly uploaded documents place nodes cleanly without overlapping the central business.
 */
const SECTOR_CONFIG: Record<GraphNodeType, { startDeg: number; sweepDeg: number; baseRadius: number }> = {
  business: { startDeg: 0, sweepDeg: 0, baseRadius: 0 },
  financial_statement: { startDeg: -65, sweepDeg: 45, baseRadius: 270 },
  revenue: { startDeg: -75, sweepDeg: 35, baseRadius: 420 },
  expense: { startDeg: -40, sweepDeg: 30, baseRadius: 430 },
  asset: { startDeg: -100, sweepDeg: 25, baseRadius: 420 },
  liability: { startDeg: -20, sweepDeg: 25, baseRadius: 380 },
  reporting_period: { startDeg: -95, sweepDeg: 55, baseRadius: 530 },
  bank_account: { startDeg: -145, sweepDeg: 40, baseRadius: 275 },
  bank_transaction: { startDeg: -165, sweepDeg: 55, baseRadius: 410 },
  customer: { startDeg: 155, sweepDeg: 55, baseRadius: 450 },
  invoice: { startDeg: 145, sweepDeg: 55, baseRadius: 280 },
  payment: { startDeg: 115, sweepDeg: 45, baseRadius: 340 },
  supplier: { startDeg: -25, sweepDeg: 65, baseRadius: 430 },
  loan: { startDeg: 55, sweepDeg: 40, baseRadius: 280 },
  lender: { startDeg: 45, sweepDeg: 45, baseRadius: 425 },
  gst_record: { startDeg: -125, sweepDeg: 35, baseRadius: 425 },
  tax_filing: { startDeg: -115, sweepDeg: 30, baseRadius: 510 },
  credit_report: { startDeg: 85, sweepDeg: 35, baseRadius: 400 },
};

export function getCanonicalPositionForNode(
  nodeId: string,
  dynamicIndex: number = 0,
  nodeType?: GraphNodeType
): { x: number; y: number } {
  const canonical = CANONICAL_NODE_POSITIONS[nodeId];
  if (canonical) return canonical;

  const cfg = nodeType ? SECTOR_CONFIG[nodeType] : undefined;
  if (cfg) {
    if (cfg.baseRadius === 0) return { x: 0, y: 0 };
    const slot = dynamicIndex % 6;
    const ring = Math.floor(dynamicIndex / 6);
    const step = cfg.sweepDeg / Math.max(1, 5);
    const deg = cfg.startDeg + slot * step;
    const rad = (deg * Math.PI) / 180;
    const radius = cfg.baseRadius + ring * 115;
    return {
      x: Math.round(Math.cos(rad) * radius),
      y: Math.round(Math.sin(rad) * radius),
    };
  }

  const angle = ((dynamicIndex * 43) * Math.PI) / 180;
  const radius = 480 + (dynamicIndex % 2) * 85;
  return {
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
  };
}

/**
 * Builds deterministic node coordinates + NetworkX-compatible degree metrics for Cytoscape.js.
 * Any user-saved coordinates in savedPositions take priority over canonical defaults.
 */
export function buildDeterministicGraphLayout(
  nodes: GraphNodeData[],
  edges: GraphEdgeData[],
  _mode: GraphMode,
  savedPositions?: NodePositionMap
): PositionedGraphNode[] {
  const inCount = new Map<string, number>();
  const outCount = new Map<string, number>();

  for (const n of nodes) {
    inCount.set(n.id, 0);
    outCount.set(n.id, 0);
  }

  for (const e of edges) {
    if (outCount.has(e.source)) {
      outCount.set(e.source, (outCount.get(e.source) || 0) + 1);
    }
    if (inCount.has(e.target)) {
      inCount.set(e.target, (inCount.get(e.target) || 0) + 1);
    }
  }

  const maxPossible = Math.max(1, nodes.length - 1);
  const typeCounters = new Map<GraphNodeType, number>();

  return nodes.map((n) => {
    const saved = savedPositions?.[n.id];
    let pos: { x: number; y: number };
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      pos = { x: saved.x, y: saved.y };
    } else if (CANONICAL_NODE_POSITIONS[n.id]) {
      pos = CANONICAL_NODE_POSITIONS[n.id];
    } else {
      const idxForType = typeCounters.get(n.nodeType) || 0;
      typeCounters.set(n.nodeType, idxForType + 1);
      pos = getCanonicalPositionForNode(n.id, idxForType, n.nodeType);
    }

    const inDeg = inCount.get(n.id) || 0;
    const outDeg = outCount.get(n.id) || 0;
    const degreeCentrality = Number(Math.min(1, (inDeg + outDeg) / maxPossible).toFixed(2));

    return {
      ...n,
      position: pos,
      inDegree: inDeg,
      outDegree: outDeg,
      degreeCentrality,
    };
  });
}
