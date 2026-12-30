// Services announce changes here after saving them. The realtime layer, when
// attached, forwards them to open pages. Without it, nothing is lost.
let emitter = () => {};
let evictor = () => {};

const setEmitter = (fn) => {
    emitter = fn;
};

const setEvictor = (fn) => {
    evictor = fn;
};

const safely = (fn) => {
    try {
        fn();
    } catch (err) {
        console.error('Could not publish a live update:', err.message);
    }
};

const publish = (room, event, payload) => safely(() => emitter(room, event, payload));

// Removes someone's open connections from rooms they may no longer see.
const evict = (uid, rooms) => safely(() => evictor(uid, rooms));

module.exports = { publish, evict, setEmitter, setEvictor };
