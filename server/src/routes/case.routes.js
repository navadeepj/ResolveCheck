import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import Case from '../models/Case.js';
import Analysis from '../models/Analysis.js';
import Document from '../models/Document.js';
import CaseHistory from '../models/CaseHistory.js';
import { requireAuth, requireVerifiedUser } from '../middleware/auth.js';
import { ok, fail } from '../lib/api.js';
import { analyzeAndSave } from './ai.routes.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { normalizeWorkflowLevel } from '../config/workflow.js';
import { deleteStoredFilesForCase } from '../services/fileStorage.js';

const router = Router();
router.use(requireAuth);

const optionalDate = z.preprocess((value) => value === '' ? null : value, z.coerce.date().nullable().optional());
const location = z.union([
  z.string().trim().max(240),
  z.object({
    address: z.string().trim().max(240).optional(),
    state: z.string().trim().max(120).optional(),
    district: z.string().trim().max(120).optional(),
    city: z.string().trim().max(120).optional(),
    locality: z.string().trim().max(120).optional(),
    pincode: z.string().trim().regex(/^\d{4,10}$/).optional(),
    latitude: z.number().gte(-90).lte(90).optional(),
    longitude: z.number().gte(-180).lte(180).optional()
  }).strict()
]);

const evidenceUrl = z.string().trim().max(2000).refine(
  (value) => /^https?:\/\//i.test(value) || /^\/api\/files\/[a-f0-9]{24}$/i.test(value),
  'Evidence URL must use HTTP(S) or a verified uploaded ResolveCheck file.'
);

const evidence = z.array(z.object({
  documentId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  url: evidenceUrl,
  title: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(2000).optional().default(''),
  fileName: z.string().trim().max(255).optional(),
  fileType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().max(10 * 1024 * 1024).optional(),
  evidenceType: z.enum(['BEFORE', 'SUPPORTING']).optional().default('BEFORE'),
  validated: z.boolean().optional().default(true)
}).strict()).max(10).optional().default([]);

// Citizen writes are allow-listed; protected response, analysis, status, and
// audit fields are rejected rather than silently discarded.
export const caseInput = z.object({
  title: z.string().trim().min(3).max(160),
  department: z.string().trim().max(120).optional().default(''),
  grievanceId: z.string().trim().max(80).optional().default(''),
  location: location.optional().default(''),
  submittedAt: optionalDate,
  complaintText: z.string().trim().min(5).max(50000).optional(),
  citizenEvidence: evidence
}).strict().refine((value) => value.complaintText !== undefined, 'A grievance description is required.');

export const casePatch = caseInput.innerType().partial().strict();

const record = (item, req, eventType, detail, metadata = {}) => CaseHistory.create({
  caseId: item.id,
  actorId: req.auth.sub,
  actorRole: req.auth.role,
  eventType,
  detail,
  metadata
});

const ownCase = async (id, userId) => {
  if (!mongoose.isValidObjectId(id)) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
  const item = await Case.findOne({ _id: id, userId });
  if (!item) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
  return item;
};

async function linkUploadedDocuments(citizenEvidence, caseId, userId) {
  const docIds = citizenEvidence
    .map((entry) => entry.documentId)
    .filter((id) => id && mongoose.isValidObjectId(id));
  if (docIds.length) {
    await Document.updateMany(
      { _id: { $in: docIds }, userId },
      { $set: { caseId } }
    );
  }
}

router.get('/', asyncHandler(async (req, res) => {
  const cases = await Case.find({ userId: req.auth.sub }).sort({ updatedAt: -1 }).select('-complaintText');
  ok(res, { cases });
}));

router.post('/', requireVerifiedUser, asyncHandler(async (req, res) => {
  const input = caseInput.parse(req.body);
  const { citizenEvidence, complaintText, ...fields } = input;
  const status = complaintText ? 'READY' : 'DRAFT';
  const item = await Case.create({
    ...fields,
    complaintText,
    citizenEvidence,
    status,
    administrativeStatus: 'SUBMITTED',
    submittedAt: fields.submittedAt || new Date(),
    userId: req.auth.sub
  });
  await linkUploadedDocuments(citizenEvidence, item.id, req.auth.sub);
  await record(item, req, 'CASE_CREATED', `Request submitted to ${item.department || 'department queue'}.`);
  ok(res, { case: item }, 201);
}));

router.get('/:id/analysis', asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  const analysis = await Analysis.findOne({ caseId: item.id });
  if (!analysis) throw fail('ANALYSIS_NOT_FOUND', 'This case has not been analyzed yet.', 404);
  ok(res, { analysis: analysis.status === 'FAILED' ? { status: analysis.status, progress: 0, errorMessage: analysis.errorMessage } : analysis });
}));

