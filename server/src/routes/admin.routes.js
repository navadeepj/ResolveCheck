import express, { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import Case from '../models/Case.js';
import Analysis from '../models/Analysis.js';
import CaseHistory from '../models/CaseHistory.js';
import { requireAuth, requireAuthorityAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { ok, fail } from '../lib/api.js';
import { validateEvidenceContent, EVIDENCE_CLASSIFICATIONS } from '../services/documentValidation.js';
import { classifyEvidenceLocally } from '../services/resolution/localEvidenceClassifier.js';
import { resolutionFor } from '../services/resolution/scoreEngine.js';
import { ALL_ADMINISTRATIVE_STATUSES, WORKFLOW_LEVELS, normalizeWorkflowLevel } from '../config/workflow.js';
import { saveValidatedUpload } from '../services/fileStorage.js';
import { analyzeAndSave } from './ai.routes.js';

const router = Router();
router.use(requireAuth, requireAuthorityAdmin);

const id = (value) => {
  if (!mongoose.isValidObjectId(value)) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
  return value;
};

const findCase = async (value) => {
  const item = await Case.findById(id(value));
  if (!item) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
  return item;
};

const event = (item, req, eventType, detail, metadata = {}) => CaseHistory.create({
  caseId: item.id,
  actorId: req.auth.sub,
  actorRole: req.auth.role,
  eventType,
  detail,
  metadata
});

const statuses = z.object({
  administrativeStatus: z.enum(ALL_ADMINISTRATIVE_STATUSES),
  note: z.string().trim().max(2000).optional()
}).strict();

const factCheckSchema = z.object({
  verdict: z.enum(['VERIFIED', 'NEEDS_CLARIFICATION', 'REJECTED']),
  summary: z.string().trim().min(3).max(5000),
  nextStatus: z.enum(['UNDER_REVIEW', 'UNDER_PROCESS']).optional()
}).strict();

export const evidenceEntry = z.object({
  documentId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  url: z.string().max(2000).refine(
    (value) => /^https?:\/\//i.test(value) || /^\/api\/files\/[a-f0-9]{24}$/i.test(value),
    'Evidence URL must use HTTP(S) or an uploaded ResolveCheck file.'
  ).optional(),
  title: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(2000).optional().default(''),
  fileName: z.string().trim().max(255).optional(),
  fileType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().max(25 * 1024 * 1024).optional(),
  evidenceType: z.enum(['BEFORE', 'AFTER', 'OFFICIAL_DOCUMENT']).optional().default('OFFICIAL_DOCUMENT'),
  content: z.string().optional()
}).strict().superRefine((value, ctx) => {
  if (!value.url && !value.content) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Evidence URL or data URL content is required.' });
  if (value.content) {
    if (!value.fileType) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fileType'], message: 'fileType is required when content is supplied.' });
    try { validateEvidenceContent(value.content, value.fileType); }
    catch { ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['content'], message: 'Evidence content must be a supported bounded base64 data URL matching fileType.' }); }
  }
});

export const officialEvidence = z.array(evidenceEntry).max(20).optional().default([]);
export const responseInput = z.object({
  text: z.string().trim().min(1).max(50000),
  actionTaken: z.string().trim().min(1).max(10000),
  completionDate: z.coerce.date(),
  evidence: officialEvidence,
  officialEvidence
}).strict().transform((value) => ({
  ...value,
  evidence: value.officialEvidence.length ? value.officialEvidence : value.evidence
}));

export { resolutionFor };

router.get('/dashboard', asyncHandler(async (_req, res) => {
  const [total, administrative, resolution, disputed] = await Promise.all([
    Case.countDocuments(),
    Case.aggregate([{ $group: { _id: '$administrativeStatus', count: { $sum: 1 } } }]),
    Case.aggregate([{ $group: { _id: '$resolutionStatus', count: { $sum: 1 } } }]),
    Case.countDocuments({ 'citizenVerification.status': 'DISPUTED' })
  ]);

  const byLevel = { SUBMITTED: 0, UNDER_REVIEW: 0, UNDER_PROCESS: 0, COMPLETED: 0 };
  for (const entry of administrative) {
    const level = normalizeWorkflowLevel(entry._id);
    byLevel[level] = (byLevel[level] || 0) + entry.count;
  }

  ok(res, {
    total,
    submitted: byLevel.SUBMITTED,
    underReview: byLevel.UNDER_REVIEW,
    underProcess: byLevel.UNDER_PROCESS,
    completed: byLevel.COMPLETED,
    disputed,
    administrativeStatus: administrative,
    resolutionStatus: resolution
  });
}));

