import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

// In-memory cryptographic fallback ensures signing works without hardcoding literal secrets
const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
const ephemeralOtpPepper = crypto.randomBytes(32).toString('hex');

export const env = {
  port: Number(process.env.DEFAULT_APP_PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  mongodbUri: process.env.MONGODB_URI?.trim() || '',

  // Session signing key (never exposed to frontend)
  jwtSecret: process.env.JWT_SECRET?.trim() || ephemeralJwtSecret,
  otpPepper: process.env.OTP_PEPPER?.trim() || ephemeralOtpPepper,
  hasExplicitJwtSecret: Boolean(process.env.JWT_SECRET?.trim()),
  hasExplicitOtpPepper: Boolean(process.env.OTP_PEPPER?.trim()),

  // Admin override credentials, one-time setup token, & authorized mobile allowlist
  adminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase() || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminSetupToken: process.env.ADMIN_SETUP_TOKEN?.trim() || '',
  adminPhones: [
    ...(process.env.ADMIN_PHONE ? [process.env.ADMIN_PHONE] : []),
    ...(process.env.ADMIN_PHONES ? process.env.ADMIN_PHONES.split(',') : []),
  ]
    .map((p) => p.replace(/\D/g, ''))
    .filter((d) => d.length >= 10)
    .map((d) => (d.length === 10 ? `+91${d}` : `+${d}`)),

  // Comma-separated extra allowed browser origins (e.g., GitHub Pages / custom domain)
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),

  // Razorpay server-side keys
  razorpayKeyId: process.env.RAZORPAY_KEY_ID?.trim() || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET?.trim() || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '',

  // SMS OTP adapter (MSG91)
  smsProvider: (process.env.SMS_PROVIDER || 'msg91').toLowerCase(),
  msg91AuthKey: process.env.MSG91_AUTH_KEY?.trim() || '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID?.trim() || '',
  msg91SenderId: process.env.MSG91_SENDER_ID?.trim() || 'KAVERI',

  // SMTP Email (Nodemailer)
  smtpHost: process.env.SMTP_HOST?.trim() || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER?.trim() || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM?.trim() || 'Kaveri Buildcraft <noreply@kaveribuildcraft.in>',

  // Cloudinary
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',

  // Derived flags
  get hasMongo(): boolean {
    return Boolean(this.mongodbUri);
  },
  get hasRazorpay(): boolean {
    return Boolean(this.razorpayKeyId && this.razorpayKeySecret);
  },
  get hasMsg91(): boolean {
    return Boolean(this.msg91AuthKey && this.msg91TemplateId);
  },
  get hasSmtp(): boolean {
    return Boolean(this.smtpHost && this.smtpUser && this.smtpPass);
  },
  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  },
};

export function getMissingProductionEnvVars(source: {
  nodeEnv: string;
  jwtSecret?: string;
  otpPepper?: string;
  mongodbUri?: string;
}): string[] {
  if (source.nodeEnv !== 'production') return [];
  const missing: string[] = [];
  if (!source.jwtSecret?.trim()) missing.push('JWT_SECRET');
  if (!source.otpPepper?.trim()) missing.push('OTP_PEPPER');
  if (!source.mongodbUri?.trim()) missing.push('MONGODB_URI');
  return missing;
}

export function validateProductionEnv(): void {
  const missing = getMissingProductionEnvVars({
    nodeEnv: env.nodeEnv,
    jwtSecret: env.hasExplicitJwtSecret ? env.jwtSecret : '',
    otpPepper: env.hasExplicitOtpPepper ? env.otpPepper : '',
    mongodbUri: env.mongodbUri,
  });
  if (missing.length > 0) {
    throw new Error(
      `Missing required production environment variables: ${missing.join(', ')}. Refusing to start in production with temporary defaults.`
    );
  }
}
