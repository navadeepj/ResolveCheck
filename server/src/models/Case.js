import mongoose from 'mongoose';
const evidenceSchema = new mongoose.Schema({
  // Older records always have a URL. New metadata-only uploads may not have
  // storage yet, so URL is intentionally optional.
  url: { type: String, maxlength: 2000 },
  title: { type: String, trim: true, maxlength: 200, default: '' },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  fileName: { type: String, trim: true, maxlength: 255 },
  fileType: { type: String, trim: true, maxlength: 120 },
  fileSize: { type: Number, min: 0, max: 25 * 1024 * 1024 },
  evidenceType: { type: String, enum: ['BEFORE', 'AFTER', 'OFFICIAL_DOCUMENT'], default: 'OFFICIAL_DOCUMENT' },
  aiClassification: {
    classification: { type: String, enum: ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'] },
    relatedIssues: { type: [String], default: [] },
    confidence: { type: Number, min: 0, max: 1 },
    reason: { type: String, maxlength: 2000 },
    analyzedAt: Date
  },
  // Denormalized fields keep the simplified evidence contract convenient for
  // clients while aiClassification retains the complete provider result.
  relatedIssues: { type: [String], default: [] },
  confidence: { type: Number, min: 0, max: 1 },
  reason: { type: String, maxlength: 2000 },
  humanClassification: { type: String, enum: ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'] },
  correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  correctedAt: Date,
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploadedAt: { type: Date, default: Date.now }
}, { _id: true });
const caseSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  department: { type: String, trim: true, maxlength: 120 },
  grievanceId: { type: String, trim: true, maxlength: 80 },
  submittedAt: Date,
  location: {
    type: mongoose.Schema.Types.Mixed,
    default: '',
  },
  complaintText: { type: String, default: '', maxlength: 50000 },
  citizenEvidence: { type: [{ url: String, title: String, description: String }], default: [] },
  status: { type: String, enum: ['DRAFT', 'READY', 'ANALYZING', 'ANALYZED', 'ANALYSIS_FAILED'], default: 'DRAFT' },
  administrativeStatus: { type: String, enum: ['SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'IN_PROGRESS', 'ACTION_TAKEN', 'RESPONSE_SUBMITTED', 'CLOSED'], default: 'SUBMITTED' },
  resolutionStatus: { type: String, enum: ['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION'], default: 'INSUFFICIENT_INFORMATION' },
  officialUpdates: { type: [{ text: String, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now } }], default: [] },
  officialResponse: {
    text: { type: String, trim: true },
    actionTaken: { type: String, trim: true },
    completionDate: Date,
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submittedAt: Date
  },
  officialEvidence: { type: [evidenceSchema], default: [] },
  resolutionCoverage: { type: Number, min: 0, max: 100 },
}, { timestamps: true });
export default mongoose.model('Case', caseSchema);
