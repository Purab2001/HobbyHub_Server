const CATEGORIES = require('../categories');

const ALIASES = {
    painting: 'Drawing & Painting',
    drawing: 'Drawing & Painting',
    gaming: 'Video Gaming',
    'video games': 'Video Gaming',
};

const normalizeCategory = (value) => {
    const key = String(value ?? '').trim().toLowerCase();
    return CATEGORIES.find((category) => category.toLowerCase() === key) || ALIASES[key] || 'Other';
};

// Works out the changes for every group, and saves them only when apply is true.
// Safe to run more than once. It never deletes a group.
const migrateGroups = async (db, { apply = false } = {}) => {
    const collection = db.collection('groups');
    const report = { total: 0, changed: 0, withoutOwner: 0, changes: [], warnings: [] };

    for await (const group of collection.find()) {
        report.total += 1;
        if (!group.ownerUid) report.withoutOwner += 1;

        const set = {};
        const category = normalizeCategory(group.category);
        if (category !== group.category) set.category = category;

        // The oldest groups saved their place under a different name.
        const meetingLocation = String(group.meetingLocation ?? '').trim();
        if (!group.location && meetingLocation) set.location = meetingLocation.slice(0, 120);

        if (!Number.isInteger(group.maxMembers)) {
            const maxMembers = Number.parseInt(group.maxMembers, 10);
            if (maxMembers > 0) set.maxMembers = maxMembers;
            else report.warnings.push(`${group._id}: maxMembers "${group.maxMembers}" is not a number`);
        }

        // Older groups have no creation date, but their ID records when it was made.
        if (!group.createdAt) set.createdAt = group._id.getTimestamp();

        const memberships = db.collection('memberships');
        const { ownerUid } = group;
        const missingOwner =
            Boolean(ownerUid) && !(await memberships.findOne({ groupId: group._id, uid: ownerUid }));
        const memberCount =
            (await memberships.countDocuments({ groupId: group._id })) + (missingOwner ? 1 : 0);
        if (group.memberCount !== memberCount) set.memberCount = memberCount;

        if (apply && missingOwner) {
            await db.collection('users').updateOne(
                { uid: ownerUid },
                {
                    $setOnInsert: {
                        name: group.createdBy || '',
                        photo: group.creatorImg || '',
                        createdAt: new Date(),
                    },
                },
                { upsert: true },
            );
            await memberships.insertOne({
                groupId: group._id,
                uid: ownerUid,
                role: 'owner',
                joinedAt: group.createdAt || group._id.getTimestamp(),
            });
        }

        if (!Object.keys(set).length) continue;
        report.changed += 1;
        report.changes.push({ id: String(group._id), name: group.groupName, set });
        if (apply) await collection.updateOne({ _id: group._id }, { $set: set });
    }

    return report;
};

module.exports = { migrateGroups, normalizeCategory };
