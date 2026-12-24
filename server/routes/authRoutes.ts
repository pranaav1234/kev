import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import {
  claimAdminAtomicallyInMongo,
  generateId,
  getStore,
  persistStore,
  pushAuditLog,
  pushNotification,
} from '../data/repository';
import {
  AuthenticatedRequest,
  hashSecretValue,
  requireAuth,
  sanitizeUser,
  signAccessToken,
} from '../middleware/auth';
import { sendEmail } from '../services/emailService';
import { generateSecureOtp, sendOtpSms } from '../services/otpProvider';
import { Address, AuthChallengeRecord, UserRecord } from '../types';
import {
  claimAdminSchema,
  forgotPasswordSchema,
  loginSchema,
  normalizeIndianPhone,
  otpSendSchema,
  otpVerifySchema,
  registerSchema,
  resetPasswordSchema,
} from '../validators/schemas';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OTP requests. Please wait before trying again.' },
});

function hasConfiguredAdmin(): boolean {
  const store = getStore();
  if (env.adminEmail && env.adminPassword) return true;
  if (store.meta.adminClaimed && store.users.some((u) => u.role === 'admin')) return true;
  return false;
}

function isAuthorizedAdminPhone(phone: string): boolean {
  if (env.adminPhones.includes(phone)) return true;
  const store = getStore();
  return store.users.some(
    (u) => (u.role === 'admin' || u.role === 'staff') && u.phone === phone && u.phone !== '+910000000000'
  );
}

function hasConfiguredAdminOtp(): boolean {
  if (env.adminPhones.length > 0) return true;
  const store = getStore();
  return store.users.some(
    (u) => (u.role === 'admin' || u.role === 'staff') && Boolean(u.phone) && u.phone !== '+910000000000'
  );
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie('kb_session', token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 2 * 60 * 60 * 1000,
    path: '/',
  });
}

let claimAdminInFlight = false;

