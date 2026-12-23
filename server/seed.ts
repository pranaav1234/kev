import mongoose from 'mongoose';
import { connectDatabase, isMongoConnected } from './config/db';
import { resetStoreToSeed } from './data/repository';

async function runSeed() {
  await connectDatabase();
  const store = resetStoreToSeed();
  if (isMongoConnected()) {
    console.log('[Seed] Connected to MongoDB Atlas and ensured collections are seeded.');
    await mongoose.disconnect();
  }
  console.log(
    `[Seed] Local store initialized with ${store.services.length} services, ${store.projects.length} projects, ${store.reviews.length} reviews, and ${store.siteContent.faqs.length} FAQs.`
  );
}

runSeed().catch((err) => {
  console.error('[Seed Failed]', err);
  process.exit(1);
});
