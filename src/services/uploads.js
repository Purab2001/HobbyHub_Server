const { v2: cloudinary } = require('cloudinary');
const { z } = require('zod');
const config = require('../config');
const { HttpError } = require('../errors');

// Vercel refuses request bodies over 4.5 MB, so this stays under it.
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SIZES = { group: 'c_limit,w_1600,h_1600', avatar: 'c_limit,w_512,h_512' };
const kindInput = z.enum(['group', 'avatar']);

// The file comes through this server, so the size limit can't be skipped.
const uploadImage = async (user, kind, file) => {
    const { cloudName, apiKey, apiSecret } = config.cloudinary;
    if (!cloudName || !apiKey || !apiSecret) {
        throw new HttpError(503, "Image uploads aren't set up yet. Paste an image link instead");
    }
    const folder = `hobbyhub/${kindInput.parse(kind)}s/${user.uid}`;
    if (!Buffer.isBuffer(file) || !file.length) throw new HttpError(400, 'Choose a JPG, PNG or WebP image');

    const options = {
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        folder,
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        transformation: SIZES[kind],
    };
    try {
        const result = await new Promise((resolve, reject) => {
            cloudinary.uploader
                .upload_stream(options, (err, saved) => (err ? reject(err) : resolve(saved)))
                .end(file);
        });
        return { url: result.secure_url };
    } catch (err) {
        console.error('Image upload failed:', err.message);
        throw new HttpError(502, "The image couldn't be uploaded. Please try again");
    }
};

module.exports = { uploadImage, MAX_BYTES, TYPES };
