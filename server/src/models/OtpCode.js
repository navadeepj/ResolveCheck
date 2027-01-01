import mongoose from 'mongoose';

const otpCodeSchema = new mongoose.Schema({
  channel: { type: String, enum: ['EMAIL', 'PHONE'], required: true },
  identifier: { type: String, required: true, trim: true, index: true },
  purpose: { type: String, enum: ['REGISTER', 'LOGIN'], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0, min: 0, max: 10 },
  lastSentAt: { type: Date, default: Date.now },
  consumedAt: Date,
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

otpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
otpCodeSchema.index({ channel: 1, identifier: 1, purpose: 1, createdAt: -1 });

export default mongoose.model('OtpCode', otpCodeSchema);
