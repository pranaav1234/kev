import { Router, Response } from 'express';
import { generateId, getStore, persistStore, pushAuditLog } from '../data/repository';
import { AuthenticatedRequest, requireAuth, requireRole, sanitizeUser } from '../middleware/auth';
import { ProjectRecord, ServiceRecord } from '../types';

const router = Router();

// Notifications accessible to signed-in users (filtered by role/userId)
router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const user = req.user!;
  const items = store.notifications.filter((n) =>
    user.role === 'admin' || user.role === 'staff' ? n.userId === 'admin' || n.userId === user.id : n.userId === user.id
  );
  res.json({ notifications: items.slice(0, 50) });
});

router.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const notif = store.notifications.find((n) => n.id === req.params.id);
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  const canRead =
    notif.userId === req.user!.id ||
    (notif.userId === 'admin' && (req.user!.role === 'admin' || req.user!.role === 'staff'));
  if (!canRead) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  notif.read = true;
  persistStore();
  res.json({ notification: notif });
});

// All routes below require admin role
router.use(requireAuth, requireRole('admin', 'staff'));

router.get('/analytics', (_req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const customers = store.users.filter((u) => u.role === 'customer');
  const verifiedCollections = store.payments
    .filter((p) => p.status === 'captured')
    .reduce((sum, p) => sum + p.amountInr, 0);
  const pendingPayments = store.bookings.reduce(
    (sum, b) => sum + Math.max(0, b.totalAmount - b.paidAmount),
    0
  );

  res.json({
    analytics: {
      totalCustomers: customers.length,
      totalEnquiries: store.enquiries.length,
      newEnquiries: store.enquiries.filter((e) => e.status === 'Enquiry Submitted').length,
      pendingQuotations: store.quotations.filter(
        (q) => q.status === 'Sent' || q.status === 'Draft' || q.status === 'Modification Requested'
      ).length,
      acceptedQuotations: store.quotations.filter((q) => q.status === 'Accepted').length,
      confirmedBookings: store.bookings.length,
      completedProjects: store.projects.filter((p) => p.status === 'Completed').length +
        store.bookings.filter((b) => b.projectStatus === 'Completed').length,
      verifiedCollections,
      pendingPayments,
    },
  });
});

router.get('/customers', (_req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const customers = store.users
    .filter((u) => u.role === 'customer')
    .map((u) => ({
      ...sanitizeUser(u),
      enquiryCount: store.enquiries.filter(
        (e) => e.customerId === u.id || e.customerDetails.email.toLowerCase() === u.email.toLowerCase()
      ).length,
      bookingCount: store.bookings.filter((b) => b.customerId === u.id).length,
    }));
  res.json({ customers });
});

router.get('/contact-messages', (_req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  res.json({ messages: store.contactMessages });
});

router.get('/audit-logs', requireRole('admin'), (_req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  res.json({ logs: store.auditLogs.slice(0, 100) });
});

// Services CRUD
router.post('/services', (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as Partial<ServiceRecord>;
  if (!body.title || !body.category || !body.shortDescription) {
    res.status(400).json({ error: 'Title, category, and short description are required.' });
    return;
  }
  const store = getStore();
  const slug = body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const now = new Date().toISOString();
  const service: ServiceRecord = {
    id: generateId('srv'),
    title: body.title.trim(),
    slug: `${slug}-${generateId('s').slice(-4)}`,
    category: body.category,
    shortDescription: body.shortDescription.trim(),
    description: body.description?.trim() || body.shortDescription.trim(),
    features: Array.isArray(body.features) ? body.features.filter(Boolean) : [],
    processSteps: Array.isArray(body.processSteps) ? body.processSteps.filter(Boolean) : [],
    image: body.image || '/src/assets/images/service_renovation_living_1798033748673.jpg',
    active: body.active ?? true,
    featured: body.featured ?? false,
    displayOrder: store.services.length + 1,
    createdAt: now,
    updatedAt: now,
  };
  store.services.push(service);
  persistStore();
  pushAuditLog({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'SERVICE_CREATED',
    entityType: 'Service',
    entityId: service.id,
    details: service.title,
  });
  res.status(201).json({ service });
});

