const express = require('express');
const { Router } = require('express');
const { uploadImage, MAX_BYTES, TYPES } = require('../services/uploads');
const { HttpError } = require('../errors');

const readImage = express.raw({ type: TYPES, limit: MAX_BYTES });

const tooLarge = (err, req, res, next) =>
    next(err.type === 'entity.too.large' ? new HttpError(413, 'Choose an image smaller than 4 MB') : err);

module.exports = ({ requireAuth, writeLimiter }) => {
    const router = Router();

    // Sign-in and the rate limit are checked before the file is read.
    router.post('/:kind', requireAuth, writeLimiter, readImage, tooLarge, async (req, res) => {
        res.status(201).json(await uploadImage(req.user, req.params.kind, req.body));
    });

    return router;
};
