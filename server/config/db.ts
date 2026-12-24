import mongoose from 'mongoose';
import { env } from './env';

let mongoConnected = false;

export async function connectDatabase(): Promise<{ mode: 'mongodb' | 'local'; connected: boolean }> {
  if (!env.hasMongo) {
    if (env.isProduction) {
      throw new Error('MONGODB_URI is required in production mode.');
    }
    console.log('[DB] MONGODB_URI not configured. Running with local JSON store (server/data/store.json) for preview.');
    return { mode: 'local', connected: true };
  }

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
    });
    mongoConnected = true;
    console.log('[DB] Connected to MongoDB.');
    return { mode: 'mongodb', connected: true };
  } catch (err) {
    mongoConnected = false;
    if (env.isProduction) {
      throw new Error(`MongoDB connection failed in production: ${(err as Error).message}`);
    }
    console.error('[DB] MongoDB connection failed in dev mode, falling back to local store:', (err as Error).message);
    return { mode: 'local', connected: true };
  }
}

export function isMongoConnected(): boolean {
  return mongoConnected && mongoose.connection.readyState === 1;
}
