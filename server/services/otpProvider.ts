import crypto from 'crypto';
import { env } from '../config/env';

export interface SmsDispatchResult {
  sent: boolean;
  provider: 'msg91' | 'unconfigured';
  providerReference: string;
  message: string;
}

export function generateSecureOtp(): string {
  // Cryptographically secure 6-digit OTP
  const value = crypto.randomInt(100000, 1000000);
  return String(value);
}

/**
 * Backend SMS OTP provider adapter.
 * When MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are configured in .env, sends a real SMS via MSG91.
 * When unconfigured, refuses to claim SMS delivery and avoids hardcoding a static OTP.
 */
export async function sendOtpSms(phoneE164: string, otp: string): Promise<SmsDispatchResult> {
  if (!env.hasMsg91) {
    return {
      sent: false,
      provider: 'unconfigured',
      providerReference: `local-${crypto.randomUUID().slice(0, 8)}`,
      message:
        'MSG91 SMS credentials are not configured on the server yet. Add MSG91_AUTH_KEY and MSG91_TEMPLATE_ID in environment secrets to deliver live SMS OTPs.',
    };
  }

  const mobile = phoneE164.replace(/\D/g, '');
  const response = await fetch('https://control.msg91.com/api/v5/otp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      authkey: env.msg91AuthKey,
    },
    body: JSON.stringify({
      template_id: env.msg91TemplateId,
      mobile,
      otp,
      otp_expiry: 5,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`SMS provider error (${response.status}): ${errText.slice(0, 120)}`);
  }

  const data = (await response.json()) as { request_id?: string; message?: string };
  return {
    sent: true,
    provider: 'msg91',
    providerReference: data.request_id || `msg91-${Date.now()}`,
    message: 'OTP dispatched via MSG91.',
  };
}
