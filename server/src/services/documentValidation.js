import { z } from 'zod';
import { DOCUMENT_MIME_TYPES, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES } from '../models/Document.js';

export const documentMetadataSchema = z.object({
  type: z.enum(DOCUMENT_TYPES),
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.enum(DOCUMENT_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_DOCUMENT_BYTES)
});

export const EVIDENCE_CLASSIFICATIONS = ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'];
const dataUrl = /^data:(application\/pdf|image\/jpeg|image\/png|text\/plain);base64,[A-Za-z0-9+/]+={0,2}$/;

export function validateEvidenceContent(value, mimeType) {
  if (value === undefined) return;
  if (typeof value !== 'string' || value.length > 14 * 1024 * 1024) throw new z.ZodError([]);
  if (value.startsWith('data:')) {
    const match = value.match(/^data:([^;]+);base64,/);
    if (!match || match[1] !== mimeType || !dataUrl.test(value)) throw new z.ZodError([]);
    const bytes = Math.floor((value.length - value.indexOf(',') - 1) * 3 / 4);
    if (bytes > 10 * 1024 * 1024) throw new z.ZodError([]);
    return;
  }
  throw new z.ZodError([]);
}

export function validateDocumentMetadata(metadata) {
  return documentMetadataSchema.parse(metadata);
}
