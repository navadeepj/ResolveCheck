import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { fail } from '../lib/api.js';
import User from '../models/User.js';

export function requireAuth(req, _res, next) {
  try {
    const token = req.cookies.resolvecheck_session;
    if (!token) throw fail('UNAUTHENTICATED', 'Please sign in to continue.', 401);
    req.auth = jwt.verify(token, env.jwtSecret);
    // Normalize tokens issued before the USER role was introduced.
    if (req.auth.role === 'citizen') req.auth.role = 'USER';
    next();
  } catch (error) {
    next(error.code ? error : fail('UNAUTHENTICATED', 'Your session has expired. Please sign in again.', 401));
  }
}

export function requireAuthorityAdmin(req, _res, next) {
  if (req.auth?.role !== 'AUTHORITY_ADMIN') {
    return next(fail('FORBIDDEN', 'Authority administrator access is required.', 403));
  }
  next();
}

export async function requireVerifiedUser(req, _res, next) {
  try {
    if (req.auth?.role === 'AUTHORITY_ADMIN') return next();
    const user = await User.findById(req.auth?.sub).select('isVerified emailVerified phoneVerified');
    if (!user) return next(fail('UNAUTHENTICATED', 'Your account could not be found.', 401));
    if (!user.isVerified && !user.emailVerified && !user.phoneVerified) {
      return next(fail('ACCOUNT_NOT_VERIFIED', 'Please verify your email or phone number with OTP before submitting a request.', 403));
    }
    next();
  } catch (error) {
    next(error);
  }
}
