import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { client, db, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

// The same copy of the settings the app itself reads.
const config = createRequire(import.meta.url)('../src/config.js');
const api = makeApi();
beforeAll(() => ensureIndexes());
beforeEach(resetDb);
afterAll(() => client.close());

it('saves a profile and shows it publicly without the email', async () => {
    await api('put', '/me/profile', 'ana')
        .send({ bio: ' Hiker ', city: 'Dhaka', interests: ['Hiking', 'Hiking'], email: 'x@y.z', uid: 'ben' })
        .expect(200);
    await api('post', '/groups', 'ana').send(validGroup).expect(201);

    const res = await api('get', '/users/ana').expect(200);
    expect(res.body).toMatchObject({ name: 'Ana', bio: 'Hiker', city: 'Dhaka', interests: ['Hiking'] });
    expect(res.body.groups.map((g) => g.role)).toEqual(['owner']);
    expect(res.text).not.toContain('@');
    await api('get', '/users/ben').expect(404);
});

it('validates profiles', async () => {
    await api('put', '/me/profile', 'ana').send({ interests: ['Skydiving'] }).expect(400);
    await api('put', '/me/profile', 'ana').send({ bio: 'x'.repeat(501) }).expect(400);
    await api('put', '/me/profile').send({}).expect(401);
});

it('lists an older group for its owner once claimed, counted once', async () => {
    await db.collection('groups').insertOne({ ...validGroup, creatorEmail: 'ana@example.com' });
    await api('put', '/me', 'ana').expect(200);
    await api('put', '/me', 'ana').expect(200);
    const { body } = await api('get', '/me/groups', 'ana').expect(200);
    expect(body.items[0]).toMatchObject({ role: 'owner', memberCount: 1 });
});

it('keeps uploads off without Cloudinary keys', async () => {
    Object.assign(config.cloudinary, { cloudName: '', apiKey: '', apiSecret: '' });
    const res = await api('post', '/uploads/signature', 'ana').send({ kind: 'group' }).expect(503);
    expect(res.body.message).toContain('image link');
});

it('signs uploads into the user’s own folder without revealing the secret', async () => {
    Object.assign(config.cloudinary, { cloudName: 'demo', apiKey: 'key', apiSecret: 'top-secret' });
    await api('post', '/uploads/signature').send({ kind: 'group' }).expect(401);
    await api('post', '/uploads/signature', 'ana').send({ kind: 'video' }).expect(400);
    const res = await api('post', '/uploads/signature', 'ana').send({ kind: 'avatar', folder: 'elsewhere' }).expect(200);
    expect(res.body.fields).toMatchObject({ folder: 'hobbyhub/avatars/ana', allowed_formats: 'jpg,jpeg,png,webp' });
    expect(res.body.fields.signature).toMatch(/^[a-f\d]{40}$/);
    expect(res.text).not.toContain('top-secret');
});
