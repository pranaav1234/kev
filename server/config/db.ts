import mongoose from 'mongoose';
import { createInitialSeedStore } from '../data/seedData';
import { ProjectModel, ReviewModel, ServiceModel } from '../models/mongooseSchemas';
import { env } from './env';

let mongoConnected = false;

async function seedMongoIfEmpty(): Promise<void> {
  const seed = createInitialSeedStore();
  const [serviceCount, projectCount, reviewCount] = await Promise.all([
    ServiceModel.countDocuments(),
    ProjectModel.countDocuments(),
    ReviewModel.countDocuments(),
  ]);

  if (serviceCount === 0) {
    await ServiceModel.insertMany(
      seed.services.map(({ id: _id, ...rest }) => rest),
      { ordered: false }
    ).catch(() => {});
  }
  if (projectCount === 0) {
    await ProjectModel.insertMany(
      seed.projects.map(({ id: _id, ...rest }) => rest),
      { ordered: false }
    ).catch(() => {});
  }
  if (reviewCount === 0) {
    await ReviewModel.insertMany(
      seed.reviews.map(({ id: _id, ...rest }) => rest),
      { ordered: false }
    ).catch(() => {});
  }
}

export async function connectDatabase(): Promise<{ mode: 'mongodb' | 'local'; connected: boolean }> {
  if (!env.hasMongo) {
    console.log('[DB] MONGODB_URI not configured. Running with durable local JSON store (server/data/store.json).');
    return { mode: 'local', connected: true };
  }

  try {
    await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 5000,
    });
    mongoConnected = true;
    console.log('[DB] Connected to MongoDB Atlas.');
    await seedMongoIfEmpty();
    return { mode: 'mongodb', connected: true };
  } catch (err) {
    console.error('[DB] MongoDB connection failed, falling back to local store:', (err as Error).message);
    mongoConnected = false;
    return { mode: 'local', connected: true };
  }
}

export function isMongoConnected(): boolean {
  return mongoConnected && mongoose.connection.readyState === 1;
}
