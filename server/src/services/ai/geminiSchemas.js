import { z } from 'zod';

export const AI_ANALYSIS_VERSION = 'v1';
export const aiStatus = z.enum(['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION']);
export const geminiAnalysisSchema = z.object({
  issues: z.array(z.object({
    issueTitle: z.string().trim().min(3).max(180),
    issueDescription: z.string().trim().min(3).max(1000),
    status: aiStatus,
    reason: z.string().trim().min(3).max(2000),
    supportingEvidence: z.array(z.string().trim().max(1000)).max(8),
    missingEvidence: z.array(z.string().trim().max(1000)).max(8)
  }).strict()).min(1).max(8),
  evidenceAssessments: z.array(z.object({
    fileId: z.string().trim().min(1).max(100),
    classification: z.enum(['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN']),
    relatedIssues: z.array(z.string().trim().max(180)).max(8),
    reason: z.string().trim().min(3).max(2000),
    confidence: z.number().min(0).max(1).optional()
  }).strict()).max(30).default([]),
  overallExplanation: z.string().trim().min(3).max(2000),
  recommendedNextStep: z.string().trim().min(3).max(2000)
}).strict();

export const geminiResponseSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    issues: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'object', additionalProperties: false, properties: {
      issueTitle: { type: 'string' }, issueDescription: { type: 'string' }, status: { type: 'string', enum: ['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION'] }, reason: { type: 'string' }, supportingEvidence: { type: 'array', items: { type: 'string' } }, missingEvidence: { type: 'array', items: { type: 'string' } }
    }, required: ['issueTitle', 'issueDescription', 'status', 'reason', 'supportingEvidence', 'missingEvidence'] } },
    evidenceAssessments: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { fileId: { type: 'string' }, classification: { type: 'string', enum: ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'] }, relatedIssues: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' }, confidence: { type: 'number' } }, required: ['fileId', 'classification', 'relatedIssues', 'reason'] } },
    overallExplanation: { type: 'string' }, recommendedNextStep: { type: 'string' }
  }, required: ['issues', 'evidenceAssessments', 'overallExplanation', 'recommendedNextStep']
};
