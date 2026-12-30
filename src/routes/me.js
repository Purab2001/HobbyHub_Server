const { Router } = require('express');
const { listMemberGroups } = require('../services/groups');
const users = require('../services/users');
const { listMyEvents } = require('../services/events');
const notifications = require('../services/notifications');

module.exports = ({ requireAuth, writeLimiter }) => {
    const router = Router();
    router.use(requireAuth);

    router.get('/', async (req, res) => {
        res.json(await users.getOwnProfile(req.user));
    });

    router.put('/', async (req, res) => {
        res.json(await users.syncUser(req.user));
    });

    router.put('/profile', writeLimiter, async (req, res) => {
        res.json(await users.updateProfile(req.user, req.body));
    });

    router.get('/groups', async (req, res) => {
        const items = await listMemberGroups(req.user.uid);
        res.json({ items, total: items.length });
    });

    router.get('/events', async (req, res) => {
        res.json(await listMyEvents(req.user.uid));
    });

    router.get('/notifications', async (req, res) => {
        res.json(await notifications.listNotifications(req.user.uid));
    });

    router.post('/notifications/read', async (req, res) => {
        await notifications.markAllRead(req.user.uid);
        res.status(204).end();
    });

    return router;
};
