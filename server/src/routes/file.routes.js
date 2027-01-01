import express, { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Case from '../models/Case.js';
import Document, { DOCUMENT_MIME_TYPES, DOCUMENT_TYPES } from '../models/Document.js';
import { requireAuth, requireVerifiedUser } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { fail, ok } from '../lib/api.js';
import { readValidatedFile, saveValidatedUpload } from '../services/fileStorage.js';

const router = Router();

const uploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  fileType: z.enum(DOCUMENT_MIME_TYPES),
  content: z.string().min(10),
  purpose: z.enum(['CITIZEN_PHOTO', 'OFFICIAL_EVIDENCE']).optional().default('CITIZEN_PHOTO'),
  type: z.enum(DOCUMENT_TYPES).optional(),
  caseId: z.string().optional()
}).strict();

router.post('/uploads', requireAuth, requireVerifiedUser, express.json({ limit: '14mb' }), asyncHandler(async (req, res) => {
  const input = uploadSchema.parse(req.body);
  let targetCaseId;
  if (input.caseId) {
    if (!mongoose.isValidObjectId(input.caseId)) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
    const filter = req.auth.role === 'AUTHORITY_ADMIN' ? { _id: input.caseId } : { _id: input.caseId, userId: req.auth.sub };
    const existing = await Case.findOne(filter);
    if (!existing) throw fail('CASE_NOT_FOUND', 'Case could not be found.', 404);
    targetCaseId = existing.id;
  }

  const requirePhoto = input.purpose === 'CITIZEN_PHOTO';
  const docType = input.type || (input.purpose === 'OFFICIAL_EVIDENCE' ? 'RESPONSE' : 'SUPPORTING');
  const saved = await saveValidatedUpload({
    userId: req.auth.sub,
    caseId: targetCaseId,
    type: docType,
    fileName: input.fileName,
    mimeType: input.fileType,
    content: input.content,
    requirePhoto
  });

  ok(res, saved, 201);
}));

router.get('/files/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw fail('FILE_NOT_FOUND', 'File could not be found.', 404);
  const doc = await Document.findById(req.params.id);
  if (!doc) throw fail('FILE_NOT_FOUND', 'File could not be found.', 404);

  const isAdmin = req.auth.role === 'AUTHORITY_ADMIN';
  const isOwner = String(doc.userId) === String(req.auth.sub);
  let isCaseOwner = false;
  if (!isAdmin && !isOwner && doc.caseId) {
    const item = await Case.findOne({ _id: doc.caseId, userId: req.auth.sub }).select('_id');
    isCaseOwner = Boolean(item);
  }
  if (!isAdmin && !isOwner && !isCaseOwner) {
    throw fail('FORBIDDEN', 'You do not have access to this file.', 403);
  }

  const buffer = await readValidatedFile(doc);
  if (!buffer) throw fail('FILE_NOT_FOUND', 'Stored file could not be located.', 404);

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.send(buffer);
}));

export default router;
