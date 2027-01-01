# Plan to make TorqueCMS work

Goal: an admin can set up an account, log in, create, edit, publish and delete
posts with an image, and change the site title. Visitors see only published posts.

## Decisions

- Requires Node 26 or newer.
- No GitHub Actions.
- `start()` returns a promise that rejects on database and listen errors.

## Proposed defaults (not explicitly confirmed)

- Editor: plain HTML textarea.
- Roles: a single admin role.
- Existing data is not preserved; no migrations until a release with real users.
- Plugins and REST API are out of scope.
- One PR per phase.

## Phase 0: baseline

Node 26, updated dependencies, supertest, awaitable `start()`, startup tests.

## Phase 1: move the core into the library

- Move `auth`, `user`, `config` from `example/theme/modules` into `src/`.
- Field definitions get label, input type, required flag and default.
- Tables opt in or out of generic CRUD; sessions and users are not exposed.

Done when: the app starts with the default theme and has a login page.

## Phase 2: authentication

- Setup page for the first admin, only while there are no users.
- Hash passwords with `crypto.scrypt` and check them at login.
- Sessions store the user ID and an expiry that `verifyAuth` enforces; logout
  deletes the session.
- Cookie secret from configuration, required in production; `httpOnly`,
  `sameSite`, `secure` over HTTPS.
- Login required for config and user routes, origin check on POSTs, no password
  logging.
- Remove public registration and unfinished password recovery pages.

Done when: tests reject wrong passwords, expired sessions and anonymous requests.

## Phase 3: CRUD

| Route | Action |
|---|---|
| `GET /admin/:table` | List |
| `GET /admin/:table/add` | Empty form |
| `POST /admin/:table` | Create |
| `GET /admin/:table/:id` | Edit form |
| `POST /admin/:table/:id` | Update |
| `POST /admin/:table/:id/delete` | Delete |

- Generate list and form views from field definitions; remove the hardcoded
  "posts" and "sources" links.
- Validate input, handle unchecked checkboxes, fix `const debug` scoped inside
  `try` (the `catch` throws `ReferenceError`).

Done when: a test creates, reads, updates and deletes a record over HTTP.

## Phase 4: content and public site

- `posts` table: title, slug (unique), intro, content, image, featured,
  published.
- Public list and single post pages, published only.
- Image upload with `jimp`: check type and size, make small and medium versions,
  store in a configurable directory outside the package.
- Sanitize post HTML before saving (`sanitize-html`).
- Seed default settings and build the settings form.

Done when: a published post with an image is visible logged out; drafts are 404.

## Phase 5: cleanup

- Delete unused `loki.js`, `local.js`, `crud/routes/index.js` and unused
  dependencies (`node-cron`).
- Serve Bootstrap and jQuery from `node_modules`.
- Stop tracking `example/example.db`; update README.
- `options.forcePort` is never copied from the caller's options: fix or remove.