export function verifySetupTokenTimingSafe(provided: string, expected: string): boolean {
  if (!expected) return false;
  const a = Buffer.from(provided || '', 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) {
    // Run dummy compare to keep branch timing consistent
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

// Check whether first-run admin setup is needed and which integrations are live
router.get('/status', (_req: Request, res: Response) => {
  res.json({
    adminConfigured: hasConfiguredAdmin(),
    adminOtpConfigured: hasConfiguredAdminOtp(),
    setupTokenRequired: Boolean(env.adminSetupToken || env.isProduction),
    envAdminOverride: Boolean(env.adminEmail && env.adminPassword),
    smsConfigured: env.hasMsg91,
    razorpayConfigured: env.hasRazorpay,
    smtpConfigured: env.hasSmtp,
    databaseMode: env.hasMongo ? 'mongodb' : 'local_store',
  });
});

// One-time inline admin account claim (protected by ADMIN_SETUP_TOKEN when set or in production, and locked atomically)
router.post('/claim-admin', authLimiter, async (req: Request, res: Response) => {
  if (hasConfiguredAdmin()) {
    res.status(403).json({ error: 'Administrator account is already configured.' });
    return;
  }
  if (claimAdminInFlight) {
    res.status(409).json({ error: 'Administrator setup is already in progress.' });
    return;
  }

  const parsed = claimAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid details.' });
    return;
  }

  // Require ADMIN_SETUP_TOKEN in production, and enforce it whenever configured
  if (env.isProduction && !env.adminSetupToken) {
    res.status(503).json({
      error: 'Administrator setup token (ADMIN_SETUP_TOKEN) must be configured in server environment secrets before claiming admin in production.',
    });
    return;
  }
  if (env.adminSetupToken && !verifySetupTokenTimingSafe(parsed.data.setupToken || '', env.adminSetupToken)) {
    res.status(403).json({ error: 'Invalid administrator setup token.' });
    return;
  }

  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    return;
  }

  claimAdminInFlight = true;
  try {
    if (hasConfiguredAdmin()) {
      res.status(403).json({ error: 'Administrator account is already configured.' });
      return;
    }

    const store = getStore();
    if (store.users.some((u) => u.email === parsed.data.email || u.phone === phone)) {
      res.status(409).json({ error: 'An account with this email or mobile number already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const now = new Date().toISOString();
    const admin: UserRecord = {
      id: generateId('usr'),
      name: parsed.data.name,
      email: parsed.data.email,
      phone,
      passwordHash,
      role: 'admin',
      emailVerified: true,
      phoneVerified: true,
      addresses: [],
      createdAt: now,
      updatedAt: now,
    };

    const mongoClaimAllowed = await claimAdminAtomicallyInMongo(admin);
    if (!mongoClaimAllowed) {
      res.status(403).json({ error: 'Administrator account is already configured.' });
      return;
    }

    store.users.push(admin);
    store.meta.adminClaimed = true;
    persistStore();

    pushAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      actorRole: 'admin',
      action: 'ADMIN_CLAIMED',
      entityType: 'User',
      entityId: admin.id,
      details: 'Initial administrator account claimed via protected first-run setup.',
    });

    const token = signAccessToken(admin);
    setSessionCookie(res, token);
    res.status(201).json({ user: sanitizeUser(admin), token });
  } finally {
    claimAdminInFlight = false;
  }
});

// Public customer registration (NEVER allows role escalation to admin)
router.post('/register', authLimiter, async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation failed.' });
    return;
  }
  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    return;
  }

  const store = getStore();
  if (store.users.some((u) => u.email === parsed.data.email)) {
    res.status(409).json({ error: 'Email address is already registered.' });
    return;
  }
  if (store.users.some((u) => u.phone === phone)) {
    res.status(409).json({ error: 'Mobile number is already registered.' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const verifyToken = crypto.randomBytes(16).toString('hex');
  const now = new Date().toISOString();

  const user: UserRecord = {
    id: generateId('usr'),
    name: parsed.data.name,
    email: parsed.data.email,
    phone,
    passwordHash,
    role: 'customer', // Strictly forced to customer
    emailVerified: false,
    phoneVerified: false,
    emailVerificationTokenHash: hashSecretValue(verifyToken),
    addresses: [],
    createdAt: now,
    updatedAt: now,
  };

  store.users.push(user);
  persistStore();

  pushNotification({
    userId: 'admin',
    title: 'New Customer Registered',
    message: `${user.name} (${user.email}) created a customer account.`,
    type: 'system',
    link: '/admin',
  });

  await sendEmail({
    to: user.email,
    subject: 'Verify your Kaveri Buildcraft account',
    text: `Welcome ${user.name}! Your verification code is ${verifyToken.slice(0, 8)}`,
    html: `<p>Welcome ${user.name}, thank you for registering with Kaveri Buildcraft.</p>`,
  }).catch(() => {});

  const token = signAccessToken(user);
  setSessionCookie(res, token);
  res.status(201).json({
    user: sanitizeUser(user),
    token,
    emailVerificationSent: env.hasSmtp,
  });
});

// Email & password login (also supports env ADMIN_EMAIL / ADMIN_PASSWORD override)
router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }

  const store = getStore();
  const { email, password } = parsed.data;

  // Check env-configured admin override safely
  if (env.adminEmail && env.adminPassword && email === env.adminEmail) {
    const pwBuf = Buffer.from(password);
    const envBuf = Buffer.from(env.adminPassword);
    const matches = pwBuf.length === envBuf.length && crypto.timingSafeEqual(pwBuf, envBuf);
    if (matches) {
      let admin = store.users.find((u) => u.email === env.adminEmail);
      if (!admin) {
        const now = new Date().toISOString();
        admin = {
          id: generateId('usr'),
          name: 'Platform Administrator',
          email: env.adminEmail,
          phone: '+910000000000',
          passwordHash: await bcrypt.hash(env.adminPassword, 12),
          role: 'admin',
          emailVerified: true,
          phoneVerified: true,
          addresses: [],
          createdAt: now,
          updatedAt: now,
        };
        store.users.push(admin);
        persistStore();
      } else if (admin.role !== 'admin') {
        admin.role = 'admin';
        persistStore();
      }
      const token = signAccessToken(admin);
      setSessionCookie(res, token);
      res.json({ user: sanitizeUser(admin), token });
      return;
    }
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = store.users.find((u) => u.email === email);
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signAccessToken(user);
  setSessionCookie(res, token);
  res.json({ user: sanitizeUser(user), token });
});

