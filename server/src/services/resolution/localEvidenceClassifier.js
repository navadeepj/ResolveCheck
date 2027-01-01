export function classifyEvidenceLocally({
  fileName = '',
  title = '',
  description = '',
  fileType = '',
  evidenceType = 'OFFICIAL_DOCUMENT',
  hasContent = false
} = {}) {
  const combined = `${fileName} ${title} ${description}`.replace(/[_-]+/g, ' ').toLowerCase();

  let classification = 'UNKNOWN';
  let confidence = 0.5;
  let reason = 'No binary content was supplied for local verification.';

  if (/\b(after|completed|completion|fixed|repaired|restored|cleaned|cleared|resolved|done)\b/.test(combined) || evidenceType === 'AFTER') {
    classification = /\b(completion|completed|after)\b/.test(combined) ? 'COMPLETION_EVIDENCE' : 'AFTER';
    confidence = hasContent ? 0.9 : 0.75;
    reason = 'Classified as post-action completion proof from file metadata and evidence context.';
  } else if (/\b(inspect|inspection|survey|audit|field\s*visit|report)\b/.test(combined)) {
    classification = 'INSPECTION_REPORT';
    confidence = hasContent ? 0.88 : 0.72;
    reason = 'Classified as an official inspection or field verification report.';
  } else if (/\b(before|complaint|broken|dirty|damaged|clogged|pothole|leak)\b/.test(combined) || evidenceType === 'BEFORE') {
    classification = 'BEFORE';
    confidence = hasContent ? 0.85 : 0.7;
    reason = 'Classified as pre-repair baseline evidence of the reported civic issue.';
  } else if (fileType === 'application/pdf' || fileType === 'text/plain' || evidenceType === 'OFFICIAL_DOCUMENT') {
    if (hasContent) {
      classification = fileType.startsWith('image/') ? 'COMPLETION_EVIDENCE' : 'OFFICIAL_DOCUMENT';
      confidence = 0.78;
      reason = fileType.startsWith('image/')
        ? 'Validated photographic upload submitted as official completion evidence.'
        : 'Validated official document attached to the case resolution record.';
    }
  } else if (hasContent && fileType.startsWith('image/')) {
    classification = 'COMPLETION_EVIDENCE';
    confidence = 0.76;
    reason = 'Validated image upload submitted by the authority.';
  }

  const relatedIssues = [];
  if (/road|pothole|asphalt|resurfac/i.test(combined)) relatedIssues.push('Road repair');
  if (/drain|sewer|clog|overflow/i.test(combined)) relatedIssues.push('Drainage clearing');
  if (/light|lamp|pole|bulb/i.test(combined)) relatedIssues.push('Streetlight restoration');
  if (/garbage|waste|trash|sanitation|clean|toilet/i.test(combined)) relatedIssues.push('Sanitation & cleaning');
  if (/water|pipe|leak|supply/i.test(combined)) relatedIssues.push('Water supply & pipe');

  return {
    classification,
    relatedIssues,
    confidence,
    reason,
    analyzedAt: new Date()
  };
}
