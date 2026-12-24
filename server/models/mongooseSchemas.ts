import mongoose, { Schema } from 'mongoose';

// 1. User Model
const AddressSchema = new Schema(
  {
    label: { type: String, required: true, trim: true },
    line1: { type: String, required: true, trim: true },
    area: { type: String, default: '' },
    city: { type: String, required: true, default: 'Chennai' },
    state: { type: String, required: true, default: 'Tamil Nadu' },
    pincode: { type: String, required: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    phone: { type: String, required: true, unique: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['customer', 'admin', 'staff'], default: 'customer', index: true },
    emailVerified: { type: Boolean, default: false },
    phoneVerified: { type: Boolean, default: false },
    addresses: { type: [AddressSchema], default: [] },
  },
  { timestamps: true }
);

// 2. AuthChallenge Model (OTP, email verification, password reset)
const AuthChallengeSchema = new Schema(
  {
    identifier: { type: String, required: true, index: true },
    purpose: {
      type: String,
      enum: ['otp_login', 'admin_otp_login', 'email_verify', 'password_reset'],
      required: true,
    },
    otpHash: { type: String, required: true },
    providerReference: { type: String, default: '' },
    expiresAt: { type: Date, required: true, index: true },
    attemptCount: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    resendAfter: { type: Date, required: true },
    verified: { type: Boolean, default: false },
  },
  { timestamps: true }
);
AuthChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// 3. Service Model
const ServiceSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, index: true },
    category: {
      type: String,
      enum: ['Construction', 'Renovation', 'Interiors', 'Maintenance & Repair'],
      required: true,
      index: true,
    },
    shortDescription: { type: String, required: true },
    description: { type: String, required: true },
    features: { type: [String], default: [] },
    processSteps: { type: [String], default: [] },
    image: { type: String, default: '' },
    active: { type: Boolean, default: true, index: true },
    featured: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// 4. Project Model
const ProjectSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    category: { type: String, enum: ['Residential', 'Commercial', 'Renovation', 'Interior'], required: true, index: true },
    status: { type: String, enum: ['Completed', 'Ongoing'], required: true, index: true },
    location: { type: String, required: true, index: true },
    areaSqFt: { type: Number, required: true, min: 1 },
    durationMonths: { type: Number, required: true, min: 1 },
    completionYear: { type: String, required: true },
    clientType: { type: String, default: 'Private Client' },
    summary: { type: String, required: true },
    description: { type: String, required: true },
    scopeHighlights: { type: [String], default: [] },
    images: { type: [String], default: [] },
    beforeImage: { type: String, default: '' },
    afterImage: { type: String, default: '' },
    featured: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// 5. Enquiry Model
