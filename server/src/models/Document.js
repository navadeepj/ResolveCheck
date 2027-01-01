import mongoose from 'mongoose';

export const DOCUMENT_TYPES = ['COMPLAINT', 'RESPONSE', 'SUPPORTING'];
export const DOCUMENT_STATUSES = ['PENDING', 'UPLOADING', 'READY', 'FAILED'];
export const DOCUMENT_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'];
export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

const documentSchema = new mongoose.Schema({
  caseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Case', index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: DOCUMENT_TYPES, required: true },
  originalName: { type: String, required: true, trim: true, maxlength: 255 },
  mimeType: { type: String, enum: DOCUMENT_MIME_TYPES, required: true },
  sizeBytes: { type: Number, required: true, min: 1, max: MAX_DOCUMENT_BYTES },
  status: { type: String, enum: DOCUMENT_STATUSES, default: 'PENDING' },
  storage: {
    provider: { type: String, enum: ['local', 'cloudinary'], default: 'local' },
    publicId: { type: String, maxlength: 500 },
    url: { type: String, maxlength: 2000 }
  },
  validation: {
    validated: { type: Boolean, default: false },
    validatedAt: Date,
    width: { type: Number, min: 0 },
    height: { type: Number, min: 0 },
    sha256: { type: String, maxlength: 64 },
    error: { type: String, maxlength: 500 }
  }
}, { timestamps: true });

documentSchema.index({ caseId: 1, type: 1 });
export default mongoose.model('Document', documentSchema);
