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

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  emailVerified: boolean;
  phoneVerified: boolean;
  addresses: Address[];
  createdAt: string;
}

export interface Service {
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
}

export interface Project {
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
}

export interface UploadedDocument {
  id: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  url: string;
  uploadedAt: string;
}

export interface Enquiry {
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
  status: string;
  assignedStaff: string;
  internalNotes: string;
  createdAt: string;
  updatedAt: string;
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

export interface QuotationLineItem {
  id: string;
  title: string;
  category: 'Material' | 'Labour' | 'Design' | 'Additional';
  unit: string;
  quantity: number;
  unitRate: number;
  amount: number;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  version: number;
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

export interface Booking {
  id: string;
  bookingNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  quotationId: string;
  quotationNumber: string;
  serviceTitle: string;
  projectAddress: string;
  siteCoordinates?: {
    lat: number;
    lng: number;
  };
  projectStatus: 'Booking Confirmed' | 'Work In Progress' | 'Completed' | 'Cancelled';
  projectManager: string;
  totalAmount: number;
  paidAmount: number;
  paymentSchedule: PaymentMilestone[];
  progressUpdates: ProgressUpdate[];
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  paymentReference: string;
  customerName: string;
  bookingId: string;
  bookingNumber: string;
  milestoneStage: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  amountInr: number;
  currency: 'INR';
  status: string;
  mode: string;
  refundStatus: string;
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerEmail: string;
  customerAddress: string;
  bookingNumber: string;
  paymentReference: string;
  milestoneStage: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
  issueDate: string;
}

export interface Review {
  id: string;
  customerName: string;
  roleOrLocality: string;
  projectType: string;
  rating: number;
  quote: string;
  outcome: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
}

export interface SiteContent {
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
  faqs: Array<{ id: string; question: string; answer: string }>;
  team: Array<{ id: string; name: string; role: string; experience: string; specialty: string }>;
}

export interface SystemStatus {
  adminConfigured: boolean;
  adminOtpConfigured?: boolean;
  setupTokenRequired?: boolean;
  envAdminOverride: boolean;
  smsConfigured: boolean;
  razorpayConfigured: boolean;
  smtpConfigured: boolean;
  databaseMode: string;
}