router.get('/cases', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.department?.trim()) filter.department = req.query.department.trim();
  let cases = await Case.find(filter).sort({ updatedAt: -1 }).select('-complaintText').populate('userId', 'name email phone');
  if (req.query.level && WORKFLOW_LEVELS.includes(req.query.level)) {
    cases = cases.filter((item) => normalizeWorkflowLevel(item.administrativeStatus) === req.query.level);
  }
  ok(res, { cases });
}));

router.get('/cases/:id/history', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const history = await CaseHistory.find({ caseId: item.id }).sort({ createdAt: -1 });
  ok(res, { history });
}));

router.get('/cases/:id/timeline', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const timeline = await CaseHistory.find({ caseId: item.id }).sort({ createdAt: 1 });
  ok(res, { timeline });
}));

router.patch('/cases/:id', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = statuses.parse(req.body);
  const previous = { administrativeStatus: item.administrativeStatus, resolutionStatus: item.resolutionStatus };
  item.administrativeStatus = input.administrativeStatus;
  await item.save();
  await event(item, req, 'STATUS_CHANGED', input.note || `Status updated to ${normalizeWorkflowLevel(input.administrativeStatus)}.`, { previous, next: input });
  ok(res, { case: item });
}));

router.get('/cases/:id', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const [history, analysis] = await Promise.all([
    CaseHistory.find({ caseId: item.id }).sort({ createdAt: 1 }),
    Analysis.findOne({ caseId: item.id })
  ]);
  ok(res, { case: item, history, analysis });
}));

router.patch('/cases/:id/status', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = statuses.parse(req.body);
  const previous = { administrativeStatus: item.administrativeStatus, resolutionStatus: item.resolutionStatus };
  item.administrativeStatus = input.administrativeStatus;
  await item.save();
  await event(item, req, 'STATUS_CHANGED', input.note || `Status updated to ${normalizeWorkflowLevel(input.administrativeStatus)}.`, { previous, next: input });
  ok(res, { case: item });
}));

router.patch('/cases/:id/fact-check', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = factCheckSchema.parse(req.body);
  item.factCheck = {
    verdict: input.verdict,
    summary: input.summary,
    checkedBy: req.auth.sub,
    checkedAt: new Date()
  };
  if (input.nextStatus) {
    item.administrativeStatus = input.nextStatus;
  } else if (normalizeWorkflowLevel(item.administrativeStatus) === 'SUBMITTED') {
    item.administrativeStatus = 'UNDER_REVIEW';
  }
  await item.save();
  await event(item, req, 'FACT_CHECK_UPDATED', `Fact-check recorded (${input.verdict}): ${input.summary}`, {
    verdict: input.verdict,
    administrativeStatus: item.administrativeStatus
  });
  ok(res, { case: item });
}));

router.post('/cases/:id/update', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = z.object({
    text: z.string().trim().min(1).max(5000),
    level: z.enum(['UNDER_REVIEW', 'UNDER_PROCESS']).optional()
  }).strict().parse(req.body);

  const nextLevel = input.level || (normalizeWorkflowLevel(item.administrativeStatus) === 'SUBMITTED' ? 'UNDER_REVIEW' : normalizeWorkflowLevel(item.administrativeStatus));
  item.officialUpdates.push({ text: input.text, level: nextLevel, by: req.auth.sub });
  if (input.level || item.administrativeStatus === 'SUBMITTED') {
    item.administrativeStatus = nextLevel;
  }
  await item.save();
  await event(item, req, 'OFFICIAL_UPDATE_ADDED', input.text, { level: nextLevel });
  ok(res, { case: item });
}));

