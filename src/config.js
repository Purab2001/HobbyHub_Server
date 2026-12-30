require('dotenv').config({ quiet: true });

const LIVE_DB = 'hobbyhub';
const isProduction = process.env.VERCEL_ENV === 'production';

if (process.env.VERCEL && process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    // The emulator setting makes firebase-admin accept unsigned tokens.
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST must never be set on Vercel');
}

const defaultOrigins = [
    'https://hobbyhub-19bff.web.app',
    'https://hobbyhub-19bff.firebaseapp.com',
    ...(isProduction ? [] : ['http://localhost:5173']),
];

module.exports = {
    LIVE_DB,
    port: process.env.PORT || 3000,
    // Only the production deployment uses the live database by default.
    // Local runs and Vercel previews get the development one.
    dbName: process.env.DB_NAME || (isProduction ? LIVE_DB : 'hobbyhub_dev'),
    mongoUri:
        process.env.MONGODB_URI ||
        `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@hobbyhub.puafbbd.mongodb.net/?retryWrites=true&w=majority&appName=HobbyHub`,
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID || 'hobbyhub-19bff',
    clientOrigins: process.env.CLIENT_ORIGINS
        ? process.env.CLIENT_ORIGINS.split(',').map((origin) => origin.trim())
        : defaultOrigins,
    // Set to an empty string to turn address lookup off.
    geocoderUrl: process.env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/search',
    cronSecret: process.env.CRON_SECRET || '',
    // Image uploads stay off until all three are set.
    cloudinary: {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
        apiKey: process.env.CLOUDINARY_API_KEY || '',
        apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    },
    trustProxy: process.env.VERCEL ? 1 : false,
};
