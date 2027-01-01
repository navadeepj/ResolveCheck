import { analyzeTexts } from '../resolution/analyzeText.js';
import { classifyEvidenceLocally } from '../resolution/localEvidenceClassifier.js';
import { resolutionFor } from '../resolution/scoreEngine.js';

export const LOCAL_ANALYSIS_VERSION = 'local-v2';
export const LOCAL_ANALYZER_MODEL = 'deterministic-rule-engine-v2';

export { resolutionFor };

export function analyzeCaseLocally(item) {
  const responseText = item.officialResponse?.text || '';
  const result = analyzeTexts(
    item.complaintText || '',
    responseText,
    item.officialEvidence || [],
    {
      actionTaken: item.officialResponse?.actionTaken || '',
      officialUpdates: item.officialUpdates || []
    }
  );

  const evidenceAssessments = (item.officialEvidence || []).map((entry) => {
    const existingClass = entry.humanClassification || entry.aiClassification?.classification;
    const localClass = classifyEvidenceLocally({
      fileName: entry.fileName || entry.title || '',
      title: entry.title || '',
      description: entry.description || '',
      fileType: entry.fileType || '',
      evidenceType: entry.evidenceType || 'OFFICIAL_DOCUMENT',
      hasContent: Boolean(entry.url || entry.documentId || entry.fileSize)
    });

    const classification = existingClass && existingClass !== 'UNKNOWN' ? existingClass : localClass.classification;
    const relatedIssues = entry.relatedIssues?.length ? entry.relatedIssues : localClass.relatedIssues;
    const reason = entry.humanClassification
      ? `Authority verified classification as ${entry.humanClassification}.`
      : (entry.aiClassification?.reason && entry.aiClassification?.classification !== 'UNKNOWN'
        ? entry.aiClassification.reason
        : localClass.reason);

    return {
      fileId: String(entry._id),
      classification,
      relatedIssues,
      reason,
      confidence: entry.confidence ?? localClass.confidence ?? 0.75,
      analyzedAt: new Date()
    };
  });

  const citizenPhotoCount = (item.citizenEvidence || []).length;
  const officialPhotoCount = (item.officialEvidence || []).filter((e) => (e.fileType || '').startsWith('image/') || e.evidenceType === 'AFTER').length;
  let summary = result.summary;
  if (citizenPhotoCount > 0 || officialPhotoCount > 0) {
    summary += ` Proof summary: ${citizenPhotoCount} citizen photo(s) on record and ${officialPhotoCount} official completion attachment(s).`;
  }

  return {
    coverageScore: result.coverageScore,
    issues: result.issues,
    summary: summary.slice(0, 2000),
    recommendations: result.recommendations.slice(0, 8),
    evidenceAssessments,
    analysisVersion: LOCAL_ANALYSIS_VERSION,
    model: LOCAL_ANALYZER_MODEL
  };
}
