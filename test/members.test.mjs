import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { client, db, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

const api = makeApi();
let id;

const join = (who) => api('post', `/groups/${id}/membership`, who);
const count = async () => (await api('get', `/groups/${id}`)).body.memberCount;
const roleOf = async (who) => (await api('get', `/groups/${id}/membership`, who)).body.role;

beforeAll(() => ensureIndexes());
beforeEach(async () => {
    await resetDb();
    id = (await api('post', '/groups', 'ana').send(validGroup).expect(201)).body._id;
});
afterAll(() => client.close());

describe('joining and leaving', () => {
    it('counts the owner as the first member', async () => {
        expect(await count()).toBe(1);
        expect(await roleOf('ana')).toBe('owner');
    });

    it('saves a join and a leave', async () => {
        await join('ben').expect(201);
        expect([await count(), await roleOf('ben')]).toEqual([2, 'member']);
        await join('ben').expect(409);
        expect(await count()).toBe(2);
        await api('delete', `/groups/${id}/membership`, 'ben').expect(204);
        expect([await count(), await roleOf('ben')]).toEqual([1, null]);
        await api('delete', `/groups/${id}/membership`, 'ben').expect(404);
        expect(await count()).toBe(1);
    });

    it('needs a sign-in', async () => {
        await api('post', `/groups/${id}/membership`).expect(401);
    });

    it('gives the last spot to only one person', async () => {
        await api('put', `/groups/${id}`, 'ana').send({ ...validGroup, maxMembers: 2 }).expect(200);
        const results = await Promise.all([join('ben'), join('cara')]);
        expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
        expect(await count()).toBe(2);
        expect(await db.collection('memberships').countDocuments()).toBe(2);
    });

    it('still lets people join after the start date', async () => {
        await db.collection('groups').updateOne({}, { $set: { startDate: '2020-01-01' } });
        await join('ben').expect(201);
        expect(await count()).toBe(2);
    });

    it('stops the owner leaving, and the limit dropping below the member count', async () => {
        await api('delete', `/groups/${id}/membership`, 'ana').expect(409);
        await join('ben').expect(201);
        await api('put', `/groups/${id}`, 'ana').send({ ...validGroup, maxMembers: 1 }).expect(409);
    });

    it('removes memberships with the group', async () => {
        await join('ben');
        await api('delete', `/groups/${id}`, 'ana').expect(204);
        expect(await db.collection('memberships').countDocuments()).toBe(0);
    });
});

describe('roles', () => {
    beforeEach(async () => {
        await join('ben').expect(201);
        await join('cara').expect(201);
    });
    const setRole = (as, uid, role) => api('patch', `/groups/${id}/members/${uid}`, as).send({ role });
    const remove = (as, uid) => api('delete', `/groups/${id}/members/${uid}`, as);

    it('lets only the owner change roles, and never to owner', async () => {
        await setRole('ben', 'cara', 'moderator').expect(403);
        await setRole('ana', 'ben', 'owner').expect(400);
        await setRole('ana', 'ana', 'member').expect(400);
        await setRole('ana', 'ben', 'moderator').expect(204);
        expect(await roleOf('ben')).toBe('moderator');
    });

    it('limits who can remove whom', async () => {
        await remove('ben', 'cara').expect(403);
        await setRole('ana', 'ben', 'moderator');
        await remove('ben', 'ana').expect(403);
        await setRole('ana', 'cara', 'moderator');
        await remove('ben', 'cara').expect(403);
        await setRole('ana', 'cara', 'member');
        await remove('ben', 'cara').expect(204);
        await remove('ana', 'ben').expect(204);
        expect(await count()).toBe(1);
    });

    it('transfers ownership to a member only', async () => {
        const transfer = (as, uid) => api('post', `/groups/${id}/owner`, as).send({ uid });
        await transfer('ben', 'ben').expect(403);
        await transfer('ana', 'nobody').expect(404);
        await transfer('ana', 'ben').expect(204);
        const { body } = await api('get', `/groups/${id}`);
        expect(body).toMatchObject({ ownerUid: 'ben', createdBy: 'Ben', memberCount: 3 });
        expect([await roleOf('ana'), await roleOf('ben')]).toEqual(['moderator', 'owner']);
        await api('delete', `/groups/${id}`, 'ana').expect(403);
        await api('delete', `/groups/${id}/membership`, 'ana').expect(204);
    });

    it('lists members with the owner first and no emails', async () => {
        const res = await api('get', `/groups/${id}/members`).expect(200);
        expect(res.body.items.map((m) => [m.name, m.role])).toEqual([['Ana', 'owner'], ['Ben', 'member'], ['Cara', 'member']]);
        expect(res.text).not.toContain('@');
    });
});
