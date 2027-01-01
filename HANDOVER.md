# Handover (2027-01-01)

## Goal
Make TorqueCMS a working CMS. Plan and decisions: `docs/plan.md`.

## Done
Phase 0 (baseline), on branch `phase-0-baseline`:
- `package.json`, `package-lock.json`: dependencies and overrides updated,
  `supertest` added. `engines.node` `>=26` was the user's own edit.
- `src/index.js`: `start()` awaits `db.ready` and rejects on startup errors
  instead of calling `process.exit`.
- `src/libs/db/sqlite.js`: table creation errors now reject `db.ready`.
- `src/index.test.js`: placeholder replaced with 6 startup tests.
- `docs/plan.md`: plan for Phases 0 to 5.
- 2027-01-01: `npm test` passes, 11 of 11.
- Earlier (2026-12-31): after `npm ci`, `npm audit` reported 0 vulnerabilities.
  `npm start` on a temporary database: `/` 200, `/admin` 302, login page 200,
  unknown path 404.

## Open
- Phases 1 to 5 are not started.
- The example login accepts any email and password (confirmed by POST, 302).
  Fixed in Phase 2. Do not expose the example app to a network.
- npm warns that the `sqlite3` install script is not in `allowScripts`.
  `npm install-scripts approve sqlite3` was not run.

## Next step
Start Phase 1 in `docs/plan.md`.

## How to verify
Non-interactive shells do not find `node`; set the path first:

    export PATH="$HOME/.nvm/versions/node/v26.15.1/bin:$PATH"
    npm ci && npm test && npm audit

Smoke test (set `DB_PATH` so `example/example.db` is not changed):

    DB_PATH="$(mktemp -d)/smoke.db" PORT=12399 npm start

Stopping `npm start` by its PID can leave the `node ./example/index.js` child
running; check with `lsof -ti :12399`.

Not tested on 2027-01-01: `npm ci`, `npm audit`, the smoke test.
Not tested at all: HTTPS (`options.SSL`), `forcePort`, image and webp exports,
CRUD routes, admin pages while logged in. The project has no lint script.
