import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globalSetup: './test/globalSetup.mjs',
        // Test files share one database, so they take turns.
        fileParallelism: false,
        hookTimeout: 30000,
    },
});
