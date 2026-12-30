const { ObjectId } = require('mongodb');
const { z } = require('zod');
const { db, transaction } = require('../db');
const { HttpError } = require('../errors');
const { publish } = require('../publish');
const CATEGORIES = require('../categories');
const { parseId } = require('./groups');
const geocoding = require('./geocode');
const { notify } = require('./notifications');
const { isTimeZone, toLocal, toUtc } = require('./time');

const events = () => db.collection('events');
const rsvps = () => db.collection('rsvps');

const localTime = z
    .string({ error: 'Enter a date and time' })
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Enter a date and time')
    .refine((value) => !Number.isNaN(Date.parse(`${value}:00Z`)), 'Enter a real date and time');

const eventInput = z.object({
    title: z.string({ error: 'Title is required' }).trim().min(1, 'Title is required').max(100),
    description: z.string().trim().max(3000).default(''),
    venue: z.string({ error: 'Venue is required' }).trim().min(1, 'Venue is required').max(200),
    startsAt: localTime,
    endsAt: localTime,
    // Stored in its standard spelling, which the database needs for date filtering.
    timezone: z
        .string()
        .max(60)
        .refine(isTimeZone, 'Unknown timezone')
        .transform((zone) => new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone),
    capacity: z.coerce.number({ error: 'Enter a number' }).int('Enter a whole number').min(1).max(10000),
});

const toDocument = (body) => {
    const input = eventInput.parse(body);
    const startsAt = toUtc(input.startsAt, input.timezone);
    const endsAt = toUtc(input.endsAt, input.timezone);
    const fail = (field, message) => {
        throw new z.ZodError([{ code: 'custom', path: [field], message, input: body[field] }]);
    };
    if (endsAt <= startsAt) fail('endsAt', 'The event must end after it starts');
    if (startsAt <= new Date()) fail('startsAt', 'Choose a time in the future');
    return { ...input, startsAt, endsAt };
};

const toPublicEvent = (event) => ({
    _id: event._id,
    groupId: event.groupId,
    groupName: event.groupName,
    category: event.category,
    title: event.title,
    description: event.description,
    venue: event.venue,
    coordinates: event.location?.coordinates || null,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    localStart: toLocal(event.startsAt, event.timezone),
    localEnd: toLocal(event.endsAt, event.timezone),
    timezone: event.timezone,
    capacity: event.capacity,
    goingCount: event.goingCount,
    status: event.status,
    imageUrl: event.imageUrl || '',
});

const findEvent = async (id, session) => {
    if (!/^[a-f\d]{24}$/i.test(id)) throw new HttpError(404, 'Event not found');
    const event = await events().findOne({ _id: new ObjectId(id) }, { session });
    if (!event) throw new HttpError(404, 'Event not found');
    return event;
};

const roleIn = async (groupId, uid, session) =>
    (await db.collection('memberships').findOne({ groupId, uid }, { session }))?.role || null;

const assertCanManage = async (groupId, user) => {
    const role = await roleIn(groupId, user.uid);
    if (role !== 'owner' && role !== 'moderator') {
        throw new HttpError(403, 'Only the owner or a moderator can manage events');
    }
};

const uidsFor = async (eventId) => (await rsvps().find({ eventId }).toArray()).map((r) => r.uid);

const announce = (event) => {
    publish(`event:${event._id}`, 'event:changed', { eventId: String(event._id) });
    publish(`group:${event.groupId}`, 'event:changed', { eventId: String(event._id) });
};

// Moves people off the waiting list while there is room. Runs inside a transaction
// and returns who got a place.
const fillFreeSpots = async (eventId, session) => {
    const promoted = [];
    for (;;) {
        const next = await rsvps().findOne(
            { eventId, status: 'waitlisted' },
            { sort: { createdAt: 1, _id: 1 }, session },
        );
        if (!next) return promoted;
        const room = await events().updateOne(
            { _id: eventId, status: 'scheduled', $expr: { $lt: ['$goingCount', '$capacity'] } },
            { $inc: { goingCount: 1 } },
            { session },
        );
        if (!room.matchedCount) return promoted;
        await rsvps().updateOne({ _id: next._id }, { $set: { status: 'going' } }, { session });
        promoted.push(next.uid);
    }
};

