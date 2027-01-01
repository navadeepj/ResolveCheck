import Case from '../models/Case.js';

/**
 * Dashboard counter definitions:
 * - totalCases: every case document, regardless of workflow state.
 * - resolved/partiallyResolved/unresolved/insufficientInformation: the case's
 *   resolutionStatus value (these are mutually exclusive).
 * - underProcess: cases acknowledged by an officer, under review, in progress,
 *   or currently being analyzed.
 * - pending: submitted cases and drafts that have not entered officer
 *   processing yet.
 * - actionTaken: cases whose administrative workflow reached ACTION_TAKEN.
 *
 * Workflow and resolution counters intentionally use their respective fields;
 * a case can therefore contribute to one resolution counter and one workflow
 * counter without exposing any case data.
 */
export async function getOverview() {
  const [overview] = await Case.aggregate(buildOverviewPipeline());
  return overview || {
    totalCases: 0,
    resolved: 0,
    partiallyResolved: 0,
    underProcess: 0,
    pending: 0,
    unresolved: 0,
    insufficientInformation: 0,
    actionTaken: 0
  };
}

export function buildOverviewPipeline() {
  return [
    {
      $group: {
        _id: null,
        totalCases: { $sum: 1 },
        resolved: { $sum: { $cond: [{ $eq: ['$resolutionStatus', 'RESOLVED'] }, 1, 0] } },
        partiallyResolved: { $sum: { $cond: [{ $eq: ['$resolutionStatus', 'PARTIALLY_RESOLVED'] }, 1, 0] } },
        unresolved: { $sum: { $cond: [{ $eq: ['$resolutionStatus', 'UNRESOLVED'] }, 1, 0] } },
        insufficientInformation: { $sum: { $cond: [{ $eq: ['$resolutionStatus', 'INSUFFICIENT_INFORMATION'] }, 1, 0] } },
        underProcess: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $in: ['$administrativeStatus', ['ACKNOWLEDGED', 'UNDER_REVIEW', 'IN_PROGRESS']] },
                  { $eq: ['$status', 'ANALYZING'] }
                ]
              },
              1,
              0
            ]
          }
        },
        pending: {
          $sum: {
            $cond: [
              { $eq: ['$administrativeStatus', 'SUBMITTED'] },
              1,
              { $cond: [{ $eq: ['$status', 'DRAFT'] }, 1, 0] }
            ]
          }
        },
        actionTaken: { $sum: { $cond: [{ $eq: ['$administrativeStatus', 'ACTION_TAKEN'] }, 1, 0] } }
      }
    },
    { $project: { _id: 0 } }
  ];
}
