const { ObjectId } = require('mongodb');
const { PEOPLE, GROUPS } = require('./demoData');
const { toUtc } = require('./time');

const ZONE = 'Asia/Dhaka';
const DAY = 24 * 60 * 60 * 1000;

const dateIn = (now, days) => new Date(now.getTime() + days * DAY).toLocaleDateString('en-CA', { timeZone: ZONE });

// Builds every record without saving. Demo records carry `demo: true`.
const buildDemo = (now = new Date()) => {
    const users = PEOPLE.map((name, i) => ({
        uid: `demo-${i + 1}`,
        name,
        photo: '',
        city: 'Dhaka',
        bio: '',
        interests: [...new Set([GROUPS[i % GROUPS.length].category, GROUPS[(i + 3) % GROUPS.length].category])],
        createdAt: now,
        updatedAt: now,
        demo: true,
    }));
    const data = { users, groups: [], memberships: [], events: [], rsvps: [], messages: [] };

    GROUPS.forEach((spec, g) => {
        const groupId = new ObjectId();
        const createdAt = new Date(now.getTime() - (90 - g * 7) * DAY);
        // A different run of people for each group. The first one owns it.
        const members = Array.from({ length: spec.members }, (_, i) => users[(g * 5 + i) % users.length]);

        data.groups.push({
            _id: groupId,
            groupName: spec.name,
            category: spec.category,
            description: spec.about,
            location: spec.location,
            maxMembers: spec.max,
            memberCount: members.length,
            // The day the group was started, so it is always in the past.
            startDate: dateIn(createdAt, 0),
            imageUrl: '',
            ownerUid: members[0].uid,
            createdBy: members[0].name,
            creatorImg: '',
            createdAt,
            updatedAt: createdAt,
            demo: true,
        });
        members.forEach((person, i) => {
            const role = i === 0 ? 'owner' : i === 1 ? 'moderator' : 'member';
            data.memberships.push({ groupId, uid: person.uid, role, joinedAt: createdAt, demo: true });
        });

        for (const [title, days, start, end, venue, coordinates, capacity, going, description] of spec.events) {
            const _id = new ObjectId();
            const date = dateIn(now, days);
            data.events.push({
                _id,
                groupId,
                groupName: spec.name,
                category: spec.category,
                title,
                description,
                venue,
                location: { type: 'Point', coordinates },
                startsAt: toUtc(`${date}T${start}`, ZONE),
                endsAt: toUtc(`${date}T${end}`, ZONE),
                timezone: ZONE,
                capacity,
                goingCount: going,
                imageUrl: '',
                status: 'scheduled',
                createdBy: members[0].uid,
                createdAt,
                updatedAt: createdAt,
                demo: true,
            });
            members.slice(0, going).forEach((person, i) => {
                const replied = new Date(createdAt.getTime() + i * 60000);
                data.rsvps.push({ eventId: _id, uid: person.uid, status: 'going', createdAt: replied, demo: true });
            });
        }

        (spec.chat || []).forEach((text, i) => {
            data.messages.push({
                groupId,
                eventId: null,
                uid: members[i === 0 ? 2 : 0].uid,
                text,
                createdAt: new Date(now.getTime() - DAY + i * 5 * 60000),
                demo: true,
            });
        });
    });
    return data;
};

const demoIds = async (db, name) => (await db.collection(name).find({ demo: true }).toArray()).map((d) => d._id);

// What real people have added to demo groups and events.
const countRealActivity = async (db) => {
    const groupIds = await demoIds(db, 'groups');
    const eventIds = await demoIds(db, 'events');
    const real = { demo: { $ne: true } };
    const counts = await Promise.all([
        db.collection('memberships').countDocuments({ ...real, groupId: { $in: groupIds } }),
        db.collection('messages').countDocuments({ ...real, groupId: { $in: groupIds } }),
        db.collection('rsvps').countDocuments({ ...real, eventId: { $in: eventIds } }),
        db.collection('events').countDocuments({ ...real, groupId: { $in: groupIds } }),
    ]);
    return counts.reduce((sum, n) => sum + n, 0);
};

const seedDemo = async (db, now) => {
    if (await db.collection('groups').countDocuments({ demo: true })) {
        throw new Error('Demo data is already there. Remove it first with --remove --apply.');
    }
    const data = buildDemo(now);
    for (const [name, docs] of Object.entries(data)) await db.collection(name).insertMany(docs);
    return Object.fromEntries(Object.entries(data).map(([name, docs]) => [name, docs.length]));
};

// Deletes demo records and anything attached to them. Real groups are never touched.
const removeDemo = async (db, { force = false } = {}) => {
    const real = await countRealActivity(db);
    if (real && !force) {
        throw new Error(`Real people added ${real} records to demo groups. Add --force to delete those too.`);
    }
    const groupIds = await demoIds(db, 'groups');
    const eventIds = (
        await db.collection('events').find({ $or: [{ demo: true }, { groupId: { $in: groupIds } }] }).toArray()
    ).map((e) => e._id);
    const filters = {
        rsvps: { $or: [{ demo: true }, { eventId: { $in: eventIds } }] },
        messages: { $or: [{ demo: true }, { groupId: { $in: groupIds } }] },
        memberships: { $or: [{ demo: true }, { groupId: { $in: groupIds } }] },
        events: { _id: { $in: eventIds } },
        groups: { demo: true },
        users: { demo: true },
    };
    const removed = {};
    for (const [name, filter] of Object.entries(filters)) {
        removed[name] = (await db.collection(name).deleteMany(filter)).deletedCount;
    }
    return removed;
};

module.exports = { buildDemo, seedDemo, removeDemo };