const notifyPromoted = (event, uids) =>
    notify(uids, {
        type: 'promoted',
        text: `A place opened up. You're going to "${event.title}"`,
        link: `/events/${event._id}`,
    });

const createEvent = async (user, groupIdText, body) => {
    const groupId = parseId(groupIdText);
    const group = await db.collection('groups').findOne({ _id: groupId });
    if (!group) throw new HttpError(404, 'Group not found');
    await assertCanManage(groupId, user);

    const input = toDocument(body);
    const location = await geocoding.geocode(input.venue);
    const now = new Date();
    const event = {
        ...input,
        ...(location && { location }),
        _id: new ObjectId(),
        groupId,
        groupName: group.groupName,
        category: group.category,
        imageUrl: group.imageUrl || '',
        goingCount: 0,
        status: 'scheduled',
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
    };
    await transaction(async (session) => {
        // Writing to the group makes this and a deletion of the group take turns.
        const current = await db
            .collection('groups')
            .findOneAndUpdate({ _id: groupId }, { $inc: { eventWrites: 1 } }, { returnDocument: 'after', session });
        if (!current) throw new HttpError(404, 'Group not found');
        Object.assign(event, {
            groupName: current.groupName,
            category: current.category,
            imageUrl: current.imageUrl || '',
        });
        await events().insertOne(event, { session });
    });

    const members = await db.collection('memberships').find({ groupId, uid: { $ne: user.uid } }).toArray();
    await notify(
        members.map((m) => m.uid),
        { type: 'event', text: `New event in ${group.groupName}: ${event.title}`, link: `/events/${event._id}` },
    );
    announce(event);
    return toPublicEvent(event);
};

const updateEvent = async (user, id, body) => {
    const current = await findEvent(id);
    await assertCanManage(current.groupId, user);
    if (current.status !== 'scheduled') throw new HttpError(409, 'This event was cancelled');

    const input = toDocument(body);
    const venueChanged = input.venue !== current.venue;
    const location = venueChanged ? await geocoding.geocode(input.venue) : current.location;

    let updated;
    let promoted = [];
    await transaction(async (session) => {
        updated = await events().findOneAndUpdate(
            { _id: current._id, status: 'scheduled', goingCount: { $lte: input.capacity } },
            {
                $set: { ...input, ...(location && { location }), updatedAt: new Date() },
                ...(!location && { $unset: { location: '' } }),
            },
            { returnDocument: 'after', session },
        );
        if (!updated) throw new HttpError(409, "The capacity can't be lower than the number already going");
        promoted = await fillFreeSpots(current._id, session);
        if (promoted.length) updated = await findEvent(id, session);
    });

    if (venueChanged || Number(input.startsAt) !== Number(current.startsAt)) {
        const uids = (await uidsFor(current._id)).filter((uid) => uid !== user.uid);
        await notify(uids, {
            type: 'changed',
            text: `"${updated.title}" has a new time or place`,
            link: `/events/${id}`,
        });
    }
    await notifyPromoted(updated, promoted);
    announce(updated);
    return toPublicEvent(updated);
};

const cancelEvent = async (user, id) => {
    const current = await findEvent(id);
    await assertCanManage(current.groupId, user);
    const event = await events().findOneAndUpdate(
        { _id: current._id, status: 'scheduled' },
        { $set: { status: 'cancelled', updatedAt: new Date() } },
        { returnDocument: 'after' },
    );
    if (!event) throw new HttpError(409, 'This event was already cancelled');

    const uids = (await uidsFor(event._id)).filter((uid) => uid !== user.uid);
    await notify(uids, { type: 'cancelled', text: `"${event.title}" was cancelled`, link: `/events/${id}` });
    announce(event);
    return toPublicEvent(event);
};