const EnquirySchema = new Schema(
  {
    enquiryNumber: { type: String, required: true, unique: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    serviceCategory: { type: String, required: true },
    selectedServiceTitle: { type: String, required: true },
    propertyDetails: {
      propertyType: { type: String, required: true },
      location: { type: String, required: true },
      plotAreaSqFt: { type: Number, default: 0 },
      builtUpAreaSqFt: { type: Number, default: 0 },
      floors: { type: Number, default: 1 },
      buildingCondition: { type: String, enum: ['New Plot', 'Existing Building'], default: 'Existing Building' },
      siteCoordinates: {
        lat: { type: Number, min: -90, max: 90 },
        lng: { type: Number, min: -180, max: 180 },
      },
    },
    requirements: {
      workDescription: { type: String, required: true },
      materialPreference: { type: String, enum: ['Standard', 'Premium', 'Architectural Bespoke'], default: 'Premium' },
      timeline: { type: String, default: '3 - 6 months' },
      budgetRange: { type: String, default: 'To be discussed' },
      additionalRequirements: { type: String, default: '' },
    },
    documents: { type: [Schema.Types.Mixed], default: [] },
    customerDetails: {
      name: { type: String, required: true },
      email: { type: String, required: true, lowercase: true },
      phone: { type: String, required: true },
      siteAddress: { type: String, required: true },
    },
    status: {
      type: String,
      enum: [
        'Enquiry Submitted',
        'Under Review',
        'Quotation Sent',
        'Awaiting Approval',
        'Booking Confirmed',
        'Work In Progress',
        'Completed',
        'Cancelled',
      ],
      default: 'Enquiry Submitted',
      index: true,
    },
    assignedStaff: { type: String, default: 'Unassigned' },
    internalNotes: { type: String, default: '' },
  },
  { timestamps: true }
);

// 6. Quotation Model (supports version history)
const QuotationSchema = new Schema(
  {
    quotationNumber: { type: String, required: true, unique: true, index: true },
    version: { type: Number, default: 1 },
    parentQuotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', default: null },
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    serviceTitle: { type: String, required: true },
    scopeOfWork: { type: String, required: true },
    lineItems: { type: [Schema.Types.Mixed], default: [] },
    labourCharges: { type: Number, default: 0, min: 0 },
    materialCharges: { type: Number, default: 0, min: 0 },
    designCharges: { type: Number, default: 0, min: 0 },
    additionalCharges: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxPercent: { type: Number, default: 18, min: 0, max: 28 },
    taxAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    projectDurationWeeks: { type: Number, default: 12 },
    validityDate: { type: Date, required: true },
    termsAndConditions: { type: String, required: true },
    paymentSchedule: { type: [Schema.Types.Mixed], default: [] },
    status: {
      type: String,
      enum: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Modification Requested', 'Superseded'],
      default: 'Draft',
      index: true,
    },
    customerFeedback: { type: String, default: '' },
    acceptedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// 7. Booking Model
const BookingSchema = new Schema(
  {
    bookingNumber: { type: String, required: true, unique: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    enquiryId: { type: Schema.Types.ObjectId, ref: 'Enquiry', required: true },
    quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', required: true, unique: true },
    projectAddress: { type: String, required: true },
    siteCoordinates: {
      lat: { type: Number, min: -90, max: 90 },
      lng: { type: Number, min: -180, max: 180 },
    },
    projectStatus: {
      type: String,
      enum: ['Booking Confirmed', 'Work In Progress', 'Completed', 'Cancelled'],
      default: 'Booking Confirmed',
      index: true,
    },
    projectManager: { type: String, default: 'R. Sundaram (Principal Engineer)' },
    totalAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    paymentSchedule: { type: [Schema.Types.Mixed], default: [] },
    progressUpdates: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true }
);

// 8. Payment Model (idempotent razorpay records)
const PaymentSchema = new Schema(
  {
    paymentReference: { type: String, required: true, unique: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    quotationId: { type: Schema.Types.ObjectId, ref: 'Quotation', required: true },
    milestoneId: { type: String, required: true },
    razorpayOrderId: { type: String, required: true, unique: true, index: true },
    razorpayPaymentId: { type: String, sparse: true, unique: true },
    amountPaise: { type: Number, required: true, min: 100 },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['created', 'authorized', 'captured', 'failed', 'refunded'], default: 'created', index: true },
    method: { type: String, default: '' },
    webhookEventId: { type: String, sparse: true, unique: true },
    refundStatus: { type: String, enum: ['none', 'partial', 'full'], default: 'none' },
  },
  { timestamps: true }
);

// 9. Invoice Model
const InvoiceSchema = new Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', required: true, unique: true },
    taxableAmount: { type: Number, required: true },
    cgstAmount: { type: Number, required: true },
    sgstAmount: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    issueDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// 10. Review Model
const ReviewSchema = new Schema(
  {
    customerName: { type: String, required: true },
    roleOrLocality: { type: String, required: true },
    projectType: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    quote: { type: String, required: true },
    outcome: { type: String, default: '' },
    featured: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// 11. Notification Model
const NotificationSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: { type: String, enum: ['enquiry', 'quotation', 'booking', 'payment', 'progress', 'system'], default: 'system' },
    read: { type: Boolean, default: false, index: true },
    link: { type: String, default: '' },
  },
  { timestamps: true }
);

// 12. AuditLog Model
const AuditLogSchema = new Schema(
  {
    actorId: { type: String, required: true, index: true },
    actorEmail: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    details: { type: String, default: '' },
  },
  { timestamps: true }
);

// 13. Application State Snapshot Model (full MongoDB persistence for all business collections)
const AppStateSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// 14. Atomic First-Run Admin Claim Lock (unique _id prevents cross-instance race conditions)
const AdminClaimLockSchema = new Schema(
  {
    _id: { type: String, required: true },
    claimedByUserId: { type: String, required: true },
    claimedByEmail: { type: String, required: true },
    claimedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const AuthChallengeModel = mongoose.models.AuthChallenge || mongoose.model('AuthChallenge', AuthChallengeSchema);
export const ServiceModel = mongoose.models.Service || mongoose.model('Service', ServiceSchema);
export const ProjectModel = mongoose.models.Project || mongoose.model('Project', ProjectSchema);
export const EnquiryModel = mongoose.models.Enquiry || mongoose.model('Enquiry', EnquirySchema);
export const QuotationModel = mongoose.models.Quotation || mongoose.model('Quotation', QuotationSchema);
export const BookingModel = mongoose.models.Booking || mongoose.model('Booking', BookingSchema);
export const PaymentModel = mongoose.models.Payment || mongoose.model('Payment', PaymentSchema);
export const InvoiceModel = mongoose.models.Invoice || mongoose.model('Invoice', InvoiceSchema);
export const ReviewModel = mongoose.models.Review || mongoose.model('Review', ReviewSchema);
export const NotificationModel = mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);
export const AuditLogModel = mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema);
export const AppStateModel = mongoose.models.AppState || mongoose.model('AppState', AppStateSchema);
export const AdminClaimLockModel = mongoose.models.AdminClaimLock || mongoose.model('AdminClaimLock', AdminClaimLockSchema);
