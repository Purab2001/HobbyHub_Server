import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { client, db, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

const api = makeApi();
beforeAll(() => ensureIndexes());
beforeEach(resetDb);
afterAll(() => client.close());

const addOldGroup = () =>
    db.collection('groups').insertOne({ ...validGroup, creatorEmail: 'Ana@Example.com', createdBy: 'Old name' });

it('gives older groups to their creator once the email is verified', async () => {
    await addOldGroup();
    const { body } = await api('put', '/me', 'ana').expect(200);
    expect(body.claimedGroups).toBe(1);
    const mine = await api('get', '/me/groups', 'ana').expect(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0]).toMatchObject({ ownerUid: 'ana', createdBy: 'Ana' });
});

it('does not hand over groups to an unverified email', async () => {
    await addOldGroup();
    const { body } = await api('put', '/me', 'unverified').expect(200);
    expect(body).toMatchObject({ emailVerified: false, claimedGroups: 0 });
    expect((await api('get', '/me/groups', 'unverified')).body.items).toHaveLength(0);
});

it('does not take a group that already has an owner', async () => {
    await addOldGroup();
    await db.collection('groups').updateOne({}, { $set: { ownerUid: 'ben' } });
    await api('put', '/me', 'ana').expect(200);
    expect((await db.collection('groups').findOne()).ownerUid).toBe('ben');
});

it('keeps one user record when sign-in syncs twice at once', async () => {
    await Promise.all([api('put', '/me', 'ana').expect(200), api('put', '/me', 'ana').expect(200)]);
    expect(await db.collection('users').countDocuments()).toBe(1);
});
