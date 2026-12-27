# TorqueCMS: handoff notes

Branch: `feat/stabilize-cms-core` (made from `feat/new-template-engine`, commit `4440dd6`).
Nothing is committed. All work below is in the working tree.
Delete this file when you no longer need it.

## Product goal
- A CMS you install with one `curl | bash` command.
- It runs locally and on a VPS, EC2, or Droplet.
- SQLite is the database. The admin panel manages content.
- Phase 1: all public pages are static (pre-rendered).
- Phase 2: pages can be dynamic.

## Stack
Node >= 22, ESM, Express 5, EJS 7, Sequelize 6 + sqlite3, formidable, Jest 30.
Entry points: `index.js` (library), `src/index.js` (`start()`), `example/index.js` (demo app).

## User preferences (from `~/.claude/CLAUDE.md`)
- Write answers in ASD-STE100 (Simplified Technical English).
- Sonnet coordinates. Haiku subagents (`model: "haiku"`) do reading, coding, and test runs.
- Sonnet checks the agents' output before it reports.
- Do not commit or open a PR unless the user asks.
- The user renamed the npm script to lowercase: `npm run poc`.
- DECISION: leave `example/` alone. Do not edit, add, or delete files there. Work on the core in `src/`, `bin/`, root files, and docs.
- DECISION: no Docker. Drop the Dockerfile from the plan.
- DECISION: first deploy target is Ubuntu (22.04 and 24.04), with systemd plus a reverse proxy.

## What is done (all tested, 334 tests, 26 suites, all pass)
1. **Audit** of the whole repo (see "Original audit findings").
2. **Static generation POC.**
   - `src/libs/static/index.js`: `generate({ db, theme, outDir, siteTitle, uploadsDir })`.
   - It renders published pages to `<outDir>/<slug>/index.html`, plus the home page, theme assets, and uploads.
   - It refuses to clean `/` or the project root. It renders everything in memory before it deletes old output.
   - `example/build.js` (`npm run build:static`) seeds 3 sample pages only if the table is empty.
3. **Admin CRUD fixed** (`src/libs/crud/`).
   - Routes per table: `GET/POST /admin/T/add`, `GET /admin/T/:id/edit`, `POST|PUT /admin/T/:id`, `POST|DELETE /admin/T/:id/delete`, `GET /admin/T/:id`.
   - `fields.js` whitelists fields, validates (required, pattern, unique), and sanitizes.
   - Field metadata keys: `label`, `input` (text, textarea, checkbox, richtext), `required`, `pattern`, `unique`, `slugFrom`, `sanitize`.
   - One generic form (`adminForm.ejs`) and one generic list view.
   - Error pages show only a message. No stack traces.
4. **Real authentication** (`src/libs/auth/`).
   - scrypt password hashes. Random 64-hex session ids. 7-day expiry.
   - Cookie `ts`: signed, httpOnly, SameSite=Lax. Secure in production.
   - Secret: option, then `TORQUE_SECRET`, then a `.torque-secret` file next to the DB (mode 600).
   - Login rate limit: 5 failures per 15 minutes per `ip|email`, in memory.
   - POST logout. Public registration removed.
   - First admin: `ensureAdmin` creates one at startup. It reads `ADMIN_EMAIL` and `ADMIN_PASSWORD`, or it prints a random password once.
   - `npm run create-user -- <email> <password>` adds or resets a user.
   - CRUD routes are off for the `auth` and `user` tables (`crud: false`).
   - The server waits for `db.ready` before it listens (startup race fixed).
   - The SQL layer validates table and column names (`assertIdentifier`) and has `getOneBy`.
5. **Pages POC.**
   - Table `pages`: title, slug (UNIQUE), content, published ('1' means published).
   - Auto slug from the title (`src/libs/slug.js`, Cyrillic transliteration, `-2`, `-3` suffixes). The form also fills it live.
   - Quill 2.0.3 editor, served from `/vendor/quill` (no CDN).
   - HTML sanitizing (`src/libs/html/sanitize.js`, `sanitize-html` 2.18.2) on save and again in the static build.
   - Image upload: `POST /admin/uploads` (login needed). Checks magic bytes (PNG, JPEG, GIF, WebP), max 5 MB. Stored in `<dbdir>/uploads`, served at `/uploads`.
   - Pages link in the admin top bar, and in the public top bar when logged in (live server only).
   - The home page (live and static) lists published pages. The live server serves published pages at `/<slug>`.
