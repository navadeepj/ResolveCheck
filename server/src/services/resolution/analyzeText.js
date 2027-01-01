import { calculateCoverage } from './scoreEngine.js';
const splitIssues = (text) => text.split(/(?:\n|;|\.|\band\b)/i).map((part) => part.trim()).filter((part) => part.length > 12).slice(0, 8);
const categoryFor = (text) => /road|drain|streetlight|water|electric/i.test(text) ? 'infrastructure' : /pension|benefit|payment/i.test(text) ? 'public_service' : 'general';
export function analyzeTexts(complaintText, responseText, officialEvidence = []) {
  const response = responseText.toLowerCase();
  // Evidence is context, not proof: AFTER uploads alone never establish resolution.
  const evidenceContext = officialEvidence.reduce((counts, entry) => {
    const type = ['BEFORE', 'AFTER', 'OFFICIAL_DOCUMENT'].includes(entry?.evidenceType)
      ? entry.evidenceType : 'OFFICIAL_DOCUMENT';
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});
  const issues = splitIssues(complaintText).map((description, index) => {
    const terms = description.toLowerCase().match(/[a-z]{5,}/g)?.filter((term) => !['there', 'which', 'their', 'issue', 'grievance'].includes(term)) || [];
    const matched = terms.filter((term) => response.includes(term));
    const hasAction = /completed|repaired|resolved|cleared|restored|processed|sanctioned/i.test(responseText);
    const status = matched.length >= 2 && hasAction ? 'RESOLVED' : matched.length ? 'PARTIALLY_RESOLVED' : responseText.trim() ? 'INSUFFICIENT_INFORMATION' : 'UNRESOLVED';
    const evidence = matched.length ? responseText.split(/[.!?]/).find((sentence) => matched.some((term) => sentence.toLowerCase().includes(term)))?.trim() : '';
    return { issueId: `ISSUE-${String(index + 1).padStart(3, '0')}`, description, category: categoryFor(description), status,
      responseEvidence: evidence || 'No response evidence directly addresses this issue.',
      reason: status === 'RESOLVED' ? 'The response explicitly refers to this issue and describes an action.' : status === 'PARTIALLY_RESOLVED' ? 'The response mentions part of this issue, but does not fully establish that it was addressed.' : 'The response does not provide sufficient information to establish that this issue was addressed.',
      evidenceQuality: status === 'RESOLVED' ? 'STRONG' : status === 'PARTIALLY_RESOLVED' ? 'LIMITED' : 'INSUFFICIENT',
      recommendedAction: status === 'RESOLVED' ? 'Keep the response with your case records.' : 'Ask the department to confirm the action taken for this specific issue.' };
  });
  const coverageScore = calculateCoverage(issues);
  // Keep this context deterministic and available to callers without allowing an
  // upload category to change issue status or coverage.
  const contextLabel = Object.entries(evidenceContext).sort(([a], [b]) => a.localeCompare(b))
    .map(([type, count]) => `${type}:${count}`).join(', ');
  return { coverageScore, issues, summary: `${coverageScore === 100 ? 'The response addresses every identified issue.' : 'The response does not clearly address every identified issue.'}${contextLabel ? ` Evidence context (${contextLabel}) was considered separately from the response.` : ''}`, recommendations: issues.filter((issue) => issue.status !== 'RESOLVED').map((issue) => issue.recommendedAction) };
}
