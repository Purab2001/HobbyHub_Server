import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import time from '../src/services/time.js';
// The same copy of the module that the app loads, so it can be replaced below.
const geocoding = createRequire(import.meta.url)('../src/services/geocode.js');
import { client, db, ensureIndexes, makeApi, resetDb, validGroup } from './helpers.mjs';

const api = makeApi();
let groupId;

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const valid = () => ({
    title: 'Morning walk', venue: 'Ramna Park', startsAt: `${day(10)}T09:00`, endsAt: `${day(10)}T11:00`,
    timezone: 'Asia/Dhaka', capacity: 1,
});
const create = async (changes) =>
    (await api('post', `/groups/${groupId}/events`, 'ana').send({ ...valid(), ...changes }).expect(201)).body;
const rsvp = (who, id) => api('post', `/events/${id}/rsvp`, who);
const statusOf = async (who, id) => (await api('get', `/events/${id}/rsvp`, who)).body.status;
const notices = async (who) => (await api('get', '/me/notifications', who)).body;

beforeAll(() => ensureIndexes());
beforeEach(async () => {
    await resetDb();
    groupId = (await api('post', '/groups', 'ana').send(validGroup).expect(201)).body._id;
    await api('post', `/groups/${groupId}/membership`, 'ben').expect(201);
    await api('post', `/groups/${groupId}/membership`, 'cara').expect(201);
});
afterAll(() => client.close());

it('converts clock times using the timezone, including daylight saving', () => {
    expect(time.toUtc('2027-01-20T09:00', 'Asia/Dhaka').toISOString()).toBe('2027-01-20T03:00:00.000Z');
    expect(time.toUtc('2027-07-01T09:00', 'America/New_York').toISOString()).toBe('2027-07-01T13:00:00.000Z');
    expect(time.toUtc('2027-01-01T09:00', 'America/New_York').toISOString()).toBe('2027-01-01T14:00:00.000Z');
});

describe('managing events', () => {
    it('is limited to owners and moderators', async () => {
        await api('post', `/groups/${groupId}/events`, 'ben').send(valid()).expect(403);
        await api('patch', `/groups/${groupId}/members/ben`, 'ana').send({ role: 'moderator' }).expect(204);
        const { _id } = (await api('post', `/groups/${groupId}/events`, 'ben').send(valid()).expect(201)).body;
        await api('put', `/events/${_id}`, 'cara').send(valid()).expect(403);
        await api('post', `/events/${_id}/cancel`, 'cara').expect(403);
    });

    it('validates times and timezones', async () => {
        for (const bad of [{ endsAt: `${day(10)}T08:00` }, { startsAt: `${day(-1)}T09:00` }, { timezone: 'Mars/Base' }, { capacity: 0 }]) {
            await api('post', `/groups/${groupId}/events`, 'ana').send({ ...valid(), ...bad }).expect(400);
        }
    });

    it('stores UTC and keeps the local time', async () => {
        const event = await create();
        expect(event.startsAt).toBe(`${day(10)}T03:00:00.000Z`);
        expect(event.localStart).toBe(`${day(10)}T09:00`);
    });
});

describe('RSVPs', () => {
    it('gives the last place to one person and waitlists the other', async () => {
        const { _id } = await create();
        const results = await Promise.all([rsvp('ben', _id), rsvp('cara', _id)]);
        expect(results.map((r) => r.body.status).sort()).toEqual(['going', 'waitlisted']);
        expect((await api('get', `/events/${_id}`)).body.goingCount).toBe(1);
        await rsvp('ben', _id).expect(409);
        expect((await api('get', `/events/${_id}`)).body.goingCount).toBe(1);
    });

    it('moves the first waiting person up and tells them', async () => {
        const { _id } = await create();
        await rsvp('ben', _id).expect(201);
        await rsvp('cara', _id).expect(201);
        await api('delete', `/events/${_id}/rsvp`, 'ben').expect(204);
        expect(await statusOf('cara', _id)).toBe('going');
        expect((await notices('cara')).items[0].type).toBe('promoted');
    });

    it('frees the place when someone leaves the group', async () => {
        const { _id } = await create();
        await rsvp('ben', _id);
        await rsvp('cara', _id);
        await api('delete', `/groups/${groupId}/membership`, 'ben').expect(204);
        expect(await statusOf('cara', _id)).toBe('going');
        expect((await api('get', `/events/${_id}`)).body.goingCount).toBe(1);
    });

    it('promotes on a bigger capacity and refuses a capacity below those going', async () => {
        const { _id } = await create();
        await rsvp('ben', _id);
        await rsvp('cara', _id);
        const { body } = await api('put', `/events/${_id}`, 'ana').send({ ...valid(), capacity: 5 }).expect(200);
        expect(body.goingCount).toBe(2);
        await api('put', `/events/${_id}`, 'ana').send({ ...valid(), capacity: 1 }).expect(409);
    });

    it('needs group membership and an open event', async () => {
        const { _id } = await create();
        await api('delete', `/groups/${groupId}/membership`, 'cara');
        await rsvp('cara', _id).expect(403);
        await rsvp(undefined, _id).expect(401);
        await api('post', `/events/${_id}/cancel`, 'ana').expect(200);
        await rsvp('ben', _id).expect(409);
    });
});

