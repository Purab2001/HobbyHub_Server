// Vercel detects an Express entry point by this import, so keep it here.
require('express');
const { createServer } = require('node:http');
const { port, dbName, LIVE_DB } = require('./src/config');
const { ensureIndexes } = require('./src/db');
const createApp = require('./src/createApp');
const { attachRealtime } = require('./src/realtime');

const server = createServer(createApp());
// Socket.IO shares the server, so live updates use the same address as the API.
attachRealtime(server);

// Vercel imports the exported server; `npm start` runs this file directly.
if (require.main === module) {
    server.listen(port, async () => {
        console.log(`Server is running on http://localhost:${port} (database: ${dbName})`);
        // The live database only changes through scripts/migrate.js.
        if (dbName !== LIVE_DB) {
            await ensureIndexes().catch((err) => console.error('Could not create indexes:', err.message));
        }
    });
}

module.exports = server;