6. **Packages added:** `quill` 2.0.3, `sanitize-html` 2.18.2.
7. **Production setup** (this branch, after the static rebuild).
   - `src/libs/config/index.js`: `loadConfig(env, overrides)`. Validates every variable and throws one `ConfigError` that lists all problems. The result is frozen. It creates the data dir (mode 700).
   - `bin/torquecms.js`: production entry point. `--theme`, `TORQUE_THEME`, `--help`, `--version`. Graceful stop on SIGTERM and SIGINT (exit 0, forced exit 1 after 10 s). Config errors exit 1. Bad arguments exit 2.
   - `start({ config })`: the config fills the defaults (port, host, DB path, uploads, secret file, trust proxy, allowed origins, first admin). Without `config`, the library defaults are unchanged. `start()` also takes `host` and `trustProxy`.
   - Production 500 page: a generic message ("Something went wrong"). The full error is logged on the server. Development output is unchanged.
   - `npm run start:prod`, `"bin"`, `"files"` (no tests in the package), `.nvmrc` (22), `.env.example`, `/data/` in `.gitignore`.
   - CI: `.github/workflows/ci.yml` (Node 22, `npm ci`, `npm test`). There is no lint script, so there is no lint step.
   - README rewritten: configuration table, production run, proxy, non-root user, backup, example systemd unit and nginx snippet (docs only).
   - Tests: config, start with config, production error page, bin (help, version, errors, SIGTERM and SIGINT).
8. **Password rules** (`src/libs/auth/passwordPolicy.js`).
   - `validatePassword(password, { email, minLength = 10, maxLength = 256 })` returns `{ ok, errors }`. It never throws.
   - `assertPassword(...)` throws an Error with `code === 'WEAK_PASSWORD'`.
   - Rules: must be a string. Length in characters (min to max). Not only whitespace. Not the email or its local part (case-insensitive). Not in a built-in list of common passwords (case-insensitive). Not one character repeated. Not a simple run such as `1234567890` or `abcdefghij`. No composition rules. No trimming.
   - `hashPassword(plain, { email, minLength })` checks the policy first. The dummy hash for login skips the check.
   - `ensureAdmin`: a set `ADMIN_PASSWORD` is always checked. A weak value throws `WEAK_PASSWORD`. It never falls back to a random password. A generated password always passes the policy.
   - Env `TORQUE_MIN_PASSWORD_LENGTH` (integer 8 to 128, default 10). The config also checks `ADMIN_PASSWORD` at load. `start()` takes `passwordMinLength`.
   - Login does not apply the policy to old passwords. `verifyPassword` returns false for input over 256 characters before any hashing (same generic failure).
   - Exports: `validatePassword`, `assertPassword`, `WEAK_PASSWORD`, `DEFAULT_MIN_LENGTH`, `DEFAULT_MAX_LENGTH`, `MIN_LENGTH_RANGE` from `src/libs/auth/index.js`.
9. **Automatic static rebuild** (demo app, `example/index.js`).
   - After a page is added, edited, or deleted in the admin, the static site rebuilds.
   - `src/libs/static/autoRebuild.js`: `createRebuilder({ run, delayMs, onError })`. It debounces (500 ms), never runs two builds at once, and runs once more if a change came during a build.
   - Crud table option `onChange({ table, action, id })`, called after add, update, and remove. A throwing hook does not change the HTTP response (`src/libs/crud/notifyChange.js`).
   - `example/staticConfig.js` builds the `generate()` args for both `example/build.js` and the live app.
   - One build runs at startup. Each build logs `static build ok: N pages`.
   - Env `AUTO_BUILD=0` turns this off. Output goes to `OUT_DIR` (default `example/dist`).
10. **Small fixes** (done).
   - Reserved slugs are blocked (`RESERVED_SLUGS`, `isReservedSlug` in `src/libs/slug.js`). An auto slug gets a `-2` suffix. A typed reserved slug fails validation. Fields opt in with `reserved: true`.
   - `collectValues`: `''`, `'0'`, `'false'`, `'off'` (any case) mean unchecked.
   - `example/uploads/` is in `.gitignore`.
   - `example/build.js` exits 1 without `DB_PATH`.

## How to run the POC
```
rm -f /tmp/poc.db
npm run poc          # DB_PATH=/tmp/poc.db PORT=12345 node ./example/index.js
```
Read the admin password in the terminal. Log in at `http://localhost:12345/admin/auth/login`, open **Pages**, then **Add**.
Static build (always set `DB_PATH` and `OUT_DIR`):
```
DB_PATH=/tmp/poc.db OUT_DIR=/tmp/poc-dist npm run build:static
npx serve /tmp/poc-dist
```
Warning: `example/build.js` without `DB_PATH` writes to the tracked `example/example.db`. Restore it with `git checkout -- example/example.db` if that happens.

## Open items (ranked)
**Manual checks**
- The editor's image button was never tested in a browser. Test it by hand.
- One test failed once in 11 full runs (334 tests, no code change). It was not found. Suspect a timing or port clash between suites. Run `npm test` several times to find it.

