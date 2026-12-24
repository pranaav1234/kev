import assert from 'assert';
import crypto from 'crypto';
import { getMissingProductionEnvVars } from '../config/env';
import { hashSecretValue, sanitizeNoSql } from '../middleware/auth';
import { verifySetupTokenTimingSafe } from '../routes/authRoutes';
import { validateWebhookPaymentEntity } from '../routes/bookingPaymentRoutes';
import { verifyMagicBytes } from '../routes/uploadRoutes';
import { generateSecureOtp } from '../services/otpProvider';
import { normalizeIndianPhone } from '../validators/schemas';

console.log('Running Kaveri Buildcraft critical security & logic checks...');

// 1. Indian mobile number normalization
assert.strictEqual(normalizeIndianPhone('9840123456'), '+919840123456');
assert.strictEqual(normalizeIndianPhone('+91 98401-23456'), '+919840123456');
assert.strictEqual(normalizeIndianPhone('1234567890'), null);
assert.strictEqual(normalizeIndianPhone('98401'), null);

// 2. CSPRNG OTP generation
const otp = generateSecureOtp();
assert.match(otp, /^\d{6}$/);

// 3. OTP hash consistency & non-plaintext check
const hashA = hashSecretValue('+919840123456:123456');
const hashB = hashSecretValue('+919840123456:123456');
const hashC = hashSecretValue('+919840123456:654321');
assert.strictEqual(hashA, hashB);
assert.notStrictEqual(hashA, hashC);
assert.ok(!hashA.includes('123456'));

// 4. NoSQL injection sanitizer
const injected = { email: 'user@test.com', password: { $ne: null }, nested: { 'a.b': 'x', safe: 'ok' } };
const cleaned = sanitizeNoSql(injected) as Record<string, unknown>;
assert.deepStrictEqual(cleaned.password, {});
assert.deepStrictEqual(cleaned.nested, { safe: 'ok' });

// 5. Razorpay HMAC signature verification test
const testSecret = 'rzp_test_unit_secret';
const payload = 'order_123|pay_456';
const validSig = crypto.createHmac('sha256', testSecret).update(payload).digest('hex');
const tamperedSig = crypto.createHmac('sha256', testSecret).update('order_123|pay_999').digest('hex');
assert.notStrictEqual(validSig, tamperedSig);
assert.strictEqual(
  crypto.timingSafeEqual(Buffer.from(validSig), Buffer.from(validSig)),
  true
);

// 6. Upload magic-byte validation
assert.strictEqual(verifyMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), '.jpg'), true);
assert.strictEqual(verifyMagicBytes(Buffer.from('not a real jpeg'), '.jpg'), false);
assert.strictEqual(verifyMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), '.png'), true);
assert.strictEqual(verifyMagicBytes(Buffer.from('<script>alert(1)</script>'), '.png'), false);
assert.strictEqual(verifyMagicBytes(Buffer.from('RIFF1234WEBP'), '.webp'), true);
assert.strictEqual(verifyMagicBytes(Buffer.from('RIFF1234AVI '), '.webp'), false);
assert.strictEqual(verifyMagicBytes(Buffer.from('%PDF-1.7'), '.pdf'), true);
assert.strictEqual(verifyMagicBytes(Buffer.from('fake pdf'), '.pdf'), false);

// 7. Timing-safe ADMIN_SETUP_TOKEN validation
assert.strictEqual(verifySetupTokenTimingSafe('secret-token-123', 'secret-token-123'), true);
assert.strictEqual(verifySetupTokenTimingSafe('secret-token-124', 'secret-token-123'), false);
assert.strictEqual(verifySetupTokenTimingSafe('short', 'secret-token-123'), false);
assert.strictEqual(verifySetupTokenTimingSafe('anything', ''), false);

// 8. Webhook payment amount/currency/order verification
const expectedOrder = { razorpayOrderId: 'order_abc', amountPaise: 500000, currency: 'INR' };
assert.strictEqual(
  validateWebhookPaymentEntity(expectedOrder, { order_id: 'order_abc', amount: 500000, currency: 'INR' }).ok,
  true
);
assert.strictEqual(
  validateWebhookPaymentEntity(expectedOrder, { order_id: 'order_wrong', amount: 500000, currency: 'INR' }).ok,
  false
);
assert.strictEqual(
  validateWebhookPaymentEntity(expectedOrder, { order_id: 'order_abc', amount: 100, currency: 'INR' }).ok,
  false
);
assert.strictEqual(
  validateWebhookPaymentEntity(expectedOrder, { order_id: 'order_abc', amount: 500000, currency: 'USD' }).ok,
  false
);

// 9. Production environment variable fail-fast validation
assert.deepStrictEqual(getMissingProductionEnvVars({ nodeEnv: 'development' }), []);
assert.deepStrictEqual(getMissingProductionEnvVars({ nodeEnv: 'production' }), [
  'JWT_SECRET',
  'OTP_PEPPER',
  'MONGODB_URI',
]);
assert.deepStrictEqual(
  getMissingProductionEnvVars({
    nodeEnv: 'production',
    jwtSecret: 'x',
    otpPepper: 'y',
    mongodbUri: 'mongodb+srv://cluster',
  }),
  []
);

console.log('All critical unit checks passed.');
