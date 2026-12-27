#!/usr/bin/env node
// Production entry point. Reads settings from environment variables, loads a
// theme, starts the server and shuts down cleanly on SIGTERM or SIGINT.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as dotenv from 'dotenv';
import start from '../src/index.js';
import { loadConfig, ConfigError } from '../src/libs/config/index.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHUTDOWN_TIMEOUT_MS = 10000;
const EXIT_OK = 0;
const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;

const USAGE = `Usage: torquecms [--theme <path-or-module>] [--help] [--version]

Starts TorqueCMS with settings from environment variables. Variables are read
from the environment and from a .env file in the current folder (existing
variables are not replaced). See the README for the full list.

Options:
  --theme <path-or-module>  Theme to load (required, or set TORQUE_THEME). Use a
                            path (starts with ./, ../ or /, or ends in .js or
                            .mjs), or a module name.
  -h, --help                Show this help and exit.
  -v, --version             Show the version and exit.
`;

function parseArgs(argv) {
  const args = { help: false, version: false, theme: undefined, error: null };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '-h' || arg === '--help') {
      args.help = true;
    } else if (arg === '-v' || arg === '--version') {
      args.version = true;
    } else if (arg === '--theme') {
      const value = argv[i + 1];

      if (value === undefined || value.startsWith('-')) {
        args.error = '--theme needs a value';
      } else {
        args.theme = value;
        i++;
      }
    } else if (arg.startsWith('--theme=')) {
      args.theme = arg.slice('--theme='.length);

      if (!args.theme) {
        args.error = '--theme needs a value';
      }
    } else {
      args.error = `unknown option: ${arg}`;
    }
  }

  return args;
}

function looksLikePath(spec) {
  return (
    spec.startsWith('.') || path.isAbsolute(spec) || /\.(m|c)?js$/.test(spec)
  );
}

// A theme is the object that example/theme/index.js exports as default. Only
// the fields that start() reads are checked.
function assertTheme(theme, source) {
  const problems = [];

  if (!theme || typeof theme !== 'object' || Array.isArray(theme)) {
    problems.push('default export must be a theme object');
  } else {
    ['views', 'routes', 'dbTables'].forEach(key => {
      if (theme[key] !== undefined && !Array.isArray(theme[key])) {
        problems.push(`${key} must be an array`);
      }
    });
  }

  if (problems.length) {
    throw new Error(`theme ${source} is not valid: ${problems.join('; ')}`);
  }

  return theme;
}

async function loadTheme(spec) {
  let url = spec;

  if (looksLikePath(spec)) {
    const absolute = path.resolve(process.cwd(), spec);

    if (!fs.existsSync(absolute)) {
      throw new Error(`theme file not found: ${absolute}`);
    }

    url = pathToFileURL(absolute).href;
  }

  let mod;

  try {
    mod = await import(url);
  } catch (err) {
    throw new Error(`cannot load theme ${spec}: ${err.message}`);
  }

  return assertTheme(mod.default, spec);
}

function printVersion() {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')
  );

  console.log(pkg.version);
}

async function main(argv) {
  dotenv.config({ quiet: true });

  const args = parseArgs(argv);

  if (args.error) {
    console.error(`torquecms: ${args.error}`);
    console.error('Run "torquecms --help" for usage.');
    return EXIT_USAGE;
  }

  if (args.help) {
    console.log(USAGE);
    return EXIT_OK;
  }

  if (args.version) {
    printVersion();
    return EXIT_OK;
  }

  let config;

  try {
    config = loadConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`torquecms: ${err.message}`);
    } else {
      console.error(
        `torquecms: cannot prepare the data folder: ${err.message}`
      );
    }

    return EXIT_FAILURE;
  }

  // A theme is required: the admin and auth tables come from the theme. The
  // built-in src/theme has none, so start() cannot create the first admin.
  const themeSpec = args.theme || process.env.TORQUE_THEME;

  if (!themeSpec) {
    console.error(
      'torquecms: no theme. Set --theme <path-or-module> or TORQUE_THEME.'
    );

    return EXIT_FAILURE;
  }

  let theme;

  try {
    theme = await loadTheme(themeSpec);
  } catch (err) {
    console.error(`torquecms: ${err.message}`);

    return EXIT_FAILURE;
  }

  let started;

  try {
    started = await start({ config, theme });
  } catch (err) {
    console.error(`torquecms: failed to start: ${err.message}`);

    return EXIT_FAILURE;
  }

  const { server, db } = started;
  const host = config.host.includes(':') ? `[${config.host}]` : config.host;

  console.log(
    `TorqueCMS listening on http://${host}:${config.port} (NODE_ENV=${config.nodeEnv})`
  );
  console.log(`data folder: ${config.dataDir}`);

  let shuttingDown = false;

  const shutdown = signal => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    console.log(`${signal} received, shutting down`);

    // Forced exit if the open requests do not finish in time.
    const forced = setTimeout(() => {
      console.error(
        `torquecms: shutdown took more than ${SHUTDOWN_TIMEOUT_MS / 1000} s, forcing exit`
      );
      process.exit(EXIT_FAILURE);
    }, SHUTDOWN_TIMEOUT_MS);

    // Stop accepting connections. Idle keep-alive sockets are closed at once.
    server.close(async closeErr => {
      let code = EXIT_OK;

      if (closeErr && closeErr.code !== 'ERR_SERVER_NOT_RUNNING') {
        console.error(`torquecms: server close error: ${closeErr.message}`);
        code = EXIT_FAILURE;
      }

      try {
        await db.close();
      } catch (dbErr) {
        console.error(`torquecms: database close error: ${dbErr.message}`);
        code = EXIT_FAILURE;
      }

      clearTimeout(forced);
      console.log('shutdown complete');
      process.exit(code);
    });

    server.closeIdleConnections();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return null;
}

process.on('unhandledRejection', err => {
  console.error('torquecms: unhandled error:', err);
  process.exit(EXIT_FAILURE);
});

main(process.argv.slice(2)).then(code => {
  // null: the server runs and the process stays up until a signal.
  if (code !== null) {
    process.exit(code);
  }
});
