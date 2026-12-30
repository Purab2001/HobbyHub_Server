// Usage: node scripts/seed.js --db <name> [--remove] [--apply] [--allow-live]
// Without --apply it only prints what would happen.
const { parseArgs } = require('node:util');
const { LIVE_DB } = require('../src/config');
const { client, ensureIndexes } = require('../src/db');
const { buildDemo, seedDemo, removeDemo } = require('../src/services/seedDemo');

const main = async () => {
    const { values } = parseArgs({
        options: {
            db: { type: 'string' },
            apply: { type: 'boolean', default: false },
            remove: { type: 'boolean', default: false },
            force: { type: 'boolean', default: false },
            'allow-live': { type: 'boolean', default: false },
        },
    });
    if (!values.db) throw new Error('Name the database, for example: --db hobbyhub_dev');
    if (values.db === LIVE_DB && values.apply && !values['allow-live']) {
        throw new Error('This is the live database. Add --allow-live if you really mean it.');
    }
    const db = client.db(values.db);
    console.log(`Database: ${values.db}`);

    if (!values.apply) {
        if (values.remove) {
            console.log('Demo groups that would be removed:', await db.collection('groups').countDocuments({ demo: true }));
        } else {
            const data = buildDemo();
            for (const [name, docs] of Object.entries(data)) console.log(`Would add ${docs.length} ${name}`);
            for (const group of data.groups) console.log(`  ${group.groupName} (${group.category}, ${group.location})`);
        }
        console.log('Dry run only. Nothing was changed. Add --apply to save.');
        return;
    }
    if (values.remove) {
        console.log('Removed:', await removeDemo(db, { force: values.force }));
    } else {
        await ensureIndexes(db);
        console.log('Added:', await seedDemo(db));
    }
};

main()
    .catch((err) => {
        console.error(err.message);
        process.exitCode = 1;
    })
    .finally(() => client.close());
