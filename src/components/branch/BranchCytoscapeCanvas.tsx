import React, { useEffect, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  ArrowRight,
  ExternalLink,
  Maximize2,
  RotateCcw,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BranchGraphEdge,
  BranchGraphNode,
  BranchGraphPayload,
} from '../../../shared/branchIntelligenceTypes';

interface BranchCytoscapeCanvasProps {
  graph: BranchGraphPayload | null;
  heightClass?: string;
  onSelectAccount?: (accountId: string) => void;
  onInspectTransaction?: (transactionId: string) => void;
  onExpandAccountEgo?: (accountId: string) => void;
}

export function BranchCytoscapeCanvas({
  graph,
  heightClass = 'h-[580px]',
  onSelectAccount,
  onInspectTransaction,
  onExpandAccountEgo,
}: BranchCytoscapeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  const [selectedNode, setSelectedNode] = useState<BranchGraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<BranchGraphEdge | null>(null);

  useEffect(() => {
    if (!containerRef.current || !graph) return;

    const elements: cytoscape.ElementDefinition[] = [];

    for (const n of graph.nodes) {
      const size = Math.min(54, Math.max(26, 22 + Math.sqrt(n.degree || 1) * 5));
      let bgColor = '#1E293B'; // Normal account dark slate
      let borderColor = '#10B981'; // Emerald
      let shape: string = 'ellipse';

      if (n.entityType === 'merchant') {
        shape = 'round-rectangle';
        bgColor = n.isSuspicious ? '#7F1D1D' : '#064E3B';
        borderColor = n.isSuspicious ? '#EF4444' : '#10B981';
      } else if (n.entityType === 'device') {
        shape = 'diamond';
        bgColor = n.isSuspicious ? '#78350F' : '#1E293B';
        borderColor = n.isSuspicious ? '#F59E0B' : '#64748B';
      } else {
        // Account node
        if (n.riskLevel === 'Critical') {
          bgColor = '#7F1D1D';
          borderColor = '#EF4444';
        } else if (n.riskLevel === 'High') {
          bgColor = '#78350F';
          borderColor = '#F59E0B';
        } else if (n.riskLevel === 'Medium') {
          bgColor = '#1E3A8A';
          borderColor = '#3B82F6';
        } else {
          bgColor = '#0F172A';
          borderColor = '#10B981';
        }
      }

      if (n.isSimulated) {
        borderColor = '#A855F7';
      }

      elements.push({
        data: {
          id: n.id,
          label: n.label,
          bgColor,
          borderColor,
          shape,
          size,
          borderWidth: n.isBridgeNode || n.isSuspicious ? 3.5 : 2,
          rawNode: n,
        },
      });
    }

    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    for (const e of graph.edges) {
      if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue;
      const width = Math.min(5.5, Math.max(1.4, Math.log10(Math.max(1000, e.amount)) - 1.8));
      const lineColor = e.isSimulated
        ? '#A855F7'
        : e.isSuspicious
        ? '#EF4444'
        : e.edgeType === 'USES_DEVICE'
        ? '#F59E0B'
        : '#10B981';

      elements.push({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          lineColor,
          width,
          lineStyle: e.edgeType === 'USES_DEVICE' ? 'dashed' : 'solid',
          rawEdge: e,
        },
      });
    }

    if (cyRef.current) {
      cyRef.current.destroy();
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.25,
      maxZoom: 3.0,
      wheelSensitivity: 0.2,
      style: [
        {
          selector: 'node',
          style: {
            shape: 'data(shape)' as any,
            width: 'data(size)',
            height: 'data(size)',
            'background-color': 'data(bgColor)',
            'border-color': 'data(borderColor)',
            'border-width': 'data(borderWidth)',
            label: 'data(label)',
            color: '#F8FAFC',
            'font-size': 9,
            'font-family': 'JetBrains Mono, monospace',
            'text-wrap': 'wrap',
            'text-max-width': '92px',
            'text-valign': 'bottom',
            'text-halign': 'center',
            'text-margin-y': 5,
            'text-background-color': '#090D16',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-color': '#34D399',
            'border-width': 5,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(width)',
            'line-color': 'data(lineColor)',
            'line-style': 'data(lineStyle)' as any,
            'target-arrow-color': 'data(lineColor)',
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'arrow-scale': 0.9,
            label: 'data(label)',
            'font-size': 8,
            'font-family': 'JetBrains Mono, monospace',
            color: '#CBD5E1',
            'text-background-color': '#090D16',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge:selected',
          style: {
            'line-color': '#38BDF8',
            'target-arrow-color': '#38BDF8',
            width: 4,
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        nodeRepulsion: () => 14000,
        idealEdgeLength: () => 115,
        padding: 36,
      },
    });

    cy.on('tap', 'node', (evt) => {
      const rawNode = evt.target.data('rawNode') as BranchGraphNode;
      setSelectedNode(rawNode);
      setSelectedEdge(null);
    });

    cy.on('tap', 'edge', (evt) => {
      const rawEdge = evt.target.data('rawEdge') as BranchGraphEdge;
      setSelectedEdge(rawEdge);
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
  }, [graph]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 36);
  };

  const handleRelayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.layout({
      name: 'cose',
      animate: true,
      animationDuration: 350,
      nodeRepulsion: () => 14000,
      idealEdgeLength: () => 115,
      padding: 36,
    } as any).run();
  };

  return (
    <div className={`relative w-full ${heightClass} bg-[#080C14] border border-slate-800 rounded-xl overflow-hidden flex`}>
      {/* Main Cytoscape Viewport */}
      <div className="relative flex-1 h-full">
        <div ref={containerRef} className="w-full h-full" />

        {/* Top-left Legend */}
        <div className="absolute top-3 left-3 bg-[#0F172A]/95 border border-slate-800 rounded-lg px-3 py-2 text-[11px] text-slate-300 flex flex-wrap items-center gap-3 pointer-events-none">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0F172A] border-2 border-[#10B981]" />
            <span>Normal Account</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7F1D1D] border-2 border-[#EF4444]" />
            <span>Critical Account / Mule</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#064E3B] border-2 border-[#10B981]" />
            <span>Merchant</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rotate-45 bg-[#78350F] border border-[#F59E0B]" />
            <span>Device Telemetry</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#EF4444]" />
            <span>Suspicious Flow</span>
          </span>
        </div>

        {/* Top-right Graph Controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-[#0F172A]/95 border border-slate-800 rounded-lg p-1">
          <button
            type="button"
            onClick={() => handleZoom(1.25)}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
            title="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(0.8)}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
            title="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFit}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
            title="Fit graph to screen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRelayout}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded transition-colors"
            title="Re-run force-directed layout"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom-left Graph Summary */}
        {graph && (
          <div className="absolute bottom-3 left-3 bg-[#0F172A]/95 border border-slate-800 rounded-lg px-3 py-1.5 text-[11px] text-slate-400 font-mono">
            {graph.summary}
          </div>
        )}
      </div>

      {/* Right Inspector Drawer when a Node or Edge is clicked */}
      {(selectedNode || selectedEdge) && (
        <div className="w-80 shrink-0 h-full bg-[#0F172A] border-l border-slate-800 p-4 overflow-y-auto text-slate-200 flex flex-col justify-between">
          {selectedNode && (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                    {selectedNode.entityType} ENTITY
                  </div>
                  <div className="font-mono font-bold text-sm text-white mt-0.5">
                    {selectedNode.id}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-mono font-semibold ${
                    selectedNode.riskScore >= 80
                      ? 'bg-red-950/80 text-red-400 border border-red-800'
                      : selectedNode.riskScore >= 60
                      ? 'bg-amber-950/80 text-amber-400 border border-amber-800'
                      : 'bg-emerald-950/80 text-emerald-400 border border-emerald-800'
                  }`}
                >
                  Risk {selectedNode.riskScore}/100
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Subtype / Category</span>
                  <span className="font-medium text-white">{selectedNode.subType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Connected Degree</span>
                  <span className="font-mono text-white">{selectedNode.degree} peers</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Transaction Count</span>
                  <span className="font-mono text-white">{selectedNode.transactionCount}</span>
                </div>
                {selectedNode.totalVolume > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Total Flow Volume</span>
                    <span className="font-mono text-emerald-400">
                      ₹{selectedNode.totalVolume.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {Object.entries(selectedNode.metadata).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <span className="text-slate-400 capitalize">{k.replace(/_/g, ' ')}</span>
                    <span className="font-mono text-slate-200 truncate max-w-[160px]">
                      {typeof v === 'number' && k.includes('balance')
                        ? `₹${v.toLocaleString('en-IN')}`
                        : String(v)}
                    </span>
                  </div>
                ))}
              </div>

              {selectedNode.entityType === 'account' && (
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  {onSelectAccount && (
                    <button
                      type="button"
                      onClick={() => onSelectAccount(selectedNode.id)}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Open Account Investigation</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onExpandAccountEgo && (
                    <button
                      type="button"
                      onClick={() => onExpandAccountEgo(selectedNode.id)}
                      className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Focus 2-Hop Ego Network</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {selectedNode.entityType === 'merchant' &&
                selectedNode.metadata.settlement_account_id &&
                onSelectAccount && (
                  <div className="pt-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectAccount(String(selectedNode.metadata.settlement_account_id))
                      }
                      className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>
                        Inspect Settlement Account ({String(selectedNode.metadata.settlement_account_id)})
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
            </div>
          )}

          {selectedEdge && (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                    {selectedEdge.edgeType} CORRIDOR
                  </div>
                  <div className="font-mono font-bold text-xs text-white mt-0.5">
                    {selectedEdge.source} → {selectedEdge.target}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-xs font-mono font-semibold ${
                    selectedEdge.isSuspicious
                      ? 'bg-red-950/80 text-red-400 border border-red-800'
                      : 'bg-emerald-950/80 text-emerald-400 border border-emerald-800'
                  }`}
                >
                  Risk {selectedEdge.riskScore}/100
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Transfer Value</span>
                  <span className="font-mono font-semibold text-emerald-400">
                    ₹{selectedEdge.amount.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Transaction Count</span>
                  <span className="font-mono text-white">{selectedEdge.transactionCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Primary Channel</span>
                  <span className="font-mono text-white">{selectedEdge.channel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Timestamp</span>
                  <span className="font-mono text-slate-300">
                    {selectedEdge.timestamp.slice(0, 19).replace('T', ' ')}
                  </span>
                </div>
              </div>

              {selectedEdge.flagReasons.length > 0 && (
                <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/60 space-y-1">
                  <div className="text-[11px] font-semibold text-red-400 flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Detection Indicators</span>
                  </div>
                  {selectedEdge.flagReasons.map((r, i) => (
                    <div key={i} className="text-[11px] text-red-200">
                      • {r}
                    </div>
                  ))}
                </div>
              )}

              {selectedEdge.transactionIds.length > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400">
                    Underlying Ledger Transactions ({selectedEdge.transactionIds.length})
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {selectedEdge.transactionIds.map((txId) => (
                      <button
                        key={txId}
                        type="button"
                        onClick={() => onInspectTransaction?.(txId)}
                        className="w-full px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left text-xs font-mono text-emerald-400 flex items-center justify-between"
                      >
                        <span>{txId}</span>
                        <span className="text-[10px] text-slate-400">Inspect Evidence →</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedNode(null);
              setSelectedEdge(null);
            }}
            className="mt-4 w-full py-1.5 rounded border border-slate-700 text-xs text-slate-400 hover:text-white hover:bg-slate-800"
          >
            Close Inspector
          </button>
        </div>
      )}
    </div>
  );
}
