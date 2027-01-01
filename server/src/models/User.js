import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  phone: { type: String, unique: true, sparse: true, trim: true },
  passwordHash: { type: String, select: false },
  emailVerified: { type: Boolean, default: false },
  phoneVerified: { type: Boolean, default: false },
  isVerified: { type: Boolean, default: false },
  department: { type: String, trim: true, maxlength: 120, default: '' },
  role: { type: String, enum: ['USER', 'AUTHORITY_ADMIN'], default: 'USER' }
}, { timestamps: true });

export default mongoose.model('User', userSchema);
