// Live updates. Everything is saved through the REST API first; sockets only
// tell open pages that something changed, so a dropped connection loses nothing.
const { ObjectId } = require('mongodb');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/mongo-adapter');
const { db } = require('./db');
const { clientOrigins } = require('./config');
const { verifyFirebaseToken } = require('./middleware/auth');
const { setEmitter, setEvictor } = require('./publish');

const isId = (value) => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);

// Chat rooms are for group members. An event belongs to its group.
const canJoin = async (uid, type, id) => {
    if (!isId(id) || (type !== 'group' && type !== 'event')) return false;
    let groupId = new ObjectId(id);
    if (type === 'event') {
        const event = await db.collection('events').findOne({ _id: groupId });
        if (!event) return false;
        groupId = event.groupId;
    }
    return Boolean(await db.collection('memberships').findOne({ groupId, uid }));
};

const attachRealtime = (server, { verifyToken = verifyFirebaseToken } = {}) => {
    const io = new Server(server, {
        cors: { origin: clientOrigins },
        transports: ['websocket'],
        serveClient: false,
        maxHttpBufferSize: 10_000,
    });
    // Shares events between server instances through MongoDB.
    io.adapter(createAdapter(db.collection('socketEvents'), { addCreatedAtField: true }));

    setEmitter((room, event, payload) => io.to(room).emit(event, payload));
    setEvictor((uid, rooms) => io.in(`user:${uid}`).socketsLeave(rooms));

    io.use(async (socket, next) => {
        try {
            const decoded = await verifyToken(socket.handshake.auth?.token);
            const person = await db.collection('users').findOne({ uid: decoded.uid });
            socket.data = { uid: decoded.uid, name: person?.name || decoded.name || 'Member' };
            next();
        } catch {
            next(new Error('Please sign in'));
        }
    });

    io.on('connection', (socket) => {
        const { uid, name } = socket.data;
        socket.join(`user:${uid}`);

        socket.on('join', async (target, ack) => {
            const reply = typeof ack === 'function' ? ack : () => {};
            try {
                const { type, id } = target || {};
                if (!(await canJoin(uid, type, id))) return reply({ ok: false });
                await socket.join(`${type}:${id}`);
                reply({ ok: true });
            } catch (err) {
                console.error('Could not join a room:', err.message);
                reply({ ok: false });
            }
        });

        socket.on('leave', (target) => {
            const { type, id } = target || {};
            if ((type === 'group' || type === 'event') && isId(id)) socket.leave(`${type}:${id}`);
        });

        let lastTyping = 0;
        socket.on('typing', (target) => {
            const room = `${target?.type}:${target?.id}`;
            if (!socket.rooms.has(room) || Date.now() - lastTyping < 1000) return;
            lastTyping = Date.now();
            socket.to(room).emit('typing', { room, uid, name });
        });
    });

    return io;
};

module.exports = { attachRealtime };
