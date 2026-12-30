const { v2: cloudinary } = require('cloudinary');
const { z } = require('zod');
const config = require('../config');
const { HttpError } = require('../errors');

const uploadInput = z.object({ kind: z.enum(['group', 'avatar']) });

const SIZES = { group: 'c_limit,w_1600,h_1600', avatar: 'c_limit,w_512,h_512' };

// Signs one upload. The browser sends the file straight to Cloudinary, and any
// change to these settings makes Cloudinary reject it. The secret stays here.
const signUpload = (user, body) => {
    const { cloudName, apiKey, apiSecret } = config.cloudinary;
    if (!cloudName || !apiKey || !apiSecret) {
        throw new HttpError(503, "Image uploads aren't set up yet. Paste an image link instead");
    }
    const { kind } = uploadInput.parse(body);
    const params = {
        allowed_formats: 'jpg,jpeg,png,webp',
        folder: `hobbyhub/${kind}s/${user.uid}`,
        timestamp: Math.floor(Date.now() / 1000),
        transformation: SIZES[kind],
    };
    return {
        uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        fields: {
            ...params,
            api_key: apiKey,
            signature: cloudinary.utils.api_sign_request(params, apiSecret),
        },
    };
};

module.exports = { signUpload };
