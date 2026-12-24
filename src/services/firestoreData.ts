import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { STATIC_PROJECTS, STATIC_REVIEWS, STATIC_SERVICES, STATIC_SITE_CONTENT } from '../data/staticCatalog';
import {
  Booking,
  Enquiry,
  PaymentMilestone,
  PaymentRecord,
  ProgressUpdate,
  Project,
  Quotation,
  QuotationLineItem,
  Review,
  Service,
  SiteContent,
} from '../types';
import { BOOTSTRAP_ADMIN_EMAIL, OperationType, db, handleFirestoreError } from './firebase';

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: 'New' | 'Read' | 'Replied' | 'Closed';
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string' && value.length > 0) return value;
  if (value && typeof value === 'object' && 'seconds' in value) {
    const secs = Number((value as { seconds: unknown }).seconds);
    if (Number.isFinite(secs)) return new Date(secs * 1000).toISOString();
  }
  return new Date().toISOString();
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampNum(val: unknown, maxVal: number): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, maxVal);
}

function sanitizeId(raw: string, prefix: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  if (clean.length > 0) return clean;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeEnquiryNumber(): string {
  const year = new Date().getFullYear();
  const suffix = `${Date.now().toString(36).toUpperCase().slice(-4)}${Math.random().toString(36).toUpperCase().slice(2, 5)}`;
  return `KB-ENQ-${year}-${suffix}`;
}

export async function checkIsFirestoreAdmin(uid: string, email: string | null, emailVerified: boolean): Promise<boolean> {
  if (!emailVerified) return false;
  if (email && email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// Public Catalog Reads (with instant static fallback)
// -----------------------------------------------------------------------------
export async function fetchPublicServices(): Promise<Service[]> {
  try {
    const q = query(collection(db, 'services'), limit(60));
    const snap = await getDocs(q);
    if (snap.empty) return STATIC_SERVICES;
    return snap.docs
      .map((d) => ({ ...(d.data() as Service), id: d.id }))
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  } catch {
    return STATIC_SERVICES;
  }
}

export async function fetchPublicProjects(): Promise<Project[]> {
  try {
    const q = query(collection(db, 'projects'), limit(60));
    const snap = await getDocs(q);
    if (snap.empty) return STATIC_PROJECTS;
    return snap.docs.map((d) => ({ ...(d.data() as Project), id: d.id }));
  } catch {
    return STATIC_PROJECTS;
  }
}

export async function fetchPublicReviews(): Promise<Review[]> {
  try {
    const q = query(collection(db, 'reviews'), limit(30));
    const snap = await getDocs(q);
    if (snap.empty) return STATIC_REVIEWS;
    return snap.docs.map((d) => ({ ...(d.data() as Review), id: d.id }));
  } catch {
    return STATIC_REVIEWS;
  }
}

export async function fetchPublicSiteContent(): Promise<SiteContent> {
  try {
    const snap = await getDoc(doc(db, 'siteContent', 'main'));
    if (!snap.exists()) return STATIC_SITE_CONTENT;
    const data = snap.data() as Partial<SiteContent>;
    return {
      ...STATIC_SITE_CONTENT,
      ...data,
      stats: Array.isArray(data.stats) && data.stats.length ? data.stats : STATIC_SITE_CONTENT.stats,
      faqs: Array.isArray(data.faqs) && data.faqs.length ? data.faqs : STATIC_SITE_CONTENT.faqs,
      team: Array.isArray(data.team) && data.team.length ? data.team : STATIC_SITE_CONTENT.team,
    };
  } catch {
    return STATIC_SITE_CONTENT;
  }
}

// -----------------------------------------------------------------------------
// Public Intake Creates (No Login Required)
// -----------------------------------------------------------------------------
export interface NewEnquiryInput {
  serviceCategory: string;
  selectedServiceTitle: string;
  propertyDetails: {
    propertyType: string;
    location: string;
    plotAreaSqFt: number;
    builtUpAreaSqFt: number;
    floors: number;
    buildingCondition: 'New Plot' | 'Existing Building';
    siteCoordinates?: { lat: number; lng: number };
  };
  requirements: {
    workDescription: string;
    materialPreference: 'Standard' | 'Premium' | 'Architectural Bespoke';
    timeline: string;
    budgetRange: string;
    additionalRequirements: string;
  };
  customerDetails: {
    name: string;
    email: string;
    phone: string;
    siteAddress: string;
  };
}

export async function createEnquiryInFirestore(
  input: NewEnquiryInput
): Promise<{ id: string; enquiryNumber: string; selectedServiceTitle: string }> {
  const path = 'enquiries';
  const enquiryNumber = makeEnquiryNumber();

  const propertyDetails: Record<string, unknown> = {
    propertyType: clampStr(input.propertyDetails.propertyType, 100),
    location: clampStr(input.propertyDetails.location, 200),
    plotAreaSqFt: clampNum(input.propertyDetails.plotAreaSqFt, 10000000),
    builtUpAreaSqFt: clampNum(input.propertyDetails.builtUpAreaSqFt, 10000000),
    floors: Math.max(0, Math.min(100, Math.round(Number(input.propertyDetails.floors) || 1))),
    buildingCondition: input.propertyDetails.buildingCondition === 'Existing Building' ? 'Existing Building' : 'New Plot',
  };

  const coords = input.propertyDetails.siteCoordinates;
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
    propertyDetails.siteCoordinates = {
      lat: Math.max(-90, Math.min(90, Number(coords.lat))),
      lng: Math.max(-180, Math.min(180, Number(coords.lng))),
    };
  }

  const payload = {
    enquiryNumber,
    serviceCategory: clampStr(input.serviceCategory || 'Construction', 80),
    selectedServiceTitle: clampStr(input.selectedServiceTitle, 160),
    propertyDetails,
    requirements: {
      workDescription: clampStr(input.requirements.workDescription, 3000),
      materialPreference: ['Standard', 'Premium', 'Architectural Bespoke'].includes(
        input.requirements.materialPreference
      )
        ? input.requirements.materialPreference
        : 'Premium',
      timeline: clampStr(input.requirements.timeline || '3 - 6 months', 80),
      budgetRange: clampStr(input.requirements.budgetRange || '₹25L – ₹40L', 80),
      additionalRequirements: clampStr(input.requirements.additionalRequirements, 2000),
    },
    customerDetails: {
      name: clampStr(input.customerDetails.name, 120),
      email: clampStr(input.customerDetails.email, 160).toLowerCase(),
      phone: clampStr(input.customerDetails.phone, 25),
      siteAddress: clampStr(input.customerDetails.siteAddress, 500),
    },
    status: 'New',
    assignedStaff: '',
    internalNotes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, path), payload);
    return { id: ref.id, enquiryNumber, selectedServiceTitle: payload.selectedServiceTitle };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createContactMessageInFirestore(input: {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
}): Promise<{ id: string }> {
  const path = 'contactMessages';
  const payload = {
    name: clampStr(input.name, 120),
    email: clampStr(input.email, 160).toLowerCase(),
    phone: clampStr(input.phone, 25),
    subject: clampStr(input.subject, 180),
    message: clampStr(input.message, 3000),
    status: 'New',
    createdAt: serverTimestamp(),
  };
  try {
    const ref = await addDoc(collection(db, path), payload);
    return { id: ref.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin Audit Helper
// -----------------------------------------------------------------------------
export async function logAdminAudit(
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): Promise<void> {
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorEmail: clampStr(actorEmail, 160),
      action: clampStr(action, 80),
      entityType: clampStr(entityType, 60),
      entityId: clampStr(entityId, 128),
      details: clampStr(details, 1000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit logging failure should not break primary admin UX.
  }
}

// -----------------------------------------------------------------------------
// Admin Enquiries (Live Sync + CRUD)
// -----------------------------------------------------------------------------
function mapEnquiryDoc(id: string, raw: Record<string, unknown>): Enquiry {
  return {
    id,
    enquiryNumber: String(raw.enquiryNumber || id),
    customerId: null,
    serviceCategory: String(raw.serviceCategory || 'Construction'),
    selectedServiceTitle: String(raw.selectedServiceTitle || ''),
    propertyDetails: raw.propertyDetails as Enquiry['propertyDetails'],
    requirements: raw.requirements as Enquiry['requirements'],
    documents: [],
    customerDetails: raw.customerDetails as Enquiry['customerDetails'],
    status: String(raw.status || 'New'),
    assignedStaff: String(raw.assignedStaff || ''),
    internalNotes: String(raw.internalNotes || ''),
    createdAt: toIsoString(raw.createdAt),
    updatedAt: toIsoString(raw.updatedAt),
  };
}

export function subscribeEnquiries(
  onData: (rows: Enquiry[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'enquiries';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => mapEnquiryDoc(d.id, d.data() as Record<string, unknown>));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function listEnquiries(): Promise<Enquiry[]> {
  const path = 'enquiries';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapEnquiryDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateEnquiryInFirestore(
  id: string,
  patch: { status?: string; assignedStaff?: string; internalNotes?: string },
  actorEmail: string
): Promise<void> {
  const path = `enquiries/${id}`;
  const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.status !== undefined) safePatch.status = patch.status;
  if (patch.assignedStaff !== undefined) safePatch.assignedStaff = clampStr(patch.assignedStaff, 120);
  if (patch.internalNotes !== undefined) safePatch.internalNotes = clampStr(patch.internalNotes, 2000);
  try {
    await updateDoc(doc(db, 'enquiries', id), safePatch);
    await logAdminAudit(actorEmail, 'ENQUIRY_UPDATED', 'enquiry', id, `Updated enquiry (${Object.keys(patch).join(', ')})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEnquiryInFirestore(id: string, actorEmail: string): Promise<void> {
  const path = `enquiries/${id}`;
  try {
    await deleteDoc(doc(db, 'enquiries', id));
    await logAdminAudit(actorEmail, 'ENQUIRY_DELETED', 'enquiry', id, 'Deleted enquiry record');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin Contact Messages
// -----------------------------------------------------------------------------
export async function listContactMessages(): Promise<ContactMessageRecord[]> {
  const path = 'contactMessages';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        phone: String(data.phone || ''),
        subject: String(data.subject || ''),
        message: String(data.message || ''),
        status: (data.status as ContactMessageRecord['status']) || 'New',
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateContactMessageStatus(
  id: string,
  status: ContactMessageRecord['status'],
  actorEmail: string
): Promise<void> {
  const path = `contactMessages/${id}`;
  try {
    await updateDoc(doc(db, 'contactMessages', id), { status });
    await logAdminAudit(actorEmail, 'CONTACT_STATUS_UPDATED', 'contactMessage', id, `Marked message as ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContactMessage(id: string, actorEmail: string): Promise<void> {
  const path = `contactMessages/${id}`;
  try {
    await deleteDoc(doc(db, 'contactMessages', id));
    await logAdminAudit(actorEmail, 'CONTACT_DELETED', 'contactMessage', id, 'Deleted contact message');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin Quotations
// -----------------------------------------------------------------------------
function mapQuotationDoc(id: string, raw: Record<string, unknown>): Quotation {
  return {
    id,
    quotationNumber: String(raw.quotationNumber || id),
    version: Number(raw.version || 1),
    enquiryId: String(raw.enquiryId || ''),
    enquiryNumber: String(raw.enquiryNumber || ''),
    customerId: String(raw.customerId || ''),
    customerName: String(raw.customerName || ''),
    customerEmail: String(raw.customerEmail || ''),
    customerPhone: String(raw.customerPhone || ''),
    serviceTitle: String(raw.serviceTitle || ''),
    scopeOfWork: String(raw.scopeOfWork || ''),
    lineItems: Array.isArray(raw.lineItems) ? (raw.lineItems as QuotationLineItem[]) : [],
    labourCharges: Number(raw.labourCharges || 0),
    materialCharges: Number(raw.materialCharges || 0),
    designCharges: Number(raw.designCharges || 0),
    additionalCharges: Number(raw.additionalCharges || 0),
    subtotal: Number(raw.subtotal || 0),
    discountAmount: Number(raw.discountAmount || 0),
    taxPercent: Number(raw.taxPercent ?? 18),
    taxAmount: Number(raw.taxAmount || 0),
    totalAmount: Number(raw.totalAmount || 0),
    projectDurationWeeks: Number(raw.projectDurationWeeks || 12),
    validityDate: String(raw.validityDate || ''),
    termsAndConditions: String(raw.termsAndConditions || ''),
    paymentSchedule: Array.isArray(raw.paymentSchedule) ? (raw.paymentSchedule as PaymentMilestone[]) : [],
    status: (raw.status as Quotation['status']) || 'Sent',
    customerFeedback: raw.customerFeedback ? String(raw.customerFeedback) : undefined,
    acceptedAt: raw.acceptedAt ? toIsoString(raw.acceptedAt) : undefined,
    createdAt: toIsoString(raw.createdAt),
  };
}

export async function listQuotations(): Promise<Quotation[]> {
  const path = 'quotations';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapQuotationDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createQuotationInFirestore(
  enquiry: Enquiry,
  input: {
    scopeOfWork: string;
    lineItems: QuotationLineItem[];
    discountAmount: number;
    taxPercent: number;
    projectDurationWeeks: number;
    validityDate: string;
    termsAndConditions: string;
    paymentSchedule: Array<{ stage: string; percentage: number; dueLabel: string }>;
  },
  actorEmail: string
): Promise<Quotation> {
  const path = 'quotations';
  const normalizedItems = input.lineItems.slice(0, 50).map((li) => ({
    ...li,
    amount: Math.max(0, Number(li.quantity || 0) * Number(li.unitRate || 0)),
  }));
  const materialCharges = normalizedItems.filter((i) => i.category === 'Material').reduce((s, i) => s + i.amount, 0);
  const labourCharges = normalizedItems.filter((i) => i.category === 'Labour').reduce((s, i) => s + i.amount, 0);
  const designCharges = normalizedItems.filter((i) => i.category === 'Design').reduce((s, i) => s + i.amount, 0);
  const additionalCharges = normalizedItems.filter((i) => i.category === 'Additional').reduce((s, i) => s + i.amount, 0);
  const subtotal = materialCharges + labourCharges + designCharges + additionalCharges;
  const discountAmount = clampNum(input.discountAmount, subtotal);
  const taxPercent = clampNum(input.taxPercent, 50);
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = Math.round((taxable * taxPercent) / 100);
  const totalAmount = taxable + taxAmount;

  const schedule: PaymentMilestone[] = input.paymentSchedule.slice(0, 15).map((m, idx) => ({
    id: `ms-${idx + 1}`,
    stage: clampStr(m.stage, 120),
    percentage: clampNum(m.percentage, 100),
    amount: Math.round((totalAmount * clampNum(m.percentage, 100)) / 100),
    dueLabel: clampStr(m.dueLabel, 100),
    status: 'Pending',
  }));

  const year = new Date().getFullYear();
  const quotationNumber = `KB-QT-${year}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const docData = {
    quotationNumber,
    version: 1,
    enquiryId: enquiry.id,
    enquiryNumber: enquiry.enquiryNumber,
    customerId: '',
    customerName: clampStr(enquiry.customerDetails.name, 140),
    customerEmail: clampStr(enquiry.customerDetails.email, 160),
    customerPhone: clampStr(enquiry.customerDetails.phone, 30),
    serviceTitle: clampStr(enquiry.selectedServiceTitle, 160),
    scopeOfWork: clampStr(input.scopeOfWork, 3000),
    lineItems: normalizedItems,
    labourCharges,
    materialCharges,
    designCharges,
    additionalCharges,
    subtotal,
    discountAmount,
    taxPercent,
    taxAmount,
    totalAmount,
    projectDurationWeeks: Math.max(1, Math.min(520, Number(input.projectDurationWeeks) || 12)),
    validityDate: clampStr(input.validityDate, 40),
    termsAndConditions: clampStr(input.termsAndConditions, 3000),
    paymentSchedule: schedule,
    status: 'Sent' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, path), docData);
    await updateDoc(doc(db, 'enquiries', enquiry.id), {
      status: 'Quoted',
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(actorEmail, 'QUOTATION_CREATED', 'quotation', ref.id, `Issued ${quotationNumber} for ${enquiry.enquiryNumber}`);
    return mapQuotationDoc(ref.id, { ...docData, createdAt: new Date().toISOString() });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQuotationStatusInFirestore(
  id: string,
  status: Quotation['status'],
  actorEmail: string
): Promise<void> {
  const path = `quotations/${id}`;
  try {
    await updateDoc(doc(db, 'quotations', id), { status, updatedAt: serverTimestamp() });
    await logAdminAudit(actorEmail, 'QUOTATION_STATUS_UPDATED', 'quotation', id, `Status set to ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin Bookings & Progress Tracking
// -----------------------------------------------------------------------------
function mapBookingDoc(id: string, raw: Record<string, unknown>): Booking {
  return {
    id,
    bookingNumber: String(raw.bookingNumber || id),
    customerId: String(raw.customerId || ''),
    customerName: String(raw.customerName || ''),
    customerEmail: String(raw.customerEmail || ''),
    customerPhone: String(raw.customerPhone || ''),
    quotationId: String(raw.quotationId || ''),
    quotationNumber: String(raw.quotationNumber || ''),
    serviceTitle: String(raw.serviceTitle || ''),
    projectAddress: String(raw.projectAddress || ''),
    siteCoordinates: raw.siteCoordinates as Booking['siteCoordinates'],
    projectStatus: (raw.projectStatus as Booking['projectStatus']) || 'Booking Confirmed',
    projectManager: String(raw.projectManager || 'Chief Civil Engineer'),
    totalAmount: Number(raw.totalAmount || 0),
    paidAmount: Number(raw.paidAmount || 0),
    paymentSchedule: Array.isArray(raw.paymentSchedule) ? (raw.paymentSchedule as PaymentMilestone[]) : [],
    progressUpdates: Array.isArray(raw.progressUpdates) ? (raw.progressUpdates as ProgressUpdate[]) : [],
    createdAt: toIsoString(raw.createdAt),
  };
}

export async function listBookings(): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapBookingDoc(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBookingFromQuotationInFirestore(
  quotation: Quotation,
  projectAddress: string,
  actorEmail: string
): Promise<Booking> {
  const path = 'bookings';
  const year = new Date().getFullYear();
  const bookingNumber = `KB-BK-${year}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const docData = {
    bookingNumber,
    customerId: quotation.customerId || '',
    customerName: clampStr(quotation.customerName, 140),
    customerEmail: clampStr(quotation.customerEmail, 160),
    customerPhone: clampStr(quotation.customerPhone, 30),
    quotationId: quotation.id,
    quotationNumber: quotation.quotationNumber,
    serviceTitle: clampStr(quotation.serviceTitle, 160),
    projectAddress: clampStr(projectAddress || 'Chennai, Tamil Nadu', 500),
    projectStatus: 'Booking Confirmed' as const,
    projectManager: 'Lead Site Engineer',
    totalAmount: clampNum(quotation.totalAmount, 1000000000),
    paidAmount: 0,
    paymentSchedule: quotation.paymentSchedule || [],
    progressUpdates: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, path), docData);
    await updateDoc(doc(db, 'quotations', quotation.id), {
      status: 'Accepted',
      updatedAt: serverTimestamp(),
    });
    if (quotation.enquiryId) {
      await updateDoc(doc(db, 'enquiries', quotation.enquiryId), {
        status: 'Converted',
        updatedAt: serverTimestamp(),
      });
    }
    await logAdminAudit(actorEmail, 'BOOKING_CREATED', 'booking', ref.id, `Created ${bookingNumber} from ${quotation.quotationNumber}`);
    return mapBookingDoc(ref.id, { ...docData, createdAt: new Date().toISOString() });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBookingInFirestore(
  id: string,
  patch: {
    projectStatus?: Booking['projectStatus'];
    projectManager?: string;
    progressUpdates?: ProgressUpdate[];
    siteCoordinates?: { lat: number; lng: number };
  },
  actorEmail: string
): Promise<void> {
  const path = `bookings/${id}`;
  const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.projectStatus !== undefined) safePatch.projectStatus = patch.projectStatus;
  if (patch.projectManager !== undefined) safePatch.projectManager = clampStr(patch.projectManager, 140);
  if (patch.progressUpdates !== undefined) safePatch.progressUpdates = patch.progressUpdates.slice(0, 40);
  if (patch.siteCoordinates !== undefined) safePatch.siteCoordinates = patch.siteCoordinates;
  try {
    await updateDoc(doc(db, 'bookings', id), safePatch);
    await logAdminAudit(actorEmail, 'BOOKING_UPDATED', 'booking', id, `Updated booking (${Object.keys(patch).join(', ')})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Admin Payments (Manual Milestone Recording)
// -----------------------------------------------------------------------------
export async function listPayments(): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        paymentReference: String(raw.paymentReference || d.id),
        customerName: String(raw.customerName || ''),
        bookingId: String(raw.bookingId || ''),
        bookingNumber: String(raw.bookingNumber || ''),
        milestoneStage: String(raw.milestoneStage || ''),
        razorpayOrderId: String(raw.razorpayOrderId || ''),
        razorpayPaymentId: raw.razorpayPaymentId ? String(raw.razorpayPaymentId) : undefined,
        amountInr: Number(raw.amountInr || 0),
        currency: 'INR' as const,
        status: String(raw.status || 'Paid'),
        mode: String(raw.mode || 'Bank Transfer'),
        refundStatus: String(raw.refundStatus || 'None'),
        createdAt: toIsoString(raw.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordManualPaymentInFirestore(
  booking: Booking,
  milestoneId: string,
  mode: string,
  actorEmail: string
): Promise<void> {
  const ms = booking.paymentSchedule.find((m) => m.id === milestoneId);
  if (!ms || ms.status === 'Paid') return;
  const paymentReference = `KB-PAY-${Date.now().toString(36).toUpperCase()}`;
  const updatedSchedule = booking.paymentSchedule.map((m) =>
    m.id === milestoneId
      ? { ...m, status: 'Paid' as const, paidAt: new Date().toISOString(), paymentId: paymentReference }
      : m
  );
  const newPaidAmount = updatedSchedule
    .filter((m) => m.status === 'Paid')
    .reduce((sum, m) => sum + Number(m.amount || 0), 0);

  try {
    await addDoc(collection(db, 'payments'), {
      paymentReference,
      customerName: clampStr(booking.customerName, 140),
      bookingId: booking.id,
      bookingNumber: booking.bookingNumber,
      milestoneStage: clampStr(ms.stage, 160),
      amountInr: clampNum(ms.amount, 1000000000),
      currency: 'INR',
      status: 'Paid',
      mode: clampStr(mode || 'Bank Transfer / UPI', 60),
      refundStatus: 'None',
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'bookings', booking.id), {
      paymentSchedule: updatedSchedule,
      paidAmount: newPaidAmount,
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(actorEmail, 'PAYMENT_RECORDED', 'payment', paymentReference, `Recorded ₹${ms.amount} for ${booking.bookingNumber}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'payments');
  }
}

// -----------------------------------------------------------------------------
// Admin Audit Logs
// -----------------------------------------------------------------------------
export async function listAuditLogs(): Promise<AuditLogRecord[]> {
  const path = 'auditLogs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        actorEmail: String(raw.actorEmail || ''),
        action: String(raw.action || ''),
        entityType: String(raw.entityType || ''),
        entityId: String(raw.entityId || ''),
        details: String(raw.details || ''),
        createdAt: toIsoString(raw.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// -----------------------------------------------------------------------------
// Admin Catalog & Site Content Management
// -----------------------------------------------------------------------------
export async function upsertServiceInFirestore(service: Service, actorEmail: string): Promise<Service> {
  const id = sanitizeId(service.id || service.slug, 'srv');
  const slug = service.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || id;
  const payload: Service = {
    id,
    title: clampStr(service.title, 140),
    slug: slug.slice(0, 140),
    category: service.category,
    shortDescription: clampStr(service.shortDescription, 400),
    description: clampStr(service.description, 3000),
    features: (service.features || []).slice(0, 20).map((f) => String(f).slice(0, 300)),
    processSteps: (service.processSteps || []).slice(0, 15).map((p) => String(p).slice(0, 300)),
    image: clampStr(service.image, 500),
    active: Boolean(service.active),
    featured: Boolean(service.featured),
    displayOrder: clampNum(service.displayOrder, 10000),
  };
  try {
    await setDoc(doc(db, 'services', id), payload);
    await logAdminAudit(actorEmail, 'SERVICE_SAVED', 'service', id, `Saved service "${payload.title}"`);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `services/${id}`);
  }
}

export async function deleteServiceInFirestore(id: string, actorEmail: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', id));
    await logAdminAudit(actorEmail, 'SERVICE_DELETED', 'service', id, 'Deleted service');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `services/${id}`);
  }
}

export async function upsertProjectInFirestore(project: Project, actorEmail: string): Promise<Project> {
  const id = sanitizeId(project.id || project.slug, 'prj');
  const slug = project.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || id;
  const payload: Record<string, unknown> = {
    id,
    title: clampStr(project.title, 140),
    slug: slug.slice(0, 140),
    category: project.category,
    status: project.status,
    location: clampStr(project.location, 140),
    areaSqFt: clampNum(project.areaSqFt, 10000000),
    durationMonths: clampNum(project.durationMonths, 240),
    completionYear: clampStr(project.completionYear, 10),
    clientType: clampStr(project.clientType, 100),
    summary: clampStr(project.summary, 600),
    description: clampStr(project.description, 3000),
    scopeHighlights: (project.scopeHighlights || []).slice(0, 20).map((s) => String(s).slice(0, 300)),
    images: (project.images || []).slice(0, 10).map((u) => String(u).slice(0, 500)),
    featured: Boolean(project.featured),
  };
  if (project.beforeImage) payload.beforeImage = clampStr(project.beforeImage, 500);
  if (project.afterImage) payload.afterImage = clampStr(project.afterImage, 500);
  try {
    await setDoc(doc(db, 'projects', id), payload);
    await logAdminAudit(actorEmail, 'PROJECT_SAVED', 'project', id, `Saved project "${payload.title}"`);
    return payload as unknown as Project;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${id}`);
  }
}

export async function deleteProjectInFirestore(id: string, actorEmail: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', id));
    await logAdminAudit(actorEmail, 'PROJECT_DELETED', 'project', id, 'Deleted project');
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${id}`);
  }
}

export async function saveSiteContentInFirestore(content: SiteContent, actorEmail: string): Promise<void> {
  const payload = {
    companyName: clampStr(content.companyName, 120),
    tagline: clampStr(content.tagline, 240),
    heroHeadline: clampStr(content.heroHeadline, 240),
    heroSubheadline: clampStr(content.heroSubheadline, 600),
    phone: clampStr(content.phone, 40),
    whatsappNumber: clampStr(content.whatsappNumber, 25),
    email: clampStr(content.email, 160),
    address: clampStr(content.address, 400),
    officeHours: clampStr(content.officeHours, 140),
    gstNumber: clampStr(content.gstNumber, 40),
    mapEmbedUrl: clampStr(content.mapEmbedUrl, 600),
    stats: (content.stats || []).slice(0, 8),
    faqs: (content.faqs || []).slice(0, 20),
    team: (content.team || []).slice(0, 15),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'siteContent', 'main'), payload);
    await logAdminAudit(actorEmail, 'SITE_CONTENT_UPDATED', 'siteContent', 'main', 'Updated public site content');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'siteContent/main');
  }
}

// One-click explicit Admin seeding action (never runs automatically on mount)
export async function seedInitialCatalogToFirestore(actorEmail: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    for (const s of STATIC_SERVICES) {
      const id = sanitizeId(s.id, 'srv');
      batch.set(doc(db, 'services', id), {
        id,
        title: clampStr(s.title, 140),
        slug: s.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 140),
        category: s.category,
        shortDescription: clampStr(s.shortDescription, 400),
        description: clampStr(s.description, 3000),
        features: (s.features || []).slice(0, 20).map((f) => String(f).slice(0, 300)),
        processSteps: (s.processSteps || []).slice(0, 15).map((p) => String(p).slice(0, 300)),
        image: clampStr(s.image, 500),
        active: Boolean(s.active),
        featured: Boolean(s.featured),
        displayOrder: clampNum(s.displayOrder, 10000),
      });
    }
    for (const p of STATIC_PROJECTS) {
      const id = sanitizeId(p.id, 'prj');
      const cleanP: Record<string, unknown> = {
        id,
        title: clampStr(p.title, 140),
        slug: p.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 140),
        category: p.category,
        status: p.status,
        location: clampStr(p.location, 140),
        areaSqFt: clampNum(p.areaSqFt, 10000000),
        durationMonths: clampNum(p.durationMonths, 240),
        completionYear: clampStr(p.completionYear, 10),
        clientType: clampStr(p.clientType, 100),
        summary: clampStr(p.summary, 600),
        description: clampStr(p.description, 3000),
        scopeHighlights: (p.scopeHighlights || []).slice(0, 20).map((h) => String(h).slice(0, 300)),
        images: (p.images || []).slice(0, 10).map((u) => String(u).slice(0, 500)),
        featured: Boolean(p.featured),
      };
      if (p.beforeImage) cleanP.beforeImage = clampStr(p.beforeImage, 500);
      if (p.afterImage) cleanP.afterImage = clampStr(p.afterImage, 500);
      batch.set(doc(db, 'projects', id), cleanP);
    }
    for (const r of STATIC_REVIEWS) {
      const id = sanitizeId(r.id, 'rev');
      batch.set(doc(db, 'reviews', id), {
        id,
        customerName: clampStr(r.customerName, 120),
        roleOrLocality: clampStr(r.roleOrLocality, 140),
        projectType: clampStr(r.projectType, 120),
        rating: Math.max(0, Math.min(5, Number(r.rating) || 5)),
        quote: clampStr(r.quote, 1200),
        outcome: clampStr(r.outcome, 300),
      });
    }
    batch.set(doc(db, 'siteContent', 'main'), {
      companyName: clampStr(STATIC_SITE_CONTENT.companyName, 120),
      tagline: clampStr(STATIC_SITE_CONTENT.tagline, 240),
      heroHeadline: clampStr(STATIC_SITE_CONTENT.heroHeadline, 240),
      heroSubheadline: clampStr(STATIC_SITE_CONTENT.heroSubheadline, 600),
      phone: clampStr(STATIC_SITE_CONTENT.phone, 40),
      whatsappNumber: clampStr(STATIC_SITE_CONTENT.whatsappNumber, 25),
      email: clampStr(STATIC_SITE_CONTENT.email, 160),
      address: clampStr(STATIC_SITE_CONTENT.address, 400),
      officeHours: clampStr(STATIC_SITE_CONTENT.officeHours, 140),
      gstNumber: clampStr(STATIC_SITE_CONTENT.gstNumber, 40),
      mapEmbedUrl: clampStr(STATIC_SITE_CONTENT.mapEmbedUrl, 600),
      stats: (STATIC_SITE_CONTENT.stats || []).slice(0, 8),
      faqs: (STATIC_SITE_CONTENT.faqs || []).slice(0, 20),
      team: (STATIC_SITE_CONTENT.team || []).slice(0, 15),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logAdminAudit(actorEmail, 'CATALOG_INITIALIZED', 'siteContent', 'main', 'Initialized services, projects, reviews, and site content in Firestore');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'services');
  }
}
