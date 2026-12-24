import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  HardHat,
  Inbox,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  TrendingUp,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DEFAULT_CHENNAI_COORDS, SiteLocationMap } from '../components/SiteLocationMap';
import { useAuth } from '../context/AuthContext';
import {
  DashboardCounts,
  FirestoreCursor,
  PAGE_SIZE,
  createBookingFromQuotationInFirestore,
  createQuotationInFirestore,
  deleteEnquiryInFirestore,
  fetchAllProjects,
  fetchAllServices,
  fetchDashboardCounts,
  listAuditLogsPage,
  listBookingsPage,
  listEnquiriesPage,
  listPaymentsPage,
  listQuotationsPage,
  recordFullPaymentInFirestore,
  recordManualPaymentInFirestore,
  saveSiteContentInFirestore,
  seedInitialCatalogToFirestore,
  subscribeEnquiries,
  updateBookingInFirestore,
  updateEnquiryInFirestore,
  upsertProjectInFirestore,
  upsertServiceInFirestore,
} from '../services/firestoreData';
import { Booking, Enquiry, PaymentRecord, Project, Quotation, Service } from '../types';
import { buildWhatsappUrl, formatDate, formatInr } from '../utils/format';

type AdminTab =
  | 'analytics'
  | 'enquiries'
  | 'quotations'
  | 'bookings'
  | 'payments'
  | 'customers'
  | 'catalog'
  | 'cms'
  | 'audit';

interface Analytics {
  totalCustomers: number;
  totalEnquiries: number;
  newEnquiries: number;
  pendingQuotations: number;
  acceptedQuotations: number;
  confirmedBookings: number;
  completedProjects: number;
  verifiedCollections: number;
  pendingPayments: number;
}

interface CustomerRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  enquiryCount: number;
  bookingCount: number;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

const SECTION_TITLES: Record<AdminTab, string> = {
  analytics: 'Executive Dashboard',
  enquiries: 'Enquiries',
  quotations: 'Quotations',
  bookings: 'Bookings & Site Tracking',
  payments: 'Payments & Milestones',
  customers: 'Customer Directory',
  catalog: 'Services & Projects',
  cms: 'Site Content',
  audit: 'Audit Logs',
};

