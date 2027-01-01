import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Document from '../models/Document.js';
import { env } from '../config/env.js';
import { decodeDataUrl, validateStoredBinary } from './documentValidation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = env.uploadDir ? path.resolve(env.uploadDir) : path.resolve(__dirname, '../../uploads');

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt'
};

export async function saveValidatedUpload({
  userId,
  caseId,
  type = 'SUPPORTING',
  fileName,
  mimeType,
  content,
  requirePhoto = false
}) {
  const { buffer } = decodeDataUrl(content, mimeType);
  const details = validateStoredBinary(buffer, mimeType, { requirePhoto });
  await fs.mkdir(UPLOADS_DIR, { recursive: true });

  const ext = EXT_BY_MIME[mimeType] || '.bin';
  const publicId = `${crypto.randomUUID()}${ext}`;
  const diskPath = path.resolve(UPLOADS_DIR, publicId);
  await fs.writeFile(diskPath, buffer);

  const doc = await Document.create({
    ...(caseId ? { caseId } : {}),
    userId,
    type,
    originalName: String(fileName || `upload${ext}`).slice(0, 255),
    mimeType,
    sizeBytes: buffer.length,
    status: 'READY',
    storage: {
      provider: 'local',
      publicId,
      url: ''
    },
    validation: {
      validated: true,
      validatedAt: new Date(),
      width: details.width || undefined,
      height: details.height || undefined,
      sha256: details.sha256
    }
  });

  doc.storage.url = `/api/files/${doc.id}`;
  await doc.save();

  return {
    document: doc,
    file: {
      documentId: doc.id,
      url: doc.storage.url,
      fileName: doc.originalName,
      fileType: doc.mimeType,
      fileSize: doc.sizeBytes,
      width: details.width || undefined,
      height: details.height || undefined,
      validated: true
    }
  };
}

export async function readValidatedFile(doc) {
  const publicId = path.basename(doc?.storage?.publicId || '');
  if (!publicId) return null;
  const fullPath = path.resolve(UPLOADS_DIR, publicId);
  if (!fullPath.startsWith(UPLOADS_DIR + path.sep)) return null;
  return fs.readFile(fullPath);
}

export async function deleteStoredFilesForCase(caseId) {
  const docs = await Document.find({ caseId });
  for (const doc of docs) {
    const publicId = path.basename(doc?.storage?.publicId || '');
    if (publicId) {
      const fullPath = path.resolve(UPLOADS_DIR, publicId);
      if (fullPath.startsWith(UPLOADS_DIR + path.sep)) {
        await fs.unlink(fullPath).catch(() => {});
      }
    }
  }
  await Document.deleteMany({ caseId });
}
