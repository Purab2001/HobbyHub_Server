const { rateLimit } = require('express-rate-limit');
const { db } = require('../db');

// Vercel instances do not share memory, so write limits are counted in MongoDB.
class MongoStore {
    init(options) {
        this.windowMs = options.windowMs;
    }

    get collection() {
        return db.collection('rateLimits');
    }

    async increment(key) {
        const now = new Date();
        const isActive = { $gt: ['$resetAt', now] };
        const entry = await this.collection.findOneAndUpdate(
            { _id: key },
            [
                {
                    $set: {
                        hits: { $cond: [isActive, { $add: ['$hits', 1] }, 1] },
                        resetAt: {
                            $cond: [isActive, '$resetAt', new Date(now.getTime() + this.windowMs)],
                        },
                    },
                },
            ],
            { upsert: true, returnDocument: 'after' },
        );
        return { totalHits: entry.hits, resetTime: entry.resetAt };
    }

    async decrement(key) {
        await this.collection.updateOne({ _id: key }, { $inc: { hits: -1 } });
    }

    async resetKey(key) {
        await this.collection.deleteOne({ _id: key });
    }
}

const common = {
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many requests. Please try again in a few minutes' },
};

// A cheap per-instance guard for all traffic, including requests without a login.
const createGeneralLimiter = () =>
    rateLimit({ ...common, windowMs: 5 * 60 * 1000, limit: 500 });

// Runs after requireAuth, so each user has their own allowance.
const createWriteLimiter = (limit = 60) =>
    rateLimit({
        ...common,
        windowMs: 15 * 60 * 1000,
        limit,
        store: new MongoStore(),
        keyGenerator: (req) => `write:${req.user.uid}`,
        passOnStoreError: true,
    });

module.exports = { createGeneralLimiter, createWriteLimiter };
