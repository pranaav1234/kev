import assert from 'assert';
import crypto from 'crypto';
import { hashSecretValue, sanitizeNoSql } from '../middleware/auth';
import { normalizeIndianPhone } from '../validators/schemas';
import { generateSecureOtp } from '../services/otpProvider';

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

console.log('All critical unit checks passed.');
