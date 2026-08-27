import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCoverage } from '../src/services/resolution/scoreEngine.js';
test('calculates resolution coverage deterministically', () => {
  assert.equal(calculateCoverage([{ status: 'RESOLVED' }, { status: 'PARTIALLY_RESOLVED' }, { status: 'UNRESOLVED' }, { status: 'UNRESOLVED' }]), 38);
});
test('returns zero for no identified issues', () => assert.equal(calculateCoverage([]), 0));
