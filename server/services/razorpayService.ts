import crypto from 'crypto';
import { env } from '../config/env';

export interface CreateOrderResult {
  orderId: string;
  amountPaise: number;
  currency: 'INR';
  keyId: string;
  mode: 'live_razorpay' | 'test_razorpay' | 'sandbox_simulation';
}

export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<CreateOrderResult> {
  if (!env.hasRazorpay) {
    return {
      orderId: `order_sandbox_${crypto.randomBytes(8).toString('hex')}`,
      amountPaise: input.amountPaise,
      currency: 'INR',
      keyId: '',
      mode: 'sandbox_simulation',
    };
  }

  const auth = Buffer.from(`${env.razorpayKeyId}:${env.razorpayKeySecret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText.slice(0, 150)}`);
  }

  const data = (await response.json()) as { id: string; amount: number; currency: 'INR' };
  const isTest = env.razorpayKeyId.startsWith('rzp_test_');
  return {
    orderId: data.id,
    amountPaise: data.amount,
    currency: data.currency || 'INR',
    keyId: env.razorpayKeyId,
    mode: isTest ? 'test_razorpay' : 'live_razorpay',
  };
}

export function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  if (!env.hasRazorpay) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', env.razorpayKeySecret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  const sigBuf = Buffer.from(params.signature || '', 'utf-8');
  const expBuf = Buffer.from(expected, 'utf-8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean {
  if (!env.razorpayWebhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', env.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signatureHeader || '', 'utf-8');
  const expBuf = Buffer.from(expected, 'utf-8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
