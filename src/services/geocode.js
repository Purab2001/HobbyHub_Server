const { db } = require('../db');
const { geocoderUrl } = require('../config');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// OpenStreetMap's free search allows one request per second for the whole app,
// so requests take turns through the database and results are remembered.
const takeTurn = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const now = new Date();
        try {
            const taken = await db.collection('locks').updateOne(
                { _id: 'geocoder', freeAt: { $lte: now } },
                { $set: { freeAt: new Date(now.getTime() + 1100) } },
                { upsert: true },
            );
            if (taken.matchedCount || taken.upsertedCount) return true;
        } catch (err) {
            if (err.code !== 11000) throw err;
        }
        await wait(1100);
    }
    return false;
};

// Returns a GeoJSON point, or null. An event is still saved without one.
const geocode = async (address) => {
    if (!geocoderUrl) return null;
    const key = address.trim().toLowerCase();
    try {
        const cached = await db.collection('geocache').findOne({ _id: key });
        if (cached) return cached.point;
        if (!(await takeTurn())) return null;

        const url = `${geocoderUrl}?${new URLSearchParams({ q: address, format: 'jsonv2', limit: '1' })}`;
        const response = await fetch(url, {
            headers: { 'User-Agent': 'HobbyHub/1.0' },
            signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) return null;
        const [match] = await response.json();
        const point = match ? { type: 'Point', coordinates: [Number(match.lon), Number(match.lat)] } : null;
        await db.collection('geocache').updateOne({ _id: key }, { $set: { point } }, { upsert: true });
        return point;
    } catch (err) {
        console.error('Address lookup failed:', err.message);
        return null;
    }
};

module.exports = { geocode };
