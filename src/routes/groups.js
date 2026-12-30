const { Router } = require('express');
const { z } = require('zod');
const groups = require('../services/groups');
const members = require('../services/members');
const events = require('../services/events');

const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) });
const uid = z.string({ error: 'Choose a member' }).min(1).max(128);
const roleInput = z.object({ role: z.enum(['moderator', 'member']) });
const transferInput = z.object({ uid });

module.exports = ({ requireAuth, writeLimiter }) => {
    const router = Router();
    const write = [requireAuth, writeLimiter];

    router.get('/', async (req, res) => {
        res.json(await groups.listGroups(req.query));
    });

    router.get('/:id', async (req, res) => {
        res.json(await groups.getGroup(req.params.id));
    });

    router.post('/', write, async (req, res) => {
        res.status(201).json(await groups.createGroup(req.user, req.body));
    });

    router.put('/:id', write, async (req, res) => {
        res.json(await groups.updateGroup(req.user, req.params.id, req.body));
    });

    router.delete('/:id', write, async (req, res) => {
        await groups.deleteGroup(req.user, req.params.id);
        res.status(204).end();
    });

    router.get('/:id/members', async (req, res) => {
        const { page } = pageQuery.parse(req.query);
        res.json(await members.listMembers(req.params.id, page));
    });

    router.get('/:id/membership', requireAuth, async (req, res) => {
        res.json(await members.getMembership(req.user, req.params.id));
    });

    router.post('/:id/membership', write, async (req, res) => {
        res.status(201).json(await members.join(req.user, req.params.id));
    });

    router.delete('/:id/membership', write, async (req, res) => {
        await members.leave(req.user, req.params.id);
        res.status(204).end();
    });

    router.patch('/:id/members/:uid', write, async (req, res) => {
        const { role } = roleInput.parse(req.body);
        await members.setRole(req.user, req.params.id, req.params.uid, role);
        res.status(204).end();
    });

    router.delete('/:id/members/:uid', write, async (req, res) => {
        await members.removeMember(req.user, req.params.id, req.params.uid);
        res.status(204).end();
    });

    router.post('/:id/owner', write, async (req, res) => {
        const body = transferInput.parse(req.body);
        await members.transferOwnership(req.user, req.params.id, body.uid);
        res.status(204).end();
    });

    router.get('/:id/events', async (req, res) => {
        res.json(await events.listGroupEvents(req.params.id, req.query.when));
    });

    router.post('/:id/events', write, async (req, res) => {
        res.status(201).json(await events.createEvent(req.user, req.params.id, req.body));
    });

    return router;
};
