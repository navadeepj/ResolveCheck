import crypto from 'node:crypto';
import { z } from 'zod';
import { DOCUMENT_MIME_TYPES, DOCUMENT_TYPES, MAX_DOCUMENT_BYTES, PHOTO_MIME_TYPES } from '../models/Document.js';
import { fail } from '../lib/api.js';

export const documentMetadataSchema = z.object({
  type: z.enum(DOCUMENT_TYPES),
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.enum(DOCUMENT_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_DOCUMENT_BYTES)
});

export const EVIDENCE_CLASSIFICATIONS = ['BEFORE', 'AFTER', 'COMPLETION_EVIDENCE', 'INSPECTION_REPORT', 'OFFICIAL_DOCUMENT', 'OTHER', 'UNKNOWN'];
const dataUrl = /^data:(application\/pdf|image\/jpeg|image\/png|image\/webp|text\/plain);base64,[A-Za-z0-9+/]+={0,2}$/;

export function validateEvidenceContent(value, mimeType) {
  if (value === undefined) return;
  if (typeof value !== 'string' || value.length > 14 * 1024 * 1024) throw new z.ZodError([]);
  if (value.startsWith('data:')) {
    const match = value.match(/^data:([^;]+);base64,/);
    if (!match || match[1] !== mimeType || !dataUrl.test(value)) throw new z.ZodError([]);
    const bytes = Math.floor((value.length - value.indexOf(',') - 1) * 3 / 4);
    if (bytes > MAX_DOCUMENT_BYTES) throw new z.ZodError([]);
    return;
  }
  throw new z.ZodError([]);
}

export function decodeDataUrl(content, expectedMimeType) {
  validateEvidenceContent(content, expectedMimeType);
  const commaIdx = content.indexOf(',');
  const header = content.slice(0, commaIdx);
  const mimeMatch = header.match(/^data:([^;]+);base64$/);
  if (!mimeMatch) throw fail('INVALID_FILE', 'File must be encoded as a valid base64 data URL.', 422);
  const mimeType = mimeMatch[1];
  const buffer = Buffer.from(content.slice(commaIdx + 1), 'base64');
  if (!buffer.length || buffer.length > MAX_DOCUMENT_BYTES) {
    throw fail('INVALID_FILE_SIZE', `File size must be between 1 byte and ${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB.`, 422);
  }
  return { mimeType, buffer };
}

function parsePngDimensions(buf) {
  if (buf.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) if (buf[i] !== sig[i]) return null;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function parseJpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) { offset += 1; continue; }
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;
    const marker = buf[offset];
    offset += 1;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buf.length) break;
    const segmentLength = buf.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buf.length) break;
    const isSof = (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segmentLength >= 7) {
      return { height: buf.readUInt16BE(offset + 3), width: buf.readUInt16BE(offset + 5) };
    }
    offset += segmentLength;
  }
  return { width: 0, height: 0 };
}

function parseWebpDimensions(buf) {
  if (buf.length < 30) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && buf.length >= 30) {
    const w = 1 + buf.readUIntLE(24, 3);
    const h = 1 + buf.readUIntLE(27, 3);
    return { width: w, height: h };
  }
  if (chunk === 'VP8 ' && buf.length >= 30) {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }
  return { width: 0, height: 0 };
}

export function validateStoredBinary(buffer, mimeType, { requirePhoto = false, minWidth = 32, minHeight = 32 } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw fail('INVALID_FILE', 'Uploaded file is empty.', 422);
  }
  if (requirePhoto && !PHOTO_MIME_TYPES.includes(mimeType)) {
    throw fail('INVALID_PHOTO_TYPE', 'Photographs must be JPEG, PNG, or WebP images.', 422);
  }

  let dimensions = { width: 0, height: 0 };
  if (mimeType === 'image/png') {
    const dims = parsePngDimensions(buffer);
    if (!dims) throw fail('INVALID_PHOTO', 'The uploaded PNG file is invalid or corrupted.', 422);
    dimensions = dims;
  } else if (mimeType === 'image/jpeg') {
    const dims = parseJpegDimensions(buffer);
    if (!dims) throw fail('INVALID_PHOTO', 'The uploaded JPEG file is invalid or corrupted.', 422);
    dimensions = dims;
  } else if (mimeType === 'image/webp') {
    const dims = parseWebpDimensions(buffer);
    if (!dims) throw fail('INVALID_PHOTO', 'The uploaded WebP file is invalid or corrupted.', 422);
    dimensions = dims;
  } else if (mimeType === 'application/pdf') {
    if (buffer.toString('ascii', 0, 5) !== '%PDF-') {
      throw fail('INVALID_DOCUMENT', 'The uploaded PDF file header is invalid.', 422);
    }
  } else if (mimeType === 'text/plain') {
    if (buffer.includes(0)) throw fail('INVALID_DOCUMENT', 'Text files cannot contain binary null bytes.', 422);
  } else {
    throw fail('UNSUPPORTED_FILE_TYPE', 'Unsupported file format.', 422);
  }

  if (PHOTO_MIME_TYPES.includes(mimeType)) {
    if (buffer.length < 100) {
      throw fail('INVALID_PHOTO', 'Photograph file is too small to be a valid photo.', 422);
    }
    if ((dimensions.width && dimensions.width < minWidth) || (dimensions.height && dimensions.height < minHeight)) {
      throw fail('PHOTO_TOO_SMALL', `Photograph dimensions must be at least ${minWidth}x${minHeight} pixels.`, 422);
    }
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { ...dimensions, sha256 };
}

export function validateDocumentMetadata(metadata) {
  return documentMetadataSchema.parse(metadata);
}
