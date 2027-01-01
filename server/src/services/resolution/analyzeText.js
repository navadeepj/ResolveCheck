import { calculateCoverage } from './scoreEngine.js';

const STOP_WORDS = new Set([
  'there', 'which', 'their', 'these', 'those', 'about', 'after', 'before',
  'issue', 'issues', 'grievance', 'problem', 'request', 'matter', 'please',
  'needs', 'needed', 'being', 'having', 'because', 'since', 'around', 'under',
  'school', 'public', 'local', 'daily', 'without'
]);

const CONCEPT_GROUPS = [
  ['road', 'roads', 'pothole', 'potholes', 'resurfaced', 'resurfacing', 'asphalt', 'tarmac', 'pavement', 'highway'],
  ['drain', 'drains', 'drainage', 'sewer', 'sewage', 'gutter', 'clogged', 'blocked', 'overflow', 'stagnant'],
  ['streetlight', 'streetlights', 'light', 'lights', 'lamp', 'lamps', 'lighting'],
  ['water', 'supply', 'drinking'],
  ['pipe', 'pipes', 'leak', 'leaking', 'leakage', 'pipeline'],
  ['garbage', 'trash', 'waste', 'rubbish', 'dump'],
  ['toilet', 'sanitation', 'cleaning', 'cleaned', 'dirty', 'unclean', 'sweeping'],
  ['transformer', 'voltage', 'sparks'],
  ['power', 'electricity', 'electric', 'outage'],
  ['wire', 'wires', 'cable', 'cables', 'exposed'],
  ['pension', 'benefit', 'payment', 'credited', 'credit', 'allowance'],
  ['bank', 'details', 'account'],
  ['certificate', 'date', 'wrong'],
  ['survey', 'number', 'land', 'record'],
  ['doctor', 'doctors'],
  ['medicine', 'medicines', 'drug', 'drugs'],
  ['bus', 'stoppage', 'stop'],
  ['shelter'],
  ['breaker', 'speed'],
  ['crossing', 'pedestrian'],
  ['rejection', 'rejected', 'reason', 'explanation'],
  ['wall', 'damaged']
];

const CONCEPT_LOOKUP = new Map();
CONCEPT_GROUPS.forEach((group, groupIndex) => {
  group.forEach((word) => CONCEPT_LOOKUP.set(word, groupIndex));
});

const COMPLETION_VERBS = /\b(completed|repaired|resolved|cleared|restored|credited|supplied|removed|painted|issued|corrected|replaced|resurfaced|cleaned|sanctioned|fixed|addressed|rectified|disinfected|unblocked|patched|sent)\b/i;
const PARTIAL_VERBS = /\b(inspected|inspection|scheduled|estimate|estimated|approved|tender|visit|ordered|assigned|escalated|dispatched|asked|correct)\b/i;
const NEGATIVE_PHRASES = /\b(not resolved|not completed|unable to|cannot|denied|no action|stopped|cancelled)\b/i;

function normalizeWord(word) {
  return word.toLowerCase().replace(/(ing|ed|es|s|tion|ted)$/i, (suffix) => (word.length > 5 ? '' : suffix));
}

function extractSignals(text) {
  const words = (String(text || '').toLowerCase().match(/[a-z]{3,}/g) || [])
    .filter((w) => !STOP_WORDS.has(w) && w.length >= 4);
  const stems = new Set(words.map(normalizeWord));
  const concepts = new Set();
  for (const w of words) {
    if (CONCEPT_LOOKUP.has(w)) concepts.add(CONCEPT_LOOKUP.get(w));
  }
  return { words, stems, concepts };
}

const splitIssues = (text) => String(text || '')
  .split(/(?:\n|;|\.|\band\b|,)/i)
  .map((part) => part.trim())
  .filter((part) => part.length > 8)
  .slice(0, 8);

const categoryFor = (text) => (
  /road|pothole|drain|sewer|streetlight|light|water|pipe|electric|power|sanitation|garbage|toilet|wire|cable|wall|breaker|crossing/i.test(text)
    ? 'infrastructure'
    : /pension|benefit|payment|certificate|doctor|medicine|bus|survey|housing/i.test(text)
      ? 'public_service'
      : 'general'
);

