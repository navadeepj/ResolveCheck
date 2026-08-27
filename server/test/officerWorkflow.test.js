import test from 'node:test';
import assert from 'node:assert/strict';
import { caseInput, casePatch } from '../src/routes/case.routes.js';
import { resolutionFor } from '../src/routes/admin.routes.js';

test('citizen case schemas reject protected workflow fields', () => {
  const base = { title: 'Pothole near school', complaintText: 'A dangerous pothole remains near the school.' };
  assert.deepEqual(caseInput.parse(base).complaintText, base.complaintText);
  assert.throws(() => caseInput.parse({ ...base, officialResponse: { text: 'fixed' } }));
  assert.throws(() => casePatch.parse({ administrativeStatus: 'CLOSED' }));
  assert.throws(() => casePatch.parse({ evidence: [{ url: 'https://example.com/a' }] }));
});

test('resolution status preserves the complete officer workflow vocabulary', () => {
  assert.equal(resolutionFor([{ status: 'RESOLVED' }]), 'RESOLVED');
  assert.equal(resolutionFor([{ status: 'PARTIALLY_RESOLVED' }]), 'PARTIALLY_RESOLVED');
  assert.equal(resolutionFor([{ status: 'UNRESOLVED' }]), 'UNRESOLVED');
  assert.equal(resolutionFor([{ status: 'INSUFFICIENT_INFORMATION' }]), 'INSUFFICIENT_INFORMATION');
});
