import test from 'node:test';
import assert from 'node:assert/strict';
import { officialEvidence, responseInput, evidenceEntry } from '../src/routes/admin.routes.js';
import { analyzeTexts } from '../src/services/resolution/analyzeText.js';

const entry = { url: 'https://example.gov/evidence.pdf', fileName: 'evidence.pdf', fileType: 'application/pdf', fileSize: 1200, evidenceType: 'OFFICIAL_DOCUMENT' };

test('authority evidence accepts supported categories and preserves legacy evidence defaults', () => {
  assert.equal(officialEvidence.parse([entry])[0].evidenceType, 'OFFICIAL_DOCUMENT');
  assert.equal(officialEvidence.parse([{ url: entry.url }])[0].evidenceType, 'OFFICIAL_DOCUMENT');
  assert.throws(() => officialEvidence.parse([{ ...entry, evidenceType: 'INVALID' }]));
});

test('admin response requires action, text, and completion date', () => {
  assert.throws(() => responseInput.parse({ text: 'Completed.' }));
  const parsed = responseInput.parse({ text: 'Completed.', actionTaken: 'Repaired the road.', completionDate: '2026-08-27', officialEvidence: [entry] });
  assert.equal(parsed.evidence[0].evidenceType, 'OFFICIAL_DOCUMENT');
});

test('after evidence is analyzer context, not proof of resolution', () => {
  const without = analyzeTexts('The road has potholes near the school.', 'The matter is being reviewed.');
  const afterOnly = analyzeTexts('The road has potholes near the school.', 'The matter is being reviewed.', [{ ...entry, evidenceType: 'AFTER' }]);
  assert.equal(afterOnly.coverageScore, without.coverageScore);
  assert.match(afterOnly.summary, /AFTER:1/);
});

test('new evidence metadata does not require an officer category and validates data URLs', () => {
  const parsed = evidenceEntry.parse({ fileName: 'after.png', fileType: 'image/png', content: 'data:image/png;base64,AA==' });
  assert.equal(parsed.evidenceType, 'OFFICIAL_DOCUMENT');
  assert.throws(() => evidenceEntry.parse({ fileType: 'image/png', content: 'data:image/jpeg;base64,AA==' }));
  assert.throws(() => evidenceEntry.parse({ url: 'javascript:alert(1)' }));
});