export function analyzeTexts(complaintText, responseText, officialEvidence = [], options = {}) {
  const combinedResponseParts = [
    String(responseText || '').trim(),
    String(options.actionTaken || '').trim(),
    ...(Array.isArray(options.officialUpdates) ? options.officialUpdates.map((u) => String(u?.text || '').trim()) : [])
  ].filter(Boolean);

  const fullResponse = combinedResponseParts.join('. ');
  const responseClauses = fullResponse
    .split(/(?:[.!?;]+|\n+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Evidence is context, not proof: AFTER uploads alone never establish resolution.
  const evidenceContext = officialEvidence.reduce((counts, entry) => {
    const type = ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT'].includes(entry?.evidenceType)
      ? entry.evidenceType
      : 'OFFICIAL_DOCUMENT';
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});

  const rawIssues = splitIssues(complaintText);
  const issuesList = rawIssues.length ? rawIssues : (String(complaintText || '').trim() ? [String(complaintText).trim().slice(0, 1000)] : []);

  const issues = issuesList.map((description, index) => {
    const issueSignals = extractSignals(description);
    let bestClause = '';
    let bestOverlap = 0;

    for (const clause of responseClauses) {
      const clauseSignals = extractSignals(clause);
      let overlap = 0;
      for (const word of issueSignals.words) {
        const stem = normalizeWord(word);
        if (clause.toLowerCase().includes(word) || clauseSignals.stems.has(stem)) overlap += 2;
      }
      for (const conceptId of issueSignals.concepts) {
        if (clauseSignals.concepts.has(conceptId)) overlap += 1;
      }
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestClause = clause;
      }
    }

    const matchedText = bestClause || fullResponse;
    const hasTopicMatch = bestOverlap > 0;
    const hasCompletion = COMPLETION_VERBS.test(matchedText);
    const hasPartial = PARTIAL_VERBS.test(matchedText);
    const hasNegative = NEGATIVE_PHRASES.test(matchedText);

    let status = 'INSUFFICIENT_INFORMATION';
    if (!fullResponse.trim()) {
      status = 'UNRESOLVED';
    } else if (hasTopicMatch && hasNegative) {
      status = 'UNRESOLVED';
    } else if (hasTopicMatch && hasCompletion) {
      status = 'RESOLVED';
    } else if (hasTopicMatch && hasPartial) {
      status = 'PARTIALLY_RESOLVED';
    } else {
      status = 'INSUFFICIENT_INFORMATION';
    }

    const evidenceQuality = status === 'RESOLVED' ? 'STRONG' : status === 'PARTIALLY_RESOLVED' ? 'LIMITED' : 'INSUFFICIENT';
    const reason = status === 'RESOLVED'
      ? 'The official response explicitly addresses this issue and records completed corrective action.'
      : status === 'PARTIALLY_RESOLVED'
        ? 'The official response references this issue or interim action, but full completion is not yet established.'
        : status === 'UNRESOLVED'
          ? 'No completed official action addresses this issue yet.'
          : 'The official response does not provide sufficient evidence confirming this issue was resolved.';

    const recommendedAction = status === 'RESOLVED'
      ? 'Review the completed track photos and confirm resolution in your case view.'
      : 'Ask the department for specific field completion details and photographic proof for this issue.';

    return {
      issueId: `ISSUE-${String(index + 1).padStart(3, '0')}`,
      description,
      category: categoryFor(description),
      status,
      responseEvidence: bestClause || 'No response evidence directly addresses this issue.',
      reason,
      evidenceQuality,
      recommendedAction
    };
  });

  const coverageScore = calculateCoverage(issues);
  const contextLabel = Object.entries(evidenceContext)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, count]) => `${type}:${count}`)
    .join(', ');

  return {
    coverageScore,
    issues,
    summary: `${coverageScore === 100 ? 'The official response addresses every identified issue.' : coverageScore > 0 ? 'The official response partially addresses the reported issues.' : 'The official response does not clearly confirm resolution of the reported issues.'}${contextLabel ? ` Evidence context (${contextLabel}) was reviewed alongside the text response.` : ''}`,
    recommendations: issues.filter((issue) => issue.status !== 'RESOLVED').map((issue) => issue.recommendedAction)
  };
}
