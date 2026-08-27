import mongoose from 'mongoose';
const issueSchema = new mongoose.Schema({
  issueId: { type: String, required: true, match: /^ISSUE-\d{3}$/ },
  description: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
  category: { type: String, required: true, enum: ['infrastructure', 'public_service', 'general'] },
  status: { type: String, required: true, enum: ['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION'] },
  responseEvidence: { type: String, required: true, maxlength: 5000 },
  reason: { type: String, required: true, maxlength: 2000 },
  evidenceQuality: { type: String, required: true, enum: ['STRONG', 'LIMITED', 'INSUFFICIENT'] },
  recommendedAction: { type: String, required: true, maxlength: 2000 }
}, { _id: false });
const analysisSchema = new mongoose.Schema({
  caseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Case', required: true, unique: true },
  status: { type: String, enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'], default: 'PENDING' },
  progress: { type: Number, min: 0, max: 100, default: 0 },
  errorMessage: { type: String, maxlength: 1000 },
  coverageScore: { type: Number, required: function () { return this.status === 'COMPLETED'; }, min: 0, max: 100 },
  issues: { type: [issueSchema], required: function () { return this.status === 'COMPLETED'; }, default: [], validate: (v) => v.length <= 8 },
  summary: { type: String, required: function () { return this.status === 'COMPLETED'; }, default: '', maxlength: 2000 },
  recommendations: { type: [String], default: [], validate: (v) => v.length <= 8 }
  ,analysisVersion: { type: String, default: 'v1', maxlength: 40 },
  model: { type: String, maxlength: 100 },
  analysisStartedAt: Date,
  analysisCompletedAt: Date,
  evidenceAssessments: { type: [new mongoose.Schema({
    fileId: { type: String, required: true, maxlength: 100 },
    classification: { type: String, enum: ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'], required: true },
    relatedIssues: { type: [String], default: [] },
    reason: { type: String, required: true, maxlength: 2000 },
    confidence: { type: Number, min: 0, max: 1 },
    analyzedAt: { type: Date, default: Date.now }
  }, { _id: false })], default: [] },
  previousRuns: { type: [new mongoose.Schema({ analysisVersion: String, model: String, coverageScore: Number, resolutionStatus: String, completedAt: Date }, { _id: false })], default: [] }
}, { timestamps: true });
export default mongoose.model('Analysis', analysisSchema);
