import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { caseInput } from '../src/routes/case.routes.js';
import { resolutionFor as adminResolutionFor } from '../src/routes/admin.routes.js';
import { analyzeCaseLocally, resolutionFor as serviceResolutionFor } from '../src/services/ai/caseAnalysis.service.js';
import { calculateCoverage } from '../src/services/resolution/scoreEngine.js';
import { parseContactIdentifier, hashOtpCode, verifyOtpHash } from '../src/services/otp.service.js';
import { validateStoredBinary } from '../src/services/documentValidation.js';
import { normalizeWorkflowLevel } from '../src/config/workflow.js';
import { classifyEvidenceLocally } from '../src/services/resolution/localEvidenceClassifier.js';
import { parseClientUrls, isOriginAllowed } from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createValidPngBuffer(width = 64, height = 64) {
  const buf = Buffer.alloc(120, 0);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk length & type
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test('email and phone OTP identifiers normalize cleanly and verify HMAC codes', () => {
  assert.deepEqual(parseContactIdentifier(' Citizen@Example.COM '), {
    channel: 'EMAIL',
    identifier: 'citizen@example.com'
  });
  assert.deepEqual(parseContactIdentifier('98765 43210'), {
    channel: 'PHONE',
    identifier: '+919876543210'
  });
  assert.throws(() => parseContactIdentifier('invalid-contact'));

  const hash = hashOtpCode('PHONE', '+919876543210', '482910');
  assert.equal(verifyOtpHash('PHONE', '+919876543210', '482910', hash), true);
  assert.equal(verifyOtpHash('PHONE', '+919876543210', '000000', hash), false);
});

test('photo validator accepts valid PNG dimensions and rejects spoofed or tiny files', () => {
  const validPng = createValidPngBuffer(120, 80);
  const meta = validateStoredBinary(validPng, 'image/png', { requirePhoto: true });
  assert.equal(meta.width, 120);
  assert.equal(meta.height, 80);
  assert.equal(meta.sha256.length, 64);

  const tinyPng = createValidPngBuffer(8, 8);
  assert.throws(() => validateStoredBinary(tinyPng, 'image/png', { requirePhoto: true }), { code: 'PHOTO_TOO_SMALL' });

  const fakeJpeg = Buffer.from('MZ executable content disguised as photo');
  assert.throws(() => validateStoredBinary(fakeJpeg, 'image/jpeg', { requirePhoto: true }), { code: 'INVALID_PHOTO' });

  const pdf = Buffer.from('%PDF-1.7 sample official report');
  assert.throws(() => validateStoredBinary(pdf, 'application/pdf', { requirePhoto: true }), { code: 'INVALID_PHOTO_TYPE' });
});

test('citizen caseInput blocks unsafe URLs and accepts uploaded file API paths', () => {
  assert.throws(() => caseInput.parse({
    title: 'Blocked drainage',
    complaintText: 'Drainage is overflowing near gate 2.',
    citizenEvidence: [{ url: 'javascript:alert(1)' }]
  }));

  const parsed = caseInput.parse({
    title: 'Blocked drainage',
    department: 'Drainage & Sewerage',
    complaintText: 'Drainage is overflowing near gate 2.',
    citizenEvidence: [{ url: '/api/files/507f1f77bcf86cd799439011', title: 'drain.jpg' }]
  });
  assert.equal(parsed.citizenEvidence[0].url, '/api/files/507f1f77bcf86cd799439011');
});

test('unified resolutionFor behaves identically across admin and analysis modules', () => {
  const mixed = [{ status: 'RESOLVED' }, { status: 'UNRESOLVED' }];
  assert.equal(adminResolutionFor(mixed), 'PARTIALLY_RESOLVED');
  assert.equal(serviceResolutionFor(mixed), 'PARTIALLY_RESOLVED');
  assert.equal(calculateCoverage([{ status: 'RESOLVED' }, { status: 'UNRESOLVED' }, { status: 'RESOLVED' }]), 67);
});

test('4-level workflow normalizer maps current and legacy statuses consistently', () => {
  assert.equal(normalizeWorkflowLevel('SUBMITTED'), 'SUBMITTED');
  assert.equal(normalizeWorkflowLevel('UNDER_REVIEW'), 'UNDER_REVIEW');
  assert.equal(normalizeWorkflowLevel('ACKNOWLEDGED'), 'UNDER_REVIEW');
  assert.equal(normalizeWorkflowLevel('UNDER_PROCESS'), 'UNDER_PROCESS');
  assert.equal(normalizeWorkflowLevel('IN_PROGRESS'), 'UNDER_PROCESS');
  assert.equal(normalizeWorkflowLevel('COMPLETED'), 'COMPLETED');
  assert.equal(normalizeWorkflowLevel('RESPONSE_SUBMITTED'), 'COMPLETED');
  assert.equal(normalizeWorkflowLevel('CLOSED'), 'COMPLETED');
});

test('local deterministic case analyzer works without Gemini API across dataset scenarios', () => {
  const result = analyzeCaseLocally({
    complaintText: 'The road has potholes and the drain is blocked. Streetlights are broken.',
    officialResponse: {
      text: 'The road was resurfaced yesterday and streetlights were repaired.',
      actionTaken: 'Resurfaced road and restored streetlights.'
    },
    officialUpdates: [],
    citizenEvidence: [{ url: '/api/files/507f1f77bcf86cd799439011' }],
    officialEvidence: [{ _id: '507f1f77bcf86cd799439012', fileName: 'after-road.jpg', fileType: 'image/jpeg', evidenceType: 'AFTER' }]
  });

  assert.equal(result.analysisVersion, 'local-v2');
  assert.equal(result.issues.length, 3);
  assert.equal(result.issues[0].status, 'RESOLVED');
  assert.equal(result.issues[1].status, 'INSUFFICIENT_INFORMATION');
  assert.equal(result.issues[2].status, 'RESOLVED');
  assert.equal(result.coverageScore, 67);
  assert.equal(result.evidenceAssessments[0].classification, 'COMPLETION_EVIDENCE');

  const dataset = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../evaluation/dataset.json'), 'utf8'));
  assert.ok(dataset.length >= 20);
  for (const sample of dataset) {
    const out = analyzeCaseLocally({
      complaintText: sample.complaint,
      officialResponse: { text: sample.response },
      officialEvidence: []
    });
    assert.deepEqual(
      out.issues.map((i) => i.status),
      sample.expectedStatuses,
      `Mismatch on evaluation scenario ${sample.id}`
    );
  }
});

test('local evidence classifier differentiates before, inspection, and completion proof', () => {
  assert.equal(classifyEvidenceLocally({ fileName: 'site_inspection_report.pdf', fileType: 'application/pdf', hasContent: true }).classification, 'INSPECTION_REPORT');
  assert.equal(classifyEvidenceLocally({ fileName: 'after_repair.jpg', fileType: 'image/jpeg', hasContent: true }).classification, 'COMPLETION_EVIDENCE');
  assert.equal(classifyEvidenceLocally({ hasContent: false }).classification, 'UNKNOWN');
});

test('CORS config normalizes trailing slashes, multi-origin CLIENT_URL, and optional Vercel previews', () => {
  const clientUrls = parseClientUrls('https://resolvecheck.vercel.app/, http://localhost:5173/');
  assert.deepEqual(clientUrls, ['https://resolvecheck.vercel.app', 'http://localhost:5173']);

  const strictConfig = { clientUrls, allowVercelPreviews: false };
  assert.equal(isOriginAllowed('https://resolvecheck.vercel.app', strictConfig), true);
  assert.equal(isOriginAllowed('https://resolvecheck.vercel.app/', strictConfig), true);
  assert.equal(isOriginAllowed('https://resolvecheck-git-feat.vercel.app', strictConfig), false);
  assert.equal(isOriginAllowed(undefined, strictConfig), true);

  const previewConfig = { clientUrls, allowVercelPreviews: true };
  assert.equal(isOriginAllowed('https://resolvecheck-git-feat.vercel.app', previewConfig), true);
  assert.equal(isOriginAllowed('https://evil-site.example.com', previewConfig), false);
});
