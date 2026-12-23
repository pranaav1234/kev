import { Router, Response } from 'express';
import {
  generateId,
  getStore,
  nextBusinessNumber,
  persistStore,
  pushAuditLog,
  pushNotification,
} from '../data/repository';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth';
import { buildQuotationEmailTemplate, sendEmail } from '../services/emailService';
import { BookingRecord, PaymentMilestone, QuotationLineItem, QuotationRecord } from '../types';
import { quotationCreateSchema } from '../validators/schemas';

const router = Router();

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
}

// List quotations (admin sees all, customer sees own)
router.get('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const user = req.user!;
  if (user.role === 'admin' || user.role === 'staff') {
    res.json({ quotations: store.quotations });
    return;
  }
  const mine = store.quotations.filter(
    (q) => q.customerId === user.id || q.customerEmail.toLowerCase() === user.email.toLowerCase()
  );
  res.json({ quotations: mine });
});

// Admin creates or revises a quotation (maintains version history, never overwrites accepted quotations)
router.post('/', requireAuth, requireRole('admin', 'staff'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = quotationCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid quotation fields.' });
    return;
  }
  const store = getStore();
  const enquiry = store.enquiries.find((e) => e.id === parsed.data.enquiryId);
  if (!enquiry) {
    res.status(404).json({ error: 'Linked enquiry not found.' });
    return;
  }

  let version = 1;
  if (parsed.data.parentQuotationId) {
    const parent = store.quotations.find((q) => q.id === parsed.data.parentQuotationId);
    if (parent) {
      if (parent.status === 'Accepted') {
        res.status(409).json({ error: 'An already accepted quotation cannot be overwritten or superseded.' });
        return;
      }
      version = parent.version + 1;
      parent.status = 'Superseded';
      parent.updatedAt = new Date().toISOString();
    }
  }

  const lineItems: QuotationLineItem[] = parsed.data.lineItems.map((item) => ({
    id: item.id || generateId('li'),
    title: item.title,
    category: item.category,
    unit: item.unit,
    quantity: item.quantity,
    unitRate: item.unitRate,
    amount: Math.round(item.quantity * item.unitRate),
  }));

  const lineItemsSum = lineItems.reduce((sum, li) => sum + li.amount, 0);
  const extras =
    parsed.data.labourCharges +
    parsed.data.materialCharges +
    parsed.data.designCharges +
    parsed.data.additionalCharges;
  const subtotal = Math.max(0, lineItemsSum + extras);
  const discountAmount = Math.min(subtotal, parsed.data.discountAmount);
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const taxAmount = Math.round((taxableBase * parsed.data.taxPercent) / 100);
  const totalAmount = taxableBase + taxAmount;

  // Normalize payment schedule percentages to sum accurately to totalAmount
  const pctTotal = parsed.data.paymentSchedule.reduce((s, p) => s + p.percentage, 0);
  if (Math.abs(pctTotal - 100) > 0.5) {
    res.status(400).json({ error: `Payment schedule percentages must total 100% (currently ${pctTotal}%).` });
    return;
  }

  let running = 0;
  const paymentSchedule: PaymentMilestone[] = parsed.data.paymentSchedule.map((stage, idx, arr) => {
    const isLast = idx === arr.length - 1;
    const amt = isLast ? Math.max(0, totalAmount - running) : Math.round((totalAmount * stage.percentage) / 100);
    running += amt;
    return {
      id: generateId('ms'),
      stage: stage.stage,
      percentage: stage.percentage,
      amount: amt,
      dueLabel: stage.dueLabel,
      status: 'Pending',
    };
  });

  const now = new Date();
  const validityDate = new Date(now.getTime() + parsed.data.validityDays * 86400000).toISOString();
  const quotationNumber = nextBusinessNumber('quotation');

  // Resolve customerId if registered user matches enquiry email
  const matchedUser = store.users.find(
    (u) => u.id === enquiry.customerId || u.email.toLowerCase() === enquiry.customerDetails.email.toLowerCase()
  );

  const quotation: QuotationRecord = {
    id: generateId('qtn'),
    quotationNumber,
    version,
    parentQuotationId: parsed.data.parentQuotationId,
    enquiryId: enquiry.id,
    enquiryNumber: enquiry.enquiryNumber,
    customerId: matchedUser?.id || enquiry.customerId || 'guest',
    customerName: enquiry.customerDetails.name,
    customerEmail: enquiry.customerDetails.email,
    customerPhone: enquiry.customerDetails.phone,
    serviceTitle: enquiry.selectedServiceTitle,
    scopeOfWork: parsed.data.scopeOfWork,
    lineItems,
    labourCharges: parsed.data.labourCharges,
    materialCharges: parsed.data.materialCharges,
    designCharges: parsed.data.designCharges,
    additionalCharges: parsed.data.additionalCharges,
    subtotal,
    discountAmount,
    taxPercent: parsed.data.taxPercent,
    taxAmount,
    totalAmount,
    projectDurationWeeks: parsed.data.projectDurationWeeks,
    validityDate,
    termsAndConditions: parsed.data.termsAndConditions,
    paymentSchedule,
    status: parsed.data.sendImmediately ? 'Sent' : 'Draft',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  store.quotations.unshift(quotation);
  enquiry.status = parsed.data.sendImmediately ? 'Quotation Sent' : 'Under Review';
  enquiry.updatedAt = now.toISOString();
  persistStore();

  if (parsed.data.sendImmediately) {
    if (matchedUser) {
      pushNotification({
        userId: matchedUser.id,
        title: `Quotation ${quotationNumber} Ready`,
        message: `Total estimate ${formatInr(totalAmount)} for ${enquiry.selectedServiceTitle}. Review and respond inside your dashboard.`,
        type: 'quotation',
        link: '/dashboard',
      });
    }
    const emailPayload = buildQuotationEmailTemplate({
      companyName: store.siteContent.companyName,
      customerName: quotation.customerName,
      quotationNumber: quotation.quotationNumber,
      totalInr: formatInr(quotation.totalAmount),
      serviceTitle: quotation.serviceTitle,
    });
    await sendEmail({ to: quotation.customerEmail, ...emailPayload }).catch(() => {});
  }

  pushAuditLog({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'QUOTATION_CREATED',
    entityType: 'Quotation',
    entityId: quotation.quotationNumber,
    details: `Version ${version} (${quotation.status}) for ${enquiry.enquiryNumber} — ${formatInr(totalAmount)}`,
  });

  res.status(201).json({ quotation });
});

