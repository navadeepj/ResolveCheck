import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config();

const required = ['MONGO_URI', 'JWT_SECRET', 'CLIENT_URL'];
export const env = {
  port: Number(process.env.PORT),
  mongoUri: process.env.MONGO_URI,
  mongoDnsServer: process.env.MONGO_DNS_SERVER,
  jwtSecret: process.env.JWT_SECRET,
  clientUrl: process.env.CLIENT_URL,
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
  otpExpiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES) || 10,
  otpWebhookUrl: process.env.OTP_WEBHOOK_URL || '',
  allowDevOtpPreview: process.env.NODE_ENV !== 'production' && process.env.OTP_DEV_PREVIEW !== 'false',
  isProduction: process.env.NODE_ENV === 'production'
};

export function validateEnv() {
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if (!Number.isInteger(env.port) || env.port < 1 || env.port > 65535) throw new Error('PORT must be a valid TCP port.');
  if (env.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters long.');
}
