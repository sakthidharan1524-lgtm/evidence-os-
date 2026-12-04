import { Type } from '@google/genai';
import {
  EvidenceGraphAnalystOutput,
  IntelligenceAnalysisOutput,
  InvestigationReasoningOutput,
  RejectedClaimItem,
  VerificationValidationOutput,
  VerifiedObservationItem,
} from '../../../../src/types/multiAgent';
import { runStructuredGeminiJson } from '../../geminiService';
import { EvidenceOSContext } from '../evidenceContext';

export interface Agent4Result {
  output: VerificationValidationOutput;
  modelUsed: string;
  retryCount: number;
  deterministicOpsCount: number;
  degraded: boolean;
  error?: string;
}

/**
 * Agent 4: Verification & Validation Agent
 * - Independently audits EVERY claim from Agents 2 & 3 against the authoritative EvidenceOS provenance registry.
 * - Deterministic Anti-Hallucination Gate:
 *   1. Validates every cited ID against real documentIds, recordIds, findingIds, nodeIds, edgeIds.
 *   2. Rejects any claim with zero valid backing evidence or fabricated IDs.
 *   3. Checks source reliability (e.g., informal WhatsApp / smudged handwritten ledger vs bank statement)
 *      and calibrates confidence caps accordingly.
 * - Independent Gemini Verification Pass:
 *   - Performs adversarial review of surviving claims to detect overstated logic, subtle contradictions,
 *     and missing documentation requirements.
 */
