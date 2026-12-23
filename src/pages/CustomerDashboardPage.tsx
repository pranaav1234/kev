import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, MapPin, Printer, Trash2 } from 'lucide-react';
import { DEFAULT_CHENNAI_COORDS, SiteLocationMap } from '../components/SiteLocationMap';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../services/api';
import {
  Booking,
  Enquiry,
  InvoiceRecord,
  NotificationItem,
  PaymentRecord,
  Quotation,
} from '../types';
import { formatDate, formatInr } from '../utils/format';

type TabKey = 'overview' | 'enquiries' | 'quotations' | 'bookings' | 'payments' | 'notifications' | 'profile';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CustomerDashboardPage() {
  const { user, logout, refreshSession, siteContent } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TabKey>('overview');
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [selectedQuotationPrint, setSelectedQuotationPrint] = useState<Quotation | null>(null);
  const [openMapId, setOpenMapId] = useState<string | null>(null);

  // Profile & Address forms
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [addressForm, setAddressForm] = useState({ label: 'Home', line1: '', area: '', city: 'Chennai', pincode: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [enq, qtn, bkg, pay, inv, ntf] = await Promise.all([
        api.get('/enquiries'),
        api.get('/quotations'),
        api.get('/bookings'),
        api.get('/payments/history'),
        api.get('/invoices'),
        api.get('/admin/notifications'),
      ]);
      setEnquiries(enq.data.enquiries);
      setQuotations(qtn.data.quotations);
      setBookings(bkg.data.bookings);
      setPayments(pay.data.payments);
      setInvoices(inv.data.invoices);
      setNotifications(ntf.data.notifications);
    } catch {
      // handled cleanly by empty state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleQuotationDecision = async (qId: string, decision: 'accept' | 'reject' | 'modify') => {
    setFeedback(null);
    try {
      await api.post(`/quotations/${qId}/respond`, {
        decision,
        feedback:
          decision === 'accept'
            ? 'Approved and confirmed for booking.'
            : decision === 'modify'
            ? 'Please review scope and adjust itemised estimate.'
            : 'Declined at this time.',
      });
      setFeedback({
        type: 'ok',
        text:
          decision === 'accept'
            ? 'Quotation accepted. A confirmed booking and payment schedule have been created.'
            : 'Your response has been sent to our estimation team.',
      });
      await loadAll();
      if (decision === 'accept') setTab('bookings');
    } catch (err) {
      setFeedback({ type: 'err', text: extractErrorMessage(err) });
    }
  };

  const handleMilestonePayment = async (booking: Booking, milestoneId: string, stage: string) => {
    setFeedback(null);
    try {
      const res = await api.post('/payments/create-order', { bookingId: booking.id, milestoneId });
      const { order, razorpayConfigured } = res.data as {
        order: { id: string; amount: number; currency: string; keyId: string; mode: string };
        razorpayConfigured: boolean;
      };

      if (!razorpayConfigured || !order.keyId) {
        setFeedback({
          type: 'err',
          text: `Payment order ${order.id} was created server-side, but Razorpay keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured yet. Configure test or live keys in Secrets to complete checkout.`,
        });
        await loadAll();
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setFeedback({ type: 'err', text: 'Could not load Razorpay Checkout script.' });
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: siteContent?.companyName || 'Kaveri Buildcraft',
        description: `${booking.bookingNumber} · ${stage}`,
        order_id: order.id,
        prefill: {
          name: user?.name,
          email: user?.email,
          contact: user?.phone,
        },
        theme: { color: '#B85C38' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            await api.post('/payments/verify', response);
            setFeedback({ type: 'ok', text: 'Payment verified and GST invoice issued.' });
            await loadAll();
          } catch (err) {
            setFeedback({ type: 'err', text: extractErrorMessage(err) });
          }
        },
      });
      rzp.open();
    } catch (err) {
      setFeedback({ type: 'err', text: extractErrorMessage(err) });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await api.put('/auth/profile', { name: profileName, phone: profilePhone });
      await refreshSession();
      setFeedback({ type: 'ok', text: 'Profile updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: extractErrorMessage(err) });
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/auth/addresses', addressForm);
      setAddressForm({ label: 'Site', line1: '', area: '', city: 'Chennai', pincode: '' });
      await refreshSession();
    } catch (err) {
      setFeedback({ type: 'err', text: extractErrorMessage(err) });
    }
  };

  const handleDeleteAddress = async (id: string) => {
    await api.delete(`/auth/addresses/${id}`);
    await refreshSession();
  };

  const navItems: Array<{ key: TabKey; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'enquiries', label: `Enquiries (${enquiries.length})` },
    { key: 'quotations', label: `Quotations (${quotations.length})` },
    { key: 'bookings', label: `Bookings (${bookings.length})` },
    { key: 'payments', label: `Payments & Invoices` },
    { key: 'notifications', label: `Notifications` },
    { key: 'profile', label: 'Profile & Addresses' },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-10 lg:px-10">
      <div className="flex flex-col gap-4 border-b border-[#E4DFD8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#B85C38]">Customer Dashboard</p>
          <h1 className="mt-1 font-display text-3xl font-medium text-[#1C1B19]">Welcome, {user?.name}</h1>
          <p className="mt-1 text-xs text-[#6A645B]">{user?.email} · {user?.phone}</p>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/quote" className="rounded-md bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white hover:bg-[#B85C38]">
            New Quotation Request
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4CEC4] px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#1C1B19]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-6 rounded-md border p-3.5 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Sidebar */}
        <aside className="lg:col-span-3">
          <nav className="flex flex-row gap-1 overflow-x-auto pb-2 lg:flex-col lg:pb-0">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`rounded-md px-4 py-2.5 text-left text-sm whitespace-nowrap shrink-0 transition-colors ${
                  tab === item.key
                    ? 'bg-[#1C1B19] font-medium text-white'
                    : 'text-[#5A544C] hover:bg-[#ECE8E1] hover:text-[#1C1B19]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Workspace */}
        <section className="lg:col-span-9">
          {loading ? (
            <div className="h-64 animate-pulse rounded-lg bg-[#ECE8E1]" />
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-8">
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-5">
                      <div className="text-xs text-[#6A645B]">My Enquiries</div>
                      <div className="mt-2 font-display text-3xl tabular-nums text-[#1C1B19]">{enquiries.length}</div>
                    </div>
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-5">
                      <div className="text-xs text-[#6A645B]">Quotations</div>
                      <div className="mt-2 font-display text-3xl tabular-nums text-[#1C1B19]">{quotations.length}</div>
                    </div>
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-5">
                      <div className="text-xs text-[#6A645B]">Active Bookings</div>
                      <div className="mt-2 font-display text-3xl tabular-nums text-[#1C1B19]">{bookings.length}</div>
                    </div>
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-5">
                      <div className="text-xs text-[#6A645B]">Verified Payments</div>
                      <div className="mt-2 font-mono text-xl font-medium tabular-nums text-[#1C1B19]">
                        {formatInr(payments.filter((p) => p.status === 'captured').reduce((s, p) => s + p.amountInr, 0))}
                      </div>
                    </div>
                  </div>

                  {enquiries.length === 0 && quotations.length === 0 ? (
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-10 text-center">
                      <h2 className="font-display text-xl text-[#1C1B19]">No enquiries submitted yet</h2>
                      <p className="mt-2 text-sm text-[#5A544C]">
                        Start our 6-step quotation request to receive an engineer-reviewed estimate for your build or renovation.
                      </p>
                      <Link to="/quote" className="mt-5 inline-block rounded-md bg-[#B85C38] px-5 py-2.5 text-sm font-medium text-white">
                        Request First Quotation
                      </Link>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                      <h2 className="font-display text-xl font-medium text-[#1C1B19]">Recent Enquiries</h2>
                      <div className="mt-4 divide-y divide-[#E4DFD8]">
                        {enquiries.slice(0, 5).map((enq) => (
                          <div key={enq.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                            <div>
                              <span className="font-mono text-xs text-[#B85C38]">{enq.enquiryNumber}</span>
                              <span className="ml-2 font-medium text-[#1C1B19]">{enq.selectedServiceTitle}</span>
                              <span className="ml-2 text-xs text-[#6A645B]">· {enq.propertyDetails.location}</span>
                            </div>
                            <span className="text-xs text-[#5A544C]">{enq.status}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'enquiries' && (
                <div className="space-y-4">
                  {enquiries.length === 0 ? (
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-10 text-center text-sm text-[#5A544C]">
                      No enquiries found.
                    </div>
                  ) : (
                    enquiries.map((enq) => (
                      <div key={enq.id} className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono text-xs text-[#B85C38]">{enq.enquiryNumber}</span>
                            <span className="mx-2 text-[#D4CEC4]">·</span>
                            <span className="text-xs text-[#6A645B]">{formatDate(enq.createdAt)}</span>
                          </div>
                          <span className="text-xs font-semibold text-[#1C1B19]">{enq.status}</span>
                        </div>
                        <h3 className="mt-2 font-display text-xl text-[#1C1B19]">{enq.selectedServiceTitle}</h3>
                        <p className="mt-1 text-xs text-[#6A645B]">
                          {enq.propertyDetails.propertyType} · {enq.propertyDetails.location} · {enq.propertyDetails.builtUpAreaSqFt} sq.ft · {enq.requirements.budgetRange}
                        </p>
                        <p className="mt-3 text-sm text-[#5A544C]">{enq.requirements.workDescription}</p>
                        {enq.documents.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-3 text-xs">
                            {enq.documents.map((doc) => (
                              <a key={doc.id} href={doc.url} target="_blank" rel="noopener noreferrer" className="text-[#B85C38] underline">
                                {doc.originalName}
                              </a>
                            ))}
                          </div>
                        )}
                        <div className="mt-4 border-t border-[#ECE8E1] pt-3">
                          <button
                            type="button"
                            onClick={() => setOpenMapId(openMapId === enq.id ? null : enq.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1B19] hover:text-[#B85C38]"
                          >
                            <MapPin className="h-3.5 w-3.5 text-[#B85C38]" />
                            {openMapId === enq.id ? 'Hide Site Map' : 'Track Site on Google Maps'}
                          </button>
                          {openMapId === enq.id && (
                            <div className="mt-3">
                              <SiteLocationMap
                                value={enq.propertyDetails.siteCoordinates || DEFAULT_CHENNAI_COORDS}
                                label={`${enq.enquiryNumber} · ${enq.propertyDetails.location}`}
                                heightClass="h-[260px]"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'quotations' && (
                <div className="space-y-4">
                  {quotations.length === 0 ? (
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-10 text-center text-sm text-[#5A544C]">
                      No quotations issued yet. Once our engineers review your enquiry, your itemised estimate appears here.
                    </div>
                  ) : (
                    quotations.map((q) => (
                      <div key={q.id} className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs text-[#6A645B]">
                            <span className="font-mono text-[#B85C38]">{q.quotationNumber}</span> · v{q.version} · Valid until {formatDate(q.validityDate)}
                          </div>
                          <span className="text-xs font-semibold text-[#1C1B19]">{q.status}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                          <div>
                            <h3 className="font-display text-xl text-[#1C1B19]">{q.serviceTitle}</h3>
                            <p className="mt-1 text-sm text-[#5A544C]">{q.scopeOfWork}</p>
                          </div>
                          <div className="text-right">
                            <div className="text-xs text-[#6A645B]">Total Estimate (incl. tax)</div>
                            <div className="font-mono text-2xl font-medium tabular-nums text-[#1C1B19]">
                              {formatInr(q.totalAmount)}
                            </div>
                          </div>
                        </div>

                        <div className="mt-5 overflow-x-auto border-t border-[#E4DFD8] pt-4">
                          <table className="w-full text-left text-xs">
                            <thead className="text-[#6A645B]">
                              <tr>
                                <th className="py-1.5">Item</th>
                                <th className="py-1.5">Category</th>
                                <th className="py-1.5 text-right">Qty</th>
                                <th className="py-1.5 text-right">Rate</th>
                                <th className="py-1.5 text-right">Amount</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#ECE8E1]">
                              {q.lineItems.map((li) => (
                                <tr key={li.id}>
                                  <td className="py-2 font-medium text-[#1C1B19]">{li.title}</td>
                                  <td className="py-2 text-[#6A645B]">{li.category}</td>
                                  <td className="py-2 text-right font-mono tabular-nums">{li.quantity} {li.unit}</td>
                                  <td className="py-2 text-right font-mono tabular-nums">{formatInr(li.unitRate)}</td>
                                  <td className="py-2 text-right font-mono tabular-nums">{formatInr(li.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#E4DFD8] pt-4">
                          <button
                            type="button"
                            onClick={() => setSelectedQuotationPrint(q)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4CEC4] px-3.5 py-2 text-xs font-medium text-[#1C1B19]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Print / Save PDF
                          </button>
                          {(q.status === 'Sent' || q.status === 'Modification Requested') && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleQuotationDecision(q.id, 'accept')}
                                className="rounded-md bg-[#B85C38] px-4 py-2 text-xs font-medium text-white hover:bg-[#944628]"
                              >
                                Accept &amp; Create Booking
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuotationDecision(q.id, 'modify')}
                                className="rounded-md border border-[#D4CEC4] px-4 py-2 text-xs font-medium text-[#1C1B19]"
                              >
                                Request Modification
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuotationDecision(q.id, 'reject')}
                                className="rounded-md px-3 py-2 text-xs font-medium text-red-700 hover:underline"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'bookings' && (
                <div className="space-y-6">
                  {bookings.length === 0 ? (
                    <div className="rounded-lg border border-[#E4DFD8] bg-white p-10 text-center text-sm text-[#5A544C]">
                      Accept a quotation to create a confirmed booking and milestone payment schedule.
                    </div>
                  ) : (
                    bookings.map((b) => (
                      <div key={b.id} className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono text-xs text-[#B85C38]">{b.bookingNumber}</span>
                            <span className="mx-2 text-[#D4CEC4]">·</span>
                            <span className="text-xs text-[#6A645B]">{b.projectStatus}</span>
                          </div>
                          <div className="font-mono text-sm tabular-nums text-[#1C1B19]">
                            Paid {formatInr(b.paidAmount)} / {formatInr(b.totalAmount)}
                          </div>
                        </div>
                        <h3 className="mt-2 font-display text-xl text-[#1C1B19]">{b.serviceTitle}</h3>
                        <p className="mt-1 text-xs text-[#6A645B]">Project Manager: {b.projectManager} · {b.projectAddress}</p>
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => setOpenMapId(openMapId === b.id ? null : b.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1B19] hover:text-[#B85C38]"
                          >
                            <MapPin className="h-3.5 w-3.5 text-[#B85C38]" />
                            {openMapId === b.id ? 'Hide Google Map' : 'Track Site Location on Google Maps'}
                          </button>
                          {openMapId === b.id && (
                            <div className="mt-3">
                              <SiteLocationMap
                                value={b.siteCoordinates || DEFAULT_CHENNAI_COORDS}
                                label={`${b.bookingNumber} · Site Location`}
                                heightClass="h-[260px]"
                              />
                            </div>
                          )}
                        </div>

                        <h4 className="mt-6 text-xs font-semibold text-[#1C1B19]">Payment Schedule</h4>
                        <div className="mt-2 divide-y divide-[#ECE8E1] border-y border-[#E4DFD8]">
                          {b.paymentSchedule.map((ms) => (
                            <div key={ms.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                              <div>
                                <div className="font-medium text-[#1C1B19]">{ms.stage}</div>
                                <div className="text-xs text-[#6A645B]">{ms.dueLabel} · {ms.percentage}%</div>
                              </div>
                              <div className="flex items-center gap-4">
                                <span className="font-mono tabular-nums text-[#1C1B19]">{formatInr(ms.amount)}</span>
                                {ms.status === 'Paid' ? (
                                  <span className="text-xs font-semibold text-emerald-700">Paid</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleMilestonePayment(b, ms.id, ms.stage)}
                                    className="rounded-md bg-[#1C1B19] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#B85C38]"
                                  >
                                    Pay with Razorpay
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <h4 className="mt-6 text-xs font-semibold text-[#1C1B19]">Construction Progress Updates</h4>
                        <div className="mt-3 space-y-3">
                          {b.progressUpdates.map((upd) => (
                            <div key={upd.id} className="border-b border-[#ECE8E1] pb-3 last:border-b-0">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-[#1C1B19]">{upd.title}</span>
                                <span className="font-mono text-[#B85C38]">{upd.completionPercent}%</span>
                              </div>
                              <p className="mt-1 text-xs text-[#5A544C]">{upd.description}</p>
                              <p className="mt-1 text-[11px] text-[#8D867B]">{upd.stage} · {upd.postedBy} · {formatDate(upd.postedAt)}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'payments' && (
                <div className="space-y-6">
                  <div className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                    <h2 className="font-display text-xl text-[#1C1B19]">Payment History</h2>
                    {payments.length === 0 ? (
                      <p className="mt-3 text-sm text-[#5A544C]">No payment transactions yet.</p>
                    ) : (
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[#E4DFD8] text-[#6A645B]">
                            <tr>
                              <th className="py-2">Reference</th>
                              <th className="py-2">Booking</th>
                              <th className="py-2">Stage</th>
                              <th className="py-2">Status</th>
                              <th className="py-2 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECE8E1]">
                            {payments.map((p) => (
                              <tr key={p.id}>
                                <td className="py-2.5 font-mono text-[#1C1B19]">{p.paymentReference}</td>
                                <td className="py-2.5 font-mono text-[#5A544C]">{p.bookingNumber}</td>
                                <td className="py-2.5 text-[#5A544C]">{p.milestoneStage}</td>
                                <td className="py-2.5 capitalize text-[#1C1B19]">{p.status}</td>
                                <td className="py-2.5 text-right font-mono tabular-nums">{formatInr(p.amountInr)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                    <h2 className="font-display text-xl text-[#1C1B19]">Invoices &amp; GST Receipts</h2>
                    {invoices.length === 0 ? (
                      <p className="mt-3 text-sm text-[#5A544C]">Verified payments automatically generate downloadable GST invoices here.</p>
                    ) : (
                      <div className="mt-4 divide-y divide-[#ECE8E1]">
                        {invoices.map((inv) => (
                          <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                            <div>
                              <span className="font-mono text-xs text-[#B85C38]">{inv.invoiceNumber}</span>
                              <span className="ml-2 text-[#1C1B19]">{inv.milestoneStage}</span>
                              <span className="ml-2 text-xs text-[#6A645B]">· {formatDate(inv.issueDate)}</span>
                            </div>
                            <div className="flex items-center gap-4">
                              <span className="font-mono tabular-nums">{formatInr(inv.totalAmount)}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedInvoice(inv)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#B85C38]"
                              >
                                <Printer className="h-3.5 w-3.5" />
                                View Receipt
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'notifications' && (
                <div className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                  <h2 className="font-display text-xl text-[#1C1B19]">Notifications</h2>
                  {notifications.length === 0 ? (
                    <p className="mt-4 text-sm text-[#5A544C]">No notifications yet.</p>
                  ) : (
                    <div className="mt-4 divide-y divide-[#ECE8E1]">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-3.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#1C1B19]">{n.title}</span>
                            <span className="text-[#8D867B]">{formatDate(n.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-sm text-[#5A544C]">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'profile' && (
                <div className="space-y-6">
                  <form onSubmit={handleSaveProfile} className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                    <h2 className="font-display text-xl text-[#1C1B19]">Contact Profile</h2>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium">Full Name</label>
                        <input
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          className="mt-1 w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium">Mobile Number</label>
                        <input
                          value={profilePhone}
                          onChange={(e) => setProfilePhone(e.target.value)}
                          className="mt-1 w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm font-mono"
                        />
                      </div>
                    </div>
                    <button type="submit" className="mt-4 rounded-md bg-[#1C1B19] px-5 py-2 text-xs font-medium text-white">
                      Save Changes
                    </button>
                  </form>

                  <div className="rounded-lg border border-[#E4DFD8] bg-white p-6">
                    <h2 className="font-display text-xl text-[#1C1B19]">Saved Property Addresses</h2>
                    <div className="mt-4 space-y-3">
                      {user?.addresses.map((adr) => (
                        <div key={adr.id} className="flex items-start justify-between border-b border-[#ECE8E1] pb-3 text-sm">
                          <div>
                            <div className="font-semibold text-[#1C1B19]">{adr.label}</div>
                            <div className="text-xs text-[#5A544C]">
                              {adr.line1}, {adr.area ? `${adr.area}, ` : ''}{adr.city} – {adr.pincode}
                            </div>
                          </div>
                          <button type="button" onClick={() => handleDeleteAddress(adr.id)} className="text-[#6A645B] hover:text-red-700">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={handleAddAddress} className="mt-5 grid gap-3 sm:grid-cols-2">
                      <input
                        required
                        placeholder="Label (Home / Plot)"
                        value={addressForm.label}
                        onChange={(e) => setAddressForm({ ...addressForm, label: e.target.value })}
                        className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                      />
                      <input
                        required
                        placeholder="Street & Door No"
                        value={addressForm.line1}
                        onChange={(e) => setAddressForm({ ...addressForm, line1: e.target.value })}
                        className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                      />
                      <input
                        placeholder="Area / Locality"
                        value={addressForm.area}
                        onChange={(e) => setAddressForm({ ...addressForm, area: e.target.value })}
                        className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                      />
                      <input
                        required
                        placeholder="Pincode"
                        value={addressForm.pincode}
                        onChange={(e) => setAddressForm({ ...addressForm, pincode: e.target.value })}
                        className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm font-mono"
                      />
                      <button type="submit" className="w-fit rounded-md bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white">
                        Add Address
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Printable GST Invoice Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-lg bg-white p-8 shadow-xl">
            <div className="flex justify-between border-b border-[#E4DFD8] pb-4">
              <div>
                <h2 className="font-display text-2xl text-[#1C1B19]">{siteContent?.companyName || 'Kaveri Buildcraft'}</h2>
                <p className="text-xs text-[#6A645B]">GSTIN: {siteContent?.gstNumber}</p>
              </div>
              <div className="text-right font-mono text-xs">
                <div className="font-semibold">{selectedInvoice.invoiceNumber}</div>
                <div className="text-[#6A645B]">{formatDate(selectedInvoice.issueDate)}</div>
              </div>
            </div>
            <div className="mt-5 text-sm">
              <p className="font-semibold text-[#1C1B19]">{selectedInvoice.customerName}</p>
              <p className="text-xs text-[#5A544C]">{selectedInvoice.customerAddress}</p>
              <p className="mt-3 text-xs text-[#6A645B]">Booking {selectedInvoice.bookingNumber} · {selectedInvoice.milestoneStage}</p>
            </div>
            <dl className="mt-5 divide-y divide-[#ECE8E1] border-y border-[#E4DFD8] text-sm">
              <div className="flex justify-between py-2"><dt>Taxable Value</dt><dd className="font-mono tabular-nums">{formatInr(selectedInvoice.taxableAmount)}</dd></div>
              <div className="flex justify-between py-2"><dt>CGST (9%)</dt><dd className="font-mono tabular-nums">{formatInr(selectedInvoice.cgstAmount)}</dd></div>
              <div className="flex justify-between py-2"><dt>SGST (9%)</dt><dd className="font-mono tabular-nums">{formatInr(selectedInvoice.sgstAmount)}</dd></div>
              <div className="flex justify-between py-2 font-semibold"><dt>Total Paid</dt><dd className="font-mono tabular-nums">{formatInr(selectedInvoice.totalAmount)}</dd></div>
            </dl>
            <div className="mt-6 flex justify-end gap-3 no-print">
              <button type="button" onClick={() => window.print()} className="rounded-md bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white">
                Print / Download PDF
              </button>
              <button type="button" onClick={() => setSelectedInvoice(null)} className="rounded-md border border-[#D4CEC4] px-4 py-2 text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Quotation Modal */}
      {selectedQuotationPrint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-8 shadow-xl">
            <div className="flex justify-between border-b border-[#E4DFD8] pb-4">
              <div>
                <h2 className="font-display text-2xl text-[#1C1B19]">{siteContent?.companyName || 'Kaveri Buildcraft'}</h2>
                <p className="text-xs text-[#6A645B]">{siteContent?.address}</p>
              </div>
              <div className="text-right font-mono text-xs">
                <div className="font-semibold">{selectedQuotationPrint.quotationNumber} (v{selectedQuotationPrint.version})</div>
                <div className="text-[#6A645B]">Valid: {formatDate(selectedQuotationPrint.validityDate)}</div>
              </div>
            </div>
            <p className="mt-4 text-sm font-medium text-[#1C1B19]">{selectedQuotationPrint.serviceTitle}</p>
            <p className="mt-1 text-xs text-[#5A544C]">{selectedQuotationPrint.scopeOfWork}</p>
            <table className="mt-4 w-full text-left text-xs">
              <thead className="border-b border-[#E4DFD8] text-[#6A645B]">
                <tr><th className="py-2">Description</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Rate</th><th className="py-2 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E1]">
                {selectedQuotationPrint.lineItems.map((li) => (
                  <tr key={li.id}>
                    <td className="py-2">{li.title}</td>
                    <td className="py-2 text-right font-mono">{li.quantity} {li.unit}</td>
                    <td className="py-2 text-right font-mono">{formatInr(li.unitRate)}</td>
                    <td className="py-2 text-right font-mono">{formatInr(li.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="mt-4 space-y-1 border-t border-[#E4DFD8] pt-3 text-xs">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="font-mono">{formatInr(selectedQuotationPrint.subtotal)}</dd></div>
              <div className="flex justify-between"><dt>Discount</dt><dd className="font-mono">- {formatInr(selectedQuotationPrint.discountAmount)}</dd></div>
              <div className="flex justify-between"><dt>Tax ({selectedQuotationPrint.taxPercent}%)</dt><dd className="font-mono">{formatInr(selectedQuotationPrint.taxAmount)}</dd></div>
              <div className="flex justify-between pt-2 text-sm font-semibold"><dt>Total</dt><dd className="font-mono">{formatInr(selectedQuotationPrint.totalAmount)}</dd></div>
            </dl>
            <p className="mt-4 text-[11px] text-[#6A645B]">{selectedQuotationPrint.termsAndConditions}</p>
            <div className="mt-6 flex justify-end gap-3 no-print">
              <button type="button" onClick={() => window.print()} className="rounded-md bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white">Print / Save PDF</button>
              <button type="button" onClick={() => setSelectedQuotationPrint(null)} className="rounded-md border border-[#D4CEC4] px-4 py-2 text-xs">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
