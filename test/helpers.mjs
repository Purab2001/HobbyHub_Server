import request from 'supertest';
import createApp from '../src/createApp.js';
import database from '../src/db.js';

export const { db, client, ensureIndexes } = database;

export const people = {
    ana: { uid: 'ana', email: 'ana@example.com', email_verified: true, name: 'Ana' },
    cara: { uid: 'cara', email: 'cara@example.com', email_verified: true, name: 'Cara' },
    ben: { uid: 'ben', email: 'ben@example.com', email_verified: true, name: 'Ben' },
    unverified: { uid: 'eve', email: 'ana@example.com', email_verified: false, name: 'Eve' },
};

const verifyToken = async (token) => {
    if (!people[token]) throw new Error('bad token');
    return people[token];
};

export const makeApi = (options) => {
    const app = createApp({ verifyToken, writeLimit: 1000, ...options });
    return (method, path, as) => {
        const req = request(app)[method](path);
        return as ? req.set('Authorization', `Bearer ${as}`) : req;
    };
};

export const validGroup = {
    groupName: 'Weekend Hikers',
    category: 'Hiking',
    description: 'Easy trails every Saturday',
    location: 'Dhaka',
    maxMembers: 20,
    startDate: '2027-01-15',
    imageUrl: '',
};

export const resetDb = async () => {
    if (db.databaseName !== 'hobbyhub_test') throw new Error('Refusing to clear a non-test database');
    await Promise.all(
        ['groups', 'memberships', 'users', 'rateLimits', 'events', 'rsvps', 'notifications', 'messages', 'reports'].map((name) => db.collection(name).deleteMany({})),
    );
};
