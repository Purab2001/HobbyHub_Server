const { Router } = require('express');
const { getPublicProfile } = require('../services/users');

module.exports = () => {
    const router = Router();

    router.get('/:uid', async (req, res) => {
        res.json(await getPublicProfile(req.params.uid));
    });

    return router;
};
