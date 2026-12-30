const { ObjectId } = require('mongodb');
const { z } = require('zod');
const { db } = require('../db');
const { HttpError } = require('../errors');
const { publish } = require('../publish');
const { parseId } = require('./groups');
const { findEvent } = require('./events');

const messages = () => db.collection('messages');
const PAGE = 50;

const messageInput = z.object({
    text: z.string({ error: 'Write a message' }).trim().min(1, 'Write a message').max(1000),
});

// A conversation is either a group's or one event's. Both are for group members.
const resolve = async (kind, id) => {
    if (kind === 'group') {
        return { room: `group:${id}`, groupId: parseId(id), eventId: null };
    }
    const event = await findEvent(id);
    return { room: `event:${id}`, groupId: event.groupId, eventId: event._id };
};

const membershipOf = async (groupId, uid) => db.collection('memberships').findOne({ groupId, uid });

const assertMember = async (groupId, uid) => {
    const membership = await membershipOf(groupId, uid);
    if (!membership) throw new HttpError(403, 'Join the group to see and send messages');
    return membership;
};

const present = async (items) => {
    const people = await db.collection('users').find({ uid: { $in: items.map((m) => m.uid) } }).toArray();
    const byUid = new Map(people.map((person) => [person.uid, person]));
    return items.map((message) => ({
        _id: message._id,
        uid: message.uid,
        name: byUid.get(message.uid)?.name || 'Member',
        photo: byUid.get(message.uid)?.photo || '',
        text: message.deletedAt ? '' : message.text,
        deleted: Boolean(message.deletedAt),
        createdAt: message.createdAt,
    }));
};

// Newest page first, returned oldest to newest. `before` is a message ID.
const listMessages = async (user, kind, id, before) => {
    const { groupId, eventId } = await resolve(kind, id);
    await assertMember(groupId, user.uid);
    const filter = { groupId, eventId };
    if (before) filter._id = { $lt: parseId(before) };
    const found = await messages().find(filter).sort({ _id: -1 }).limit(PAGE + 1).toArray();
    return { items: await present(found.slice(0, PAGE).reverse()), hasMore: found.length > PAGE };
};

const sendMessage = async (user, kind, id, body) => {
    const { room, groupId, eventId } = await resolve(kind, id);
    await assertMember(groupId, user.uid);
    const { text } = messageInput.parse(body);
    const message = { _id: new ObjectId(), groupId, eventId, uid: user.uid, text, createdAt: new Date() };
    await messages().insertOne(message);
    publish(room, 'messages:changed', { room });
    const [saved] = await present([message]);
    return saved;
};

const deleteMessage = async (user, id) => {
    const message = await messages().findOne({ _id: parseId(id) });
    if (!message || message.deletedAt) throw new HttpError(404, 'Message not found');
    const membership = await assertMember(message.groupId, user.uid);
    if (message.uid !== user.uid && membership.role === 'member') {
        throw new HttpError(403, 'Only the owner or a moderator can delete this message');
    }
    await messages().updateOne(
        { _id: message._id },
        { $set: { deletedAt: new Date(), deletedBy: user.uid } },
    );
    const room = message.eventId ? `event:${message.eventId}` : `group:${message.groupId}`;
    publish(room, 'messages:changed', { room });
};

module.exports = { listMessages, sendMessage, deleteMessage };
