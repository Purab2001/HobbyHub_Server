import { afterAll, beforeEach, expect, it } from 'vitest';
import seed from '../src/services/seedDemo.js';
import { client, db, ensureIndexes, makeApi, resetDb } from './helpers.mjs';

const { seedDemo, removeDemo } = seed;
const api = makeApi();

beforeEach(async () => {
    await resetDb();
    await ensureIndexes();
    await db.collection('groups').insertOne({ groupName: 'Real group', category: 'Other' });
});
afterAll(() => client.close());

it('adds upcoming events whose counts match their records', async () => {
    await seedDemo(db);
    const discovered = await api('get', '/events?limit=50');
    expect(discovered.body.total).toBe(await db.collection('events').countDocuments());
    for (const event of await db.collection('events').find().toArray()) {
        expect(await db.collection('rsvps').countDocuments({ eventId: event._id })).toBe(event.goingCount);
        expect(event.goingCount).toBeLessThanOrEqual(event.capacity);
    }
    for (const group of await db.collection('groups').find({ demo: true }).toArray()) {
        expect(await db.collection('memberships').countDocuments({ groupId: group._id })).toBe(group.memberCount);
        expect(group.memberCount).toBeLessThanOrEqual(group.maxMembers);
        expect(group.startDate < new Date().toISOString().slice(0, 10)).toBe(true);
        const sizes = await db.collection('events').find({ groupId: group._id }).toArray();
        for (const event of sizes) expect(event.goingCount).toBeLessThanOrEqual(group.memberCount);
    }
    await expect(seedDemo(db)).rejects.toThrow('already there');
});

it('removes only demo data, and stops if real people have joined', async () => {
    await seedDemo(db);
    const { _id } = await db.collection('groups').findOne({ demo: true });
    await db.collection('memberships').insertOne({ groupId: _id, uid: 'ben', role: 'member' });

    await expect(removeDemo(db)).rejects.toThrow('Real people');
    await removeDemo(db, { force: true });

    expect((await db.collection('groups').find().toArray()).map((g) => g.groupName)).toEqual(['Real group']);
    for (const name of ['users', 'memberships', 'events', 'rsvps', 'messages']) {
        expect(await db.collection(name).countDocuments()).toBe(0);
    }
});