// Customer accepts, rejects, or requests modification on a quotation
router.post('/:id/respond', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const quotation = store.quotations.find((q) => q.id === req.params.id);
  if (!quotation) {
    res.status(404).json({ error: 'Quotation not found.' });
    return;
  }

  const user = req.user!;
  const isOwner =
    quotation.customerId === user.id || quotation.customerEmail.toLowerCase() === user.email.toLowerCase();
  if (user.role === 'customer' && !isOwner) {
    res.status(403).json({ error: 'You cannot respond to another customer’s quotation.' });
    return;
  }
  if (quotation.status === 'Accepted') {
    res.status(409).json({ error: 'This quotation has already been accepted and locked.' });
    return;
  }
  if (quotation.status !== 'Sent' && quotation.status !== 'Modification Requested') {
    res.status(400).json({ error: `Cannot respond to a quotation with status "${quotation.status}".` });
    return;
  }

  const { decision, feedback } = req.body as {
    decision?: 'accept' | 'reject' | 'modify';
    feedback?: string;
  };
  const now = new Date().toISOString();
  const enquiry = store.enquiries.find((e) => e.id === quotation.enquiryId);

  if (decision === 'accept') {
    quotation.status = 'Accepted';
    quotation.acceptedAt = now;
    quotation.customerId = user.id; // bind ownership securely
    quotation.customerFeedback = feedback?.trim() || 'Accepted by customer.';
    quotation.updatedAt = now;

    if (enquiry) {
      enquiry.status = 'Booking Confirmed';
      enquiry.updatedAt = now;
    }

    // Create unique Booking record automatically upon quotation acceptance
    let booking = store.bookings.find((b) => b.quotationId === quotation.id);
    if (!booking) {
      booking = {
        id: generateId('bkg'),
        bookingNumber: nextBusinessNumber('booking'),
        customerId: user.id,
        customerName: quotation.customerName,
        customerEmail: quotation.customerEmail,
        customerPhone: quotation.customerPhone,
        enquiryId: quotation.enquiryId,
        quotationId: quotation.id,
        quotationNumber: quotation.quotationNumber,
        serviceTitle: quotation.serviceTitle,
        projectAddress: enquiry?.customerDetails.siteAddress || 'Address on file',
        siteCoordinates: enquiry?.propertyDetails.siteCoordinates,
        projectStatus: 'Booking Confirmed',
        projectManager: 'R. Sundaram (Principal Engineer)',
        totalAmount: quotation.totalAmount,
        paidAmount: 0,
        paymentSchedule: quotation.paymentSchedule.map((ms) => ({ ...ms })),
        progressUpdates: [
          {
            id: generateId('prg'),
            title: 'Booking Confirmed & Engineer Assigned',
            stage: 'Kickoff',
            description: `Accepted quotation ${quotation.quotationNumber}. Ready for booking advance and site mobilisation.`,
            completionPercent: 5,
            postedBy: 'Operations Desk',
            postedAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      store.bookings.unshift(booking);
    }

    persistStore();
    pushNotification({
      userId: 'admin',
      title: `Quotation ${quotation.quotationNumber} Accepted`,
      message: `${user.name} accepted ${quotation.quotationNumber}. Booking ${booking.bookingNumber} created.`,
      type: 'booking',
      link: '/admin',
    });
    res.json({ quotation, booking });
    return;
  }

  if (decision === 'reject') {
    quotation.status = 'Rejected';
    quotation.customerFeedback = feedback?.trim() || 'Rejected by customer.';
    quotation.updatedAt = now;
    if (enquiry) {
      enquiry.status = 'Cancelled';
      enquiry.updatedAt = now;
    }
    persistStore();
    res.json({ quotation });
    return;
  }

  if (decision === 'modify') {
    quotation.status = 'Modification Requested';
    quotation.customerFeedback = feedback?.trim() || 'Modification requested.';
    quotation.updatedAt = now;
    if (enquiry) {
      enquiry.status = 'Awaiting Approval';
      enquiry.updatedAt = now;
    }
    persistStore();
    pushNotification({
      userId: 'admin',
      title: `Modification Requested (${quotation.quotationNumber})`,
      message: `${user.name} asked for adjustments: ${quotation.customerFeedback.slice(0, 120)}`,
      type: 'quotation',
      link: '/admin',
    });
    res.json({ quotation });
    return;
  }

  res.status(400).json({ error: 'Invalid decision. Use "accept", "reject", or "modify".' });
});

export default router;
