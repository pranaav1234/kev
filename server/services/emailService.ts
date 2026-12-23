import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';

let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.hasSmtp) return null;
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }
  return cachedTransporter;
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; mode: 'smtp' | 'unconfigured' }> {
  const transporter = getTransporter();
  if (!transporter) {
    console.log(`[Email - SMTP unconfigured] To: ${input.to} | Subject: ${input.subject}`);
    return { delivered: false, mode: 'unconfigured' };
  }
  await transporter.sendMail({
    from: env.smtpFrom,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });
  return { delivered: true, mode: 'smtp' };
}

export function buildQuotationEmailTemplate(params: {
  companyName: string;
  customerName: string;
  quotationNumber: string;
  totalInr: string;
  serviceTitle: string;
}) {
  return {
    subject: `Quotation ${params.quotationNumber} from ${params.companyName}`,
    text: `Dear ${params.customerName}, your itemised quotation ${params.quotationNumber} for ${params.serviceTitle} (Total: ${params.totalInr}) is ready inside your customer dashboard.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#1C1B19;line-height:1.6;">
      <h2 style="margin-bottom:8px;">${params.companyName}</h2>
      <p>Dear ${params.customerName},</p>
      <p>Your itemised quotation <strong>${params.quotationNumber}</strong> for <strong>${params.serviceTitle}</strong> has been prepared.</p>
      <p style="font-size:18px;"><strong>Total Estimate: ${params.totalInr}</strong></p>
      <p>Sign in to your customer dashboard to review the scope of work, download the printable quotation, accept, or request modifications.</p>
    </div>`,
  };
}

export function buildPaymentReceiptTemplate(params: {
  companyName: string;
  customerName: string;
  invoiceNumber: string;
  bookingNumber: string;
  milestoneStage: string;
  amountInr: string;
}) {
  return {
    subject: `Payment Receipt ${params.invoiceNumber} — ${params.companyName}`,
    text: `Dear ${params.customerName}, we have verified your payment of ${params.amountInr} for ${params.milestoneStage} (Booking ${params.bookingNumber}). Invoice ${params.invoiceNumber} is ready in your dashboard.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;color:#1C1B19;line-height:1.6;">
      <h2 style="margin-bottom:8px;">${params.companyName}</h2>
      <p>Dear ${params.customerName},</p>
      <p>Thank you. Your payment of <strong>${params.amountInr}</strong> toward <strong>${params.milestoneStage}</strong> for booking <strong>${params.bookingNumber}</strong> has been verified.</p>
      <p>Invoice Number: <strong>${params.invoiceNumber}</strong></p>
      <p>You can download your GST receipt anytime from your customer dashboard.</p>
    </div>`,
  };
}