// Send mobile OTP via backend provider adapter (MSG91)
router.post('/otp/send', otpLimiter, async (req: Request, res: Response) => {
  const parsed = otpSendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    return;
  }
  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' });
    return;
  }

  const store = getStore();
  const nowMs = Date.now();
  const recent = store.authChallenges.find(
    (c) =>
      c.identifier === phone &&
      c.purpose === 'otp_login' &&
      !c.verified &&
      new Date(c.resendAfter).getTime() > nowMs
  );

  if (recent) {
    const waitSec = Math.ceil((new Date(recent.resendAfter).getTime() - nowMs) / 1000);
    res.status(429).json({ error: `Please wait ${waitSec} seconds before requesting another OTP.` });
    return;
  }

  const otp = generateSecureOtp();
  const dispatch = await sendOtpSms(phone, otp);

  if (!dispatch.sent) {
    res.status(503).json({
      error: dispatch.message,
      smsConfigured: false,
    });
    return;
  }

  // Invalidate prior active OTP challenges for this number
  store.authChallenges = store.authChallenges.filter(
    (c) => !(c.identifier === phone && c.purpose === 'otp_login')
  );

  const challenge: AuthChallengeRecord = {
    id: generateId('otp'),
    identifier: phone,
    purpose: 'otp_login',
    otpHash: hashSecretValue(`${phone}:${otp}`),
    providerReference: dispatch.providerReference,
    expiresAt: new Date(nowMs + 5 * 60 * 1000).toISOString(),
    attemptCount: 0,
    maxAttempts: 5,
    resendAfter: new Date(nowMs + 45 * 1000).toISOString(),
    verified: false,
    createdAt: new Date(nowMs).toISOString(),
  };

  store.authChallenges.push(challenge);
  persistStore();

  res.json({
    sent: true,
    expiresInSeconds: 300,
    resendCooldownSeconds: 45,
    message: 'A 6-digit OTP has been sent to your mobile number.',
  });
});

// Verify mobile OTP
router.post('/otp/verify', otpLimiter, async (req: Request, res: Response) => {
  const parsed = otpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid 6-digit OTP.' });
    return;
  }
  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: 'Invalid mobile number.' });
    return;
  }

  const store = getStore();
  const challenge = store.authChallenges.find(
    (c) => c.identifier === phone && c.purpose === 'otp_login' && !c.verified
  );

  if (!challenge) {
    res.status(400).json({ error: 'No active OTP challenge found. Request a new OTP.' });
    return;
  }
  if (new Date(challenge.expiresAt).getTime() < Date.now()) {
    res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    return;
  }
  if (challenge.attemptCount >= challenge.maxAttempts) {
    res.status(429).json({ error: 'Maximum incorrect attempts reached. Request a new OTP.' });
    return;
  }

  const submittedHash = hashSecretValue(`${phone}:${parsed.data.otp}`);
  const match =
    submittedHash.length === challenge.otpHash.length &&
    crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(challenge.otpHash));

  if (!match) {
    challenge.attemptCount += 1;
    persistStore();
    const remaining = Math.max(0, challenge.maxAttempts - challenge.attemptCount);
    res.status(401).json({ error: `Invalid OTP. ${remaining} attempt(s) remaining.` });
    return;
  }

  challenge.verified = true;
  let user = store.users.find((u) => u.phone === phone);
  if (user && (user.role === 'admin' || user.role === 'staff')) {
    persistStore();
    res.status(403).json({
      error: 'Administrator and staff accounts must sign in using the dedicated Admin OTP tab.',
    });
    return;
  }
  if (!user) {
    const now = new Date().toISOString();
    const placeholderHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    user = {
      id: generateId('usr'),
      name: parsed.data.name?.trim() || 'Customer',
      email: `${phone.replace('+', '')}@mobile.kaveribuildcraft.local`,
      phone,
      passwordHash: placeholderHash,
      role: 'customer',
      emailVerified: false,
      phoneVerified: true,
      addresses: [],
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(user);
  } else {
    user.phoneVerified = true;
    user.updatedAt = new Date().toISOString();
  }
  persistStore();

  const token = signAccessToken(user);
  setSessionCookie(res, token);
  res.json({ user: sanitizeUser(user), token });
});

