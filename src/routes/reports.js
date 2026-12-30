const { Router } = require('express');
const { z } = require('zod');
const { db } = require('../db');

const reportInput = z.object({
    targetType: z.enum(['message', 'group', 'event', 'user']),
    targetId: z.string().trim().min(1).max(128),
    reason: z.string().trim().min(3, 'Say what is wrong').max(500),
});

module.exports = ({ requireAuth, writeLimiter }) => {
    const router = Router();

    router.post('/', requireAuth, writeLimiter, async (req, res) => {
        const { targetType, targetId, reason } = reportInput.parse(req.body);
        // Reporting the same thing again updates the earlier report.
        await db.collection('reports').updateOne(
            { reporter: req.user.uid, targetType, targetId },
            { $set: { reason, status: 'open', createdAt: new Date() } },
            { upsert: true },
        );
        res.status(204).end();
    });

    return router;
};
