export const WORKFLOW_LEVELS = ['SUBMITTED', 'UNDER_REVIEW', 'UNDER_PROCESS', 'COMPLETED'];

// Include legacy administrativeStatus values so existing records remain readable,
// while new writes and the UI operate on the 4-level pipeline.
export const ALL_ADMINISTRATIVE_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'UNDER_PROCESS',
  'COMPLETED',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'ACTION_TAKEN',
  'RESPONSE_SUBMITTED',
  'CLOSED'
];

export const FACT_CHECK_VERDICTS = ['PENDING', 'VERIFIED', 'NEEDS_CLARIFICATION', 'REJECTED'];

export const CITIZEN_VERIFICATION_STATUSES = ['PENDING', 'CONFIRMED_COMPLETED', 'DISPUTED'];

export function normalizeWorkflowLevel(status) {
  switch (status) {
    case 'ACKNOWLEDGED':
    case 'UNDER_REVIEW':
      return 'UNDER_REVIEW';
    case 'IN_PROGRESS':
    case 'ACTION_TAKEN':
    case 'UNDER_PROCESS':
      return 'UNDER_PROCESS';
    case 'RESPONSE_SUBMITTED':
    case 'CLOSED':
    case 'COMPLETED':
      return 'COMPLETED';
    case 'SUBMITTED':
    default:
      return 'SUBMITTED';
  }
}
