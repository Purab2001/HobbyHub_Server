const { db } = require('../db');
const { publish } = require('../publish');

const collection = () => db.collection('notifications');

// `key` stops the same notice being sent to someone twice.
const notify = async (uids, { type, text, link, key }) => {
    const unique = [...new Set(uids)];
    if (!unique.length) return 0;
    const now = new Date();
    const result = await collection().bulkWrite(
        unique.map((uid) => ({
            updateOne: {
                filter: { uid, key: key || `${type}:${link}:${now.getTime()}` },
                update: { $setOnInsert: { type, text, link, readAt: null, createdAt: now } },
                upsert: true,
            },
        })),
        { ordered: false },
    );
    for (const uid of unique) publish(`user:${uid}`, 'notifications:changed', {});
    return result.upsertedCount;
};

const listNotifications = async (uid) => {
    const [items, unread] = await Promise.all([
        collection().find({ uid }).sort({ createdAt: -1 }).limit(30).toArray(),
        collection().countDocuments({ uid, readAt: null }),
    ]);
    return {
        unread,
        items: items.map(({ _id, type, text, link, readAt, createdAt }) => ({
            _id,
            type,
            text,
            link,
            read: Boolean(readAt),
            createdAt,
        })),
    };
};

const markAllRead = async (uid) => {
    await collection().updateMany({ uid, readAt: null }, { $set: { readAt: new Date() } });
    publish(`user:${uid}`, 'notifications:changed', {});
};

module.exports = { notify, listNotifications, markAllRead };
