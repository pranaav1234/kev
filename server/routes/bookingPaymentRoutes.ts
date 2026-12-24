import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { env } from '../config/env';
import {
  generateId,
  getStore,
  nextBusinessNumber,
  persistStore,
  pushAuditLog,
  pushNotification,
} from '../data/repository';
import { AuthenticatedRequest, requireAuth, requireRole } from '../middleware/auth';
import { buildPaymentReceiptTemplate, sendEmail } from '../services/emailService';
import { createInvoiceForPayment } from '../services/invoiceService';
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyWebhookSignature,
} from '../services/razorpayService';
import { PaymentRecord } from '../types';

export const bookingRouter = Router();
export const paymentRouter = Router();
export const invoiceRouter = Router();

function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
}

export function validateWebhookPaymentEntity(
  expected: { amountPaise: number; currency: string; razorpayOrderId: string },
  entity: { order_id?: string; amount?: number; currency?: string }
): { ok: boolean; reason?: string } {
  if (!entity.order_id || entity.order_id !== expected.razorpayOrderId) {
    return { ok: false, reason: 'Order ID mismatch' };
  }
  if (typeof entity.amount === 'number' && entity.amount !== expected.amountPaise) {
    return { ok: false, reason: `Amount mismatch: expected ${expected.amountPaise}, received ${entity.amount}` };
  }
  if (typeof entity.currency === 'string' && entity.currency.toUpperCase() !== expected.currency.toUpperCase()) {
    return { ok: false, reason: `Currency mismatch: expected ${expected.currency}, received ${entity.currency}` };
  }
  return { ok: true };
}

// Helper: idempotently mark payment captured, update booking & generate invoice
async function finalizeCapturedPayment(payment: PaymentRecord, method = 'online') {
  const store = getStore();
  if (payment.status === 'captured') {
    const existingInvoice = store.invoices.find((i) => i.paymentId === payment.id);
    return { payment, invoice: existingInvoice || null };
  }

  const booking = store.bookings.find((b) => b.id === payment.bookingId);
  const now = new Date().toISOString();
  payment.status = 'captured';
  payment.method = method;
  payment.updatedAt = now;

  let invoice = null;
  if (booking) {
    const milestone = booking.paymentSchedule.find((m) => m.id === payment.milestoneId);
    if (milestone && milestone.status !== 'Paid') {
      milestone.status = 'Paid';
      milestone.paidAt = now;
      milestone.paymentId = payment.id;
    }
    booking.paidAmount = booking.paymentSchedule
      .filter((m) => m.status === 'Paid')
      .reduce((sum, m) => sum + m.amount, 0);
    if (booking.paidAmount > 0 && booking.projectStatus === 'Booking Confirmed') {
      booking.projectStatus = 'Work In Progress';
    }
    booking.updatedAt = now;

    invoice = createInvoiceForPayment(booking, payment);

    pushNotification({
      userId: booking.customerId,
      title: `Payment Verified (${invoice.invoiceNumber})`,
      message: `${formatInr(payment.amountInr)} received for ${payment.milestoneStage}. GST receipt ready.`,
      type: 'payment',
      link: '/dashboard',
    });

    pushNotification({
      userId: 'admin',
      title: `Payment Captured (${payment.paymentReference})`,
      message: `${booking.customerName} paid ${formatInr(payment.amountInr)} for ${booking.bookingNumber}.`,
      type: 'payment',
      link: '/admin',
    });

    const emailPayload = buildPaymentReceiptTemplate({
      companyName: store.siteContent.companyName,
      customerName: booking.customerName,
      invoiceNumber: invoice.invoiceNumber,
      bookingNumber: booking.bookingNumber,
      milestoneStage: payment.milestoneStage,
      amountInr: formatInr(payment.amountInr),
    });
    await sendEmail({ to: booking.customerEmail, ...emailPayload }).catch(() => {});
  }

  persistStore();
  return { payment, invoice };
}

/* ---------------- BOOKINGS ---------------- */

bookingRouter.get('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const user = req.user!;
  if (user.role === 'admin' || user.role === 'staff') {
    res.json({ bookings: store.bookings });
    return;
  }
  const mine = store.bookings.filter((b) => b.customerId === user.id);
  res.json({ bookings: mine });
});

bookingRouter.get('/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const booking = store.bookings.find((b) => b.id === req.params.id || b.bookingNumber === req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (req.user!.role === 'customer' && booking.customerId !== req.user!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ booking });
});

