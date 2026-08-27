import test from 'node:test';
import assert from 'node:assert/strict';
import { geminiAnalysisSchema } from '../src/services/ai/geminiSchemas.js';
import { requestGeminiAnalysis } from '../src/services/ai/geminiService.js';
import { calculateCoverage } from '../src/services/resolution/scoreEngine.js';
import { env } from '../src/config/env.js';

const valid = { issues: [{ issueTitle: 'Road damage', issueDescription: 'The road is damaged.', status: 'RESOLVED', reason: 'The official response reports repair.', supportingEvidence: ['Road repair completed.'], missingEvidence: [] }], evidenceAssessments: [], overallExplanation: 'The response addresses the reported road damage.', recommendedNextStep: 'Keep the response for your records.' };
test('Gemini output schema accepts the supported resolution enum', () => assert.equal(geminiAnalysisSchema.parse(valid).issues[0].status, 'RESOLVED'));
test('Gemini output schema rejects unrecognized statuses', () => assert.throws(() => geminiAnalysisSchema.parse({ ...valid, issues: [{ ...valid.issues[0], status: 'ADDRESSED' }] })));
test('missing Gemini configuration fails safely without making a provider call', async () => {
  const configuredKey = env.geminiApiKey;
  env.geminiApiKey = undefined;
  try {
    await assert.rejects(() => requestGeminiAnalysis({ complaintText: 'Road damage', officialResponse: 'Repaired', officialUpdates: [], evidence: [] }), { code: 'AI_ANALYSIS_UNAVAILABLE' });
  } finally {
    env.geminiApiKey = configuredKey;
  }
});
test('the road, drainage, streetlight scenario scores 67 percent in backend code', () => {
  assert.equal(calculateCoverage([{ status: 'RESOLVED' }, { status: 'UNRESOLVED' }, { status: 'RESOLVED' }]), 67);
});