**Security**
- DONE: CSRF protection, header-based (no form token, no template change).
  - `src/libs/csrf/index.js`: `csrfProtection()` middleware and `isSameOriginRequest()`.
  - Checks POST, PUT, PATCH, DELETE only. Order: `Sec-Fetch-Site`, then `Origin`, then `Referer`. No headers: allowed.
  - Rejects with 403. JSON body for API requests, generic error page otherwise.
  - Options: `csrf: true` (default), `csrf: false`, or `csrf: { allowedOrigins: [...], trustProxy }`.
  - Env: `TORQUE_ALLOWED_ORIGINS` (comma list), merged into `allowedOrigins`.
  - Behind a proxy, the host must be right: set `trust proxy` or pass `allowedOrigins`.
- Open: form tokens (double-submit) would need `example/theme` and `src` views to include a hidden field. Deferred.
- The rate limiter is in memory, and the key includes the email. Behind a proxy, `req.ip` is the proxy address unless `trust proxy` is set.
- Password rules: DONE (see item 8). Still open: `create-user` takes the password as an argument (shell history). It calls `hashPassword` with the default minimum (10) and no email, so the email rule is not applied there.
- `user.email` has no unique constraint. Deferred: the table is defined in `example/`, and this work must not touch `example/`.
- DONE: the 500 error page no longer shows `err.message` in production (see item 7).
- Open: 4xx pages still show `err.message` (body-parser parse errors can echo part of the request body).
- Open: production logs print the generated admin password once when `ADMIN_PASSWORD` is unset. That is a secret in the logs.
- Users with plain-text passwords from before the change cannot log in. Reset them with `create-user`.

**Install and operations (remaining)**
- NEXT STEP 1: a built-in default theme in `src/` with auth tables, so `bin/torquecms.js` works without `example/`. Today `src/theme` has no auth tables and `start()` fails with `no such table: user`. This must come before the installer.
- NEXT STEP 2: Ubuntu installer script (served by `curl | bash`). Plan:
  1. Check OS (Ubuntu 22.04 or 24.04) and root.
  2. Install Node 22 (NodeSource) if missing.
  3. Create a `torquecms` system user (no login) and the folders: `/opt/torquecms`, `/var/lib/torquecms` (mode 700), `/etc/torquecms`.
  4. `npm install` the app into `/opt/torquecms`.
  5. Write `/etc/torquecms/torquecms.env` (mode 600) with a generated `TORQUE_SECRET`.
  6. Install and start a systemd unit. Add hardening: `NoNewPrivileges`, `ProtectSystem=strict`, `ReadWritePaths` for the data folder only.
  7. Optional: Caddy (automatic HTTPS) or nginx plus certbot, with `TORQUE_TRUST_PROXY=1` and `TORQUE_ALLOWED_ORIGINS`. Without a domain, keep `HOST=127.0.0.1`.
  8. Print the admin URL and the first password once (see the open item about the password in logs).
- Other options that were considered: PM2 (not recommended), a `.deb` package (later), a Node SEA binary (hard with `sqlite3`).
- No `curl | bash` installer. No Dockerfile (dropped by decision). The systemd unit and nginx snippet are examples in README only.
- No migrations. Tables are only created if missing. Existing databases do not get new columns or constraints.
- `start()` with the built-in `src/theme` (no auth tables) fails in `ensureAdmin` with `no such table: user`. The bin requires a theme with auth tables.
- `TORQUE_SITE_TITLE` is read into the config. No view uses it.
- No lint script, so CI has no lint step.
- `start()` without `config` still uses `src/data.db` as its default DB path. Only the bin uses the data folder.

**Cleanup**
- `forcePort` option is silently dropped (not in `optionsDefault`).
- `getCount` returns the wrong shape.
- Dead code: `src/libs/db/loki.js` (imports `lokijs`, not installed), `local.js`, `src/libs/format/`, `src/libs/crud/routes/index.js` (imports a missing file), `adminRemoveApi.js`, `adminUpdateList.js`, `publicAdd.js`, `publicGetList.js`, `publicList.ejs`, `publicAdd.ejs`.
- Unused dependencies: `jimp`, `webp-converter`, `node-cron`. `uuid` is both a dependency and a peer dependency.
- `Sqlite.get()` takes a raw `options.where` SQL string. `get()` throws synchronously on a bad identifier; the other methods reject.
- `example/example.db` is tracked in git and holds old session rows. Remove it from git.
- A `.torque-secret` file is read without a check of its mode.

## Roadmap suggestion
1. Built-in default theme with auth tables (Next step 1).
2. Hardening: no admin password in logs, generic 4xx messages, `TORQUE_SITE_TITLE` in views.
3. Ubuntu installer with systemd and a reverse proxy (Next step 2).
4. Migrations for existing databases.
5. Dead-code cleanup and unused dependencies.
6. Phase 2: dynamic pages (the live server already serves published pages at `/<slug>`).

## Working rules for the next session
- Always pass `DB_PATH` explicitly when you run the app or the build in tests.
- Use a temp DB for smoke tests. Check `git status` for `example/example.db` afterwards.
- Run `npm test` after each change (expect 334 passing on this branch).
- The Haiku agents' smoke tests used `curl` with a cookie jar and a headless Chrome script. Playwright is not installed in the project.