// Send restricted Administrator Mobile OTP (only authorized numbers via ADMIN_PHONE(S) or existing admin/staff users)
router.post('/admin/otp/send', otpLimiter, async (req: Request, res: Response) => {
  const parsed = otpSendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    return;
  }
  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' });
    return;
  }

  if (!isAuthorizedAdminPhone(phone)) {
    pushAuditLog({
      actorId: 'anonymous',
      actorEmail: `unauth-admin-otp-${phone.slice(-4)}`,
      actorRole: 'guest',
      action: 'ADMIN_OTP_DENIED',
      entityType: 'AuthChallenge',
      entityId: phone.slice(-4),
      details: `Unauthorized mobile number ending in ${phone.slice(-4)} attempted admin OTP login.`,
    });
    res.status(403).json({
      error: 'This mobile number is not authorized for administrator access.',
    });
    return;
  }

  const store = getStore();
  const nowMs = Date.now();
  const recent = store.authChallenges.find(
    (c) =>
      c.identifier === phone &&
      c.purpose === 'admin_otp_login' &&
      !c.verified &&
      new Date(c.resendAfter).getTime() > nowMs
  );

  if (recent) {
    const waitSec = Math.ceil((new Date(recent.resendAfter).getTime() - nowMs) / 1000);
    res.status(429).json({ error: `Please wait ${waitSec} seconds before requesting another OTP.` });
    return;
  }

  const otp = generateSecureOtp();
  const dispatch = await sendOtpSms(phone, otp);

  if (!dispatch.sent) {
    res.status(503).json({
      error: dispatch.message,
      smsConfigured: false,
    });
    return;
  }

  store.authChallenges = store.authChallenges.filter(
    (c) => !(c.identifier === phone && c.purpose === 'admin_otp_login')
  );

  const challenge: AuthChallengeRecord = {
    id: generateId('aotp'),
    identifier: phone,
    purpose: 'admin_otp_login',
    otpHash: hashSecretValue(`${phone}:admin:${otp}`),
    providerReference: dispatch.providerReference,
    expiresAt: new Date(nowMs + 5 * 60 * 1000).toISOString(),
    attemptCount: 0,
    maxAttempts: 5,
    resendAfter: new Date(nowMs + 45 * 1000).toISOString(),
    verified: false,
    createdAt: new Date(nowMs).toISOString(),
  };

  store.authChallenges.push(challenge);
  persistStore();

  res.json({
    sent: true,
    expiresInSeconds: 300,
    resendCooldownSeconds: 45,
    message: 'A 6-digit administrator OTP has been sent to your registered mobile number.',
  });
});

// Verify restricted Administrator Mobile OTP
router.post('/admin/otp/verify', otpLimiter, async (req: Request, res: Response) => {
  const parsed = otpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid 6-digit OTP.' });
    return;
  }
  const phone = normalizeIndianPhone(parsed.data.phone);
  if (!phone) {
    res.status(400).json({ error: 'Invalid mobile number.' });
    return;
  }

  if (!isAuthorizedAdminPhone(phone)) {
    res.status(403).json({
      error: 'This mobile number is not authorized for administrator access.',
    });
    return;
  }

  const store = getStore();
  const challenge = store.authChallenges.find(
    (c) => c.identifier === phone && c.purpose === 'admin_otp_login' && !c.verified
  );

  if (!challenge) {
    res.status(400).json({ error: 'No active administrator OTP challenge found. Request a new OTP.' });
    return;
  }
  if (new Date(challenge.expiresAt).getTime() < Date.now()) {
    res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
    return;
  }
  if (challenge.attemptCount >= challenge.maxAttempts) {
    res.status(429).json({ error: 'Maximum incorrect attempts reached. Request a new OTP.' });
    return;
  }

  const submittedHash = hashSecretValue(`${phone}:admin:${parsed.data.otp}`);
  const match =
    submittedHash.length === challenge.otpHash.length &&
    crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(challenge.otpHash));

  if (!match) {
    challenge.attemptCount += 1;
    persistStore();
    const remaining = Math.max(0, challenge.maxAttempts - challenge.attemptCount);
    res.status(401).json({ error: `Invalid OTP. ${remaining} attempt(s) remaining.` });
    return;
  }

  challenge.verified = true;
  let adminUser = store.users.find((u) => u.phone === phone && (u.role === 'admin' || u.role === 'staff'));

  if (!adminUser && env.adminPhones.includes(phone)) {
    const existingByPhone = store.users.find((u) => u.phone === phone);
    if (existingByPhone) {
      existingByPhone.role = 'admin';
      existingByPhone.phoneVerified = true;
      existingByPhone.updatedAt = new Date().toISOString();
      adminUser = existingByPhone;
    } else {
      const now = new Date().toISOString();
      const placeholderHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 12);
      adminUser = {
        id: generateId('usr'),
        name: 'Platform Administrator',
        email: `${phone.replace('+', '')}@admin.kaveribuildcraft.local`,
        phone,
        passwordHash: placeholderHash,
        role: 'admin',
        emailVerified: true,
        phoneVerified: true,
        addresses: [],
        createdAt: now,
        updatedAt: now,
      };
      store.users.push(adminUser);
    }
    store.meta.adminClaimed = true;
  } else if (adminUser) {
    adminUser.phoneVerified = true;
    adminUser.updatedAt = new Date().toISOString();
  }

  if (!adminUser) {
    persistStore();
    res.status(403).json({
      error: 'This mobile number is not authorized for administrator access.',
    });
    return;
  }

  persistStore();

  pushAuditLog({
    actorId: adminUser.id,
    actorEmail: adminUser.email,
    actorRole: adminUser.role,
    action: 'ADMIN_OTP_LOGIN',
    entityType: 'User',
    entityId: adminUser.id,
    details: `Administrator signed in via mobile OTP (ending in ${phone.slice(-4)}).`,
  });

  const token = signAccessToken(adminUser);
  setSessionCookie(res, token);
  res.json({ user: sanitizeUser(adminUser), token });
});

