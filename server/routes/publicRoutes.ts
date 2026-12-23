import { Router, Request, Response } from 'express';
import { generateId, getStore, persistStore, pushNotification } from '../data/repository';
import { contactSchema } from '../validators/schemas';

const router = Router();

router.get('/content', (_req: Request, res: Response) => {
  const store = getStore();
  res.json({ content: store.siteContent });
});

router.get('/services', (req: Request, res: Response) => {
  const store = getStore();
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const includeInactive = req.query.all === 'true';

  let list = store.services.filter((s) => includeInactive || s.active);
  if (category && category !== 'All') {
    list = list.filter((s) => s.category === category);
  }
  if (search) {
    list = list.filter(
      (s) =>
        s.title.toLowerCase().includes(search) ||
        s.shortDescription.toLowerCase().includes(search) ||
        s.category.toLowerCase().includes(search)
    );
  }
  list.sort((a, b) => a.displayOrder - b.displayOrder);
  res.json({ services: list });
});

router.get('/services/:slug', (req: Request, res: Response) => {
  const store = getStore();
  const service = store.services.find((s) => s.slug === req.params.slug || s.id === req.params.slug);
  if (!service) {
    res.status(404).json({ error: 'Service not found.' });
    return;
  }
  res.json({ service });
});

router.get('/projects', (req: Request, res: Response) => {
  const store = getStore();
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));

  let list = [...store.projects];
  if (category && category !== 'All') {
    list = list.filter((p) => p.category === category);
  }
  if (status && status !== 'All') {
    list = list.filter((p) => p.status === status);
  }
  if (search) {
    list = list.filter(
      (p) =>
        p.title.toLowerCase().includes(search) ||
        p.location.toLowerCase().includes(search) ||
        p.summary.toLowerCase().includes(search)
    );
  }

  const total = list.length;
  const start = (page - 1) * limit;
  const paginated = list.slice(start, start + limit);

  res.json({
    projects: paginated,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

router.get('/projects/:slug', (req: Request, res: Response) => {
  const store = getStore();
  const project = store.projects.find((p) => p.slug === req.params.slug || p.id === req.params.slug);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ project });
});

router.get('/reviews', (_req: Request, res: Response) => {
  const store = getStore();
  res.json({ reviews: store.reviews });
});

router.post('/contact', (req: Request, res: Response) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all fields.' });
    return;
  }
  const store = getStore();
  const message = {
    id: generateId('msg'),
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };
  store.contactMessages.unshift(message);
  persistStore();

  pushNotification({
    userId: 'admin',
    title: 'New Contact Message',
    message: `${message.name} sent an enquiry regarding "${message.subject}".`,
    type: 'enquiry',
    link: '/admin',
  });

  res.status(201).json({ message: 'Thank you. Our team will respond within one business day.', id: message.id });
});

export default router;