export async function runAgent4VerificationValidator(params: {
  query: string;
  agent1Output: EvidenceGraphAnalystOutput;
  agent2Output: IntelligenceAnalysisOutput;
  agent3Output: InvestigationReasoningOutput;
  ctx: EvidenceOSContext;
}): Promise<Agent4Result> {
  const { query, agent1Output, agent2Output, agent3Output, ctx } = params;
  const registry = ctx.validRegistry;
  let deterministicOpsCount = 0;

  // Map document reliability tiers from actual EvidenceOS metadata
  const informalDocIds = new Set(
    ctx.documents
      .filter(
        (d) =>
          d.ocrStatus === 'partial' ||
          d.subcategory.toLowerCase().includes('handwritten') ||
          d.subcategory.toLowerCase().includes('payment receipts') ||
          d.verificationStatus === 'Unreadable' ||
          d.verificationStatus === 'Requires Manual Review'
      )
      .map((d) => d.id)
  );

  let totalCitedIds = 0;
  let validIdsCount = 0;
  const invalidIdsStripped = new Set<string>();
  let hallucinationGuardsTriggered = 0;

  const deterministicVerified: VerifiedObservationItem[] = [];
  const deterministicRejected: RejectedClaimItem[] = [];
  const preConfidences: number[] = [];

  // Helper to audit a list of IDs against authoritative EvidenceOS registry
  const auditIds = (rawIds: string[]) => {
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const raw of rawIds) {
      const id = String(raw || '').trim();
      if (!id) continue;
      totalCitedIds += 1;
      if (registry.allIds.has(id)) {
        valid.push(id);
        validIdsCount += 1;
      } else {
        invalid.push(id);
        invalidIdsStripped.add(id);
        hallucinationGuardsTriggered += 1;
      }
    }
    return { valid: Array.from(new Set(valid)), invalid: Array.from(new Set(invalid)) };
  };

  // Audit Agent 2 Analytical Observations
  for (const obs of agent2Output.analyticalObservations) {
    deterministicOpsCount += 1;
    preConfidences.push(obs.confidencePct);
    const { valid, invalid } = auditIds(obs.supportingEvidenceIds);

    // Reject ungrounded assumptions or claims with zero real evidence IDs
    if (valid.length === 0) {
      hallucinationGuardsTriggered += 1;
      deterministicRejected.push({
        claimId: obs.observationId,
        originalClaim: obs.claim,
        rejectionReason:
          invalid.length > 0
            ? `Cited non-existent EvidenceOS ID(s): ${invalid.join(', ')}. Claim blocked by provenance gate.`
            : 'No valid EvidenceOS document, record, or finding ID supports this claim.',
        missingOrInvalidIds: invalid.length > 0 ? invalid : ['NONE_CITED'],
        detectedIssue: invalid.length > 0 ? 'fabricated_id' : 'unsupported_claim',
      });
      continue;
    }

    if (obs.classification === 'assumption' && obs.confidencePct > 65) {
      deterministicRejected.push({
        claimId: obs.observationId,
        originalClaim: obs.claim,
        rejectionReason:
          'Claim was marked as an assumption yet assigned high confidence (>65%) without multi-source corroboration.',
        missingOrInvalidIds: invalid,
        detectedIssue: 'overstated_confidence',
      });
      continue;
    }

    // Calibrate confidence based on source authority (informal single-source capped at 68%)
    const citedDocIds = valid.filter((id) => registry.documentIds.has(id));
    const allInformal =
      citedDocIds.length > 0 && citedDocIds.every((id) => informalDocIds.has(id));
    const multiSource = citedDocIds.length >= 2 || valid.length >= 2;
    let calibrated = obs.confidencePct;
    if (allInformal) {
      calibrated = Math.min(calibrated, 68);
    } else if (!multiSource) {
      calibrated = Math.min(calibrated, 82);
    }
    if (invalid.length > 0) {
      calibrated = Math.max(40, calibrated - 15);
    }

    deterministicVerified.push({
      claimId: obs.observationId,
      claim: obs.claim,
      validatedConfidencePct: calibrated,
      verifiedSourceIds: valid,
      provenanceCheck: multiSource ? 'passed_multi_source' : 'passed_single_source',
      verificationNotes:
        invalid.length > 0
          ? `Verified against ${valid.join(', ')}; stripped invalid ID(s): ${invalid.join(', ')}.`
          : allInformal
            ? `Grounded in informal/review-flagged source (${valid.join(', ')}); confidence capped at ${calibrated}%.`
            : `Provenance verified across ${valid.length} authentic EvidenceOS ID(s): ${valid.join(', ')}.`,
    });
  }

  // Audit Agent 3 Investigation Findings
  for (const fnd of agent3Output.investigationFindings) {
    deterministicOpsCount += 1;
    const claimedIds = [
      ...fnd.sourceEvidenceIds,
      ...fnd.graphPathNodeIds,
      ...fnd.graphPathEdgeIds,
    ];
    const { valid, invalid } = auditIds(claimedIds);
    const validDocOrFinding = valid.filter(
      (id) => registry.documentIds.has(id) || registry.findingIds.has(id) || registry.recordIds.has(id)
    );
    const initialScore = fnd.multiSourceCorroborated ? 88 : 74;
    preConfidences.push(initialScore);

    if (validDocOrFinding.length === 0) {
      hallucinationGuardsTriggered += 1;
      deterministicRejected.push({
        claimId: fnd.findingId,
        originalClaim: `${fnd.title}: ${fnd.conclusion}`,
        rejectionReason:
          invalid.length > 0
            ? `Investigation finding cited invalid ID(s) (${invalid.join(', ')}) and lacked any verified document/record source.`
            : 'Investigation finding lacked a valid backing document, record, or finding ID.',
        missingOrInvalidIds: invalid.length > 0 ? invalid : ['NO_VALID_SOURCE_DOC'],
        detectedIssue: invalid.length > 0 ? 'fabricated_id' : 'unsupported_claim',
      });
      continue;
    }

    // Prevent unsupported legal fraud declarations
    if (/\b(confirmed fraud|proven fraud|guilty of fraud|definitive money laundering)\b/i.test(fnd.conclusion)) {
      hallucinationGuardsTriggered += 1;
      deterministicRejected.push({
        claimId: fnd.findingId,
        originalClaim: `${fnd.title}: ${fnd.conclusion}`,
        rejectionReason:
          'Policy violation: EvidenceOS prohibits declaring confirmed/proven fraud without authoritative legal proof. Reframe as an investigation signal.',
        missingOrInvalidIds: [],
        detectedIssue: 'overstated_confidence',
      });
      continue;
    }

    const multiDocCount = valid.filter((id) => registry.documentIds.has(id)).length;
    const calibrated = multiDocCount >= 2 ? 90 : 76;
    deterministicVerified.push({
      claimId: fnd.findingId,
      claim: `${fnd.title} — ${fnd.conclusion}`,
      validatedConfidencePct: calibrated,
      verifiedSourceIds: validDocOrFinding,
      provenanceCheck: multiDocCount >= 2 ? 'passed_multi_source' : 'passed_single_source',
      verificationNotes:
        multiDocCount >= 2
          ? `Corroborated across ${multiDocCount} independent source documents (${validDocOrFinding.join(', ')}).`
          : `Supported by single primary source (${validDocOrFinding.join(', ')}); independent corroboration recommended.`,
    });
  }

  // Contradiction & Duplicate Source Report
  const deterministicContradictions = [
    ...agent1Output.contradictions.map((c) => ({
      topic: c.title,
      conflictingSources: c.sourceDocumentIds.filter((id) => registry.allIds.has(id)),
      impactOnConclusion: c.detail,
    })),
    ...agent1Output.duplicateSources.map((d) => ({
      topic: 'Overlapping / Duplicate Evidence Source',
      conflictingSources: d.documentIds.filter((id) => registry.allIds.has(id)),
      impactOnConclusion: d.description,
    })),
  ];

  const deterministicRequirements = agent1Output.missingEvidence.slice(0, 6).map((m) => ({
    requirement: `Provide verified proof for ${m.item}`,
    reason: m.detail,
    relatedDocumentIds: m.documentId && registry.documentIds.has(m.documentId) ? [m.documentId] : [],
  }));

  const preAvg =
    preConfidences.length > 0
      ? Math.round(preConfidences.reduce((a, b) => a + b, 0) / preConfidences.length)
      : 70;
  const postAvg =
    deterministicVerified.length > 0
      ? Math.round(
          deterministicVerified.reduce((a, b) => a + b.validatedConfidencePct, 0) /
            deterministicVerified.length
        )
      : 0;

  const computeStatus = (
    verifiedCount: number,
    rejectedCount: number,
    missingCount: number
  ): VerificationValidationOutput['evidenceValidationStatus'] => {
    if (verifiedCount === 0) return 'rejected_insufficient_evidence';
    if (rejectedCount > 0 || missingCount > 0) return 'partially_validated';
    return 'validated';
  };

  const baseOutput: VerificationValidationOutput = {
    agentId: 'verification_validator',
    verifiedObservations: deterministicVerified,
    rejectedClaims: deterministicRejected,
    evidenceValidationStatus: computeStatus(
      deterministicVerified.length,
      deterministicRejected.length,
      deterministicRequirements.length
    ),
    contradictionReports: deterministicContradictions,
    confidenceAssessment: {
      preValidationAvgPct: preAvg,
      postValidationAvgPct: postAvg,
      calibrationNotes: `Deterministic provenance gate audited ${totalCitedIds} ID citation(s) (${validIdsCount} valid, ${invalidIdsStripped.size} stripped). ${deterministicVerified.length} claim(s) passed; ${deterministicRejected.length} claim(s) rejected.`,
    },
    additionalEvidenceRequirements: deterministicRequirements,
    provenanceAudit: {
      totalCitedIds,
      validIdsCount,
      invalidIdsStripped: Array.from(invalidIdsStripped),
      hallucinationGuardsTriggered,
    },
  };

  // Independent Gemini Adversarial Critique Pass (can only demote weak claims or add caveats — NEVER reinstate deterministically rejected claims!)
  try {
    const auditPayload = {
      query,
      survivingVerifiedClaims: deterministicVerified,
      alreadyRejectedClaims: deterministicRejected,
      contradictions: deterministicContradictions,
      missingEvidence: agent1Output.missingEvidence,
      duplicateSources: agent1Output.duplicateSources,
    };

    const { data, modelUsed, retryCount } = await runStructuredGeminiJson<{
      additionalRejectedClaimIds: Array<{
        claimId: string;
        rejectionReason: string;
        detectedIssue: 'unsupported_claim' | 'contradicted_by_source' | 'overstated_confidence' | 'duplicate_source';
      }>;
      calibrationNotes: string;
      additionalEvidenceRequirements: Array<{
        requirement: string;
        reason: string;
        relatedDocumentIds: string[];
      }>;
    }>({
      modelPreference: 'lite',
      systemInstruction: `You are Agent 4 (Independent Verification & Validation Agent) in EvidenceOS.
Your role is an adversarial auditor checking surviving claims produced by Agents 2 and 3.
Rules:
1. Check whether any claim in survivingVerifiedClaims overstates certainty, ignores a known contradiction, or relies on an unverified informal source as settled fact.
2. Only flag claimIds in additionalRejectedClaimIds if genuinely unsupported, contradicted, or overstated — do NOT reject well-grounded facts that accurately state discrepancies or signals.
3. Provide concise calibrationNotes summarizing confidence reliability and list concrete additionalEvidenceRequirements citing ONLY valid document IDs from the input.`,
      prompt: `Independently audit these surviving claims and provenance records.\n\nINPUT:\n${JSON.stringify(auditPayload)}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          additionalRejectedClaimIds: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                claimId: { type: Type.STRING },
                rejectionReason: { type: Type.STRING },
                detectedIssue: {
                  type: Type.STRING,
                  description: 'One of: unsupported_claim, contradicted_by_source, overstated_confidence, duplicate_source',
                },
              },
              required: ['claimId', 'rejectionReason', 'detectedIssue'],
            },
          },
          calibrationNotes: { type: Type.STRING },
          additionalEvidenceRequirements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                requirement: { type: Type.STRING },
                reason: { type: Type.STRING },
                relatedDocumentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['requirement', 'reason', 'relatedDocumentIds'],
            },
          },
        },
        required: ['additionalRejectedClaimIds', 'calibrationNotes', 'additionalEvidenceRequirements'],
      },
    });

    // Apply any additional adversarial rejections from Gemini
    const extraRejectMap = new Map(
      (data.additionalRejectedClaimIds || []).map((r) => [String(r.claimId), r])
    );

    if (extraRejectMap.size > 0) {
      const stillVerified: VerifiedObservationItem[] = [];
      for (const item of baseOutput.verifiedObservations) {
        const demotion = extraRejectMap.get(item.claimId);
        // Keep at least 1 grounded observation if deterministic provenance passed and all would be wiped
        if (demotion && baseOutput.verifiedObservations.length > 1) {
          baseOutput.rejectedClaims.push({
            claimId: item.claimId,
            originalClaim: item.claim,
            rejectionReason: String(demotion.rejectionReason || 'Flagged by independent Gemini audit.'),
            missingOrInvalidIds: [],
            detectedIssue:
              demotion.detectedIssue === 'contradicted_by_source' ||
              demotion.detectedIssue === 'overstated_confidence' ||
              demotion.detectedIssue === 'duplicate_source'
                ? demotion.detectedIssue
                : 'unsupported_claim',
          });
          baseOutput.provenanceAudit.hallucinationGuardsTriggered += 1;
        } else {
          stillVerified.push(item);
        }
      }
      baseOutput.verifiedObservations = stillVerified;
    }

    if (data.calibrationNotes?.trim()) {
      baseOutput.confidenceAssessment.calibrationNotes = `${baseOutput.confidenceAssessment.calibrationNotes} ${data.calibrationNotes.trim()}`;
    }

    if (Array.isArray(data.additionalEvidenceRequirements)) {
      const existingReqs = new Set(baseOutput.additionalEvidenceRequirements.map((r) => r.requirement.toLowerCase()));
      for (const req of data.additionalEvidenceRequirements.slice(0, 4)) {
        const cleanReq = String(req.requirement || '').trim();
        if (cleanReq && !existingReqs.has(cleanReq.toLowerCase())) {
          baseOutput.additionalEvidenceRequirements.push({
            requirement: cleanReq,
            reason: String(req.reason || ''),
            relatedDocumentIds: (req.relatedDocumentIds || []).filter((id) =>
              registry.documentIds.has(String(id))
            ),
          });
        }
      }
    }

    baseOutput.confidenceAssessment.postValidationAvgPct =
      baseOutput.verifiedObservations.length > 0
        ? Math.round(
            baseOutput.verifiedObservations.reduce((a, b) => a + b.validatedConfidencePct, 0) /
              baseOutput.verifiedObservations.length
          )
        : 0;
    baseOutput.evidenceValidationStatus = computeStatus(
      baseOutput.verifiedObservations.length,
      baseOutput.rejectedClaims.length,
      baseOutput.additionalEvidenceRequirements.length
    );

    return {
      output: baseOutput,
      modelUsed,
      retryCount,
      deterministicOpsCount,
      degraded: false,
    };
  } catch (err) {
    return {
      output: baseOutput,
      modelUsed: 'deterministic-provenance-gate',
      retryCount: 2,
      deterministicOpsCount,
      degraded: true,
      error: err instanceof Error ? err.message : 'Agent 4 Gemini critique pass degraded; deterministic provenance gate enforced.',
    };
  }
}
