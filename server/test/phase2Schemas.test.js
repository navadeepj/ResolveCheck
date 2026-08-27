import test from 'node:test';
import assert from 'node:assert/strict';
import { analysisOutputSchema } from '../src/services/resolution/analysisSchema.js';
import { validateDocumentMetadata } from '../src/services/documentValidation.js';

test('analysis output rejects unknown statuses and out-of-range scores', () => {
  assert.throws(() => analysisOutputSchema.parse({
    coverageScore: 101, issues: [], summary: 'summary', recommendations: []
  }));
  assert.throws(() => analysisOutputSchema.parse({
    coverageScore: 50,
    issues: [{ issueId: 'ISSUE-001', description: 'A valid issue', category: 'general',
      status: 'UNKNOWN', responseEvidence: '', reason: 'reason',
      evidenceQuality: 'INSUFFICIENT', recommendedAction: 'action' }],
    summary: 'summary', recommendations: []
  }));
});

test('document metadata enforces supported type, MIME type, and size', () => {
  assert.deepEqual(validateDocumentMetadata({
    type: 'COMPLAINT', originalName: 'complaint.pdf',
    mimeType: 'application/pdf', sizeBytes: 1024
  }).type, 'COMPLAINT');
  assert.throws(() => validateDocumentMetadata({
    type: 'COMPLAINT', originalName: 'bad.exe',
    mimeType: 'application/x-msdownload', sizeBytes: 1024
  }));
  assert.throws(() => validateDocumentMetadata({
    type: 'RESPONSE', originalName: 'large.pdf',
    mimeType: 'application/pdf', sizeBytes: 10 * 1024 * 1024 + 1
  }));
});
