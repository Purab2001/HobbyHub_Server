const { Router } = require('express');
const events = require('../services/events');

module.exports = ({ requireAuth, writeLimiter }) => {
    const router = Router();
    const write = [requireAuth, writeLimiter];

    router.get('/', async (req, res) => {
        res.json(await events.discoverEvents(req.query));
    });

    router.get('/:id', async (req, res) => {
        res.json(await events.getEvent(req.params.id));
    });

    router.put('/:id', write, async (req, res) => {
        res.json(await events.updateEvent(req.user, req.params.id, req.body));
    });

    router.post('/:id/cancel', write, async (req, res) => {
        res.json(await events.cancelEvent(req.user, req.params.id));
    });

    router.get('/:id/attendees', async (req, res) => {
        res.json(await events.listAttendees(req.params.id));
    });

    router.get('/:id/rsvp', requireAuth, async (req, res) => {
        res.json(await events.getRsvp(req.user, req.params.id));
    });

    router.post('/:id/rsvp', write, async (req, res) => {
        res.status(201).json(await events.rsvp(req.user, req.params.id));
    });

    router.delete('/:id/rsvp', write, async (req, res) => {
        await events.cancelRsvp(req.user, req.params.id);
        res.status(204).end();
    });

    return router;
};