it('finds upcoming events by category and distance', async () => {
    const near = await create({ title: 'Near' });
    const far = await create({ title: 'Far' });
    const point = (lng, lat) => ({ location: { type: 'Point', coordinates: [lng, lat] } });
    await db.collection('events').updateOne({ title: 'Near' }, { $set: point(90.4, 23.73) });
    await db.collection('events').updateOne({ title: 'Far' }, { $set: point(91.8, 22.35) });

    const titles = async (query) => (await api('get', `/events?${query}`).expect(200)).body.items.map((e) => e.title);
    expect(await titles('lat=23.75&lng=90.39&radius=10')).toEqual(['Near']);
    expect((await titles('category=Hiking')).sort()).toEqual(['Far', 'Near']);
    expect(await titles('category=Cooking')).toEqual([]);
    expect(await titles(`from=${day(20)}`)).toEqual([]);
    await api('post', `/events/${far._id}/cancel`, 'ana');
    expect(await titles('')).toEqual([near.title]);
});

it('announces new events and sends each reminder once', async () => {
    const { _id } = await create({ startsAt: `${day(1)}T09:00`, endsAt: `${day(1)}T10:00`, timezone: 'UTC' });
    expect((await notices('ben')).unread).toBe(1);
    await rsvp('ben', _id);
    await db.collection('events').updateOne({}, { $set: { startsAt: new Date(Date.now() + 3600000) } });
    const run = () => api('get', '/cron/reminders').set('Authorization', 'Bearer test-cron-secret').expect(200);
    expect((await run()).body.sent).toBe(1);
    expect((await run()).body.sent).toBe(0);
    await api('get', '/cron/reminders').expect(401);
    await api('post', '/me/notifications/read', 'ben').expect(204);
    expect((await notices('ben')).unread).toBe(0);
});

it('removes events and replies with the group', async () => {
    const { _id } = await create();
    await rsvp('ben', _id);
    await api('delete', `/groups/${groupId}`, 'ana').expect(204);
    expect(await db.collection('events').countDocuments()).toBe(0);
    expect(await db.collection('rsvps').countDocuments()).toBe(0);
});

it('filters by the day where the event happens', async () => {
    // 05:00 in Dhaka is still the previous day in UTC.
    await create({ startsAt: `${day(10)}T05:00`, endsAt: `${day(10)}T07:00`, timezone: 'asia/dhaka' });
    const total = async (query) => (await api('get', `/events?${query}`).expect(200)).body.total;
    expect(await total(`from=${day(10)}&to=${day(10)}`)).toBe(1);
    expect(await total(`to=${day(9)}`)).toBe(0);
    expect(await total(`from=${day(11)}`)).toBe(0);
});

it('saves no event if the group is deleted during the address lookup', async () => {
    const lookup = vi.spyOn(geocoding, 'geocode').mockImplementationOnce(async () => {
        await api('delete', `/groups/${groupId}`, 'ana').expect(204);
        return null;
    });
    await api('post', `/groups/${groupId}/events`, 'ana').send(valid()).expect(404);
    expect(await db.collection('events').countDocuments()).toBe(0);
    lookup.mockRestore();
});

it('leaves no place behind when an RSVP and a removal happen together', async () => {
    for (let round = 0; round < 8; round += 1) {
        const { _id } = await create();
        await Promise.all([rsvp('ben', _id), api('delete', `/groups/${groupId}/members/ben`, 'ana')]);
        expect(await db.collection('rsvps').countDocuments({ uid: 'ben' })).toBe(0);
        expect((await api('get', `/events/${_id}`)).body.goingCount).toBe(0);
        await api('post', `/groups/${groupId}/membership`, 'ben').expect(201);
    }
});
