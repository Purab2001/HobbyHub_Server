const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const messages = require('../services/messages');

module.exports = ({ requireAuth }) => {
    const router = Router();
    // Chat is quicker than other writes, so it has its own allowance.
    const chatLimiter = rateLimit({
        windowMs: 60 * 1000,
        limit: 30,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        keyGenerator: (req) => `chat:${req.user.uid}`,
        message: { message: "You're sending messages too quickly" },
    });

    for (const kind of ['group', 'event']) {
        router.get(`/${kind}s/:id/messages`, requireAuth, async (req, res) => {
            res.json(await messages.listMessages(req.user, kind, req.params.id, req.query.before));
        });
        router.post(`/${kind}s/:id/messages`, requireAuth, chatLimiter, async (req, res) => {
            res.status(201).json(await messages.sendMessage(req.user, kind, req.params.id, req.body));
        });
    }

    router.delete('/messages/:id', requireAuth, chatLimiter, async (req, res) => {
        await messages.deleteMessage(req.user, req.params.id);
        res.status(204).end();
    });

    return router;
};
