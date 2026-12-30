import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { client, db, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

const api = makeApi();
const create = async (as = 'ana', overrides = {}) =>
    (await api('post', '/groups', as).send({ ...validGroup, ...overrides }).expect(201)).body;

beforeAll(() => ensureIndexes());
beforeEach(resetDb);
afterAll(() => client.close());

describe('authentication', () => {
    it.each([
        ['post', '/groups'],
        ['put', '/groups/64b000000000000000000000'],
        ['delete', '/groups/64b000000000000000000000'],
        ['put', '/me'],
        ['get', '/me/groups'],
    ])('rejects %s %s without a valid token', async (method, path) => {
        await api(method, path).send(validGroup).expect(401);
        await api(method, path, 'forged').send(validGroup).expect(401);
        expect(await db.collection('groups').countDocuments()).toBe(0);
    });
});

describe('ownership', () => {
    it('takes the owner from the token, not the request body', async () => {
        const group = await create('ana', { ownerUid: 'ben', createdBy: 'Ben', isAdmin: true });
        expect(group).toMatchObject({ ownerUid: 'ana', createdBy: 'Ana' });
        expect(await db.collection('groups').findOne()).not.toHaveProperty('isAdmin');
    });

    it("stops people editing or deleting someone else's group", async () => {
        const { _id } = await create('ana');
        await api('put', `/groups/${_id}`, 'ben').send({ ...validGroup, groupName: 'Mine now' }).expect(403);
        await api('delete', `/groups/${_id}`, 'ben').expect(403);
        const { body } = await api('get', `/groups/${_id}`).expect(200);
        expect(body.groupName).toBe('Weekend Hikers');
    });

    it('lets the owner edit and delete, without transferring ownership', async () => {
        const { _id } = await create('ana');
        const { body } = await api('put', `/groups/${_id}`, 'ana')
            .send({ ...validGroup, groupName: 'Sunday Hikers', ownerUid: 'ben' })
            .expect(200);
        expect(body).toMatchObject({ groupName: 'Sunday Hikers', ownerUid: 'ana' });
        await api('delete', `/groups/${_id}`, 'ana').expect(204);
        await api('get', `/groups/${_id}`).expect(404);
    });

    it('does not create a group when updating an unknown ID', async () => {
        await api('put', '/groups/64b000000000000000000000', 'ana').send(validGroup).expect(404);
        expect(await db.collection('groups').countDocuments()).toBe(0);
    });

    it('does not let anyone edit an unclaimed group', async () => {
        const { insertedId } = await db.collection('groups').insertOne({ ...validGroup, creatorEmail: 'x@example.com' });
        await api('put', `/groups/${insertedId}`, 'ben').send(validGroup).expect(403);
        await api('delete', `/groups/${insertedId}`, 'ben').expect(403);
    });
});

describe('validation', () => {
    it.each([
        ['groupName', '   '],
        ['category', 'Skydiving'],
        ['maxMembers', '0'],
        ['maxMembers', 'lots'],
        ['startDate', 'tomorrow'],
        ['imageUrl', 'javascript:alert(1)'],
        ['description', { $ne: '' }],
    ])('rejects a bad %s: %j', async (field, value) => {
        const { body } = await api('post', '/groups', 'ana').send({ ...validGroup, [field]: value }).expect(400);
        expect(body.fields).toHaveProperty(field);
    });

    it('stores maxMembers as a number', async () => {
        expect((await create('ana', { maxMembers: '15' })).maxMembers).toBe(15);
    });

    it('returns 404 for malformed IDs and 400 for broken JSON', async () => {
        await api('get', '/groups/not-an-id').expect(404);
        await api('post', '/groups', 'ana').set('Content-Type', 'application/json').send('{oops').expect(400);
    });
});

describe('listing', () => {
    it('never returns email addresses', async () => {
        const { insertedId } = await db.collection('groups').insertOne({ ...validGroup, creatorEmail: 'private@example.com' });
        const list = await api('get', '/groups').expect(200);
        const single = await api('get', `/groups/${insertedId}`).expect(200);
        expect(list.text + single.text).not.toContain('@');
        expect(single.body.createdAt).toBe(insertedId.getTimestamp().toISOString());
    });

    it('searches, filters, sorts and pages on the server', async () => {
        await create('ana', { groupName: 'Zen Readers', category: 'Reading' });
        await create('ana', { groupName: 'book club', category: 'Reading' });
        await create('ana', { groupName: 'Film (35mm)', category: 'Photography' });

        const names = async (query) =>
            (await api('get', `/groups?${query}`).expect(200)).body.items.map((group) => group.groupName);

        expect(await names('category=Reading&sort=name')).toEqual(['book club', 'Zen Readers']);
        expect(await names('search=BOOK')).toEqual(['book club']);
        expect(await names('search=(35')).toEqual(['Film (35mm)']);
        expect(await names('sort=name&limit=2&page=2')).toEqual(['Zen Readers']);

        const { body } = await api('get', '/groups?limit=2').expect(200);
        expect(body).toMatchObject({ total: 3, totalPages: 2, page: 1 });
    });

    it('rejects operator injection and oversized pages', async () => {
        await api('get', '/groups?search=a&search=b').expect(400);
        await api('get', '/groups?limit=5000').expect(400);
    });
});

it('limits writes per user', async () => {
    const limited = makeApi({ writeLimit: 2 });
    await limited('post', '/groups', 'ana').send(validGroup).expect(201);
    await limited('post', '/groups', 'ana').send(validGroup).expect(201);
    await limited('post', '/groups', 'ana').send(validGroup).expect(429);
    await limited('post', '/groups', 'ben').send(validGroup).expect(201);
});

it('only allows known websites through CORS', async () => {
    const good = await api('get', '/').set('Origin', 'https://hobbyhub-19bff.web.app');
    const bad = await api('get', '/').set('Origin', 'https://evil.example');
    expect(good.headers['access-control-allow-origin']).toBe('https://hobbyhub-19bff.web.app');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
});
