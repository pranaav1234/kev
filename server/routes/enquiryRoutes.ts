import { Request, Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  generateId,
  getStore,
  nextBusinessNumber,
  persistStore,
  pushAuditLog,
  pushNotification,
} from '../data/repository';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth';
import { EnquiryRecord, EnquiryStatus } from '../types';
import { enquirySchema, normalizeIndianPhone } from '../validators/schemas';

const router = Router();

const publicBookingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many booking requests submitted. Please wait a few minutes and try again.' },
});

// Public booking / quotation submission (no customer sign-in required; goes privately to Admin Console)
router.post('/', publicBookingLimiter, (req: Request, res: Response) => {
  const parsed = enquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Incomplete booking details.' });
    return;
  }
  const normalizedPhone = normalizeIndianPhone(parsed.data.customerDetails.phone);
  if (!normalizedPhone) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    return;
  }

  const store = getStore();
  const now = new Date().toISOString();
  const enquiryNumber = nextBusinessNumber('enquiry');

  const record: EnquiryRecord = {
    id: generateId('enq'),
    enquiryNumber,
    customerId: null,
    serviceCategory: parsed.data.serviceCategory,
    selectedServiceTitle: parsed.data.selectedServiceTitle,
    propertyDetails: parsed.data.propertyDetails,
    requirements: {
      ...parsed.data.requirements,
      additionalRequirements: parsed.data.requirements.additionalRequirements || '',
    },
    documents: parsed.data.documents || [],
    customerDetails: {
      ...parsed.data.customerDetails,
      phone: normalizedPhone,
    },
    status: 'Enquiry Submitted',
    assignedStaff: 'Unassigned',
    internalNotes: '',
    createdAt: now,
    updatedAt: now,
  };

  store.enquiries.unshift(record);
  persistStore();

  pushNotification({
    userId: 'admin',
    title: `New Booking ${enquiryNumber}`,
    message: `${record.customerDetails.name} booked ${record.selectedServiceTitle} (${record.propertyDetails.location}).`,
    type: 'enquiry',
    link: '/admin',
  });

  // Return only a minimal confirmation receipt (never expose internal admin fields or list data)
  res.status(201).json({
    enquiry: {
      enquiryNumber: record.enquiryNumber,
      selectedServiceTitle: record.selectedServiceTitle,
      status: record.status,
      createdAt: record.createdAt,
    },
  });
});

// Admin/staff-only: list all submitted bookings & enquiries (customers cannot view)
router.get('/', requireAuth, requireRole('admin', 'staff'), (_req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  res.json({ enquiries: store.enquiries });
});

// Admin/staff-only: view single enquiry details
router.get('/:id', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const enquiry = store.enquiries.find((e) => e.id === req.params.id || e.enquiryNumber === req.params.id);
  if (!enquiry) {
    res.status(404).json({ error: 'Enquiry not found.' });
    return;
  }
  res.json({ enquiry });
});

// Admin updates enquiry status, staff assignment, or internal notes
router.patch('/:id', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const enquiry = store.enquiries.find((e) => e.id === req.params.id);
  if (!enquiry) {
    res.status(404).json({ error: 'Enquiry not found.' });
    return;
  }
  const { status, assignedStaff, internalNotes } = req.body as {
    status?: EnquiryStatus;
    assignedStaff?: string;
    internalNotes?: string;
  };
  const validStatuses: EnquiryStatus[] = [
    'Enquiry Submitted',
    'Under Review',
    'Quotation Sent',
    'Awaiting Approval',
    'Booking Confirmed',
    'Work In Progress',
    'Completed',
    'Cancelled',
  ];
  if (status && validStatuses.includes(status)) {
    enquiry.status = status;
  }
  if (typeof assignedStaff === 'string') {
    enquiry.assignedStaff = assignedStaff.trim().slice(0, 100);
  }
  if (typeof internalNotes === 'string') {
    enquiry.internalNotes = internalNotes.trim().slice(0, 2000);
  }
  enquiry.updatedAt = new Date().toISOString();
  persistStore();

  pushAuditLog({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'ENQUIRY_UPDATED',
    entityType: 'Enquiry',
    entityId: enquiry.enquiryNumber,
    details: `Status set to ${enquiry.status}; Assigned: ${enquiry.assignedStaff}`,
  });

  res.json({ enquiry });
});

export default router;
