import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { isMongoConnected } from '../config/db';
import { AdminClaimLockModel, AppStateModel } from '../models/mongooseSchemas';
import { createInitialSeedStore } from './seedData';
import { AuditLogRecord, DatabaseStore, NotificationRecord, UserRecord, UserRole } from '../types';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const MONGO_STATE_KEY = 'primary';

let memoryStore: DatabaseStore | null = null;
let mongoWriteQueue: Promise<void> = Promise.resolve();

function scheduleMongoPersist(snapshot: DatabaseStore): void {
  const cloned = JSON.parse(JSON.stringify(snapshot)) as DatabaseStore;
  mongoWriteQueue = mongoWriteQueue
    .then(async () => {
      if (!isMongoConnected()) return;
      await AppStateModel.updateOne(
        { key: MONGO_STATE_KEY },
        { $set: { payload: cloned, updatedAt: new Date() } },
        { upsert: true }
      );
    })
    .catch((err) => {
      console.error('[DB] Failed to persist application state to MongoDB:', (err as Error).message);
    });
}

export async function hydrateStoreFromMongo(): Promise<DatabaseStore> {
  if (!isMongoConnected()) {
    return ensureStoreLoaded();
  }
  const existing = (await AppStateModel.findOne({ key: MONGO_STATE_KEY }).lean()) as
    | { payload?: DatabaseStore }
    | null;

  if (
    existing?.payload &&
    Array.isArray(existing.payload.services) &&
    Array.isArray(existing.payload.users) &&
    existing.payload.siteContent
  ) {
    memoryStore = existing.payload;
    console.log('[DB] Hydrated application data from MongoDB.');
    return memoryStore;
  }

  memoryStore = createInitialSeedStore();
  await AppStateModel.updateOne(
    { key: MONGO_STATE_KEY },
    { $set: { payload: memoryStore, updatedAt: new Date() } },
    { upsert: true }
  );
  console.log('[DB] Seeded initial application data into MongoDB.');
  return memoryStore;
}

export async function claimAdminAtomicallyInMongo(admin: UserRecord): Promise<boolean> {
  if (!isMongoConnected()) return true;
  try {
    await AdminClaimLockModel.create({
      _id: 'primary_admin',
      claimedByUserId: admin.id,
      claimedByEmail: admin.email,
      claimedAt: new Date(),
    });
    return true;
  } catch (err) {
    const code = (err as { code?: number }).code;
    if (code === 11000) {
      return false;
    }
    throw err;
  }
}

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
  if (isMongoConnected()) {
    scheduleMongoPersist(memoryStore);
    return;
  }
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
