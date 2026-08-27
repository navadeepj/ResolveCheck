const values = { RESOLVED: 1, PARTIALLY_RESOLVED: 0.5, UNRESOLVED: 0, INSUFFICIENT_INFORMATION: 0 };
export function calculateCoverage(issues) {
  if (!issues.length) return 0;
  return Math.round((issues.reduce((sum, issue) => sum + values[issue.status], 0) / issues.length) * 100);
}
