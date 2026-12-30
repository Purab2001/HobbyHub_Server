const { ZodError } = require('zod');

const notFound = (req, res) => {
    res.status(404).json({ message: 'Not found' });
};

// Express identifies error handlers by their four arguments.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    if (err instanceof ZodError) {
        const fields = {};
        for (const issue of err.issues) {
            const key = issue.path.join('.') || 'form';
            fields[key] ??= issue.message;
        }
        return res.status(400).json({ message: 'Please check the highlighted fields', fields });
    }

    // Errors marked expose carry a message written for the person using the site.
    if (err.expose && err.status) {
        return res.status(err.status).json({ message: err.message });
    }

    console.error(err);
    res.status(500).json({ message: 'Something went wrong. Please try again' });
};

module.exports = { notFound, errorHandler };
