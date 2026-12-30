import { afterAll, beforeEach, expect, it } from 'vitest';
import migration from '../src/services/migrateGroups.js';
import { client, db, resetDb } from './helpers.mjs';

const { migrateGroups } = migration;
beforeEach(async () => {
    await resetDb();
    await db.collection('groups').insertMany([
        { groupName: 'A', category: 'Painting', maxMembers: '12', creatorEmail: 'a@example.com' },
        { groupName: 'B', category: 'Knitting', maxMembers: 'many' },
    ]);
});
afterAll(() => client.close());

it('changes nothing in a dry run', async () => {
    const before = await db.collection('groups').find().toArray();
    const report = await migrateGroups(db);
    expect(report).toMatchObject({ total: 2, changed: 2, withoutOwner: 2 });
    expect(await db.collection('groups').find().toArray()).toEqual(before);
});

it('normalizes groups, keeps them all, and is safe to repeat', async () => {
    const report = await migrateGroups(db, { apply: true });
    expect(report.warnings).toHaveLength(1);
    const [a, b] = await db.collection('groups').find().sort({ groupName: 1 }).toArray();
    expect(a).toMatchObject({ category: 'Drawing & Painting', maxMembers: 12, creatorEmail: 'a@example.com' });
    expect(a.createdAt).toBeInstanceOf(Date);
    expect(b).toMatchObject({ category: 'Other', maxMembers: 'many' });
    expect((await migrateGroups(db, { apply: true })).changed).toBe(0);
    expect(await db.collection('groups').countDocuments()).toBe(2);
});

it('adds the owner as a member of groups that already have one', async () => {
    await db.collection('groups').insertOne({ groupName: 'C', category: 'Hiking', maxMembers: 5, ownerUid: 'ana', createdBy: 'Ana' });
    await migrateGroups(db, { apply: true });
    await migrateGroups(db, { apply: true });
    expect(await db.collection('memberships').find().toArray()).toMatchObject([{ uid: 'ana', role: 'owner' }]);
    expect((await db.collection('groups').findOne({ groupName: 'C' })).memberCount).toBe(1);
});

it('fills a missing location from the old meeting location field', async () => {
    await db.collection('groups').insertMany([
        { groupName: 'D', category: 'Hiking', maxMembers: 5, meetingLocation: ' Komlapur ' },
        { groupName: 'E', category: 'Hiking', maxMembers: 5, location: 'Khulna', meetingLocation: 'Dhaka' },
    ]);
    await migrateGroups(db, { apply: true });
    expect((await db.collection('groups').findOne({ groupName: 'D' })).location).toBe('Komlapur');
    expect((await db.collection('groups').findOne({ groupName: 'E' })).location).toBe('Khulna');
});
