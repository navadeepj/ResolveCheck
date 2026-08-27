import { z } from 'zod';
import { DOCUMENT_MIME_TYPES, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES } from '../models/Document.js';

export const documentMetadataSchema = z.object({
  type: z.enum(DOCUMENT_TYPES),
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.enum(DOCUMENT_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_DOCUMENT_BYTES)
});

export function validateDocumentMetadata(metadata) {
  return documentMetadataSchema.parse(metadata);
}
