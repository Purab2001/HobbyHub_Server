// Usage: node scripts/migrate.js --db <name> [--apply]
// Without --apply it only prints what would change.
const { parseArgs } = require('node:util');
const { client, ensureIndexes } = require('../src/db');
const { migrateGroups } = require('../src/services/migrateGroups');

const main = async () => {
    const { values } = parseArgs({
        options: { db: { type: 'string' }, apply: { type: 'boolean', default: false } },
    });
    if (!values.db) throw new Error('Name the database, for example: --db hobbyhub_dev');

    const db = client.db(values.db);
    const report = await migrateGroups(db, { apply: values.apply });

    for (const { id, name, set } of report.changes) console.log(id, name, set);
    for (const warning of report.warnings) console.warn('Warning:', warning);
    console.log(`\nDatabase: ${values.db}`);
    console.log(`Groups: ${report.total}, needing changes: ${report.changed}, without an owner: ${report.withoutOwner}`);

    if (values.apply) {
        await ensureIndexes(db);
        console.log('Changes saved and indexes created.');
    } else {
        console.log('Dry run only. Nothing was changed. Add --apply to save.');
    }
};

main()
    .catch((err) => {
        console.error(err.message);
        process.exitCode = 1;
    })
    .finally(() => client.close());
