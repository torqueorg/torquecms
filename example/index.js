import path from 'node:path';
import Torque from '../index.js';
import { createRebuilder } from '../src/libs/static/autoRebuild.js';
import { generate } from '../src/libs/static/index.js';
import { buildGenerateArgs } from './staticConfig.js';
import theme from './theme/index.js';

const port = process.env.PORT || '12345';
const dbPath =
  process.env.DB_PATH || path.join(import.meta.dirname, 'example.db');

// AUTO_BUILD=0 turns off the static rebuild after admin changes.
const autoBuild = process.env.AUTO_BUILD !== '0';
let liveDb;
let rebuilder;
let serverTheme = theme;

if (autoBuild) {
  rebuilder = createRebuilder({
    run: async () => {
      const result = await generate(
        buildGenerateArgs({
          db: liveDb,
          theme,
          dbPath,
          outDir: process.env.OUT_DIR
        })
      );

      console.log(`static build ok: ${result.pages} pages`);
    },
    onError: err => console.error('static build failed:', err.message)
  });

  // Copy of the theme. Only the pages table gets the hook.
  serverTheme = {
    ...theme,
    dbTables: theme.dbTables.map(dbTable =>
      dbTable.name === 'pages'
        ? { ...dbTable, onChange: () => rebuilder.trigger() }
        : dbTable
    )
  };
}

Torque({
  port,
  dbPath,
  theme: serverTheme
})
  .then(({ db }) => {
    liveDb = db;

    // Startup build. The DB is ready here, so start() has resolved.
    if (rebuilder) {
      rebuilder.trigger();
    }
  })
  .catch(err => {
    console.error('TORQUE failed to start:', err.message);
    process.exit(1);
  });