const getEvent = async (id) => toPublicEvent(await findEvent(id));

const getRsvp = async (user, id) => {
    const event = await findEvent(id);
    const [rsvp, role] = await Promise.all([
        rsvps().findOne({ eventId: event._id, uid: user.uid }),
        roleIn(event.groupId, user.uid),
    ]);
    return { status: rsvp?.status || null, role };
};

const assertOpen = (event) => {
    if (event.status !== 'scheduled') throw new HttpError(409, 'This event was cancelled');
    if (event.endsAt <= new Date()) throw new HttpError(409, 'This event is over');
};

const rsvp = async (user, id) => {
    const eventId = (await findEvent(id))._id;
    let status;
    try {
        await transaction(async (session) => {
            const event = await findEvent(id, session);
            assertOpen(event);
            // Writing to the membership makes this and being removed take turns.
            const member = await db
                .collection('memberships')
                .updateOne({ groupId: event.groupId, uid: user.uid }, { $inc: { rsvpWrites: 1 } }, { session });
            if (!member.matchedCount) throw new HttpError(403, 'Join the group to RSVP');
            // Taking a place and checking there is one happen in a single update.
            const room = await events().updateOne(
                { _id: eventId, $expr: { $lt: ['$goingCount', '$capacity'] } },
                { $inc: { goingCount: 1 } },
                { session },
            );
            status = room.matchedCount ? 'going' : 'waitlisted';
            await rsvps().insertOne({ eventId, uid: user.uid, status, createdAt: new Date() }, { session });
        });
    } catch (err) {
        if (err.code === 11000) throw new HttpError(409, "You've already replied to this event");
        throw err;
    }
    announce(await findEvent(id));
    return { status };
};

// Takes someone off one event, inside a transaction. Returns who moved up.
const releaseRsvp = async (eventId, uid, session) => {
    const existing = await rsvps().findOneAndDelete({ eventId, uid }, { session });
    if (!existing) return null;
    if (existing.status !== 'going') return [];
    await events().updateOne({ _id: eventId }, { $inc: { goingCount: -1 } }, { session });
    return fillFreeSpots(eventId, session);
};

const cancelRsvp = async (user, id) => {
    const eventId = (await findEvent(id))._id;
    let promoted;
    await transaction(async (session) => {
        assertOpen(await findEvent(id, session));
        promoted = await releaseRsvp(eventId, user.uid, session);
        if (!promoted) throw new HttpError(404, "You haven't replied to this event");
    });
    const event = await findEvent(id);
    await notifyPromoted(event, promoted);
    announce(event);
};

// Someone who is no longer a member gives up their places at coming events.
// Runs inside the transaction that removes them.
const releaseGroupRsvps = async (groupId, uid, session) => {
    const upcoming = await events().find({ groupId, endsAt: { $gt: new Date() } }, { session }).toArray();
    const released = [];
    for (const event of upcoming) {
        const promoted = await releaseRsvp(event._id, uid, session);
        if (promoted) released.push({ eventId: event._id, promoted });
    }
    return released;
};

// Tells people about those places, once the removal is saved.
const announceReleased = async (released) => {
    for (const { eventId, promoted } of released) {
        const event = await events().findOne({ _id: eventId });
        if (!event) continue;
        await notifyPromoted(event, promoted);
        announce(event);
    }
};

const listAttendees = async (id) => {
    const event = await findEvent(id);
    const list = await rsvps().find({ eventId: event._id }).sort({ createdAt: 1, _id: 1 }).limit(200).toArray();
    const people = await db.collection('users').find({ uid: { $in: list.map((r) => r.uid) } }).toArray();
    const byUid = new Map(people.map((person) => [person.uid, person]));
    return {
        items: list.map(({ uid, status }) => ({
            uid,
            status,
            name: byUid.get(uid)?.name || 'Member',
            photo: byUid.get(uid)?.photo || '',
        })),
    };
};

