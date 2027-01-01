import Case from '../models/Case.js';

/**
 * Dashboard counter definitions:
 * - totalCases: every case document, regardless of workflow state.
 * - resolved/partiallyResolved/unresolved/insufficientInformation: the case's
 *   resolutionStatus value.
 * - pending: submitted cases and drafts that have not entered officer review yet.
 * - underReview: cases in UNDER_REVIEW or legacy ACKNOWLEDGED.
 * - underProcess: cases under review/process (including legacy IN_PROGRESS/UNDER_REVIEW) or currently being analyzed.
 * - completed / actionTaken: cases that reached COMPLETED (or legacy ACTION_TAKEN/RESPONSE_SUBMITTED/CLOSED).
 */
export async function getOverview() {
  const [overview] = await Case.aggregate(buildOverviewPipeline());
  return overview || {
    totalCases: 0,
    resolved: 0,
    partiallyResolved: 0,
    underReview: 0,
    underProcess: 0,
    pending: 0,
    completed: 0,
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
        underReview: {
          $sum: {
            $cond: [{ $in: ['$administrativeStatus', ['UNDER_REVIEW', 'ACKNOWLEDGED']] }, 1, 0]
          }
        },
        underProcess: {
          $sum: {
            $cond: [
              {
                $or: [
                  { $in: ['$administrativeStatus', ['ACKNOWLEDGED', 'UNDER_REVIEW', 'UNDER_PROCESS', 'IN_PROGRESS']] },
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
        completed: {
          $sum: {
            $cond: [{ $in: ['$administrativeStatus', ['COMPLETED', 'RESPONSE_SUBMITTED', 'CLOSED']] }, 1, 0]
          }
        },
        actionTaken: {
          $sum: {
            $cond: [{ $in: ['$administrativeStatus', ['ACTION_TAKEN', 'COMPLETED', 'RESPONSE_SUBMITTED', 'CLOSED']] }, 1, 0]
          }
        }
      }
    },
    { $project: { _id: 0 } }
  ];
}
