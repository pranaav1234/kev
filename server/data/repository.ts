import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { createInitialSeedStore } from './seedData';
import { AuditLogRecord, DatabaseStore, NotificationRecord, UserRole } from '../types';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

let memoryStore: DatabaseStore | null = null;

function ensureStoreLoaded(): DatabaseStore {
  if (memoryStore) return memoryStore;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseStore;
      // Ensure required keys exist after schema evolution
      if (parsed && Array.isArray(parsed.services) && Array.isArray(parsed.users) && parsed.siteContent) {
        memoryStore = parsed;
        return memoryStore;
      }
    } catch {
      console.warn('[Store] Corrupted store.json detected; re-initializing from seed.');
    }
  }
  memoryStore = createInitialSeedStore();
  persistStore();
  return memoryStore;
}

export function persistStore(): void {
  if (!memoryStore) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(memoryStore, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function getStore(): DatabaseStore {
  return ensureStoreLoaded();
}

export function resetStoreToSeed(): DatabaseStore {
  memoryStore = createInitialSeedStore();
  persistStore();
  return memoryStore;
}

export function generateId(prefix = 'id'): string {
  return `${prefix}-${uuidv4().slice(0, 8)}`;
}

export function nextBusinessNumber(
  kind: 'enquiry' | 'quotation' | 'booking' | 'payment' | 'invoice'
): string {
  const store = getStore();
  store.meta.counters[kind] += 1;
  const seq = String(store.meta.counters[kind]).padStart(4, '0');
  const year = new Date().getFullYear();
  const prefixes = {
    enquiry: 'KB-ENQ',
    quotation: 'KB-QTN',
    booking: 'KB-BKG',
    payment: 'KB-PAY',
    invoice: 'KB-INV',
  };
  persistStore();
  return `${prefixes[kind]}-${year}-${seq}`;
}

export function pushNotification(input: {
  userId: string;
  title: string;
  message: string;
  type: NotificationRecord['type'];
  link?: string;
}): NotificationRecord {
  const store = getStore();
  const record: NotificationRecord = {
    id: generateId('ntf'),
    userId: input.userId,
    title: input.title,
    message: input.message,
    type: input.type,
    read: false,
    link: input.link,
    createdAt: new Date().toISOString(),
  };
  store.notifications.unshift(record);
  if (store.notifications.length > 500) {
    store.notifications = store.notifications.slice(0, 500);
  }
  persistStore();
  return record;
}

export function pushAuditLog(input: {
  actorId: string;
  actorEmail: string;
  actorRole: UserRole | 'guest';
  action: string;
  entityType: string;
  entityId: string;
  details: string;
}): AuditLogRecord {
  const store = getStore();
  const log: AuditLogRecord = {
    id: generateId('aud'),
    actorId: input.actorId,
    actorEmail: input.actorEmail,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    details: input.details,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(log);
  if (store.auditLogs.length > 1000) {
    store.auditLogs = store.auditLogs.slice(0, 1000);
  }
  persistStore();
  return log;
}
