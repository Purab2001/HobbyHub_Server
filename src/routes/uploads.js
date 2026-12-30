const { Router } = require('express');
const { signUpload } = require('../services/uploads');

module.exports = ({ requireAuth, writeLimiter }) => {
    const router = Router();

    router.post('/signature', requireAuth, writeLimiter, (req, res) => {
        res.json(signUpload(req.user, req.body));
    });

    return router;
};
