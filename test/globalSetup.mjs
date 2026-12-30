import { MongoMemoryReplSet } from 'mongodb-memory-server';

export default async () => {
    const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    // Set before any app code loads, so tests can never reach Atlas.
    process.env.MONGODB_URI = replSet.getUri();
    process.env.DB_NAME = 'hobbyhub_test';
    // No calls to the real address lookup service.
    process.env.GEOCODER_URL = '';
    process.env.CRON_SECRET = 'test-cron-secret';
    return () => replSet.stop();
};
