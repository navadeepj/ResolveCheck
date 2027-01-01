import mongoose from 'mongoose';
import {
  ALL_ADMINISTRATIVE_STATUSES,
  CITIZEN_VERIFICATION_STATUSES,
  FACT_CHECK_VERDICTS
} from '../config/workflow.js';

const evidenceSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },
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
  relatedIssues: { type: [String], default: [] },
  confidence: { type: Number, min: 0, max: 1 },
  reason: { type: String, maxlength: 2000 },
  humanClassification: { type: String, enum: ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'] },
  correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  correctedAt: Date,
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  uploadedAt: { type: Date, default: Date.now }
}, { _id: true });

const citizenEvidenceSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document' },
  url: { type: String, maxlength: 2000 },
  title: { type: String, trim: true, maxlength: 200, default: '' },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  fileName: { type: String, trim: true, maxlength: 255 },
  fileType: { type: String, trim: true, maxlength: 120 },
  fileSize: { type: Number, min: 0, max: 10 * 1024 * 1024 },
  evidenceType: { type: String, enum: ['BEFORE', 'SUPPORTING'], default: 'BEFORE' },
  validated: { type: Boolean, default: false },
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
  citizenEvidence: { type: [citizenEvidenceSchema], default: [] },
  status: { type: String, enum: ['DRAFT', 'READY', 'ANALYZING', 'ANALYZED', 'ANALYSIS_FAILED'], default: 'DRAFT' },
  administrativeStatus: { type: String, enum: ALL_ADMINISTRATIVE_STATUSES, default: 'SUBMITTED' },
  resolutionStatus: { type: String, enum: ['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION'], default: 'INSUFFICIENT_INFORMATION' },
  factCheck: {
    verdict: { type: String, enum: FACT_CHECK_VERDICTS, default: 'PENDING' },
    summary: { type: String, trim: true, maxlength: 5000, default: '' },
    checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    checkedAt: Date
  },
  officialUpdates: { type: [{ text: String, level: String, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now } }], default: [] },
  officialResponse: {
    text: { type: String, trim: true },
    actionTaken: { type: String, trim: true },
    completionDate: Date,
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submittedAt: Date
  },
  officialEvidence: { type: [evidenceSchema], default: [] },
  citizenVerification: {
    status: { type: String, enum: CITIZEN_VERIFICATION_STATUSES, default: 'PENDING' },
    comment: { type: String, trim: true, maxlength: 2000, default: '' },
    verifiedAt: Date
  },
  resolutionCoverage: { type: Number, min: 0, max: 100 },
}, { timestamps: true });

export default mongoose.model('Case', caseSchema);
