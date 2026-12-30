const { timingSafeEqual } = require('node:crypto');
const { Router } = require('express');
const { cronSecret } = require('../config');
const { sendReminders } = require('../services/events');

const matches = (given) => {
    const expected = Buffer.from(`Bearer ${cronSecret}`);
    const actual = Buffer.from(given);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
};

module.exports = () => {
    const router = Router();

    // Vercel calls this once a day with the CRON_SECRET.
    router.get('/reminders', async (req, res) => {
        if (!cronSecret || !matches(req.get('authorization') || '')) {
            return res.status(401).json({ message: 'Not allowed' });
        }
        res.json(await sendReminders());
    });

    return router;
};
