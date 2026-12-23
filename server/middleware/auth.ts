import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { getStore } from '../data/repository';
import { UserRecord, UserRole } from '../types';

export interface AuthPayload {
  sub: string;
  email: string;
  role: UserRole;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: UserRecord;
  auth?: AuthPayload;
}

export function signAccessToken(user: UserRecord): string {
  const payload: AuthPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
  };
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '2h' });
}

export function hashSecretValue(value: string): string {
  return crypto.createHmac('sha256', env.otpPepper).update(value).digest('hex');
}

export function sanitizeUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    addresses: user.addresses,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.kb_session;
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export function verifyCookieCsrf(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    next();
    return;
  }
  // Bearer-token requests are not susceptible to cookie CSRF
  if (req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }
  if (!req.cookies?.kb_session) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  const xRequestedWith = req.headers['x-requested-with'];

  if (xRequestedWith) {
    next();
    return;
  }
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through to rejection
    }
  }
  res.status(403).json({ error: 'CSRF validation failed for cookie-authenticated request.' });
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthPayload;
    const store = getStore();
    const user = store.users.find((u) => u.id === decoded.sub);
    if (user) {
      req.user = user;
      req.auth = decoded;
    }
  } catch {
    // Ignore invalid optional token
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthPayload;
    const store = getStore();
    const user = store.users.find((u) => u.id === decoded.sub);
    if (!user) {
      res.status(401).json({ error: 'Session no longer valid. Please sign in again.' });
      return;
    }
    req.user = user;
    req.auth = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
      return;
    }
    next();
  };
}

// Strip Mongo/NoSQL operator keys ($, .) recursively from untrusted objects
export function sanitizeNoSql(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map(sanitizeNoSql);
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = sanitizeNoSql(value);
    }
    return clean;
  }
  return input;
}

export function noSqlSanitizerMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeNoSql(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeNoSql(req.query) as Request['query'];
  }
  next();
}
