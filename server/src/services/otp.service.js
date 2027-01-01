import crypto from 'node:crypto';
import { z } from 'zod';
import OtpCode from '../models/OtpCode.js';
import { env } from '../config/env.js';
import { fail } from '../lib/api.js';

const emailSchema = z.string().trim().email().max(160);

export function normalizePhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^0\d{10}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^[1-9]\d{9,14}$/.test(cleaned)) return `+${cleaned}`;
  throw fail('INVALID_IDENTIFIER', 'Enter a valid email address or 10-to-15 digit phone number.', 422);
}

export function parseContactIdentifier(rawIdentifier, explicitChannel) {
  const raw = String(rawIdentifier || '').trim();
  if (!raw) throw fail('INVALID_IDENTIFIER', 'Email address or phone number is required.', 422);

  const isEmail = explicitChannel === 'EMAIL' || (!explicitChannel && raw.includes('@'));
  if (isEmail) {
    const parsed = emailSchema.safeParse(raw);
    if (!parsed.success) throw fail('INVALID_IDENTIFIER', 'Enter a valid email address.', 422);
    return { channel: 'EMAIL', identifier: parsed.data.toLowerCase() };
  }
  return { channel: 'PHONE', identifier: normalizePhone(raw) };
}

export function maskIdentifier(channel, identifier) {
  if (channel === 'EMAIL') {
    const [local, domain] = identifier.split('@');
    const prefix = local.slice(0, 2);
    return `${prefix}${'*'.repeat(Math.max(local.length - 2, 2))}@${domain}`;
  }
  return `${identifier.slice(0, 4)}****${identifier.slice(-3)}`;
}

export function hashOtpCode(channel, identifier, code) {
  const secret = env.jwtSecret || 'resolvecheck-local-otp-secret';
  return crypto.createHmac('sha256', secret).update(`${channel}:${identifier}:${code}`).digest('hex');
}

export function verifyOtpHash(channel, identifier, code, expectedHash) {
  const actual = Buffer.from(hashOtpCode(channel, identifier, code), 'hex');
  const expected = Buffer.from(String(expectedHash || ''), 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export async function dispatchOtp({ channel, identifier, code, purpose }) {
  if (env.otpWebhookUrl) {
    const response = await fetch(env.otpWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel, identifier, code, purpose })
    });
    if (!response.ok) throw fail('OTP_DELIVERY_FAILED', 'Unable to deliver verification OTP right now.', 502);
    return;
  }
  if (env.isProduction && !env.allowDevOtpPreview) {
    throw fail('OTP_DELIVERY_NOT_CONFIGURED', 'OTP delivery provider is not configured for production.', 503);
  }
  console.info(`[ResolveCheck OTP][${purpose}] ${channel} -> ${identifier}: ${code}`);
}

export async function issueOtpChallenge({ identifier: rawIdentifier, channel: explicitChannel, purpose }) {
  const { channel, identifier } = parseContactIdentifier(rawIdentifier, explicitChannel);
  const recent = await OtpCode.findOne({ channel, identifier, purpose, consumedAt: null }).sort({ createdAt: -1 });
  if (recent && Date.now() - new Date(recent.lastSentAt).getTime() < 30_000) {
    throw fail('OTP_COOLDOWN', 'Please wait 30 seconds before requesting another OTP.', 429);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const expiresInMinutes = env.otpExpiryMinutes;
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60 * 1000);

  await OtpCode.create({
    channel,
    identifier,
    purpose,
    codeHash: hashOtpCode(channel, identifier, code),
    expiresAt,
    lastSentAt: new Date()
  });

  await dispatchOtp({ channel, identifier, code, purpose });

  return {
    channel,
    identifier,
    maskedIdentifier: maskIdentifier(channel, identifier),
    expiresInMinutes,
    ...(env.allowDevOtpPreview ? { devOtpPreview: code } : {})
  };
}

export async function consumeOtpChallenge({ identifier: rawIdentifier, channel: explicitChannel, purpose, code }) {
  const { channel, identifier } = parseContactIdentifier(rawIdentifier, explicitChannel);
  const trimmedCode = String(code || '').trim();
  if (!/^\d{6}$/.test(trimmedCode)) throw fail('INVALID_OTP', 'Enter the 6-digit verification code.', 422);

  const challenge = await OtpCode.findOne({
    channel,
    identifier,
    purpose,
    consumedAt: null,
    expiresAt: { $gt: new Date() }
  }).sort({ createdAt: -1 });

  if (!challenge) {
    throw fail('OTP_EXPIRED', 'Verification code has expired or was not found. Request a new OTP.', 400);
  }
  if (challenge.attempts >= 5) {
    throw fail('OTP_ATTEMPTS_EXCEEDED', 'Too many incorrect attempts. Please request a new OTP.', 429);
  }

  if (!verifyOtpHash(channel, identifier, trimmedCode, challenge.codeHash)) {
    challenge.attempts += 1;
    await challenge.save();
    throw fail('INVALID_OTP', 'Incorrect verification code. Please check and try again.', 401);
  }

  challenge.consumedAt = new Date();
  await challenge.save();
  return { channel, identifier };
}
