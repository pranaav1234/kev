import { generateId, getStore, nextBusinessNumber, persistStore } from '../data/repository';
import { BookingRecord, InvoiceRecord, PaymentRecord } from '../types';

export function createInvoiceForPayment(booking: BookingRecord, payment: PaymentRecord): InvoiceRecord {
  const store = getStore();
  const existing = store.invoices.find((i) => i.paymentId === payment.id);
  if (existing) return existing;

  // Compute GST breakdown assuming 18% inclusive tax (9% CGST + 9% SGST)
  const totalAmount = payment.amountInr;
  const taxableAmount = Number((totalAmount / 1.18).toFixed(2));
  const gstTotal = Number((totalAmount - taxableAmount).toFixed(2));
  const cgstAmount = Number((gstTotal / 2).toFixed(2));
  const sgstAmount = Number((gstTotal - cgstAmount).toFixed(2));

  const invoice: InvoiceRecord = {
    id: generateId('inv'),
    invoiceNumber: nextBusinessNumber('invoice'),
    customerId: booking.customerId,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    customerAddress: booking.projectAddress,
    bookingId: booking.id,
    bookingNumber: booking.bookingNumber,
    paymentId: payment.id,
    paymentReference: payment.paymentReference,
    milestoneStage: payment.milestoneStage,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    totalAmount,
    issueDate: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  store.invoices.unshift(invoice);
  persistStore();
  return invoice;
}
