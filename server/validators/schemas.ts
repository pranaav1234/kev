import { z } from 'zod';

export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return null;
}

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  phone: z.string().trim().min(10, 'Enter a valid 10-digit mobile number'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  acceptTerms: z.boolean().refine((v) => v === true, 'You must accept terms and conditions'),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const otpSendSchema = z.object({
  phone: z.string().trim().min(10),
});

export const otpVerifySchema = z.object({
  phone: z.string().trim().min(10),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
  name: z.string().trim().min(2).max(120).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  token: z.string().trim().min(6),
  newPassword: z.string().min(8).max(100),
});

export const claimAdminSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(10),
  password: z.string().min(8, 'Admin password must be at least 8 characters').max(100),
  setupToken: z.string().trim().optional(),
});

export const enquirySchema = z.object({
  serviceCategory: z.string().trim().min(2).max(100),
  selectedServiceTitle: z.string().trim().min(2).max(140),
  propertyDetails: z.object({
    propertyType: z.string().trim().min(2).max(80),
    location: z.string().trim().min(2).max(160),
    plotAreaSqFt: z.coerce.number().min(0).max(1000000),
    builtUpAreaSqFt: z.coerce.number().min(0).max(1000000),
    floors: z.coerce.number().int().min(1).max(50),
    buildingCondition: z.enum(['New Plot', 'Existing Building']),
    siteCoordinates: z
      .object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
      })
      .optional(),
  }),
  requirements: z.object({
    workDescription: z.string().trim().min(10, 'Describe your work requirements').max(3000),
    materialPreference: z.enum(['Standard', 'Premium', 'Architectural Bespoke']),
    timeline: z.string().trim().min(2).max(80),
    budgetRange: z.string().trim().min(2).max(100),
    additionalRequirements: z.string().trim().max(2000).optional().default(''),
  }),
  customerDetails: z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().min(10),
    siteAddress: z.string().trim().min(5).max(400),
  }),
  documents: z
    .array(
      z.object({
        id: z.string(),
        originalName: z.string(),
        storedName: z.string(),
        mimeType: z.string(),
        size: z.number(),
        url: z.string(),
        uploadedAt: z.string(),
      })
    )
    .optional()
    .default([]),
});

export const quotationCreateSchema = z.object({
  enquiryId: z.string().trim().min(1),
  parentQuotationId: z.string().optional(),
  scopeOfWork: z.string().trim().min(10).max(4000),
  lineItems: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().trim().min(2).max(160),
        category: z.enum(['Material', 'Labour', 'Design', 'Additional']),
        unit: z.string().trim().min(1).max(30),
        quantity: z.coerce.number().min(0.01),
        unitRate: z.coerce.number().min(0),
      })
    )
    .min(1, 'At least one line item is required'),
  labourCharges: z.coerce.number().min(0).default(0),
  materialCharges: z.coerce.number().min(0).default(0),
  designCharges: z.coerce.number().min(0).default(0),
  additionalCharges: z.coerce.number().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
  taxPercent: z.coerce.number().min(0).max(28).default(18),
  projectDurationWeeks: z.coerce.number().int().min(1).max(520).default(12),
  validityDays: z.coerce.number().int().min(1).max(180).default(30),
  termsAndConditions: z.string().trim().min(5).max(5000),
  paymentSchedule: z
    .array(
      z.object({
        stage: z.string().trim().min(2).max(100),
        percentage: z.coerce.number().min(1).max(100),
        dueLabel: z.string().trim().min(2).max(120),
      })
    )
    .min(1),
  sendImmediately: z.boolean().optional().default(true),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(10),
  subject: z.string().trim().min(2).max(140),
  message: z.string().trim().min(10).max(2000),
});
