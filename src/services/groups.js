const { ObjectId } = require('mongodb');
const { z } = require('zod');
const { db, transaction } = require('../db');
const { HttpError } = require('../errors');
const CATEGORIES = require('../categories');

const { ensureUser } = require('./userRecords');

const groups = () => db.collection('groups');
const memberships = () => db.collection('memberships');

const requiredText = (label, max) =>
    z
        .string({ error: `${label} is required` })
        .trim()
        .min(1, `${label} is required`)
        .max(max, `${label} must be ${max} characters or fewer`);

const groupInput = z.object({
    groupName: requiredText('Group name', 80),
    category: z.enum(CATEGORIES, { error: 'Choose a category from the list' }),
    description: requiredText('Description', 2000),
    location: requiredText('Location', 120),
    maxMembers: z.coerce
        .number({ error: 'Enter a number' })
        .int('Enter a whole number')
        .min(1, 'Allow at least 1 member')
        .max(10000, 'The limit is 10,000 members'),
    startDate: z.iso.date('Enter a valid date'),
    imageUrl: z
        .union([z.literal(''), z.url({ protocol: /^https?$/ }).max(2000)], {
            error: 'Enter a valid image link starting with http:// or https://',
        })
        .default(''),
});

const listQuery = z.object({
    search: z.string().trim().max(100).default(''),
    category: z.string().max(60).default(''),
    sort: z.enum(['newest', 'name']).default('newest'),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(8),
});

// An explicit list, so private fields such as creatorEmail can never leak.
const toPublicGroup = (group) => ({
    _id: group._id,
    groupName: group.groupName,
    category: group.category,
    description: group.description,
    location: group.location,
    maxMembers: group.maxMembers,
    memberCount: group.memberCount || 0,
    startDate: group.startDate,
    imageUrl: group.imageUrl || '',
    ownerUid: group.ownerUid || null,
    createdBy: group.createdBy || 'Anonymous',
    creatorImg: group.creatorImg || '',
    // Older groups have no creation date, but their ID records when they were made.
    createdAt: group.createdAt || group._id.getTimestamp(),
    updatedAt: group.updatedAt || null,
});

const parseId = (id) => {
    if (!/^[a-f\d]{24}$/i.test(id)) {
        throw new HttpError(404, 'Group not found');
    }
    return new ObjectId(id);
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    name: { groupName: 1, _id: 1 },
};

const listGroups = async (query) => {
    const { search, category, sort, page, limit } = listQuery.parse(query);
    const filter = {};
    if (category) filter.category = category;
    if (search) {
        const pattern = { $regex: escapeRegex(search), $options: 'i' };
        filter.$or = ['groupName', 'category', 'description', 'location'].map((field) => ({
            [field]: pattern,
        }));
    }

    const [items, total] = await Promise.all([
        groups()
            .find(filter)
            .collation({ locale: 'en' })
            .sort(SORTS[sort])
            .skip((page - 1) * limit)
            .limit(limit)
            .toArray(),
        groups().countDocuments(filter),
    ]);

    return {
        items: items.map(toPublicGroup),
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };
};

// Every group a person belongs to, with their role in each.
const listMemberGroups = async (uid) => {
    const mine = await memberships().find({ uid }).toArray();
    const byGroup = new Map(mine.map((membership) => [String(membership.groupId), membership]));
    const items = await groups()
        .find({ $or: [{ ownerUid: uid }, { _id: { $in: mine.map((m) => m.groupId) } }] })
        .toArray();

    return items
        .map((group) => {
            const membership = byGroup.get(String(group._id));
            const publicGroup = toPublicGroup(group);
            return {
                ...publicGroup,
                role: group.ownerUid === uid ? 'owner' : membership.role,
                joinedAt: membership?.joinedAt || publicGroup.createdAt,
            };
        })
        .sort((a, b) => b.joinedAt - a.joinedAt);
};

const getGroup = async (id) => {
    const group = await groups().findOne({ _id: parseId(id) });
    if (!group) throw new HttpError(404, 'Group not found');
    return toPublicGroup(group);
};

const createGroup = async (user, body) => {
    const now = new Date();
    const group = {
        ...groupInput.parse(body),
        ownerUid: user.uid,
        createdBy: user.name || 'Anonymous',
        creatorImg: user.photo,
        memberCount: 1,
        createdAt: now,
        updatedAt: now,
    };
    await ensureUser(user);
    const _id = new ObjectId();
    await transaction(async (session) => {
        await groups().insertOne({ ...group, _id }, { session });
        await memberships().insertOne(
            { groupId: _id, uid: user.uid, role: 'owner', joinedAt: now },
            { session },
        );
    });
    return toPublicGroup({ ...group, _id });
};

// Explains why an owner-only operation matched nothing.
const throwNotOwner = async (_id) => {
    const exists = await groups().findOne({ _id }, { projection: { _id: 1 } });
    throw exists
        ? new HttpError(403, 'Only the group owner can do that')
        : new HttpError(404, 'Group not found');
};

const updateGroup = async (user, id, body) => {
    const _id = parseId(id);
    const input = groupInput.parse(body);
    // The member limit is checked in the same step, so someone joining cannot slip past it.
    const updated = await groups().findOneAndUpdate(
        { _id, ownerUid: user.uid, $expr: { $lte: [{ $ifNull: ['$memberCount', 0] }, input.maxMembers] } },
        { $set: { ...input, updatedAt: new Date() } },
        { returnDocument: 'after' },
    );
    if (updated) {
        // Events carry a copy of these so discovery can filter without a lookup.
        await db.collection('events').updateMany(
            { groupId: _id },
            { $set: { groupName: updated.groupName, category: updated.category, imageUrl: updated.imageUrl } },
        );
        return toPublicGroup(updated);
    }

    const current = await groups().findOne({ _id, ownerUid: user.uid });
    if (!current) await throwNotOwner(_id);
    throw new HttpError(409, `This group already has ${current.memberCount} members, so the limit can't be lower`);
};

const deleteGroup = async (user, id) => {
    const _id = parseId(id);
    await transaction(async (session) => {
        const { deletedCount } = await groups().deleteOne({ _id, ownerUid: user.uid }, { session });
        if (!deletedCount) await throwNotOwner(_id);
        await memberships().deleteMany({ groupId: _id }, { session });

        const events = await db.collection('events').find({ groupId: _id }, { session }).toArray();
        const eventIds = events.map((event) => event._id);
        await db.collection('rsvps').deleteMany({ eventId: { $in: eventIds } }, { session });
        await db.collection('events').deleteMany({ groupId: _id }, { session });
        await db.collection('messages').deleteMany({ groupId: _id }, { session });
    });
};

module.exports = {
    parseId,
    toPublicGroup,
    listGroups,
    listMemberGroups,
    getGroup,
    createGroup,
    updateGroup,
    deleteGroup,
};
