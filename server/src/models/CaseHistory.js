import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  caseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Case', required: true, index: true },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  actorRole: { type: String, enum: ['USER', 'AUTHORITY_ADMIN'], required: true },
  eventType: { type: String, required: true, trim: true },
  detail: { type: String, maxlength: 2000, default: '' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: { createdAt: true, updatedAt: false }, strict: true });
schema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'], function () {
  throw new Error('Case history is immutable.');
});

// History is append-only by design; routes never expose update/delete operations.
export default mongoose.model('CaseHistory', schema);