function shortMonthLabel(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatCompactInr(val: number): string {
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(0)}k`;
  return `₹${val}`;
}

export function AdminDashboardPage() {
  const { user, logout, siteContent, refreshContent } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [counts, setCounts] = useState<DashboardCounts | null>(null);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [enqCursor, setEnqCursor] = useState<FirestoreCursor>(null);
  const [enqHasMore, setEnqHasMore] = useState(false);
  const enqPaginatedRef = useRef(false);
  const [enqLoadingMore, setEnqLoadingMore] = useState(false);
  const [qtnCursor, setQtnCursor] = useState<FirestoreCursor>(null);
  const [qtnHasMore, setQtnHasMore] = useState(false);
  const [qtnLoadingMore, setQtnLoadingMore] = useState(false);
  const [bkgCursor, setBkgCursor] = useState<FirestoreCursor>(null);
  const [bkgHasMore, setBkgHasMore] = useState(false);
  const [bkgLoadingMore, setBkgLoadingMore] = useState(false);
  const [payCursor, setPayCursor] = useState<FirestoreCursor>(null);
  const [payHasMore, setPayHasMore] = useState(false);
  const [payLoadingMore, setPayLoadingMore] = useState(false);
  const [audCursor, setAudCursor] = useState<FirestoreCursor>(null);
  const [audHasMore, setAudHasMore] = useState(false);
  const [audLoadingMore, setAudLoadingMore] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [openMapId, setOpenMapId] = useState<string | null>(null);

  // Quotation Builder state
  const [quoteEnquiry, setQuoteEnquiry] = useState<Enquiry | null>(null);
  const [scopeOfWork, setScopeOfWork] = useState(
    'Complete structural, civil, MEP, and finishing works as per site inspection.'
  );
  const makeLineItemId = () => `li-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const [lineItems, setLineItems] = useState([
    {
      id: 'li-init-1',
      title: 'Civil & Structural Materials',
      category: 'Material' as const,
      unit: 'sq.ft',
      quantity: 1000,
      unitRate: 1150,
    },
    {
      id: 'li-init-2',
      title: 'Skilled Masonry & Labour',
      category: 'Labour' as const,
      unit: 'sq.ft',
      quantity: 1000,
      unitRate: 520,
    },
  ]);
  const [designCharges, setDesignCharges] = useState(45000);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [taxPercent, setTaxPercent] = useState(18);
  const [projectDurationWeeks, setProjectDurationWeeks] = useState(16);
  const [terms, setTerms] = useState(
    'Prices valid for 30 days. Material brand specifications attached in handover annexure. Milestone payments due within 5 working days of stage sign-off.'
  );

  // Progress update modal state
  const [progressBooking, setProgressBooking] = useState<Booking | null>(null);
  const [progressForm, setProgressForm] = useState({
    title: '',
    stage: 'Foundation',
    description: '',
    completionPercent: 25,
  });

  // CMS form
  const [cmsForm, setCmsForm] = useState({
    companyName: siteContent?.companyName || '',
    heroHeadline: siteContent?.heroHeadline || '',
    phone: siteContent?.phone || '',
    email: siteContent?.email || '',
    address: siteContent?.address || '',
    whatsappNumber: siteContent?.whatsappNumber || '',
    officeHours: siteContent?.officeHours || '',
  });

  // New project form
  const [newProject, setNewProject] = useState({
    title: '',
    category: 'Residential' as Project['category'],
    status: 'Completed' as Project['status'],
    location: '',
    areaSqFt: 2400,
    durationMonths: 9,
    summary: '',
  });

  const computeDashboardMetrics = useCallback(
    (
      enqList: Enquiry[],
      qtnList: Quotation[],
      bkgList: Booking[],
      payList: PaymentRecord[],
      serverCounts: DashboardCounts | null
    ) => {
      const customerMap = new Map<string, CustomerRow>();
      for (const e of enqList) {
        const key = (e.customerDetails.email || e.customerDetails.phone || e.id).toLowerCase();
        const existing = customerMap.get(key);
        if (existing) {
          existing.enquiryCount += 1;
        } else {
          customerMap.set(key, {
            id: key,
            name: e.customerDetails.name,
            email: e.customerDetails.email,
            phone: e.customerDetails.phone,
            enquiryCount: 1,
            bookingCount: 0,
            createdAt: e.createdAt,
          });
        }
      }
      for (const b of bkgList) {
        const key = (b.customerEmail || b.customerPhone || b.id).toLowerCase();
        const existing = customerMap.get(key);
        if (existing) {
          existing.bookingCount += 1;
        } else {
          customerMap.set(key, {
            id: key,
            name: b.customerName,
            email: b.customerEmail,
            phone: b.customerPhone,
            enquiryCount: 0,
            bookingCount: 1,
            createdAt: b.createdAt,
          });
        }
      }
      setCustomers(Array.from(customerMap.values()));

      const verifiedCollections = payList
        .filter((p) => p.status.toLowerCase() === 'paid')
        .reduce((sum, p) => sum + Number(p.amountInr || 0), 0);
      const pendingPayments = bkgList.reduce(
        (sum, b) => sum + Math.max(0, Number(b.totalAmount || 0) - Number(b.paidAmount || 0)),
        0
      );
      setAnalytics({
        totalCustomers: customerMap.size,
        totalEnquiries: serverCounts?.totalEnquiries ?? enqList.length,
        newEnquiries: serverCounts?.newEnquiries ?? enqList.filter((e) => e.status === 'New').length,
        pendingQuotations: qtnList.filter((qt) => qt.status === 'Draft' || qt.status === 'Sent').length,
        acceptedQuotations: qtnList.filter((qt) => qt.status === 'Accepted').length,
        confirmedBookings: bkgList.filter((b) => b.projectStatus !== 'Cancelled').length,
        completedProjects: bkgList.filter((b) => b.projectStatus === 'Completed').length,
        verifiedCollections,
        pendingPayments,
      });
    },
    []
  );

  const refreshCounts = useCallback(async () => {
    try {
      const next = await fetchDashboardCounts();
      setCounts(next);
    } catch {
      // Non-fatal; KPI cards fall back to loaded page lengths.
    }
  }, []);

  const refreshQuotations = useCallback(async () => {
    const res = await listQuotationsPage(PAGE_SIZE);
    setQuotations(res.items);
    setQtnCursor(res.lastDoc);
    setQtnHasMore(res.hasMore);
  }, []);

  const refreshBookings = useCallback(async () => {
    const res = await listBookingsPage(PAGE_SIZE);
    setBookings(res.items);
    setBkgCursor(res.lastDoc);
    setBkgHasMore(res.hasMore);
  }, []);

  const refreshPayments = useCallback(async () => {
    const res = await listPaymentsPage(PAGE_SIZE);
    setPayments(res.items);
    setPayCursor(res.lastDoc);
    setPayHasMore(res.hasMore);
  }, []);

  const refreshServices = useCallback(async () => {
    setServices(await fetchAllServices());
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjects(await fetchAllProjects());
  }, []);

  const refreshAuditLogs = useCallback(async () => {
    const res = await listAuditLogsPage(PAGE_SIZE).catch(() => ({
      items: [] as AuditLogRow[],
      lastDoc: null,
      hasMore: false,
    }));
    setAuditLogs(res.items);
    setAudCursor(res.lastDoc);
    setAudHasMore(res.hasMore);
  }, []);

  const loadAdminData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [cnt, qtnRes, bkgRes, payRes, srv, prj, audRes] = await Promise.all([
        fetchDashboardCounts().catch(() => null),
        listQuotationsPage(PAGE_SIZE),
        listBookingsPage(PAGE_SIZE),
        listPaymentsPage(PAGE_SIZE),
        fetchAllServices(),
        fetchAllProjects(),
        listAuditLogsPage(PAGE_SIZE).catch(() => ({ items: [] as AuditLogRow[], lastDoc: null, hasMore: false })),
      ]);
      if (cnt) setCounts(cnt);
      setQuotations(qtnRes.items);
      setQtnCursor(qtnRes.lastDoc);
      setQtnHasMore(qtnRes.hasMore);
      setBookings(bkgRes.items);
      setBkgCursor(bkgRes.lastDoc);
      setBkgHasMore(bkgRes.hasMore);
      setPayments(payRes.items);
      setPayCursor(payRes.lastDoc);
      setPayHasMore(payRes.hasMore);
      setServices(srv);
      setProjects(prj);
      setAuditLogs(audRes.items);
      setAudCursor(audRes.lastDoc);
      setAudHasMore(audRes.hasMore);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load admin records from Firestore.',
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  const handleLoadMoreEnquiries = async () => {
    if (!enqHasMore || !enqCursor || enqLoadingMore) return;
    setEnqLoadingMore(true);
    try {
      const res = await listEnquiriesPage(PAGE_SIZE, enqCursor);
      setEnquiries((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
      });
      setEnqCursor(res.lastDoc);
      setEnqHasMore(res.hasMore);
      enqPaginatedRef.current = true;
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load more enquiries.' });
    } finally {
      setEnqLoadingMore(false);
    }
  };

  const handleLoadMoreQuotations = async () => {
    if (!qtnHasMore || !qtnCursor || qtnLoadingMore) return;
    setQtnLoadingMore(true);
    try {
      const res = await listQuotationsPage(PAGE_SIZE, qtnCursor);
      setQuotations((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
      });
      setQtnCursor(res.lastDoc);
      setQtnHasMore(res.hasMore);
    } finally {
      setQtnLoadingMore(false);
    }
  };

  const handleLoadMoreBookings = async () => {
    if (!bkgHasMore || !bkgCursor || bkgLoadingMore) return;
    setBkgLoadingMore(true);
    try {
      const res = await listBookingsPage(PAGE_SIZE, bkgCursor);
      setBookings((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
      });
      setBkgCursor(res.lastDoc);
      setBkgHasMore(res.hasMore);
    } finally {
      setBkgLoadingMore(false);
    }
  };

  const handleLoadMorePayments = async () => {
    if (!payHasMore || !payCursor || payLoadingMore) return;
    setPayLoadingMore(true);
    try {
      const res = await listPaymentsPage(PAGE_SIZE, payCursor);
      setPayments((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
      });
      setPayCursor(res.lastDoc);
      setPayHasMore(res.hasMore);
    } finally {
      setPayLoadingMore(false);
    }
  };

  const handleLoadMoreAuditLogs = async () => {
    if (!audHasMore || !audCursor || audLoadingMore) return;
    setAudLoadingMore(true);
    try {
      const res = await listAuditLogsPage(PAGE_SIZE, audCursor);
      setAuditLogs((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...res.items.filter((x) => !seen.has(x.id))];
      });
      setAudCursor(res.lastDoc);
      setAudHasMore(res.hasMore);
    } finally {
      setAudLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!user || (user.role !== 'admin' && user.role !== 'staff')) return;
    void loadAdminData();
    const unsub = subscribeEnquiries(
      (liveRows, meta) => {
        setEnquiries((prev) => {
          if (!enqPaginatedRef.current || prev.length === 0) return liveRows;
          const liveIds = new Set(liveRows.map((r) => r.id));
          const oldestLive = liveRows.length > 0 ? liveRows[liveRows.length - 1].createdAt : '';
          const keptOlder = oldestLive
            ? prev.filter((item) => !liveIds.has(item.id) && item.createdAt < oldestLive)
            : [];
          return [...liveRows, ...keptOlder];
        });
        if (!enqPaginatedRef.current) {
          setEnqCursor(meta.lastDoc);
          setEnqHasMore(meta.hasMore);
        }
        void refreshCounts();
      },
      () => {
        // Error already logged cleanly by handleFirestoreError.
      },
      PAGE_SIZE
    );
    return unsub;
  }, [loadAdminData, refreshCounts, user]);

  useEffect(() => {
    computeDashboardMetrics(enquiries, quotations, bookings, payments, counts);
  }, [enquiries, quotations, bookings, payments, counts, computeDashboardMetrics]);

  useEffect(() => {
    if (siteContent) {
      setCmsForm({
        companyName: siteContent.companyName || '',
        heroHeadline: siteContent.heroHeadline || '',
        phone: siteContent.phone || '',
        email: siteContent.email || '',
        address: siteContent.address || '',
        whatsappNumber: siteContent.whatsappNumber || '',
        officeHours: siteContent.officeHours || '',
      });
    }
  }, [siteContent]);

  const q = searchQuery.trim().toLowerCase();

  const filteredEnquiries = useMemo(
    () =>
      !q
        ? enquiries
        : enquiries.filter(
            (e) =>
              e.enquiryNumber.toLowerCase().includes(q) ||
              e.selectedServiceTitle.toLowerCase().includes(q) ||
              e.customerDetails.name.toLowerCase().includes(q) ||
              e.propertyDetails.location.toLowerCase().includes(q) ||
              e.status.toLowerCase().includes(q)
          ),
    [enquiries, q]
  );

  const filteredQuotations = useMemo(
    () =>
      !q
        ? quotations
        : quotations.filter(
            (item) =>
              item.quotationNumber.toLowerCase().includes(q) ||
              item.customerName.toLowerCase().includes(q) ||
              item.serviceTitle.toLowerCase().includes(q) ||
              item.status.toLowerCase().includes(q)
          ),
    [quotations, q]
  );

  const filteredBookings = useMemo(
    () =>
      !q
        ? bookings
        : bookings.filter(
            (b) =>
              b.bookingNumber.toLowerCase().includes(q) ||
              b.customerName.toLowerCase().includes(q) ||
              b.serviceTitle.toLowerCase().includes(q) ||
              b.projectStatus.toLowerCase().includes(q)
          ),
    [bookings, q]
  );

  const filteredPayments = useMemo(
    () =>
      !q
        ? payments
        : payments.filter(
            (p) =>
              p.paymentReference.toLowerCase().includes(q) ||
              p.customerName.toLowerCase().includes(q) ||
              p.bookingNumber.toLowerCase().includes(q) ||
              p.milestoneStage.toLowerCase().includes(q)
          ),
    [payments, q]
  );

  const filteredCustomers = useMemo(
    () =>
      !q
        ? customers
        : customers.filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              c.email.toLowerCase().includes(q) ||
              c.phone.toLowerCase().includes(q)
          ),
    [customers, q]
  );

  const filteredAuditLogs = useMemo(
    () =>
      !q
        ? auditLogs
        : auditLogs.filter(
            (l) =>
              l.action.toLowerCase().includes(q) ||
              l.details.toLowerCase().includes(q) ||
              l.actorEmail.toLowerCase().includes(q)
          ),
    [auditLogs, q]
  );

  const quotationByEnquiryId = useMemo(() => {
    const map = new Map<string, Quotation>();
    quotations.forEach((qt) => {
      if (qt.enquiryId && !map.has(qt.enquiryId)) {
        map.set(qt.enquiryId, qt);
      }
    });
    return map;
  }, [quotations]);

  const bookingByQuotationId = useMemo(() => {
    const map = new Map<string, Booking>();
    bookings.forEach((b) => {
      if (b.quotationId && !map.has(b.quotationId)) {
        map.set(b.quotationId, b);
      }
    });
    return map;
  }, [bookings]);

  const isBookingFullyPaid = (b?: Booking): boolean =>
    Boolean(b && b.totalAmount > 0 && b.paidAmount >= b.totalAmount);

  const buildEnquiryWhatsappUrl = (enq: Enquiry, linkedQtn?: Quotation, linkedBkg?: Booking): string => {
    const lines = [
      `Hello ${enq.customerDetails.name},`,
      `Update from ${siteContent?.companyName || 'Kaveri Buildcraft'} regarding your enquiry ${enq.enquiryNumber}.`,
      '',
      `Service: ${enq.selectedServiceTitle}`,
      `Property: ${enq.propertyDetails.propertyType} (${enq.propertyDetails.buildingCondition})`,
      `Location: ${enq.propertyDetails.location}`,
      `Plot / Built-up Area: ${enq.propertyDetails.plotAreaSqFt} / ${enq.propertyDetails.builtUpAreaSqFt} sq.ft · ${enq.propertyDetails.floors} floor(s)`,
      `Scope: ${enq.requirements.workDescription}`,
      `Material: ${enq.requirements.materialPreference} | Timeline: ${enq.requirements.timeline}`,
      `Budget Range: ${enq.requirements.budgetRange}`,
    ];
    if (enq.requirements.additionalRequirements) {
      lines.push(`Additional: ${enq.requirements.additionalRequirements}`);
    }
    if (linkedQtn) {
      lines.push('');
      lines.push(`Quotation: ${linkedQtn.quotationNumber} v${linkedQtn.version} (${formatInr(linkedQtn.totalAmount)}) — ${linkedQtn.status}`);
    }
    if (linkedBkg) {
      const paid = isBookingFullyPaid(linkedBkg);
      lines.push(`Booking: ${linkedBkg.bookingNumber} — ${paid ? 'Payment Done' : 'Booking Done (Payment Pending)'}`);
      lines.push(`Paid: ${formatInr(linkedBkg.paidAmount)} / ${formatInr(linkedBkg.totalAmount)}`);
    }
    return buildWhatsappUrl(enq.customerDetails.phone, lines.join('\n'));
  };

  const buildQuotationWhatsappUrl = (item: Quotation, linkedBkg?: Booking): string => {
    const lines = [
      `Hello ${item.customerName},`,
      `Here is your quotation from ${siteContent?.companyName || 'Kaveri Buildcraft'}:`,
      '',
      `Quotation #: ${item.quotationNumber} v${item.version}`,
      `Service: ${item.serviceTitle}`,
      `Scope: ${item.scopeOfWork}`,
      `Subtotal: ${formatInr(item.subtotal)}`,
      ...(item.discountAmount > 0 ? [`Discount: -${formatInr(item.discountAmount)}`] : []),
      `GST (${item.taxPercent}%): ${formatInr(item.taxAmount)}`,
      `Total Amount: ${formatInr(item.totalAmount)}`,
      `Timeline: ${item.projectDurationWeeks} weeks | Valid Until: ${item.validityDate}`,
    ];
    if (item.paymentSchedule && item.paymentSchedule.length > 0) {
      lines.push('');
      lines.push('Payment Milestones:');
      item.paymentSchedule.forEach((ms) => {
        lines.push(`- ${ms.stage} (${ms.percentage}%): ${formatInr(ms.amount)}`);
      });
    }
    if (linkedBkg) {
      lines.push('');
      lines.push(
        `Status: ${isBookingFullyPaid(linkedBkg) ? 'PAYMENT DONE' : 'BOOKING DONE · PAYMENT PENDING'} (${linkedBkg.bookingNumber})`
      );
    }
    return buildWhatsappUrl(item.customerPhone, lines.join('\n'));
  };

  const buildBookingWhatsappUrl = (b: Booking): string => {
    const paid = isBookingFullyPaid(b);
    const balance = Math.max(0, b.totalAmount - b.paidAmount);
    const lines = [
      `Hello ${b.customerName},`,
      `Booking update from ${siteContent?.companyName || 'Kaveri Buildcraft'}:`,
      '',
      `Booking #: ${b.bookingNumber}`,
      `Quotation #: ${b.quotationNumber}`,
      `Service: ${b.serviceTitle}`,
      `Site Address: ${b.projectAddress}`,
      `Project Status: ${b.projectStatus}`,
      `Payment Status: ${paid ? 'PAYMENT DONE (Fully Paid)' : 'BOOKING DONE · PAYMENT PENDING'}`,
      `Collected: ${formatInr(b.paidAmount)} / ${formatInr(b.totalAmount)}`,
      ...(!paid ? [`Balance Due: ${formatInr(balance)}`] : ['Thank you for your payment!']),
    ];
    return buildWhatsappUrl(b.customerPhone, lines.join('\n'));
  };

  // Real data aggregations for Executive Overview charts
  const conversionRate = useMemo(() => {
    if (!analytics || analytics.totalEnquiries === 0) return 0;
    return Math.round((analytics.acceptedQuotations / analytics.totalEnquiries) * 100);
  }, [analytics]);

  const totalQuotedValue = useMemo(
    () => quotations.reduce((sum, item) => sum + (item.totalAmount || 0), 0),
    [quotations]
  );

  const monthlySeries = useMemo(() => {
    const bucketMap = new Map<string, { label: string; quoted: number; collected: number; enquiries: number; order: number }>();

    const touch = (iso: string) => {
      const d = new Date(iso);
      const valid = !Number.isNaN(d.getTime());
      const key = valid ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'recent';
      if (!bucketMap.has(key)) {
        bucketMap.set(key, {
          label: valid ? shortMonthLabel(iso) : 'Recent',
          quoted: 0,
          collected: 0,
          enquiries: 0,
          order: valid ? d.getFullYear() * 100 + d.getMonth() : 0,
        });
      }
      return bucketMap.get(key)!;
    };

    quotations.forEach((item) => {
      touch(item.createdAt).quoted += item.totalAmount || 0;
    });
    payments
      .filter((p) => {
        const st = String(p.status || '').toLowerCase();
        return st === 'captured' || st === 'verified' || st === 'paid';
      })
      .forEach((p) => {
        touch(p.createdAt).collected += p.amountInr || 0;
      });
    enquiries.forEach((e) => {
      touch(e.createdAt).enquiries += 1;
    });

    const sorted = Array.from(bucketMap.values()).sort((a, b) => a.order - b.order);
    return sorted.slice(-6);
  }, [enquiries, quotations, payments]);

  const serviceBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    enquiries.forEach((e) => {
      const label = e.selectedServiceTitle || e.serviceCategory || 'Other';
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({
        name: name.length > 22 ? `${name.slice(0, 20)}…` : name,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [enquiries]);

  const conversionSplitData = useMemo(() => {
    const converted = enquiries.filter((e) => e.status === 'Converted').length;
    const inProgress = enquiries.filter((e) =>
      ['Contacted', 'Site Visit Scheduled', 'Quoted'].includes(e.status)
    ).length;
    const submitted = enquiries.filter((e) => e.status === 'New').length;
    return [
      { name: 'Converted', value: converted, color: '#2F855A' },
      { name: 'In Progress', value: inProgress, color: '#3B6699' },
      { name: 'New', value: submitted, color: '#C97A2B' },
    ].filter((d) => d.value > 0);
  }, [enquiries]);

  const pipelineStages = useMemo(() => {
    const stages = [
      { label: 'New Bookings', count: enquiries.filter((e) => e.status === 'New').length, color: 'bg-[#3B6699]' },
      { label: 'Contacted / Visit', count: enquiries.filter((e) => e.status === 'Contacted' || e.status === 'Site Visit Scheduled').length, color: 'bg-[#C97A2B]' },
      { label: 'Quoted', count: enquiries.filter((e) => e.status === 'Quoted').length, color: 'bg-[#B85C38]' },
      { label: 'Booked / Active', count: bookings.filter((b) => b.projectStatus !== 'Completed' && b.projectStatus !== 'Cancelled').length, color: 'bg-[#1C1B19]' },
      { label: 'Completed', count: bookings.filter((b) => b.projectStatus === 'Completed').length, color: 'bg-[#2F855A]' },
    ];
    const maxCount = Math.max(1, ...stages.map((s) => s.count));
    return stages.map((s) => ({ ...s, pct: Math.round((s.count / maxCount) * 100) }));
  }, [enquiries, bookings]);

  const sparkCollections = useMemo(() => {
    if (monthlySeries.length >= 2) return monthlySeries.map((m) => ({ x: m.label, v: m.collected }));
    const val = analytics?.verifiedCollections || 0;
    return [
      { x: 'Start', v: 0 },
      { x: 'Current', v: val },
    ];
  }, [monthlySeries, analytics]);

  const sparkCustomers = useMemo(() => {
    const byMonth = new Map<string, number>();
    customers.forEach((c) => {
      const k = shortMonthLabel(c.createdAt);
      byMonth.set(k, (byMonth.get(k) || 0) + 1);
    });
    const list = Array.from(byMonth.entries()).map(([x, v]) => ({ x, v }));
    if (list.length >= 2) return list;
    return [
      { x: 'Start', v: 0 },
      { x: 'Current', v: analytics?.totalCustomers || 0 },
    ];
  }, [customers, analytics]);

  const sparkEnquiries = useMemo(() => {
    if (monthlySeries.length >= 2) return monthlySeries.map((m) => ({ x: m.label, v: m.enquiries }));
    return [
      { x: 'Start', v: 0 },
      { x: 'Current', v: analytics?.totalEnquiries || 0 },
    ];
  }, [monthlySeries, analytics]);

  const sparkBookings = useMemo(() => {
    const byMonth = new Map<string, number>();
    bookings.forEach((b) => {
      const k = shortMonthLabel(b.createdAt);
      byMonth.set(k, (byMonth.get(k) || 0) + 1);
    });
    const list = Array.from(byMonth.entries()).map(([x, v]) => ({ x, v }));
    if (list.length >= 2) return list;
    return [
      { x: 'Start', v: 0 },
      { x: 'Current', v: analytics?.confirmedBookings || 0 },
    ];
  }, [bookings, analytics]);

  const handleExportCsv = () => {
    if (tab === 'enquiries') {
      downloadCsv(
        'kaveri-enquiries.csv',
        ['Enquiry #', 'Date', 'Customer', 'Phone', 'Service', 'Location', 'Area (sq.ft)', 'Status'],
        filteredEnquiries.map((e) => [
          e.enquiryNumber,
          formatDate(e.createdAt),
          e.customerDetails.name,
          e.customerDetails.phone,
          e.selectedServiceTitle,
          e.propertyDetails.location,
          e.propertyDetails.builtUpAreaSqFt,
          e.status,
        ])
      );
      return;
    }
    if (tab === 'quotations') {
      downloadCsv(
        'kaveri-quotations.csv',
        ['Quotation #', 'Version', 'Customer', 'Service', 'Status', 'Total INR'],
        filteredQuotations.map((item) => [
          item.quotationNumber,
          item.version,
          item.customerName,
          item.serviceTitle,
          item.status,
          item.totalAmount,
        ])
      );
      return;
    }
    if (tab === 'payments') {
      downloadCsv(
        'kaveri-payments.csv',
        ['Payment Ref', 'Customer', 'Booking #', 'Stage', 'Mode', 'Status', 'Amount INR', 'Date'],
        filteredPayments.map((p) => [
          p.paymentReference,
          p.customerName,
          p.bookingNumber,
          p.milestoneStage,
          p.mode,
          p.status,
          p.amountInr,
          formatDate(p.createdAt),
        ])
      );
      return;
    }
    if (tab === 'customers') {
      downloadCsv(
        'kaveri-customers.csv',
        ['Name', 'Email', 'Phone', 'Enquiries', 'Bookings', 'Joined'],
        filteredCustomers.map((c) => [c.name, c.email, c.phone, c.enquiryCount, c.bookingCount, formatDate(c.createdAt)])
      );
      return;
    }
    if (tab === 'audit') {
      downloadCsv(
        'kaveri-audit-logs.csv',
        ['Timestamp', 'Action', 'Actor', 'Entity', 'Details'],
        filteredAuditLogs.map((l) => [formatDate(l.createdAt), l.action, l.actorEmail, l.entityType, l.details])
      );
      return;
    }
    downloadCsv(
      'kaveri-executive-summary.csv',
      ['Metric', 'Value'],
      [
        ['Total Customers', analytics?.totalCustomers ?? 0],
        ['Total Enquiries', analytics?.totalEnquiries ?? 0],
        ['New Enquiries', analytics?.newEnquiries ?? 0],
        ['Pending Quotations', analytics?.pendingQuotations ?? 0],
        ['Accepted Quotations', analytics?.acceptedQuotations ?? 0],
        ['Confirmed Bookings', analytics?.confirmedBookings ?? 0],
        ['Completed Projects', analytics?.completedProjects ?? 0],
        ['Verified Collections (INR)', analytics?.verifiedCollections ?? 0],
        ['Pending Receivables (INR)', analytics?.pendingPayments ?? 0],
      ]
    );
  };

  const actorEmail = user?.email || 'admin';

  const handleUpdateEnquiryStatus = async (id: string, status: string, assignedStaff?: string) => {
    try {
      await updateEnquiryInFirestore(id, { status, ...(assignedStaff !== undefined ? { assignedStaff } : {}) }, actorEmail);
      setNotice({ type: 'ok', text: 'Enquiry status saved to cloud database.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update enquiry status.' });
    }
  };

  const handleDeleteEnquiry = async (id: string) => {
    try {
      await deleteEnquiryInFirestore(id, actorEmail);
      setNotice({ type: 'ok', text: 'Enquiry removed.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete enquiry.' });
    }
  };

  const handleCreateQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteEnquiry) return;
    setNotice(null);
    try {
      const itemsWithDesign = [
        ...lineItems.map((li) => ({ ...li, amount: Number(li.quantity || 0) * Number(li.unitRate || 0) })),
        ...(Number(designCharges) > 0
          ? [
              {
                id: 'design-fee',
                title: 'Architectural Design & Drawings',
                category: 'Design' as const,
                unit: 'lump sum',
                quantity: 1,
                unitRate: Number(designCharges),
                amount: Number(designCharges),
              },
            ]
          : []),
      ];
      const validUntil = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      await createQuotationInFirestore(
        quoteEnquiry,
        {
          scopeOfWork,
          lineItems: itemsWithDesign,
          discountAmount: Number(discountAmount),
          taxPercent: Number(taxPercent),
          projectDurationWeeks: Number(projectDurationWeeks),
          validityDate: validUntil,
          termsAndConditions: terms,
          paymentSchedule: [
            { stage: 'Booking Advance', percentage: 10, dueLabel: 'Upon quotation acceptance' },
            { stage: 'Foundation Completion', percentage: 25, dueLabel: 'Post plinth & footing check' },
            { stage: 'Structure Completion', percentage: 30, dueLabel: 'RCC framing & roof slab' },
            { stage: 'Finishing Work', percentage: 25, dueLabel: 'Tiling, joinery & MEP' },
            { stage: 'Final Handover', percentage: 10, dueLabel: 'Post snag clearance' },
          ],
        },
        actorEmail
      );
      setQuoteEnquiry(null);
      setNotice({ type: 'ok', text: 'Itemised quotation saved to Firestore.' });
      await Promise.all([refreshQuotations(), refreshCounts(), refreshAuditLogs()]);
      setTab('quotations');
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create quotation.' });
    }
  };

  const handleConvertQuotationToBooking = async (item: Quotation) => {
    try {
      const matchingEnquiry = enquiries.find((e) => e.id === item.enquiryId);
      const siteAddr =
        matchingEnquiry?.customerDetails.siteAddress ||
        matchingEnquiry?.propertyDetails.location ||
        'Tamil Nadu';
      await createBookingFromQuotationInFirestore(
        item,
        siteAddr,
        actorEmail,
        matchingEnquiry?.propertyDetails.siteCoordinates
      );
      setNotice({ type: 'ok', text: `Converted ${item.quotationNumber} into a confirmed booking (Payment Pending — Yellow).` });
      await Promise.all([refreshQuotations(), refreshBookings(), refreshCounts(), refreshAuditLogs()]);
      setTab('bookings');
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to convert quotation.' });
    }
  };

  const handlePostProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progressBooking) return;
    try {
      const nextUpdates = [
        {
          id: `upd-${Date.now()}`,
          title: progressForm.title,
          stage: progressForm.stage,
          description: progressForm.description,
          completionPercent: Number(progressForm.completionPercent) || 0,
          postedBy: actorEmail,
          postedAt: new Date().toISOString(),
        },
        ...(progressBooking.progressUpdates || []),
      ].slice(0, 40);
      await updateBookingInFirestore(
        progressBooking.id,
        { progressUpdates: nextUpdates, projectStatus: progressForm.completionPercent >= 100 ? 'Completed' : 'Work In Progress' },
        actorEmail
      );
      setProgressBooking(null);
      setProgressForm({ title: '', stage: 'Foundation', description: '', completionPercent: 25 });
      setNotice({ type: 'ok', text: 'Progress update saved.' });
      await Promise.all([refreshBookings(), refreshAuditLogs()]);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save progress update.' });
    }
  };

  const handleRecordPayment = async (booking: Booking, milestoneId: string) => {
    try {
      await recordManualPaymentInFirestore(booking, milestoneId, 'Bank Transfer / UPI', actorEmail);
      setNotice({ type: 'ok', text: 'Milestone payment recorded.' });
      await Promise.all([refreshBookings(), refreshPayments(), refreshCounts(), refreshAuditLogs()]);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to record payment.' });
    }
  };

  const handleMarkFullPayment = async (booking: Booking) => {
    try {
      await recordFullPaymentInFirestore(booking, 'Bank Transfer / UPI', actorEmail);
      setNotice({ type: 'ok', text: `Full payment marked done for ${booking.bookingNumber} (Green).` });
      await Promise.all([refreshBookings(), refreshPayments(), refreshCounts(), refreshAuditLogs()]);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to mark full payment done.' });
    }
  };

  const handleToggleService = async (srv: Service) => {
    try {
      await upsertServiceInFirestore({ ...srv, active: !srv.active }, actorEmail);
      await Promise.all([refreshServices(), refreshAuditLogs()]);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to update service.' });
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const slug = newProject.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `project-${Date.now()}`;
      await upsertProjectInFirestore(
        {
          id: `prj-${Date.now()}`,
          title: newProject.title,
          slug,
          category: newProject.category,
          status: newProject.status,
          location: newProject.location,
          areaSqFt: Number(newProject.areaSqFt) || 1000,
          durationMonths: Number(newProject.durationMonths) || 6,
          completionYear: String(new Date().getFullYear()),
          clientType: 'Private Client',
          summary: newProject.summary,
          description: newProject.summary,
          scopeHighlights: ['Civil & Structural Works', 'MEP & Finishing'],
          images: ['/src/assets/images/hero_modern_villa_1798033752512.jpg'],
          featured: false,
        },
        actorEmail
      );
      setNewProject({
        title: '',
        category: 'Residential',
        status: 'Completed',
        location: '',
        areaSqFt: 2400,
        durationMonths: 9,
        summary: '',
      });
      setNotice({ type: 'ok', text: 'Project added to cloud gallery.' });
      await Promise.all([refreshProjects(), refreshAuditLogs()]);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save project.' });
    }
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveSiteContentInFirestore(
        {
          companyName: cmsForm.companyName || siteContent?.companyName || 'Kaveri Buildcraft',
          tagline: siteContent?.tagline || 'Chennai Construction & Renovation',
          heroHeadline: cmsForm.heroHeadline || siteContent?.heroHeadline || '',
          heroSubheadline: siteContent?.heroSubheadline || '',
          phone: cmsForm.phone || '+91 88258 98977',
          whatsappNumber: cmsForm.whatsappNumber || '918825898977',
          email: cmsForm.email || 'enquiries@kaveribuildcraft.in',
          address: cmsForm.address || 'Adyar, Chennai',
          officeHours: cmsForm.officeHours || 'Mon – Sat · 9:30 AM – 6:30 PM',
          gstNumber: siteContent?.gstNumber || '',
          mapEmbedUrl: siteContent?.mapEmbedUrl || '',
          stats: siteContent?.stats || [],
          faqs: siteContent?.faqs || [],
          team: siteContent?.team || [],
        },
        actorEmail
      );
      await refreshContent();
      setNotice({ type: 'ok', text: 'Website content & contact details saved to Firestore.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save site content.' });
    }
  };

  const handleInitializeCloudCatalog = async () => {
    setNotice(null);
    try {
      await seedInitialCatalogToFirestore(actorEmail);
      await refreshContent();
      await loadAdminData();
      setNotice({ type: 'ok', text: 'Initialized all 15 services, 6 projects, 3 reviews, and site content in Firebase.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to initialize catalog.' });
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navGroups: Array<{
    title: string;
    items: Array<{ key: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }>;
  }> = [
    {
      title: 'MAIN MENU',
      items: [
        { key: 'analytics', label: 'Executive Dashboard', icon: LayoutDashboard },
        { key: 'audit', label: 'Audit Logs', icon: ScrollText },
      ],
    },
    {
      title: 'OPERATIONS',
      items: [
        { key: 'enquiries', label: 'Enquiries', icon: Inbox, count: counts?.totalEnquiries ?? enquiries.length },
        { key: 'quotations', label: 'Quotations', icon: FileSpreadsheet, count: counts?.totalQuotations ?? quotations.length },
        { key: 'bookings', label: 'Bookings', icon: HardHat, count: counts?.totalBookings ?? bookings.length },
        { key: 'payments', label: 'Payments', icon: CreditCard, count: counts?.totalPayments ?? payments.length },
        { key: 'customers', label: 'Customers', icon: Users, count: customers.length },
      ],
    },
    {
      title: 'CATALOG & SITE',
      items: [
        { key: 'catalog', label: 'Services & Projects', icon: Briefcase },
        { key: 'cms', label: 'Site Content', icon: Globe },
      ],
    },
  ];

  const draftSubtotal = lineItems.reduce((s, li) => s + li.quantity * li.unitRate, 0) + Number(designCharges || 0);
  const draftTotal = Math.round(
    Math.max(0, draftSubtotal - Number(discountAmount || 0)) * (1 + Number(taxPercent || 0) / 100)
  );

  const selectTab = (next: AdminTab) => {
    setTab(next);
    setSidebarOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-[68px] items-center justify-between border-b border-[#E4DFD8] px-5">
        <Link to="/" className="flex items-center gap-2.5 text-[#1C1B19]">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#1C1B19] text-white">
            <HardHat className="h-4 w-4 text-[#E6A484]" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-base font-medium tracking-tight">
              {siteContent?.companyName || 'Kaveri Buildcraft'}
            </div>
            <div className="text-[11px] text-[#6A645B]">Admin Console</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-md p-1.5 text-[#5A544C] hover:bg-[#ECE8E1] lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Admin navigation">
        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="px-3 text-[11px] font-semibold tracking-wider text-[#8D867B]">{group.title}</div>
            <ul className="mt-2 space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => selectTab(item.key)}
                      className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#B85C38] text-white'
                          : 'text-[#4A453E] hover:bg-[#F3EFE9] hover:text-[#1C1B19]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && (
                        <span
                          className={`ml-2 font-mono text-[11px] tabular-nums ${
                            active ? 'text-white/90' : 'text-[#8D867B]'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-[#E4DFD8] p-4 space-y-3">
        <Link
          to="/"
          className="flex items-center justify-between rounded-md border border-[#E4DFD8] bg-[#FAF8F5] px-3 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38]"
        >
          <span>View Public Website</span>
          <ExternalLink className="h-3.5 w-3.5 text-[#6A645B]" />
        </Link>
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-[#1C1B19]">{user?.name || 'Administrator'}</div>
            <div className="truncate text-[11px] text-[#6A645B]">
              {user?.phone && user.phone !== '+910000000000' ? user.phone : user?.email}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="rounded-md border border-[#E4DFD8] p-2 text-[#5A544C] hover:border-red-300 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F3EF] text-[#1C1B19]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[252px] border-r border-[#E4DFD8] bg-white">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 h-full w-[264px] border-r border-[#E4DFD8] bg-white shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[252px]">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between gap-4 border-b border-[#E4DFD8] bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E4DFD8] text-[#1C1B19] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8D867B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search enquiries, bookings, customers..."
                className="w-full rounded-md border border-[#E4DFD8] bg-[#FAF8F5] py-2 pl-9 pr-3 text-xs text-[#1C1B19] placeholder:text-[#8D867B] focus:border-[#B85C38] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D4CEC4] bg-white px-3 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={loadAdminData}
              disabled={refreshing}
              title="Refresh data"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#D4CEC4] bg-white text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {/* Page Title & Breadcrumb Row */}
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-medium text-[#1C1B19]">{SECTION_TITLES[tab]}</h1>
              <p className="mt-0.5 text-xs text-[#6A645B]">
                Home &rsaquo; Admin &rsaquo; <span className="text-[#1C1B19]">{SECTION_TITLES[tab]}</span>
              </p>
            </div>
            <div className="text-xs text-[#6A645B]">
              Role: <span className="font-medium capitalize text-[#1C1B19]">{user?.role}</span>
            </div>
          </div>

          {notice && (
            <div
              className={`mt-5 flex items-center justify-between rounded-md border px-4 py-3 text-xs ${
                notice.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} className="ml-4 font-semibold opacity-70 hover:opacity-100">
                Dismiss
              </button>
            </div>
          )}

          {/* TAB: EXECUTIVE OVERVIEW */}
          {tab === 'analytics' && (
            <div className="mt-6 space-y-6">
              {/* Top Section: 2x2 KPI Cards + Right Column (Activity Count + Conversion Split) */}
              <div className="grid gap-5 xl:grid-cols-12">
                <div className="grid gap-4 sm:grid-cols-2 xl:col-span-8">
                  {/* KPI 1: Verified Collections */}
                  <div className="rounded-xl border border-[#E4DFD8] bg-white p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#2F855A]">
                        <Wallet className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-medium text-[#5A544C]">Verified Collections</span>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div>
                        <div className="font-mono text-2xl font-semibold tabular-nums text-[#2F855A]">
                          {formatInr(analytics?.verifiedCollections ?? 0)}
                        </div>
                        <div className="mt-1 text-[11px] text-[#6A645B] tabular-nums">
                          Pending: {formatInr(analytics?.pendingPayments ?? 0)}
                        </div>
                      </div>
                      <div className="h-[52px] w-[112px] shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparkCollections}>
                            <Area
                              type="monotone"
                              dataKey="v"
                              stroke="#2F855A"
                              strokeWidth={2}
                              fill="#2F855A"
                              fillOpacity={0.14}
                              isAnimationActive={false}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* KPI 2: Total Customers */}
                  <div className="rounded-xl border border-[#E4DFD8] bg-white p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-[#3B6699]">
                        <Users className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-medium text-[#5A544C]">Total Customers</span>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div>
                        <div className="font-display text-3xl font-medium tabular-nums text-[#3B6699]">
                          {analytics?.totalCustomers ?? 0}
                        </div>
                        <div className="mt-1 text-[11px] text-[#6A645B] tabular-nums">
                          {analytics?.totalEnquiries ?? 0} enquiries submitted
                        </div>
                      </div>
                      <div className="h-[52px] w-[112px] shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparkCustomers}>
                            <Area
                              type="monotone"
                              dataKey="v"
                              stroke="#3B6699"
                              strokeWidth={2}
                              fill="#3B6699"
                              fillOpacity={0.14}
                              isAnimationActive={false}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* KPI 3: Conversion Rate */}
                  <div className="rounded-xl border border-[#E4DFD8] bg-white p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8CEC2] bg-[#FAF1EC] text-[#B85C38]">
                        <TrendingUp className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-medium text-[#5A544C]">Quotation Conversion</span>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div>
                        <div className="font-display text-3xl font-medium tabular-nums text-[#B85C38]">
                          {conversionRate}%
                        </div>
                        <div className="mt-1 text-[11px] text-[#6A645B] tabular-nums">
                          {analytics?.acceptedQuotations ?? 0} accepted of {analytics?.totalEnquiries ?? 0}
                        </div>
                      </div>
                      <div className="h-[52px] w-[112px] shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparkEnquiries}>
                            <Area
                              type="monotone"
                              dataKey="v"
                              stroke="#B85C38"
                              strokeWidth={2}
                              fill="#B85C38"
                              fillOpacity={0.14}
                              isAnimationActive={false}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* KPI 4: Active Bookings */}
                  <div className="rounded-xl border border-[#E4DFD8] bg-white p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-[#C97A2B]">
                        <HardHat className="h-4 w-4" />
                      </div>
                      <span className="text-xs font-medium text-[#5A544C]">Confirmed Bookings</span>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div>
                        <div className="font-display text-3xl font-medium tabular-nums text-[#1C1B19]">
                          {analytics?.confirmedBookings ?? 0}
                        </div>
                        <div className="mt-1 text-[11px] text-[#6A645B] tabular-nums">
                          {analytics?.completedProjects ?? 0} completed projects
                        </div>
                      </div>
                      <div className="h-[52px] w-[112px] shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparkBookings}>
                            <Area
                              type="monotone"
                              dataKey="v"
                              stroke="#C97A2B"
                              strokeWidth={2}
                              fill="#C97A2B"
                              fillOpacity={0.14}
                              isAnimationActive={false}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Stacked Column */}
                <div className="flex flex-col gap-4 xl:col-span-4">
                  <div className="rounded-xl border border-[#E4DFD8] bg-white p-5">
                    <h2 className="text-sm font-semibold text-[#1C1B19]">Activity Count</h2>
                    <div className="mt-4 space-y-3.5">
                      {[
                        { label: 'New Enquiries', value: analytics?.newEnquiries ?? 0, sub: `${analytics?.totalEnquiries ?? 0} total`, icon: Inbox, tone: 'bg-emerald-50 text-[#2F855A] border-emerald-200' },
                        { label: 'Pending Quotations', value: analytics?.pendingQuotations ?? 0, sub: formatCompactInr(totalQuotedValue), icon: FileSpreadsheet, tone: 'bg-sky-50 text-[#3B6699] border-sky-200' },
                        { label: 'Active Sites', value: analytics?.confirmedBookings ?? 0, sub: `${services.filter((s) => s.active).length} active services`, icon: BarChart3, tone: 'bg-[#FAF1EC] text-[#B85C38] border-[#E8CEC2]' },
                      ].map((row) => {
                        const Icon = row.icon;
                        return (
                          <div key={row.label} className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <div className={`flex h-9 w-9 items-center justify-center rounded-full border ${row.tone}`}>
                                <Icon className="h-4 w-4" />
                              </div>
                              <span className="text-xs font-medium text-[#1C1B19]">{row.label}</span>
                            </div>
                            <div className="text-right">
                              <div className="font-mono text-sm font-semibold tabular-nums text-[#1C1B19]">{row.value}</div>
                              <div className="text-[11px] text-[#6A645B] tabular-nums">{row.sub}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex-1 rounded-xl border border-[#E4DFD8] bg-white p-5">
                    <h2 className="text-sm font-semibold text-[#1C1B19]">Conversion Split</h2>
                    {conversionSplitData.length === 0 ? (
                      <div className="flex h-[132px] items-center justify-center text-xs text-[#6A645B]">
                        No enquiry data recorded yet.
                      </div>
                    ) : (
                      <div className="mt-2 flex items-center gap-4">
                        <div className="h-[132px] w-[132px] shrink-0">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={conversionSplitData}
                                dataKey="value"
                                nameKey="name"
                                innerRadius={34}
                                outerRadius={56}
                                paddingAngle={2}
                                isAnimationActive={false}
                              >
                                {conversionSplitData.map((entry) => (
                                  <Cell key={entry.name} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <ul className="space-y-2 text-xs">
                          {conversionSplitData.map((entry) => (
                            <li key={entry.name} className="flex items-center gap-2 text-[#4A453E]">
                              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                              <span>{entry.name}</span>
                              <span className="font-mono font-semibold tabular-nums text-[#1C1B19]">{entry.value}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Middle Row: Quoted vs Collected BarChart + Enquiries by Service Horizontal BarChart */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rounded-xl border border-[#E4DFD8] bg-white p-5 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#1C1B19]">Quoted Value by Month</h2>
                    <span className="text-[11px] text-[#6A645B] tabular-nums">Total: {formatCompactInr(totalQuotedValue)}</span>
                  </div>
                  {monthlySeries.length === 0 ? (
                    <div className="flex h-[240px] items-center justify-center text-xs text-[#6A645B]">
                      Quotations and verified payments will chart here as records are added.
                    </div>
                  ) : (
                    <div className="mt-4 h-[240px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#ECE8E1" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6A645B' }} axisLine={false} tickLine={false} />
                          <YAxis
                            tickFormatter={(v) => formatCompactInr(Number(v))}
                            tick={{ fontSize: 11, fill: '#6A645B' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            formatter={(val) => formatInr(Number(val))}
                            contentStyle={{ borderRadius: 8, borderColor: '#E4DFD8', fontSize: 12 }}
                          />
                          <Bar dataKey="quoted" name="Quoted" fill="#B85C38" radius={[6, 6, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                          <Bar dataKey="collected" name="Collected" fill="#2F855A" radius={[6, 6, 0, 0]} maxBarSize={36} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[#E4DFD8] bg-white p-5 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#1C1B19]">Enquiries by Service</h2>
                    <span className="text-[11px] text-[#6A645B] tabular-nums">{enquiries.length} enquiries</span>
                  </div>
                  {serviceBreakdown.length === 0 ? (
                    <div className="flex h-[240px] items-center justify-center text-xs text-[#6A645B]">
                      No enquiries submitted yet to rank service demand.
                    </div>
                  ) : (
                    <div className="mt-4 h-[240px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={serviceBreakdown} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#ECE8E1" horizontal={false} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#6A645B' }} axisLine={false} tickLine={false} />
                          <YAxis
                            type="category"
                            dataKey="name"
                            width={130}
                            tick={{ fontSize: 11, fill: '#4A453E' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#E4DFD8', fontSize: 12 }} />
                          <Bar dataKey="count" name="Enquiries" fill="#3B6699" radius={[0, 6, 6, 0]} barSize={18} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Row: Pipeline Bars + Collections Overview AreaChart */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="rounded-xl border border-[#E4DFD8] bg-white p-5 lg:col-span-5">
                  <h2 className="text-sm font-semibold text-[#1C1B19]">Pipeline</h2>
                  <div className="mt-5 space-y-4">
                    {pipelineStages.map((stage) => (
                      <div key={stage.label} className="grid grid-cols-12 items-center gap-3 text-xs">
                        <span className="col-span-4 truncate text-[#4A453E]">{stage.label}</span>
                        <div className="col-span-6 h-3 overflow-hidden rounded-full bg-[#EFEBE4]">
                          <div
                            className={`h-full rounded-full ${stage.color}`}
                            style={{ width: `${stage.count > 0 ? Math.max(8, stage.pct) : 0}%` }}
                          />
                        </div>
                        <span className="col-span-2 text-right font-mono font-semibold tabular-nums text-[#1C1B19]">
                          {stage.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-[#E4DFD8] bg-white p-5 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#1C1B19]">Collections Overview</h2>
                    <span className="text-[11px] text-[#6A645B] tabular-nums">
                      Verified: {formatInr(analytics?.verifiedCollections ?? 0)}
                    </span>
                  </div>
                  {monthlySeries.length === 0 ? (
                    <div className="flex h-[210px] items-center justify-center text-xs text-[#6A645B]">
                      Milestone payment trends appear once verified transactions are captured.
                    </div>
                  ) : (
                    <div className="mt-4 h-[210px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={monthlySeries} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#ECE8E1" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6A645B' }} axisLine={false} tickLine={false} />
                          <YAxis
                            tickFormatter={(v) => formatCompactInr(Number(v))}
                            tick={{ fontSize: 11, fill: '#6A645B' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            formatter={(val) => formatInr(Number(val))}
                            contentStyle={{ borderRadius: 8, borderColor: '#E4DFD8', fontSize: 12 }}
                          />
                          <Area
                            type="monotone"
                            dataKey="collected"
                            name="Verified INR"
                            stroke="#2F855A"
                            strokeWidth={2}
                            fill="#2F855A"
                            fillOpacity={0.16}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: ENQUIRIES */}
          {tab === 'enquiries' && (
            <div className="mt-6 space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E4DFD8] bg-white px-4 py-2.5 text-xs text-[#5A544C]">
                <span className="font-medium text-[#1C1B19]">Status Colors:</span>
                <span className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Booking Done · Payment Pending
                </span>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Payment Done
                </span>
              </div>
              {filteredEnquiries.length === 0 ? (
                <div className="rounded-xl border border-[#E4DFD8] bg-white p-10 text-center text-sm text-[#5A544C]">
                  {q ? 'No enquiries match your search.' : 'No enquiries submitted yet.'}
                </div>
              ) : (
                filteredEnquiries.map((enq) => {
                  const linkedQtn = quotationByEnquiryId.get(enq.id);
                  const linkedBkg = linkedQtn ? bookingByQuotationId.get(linkedQtn.id) : undefined;
                  const paidDone = isBookingFullyPaid(linkedBkg);
                  const bookedPending =
                    !paidDone &&
                    (enq.status === 'Converted' || linkedQtn?.status === 'Accepted' || Boolean(linkedBkg));
                  const cardTone = paidDone
                    ? 'border-emerald-300 border-l-4 border-l-emerald-600 bg-emerald-50/40'
                    : bookedPending
                      ? 'border-amber-300 border-l-4 border-l-amber-500 bg-amber-50/50'
                      : 'border-[#E4DFD8] bg-white';
                  return (
                    <div key={enq.id} className={`rounded-xl border p-6 ${cardTone}`}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#B85C38]">{enq.enquiryNumber}</span>
                          <span className="text-xs text-[#6A645B]">{formatDate(enq.createdAt)}</span>
                          {paidDone ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                              <CheckCircle2 className="h-3 w-3" />
                              Payment Done
                            </span>
                          ) : bookedPending ? (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              Booking Done · Payment Pending
                            </span>
                          ) : (
                            <span className="rounded border border-[#D4CEC4] bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-medium text-[#4A453E]">
                              {enq.status}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={enq.status}
                            onChange={(e) => handleUpdateEnquiryStatus(enq.id, e.target.value)}
                            className="rounded-md border border-[#D4CEC4] bg-white px-2.5 py-1.5 text-xs"
                          >
                            {['New', 'Contacted', 'Site Visit Scheduled', 'Quoted', 'Converted', 'Closed'].map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <a
                            href={buildEnquiryWhatsappUrl(enq, linkedQtn, linkedBkg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#25D366] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1EBE5D]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setQuoteEnquiry(enq);
                              const area = Math.max(100, enq.propertyDetails.builtUpAreaSqFt || 1000);
                              setLineItems([
                                {
                                  id: makeLineItemId(),
                                  title: 'Civil & Structural Materials',
                                  category: 'Material',
                                  unit: 'sq.ft',
                                  quantity: area,
                                  unitRate: 1150,
                                },
                                {
                                  id: makeLineItemId(),
                                  title: 'Skilled Masonry & Labour',
                                  category: 'Labour',
                                  unit: 'sq.ft',
                                  quantity: area,
                                  unitRate: 520,
                                },
                              ]);
                            }}
                            className="rounded-md bg-[#B85C38] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#944628]"
                          >
                            Create Quotation
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEnquiry(enq.id)}
                            className="rounded-md border border-[#E4DFD8] bg-white p-1.5 text-[#6A645B] hover:border-red-300 hover:text-red-700"
                            title="Delete enquiry"
                            aria-label="Delete enquiry"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <h3 className="mt-2 font-display text-xl text-[#1C1B19]">{enq.selectedServiceTitle}</h3>

                      <div className="mt-3 grid gap-3 rounded-lg border border-[#E4DFD8]/80 bg-white/80 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Customer</div>
                          <div className="mt-0.5 font-medium text-[#1C1B19]">{enq.customerDetails.name}</div>
                          <div className="font-mono text-[#5A544C]">{enq.customerDetails.phone}</div>
                          <div className="truncate text-[#6A645B]">{enq.customerDetails.email}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Property</div>
                          <div className="mt-0.5 font-medium text-[#1C1B19]">
                            {enq.propertyDetails.propertyType} · {enq.propertyDetails.buildingCondition}
                          </div>
                          <div className="text-[#5A544C]">{enq.propertyDetails.location}</div>
                          <div className="text-[#6A645B]">
                            Plot {enq.propertyDetails.plotAreaSqFt} sq.ft · Built-up {enq.propertyDetails.builtUpAreaSqFt} sq.ft ·{' '}
                            {enq.propertyDetails.floors} floor(s)
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Preferences</div>
                          <div className="mt-0.5 font-medium text-[#1C1B19]">Material: {enq.requirements.materialPreference}</div>
                          <div className="text-[#5A544C]">Timeline: {enq.requirements.timeline}</div>
                          <div className="text-[#5A544C]">Budget: {enq.requirements.budgetRange}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Site Address</div>
                          <div className="mt-0.5 text-[#4A453E]">
                            {enq.customerDetails.siteAddress || enq.propertyDetails.location || '—'}
                          </div>
                          {enq.propertyDetails.siteCoordinates && (
                            <div className="mt-1 font-mono text-[11px] text-[#6A645B]">
                              {enq.propertyDetails.siteCoordinates.lat.toFixed(5)},{' '}
                              {enq.propertyDetails.siteCoordinates.lng.toFixed(5)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                        <div>
                          <span className="font-semibold text-[#1C1B19]">Work Description: </span>
                          <span className="text-[#4A453E]">{enq.requirements.workDescription}</span>
                        </div>
                        {enq.requirements.additionalRequirements && (
                          <div>
                            <span className="font-semibold text-[#1C1B19]">Additional Requirements: </span>
                            <span className="text-[#4A453E]">{enq.requirements.additionalRequirements}</span>
                          </div>
                        )}
                      </div>

                      {(linkedQtn || linkedBkg) && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E4DFD8] bg-white/90 px-3 py-2 text-xs">
                          <div className="flex flex-wrap items-center gap-3">
                            {linkedQtn && (
                              <span>
                                Quotation: <span className="font-mono font-medium text-[#B85C38]">{linkedQtn.quotationNumber}</span> ·{' '}
                                <span className="font-mono font-semibold">{formatInr(linkedQtn.totalAmount)}</span> ({linkedQtn.status})
                              </span>
                            )}
                            {linkedBkg && (
                              <span>
                                Booking: <span className="font-mono font-medium text-[#1C1B19]">{linkedBkg.bookingNumber}</span> · Paid{' '}
                                <span className="font-mono font-semibold">{formatInr(linkedBkg.paidAmount)}</span> /{' '}
                                {formatInr(linkedBkg.totalAmount)}
                              </span>
                            )}
                          </div>
                          {linkedBkg && (
                            <button
                              type="button"
                              onClick={() => setTab('bookings')}
                              className="font-medium text-[#B85C38] hover:underline"
                            >
                              Open in Bookings
                            </button>
                          )}
                        </div>
                      )}

                      {enq.documents && enq.documents.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {enq.documents.map((doc) => (
                            <a
                              key={doc.id}
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#E4DFD8] bg-[#FAF8F5] px-2.5 py-1 text-xs text-[#1C1B19] hover:border-[#B85C38]"
                            >
                              <ExternalLink className="h-3 w-3 text-[#B85C38]" />
                              {doc.originalName}
                            </a>
                          ))}
                        </div>
                      )}
                      <div className="mt-3 border-t border-[#ECE8E1] pt-3">
                        <button
                          type="button"
                          onClick={() => setOpenMapId(openMapId === enq.id ? null : enq.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1B19] hover:text-[#B85C38]"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#B85C38]" />
                          {openMapId === enq.id ? 'Hide Site Map' : 'View Site Location on Google Maps'}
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
                  );
                })
              )}
              {enqHasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={enqLoadingMore}
                    onClick={handleLoadMoreEnquiries}
                    className="rounded-md border border-[#D4CEC4] bg-white px-5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
                  >
                    {enqLoadingMore ? 'Loading more enquiries...' : 'Load More Enquiries'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB: QUOTATIONS */}
          {tab === 'quotations' && (
            <div className="mt-6 space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E4DFD8] bg-white px-4 py-2.5 text-xs text-[#5A544C]">
                <span className="font-medium text-[#1C1B19]">Status Colors:</span>
                <span className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Booking Done · Payment Pending
                </span>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Payment Done
                </span>
              </div>
              <div className="rounded-xl border border-[#E4DFD8] bg-white p-6">
                {filteredQuotations.length === 0 ? (
                  <p className="text-sm text-[#5A544C]">
                    {q ? 'No quotations match your search.' : 'No quotations prepared yet. Open an enquiry to create one.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4DFD8] text-[#6A645B]">
                        <tr>
                          <th className="py-2.5 pr-3">Number</th>
                          <th className="py-2.5 pr-3">Customer</th>
                          <th className="py-2.5 pr-3">Service</th>
                          <th className="py-2.5 pr-3">Status</th>
                          <th className="py-2.5 pr-3 text-right">Total (INR)</th>
                          <th className="py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECE8E1]">
                        {filteredQuotations.map((item) => {
                          const linkedBkg = bookingByQuotationId.get(item.id);
                          const paidDone = isBookingFullyPaid(linkedBkg);
                          const bookedPending = !paidDone && (item.status === 'Accepted' || Boolean(linkedBkg));
                          const rowTone = paidDone
                            ? 'bg-emerald-50/60'
                            : bookedPending
                              ? 'bg-amber-50/70'
                              : '';
                          return (
                            <tr key={item.id} className={rowTone}>
                              <td className="py-3 pr-3 font-mono text-[#B85C38]">
                                <div>{item.quotationNumber} v{item.version}</div>
                                {item.enquiryNumber && (
                                  <div className="text-[10px] text-[#6A645B]">{item.enquiryNumber}</div>
                                )}
                              </td>
                              <td className="py-3 pr-3">
                                <div className="font-medium text-[#1C1B19]">{item.customerName}</div>
                                <div className="font-mono text-[11px] text-[#6A645B]">{item.customerPhone}</div>
                                <div className="text-[11px] text-[#6A645B]">{item.customerEmail}</div>
                              </td>
                              <td className="py-3 pr-3 text-[#5A544C]">
                                <div>{item.serviceTitle}</div>
                                <div className="text-[11px] text-[#6A645B]">{item.projectDurationWeeks} wks · Valid {item.validityDate}</div>
                              </td>
                              <td className="py-3 pr-3">
                                {paidDone ? (
                                  <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Payment Done
                                  </span>
                                ) : bookedPending ? (
                                  <span className="inline-flex items-center rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                    Booking Done · Payment Pending
                                  </span>
                                ) : (
                                  <span className="font-medium text-[#1C1B19]">{item.status}</span>
                                )}
                              </td>
                              <td className="py-3 pr-3 text-right font-mono tabular-nums font-medium text-[#1C1B19]">
                                {formatInr(item.totalAmount)}
                              </td>
                              <td className="py-3 text-right">
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  <a
                                    href={buildQuotationWhatsappUrl(item, linkedBkg)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded bg-[#25D366] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1EBE5D]"
                                  >
                                    <MessageCircle className="h-3 w-3" />
                                    WhatsApp
                                  </a>
                                  {item.status !== 'Accepted' && (
                                    <button
                                      type="button"
                                      onClick={() => handleConvertQuotationToBooking(item)}
                                      className="rounded bg-amber-500 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-600"
                                    >
                                      Confirm Booking
                                    </button>
                                  )}
                                  {linkedBkg && !paidDone && (
                                    <button
                                      type="button"
                                      onClick={() => handleMarkFullPayment(linkedBkg)}
                                      className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                                    >
                                      Mark Payment Done
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {qtnHasMore && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      disabled={qtnLoadingMore}
                      onClick={handleLoadMoreQuotations}
                      className="rounded-md border border-[#D4CEC4] bg-white px-5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
                    >
                      {qtnLoadingMore ? 'Loading more quotations...' : 'Load More Quotations'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: BOOKINGS */}
          {tab === 'bookings' && (
            <div className="mt-6 space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E4DFD8] bg-white px-4 py-2.5 text-xs text-[#5A544C]">
                <span className="font-medium text-[#1C1B19]">Status Colors:</span>
                <span className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Booking Done · Payment Pending
                </span>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-300 bg-emerald-100 px-2 py-0.5 font-medium text-emerald-900">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Payment Done
                </span>
              </div>
              {filteredBookings.length === 0 ? (
                <div className="rounded-xl border border-[#E4DFD8] bg-white p-10 text-center text-sm text-[#5A544C]">
                  {q ? 'No bookings match your search.' : 'No confirmed bookings yet.'}
                </div>
              ) : (
                filteredBookings.map((b) => {
                  const paidDone = isBookingFullyPaid(b);
                  const balanceDue = Math.max(0, b.totalAmount - b.paidAmount);
                  const cardTone = paidDone
                    ? 'border-emerald-300 border-l-4 border-l-emerald-600 bg-emerald-50/40'
                    : 'border-amber-300 border-l-4 border-l-amber-500 bg-amber-50/50';
                  return (
                    <div key={b.id} className={`rounded-xl border p-6 ${cardTone}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#B85C38]">{b.bookingNumber}</span>
                          <span className="text-xs text-[#6A645B]">{b.projectStatus}</span>
                          {paidDone ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Payment Done
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                              Booking Done · Payment Pending
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={buildBookingWhatsappUrl(b)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md bg-[#25D366] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1EBE5D]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp Customer
                          </a>
                          {!paidDone && (
                            <button
                              type="button"
                              onClick={() => handleMarkFullPayment(b)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Full Payment Done
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setProgressBooking(b)}
                            className="rounded-md bg-[#1C1B19] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#B85C38]"
                          >
                            Post Progress Update
                          </button>
                        </div>
                      </div>
                      <h3 className="mt-2 font-display text-xl text-[#1C1B19]">
                        {b.serviceTitle} — {b.customerName}
                      </h3>

                      <div className="mt-3 grid gap-3 rounded-lg border border-[#E4DFD8]/80 bg-white/80 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Contact</div>
                          <div className="mt-0.5 font-mono text-[#1C1B19]">{b.customerPhone || '—'}</div>
                          <div className="truncate text-[#6A645B]">{b.customerEmail || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Site Address</div>
                          <div className="mt-0.5 text-[#4A453E]">{b.projectAddress || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Reference</div>
                          <div className="mt-0.5 font-mono text-[#1C1B19]">{b.quotationNumber || '—'}</div>
                          <div className="text-[#6A645B]">Manager: {b.projectManager}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#8D867B]">Payment Summary</div>
                          <div className="mt-0.5 font-mono font-semibold tabular-nums text-[#1C1B19]">
                            {formatInr(b.paidAmount)} / {formatInr(b.totalAmount)}
                          </div>
                          <div className={`font-medium tabular-nums ${paidDone ? 'text-emerald-700' : 'text-amber-800'}`}>
                            {paidDone ? 'Fully Settled' : `Balance Due: ${formatInr(balanceDue)}`}
                          </div>
                        </div>
                      </div>

                      {b.paymentSchedule && b.paymentSchedule.length > 0 && (
                        <div className="mt-4 grid gap-2 border-t border-[#ECE8E1] pt-3 sm:grid-cols-2 lg:grid-cols-3">
                          {b.paymentSchedule.map((ms) => (
                            <div
                              key={ms.id}
                              className={`flex items-center justify-between rounded border px-3 py-2 text-xs ${
                                ms.status === 'Paid'
                                  ? 'border-emerald-300 bg-emerald-50/70'
                                  : 'border-amber-200 bg-amber-50/60'
                              }`}
                            >
                              <div>
                                <div className="font-medium text-[#1C1B19]">{ms.stage}</div>
                                <div className="font-mono text-[#6A645B]">{formatInr(ms.amount)}</div>
                              </div>
                              {ms.status === 'Paid' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Paid
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleRecordPayment(b, ms.id)}
                                  className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-600"
                                >
                                  Mark Paid
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="mt-3 border-t border-[#ECE8E1] pt-3">
                        <button
                          type="button"
                          onClick={() => setOpenMapId(openMapId === b.id ? null : b.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1B19] hover:text-[#B85C38]"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#B85C38]" />
                          {openMapId === b.id ? 'Hide Site Map' : 'Track / Update Site Pin on Google Maps'}
                        </button>
                        {openMapId === b.id && (
                          <div className="mt-3">
                            <SiteLocationMap
                              value={b.siteCoordinates || DEFAULT_CHENNAI_COORDS}
                              editable
                              label={`${b.bookingNumber} · Site Coordinates`}
                              heightClass="h-[260px]"
                              onChange={async (coords) => {
                                await updateBookingInFirestore(b.id, { siteCoordinates: coords }, actorEmail);
                                await Promise.all([refreshBookings(), refreshAuditLogs()]);
                                setNotice({ type: 'ok', text: `Updated site coordinates for ${b.bookingNumber}.` });
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {bkgHasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={bkgLoadingMore}
                    onClick={handleLoadMoreBookings}
                    className="rounded-md border border-[#D4CEC4] bg-white px-5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
                  >
                    {bkgLoadingMore ? 'Loading more bookings...' : 'Load More Bookings'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB: PAYMENTS */}
          {tab === 'payments' && (
            <div className="mt-6 rounded-xl border border-[#E4DFD8] bg-white p-6">
              {filteredPayments.length === 0 ? (
                <p className="text-sm text-[#5A544C]">
                  {q ? 'No payments match your search.' : 'No payment records yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E4DFD8] text-[#6A645B]">
                      <tr>
                        <th className="py-2.5">Payment Ref</th>
                        <th className="py-2.5">Customer</th>
                        <th className="py-2.5">Booking</th>
                        <th className="py-2.5">Stage</th>
                        <th className="py-2.5">Mode</th>
                        <th className="py-2.5">Status</th>
                        <th className="py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE8E1]">
                      {filteredPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 font-mono">{p.paymentReference}</td>
                          <td className="py-3">{p.customerName}</td>
                          <td className="py-3 font-mono">{p.bookingNumber}</td>
                          <td className="py-3">{p.milestoneStage}</td>
                          <td className="py-3">{p.mode}</td>
                          <td className="py-3 capitalize font-medium">{p.status}</td>
                          <td className="py-3 text-right font-mono tabular-nums">{formatInr(p.amountInr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {payHasMore && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    disabled={payLoadingMore}
                    onClick={handleLoadMorePayments}
                    className="rounded-md border border-[#D4CEC4] bg-white px-5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
                  >
                    {payLoadingMore ? 'Loading more payments...' : 'Load More Payments'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB: CUSTOMERS */}
          {tab === 'customers' && (
            <div className="mt-6 rounded-xl border border-[#E4DFD8] bg-white p-6">
              {filteredCustomers.length === 0 ? (
                <p className="text-sm text-[#5A544C]">
                  {q ? 'No customers match your search.' : 'No customer accounts registered yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E4DFD8] text-[#6A645B]">
                      <tr>
                        <th className="py-2.5">Name</th>
                        <th className="py-2.5">Email</th>
                        <th className="py-2.5">Mobile</th>
                        <th className="py-2.5">Joined</th>
                        <th className="py-2.5 text-right">Enquiries</th>
                        <th className="py-2.5 text-right">Bookings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE8E1]">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3 font-medium text-[#1C1B19]">{c.name}</td>
                          <td className="py-3 text-[#5A544C]">{c.email}</td>
                          <td className="py-3 font-mono text-[#5A544C]">{c.phone}</td>
                          <td className="py-3 text-[#6A645B]">{formatDate(c.createdAt)}</td>
                          <td className="py-3 text-right font-mono tabular-nums">{c.enquiryCount}</td>
                          <td className="py-3 text-right font-mono tabular-nums">{c.bookingCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB: CATALOG */}
          {tab === 'catalog' && (
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-[#E4DFD8] bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl text-[#1C1B19]">Services ({services.length})</h2>
                  <button
                    type="button"
                    onClick={handleInitializeCloudCatalog}
                    className="rounded-md border border-[#D4CEC4] px-3 py-1.5 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] hover:text-[#B85C38]"
                  >
                    Sync Default Catalog to Cloud
                  </button>
                </div>
                <div className="mt-4 divide-y divide-[#ECE8E1]">
                  {services.map((srv) => (
                    <div key={srv.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <div className="font-medium text-[#1C1B19]">{srv.title}</div>
                        <div className="text-xs text-[#6A645B]">{srv.category}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleService(srv)}
                        className={`rounded border px-3 py-1 text-xs font-medium ${
                          srv.active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-[#D4CEC4] text-[#6A645B]'
                        }`}
                      >
                        {srv.active ? 'Active' : 'Inactive'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <form onSubmit={handleAddProject} className="space-y-3 rounded-xl border border-[#E4DFD8] bg-white p-6">
                  <h2 className="font-display text-xl text-[#1C1B19]">Add Portfolio Project</h2>
                  <input
                    required
                    placeholder="Project Title"
                    value={newProject.title}
                    onChange={(e) => setNewProject({ ...newProject, title: e.target.value })}
                    className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={newProject.category}
                      onChange={(e) => setNewProject({ ...newProject, category: e.target.value as Project['category'] })}
                      className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                    >
                      <option>Residential</option>
                      <option>Commercial</option>
                      <option>Renovation</option>
                      <option>Interior</option>
                    </select>
                    <select
                      value={newProject.status}
                      onChange={(e) => setNewProject({ ...newProject, status: e.target.value as Project['status'] })}
                      className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                    >
                      <option>Completed</option>
                      <option>Ongoing</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      placeholder="Locality"
                      value={newProject.location}
                      onChange={(e) => setNewProject({ ...newProject, location: e.target.value })}
                      className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      required
                      placeholder="Area sq.ft"
                      value={newProject.areaSqFt}
                      onChange={(e) => setNewProject({ ...newProject, areaSqFt: Number(e.target.value) })}
                      className="rounded-md border border-[#D4CEC4] px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <textarea
                    required
                    rows={2}
                    placeholder="Brief summary"
                    value={newProject.summary}
                    onChange={(e) => setNewProject({ ...newProject, summary: e.target.value })}
                    className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                  />
                  <button type="submit" className="rounded-md bg-[#1C1B19] px-5 py-2 text-xs font-medium text-white hover:bg-[#B85C38]">
                    Add Project
                  </button>
                </form>

                <div className="rounded-xl border border-[#E4DFD8] bg-white p-6">
                  <h2 className="font-display text-lg text-[#1C1B19]">Existing Projects ({projects.length})</h2>
                  <ul className="mt-3 divide-y divide-[#ECE8E1] text-sm">
                    {projects.map((p) => (
                      <li key={p.id} className="flex justify-between py-2">
                        <span>{p.title}</span>
                        <span className="text-xs text-[#6A645B]">
                          {p.status} · {p.location}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB: CMS */}
          {tab === 'cms' && (
            <form onSubmit={handleSaveCms} className="mt-6 max-w-2xl space-y-4 rounded-xl border border-[#E4DFD8] bg-white p-6">
              <h2 className="font-display text-xl text-[#1C1B19]">Company &amp; Homepage Content</h2>
              <input
                value={cmsForm.companyName}
                onChange={(e) => setCmsForm({ ...cmsForm, companyName: e.target.value })}
                placeholder="Company Name"
                className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
              />
              <input
                value={cmsForm.heroHeadline}
                onChange={(e) => setCmsForm({ ...cmsForm, heroHeadline: e.target.value })}
                placeholder="Hero Headline"
                className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={cmsForm.phone}
                  onChange={(e) => setCmsForm({ ...cmsForm, phone: e.target.value })}
                  placeholder="Business Phone"
                  className="rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
                />
                <input
                  value={cmsForm.whatsappNumber}
                  onChange={(e) => setCmsForm({ ...cmsForm, whatsappNumber: e.target.value })}
                  placeholder="WhatsApp Digits (91...)"
                  className="rounded-md border border-[#D4CEC4] px-3 py-2 font-mono text-sm"
                />
              </div>
              <input
                value={cmsForm.email}
                onChange={(e) => setCmsForm({ ...cmsForm, email: e.target.value })}
                placeholder="Business Email"
                className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
              />
              <textarea
                rows={2}
                value={cmsForm.address}
                onChange={(e) => setCmsForm({ ...cmsForm, address: e.target.value })}
                placeholder="Office Address"
                className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
              />
              <input
                value={cmsForm.officeHours}
                onChange={(e) => setCmsForm({ ...cmsForm, officeHours: e.target.value })}
                placeholder="Office Hours"
                className="w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
              />
              <button type="submit" className="rounded-md bg-[#1C1B19] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#B85C38]">
                Save Content
              </button>
            </form>
          )}

          {/* TAB: AUDIT LOGS */}
          {tab === 'audit' && (
            <div className="mt-6 rounded-xl border border-[#E4DFD8] bg-white p-6">
              <h2 className="font-display text-xl text-[#1C1B19]">Admin Audit Log</h2>
              {filteredAuditLogs.length === 0 ? (
                <p className="mt-3 text-sm text-[#5A544C]">
                  {q ? 'No audit events match your search.' : 'No audit events recorded yet.'}
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#ECE8E1] text-xs">
                  {filteredAuditLogs.map((log) => (
                    <div key={log.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
                      <div>
                        <span className="font-mono font-semibold text-[#B85C38]">{log.action}</span>
                        <span className="ml-2 text-[#1C1B19]">{log.details}</span>
                      </div>
                      <span className="text-[#8D867B]">
                        {log.actorEmail} · {formatDate(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {audHasMore && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    disabled={audLoadingMore}
                    onClick={handleLoadMoreAuditLogs}
                    className="rounded-md border border-[#D4CEC4] bg-white px-5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#B85C38] disabled:opacity-50"
                  >
                    {audLoadingMore ? 'Loading more audit events...' : 'Load More Audit Logs'}
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Quotation Builder Modal */}
      {quoteEnquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCreateQuotation} className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-8 shadow-xl">
            <h2 className="font-display text-2xl text-[#1C1B19]">Prepare Quotation for {quoteEnquiry.enquiryNumber}</h2>
            <p className="text-xs text-[#6A645B]">
              {quoteEnquiry.customerDetails.name} · {quoteEnquiry.selectedServiceTitle}
            </p>

            <div className="mt-5">
              <label className="block text-xs font-medium">Scope of Work</label>
              <textarea
                rows={2}
                value={scopeOfWork}
                onChange={(e) => setScopeOfWork(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D4CEC4] px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">Itemised Line Items</label>
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((prev) => [
                      ...prev,
                      {
                        id: makeLineItemId(),
                        title: '',
                        category: 'Material',
                        unit: 'lot',
                        quantity: 1,
                        unitRate: 10000,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B85C38]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Item
                </button>
              </div>
              <div className="mt-2 space-y-2">
                {lineItems.map((li) => (
                  <div key={li.id} className="grid grid-cols-12 gap-2">
                    <input
                      placeholder="Description"
                      value={li.title}
                      onChange={(e) =>
                        setLineItems((arr) => arr.map((x) => (x.id === li.id ? { ...x, title: e.target.value } : x)))
                      }
                      className="col-span-5 rounded border border-[#D4CEC4] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Unit"
                      value={li.unit}
                      onChange={(e) =>
                        setLineItems((arr) => arr.map((x) => (x.id === li.id ? { ...x, unit: e.target.value } : x)))
                      }
                      className="col-span-2 rounded border border-[#D4CEC4] px-2 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      value={li.quantity}
                      onChange={(e) =>
                        setLineItems((arr) =>
                          arr.map((x) => (x.id === li.id ? { ...x, quantity: Number(e.target.value) } : x))
                        )
                      }
                      className="col-span-2 rounded border border-[#D4CEC4] px-2 py-1.5 font-mono text-xs"
                    />
                    <input
                      type="number"
                      value={li.unitRate}
                      onChange={(e) =>
                        setLineItems((arr) =>
                          arr.map((x) => (x.id === li.id ? { ...x, unitRate: Number(e.target.value) } : x))
                        )
                      }
                      className="col-span-2 rounded border border-[#D4CEC4] px-2 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setLineItems((arr) => arr.filter((x) => x.id !== li.id))}
                      className="col-span-1 flex items-center justify-center text-[#6A645B] hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-4">
              <div>
                <label className="text-xs">Design Charges</label>
                <input
                  type="number"
                  value={designCharges}
                  onChange={(e) => setDesignCharges(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#D4CEC4] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-xs">Discount (INR)</label>
                <input
                  type="number"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#D4CEC4] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-xs">GST (%)</label>
                <input
                  type="number"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#D4CEC4] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-xs">Duration (Weeks)</label>
                <input
                  type="number"
                  value={projectDurationWeeks}
                  onChange={(e) => setProjectDurationWeeks(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#D4CEC4] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs">Terms &amp; Conditions</label>
              <textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="mt-1 w-full rounded border border-[#D4CEC4] px-3 py-1.5 text-xs"
              />
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[#E4DFD8] pt-4">
              <div className="font-mono text-lg font-medium tabular-nums text-[#1C1B19]">Total: {formatInr(draftTotal)}</div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setQuoteEnquiry(null)} className="rounded-md border border-[#D4CEC4] px-4 py-2 text-xs">
                  Cancel
                </button>
                <button type="submit" className="rounded-md bg-[#B85C38] px-5 py-2 text-xs font-medium text-white hover:bg-[#944628]">
                  Send Quotation
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Progress Update Modal */}
      {progressBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handlePostProgress} className="w-full max-w-md space-y-4 rounded-xl bg-white p-6 shadow-xl">
            <h2 className="font-display text-xl text-[#1C1B19]">Post Update · {progressBooking.bookingNumber}</h2>
            <input
              required
              placeholder="Update Title"
              value={progressForm.title}
              onChange={(e) => setProgressForm({ ...progressForm, title: e.target.value })}
              className="w-full rounded border border-[#D4CEC4] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Stage"
                value={progressForm.stage}
                onChange={(e) => setProgressForm({ ...progressForm, stage: e.target.value })}
                className="rounded border border-[#D4CEC4] px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={0}
                max={100}
                value={progressForm.completionPercent}
                onChange={(e) => setProgressForm({ ...progressForm, completionPercent: Number(e.target.value) })}
                className="rounded border border-[#D4CEC4] px-3 py-2 font-mono text-sm"
              />
            </div>
            <textarea
              required
              rows={3}
              placeholder="Details for customer"
              value={progressForm.description}
              onChange={(e) => setProgressForm({ ...progressForm, description: e.target.value })}
              className="w-full rounded border border-[#D4CEC4] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setProgressBooking(null)} className="rounded-md border border-[#D4CEC4] px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="submit" className="rounded-md bg-[#1C1B19] px-5 py-2 text-xs font-medium text-white hover:bg-[#B85C38]">
                Publish Update
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
