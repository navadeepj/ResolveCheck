import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import Case from '../models/Case.js';
import CaseHistory from '../models/CaseHistory.js';
import { requireAuth, requireAuthorityAdmin } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { ok, fail } from '../lib/api.js';
import Analysis from '../models/Analysis.js';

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
  caseId: item.id, actorId: req.auth.sub, actorRole: req.auth.role, eventType, detail, metadata
});
const statuses = z.object({
  administrativeStatus: z.enum(['SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'IN_PROGRESS', 'ACTION_TAKEN', 'RESPONSE_SUBMITTED', 'CLOSED']).optional(),
  resolutionStatus: z.enum(['RESOLVED', 'PARTIALLY_RESOLVED', 'UNRESOLVED', 'INSUFFICIENT_INFORMATION']).optional()
}).refine((v) => v.administrativeStatus || v.resolutionStatus, 'At least one status is required.');
export const evidenceEntry = z.object({
  url: z.string().url().max(2000),
  title: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(2000).optional().default(''),
  fileName: z.string().trim().max(255).optional(),
  fileType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().max(25 * 1024 * 1024).optional(),
  evidenceType: z.enum(['BEFORE', 'AFTER', 'OFFICIAL_DOCUMENT']).optional().default('OFFICIAL_DOCUMENT')
}).strict();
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
export const resolutionFor = (issues) => {
  if (!issues.length) return 'INSUFFICIENT_INFORMATION';
  if (issues.every((issue) => issue.status === 'RESOLVED')) return 'RESOLVED';
  if (issues.some((issue) => issue.status === 'PARTIALLY_RESOLVED')) return 'PARTIALLY_RESOLVED';
  if (issues.every((issue) => issue.status === 'INSUFFICIENT_INFORMATION')) return 'INSUFFICIENT_INFORMATION';
  return 'UNRESOLVED';
};

router.get('/dashboard', asyncHandler(async (_req, res) => {
  const [total, administrative, resolution] = await Promise.all([
    Case.countDocuments(),
    Case.aggregate([{ $group: { _id: '$administrativeStatus', count: { $sum: 1 } } }]),
    Case.aggregate([{ $group: { _id: '$resolutionStatus', count: { $sum: 1 } } }])
  ]);
  ok(res, { total, administrativeStatus: administrative, resolutionStatus: resolution });
}));
router.get('/cases', asyncHandler(async (_req, res) => {
  const cases = await Case.find().sort({ updatedAt: -1 }).select('-complaintText').populate('userId', 'name email');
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
// Compatibility endpoint for admin clients editing a case from its detail view.
router.patch('/cases/:id', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = statuses.parse(req.body);
  const previous = { administrativeStatus: item.administrativeStatus, resolutionStatus: item.resolutionStatus };
  Object.assign(item, input);
  await item.save();
  await event(item, req, 'STATUS_CHANGED', 'Case status changed.', { previous, next: input });
  ok(res, { case: item });
}));
router.get('/cases/:id', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const history = await CaseHistory.find({ caseId: item.id }).sort({ createdAt: -1 });
  ok(res, { case: item, history });
}));
router.patch('/cases/:id/status', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = statuses.parse(req.body);
  const previous = { administrativeStatus: item.administrativeStatus, resolutionStatus: item.resolutionStatus };
  Object.assign(item, input);
  await item.save();
  await event(item, req, 'STATUS_CHANGED', 'Case status changed.', { previous, next: input });
  ok(res, { case: item });
}));
router.post('/cases/:id/update', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = z.object({ text: z.string().trim().min(1).max(5000) }).parse(req.body);
  item.officialUpdates.push({ text: input.text, by: req.auth.sub });
  if (item.administrativeStatus === 'SUBMITTED') item.administrativeStatus = 'UNDER_REVIEW';
  await item.save(); await event(item, req, 'OFFICIAL_UPDATE_ADDED', input.text);
  ok(res, { case: item });
}));
router.post('/cases/:id/response', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  if (!item.complaintText?.trim()) throw fail('CASE_INCOMPLETE', 'A citizen complaint is required before submitting an official response.', 422);
  const input = responseInput.parse(req.body);
  const previousResponse = item.officialResponse ? {
    text: item.officialResponse.text,
    actionTaken: item.officialResponse.actionTaken,
    completionDate: item.officialResponse.completionDate,
    submittedBy: item.officialResponse.submittedBy,
    submittedAt: item.officialResponse.submittedAt
  } : null;
  item.officialResponse = { text: input.text, actionTaken: input.actionTaken, completionDate: input.completionDate, submittedBy: req.auth.sub, submittedAt: new Date() };
  item.officialEvidence.push(...input.evidence.map((entry) => ({ ...entry, uploadedBy: req.auth.sub })));
  item.administrativeStatus = 'RESPONSE_SUBMITTED';
  // An official response is a claim, not proof. Gemini analysis is an explicit
  // action through the protected /api/ai endpoint, never an implicit side effect.
  await Analysis.deleteOne({ caseId: item.id });
  item.status = 'READY'; item.resolutionCoverage = undefined; item.resolutionStatus = 'INSUFFICIENT_INFORMATION';
  await item.save(); await event(item, req, 'OFFICIAL_RESPONSE_ADDED', 'Official response added.', { previousResponse, actionTaken: input.actionTaken, completionDate: input.completionDate, evidenceCount: input.evidence.length });
  ok(res, { case: item, analysis: null });
}));
router.post('/cases/:id/evidence', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  const input = evidenceEntry.parse(req.body);
  item.officialEvidence.push({ ...input, uploadedBy: req.auth.sub });
  await item.save(); await event(item, req, 'EVIDENCE_ADDED', 'Evidence metadata added.', {
    title: input.title, url: input.url, evidenceType: input.evidenceType,
    fileName: input.fileName, fileType: input.fileType, fileSize: input.fileSize
  });
  ok(res, { case: item });
}));
router.patch('/cases/:id/evidence/:evidenceId/classification', asyncHandler(async (req, res) => {
  const item = await findCase(req.params.id);
  if (!mongoose.isValidObjectId(req.params.evidenceId)) throw fail('EVIDENCE_NOT_FOUND', 'Evidence could not be found.', 404);
  const entry = item.officialEvidence.id(req.params.evidenceId);
  if (!entry) throw fail('EVIDENCE_NOT_FOUND', 'Evidence could not be found.', 404);
  const input = z.object({ humanClassification: z.enum(['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN']) }).strict().parse(req.body);
  entry.humanClassification = input.humanClassification;
  entry.correctedBy = req.auth.sub;
  entry.correctedAt = new Date();
  await item.save();
  await event(item, req, 'EVIDENCE_CLASSIFICATION_CORRECTED', 'Authority corrected an evidence classification.', { evidenceId: entry.id, humanClassification: input.humanClassification });
  ok(res, { evidence: entry });
}));
export default router;
