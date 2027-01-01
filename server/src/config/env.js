import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config();

const required = ['MONGO_URI', 'JWT_SECRET', 'CLIENT_URL'];

export function parseClientUrls(raw) {
  return String(raw || '')
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

const isProduction = process.env.NODE_ENV === 'production';
const clientUrls = parseClientUrls(process.env.CLIENT_URL);

export const env = {
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGO_URI,
  mongoDnsServer: process.env.MONGO_DNS_SERVER,
  jwtSecret: process.env.JWT_SECRET,
  clientUrl: clientUrls[0] || '',
  clientUrls,
  allowVercelPreviews: process.env.ALLOW_VERCEL_PREVIEWS === 'true',
  uploadDir: process.env.UPLOAD_DIR?.trim() || '',
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
  otpExpiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES) || 10,
  otpWebhookUrl: process.env.OTP_WEBHOOK_URL || '',
  allowDevOtpPreview: process.env.OTP_DEV_PREVIEW === 'true' || (!isProduction && process.env.OTP_DEV_PREVIEW !== 'false'),
  useSecureCrossSiteCookies: isProduction || clientUrls.some((url) => /^https:\/\//i.test(url)),
  isProduction
};

export function isOriginAllowed(origin, config = env) {
  if (!origin) return true;
  const normalized = String(origin).trim().replace(/\/+$/, '');
  if (config.clientUrls.includes(normalized)) return true;
  if (config.allowVercelPreviews && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized)) return true;
  return false;
}

export function validateEnv() {
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if (!Number.isInteger(env.port) || env.port < 1 || env.port > 65535) throw new Error('PORT must be a valid TCP port.');
  if (env.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters long.');
  if (!env.clientUrls.length) throw new Error('CLIENT_URL must include at least one allowed origin.');
}
