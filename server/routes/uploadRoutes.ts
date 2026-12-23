import fs from 'fs';
import path from 'path';
import { Router, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth, requireRole } from '../middleware/auth';

const UPLOAD_DIR = path.resolve(process.cwd(), 'server', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many file uploads. Please wait a few minutes and try again.' },
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.bin';
    cb(null, `${uuidv4()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MIME.has(file.mimetype) && ALLOWED_EXT.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP, and PDF files up to 5 MB are permitted.'));
    }
  },
});

const router = Router();

// Public file upload so visitors can attach photos/floor plans during booking without signing in
router.post('/', uploadLimiter, (req: Request, res: Response) => {
  upload.array('files', 5)(req, res, (err: unknown) => {
    if (err) {
      res.status(400).json({ error: (err as Error).message || 'Upload rejected.' });
      return;
    }
    const files = (req.files as Express.Multer.File[]) || [];
    const uploaded = files.map((file) => ({
      id: `doc-${uuidv4().slice(0, 8)}`,
      originalName: file.originalname.replace(/[^\w.\-\s]/g, '').slice(0, 120),
      storedName: file.filename,
      mimeType: file.mimetype,
      size: file.size,
      url: `/api/uploads/${encodeURIComponent(file.filename)}`,
      uploadedAt: new Date().toISOString(),
    }));
    res.status(201).json({ files: uploaded });
  });
});

// Serve uploaded customer documents strictly to authenticated admin/staff accounts
router.get('/:filename', requireAuth, requireRole('admin', 'staff'), (req: Request, res: Response) => {
  const filename = path.basename(String(req.params.filename || ''));
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

export default router;