// Admin updates booking status, manager, or adds construction progress report
bookingRouter.patch('/:id', requireAuth, requireRole('admin', 'staff'), (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const booking = store.bookings.find((b) => b.id === req.params.id);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  const { projectStatus, projectManager, siteCoordinates } = req.body as {
    projectStatus?: 'Booking Confirmed' | 'Work In Progress' | 'Completed' | 'Cancelled';
    projectManager?: string;
    siteCoordinates?: { lat?: number; lng?: number };
  };
  if (projectStatus && ['Booking Confirmed', 'Work In Progress', 'Completed', 'Cancelled'].includes(projectStatus)) {
    booking.projectStatus = projectStatus;
  }
  if (typeof projectManager === 'string' && projectManager.trim()) {
    booking.projectManager = projectManager.trim().slice(0, 120);
  }
  if (
    siteCoordinates &&
    typeof siteCoordinates.lat === 'number' &&
    typeof siteCoordinates.lng === 'number' &&
    siteCoordinates.lat >= -90 &&
    siteCoordinates.lat <= 90 &&
    siteCoordinates.lng >= -180 &&
    siteCoordinates.lng <= 180
  ) {
    booking.siteCoordinates = { lat: siteCoordinates.lat, lng: siteCoordinates.lng };
  }
  booking.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ booking });
});

bookingRouter.post(
  '/:id/progress',
  requireAuth,
  requireRole('admin', 'staff'),
  (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const booking = store.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const { title, stage, description, completionPercent } = req.body as {
      title?: string;
      stage?: string;
      description?: string;
      completionPercent?: number;
    };
    if (!title || !description) {
      res.status(400).json({ error: 'Title and description are required.' });
      return;
    }
    const update = {
      id: generateId('prg'),
      title: String(title).slice(0, 140),
      stage: String(stage || 'Site Update').slice(0, 80),
      description: String(description).slice(0, 1200),
      completionPercent: Math.min(100, Math.max(0, Number(completionPercent ?? 0))),
      postedBy: req.user!.name,
      postedAt: new Date().toISOString(),
    };
    booking.progressUpdates.unshift(update);
    booking.updatedAt = update.postedAt;
    if (update.completionPercent >= 100) {
      booking.projectStatus = 'Completed';
    } else if (update.completionPercent > 0 && booking.projectStatus === 'Booking Confirmed') {
      booking.projectStatus = 'Work In Progress';
    }
    persistStore();

    pushNotification({
      userId: booking.customerId,
      title: `Site Update: ${booking.bookingNumber}`,
      message: `${update.title} (${update.completionPercent}% complete)`,
      type: 'progress',
      link: '/dashboard',
    });

    res.status(201).json({ booking, update });
  }
);

/* ---------------- PAYMENTS (RAZORPAY) ---------------- */

// POST /api/payments/create-order
paymentRouter.post('/create-order', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { bookingId, milestoneId } = req.body as { bookingId?: string; milestoneId?: string };
  if (!bookingId || !milestoneId) {
    res.status(400).json({ error: 'bookingId and milestoneId are required.' });
    return;
  }

  const store = getStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (req.user!.role === 'customer' && booking.customerId !== req.user!.id) {
    res.status(403).json({ error: 'You cannot initiate payment for another customer’s booking.' });
    return;
  }

  const milestone = booking.paymentSchedule.find((m) => m.id === milestoneId);
  if (!milestone) {
    res.status(404).json({ error: 'Payment milestone not found on booking.' });
    return;
  }
  if (milestone.status === 'Paid') {
    res.status(409).json({ error: 'This milestone has already been paid and verified.' });
    return;
  }

  // Server calculates payable amount strictly from database record
  const amountInr = milestone.amount;
  const amountPaise = Math.round(amountInr * 100);
  const paymentReference = nextBusinessNumber('payment');

  const order = await createRazorpayOrder({
    amountPaise,
    receipt: paymentReference,
    notes: {
      bookingId: booking.id,
      bookingNumber: booking.bookingNumber,
      milestoneId: milestone.id,
      milestoneStage: milestone.stage,
    },
  });

  const now = new Date().toISOString();
  const payment: PaymentRecord = {
    id: generateId('pay'),
    paymentReference,
    customerId: booking.customerId,
    customerName: booking.customerName,
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    quotationId: booking.quotationId,
    milestoneId: milestone.id,
    milestoneStage: milestone.stage,
    razorpayOrderId: order.orderId,
    amountPaise: order.amountPaise,
    amountInr,
    currency: 'INR',
    status: 'created',
    mode: order.mode,
    refundStatus: 'none',
    createdAt: now,
    updatedAt: now,
  };

  store.payments.unshift(payment);
  persistStore();

  res.status(201).json({
    payment,
    order: {
      id: order.orderId,
      amount: order.amountPaise,
      currency: 'INR',
      keyId: order.keyId,
      mode: order.mode,
    },
    simulated: order.mode === 'sandbox_simulation',
    razorpayConfigured: env.hasRazorpay,
  });
});

