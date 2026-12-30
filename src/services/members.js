const { db, transaction } = require('../db');
const { HttpError } = require('../errors');
const { parseId } = require('./groups');
const { ensureUser } = require('./userRecords');
const { releaseGroupRsvps } = require('./events');
const { evict, publish } = require('../publish');

const groups = () => db.collection('groups');
const memberships = () => db.collection('memberships');
const PAGE_SIZE = 24;

const findGroup = async (_id, session) => {
    const group = await groups().findOne({ _id }, { session });
    if (!group) throw new HttpError(404, 'Group not found');
    return group;
};

const findMember = async (groupId, uid, session) => {
    const membership = await memberships().findOne({ groupId, uid }, { session });
    if (!membership) throw new HttpError(404, 'That person is not a member of this group');
    return membership;
};

const removeMembership = async (membership, session) => {
    await memberships().deleteOne({ _id: membership._id }, { session });
    await groups().updateOne({ _id: membership.groupId }, { $inc: { memberCount: -1 } }, { session });
};

// A start date is a calendar day with no timezone, so allow for places behind UTC.
const hasEnded = (day) =>
    String(day || '9999').slice(0, 10) < new Date(Date.now() - 12 * 3600 * 1000).toISOString().slice(0, 10);

const getMembership = async (user, id) => {
    const groupId = parseId(id);
    const membership = await memberships().findOne({ groupId, uid: user.uid });
    return { role: membership?.role || null };
};

// Someone who is no longer a member loses the group's chats and event places.
const dropFromGroup = async (groupId, uid) => {
    const events = await db.collection('events').find({ groupId }).toArray();
    const rooms = [`group:${groupId}`, ...events.map((event) => `event:${event._id}`)];
    evict(uid, rooms);
    publish(`user:${uid}`, 'membership:changed', { groupId: String(groupId) });
    await releaseGroupRsvps(groupId, uid);
};

const join = async (user, id) => {
    const groupId = parseId(id);
    await ensureUser(user);
    try {
        await transaction(async (session) => {
            const group = await findGroup(groupId, session);
            if (hasEnded(group.startDate)) throw new HttpError(409, 'This group is no longer active');

            await memberships().insertOne(
                { groupId, uid: user.uid, role: 'member', joinedAt: new Date() },
                { session },
            );
            // Counting and checking the limit in one update stops two people taking the last spot.
            const { matchedCount } = await groups().updateOne(
                {
                    _id: groupId,
                    $expr: { $lt: [{ $ifNull: ['$memberCount', 0] }, { $toInt: '$maxMembers' }] },
                },
                { $inc: { memberCount: 1 } },
                { session },
            );
            if (!matchedCount) throw new HttpError(409, 'This group is full');
        });
    } catch (err) {
        if (err.code === 11000) throw new HttpError(409, "You're already a member");
        throw err;
    }
    return { role: 'member' };
};

const leave = async (user, id) => {
    const groupId = parseId(id);
    await transaction(async (session) => {
        const group = await findGroup(groupId, session);
        const membership = await findMember(groupId, user.uid, session);
        if (group.ownerUid === user.uid) {
            throw new HttpError(409, 'Transfer ownership or delete the group before leaving');
        }
        await removeMembership(membership, session);
    });
    await dropFromGroup(groupId, user.uid);
};

const removeMember = async (user, id, uid) => {
    const groupId = parseId(id);
    if (uid === user.uid) throw new HttpError(400, 'Use "Leave group" to remove yourself');
    await transaction(async (session) => {
        const group = await findGroup(groupId, session);
        const actor = await memberships().findOne({ groupId, uid: user.uid }, { session });
        const isOwner = group.ownerUid === user.uid;
        if (!isOwner && actor?.role !== 'moderator') {
            throw new HttpError(403, 'Only the owner or a moderator can remove members');
        }
        const target = await findMember(groupId, uid, session);
        if (group.ownerUid === uid) throw new HttpError(403, "The owner can't be removed");
        if (!isOwner && target.role !== 'member') {
            throw new HttpError(403, 'Only the owner can remove a moderator');
        }
        await removeMembership(target, session);
    });
    await dropFromGroup(groupId, uid);
};

const assertIsOwner = (group, user) => {
    if (group.ownerUid !== user.uid) throw new HttpError(403, 'Only the group owner can do that');
};

const setRole = async (user, id, uid, role) => {
    const groupId = parseId(id);
    await transaction(async (session) => {
        assertIsOwner(await findGroup(groupId, session), user);
        if (uid === user.uid) throw new HttpError(400, "You can't change your own role");
        const target = await findMember(groupId, uid, session);
        await memberships().updateOne({ _id: target._id }, { $set: { role } }, { session });
    });
};

const transferOwnership = async (user, id, uid) => {
    const groupId = parseId(id);
    await transaction(async (session) => {
        assertIsOwner(await findGroup(groupId, session), user);
        if (uid === user.uid) throw new HttpError(400, 'You already own this group');
        const target = await findMember(groupId, uid, session);
        const person = await db.collection('users').findOne({ uid }, { session });

        await groups().updateOne(
            { _id: groupId },
            {
                $set: {
                    ownerUid: uid,
                    createdBy: person?.name || 'Anonymous',
                    creatorImg: person?.photo || '',
                    updatedAt: new Date(),
                },
            },
            { session },
        );
        await memberships().updateOne({ _id: target._id }, { $set: { role: 'owner' } }, { session });
        await memberships().updateOne(
            { groupId, uid: user.uid },
            { $set: { role: 'moderator' } },
            { session },
        );
    });
};

const listMembers = async (id, page) => {
    const groupId = parseId(id);
    await findGroup(groupId);
    const items = await memberships()
        .aggregate([
            { $match: { groupId } },
            {
                $addFields: {
                    rank: {
                        $switch: {
                            branches: [
                                { case: { $eq: ['$role', 'owner'] }, then: 0 },
                                { case: { $eq: ['$role', 'moderator'] }, then: 1 },
                            ],
                            default: 2,
                        },
                    },
                },
            },
            { $sort: { rank: 1, joinedAt: 1, _id: 1 } },
            { $skip: (page - 1) * PAGE_SIZE },
            { $limit: PAGE_SIZE },
            { $lookup: { from: 'users', localField: 'uid', foreignField: 'uid', as: 'person' } },
        ])
        .toArray();
    const total = await memberships().countDocuments({ groupId });

    return {
        // Only public fields. Email addresses stay private.
        items: items.map(({ uid, role, joinedAt, person }) => ({
            uid,
            role,
            joinedAt,
            name: person[0]?.name || 'Member',
            photo: person[0]?.photo || '',
        })),
        page,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE),
    };
};

module.exports = {
    getMembership,
    join,
    leave,
    removeMember,
    setRole,
    transferOwnership,
    listMembers,
};
