const { MongoClient, ServerApiVersion } = require('mongodb');
const { attachDatabasePool } = require('@vercel/functions');
const { mongoUri, dbName } = require('./config');

const client = new MongoClient(mongoUri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    },
    maxIdleTimeMS: 5000,
});

// Lets Vercel close idle connections before a function instance is suspended.
attachDatabasePool(client);

// The driver connects on the first operation, so no explicit connect() is needed.
const db = client.db(dbName);

// Runs fn in a transaction, so related changes all happen or none do.
// Operations inside must pass the session and run one after another.
const transaction = async (fn) => {
    const session = client.startSession();
    try {
        return await session.withTransaction(() => fn(session));
    } finally {
        await session.endSession();
    }
};

const ensureIndexes = (target = db) =>
    Promise.all([
        target.collection('memberships').createIndex({ groupId: 1, uid: 1 }, { unique: true }),
        target.collection('memberships').createIndex({ uid: 1 }),
        target.collection('events').createIndex({ startsAt: 1 }),
        target.collection('events').createIndex({ groupId: 1, startsAt: 1 }),
        target.collection('events').createIndex({ location: '2dsphere' }),
        target.collection('rsvps').createIndex({ eventId: 1, uid: 1 }, { unique: true }),
        target.collection('rsvps').createIndex({ uid: 1 }),
        target.collection('notifications').createIndex({ uid: 1, key: 1 }, { unique: true }),
        target.collection('notifications').createIndex({ uid: 1, createdAt: -1 }),
        target.collection('messages').createIndex({ groupId: 1, eventId: 1, _id: -1 }),
        target.collection('reports').createIndex({ reporter: 1, targetType: 1, targetId: 1 }),
        // Live updates shared between instances are only needed briefly.
        target.collection('socketEvents').createIndex({ createdAt: 1 }, { expireAfterSeconds: 3600 }),
        target.collection('users').createIndex({ uid: 1 }, { unique: true }),
        target.collection('groups').createIndex({ ownerUid: 1, createdAt: -1 }),
        target.collection('groups').createIndex({ category: 1, createdAt: -1 }),
        target.collection('groups').createIndex({ createdAt: -1 }),
        target.collection('rateLimits').createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 }),
    ]);

module.exports = { client, db, ensureIndexes, transaction };