router.get('/:id/timeline', asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  const timeline = await CaseHistory.find({ caseId: item.id }).sort({ createdAt: 1 });
  ok(res, { timeline });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  const [analysis, timeline] = await Promise.all([
    Analysis.findOne({ caseId: item.id }),
    CaseHistory.find({ caseId: item.id }).sort({ createdAt: 1 })
  ]);
  ok(res, { case: item, analysis, timeline });
}));

router.patch('/:id', requireVerifiedUser, asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  if (normalizeWorkflowLevel(item.administrativeStatus) !== 'SUBMITTED') {
    throw fail('CASE_LOCKED', 'Case details cannot be modified after an official has started reviewing the request.', 409);
  }
  const input = casePatch.parse(req.body);
  const complaintText = input.complaintText;
  const textChanged = complaintText !== undefined && complaintText !== item.complaintText;
  const { citizenEvidence: _citizenEvidence, complaintText: _complaintText, ...fields } = input;
  Object.assign(item, fields);
  if (complaintText !== undefined) item.complaintText = complaintText;
  if (input.citizenEvidence !== undefined) {
    item.citizenEvidence = input.citizenEvidence;
    await linkUploadedDocuments(input.citizenEvidence, item.id, req.auth.sub);
  }
  if (textChanged) {
    await Analysis.deleteOne({ caseId: item.id });
    item.status = item.complaintText ? 'READY' : 'DRAFT';
    item.resolutionCoverage = undefined;
  } else {
    item.status = item.complaintText ? (item.status === 'ANALYZED' ? 'ANALYZED' : 'READY') : 'DRAFT';
  }
  await item.save();
  await record(item, req, 'CASE_UPDATED', 'Case details updated.');
  ok(res, { case: item });
}));

router.delete('/:id', requireVerifiedUser, asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  if (normalizeWorkflowLevel(item.administrativeStatus) !== 'SUBMITTED') {
    throw fail('CASE_LOCKED', 'Cases under review, under process, or completed cannot be deleted.', 409);
  }
  await Promise.all([
    Analysis.deleteOne({ caseId: item.id }),
    deleteStoredFilesForCase(item.id)
  ]);
  await item.deleteOne();
  ok(res, { message: 'Case and its attachments were deleted.' });
}));

router.post('/:id/analyze', requireVerifiedUser, asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  const result = await analyzeAndSave(item);
  await record(item, req, 'ANALYSIS_COMPLETED', `Resolution verification completed; coverage scored at ${result.analysis.coverageScore}%.`);
  ok(res, result);
}));

router.post('/:id/verify-completion', requireVerifiedUser, asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  if (normalizeWorkflowLevel(item.administrativeStatus) !== 'COMPLETED') {
    throw fail('CASE_NOT_COMPLETED', 'You can confirm or dispute completion only after the official marks the case as Completed.', 409);
  }
  const input = z.object({
    decision: z.enum(['CONFIRMED_COMPLETED', 'DISPUTED']),
    comment: z.string().trim().max(2000).optional().default('')
  }).strict().parse(req.body);

  item.citizenVerification = {
    status: input.decision,
    comment: input.comment,
    verifiedAt: new Date()
  };

  if (input.decision === 'DISPUTED') {
    item.administrativeStatus = 'UNDER_REVIEW';
    await item.save();
    await record(item, req, 'CITIZEN_COMPLETION_DISPUTED', input.comment || 'Citizen reported the issue is not yet completed and requested re-verification.');
  } else {
    await item.save();
    await record(item, req, 'CITIZEN_COMPLETION_CONFIRMED', input.comment || 'Citizen verified and confirmed the issue is completed.');
  }

  ok(res, { case: item });
}));

router.post('/:id/followup', requireVerifiedUser, asyncHandler(async (req, res) => {
  const item = await ownCase(req.params.id, req.auth.sub);
  const analysis = await Analysis.findOne({ caseId: item.id });
  if (!analysis || analysis.status !== 'COMPLETED') {
    throw fail('ANALYSIS_NOT_READY', 'A completed analysis is required before preparing a follow-up.', 409);
  }
  const openIssues = analysis.issues.filter((issue) => issue.status !== 'RESOLVED');
  const text = `Subject: Follow-up on grievance${item.grievanceId ? ` ${item.grievanceId}` : ''}\n\nDear ${item.department || 'Grievance Officer'},\n\nI am following up on my grievance, “${item.title}”. Based on the response received, I would appreciate clarification or action on the following matters:\n\n${openIssues.map((issue, i) => `${i + 1}. ${issue.description}: ${issue.reason}`).join('\n')}\n\nPlease share the action taken, supporting details, and the expected timeline for each pending matter.\n\nSincerely,\n[Your name]`;
  ok(res, { followup: text });
}));

export default router;
