const values = { RESOLVED: 1, PARTIALLY_RESOLVED: 0.5, UNRESOLVED: 0, INSUFFICIENT_INFORMATION: 0 };

export function calculateCoverage(issues) {
  if (!issues.length) return 0;
  return Math.round((issues.reduce((sum, issue) => sum + (values[issue.status] ?? 0), 0) / issues.length) * 100);
}

export function resolutionFor(issues) {
  if (!issues.length || issues.every((issue) => issue.status === 'INSUFFICIENT_INFORMATION')) return 'INSUFFICIENT_INFORMATION';
  if (issues.every((issue) => issue.status === 'RESOLVED')) return 'RESOLVED';
  if (issues.some((issue) => issue.status === 'RESOLVED' || issue.status === 'PARTIALLY_RESOLVED')) return 'PARTIALLY_RESOLVED';
  return 'UNRESOLVED';
}
