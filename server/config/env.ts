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

  // Admin override credentials & authorized mobile allowlist from environment
  adminEmail: process.env.ADMIN_EMAIL?.trim().toLowerCase() || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminPhones: [
    ...(process.env.ADMIN_PHONE ? [process.env.ADMIN_PHONE] : []),
    ...(process.env.ADMIN_PHONES ? process.env.ADMIN_PHONES.split(',') : []),
  ]
    .map((p) => p.replace(/\D/g, ''))
    .filter((d) => d.length >= 10)
    .map((d) => (d.length === 10 ? `+91${d}` : `+${d}`)),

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
};