// POST /api/payments/verify
paymentRouter.post('/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body as {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  };
  if (!razorpay_order_id || !razorpay_payment_id) {
    res.status(400).json({ error: 'Order ID and payment ID are required.' });
    return;
  }

  const store = getStore();
  const payment = store.payments.find((p) => p.razorpayOrderId === razorpay_order_id);
  if (!payment) {
    res.status(404).json({ error: 'Payment order not found.' });
    return;
  }
  if (req.user!.role === 'customer' && payment.customerId !== req.user!.id) {
    res.status(403).json({ error: 'Ownership verification failed.' });
    return;
  }

  // Prevent duplicate verification
  if (payment.status === 'captured') {
    const existingInvoice = store.invoices.find((i) => i.paymentId === payment.id);
    res.json({ verified: true, duplicate: true, payment, invoice: existingInvoice || null });
    return;
  }

  if (payment.mode === 'sandbox_simulation') {
    payment.status = 'failed';
    payment.updatedAt = new Date().toISOString();
    persistStore();
    res.status(503).json({
      verified: false,
      error:
        'Razorpay live/test API credentials are not configured on the server yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Secrets to verify payments end-to-end.',
    });
    return;
  }

  const isValid = verifyRazorpaySignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature || '',
  });

  if (!isValid) {
    payment.status = 'failed';
    payment.updatedAt = new Date().toISOString();
    persistStore();
    res.status(400).json({ verified: false, error: 'Razorpay signature verification failed.' });
    return;
  }

  payment.razorpayPaymentId = razorpay_payment_id;
  payment.razorpaySignature = razorpay_signature;
  const result = await finalizeCapturedPayment(payment, 'razorpay');

  pushAuditLog({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'PAYMENT_VERIFIED',
    entityType: 'Payment',
    entityId: payment.paymentReference,
    details: `Razorpay payment ${razorpay_payment_id} verified for ${formatInr(payment.amountInr)}.`,
  });

  res.json({ verified: true, ...result });
});

// POST /api/payments/webhook (raw body verified, idempotent)
paymentRouter.post('/webhook', async (req: Request, res: Response) => {
  const sig = String(req.headers['x-razorpay-signature'] || '');
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

  if (!rawBody || !verifyWebhookSignature(rawBody, sig)) {
    res.status(400).json({ error: 'Invalid webhook signature.' });
    return;
  }

  let payload: {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          method?: string;
          status?: string;
        };
      };
    };
  };
  try {
    payload = JSON.parse(rawBody.toString('utf-8'));
  } catch {
    res.status(400).json({ error: 'Malformed webhook body.' });
    return;
  }

  const eventId = String(req.headers['x-razorpay-event-id'] || crypto.randomUUID());
  const store = getStore();
  if (store.payments.some((p) => p.webhookEventId === eventId)) {
    res.json({ received: true, idempotent: true });
    return;
  }

  const entity = payload.payload?.payment?.entity;
  if (payload.event === 'payment.captured' && entity?.order_id) {
    const payment = store.payments.find((p) => p.razorpayOrderId === entity.order_id);
    if (payment) {
      if (payment.mode === 'sandbox_simulation') {
        res.status(400).json({ error: 'Simulated orders cannot be captured by webhook.' });
        return;
      }
      const check = validateWebhookPaymentEntity(payment, entity);
      if (!check.ok) {
        pushAuditLog({
          actorId: 'razorpay-webhook',
          actorEmail: 'webhook@razorpay',
          actorRole: 'guest',
          action: 'PAYMENT_AMOUNT_MISMATCH',
          entityType: 'Payment',
          entityId: payment.paymentReference,
          details: check.reason || 'Webhook entity validation failed.',
        });
        res.status(400).json({ error: check.reason || 'Payment details do not match order.' });
        return;
      }
      payment.webhookEventId = eventId;
      payment.razorpayPaymentId = entity.id || payment.razorpayPaymentId;
      await finalizeCapturedPayment(payment, entity.method || 'razorpay');
    }
  } else if (payload.event === 'payment.failed' && entity?.order_id) {
    const payment = store.payments.find((p) => p.razorpayOrderId === entity.order_id);
    if (payment && payment.status !== 'captured') {
      payment.webhookEventId = eventId;
      payment.status = 'failed';
      payment.updatedAt = new Date().toISOString();
      persistStore();
    }
  }

  res.json({ received: true });
});

// GET /api/payments/history
paymentRouter.get('/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const user = req.user!;
  if (user.role === 'admin' || user.role === 'staff') {
    res.json({ payments: store.payments });
    return;
  }
  res.json({ payments: store.payments.filter((p) => p.customerId === user.id) });
});

// GET /api/payments/:id
paymentRouter.get('/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const payment = store.payments.find((p) => p.id === req.params.id || p.paymentReference === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found.' });
    return;
  }
  if (req.user!.role === 'customer' && payment.customerId !== req.user!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ payment });
});

/* ---------------- INVOICES ---------------- */

invoiceRouter.get('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const user = req.user!;
  if (user.role === 'admin' || user.role === 'staff') {
    res.json({ invoices: store.invoices });
    return;
  }
  res.json({ invoices: store.invoices.filter((i) => i.customerId === user.id) });
});

invoiceRouter.get('/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const invoice = store.invoices.find((i) => i.id === req.params.id || i.invoiceNumber === req.params.id);
  if (!invoice) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  if (req.user!.role === 'customer' && invoice.customerId !== req.user!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ invoice, company: store.siteContent });
});
