import test from 'node:test';
import assert from 'node:assert/strict';
import Case from '../src/models/Case.js';
import { buildOverviewPipeline, getOverview } from '../src/services/analytics.service.js';

test('analytics overview uses one aggregate and returns only counters', async () => {
  const originalAggregate = Case.aggregate;
  let pipeline;
  Case.aggregate = async (value) => {
    pipeline = value;
    return [{
      totalCases: 3, resolved: 1, partiallyResolved: 1, underProcess: 1,
      pending: 0, unresolved: 0, insufficientInformation: 0, actionTaken: 1
    }];
  };
  try {
    const overview = await getOverview();
    assert.deepEqual(overview, {
      totalCases: 3, resolved: 1, partiallyResolved: 1, underProcess: 1,
      pending: 0, unresolved: 0, insufficientInformation: 0, actionTaken: 1
    });
    assert.deepEqual(pipeline, buildOverviewPipeline());
    assert.equal(pipeline.length, 2);
    assert.deepEqual(pipeline[1], { $project: { _id: 0 } });
  } finally {
    Case.aggregate = originalAggregate;
  }
});