router.post('/cases/:id/response', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  if (!item.complaintText?.trim()) {
    throw fail('CASE_INCOMPLETE', 'A citizen complaint is required before submitting an official response.', 422);
  }
  const input = responseInput.parse(req.body);
  const previousResponse = item.officialResponse ? {
    text: item.officialResponse.text,
    actionTaken: item.officialResponse.actionTaken,
    completionDate: item.officialResponse.completionDate,
    submittedBy: item.officialResponse.submittedBy,
    submittedAt: item.officialResponse.submittedAt
  } : null;

  item.officialResponse = {
    text: input.text,
    actionTaken: input.actionTaken,
    completionDate: input.completionDate,
    submittedBy: req.auth.sub,
    submittedAt: new Date()
  };
  item.officialEvidence.push(...input.evidence.map((entry) => ({ ...entry, uploadedBy: req.auth.sub })));
  item.administrativeStatus = 'COMPLETED';
  item.citizenVerification = { status: 'PENDING', comment: '' };
  item.status = 'READY';
  await item.save();

  await event(item, req, 'OFFICIAL_RESPONSE_ADDED', 'Official completed track published.', {
    previousResponse,
    actionTaken: input.actionTaken,
    completionDate: input.completionDate,
    evidenceCount: input.evidence.length
  });

  const result = await analyzeAndSave(item);
  ok(res, { case: result.case, analysis: result.analysis });
}));

router.post('/cases/:id/evidence', express.json({ limit: '14mb' }), asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = evidenceEntry.parse(req.body);
  const { content, ...metadata } = input;

  let persistedFile = {};
  if (content) {
    const saved = await saveValidatedUpload({
      userId: req.auth.sub,
      caseId: item.id,
      type: 'RESPONSE',
      fileName: input.fileName || input.title || 'official-evidence',
      mimeType: input.fileType,
      content,
      requirePhoto: false
    });
    persistedFile = {
      documentId: saved.file.documentId,
      url: saved.file.url,
      fileName: saved.file.fileName,
      fileType: saved.file.fileType,
      fileSize: saved.file.fileSize
    };
  }

  const aiClassification = classifyEvidenceLocally({
    fileName: persistedFile.fileName || input.fileName,
    title: input.title,
    description: input.description,
    fileType: persistedFile.fileType || input.fileType,
    evidenceType: input.evidenceType,
    hasContent: Boolean(content || input.url)
  });

  item.officialEvidence.push({
    ...metadata,
    ...persistedFile,
    evidenceType: input.evidenceType === 'OFFICIAL_DOCUMENT' && (persistedFile.fileType || input.fileType || '').startsWith('image/')
      ? 'AFTER'
      : input.evidenceType,
    aiClassification,
    relatedIssues: aiClassification.relatedIssues,
    confidence: aiClassification.confidence,
    reason: aiClassification.reason,
    uploadedBy: req.auth.sub
  });

  await item.save();
  const created = item.officialEvidence[item.officialEvidence.length - 1];
  await event(item, req, 'EVIDENCE_ADDED', `Completion evidence attached: ${created.fileName || created.title || 'file'}.`, {
    title: created.title,
    url: created.url,
    evidenceType: created.evidenceType,
    fileName: created.fileName,
    fileType: created.fileType,
    fileSize: created.fileSize
  });
  ok(res, { case: item, evidence: created }, 201);
}));

router.patch('/cases/:id/evidence/:evidenceId/classification', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  if (!mongoose.isValidObjectId(req.params.evidenceId)) throw fail('EVIDENCE_NOT_FOUND', 'Evidence could not be found.', 404);
  const entry = item.officialEvidence.id(req.params.evidenceId);
  if (!entry) throw fail('EVIDENCE_NOT_FOUND', 'Evidence could not be found.', 404);
  const input = z.object({ humanClassification: z.enum(EVIDENCE_CLASSIFICATIONS) }).strict().parse(req.body);
  entry.humanClassification = input.humanClassification;
  entry.correctedBy = req.auth.sub;
  entry.correctedAt = new Date();
  await item.save();
  await event(item, req, 'EVIDENCE_CLASSIFICATION_CORRECTED', 'Authority corrected an evidence classification.', {
    evidenceId: entry.id,
    humanClassification: input.humanClassification
  });
  ok(res, { evidence: entry });
}));

export default router;
