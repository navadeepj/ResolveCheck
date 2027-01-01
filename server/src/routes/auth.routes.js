import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import User from '../models/User.js';
import { env } from '../config/env.js';
import { ok, fail } from '../lib/api.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { consumeOtpChallenge, issueOtpChallenge, parseContactIdentifier } from '../services/otp.service.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again later.' } }
});

const credentials = z.object({
  identifier: z.string().trim().min(3).max(160).optional(),
  email: z.string().trim().email().optional(),
  password: z.string().min(8).max(72)
}).refine((v) => v.identifier || v.email, 'Email or phone number is required.');

const registration = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(72),
  role: z.any().optional()
});

const otpRequestSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  channel: z.enum(['EMAIL', 'PHONE']).optional(),
  purpose: z.enum(['REGISTER', 'LOGIN']),
  name: z.string().trim().min(2).max(80).optional()
});

const otpVerifySchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  channel: z.enum(['EMAIL', 'PHONE']).optional(),
  purpose: z.enum(['REGISTER', 'LOGIN']),
  code: z.string().trim().regex(/^\d{6}$/),
  name: z.string().trim().min(2).max(80).optional(),
  password: z.string().min(8).max(72).optional(),
  role: z.any().optional()
});

const normalizedRole = (role) => role === 'citizen' ? 'USER' : role;
const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email || null,
  phone: user.phone || null,
  emailVerified: Boolean(user.emailVerified),
  phoneVerified: Boolean(user.phoneVerified),
  isVerified: Boolean(user.isVerified || user.emailVerified || user.phoneVerified),
  department: user.department || '',
  role: normalizedRole(user.role)
});

function setSession(res, user) {
  res.cookie(
    'resolvecheck_session',
    jwt.sign({ sub: user.id, role: normalizedRole(user.role) }, env.jwtSecret, { expiresIn: '7d' }),
    {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: env.isProduction ? 'none' : 'lax',
      maxAge: 604800000,
      path: '/'
    }
  );
}

router.post('/otp/request', authLimiter, asyncHandler(async (req, res) => {
  const input = otpRequestSchema.parse(req.body);
  const { channel, identifier } = parseContactIdentifier(input.identifier, input.channel);
  const query = channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
  const existing = await User.findOne(query);

  if (input.purpose === 'REGISTER') {
    if (!input.name) throw fail('VALIDATION_ERROR', 'Full name is required to register.', 422);
    if (existing && (existing.isVerified || existing.emailVerified || existing.phoneVerified)) {
      throw fail('ACCOUNT_EXISTS', 'An account with this email or phone number already exists. Please sign in.', 409);
    }
  } else if (!existing) {
    throw fail('ACCOUNT_NOT_FOUND', 'No registered account matches this email or phone number. Please register first.', 404);
  }

  const challenge = await issueOtpChallenge({ identifier, channel, purpose: input.purpose });
  ok(res, {
    channel: challenge.channel,
    maskedIdentifier: challenge.maskedIdentifier,
    expiresInMinutes: challenge.expiresInMinutes,
    ...(challenge.devOtpPreview ? { devOtpPreview: challenge.devOtpPreview } : {})
  });
}));

router.post('/otp/verify', authLimiter, asyncHandler(async (req, res) => {
  const input = otpVerifySchema.parse(req.body);
  const { channel, identifier } = await consumeOtpChallenge({
    identifier: input.identifier,
    channel: input.channel,
    purpose: input.purpose,
    code: input.code
  });

  const query = channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
  let user = await User.findOne(query);

  if (input.purpose === 'REGISTER') {
    if (user && (user.isVerified || user.emailVerified || user.phoneVerified)) {
      throw fail('ACCOUNT_EXISTS', 'An account with this email or phone number already exists.', 409);
    }
    const name = input.name || user?.name;
    if (!name) throw fail('VALIDATION_ERROR', 'Full name is required to complete registration.', 422);
    const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : undefined;

    if (!user) {
      user = await User.create({
        name,
        ...(channel === 'EMAIL' ? { email: identifier, emailVerified: true } : { phone: identifier, phoneVerified: true }),
        ...(passwordHash ? { passwordHash } : {}),
        isVerified: true,
        role: 'USER'
      });
    } else {
      user.name = name;
      if (channel === 'EMAIL') user.emailVerified = true;
      else user.phoneVerified = true;
      user.isVerified = true;
      if (passwordHash) user.passwordHash = passwordHash;
      await user.save();
    }
    setSession(res, user);
    return ok(res, { user: publicUser(user) }, 201);
  }

  if (!user) {
    throw fail('ACCOUNT_NOT_FOUND', 'Your account could not be found.', 404);
  }
  if (channel === 'EMAIL') user.emailVerified = true;
  else user.phoneVerified = true;
  user.isVerified = true;
  await user.save();

  setSession(res, user);
  ok(res, { user: publicUser(user) });
}));

router.post('/register', authLimiter, asyncHandler(async (req, res) => {
  const input = registration.parse(req.body);
  const user = await User.create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash: await bcrypt.hash(input.password, 12),
    isVerified: false,
    emailVerified: false,
    role: 'USER'
  });
  setSession(res, user);
  ok(res, { user: publicUser(user) }, 201);
}));

router.post('/login', authLimiter, asyncHandler(async (req, res) => {
  const input = credentials.parse(req.body);
  const { channel, identifier } = parseContactIdentifier(input.identifier || input.email);
  const query = channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
  const user = await User.findOne(query).select('+passwordHash');
  if (!user || !user.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw fail('INVALID_CREDENTIALS', 'Contact identifier or password is incorrect.', 401);
  }
  setSession(res, user);
  ok(res, { user: publicUser(user) });
}));

router.post('/logout', (_req, res) => {
  res.clearCookie('resolvecheck_session', {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? 'none' : 'lax',
    path: '/'
  });
  ok(res, { message: 'Signed out successfully.' });
});

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const user = await User.findById(req.auth.sub);
  if (!user) throw fail('UNAUTHENTICATED', 'Your account could not be found.', 401);
  ok(res, { user: publicUser(user) });
}));

export default router;
