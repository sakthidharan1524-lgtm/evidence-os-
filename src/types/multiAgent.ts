export type AgentId =
  | 'evidence_graph_analyst'
  | 'intelligence_analyst'
  | 'investigation_reasoner'
  | 'verification_validator'
  | 'recommendation_strategist';

export type AgentExecutionStatus = 'pending' | 'running' | 'completed' | 'degraded' | 'failed';

export type RecommendationPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export interface AgentExecutionTrace {
  agentId: AgentId;
  agentName: string;
  roleSummary: string;
  iteration: number;
  status: AgentExecutionStatus;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  modelUsed: string;
  retryCount: number;
  deterministicOpsCount: number;
  inputSummary: string;
  outputSummary: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Agent 1: Evidence Graph Analyst
// ---------------------------------------------------------------------------
export interface GraphAnalystNodeSummary {
  nodeId: string;
  label: string;
  nodeType: string;
  verificationStatus: string;
  inDegree: number;
  outDegree: number;
  degreeCentrality: number;
  sourceDocumentId?: string;
}

export interface GraphAnalystRelationshipSummary {
  edgeId: string;
  source: string;
  target: string;
  relationship: string;
  amount?: number;
  date?: string;
  verificationStatus: string;
  sourceDocumentId: string;
  isCycleEdge?: boolean;
  isDiscrepancyEdge?: boolean;
  description: string;
}

export interface GraphAnalystExtractedItem {
  recordId: string;
  documentId: string;
  fieldLabel: string;
  normalizedValue: string | null;
  readability: string;
  needsManualReview: boolean;
  evidenceText: string;
}

export interface GraphAnalystMissingEvidence {
  item: string;
  documentId?: string;
  severity: 'Critical' | 'Warning' | 'Information';
  detail: string;
}

export interface GraphAnalystContradiction {
  id: string;
  title: string;
  sourceDocumentIds: string[];
  detail: string;
}

export interface EvidenceGraphAnalystOutput {
  agentId: 'evidence_graph_analyst';
  queryFocus: string;
  traversalHopDepth: number;
  relevantNodes: GraphAnalystNodeSummary[];
  relevantRelationships: GraphAnalystRelationshipSummary[];
  extractedInformation: GraphAnalystExtractedItem[];
  evidenceSourceIds: {
    documentIds: string[];
    recordIds: string[];
    findingIds: string[];
  };
  missingEvidence: GraphAnalystMissingEvidence[];
  contradictions: GraphAnalystContradiction[];
  duplicateSources: Array<{ description: string; documentIds: string[] }>;
  confidenceAndVerification: {
    overallConfidencePct: number;
    corroboratedNodeCount: number;
    contradictedNodeCount: number;
    manualReviewRecordCount: number;
    missingRequiredFieldCount: number;
    summary: string;
  };
  evidenceSummary: string;
}

// ---------------------------------------------------------------------------
// Agent 2: Intelligence Analysis Agent
// ---------------------------------------------------------------------------
export interface IntelligencePattern {
  patternId: string;
  title: string;
  category: 'discrepancy' | 'circular_flow' | 'cash_flow' | 'completeness_gap' | 'corroboration' | 'anomaly';
  description: string;
  supportingEvidenceIds: string[];
  confidencePct: number;
}

export interface AnalyticalObservation {
  observationId: string;
  claim: string;
  classification: 'verified_fact' | 'supported_inference' | 'assumption' | 'uncertain';
  confidencePct: number;
  supportingEvidenceIds: string[];
  conflictingEvidenceIds: string[];
}

export interface CrossSourceEntityRelation {
  fromEntityId: string;
  toEntityId: string;
  relationshipSummary: string;
  crossDocumentSources: string[];
  corroborated: boolean;
}

export interface IntelligenceAnalysisOutput {
  agentId: 'intelligence_analyst';
  identifiedPatterns: IntelligencePattern[];
  analyticalObservations: AnalyticalObservation[];
  entityRelationships: CrossSourceEntityRelation[];
  supportingEvidence: Array<{ evidenceId: string; documentId: string; summary: string }>;
  contradictoryEvidence: Array<{
    topic: string;
    sourceA: string;
    sourceB: string;
    discrepancyDetail: string;
    documentIds: string[];
  }>;
  confidenceLevels: {
    overallConfidencePct: number;
    adequacyOfSupport: 'adequate' | 'partial' | 'insufficient';
    rationale: string;
  };
  unresolvedQuestions: Array<{ question: string; missingSourceHint: string }>;
}

// ---------------------------------------------------------------------------
// Agent 3: Investigation & Reasoning Agent
// ---------------------------------------------------------------------------
export interface SupportingGraphPath {
  pathId: string;
  label: string;
  nodeIds: string[];
  edgeIds: string[];
  hopCount: number;
  pathType: 'provenance' | 'transaction_flow' | 'circular_loop' | 'contradiction_bridge';
  sourceDocumentIds: string[];
}

export interface ReasoningChainStep {
  stepNumber: number;
  premise: string;
  graphHopOrRule: string;
  deduction: string;
  evidenceIds: string[];
}

export interface InvestigationFindingItem {
  findingId: string;
  title: string;
  riskCategory: string;
  severity: 'Critical' | 'Warning' | 'Information';
  conclusion: string;
  multiSourceCorroborated: boolean;
  sourceEvidenceIds: string[];
  graphPathNodeIds: string[];
  graphPathEdgeIds: string[];
}

export interface InvestigationReasoningOutput {
  agentId: 'investigation_reasoner';
  investigationFindings: InvestigationFindingItem[];
  reasoningChain: ReasoningChainStep[];
  supportingGraphPaths: SupportingGraphPath[];
  sourceEvidenceIds: string[];
  identifiedRisks: Array<{
    risk: string;
    severity: 'Critical' | 'Warning' | 'Information';
    evidenceIds: string[];
    signalNote: string;
  }>;
  contradictions: Array<{
    topic: string;
    detail: string;
    evidenceIds: string[];
  }>;
  unresolvedInvestigationAreas: Array<{
    area: string;
    reason: string;
    requiredFollowUp: string;
  }>;
  requiresAdditionalPass: boolean;
  additionalPassReason?: string;
}

// ---------------------------------------------------------------------------
// Agent 4: Verification & Validation Agent
// ---------------------------------------------------------------------------
export interface VerifiedObservationItem {
  claimId: string;
  claim: string;
  validatedConfidencePct: number;
  verifiedSourceIds: string[];
  provenanceCheck: 'passed_multi_source' | 'passed_single_source';
  verificationNotes: string;
}

export interface RejectedClaimItem {
  claimId: string;
  originalClaim: string;
  rejectionReason: string;
  missingOrInvalidIds: string[];
  detectedIssue:
    | 'unsupported_claim'
    | 'fabricated_id'
    | 'contradicted_by_source'
    | 'overstated_confidence'
    | 'duplicate_source';
}

export interface VerificationValidationOutput {
  agentId: 'verification_validator';
  verifiedObservations: VerifiedObservationItem[];
  rejectedClaims: RejectedClaimItem[];
  evidenceValidationStatus:
    | 'validated'
    | 'partially_validated'
    | 'needs_additional_evidence'
    | 'rejected_insufficient_evidence';
  contradictionReports: Array<{
    topic: string;
    conflictingSources: string[];
    impactOnConclusion: string;
  }>;
  confidenceAssessment: {
    preValidationAvgPct: number;
    postValidationAvgPct: number;
    calibrationNotes: string;
  };
  additionalEvidenceRequirements: Array<{
    requirement: string;
    reason: string;
    relatedDocumentIds: string[];
  }>;
  provenanceAudit: {
    totalCitedIds: number;
    validIdsCount: number;
    invalidIdsStripped: string[];
    hallucinationGuardsTriggered: number;
  };
}

// ---------------------------------------------------------------------------
// Agent 5: Intelligence Recommendation Agent
// ---------------------------------------------------------------------------
export interface ActionableRecommendationItem {
  recommendationId: string;
  detectedIssue: string;
  supportingEvidence: string[];
  explanation: string;
  recommendedAction: string;
  priority: RecommendationPriority;
  requiredDocumentation: string[];
  resolutionCriteria: string;
  targetNodeIds: string[];
}

export interface IntelligenceRecommendationOutput {
  agentId: 'recommendation_strategist';
  recommendations: ActionableRecommendationItem[];
  executiveActionSummary: string;
  nextInvestigativeSteps: string[];
}

// ---------------------------------------------------------------------------
// Orchestrated Multi-Agent Run Result
// ---------------------------------------------------------------------------
export interface MultiAgentRunResult {
  runId: string;
  businessId: string;
  query: string;
  status: 'completed' | 'completed_with_warnings' | 'failed';
  createdAt: string;
  completedAt: string;
  totalDurationMs: number;
  orchestratorIterations: number;
  executionHistory: AgentExecutionTrace[];
  contextSnapshot: {
    documentsCount: number;
    evidenceNodesCount: number;
    evidenceEdgesCount: number;
    transactionEdgesCount: number;
    findingsCount: number;
  };
  agents: {
    evidenceGraphAnalyst: EvidenceGraphAnalystOutput;
    intelligenceAnalyst: IntelligenceAnalysisOutput;
    investigationReasoner: InvestigationReasoningOutput;
    verificationValidator: VerificationValidationOutput;
    recommendationStrategist: IntelligenceRecommendationOutput;
  };
  finalSummary: string;
  riskLevel: 'low' | 'moderate' | 'elevated' | 'high';
  citedDocumentIds: string[];
  citedRecordIds: string[];
  highlightedNodeIds: string[];
  highlightedEdgeIds: string[];
  validationGatePassed: boolean;
  privacyGuard?: {
    authorizedDocumentsCount: number;
    restrictedRecordsExcluded: number;
    piiPatternsMinimized: number;
    whatsappSourcesBlocked: boolean;
    policySummary: string;
  };
  persistedInFirestore?: boolean;
}