const discoveryQuery = z.object({
    category: z.union([z.literal(''), z.enum(CATEGORIES)]).default(''),
    from: z.union([z.literal(''), z.iso.date()]).default(''),
    to: z.union([z.literal(''), z.iso.date()]).default(''),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radius: z.coerce.number().min(1).max(500).default(25),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
});

const EARTH_KM = 6371;

const distanceKm = ([lng1, lat1], [lng2, lat2]) => {
    const rad = (degrees) => (degrees * Math.PI) / 180;
    const half = (a, b) => Math.sin(rad(b - a) / 2) ** 2;
    const h = half(lat1, lat2) + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * half(lng1, lng2);
    return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
};

// Upcoming events, soonest first.
const discoverEvents = async (query) => {
    const { category, from, to, lat, lng, radius, page, limit } = discoveryQuery.parse(query);
    const now = new Date();
    const filter = { status: 'scheduled', endsAt: { $gt: now } };
    if (category) filter.category = category;
    if (from || to) {
        // The calendar day where the event happens, not the day in UTC.
        const day = { $dateToString: { format: '%Y-%m-%d', date: '$startsAt', timezone: '$timezone' } };
        filter.$expr = { $and: [...(from ? [{ $gte: [day, from] }] : []), ...(to ? [{ $lte: [day, to] }] : [])] };
    }
    const near = lat !== undefined && lng !== undefined ? [lng, lat] : null;
    if (near) filter.location = { $geoWithin: { $centerSphere: [near, radius / EARTH_KM] } };

    const [items, total] = await Promise.all([
        events().find(filter).sort({ startsAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).toArray(),
        events().countDocuments(filter),
    ]);
    return {
        items: items.map((event) => ({
            ...toPublicEvent(event),
            ...(near && { distanceKm: Math.round(distanceKm(near, event.location.coordinates) * 10) / 10 }),
        })),
        page,
        total,
        totalPages: Math.ceil(total / limit),
    };
};

const listGroupEvents = async (id, when) => {
    const groupId = parseId(id);
    const past = when === 'past';
    const items = await events()
        .find({ groupId, endsAt: past ? { $lte: new Date() } : { $gt: new Date() } })
        .sort({ startsAt: past ? -1 : 1 })
        .limit(50)
        .toArray();
    return { items: items.map(toPublicEvent) };
};

const listMyEvents = async (uid) => {
    const mine = await rsvps().find({ uid }).toArray();
    const byEvent = new Map(mine.map((r) => [String(r.eventId), r.status]));
    const items = await events()
        .find({ _id: { $in: mine.map((r) => r.eventId) }, status: 'scheduled', endsAt: { $gt: new Date() } })
        .sort({ startsAt: 1 })
        .toArray();
    return { items: items.map((event) => ({ ...toPublicEvent(event), rsvp: byEvent.get(String(event._id)) })) };
};

// Sends a reminder for events starting in the next 36 hours. Safe to run twice.
const sendReminders = async () => {
    const soon = await events()
        .find({ status: 'scheduled', startsAt: { $gt: new Date(), $lte: new Date(Date.now() + 36 * 3600 * 1000) } })
        .toArray();
    let sent = 0;
    for (const event of soon) {
        const going = await rsvps().find({ eventId: event._id, status: 'going' }).toArray();
        sent += await notify(
            going.map((r) => r.uid),
            {
                type: 'reminder',
                text: `Coming up soon: "${event.title}"`,
                link: `/events/${event._id}`,
                key: `reminder:${event._id}:${Number(event.startsAt)}`,
            },
        );
    }
    return { events: soon.length, sent };
};

module.exports = {
    findEvent,
    createEvent,
    updateEvent,
    cancelEvent,
    getEvent,
    getRsvp,
    rsvp,
    cancelRsvp,
    releaseGroupRsvps,
    announceReleased,
    listAttendees,
    discoverEvents,
    listGroupEvents,
    listMyEvents,
    sendReminders,
};