router.put('/services/:id', (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const service = store.services.find((s) => s.id === req.params.id);
  if (!service) {
    res.status(404).json({ error: 'Service not found.' });
    return;
  }
  const body = req.body as Partial<ServiceRecord>;
  if (typeof body.title === 'string') service.title = body.title.trim();
  if (typeof body.shortDescription === 'string') service.shortDescription = body.shortDescription.trim();
  if (typeof body.description === 'string') service.description = body.description.trim();
  if (typeof body.active === 'boolean') service.active = body.active;
  if (typeof body.featured === 'boolean') service.featured = body.featured;
  if (Array.isArray(body.features)) service.features = body.features.filter(Boolean);
  service.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ service });
});

// Projects CRUD
router.post('/projects', (req: AuthenticatedRequest, res: Response) => {
  const body = req.body as Partial<ProjectRecord>;
  if (!body.title || !body.category || !body.location || !body.areaSqFt) {
    res.status(400).json({ error: 'Title, category, location, and area are required.' });
    return;
  }
  const store = getStore();
  const slug = body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const now = new Date().toISOString();
  const project: ProjectRecord = {
    id: generateId('prj'),
    title: body.title.trim(),
    slug: `${slug}-${generateId('p').slice(-4)}`,
    category: body.category,
    status: body.status || 'Completed',
    location: body.location.trim(),
    areaSqFt: Number(body.areaSqFt),
    durationMonths: Number(body.durationMonths || 6),
    completionYear: String(body.completionYear || new Date().getFullYear()),
    clientType: body.clientType || 'Private Client',
    summary: body.summary?.trim() || body.title.trim(),
    description: body.description?.trim() || body.summary?.trim() || body.title.trim(),
    scopeHighlights: Array.isArray(body.scopeHighlights) ? body.scopeHighlights.filter(Boolean) : [],
    images:
      Array.isArray(body.images) && body.images.length
        ? body.images
        : ['/src/assets/images/hero_modern_villa_1798033752512.jpg'],
    featured: Boolean(body.featured),
    createdAt: now,
    updatedAt: now,
  };
  store.projects.unshift(project);
  persistStore();
  pushAuditLog({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'PROJECT_CREATED',
    entityType: 'Project',
    entityId: project.id,
    details: project.title,
  });
  res.status(201).json({ project });
});

router.put('/projects/:id', (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const project = store.projects.find((p) => p.id === req.params.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const body = req.body as Partial<ProjectRecord>;
  if (typeof body.title === 'string') project.title = body.title.trim();
  if (body.status === 'Completed' || body.status === 'Ongoing') project.status = body.status;
  if (typeof body.summary === 'string') project.summary = body.summary.trim();
  if (typeof body.featured === 'boolean') project.featured = body.featured;
  project.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ project });
});

// Site Content / CMS management
router.put('/content', requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const store = getStore();
  const body = req.body as Partial<typeof store.siteContent>;
  if (typeof body.companyName === 'string') store.siteContent.companyName = body.companyName.trim();
  if (typeof body.heroHeadline === 'string') store.siteContent.heroHeadline = body.heroHeadline.trim();
  if (typeof body.heroSubheadline === 'string') store.siteContent.heroSubheadline = body.heroSubheadline.trim();
  if (typeof body.phone === 'string') store.siteContent.phone = body.phone.trim();
  if (typeof body.email === 'string') store.siteContent.email = body.email.trim();
  if (typeof body.address === 'string') store.siteContent.address = body.address.trim();
  if (typeof body.officeHours === 'string') store.siteContent.officeHours = body.officeHours.trim();
  if (typeof body.whatsappNumber === 'string') store.siteContent.whatsappNumber = body.whatsappNumber.replace(/\D/g, '');
  if (Array.isArray(body.faqs)) store.siteContent.faqs = body.faqs;
  store.siteContent.updatedAt = new Date().toISOString();
  persistStore();

  pushAuditLog({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'CMS_UPDATED',
    entityType: 'SiteContent',
    entityId: 'primary',
    details: 'Updated company contact details / homepage content.',
  });

  res.json({ content: store.siteContent });
});

export default router;
