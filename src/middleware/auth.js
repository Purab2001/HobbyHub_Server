const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { firebaseProjectId } = require('../config');
const { HttpError } = require('../errors');

// Verifying ID tokens only needs the project ID, not a service account key.
const verifyFirebaseToken = (token) => {
    const app = getApps()[0] || initializeApp({ projectId: firebaseProjectId });
    return getAuth(app).verifyIdToken(token);
};

const createRequireAuth = (verifyToken = verifyFirebaseToken) => async (req, res, next) => {
    const [scheme, token] = (req.get('authorization') || '').split(' ');
    if (scheme !== 'Bearer' || !token) {
        throw new HttpError(401, 'Please sign in to continue');
    }

    let decoded;
    try {
        decoded = await verifyToken(token);
    } catch {
        throw new HttpError(401, 'Your session has expired. Please sign in again');
    }

    req.user = {
        uid: decoded.uid,
        email: decoded.email || null,
        emailVerified: decoded.email_verified === true,
        name: decoded.name || '',
        photo: decoded.picture || '',
    };
    next();
};

module.exports = { createRequireAuth, verifyFirebaseToken };
