import { calculateCoverage } from '../resolution/scoreEngine.js';
import { requestGeminiAnalysis } from './geminiService.js';
import { AI_ANALYSIS_VERSION } from './geminiSchemas.js';

const category = (text) => /road|drain|streetlight|water|electric|sanitation/i.test(text) ? 'infrastructure' : /pension|benefit|certificate|payment/i.test(text) ? 'public_service' : 'general';
const evidenceQuality = (issue) => issue.supportingEvidence.length && issue.status === 'RESOLVED' ? 'STRONG' : issue.supportingEvidence.length ? 'LIMITED' : 'INSUFFICIENT';
export const resolutionFor = (issues) => {
  if (!issues.length || issues.every((issue) => issue.status === 'INSUFFICIENT_INFORMATION')) return 'INSUFFICIENT_INFORMATION';
  if (issues.every((issue) => issue.status === 'RESOLVED')) return 'RESOLVED';
  if (issues.some((issue) => issue.status === 'RESOLVED' || issue.status === 'PARTIALLY_RESOLVED')) return 'PARTIALLY_RESOLVED';
  return 'UNRESOLVED';
};

export async function analyzeCaseWithGemini(item) {
  const raw = await requestGeminiAnalysis({ complaintText: item.complaintText, officialResponse: item.officialResponse?.text, officialUpdates: item.officialUpdates || [], evidence: item.officialEvidence || [] });
  const allowedFileIds = new Set((item.officialEvidence || []).map((entry) => String(entry._id)));
  if (raw.evidenceAssessments.some((entry) => !allowedFileIds.has(entry.fileId))) throw Object.assign(new Error('AI referenced unsupported evidence.'), { code: 'AI_ANALYSIS_UNAVAILABLE', status: 503 });
  const issues = raw.issues.map((issue, index) => ({
    issueId: `ISSUE-${String(index + 1).padStart(3, '0')}`,
    description: issue.issueDescription,
    category: category(`${issue.issueTitle} ${issue.issueDescription}`),
    status: issue.status,
    responseEvidence: issue.supportingEvidence.join(' ') || 'No submitted response or evidence directly addresses this issue.',
    reason: issue.reason,
    evidenceQuality: evidenceQuality(issue),
    recommendedAction: issue.missingEvidence.length ? issue.missingEvidence.join(' ') : raw.recommendedNextStep
  }));
  return { coverageScore: calculateCoverage(issues), issues, summary: raw.overallExplanation, recommendations: [raw.recommendedNextStep], evidenceAssessments: raw.evidenceAssessments.map((entry) => ({ ...entry, analyzedAt: new Date() })), analysisVersion: AI_ANALYSIS_VERSION };
}
