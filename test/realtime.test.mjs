import { createServer } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import realtime from '../src/realtime.js';
import createApp from '../src/createApp.js';
import { client, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

const api = makeApi();
const verifyToken = async (token) => {
    if (!['ana', 'ben', 'cara'].includes(token)) throw new Error('bad token');
    return { uid: token, name: token };
};

const servers = [];
const sockets = [];
let urls;
let groupId;

// Two servers on one database stand in for two Vercel instances. Only the
// second one handles sockets for "ben", so updates must cross between them.
const start = async () => {
    const server = createServer(createApp({ verifyToken }));
    const io = realtime.attachRealtime(server, { verifyToken });
    await new Promise((resolve) => server.listen(0, resolve));
    servers.push(io);
    return `http://localhost:${server.address().port}`;
};

const open = (url, token) => {
    const socket = connect(url, { transports: ['websocket'], auth: { token }, reconnection: false });
    sockets.push(socket);
    return new Promise((resolve, reject) => {
        socket.on('connect', () => resolve(socket));
        socket.on('connect_error', reject);
    });
};
const join = (socket, type, id) => socket.timeout(3000).emitWithAck('join', { type, id });
const next = (socket, event, ms = 4000) =>
    new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), ms);
        socket.once(event, (payload) => {
            clearTimeout(timer);
            resolve(payload ?? {});
        });
    });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
    await ensureIndexes();
    // Server B is started last, so REST writes below publish through it.
    urls = [await start(), await start()];
    await pause(1500);
});
beforeEach(async () => {
    await resetDb();
    groupId = (await api('post', '/groups', 'ana').send(validGroup).expect(201)).body._id;
    await api('post', `/groups/${groupId}/membership`, 'ben').expect(201);
});
afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    for (const io of servers) await io.close();
    await client.close();
});

it('refuses people who are not signed in', async () => {
    await expect(open(urls[0], 'nobody')).rejects.toThrow('Please sign in');
});

it('only lets members into a group room', async () => {
    const cara = await open(urls[0], 'cara');
    expect(await join(cara, 'group', groupId)).toEqual({ ok: false });
    const ben = await open(urls[0], 'ben');
    expect(await join(ben, 'group', groupId)).toEqual({ ok: true });
    expect(await join(ben, 'group', 'nonsense')).toEqual({ ok: false });
});

it('carries updates and typing between instances, and stops after removal', async () => {
    const onA = await open(urls[0], 'ben');
    const onB = await open(urls[1], 'ana');
    await join(onA, 'group', groupId);
    await join(onB, 'group', groupId);

    const changed = next(onA, 'messages:changed');
    await api('post', `/groups/${groupId}/messages`, 'ana').send({ text: 'Hello' }).expect(201);
    expect(await changed).toEqual({ room: `group:${groupId}` });

    const typing = next(onA, 'typing');
    onB.emit('typing', { type: 'group', id: groupId });
    expect((await typing)?.uid).toBe('ana');

    const removed = next(onA, 'membership:changed');
    await api('delete', `/groups/${groupId}/members/ben`, 'ana').expect(204);
    expect(await removed).not.toBeNull();
    await pause(500);
    const after = next(onA, 'messages:changed', 1500);
    await api('post', `/groups/${groupId}/messages`, 'ana').send({ text: 'Members only' }).expect(201);
    expect(await after).toBeNull();
}, 30000);
