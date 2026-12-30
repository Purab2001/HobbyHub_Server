const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { clientOrigins, trustProxy } = require('./config');
const { createRequireAuth } = require('./middleware/auth');
const { createGeneralLimiter, createWriteLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const groupRoutes = require('./routes/groups');
const meRoutes = require('./routes/me');
const userRoutes = require('./routes/users');
const uploadRoutes = require('./routes/uploads');
const eventRoutes = require('./routes/events');
const cronRoutes = require('./routes/cron');
const messageRoutes = require('./routes/messages');
const reportRoutes = require('./routes/reports');

// Tests pass their own verifyToken and writeLimit; the real app uses the defaults.
const createApp = ({ verifyToken, writeLimit } = {}) => {
    const app = express();
    const requireAuth = createRequireAuth(verifyToken);
    const writeLimiter = createWriteLimiter(writeLimit);

    app.set('trust proxy', trustProxy);
    app.use(helmet());
    app.use(cors({ origin: clientOrigins }));
    app.use(createGeneralLimiter());
    app.use(express.json({ limit: '50kb' }));

    app.get('/', (req, res) => {
        res.json({ name: 'HobbyHub API', status: 'ok' });
    });
    app.use('/groups', groupRoutes({ requireAuth, writeLimiter }));
    app.use('/me', meRoutes({ requireAuth, writeLimiter }));
    app.use('/users', userRoutes());
    app.use('/events', eventRoutes({ requireAuth, writeLimiter }));
    app.use('/cron', cronRoutes());
    app.use('/reports', reportRoutes({ requireAuth, writeLimiter }));
    app.use(messageRoutes({ requireAuth }));
    app.use('/uploads', uploadRoutes({ requireAuth, writeLimiter }));

    app.use(notFound);
    app.use(errorHandler);
    return app;
};

module.exports = createApp;
