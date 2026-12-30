const { db } = require('../db');

// Makes sure a person has a record before anything refers to them.
const ensureUser = async (user) => {
    const now = new Date();
    await db.collection('users').updateOne(
        { uid: user.uid },
        {
            $setOnInsert: {
                email: user.email,
                name: user.name,
                photo: user.photo,
                createdAt: now,
                updatedAt: now,
            },
        },
        { upsert: true },
    );
};

// Gives a group's owner their membership, counting them once.
const ensureOwnerMembership = async (groupId, uid, session) => {
    const memberships = db.collection('memberships');
    const existing = await memberships.findOne({ groupId, uid }, { session });
    if (existing) {
        if (existing.role !== 'owner') {
            await memberships.updateOne({ _id: existing._id }, { $set: { role: 'owner' } }, { session });
        }
        return;
    }
    await memberships.insertOne({ groupId, uid, role: 'owner', joinedAt: new Date() }, { session });
    await db.collection('groups').updateOne({ _id: groupId }, { $inc: { memberCount: 1 } }, { session });
};

module.exports = { ensureUser, ensureOwnerMembership };
