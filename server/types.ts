export type UserRole = 'customer' | 'admin' | 'staff';

export interface Address {
  id: string;
  label: string;
  line1: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  isDefault?: boolean;
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  emailVerified: boolean;
  phoneVerified: boolean;
  emailVerificationTokenHash?: string;
  resetPasswordTokenHash?: string;
  resetPasswordExpiresAt?: string;
  addresses: Address[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthChallengeRecord {
  id: string;
  identifier: string; // normalized phone (+91XXXXXXXXXX) or email
  purpose: 'otp_login' | 'admin_otp_login' | 'email_verify' | 'password_reset';
  otpHash: string;
  providerReference: string;
  expiresAt: string;
  attemptCount: number;
  maxAttempts: number;
  resendAfter: string;
  verified: boolean;
  createdAt: string;
}

export interface ServiceRecord {
  id: string;
  title: string;
  slug: string;
  category: 'Construction' | 'Renovation' | 'Interiors' | 'Maintenance & Repair';
  shortDescription: string;
  description: string;
  features: string[];
  processSteps: string[];
  image: string;
  active: boolean;
  featured: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectRecord {
  id: string;
  title: string;
  slug: string;
  category: 'Residential' | 'Commercial' | 'Renovation' | 'Interior';
  status: 'Completed' | 'Ongoing';
  location: string;
  areaSqFt: number;
  durationMonths: number;
  completionYear: string;
  clientType: string;
  summary: string;
  description: string;
  scopeHighlights: string[];
  images: string[];
  beforeImage?: string;
  afterImage?: string;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
}

export type EnquiryStatus =
  | 'Enquiry Submitted'
  | 'Under Review'
  | 'Quotation Sent'
  | 'Awaiting Approval'
  | 'Booking Confirmed'
  | 'Work In Progress'
  | 'Completed'
  | 'Cancelled';

export interface UploadedDocument {
  id: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  url: string;
  uploadedAt: string;
}

export interface EnquiryRecord {
  id: string;
  enquiryNumber: string;
  customerId: string | null;
  serviceCategory: string;
  selectedServiceTitle: string;
  propertyDetails: {
    propertyType: string;
    location: string;
    plotAreaSqFt: number;
    builtUpAreaSqFt: number;
    floors: number;
    buildingCondition: 'New Plot' | 'Existing Building';
    siteCoordinates?: {
      lat: number;
      lng: number;
    };
  };
  requirements: {
    workDescription: string;
    materialPreference: 'Standard' | 'Premium' | 'Architectural Bespoke';
    timeline: string;
    budgetRange: string;
    additionalRequirements: string;
  };
  documents: UploadedDocument[];
  customerDetails: {
    name: string;
    email: string;
    phone: string;
    siteAddress: string;
  };
  status: EnquiryStatus;
  assignedStaff: string;
  internalNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuotationLineItem {
  id: string;
  title: string;
  category: 'Material' | 'Labour' | 'Design' | 'Additional';
  unit: string;
  quantity: number;
  unitRate: number;
  amount: number;
}

export interface PaymentMilestone {
  id: string;
  stage: string;
  percentage: number;
  amount: number;
  dueLabel: string;
  status: 'Pending' | 'Paid' | 'Processing' | 'Failed';
  paidAt?: string;
  paymentId?: string;
}

export interface QuotationRecord {
  id: string;
  quotationNumber: string;
  version: number;
  parentQuotationId?: string;
  enquiryId: string;
  enquiryNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceTitle: string;
  scopeOfWork: string;
  lineItems: QuotationLineItem[];
  labourCharges: number;
  materialCharges: number;
  designCharges: number;
  additionalCharges: number;
  subtotal: number;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  projectDurationWeeks: number;
  validityDate: string;
  termsAndConditions: string;
  paymentSchedule: PaymentMilestone[];
  status: 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Modification Requested' | 'Superseded';
  customerFeedback?: string;
  acceptedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProgressUpdate {
  id: string;
  title: string;
  stage: string;
  description: string;
  completionPercent: number;
  postedBy: string;
  postedAt: string;
}

export interface BookingRecord {
  id: string;
  bookingNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  enquiryId: string;
  quotationId: string;
  quotationNumber: string;
  serviceTitle: string;
  projectAddress: string;
  siteCoordinates?: {
    lat: number;
    lng: number;
  };
  projectStatus:
    | 'Booking Confirmed'
    | 'Work In Progress'
    | 'Completed'
    | 'Cancelled';
  projectManager: string;
  totalAmount: number;
  paidAmount: number;
  paymentSchedule: PaymentMilestone[];
  progressUpdates: ProgressUpdate[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  paymentReference: string;
  customerId: string;
  customerName: string;
  bookingId: string;
  bookingNumber: string;
  quotationId: string;
  milestoneId: string;
  milestoneStage: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  amountPaise: number;
  amountInr: number;
  currency: 'INR';
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded';
  mode: 'live_razorpay' | 'test_razorpay' | 'sandbox_simulation';
  method?: string;
  webhookEventId?: string;
  refundStatus: 'none' | 'partial' | 'full';
  refundAmountPaise?: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerAddress: string;
  bookingId: string;
  bookingNumber: string;
  paymentId: string;
  paymentReference: string;
  milestoneStage: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
  issueDate: string;
  createdAt: string;
}

export interface ReviewRecord {
  id: string;
  customerName: string;
  roleOrLocality: string;
  projectType: string;
  rating: number;
  quote: string;
  outcome: string;
  featured: boolean;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string; // 'admin' or customer user id
  title: string;
  message: string;
  type: 'enquiry' | 'quotation' | 'booking' | 'payment' | 'progress' | 'system';
  read: boolean;
  link?: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole | 'guest';
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  experience: string;
  specialty: string;
}

export interface SiteContentRecord {
  id: 'primary';
  companyName: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  phone: string;
  whatsappNumber: string;
  email: string;
  address: string;
  officeHours: string;
  gstNumber: string;
  mapEmbedUrl: string;
  stats: Array<{ label: string; value: string; detail: string }>;
  faqs: FAQItem[];
  team: TeamMember[];
  updatedAt: string;
}

export interface DatabaseStore {
  users: UserRecord[];
  authChallenges: AuthChallengeRecord[];
  services: ServiceRecord[];
  projects: ProjectRecord[];
  enquiries: EnquiryRecord[];
  quotations: QuotationRecord[];
  bookings: BookingRecord[];
  payments: PaymentRecord[];
  invoices: InvoiceRecord[];
  reviews: ReviewRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  contactMessages: ContactMessageRecord[];
  siteContent: SiteContentRecord;
  meta: {
    adminClaimed: boolean;
    counters: {
      enquiry: number;
      quotation: number;
      booking: number;
      payment: number;
      invoice: number;
    };
  };
}
