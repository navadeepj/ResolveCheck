import { z } from 'zod';

export const issueSchema = z.object({
  issueId: z.string().regex(/^ISSUE-\d{3}$/),
  description: z.string().trim().min(3).max(1000),
  category: z.enum(['infrastructure', 'public_service', 'general']),
  status: z.enum(['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION']),
  responseEvidence: z.string().max(5000),
  reason: z.string().max(2000),
  evidenceQuality: z.enum(['STRONG', 'LIMITED', 'INSUFFICIENT']),
  recommendedAction: z.string().max(2000)
}).strict();

export const analysisOutputSchema = z.object({
  coverageScore: z.number().int().min(0).max(100),
  issues: z.array(issueSchema).max(8),
  summary: z.string().max(2000),
  recommendations: z.array(z.string().max(2000)).max(8)
}).strict();