// Forgot password request
router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  // Accurate delivery status without revealing account existence
  if (!env.hasSmtp) {
    res.status(503).json({
      emailSent: false,
      error: 'Password reset emails cannot be sent because SMTP is not configured on the server yet.',
    });
    return;
  }

  const store = getStore();
  const user = store.users.find((u) => u.email === parsed.data.email);
  if (user) {
    const rawToken = crypto.randomBytes(12).toString('hex');
    user.resetPasswordTokenHash = hashSecretValue(rawToken);
    user.resetPasswordExpiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    persistStore();

    await sendEmail({
      to: user.email,
      subject: 'Password reset — Kaveri Buildcraft',
      text: `Use this password reset code within 30 minutes: ${rawToken}`,
      html: `<p>Use this password reset code within 30 minutes:</p><p><strong>${rawToken}</strong></p>`,
    }).catch(() => {});
  }

  res.json({
    emailSent: true,
    message: 'If an account matches that email, a password reset code has been sent.',
  });
});

// Reset password
router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
    return;
  }
  const store = getStore();
  const user = store.users.find((u) => u.email === parsed.data.email);
  if (
    !user ||
    !user.resetPasswordTokenHash ||
    !user.resetPasswordExpiresAt ||
    new Date(user.resetPasswordExpiresAt).getTime() < Date.now()
  ) {
    res.status(400).json({ error: 'Reset code is invalid or expired.' });
    return;
  }
  const incomingHash = hashSecretValue(parsed.data.token);
  if (incomingHash !== user.resetPasswordTokenHash) {
    res.status(400).json({ error: 'Reset code is invalid or expired.' });
    return;
  }

  user.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  user.resetPasswordTokenHash = undefined;
  user.resetPasswordExpiresAt = undefined;
  user.updatedAt = new Date().toISOString();
  persistStore();

  res.json({ message: 'Password updated successfully. You may now sign in.' });
});

router.post('/logout', (_req: Request, res: Response) => {
  res.clearCookie('kb_session', { path: '/' });
  res.json({ message: 'Signed out safely.' });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: sanitizeUser(req.user!) });
});

router.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { name, phone } = req.body as { name?: string; phone?: string };
  const user = req.user!;
  if (typeof name === 'string' && name.trim().length >= 2) {
    user.name = name.trim().slice(0, 120);
  }
  if (typeof phone === 'string' && phone.trim()) {
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }
    const store = getStore();
    if (store.users.some((u) => u.phone === normalized && u.id !== user.id)) {
      res.status(409).json({ error: 'That mobile number is already used by another account.' });
      return;
    }
    user.phone = normalized;
  }
  user.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ user: sanitizeUser(user) });
});

router.post('/addresses', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { label, line1, area, city, state, pincode, isDefault } = req.body as Partial<Address>;
  if (!label || !line1 || !city || !pincode) {
    res.status(400).json({ error: 'Label, address line, city, and pincode are required.' });
    return;
  }
  const user = req.user!;
  const address: Address = {
    id: generateId('adr'),
    label: String(label).slice(0, 60),
    line1: String(line1).slice(0, 200),
    area: String(area || '').slice(0, 100),
    city: String(city).slice(0, 80),
    state: String(state || 'Tamil Nadu').slice(0, 80),
    pincode: String(pincode).replace(/\D/g, '').slice(0, 6),
    isDefault: Boolean(isDefault) || user.addresses.length === 0,
  };
  if (address.isDefault) {
    user.addresses.forEach((a) => (a.isDefault = false));
  }
  user.addresses.push(address);
  user.updatedAt = new Date().toISOString();
  persistStore();
  res.status(201).json({ addresses: user.addresses });
});

router.delete('/addresses/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  user.addresses = user.addresses.filter((a) => a.id !== req.params.id);
  user.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ addresses: user.addresses });
});

export default router;
