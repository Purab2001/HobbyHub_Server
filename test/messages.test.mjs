import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { client, db, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

const api = makeApi();
let groupId;
let url;
const send = (who, text) => api('post', url, who).send({ text });

beforeAll(() => ensureIndexes());
beforeEach(async () => {
    await resetDb();
    groupId = (await api('post', '/groups', 'ana').send(validGroup).expect(201)).body._id;
    await api('post', `/groups/${groupId}/membership`, 'ben').expect(201);
    url = `/groups/${groupId}/messages`;
});
afterAll(() => client.close());

it('keeps chat to members and validates text', async () => {
    await send('ben', 'Hi all').expect(201);
    await send('cara', 'Let me in').expect(403);
    await api('get', url, 'cara').expect(403);
    await api('get', url).expect(401);
    await send('ben', '   ').expect(400);
    const { body } = await api('get', url, 'ana').expect(200);
    expect(body.items.map((m) => m.text)).toEqual(['Hi all']);
    expect(JSON.stringify(body)).not.toContain('@');
});

it('lets authors and moderators delete, but not other members', async () => {
    await api('post', `/groups/${groupId}/membership`, 'cara').expect(201);
    const mine = (await send('ben', 'mine')).body._id;
    await api('delete', `/messages/${mine}`, 'cara').expect(403);
    await api('delete', `/messages/${mine}`, 'ana').expect(204);
    const [item] = (await api('get', url, 'ben')).body.items;
    expect(item).toMatchObject({ deleted: true, text: '' });
});

it('stores one report per person and target', async () => {
    const report = { targetType: 'group', targetId: groupId, reason: 'Spam group' };
    await api('post', '/reports', 'ben').send(report).expect(204);
    await api('post', '/reports', 'ben').send(report).expect(204);
    await api('post', '/reports').send(report).expect(401);
    expect(await db.collection('reports').countDocuments()).toBe(1);
});
