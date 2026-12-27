# TorqueCMS

TorqueCMS is a small content management core for Node.js. It uses Express 5,
EJS templates, and SQLite through Sequelize. It has a generic admin panel for
database tables, page editing with image uploads, login with rate limiting, and
header-based CSRF protection. A theme supplies the views, routes, and tables.

This repository is the CMS core. It has no installer and no Docker image yet.

## Requirements

- Node.js 22 or later (see `.nvmrc`)
- npm

## Development

```sh
npm ci
npm start        # demo app in example/, with nodemon, on PORT (default 12345)
npm test         # unit and integration tests
```

`npm start` runs the demo app. It stores data in `example/example.db` unless
`DB_PATH` is set.

## Configuration

The production entry point (`bin/torquecms.js`) reads these variables from the
environment. It also reads a `.env` file in the current folder. Variables that
are already set are not replaced. See `.env.example` for a template.

| Variable | Default | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `production`, or `test`. Use `production` on a server. |
| `PORT` | `3000` | TCP port, 1 to 65535. |
| `HOST` | `127.0.0.1` | Address to bind. Use `0.0.0.0` only on purpose. |
| `TORQUE_DATA_DIR` | `./data` | Folder for the database, uploads, and secret file. Created with mode 700 if missing. |
| `DB_PATH` | `<TORQUE_DATA_DIR>/torque.db` | SQLite file. Its folder must exist when set. |
| `TORQUE_UPLOADS_DIR` | `<TORQUE_DATA_DIR>/uploads` | Folder for uploaded images. |
| `TORQUE_SECRET` | none | Cookie signing secret, at least 32 characters. If unset, a random secret is kept in `<TORQUE_DATA_DIR>/.torque-secret`. |
| `TORQUE_ALLOWED_ORIGINS` | none | Extra origins allowed for cross-site POST, PUT, PATCH, and DELETE. Comma list of `http(s)://host[:port]`. |
| `TORQUE_TRUST_PROXY` | `0` | `0` (off), or the number of reverse proxy hops to trust. Use `1` behind one proxy. |
| `TORQUE_MIN_PASSWORD_LENGTH` | `10` | Minimum length for new passwords, 8 to 128. Maximum is 256. Checks `ADMIN_PASSWORD`. `create-user` always uses 10. |
| `TORQUE_SITE_TITLE` | `TorqueCMS` | Site title. It is read into the config. No built-in view uses it yet. |
| `ADMIN_EMAIL` | `admin@localhost` | Email of the first admin. Used only when the user table is empty. |
| `ADMIN_PASSWORD` | none | Password of the first admin. If unset, a random one is printed once at first start. A set value must pass the password rules, or the server does not start. |
| `TORQUE_THEME` | none | Theme path or module name. Same as `--theme`. |

Invalid values stop the server at start with one message that lists every
problem.

## Running in production

1. Create a theme that exports a default theme object (see `example/theme/index.js`
   for the shape). The theme must include the auth and user tables. The built-in
   `src/theme` has none, so it cannot create the first admin.
2. Install the production dependencies: `npm ci --omit=dev`.
3. Set the variables above, or put them in a `.env` file.
4. Start the server:

   ```sh
   TORQUE_THEME=./theme/index.js npm run start:prod
   ```

   You can also run `node bin/torquecms.js --theme ./theme/index.js`.
   Run `node bin/torquecms.js --help` for the options and `--version` for the version.

On `SIGTERM` or `SIGINT` the server stops accepting connections, closes the
database, and exits with code 0. Open requests get 10 seconds. After that the
process exits with code 1.

### Behind a reverse proxy

- Bind the app to loopback (`HOST=127.0.0.1`) and let the proxy accept public
  traffic.
- Set `TORQUE_TRUST_PROXY=1` when one proxy sits in front of the app. Without it,
  the app sees the proxy address, and the CSRF host check and the login rate
  limit use the wrong client address.
- Pass the proxy's public origin in `TORQUE_ALLOWED_ORIGINS` if the app is
  reached under another name.
- Terminate TLS at the proxy. Cookies are `Secure` when `NODE_ENV=production`.

### Run as a non-root user

Create a system user and a data folder that only that user can write:

```sh
sudo useradd --system --home /var/lib/torquecms --shell /usr/sbin/nologin torquecms
sudo install -d -m 700 -o torquecms -g torquecms /var/lib/torquecms
```

### Backup

The data folder holds everything that changes: the database, uploads, and the
secret file. Back up the whole folder. Stop the service first, or copy the
database with the SQLite backup tool, so the copy is consistent. Without the
secret file, the next start creates a new one and all sessions end.

### Example systemd unit

This is an example for your own system. It is not shipped in the repository.

```ini
# /etc/systemd/system/torquecms.service
[Unit]
Description=TorqueCMS
After=network.target

[Service]
Type=simple
User=torquecms
Group=torquecms
WorkingDirectory=/opt/torquecms
EnvironmentFile=/etc/torquecms/torquecms.env
ExecStart=/usr/bin/node bin/torquecms.js
Restart=on-failure
KillSignal=SIGTERM
TimeoutStopSec=15
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/torquecms

[Install]
WantedBy=multi-user.target
```

`/etc/torquecms/torquecms.env` holds `NODE_ENV=production`,
`TORQUE_DATA_DIR=/var/lib/torquecms`, `TORQUE_THEME=/opt/torquecms/theme/index.js`,
and the other variables. Its permissions should be `600`.

### Example nginx proxy

This is an example for your own server. It is not shipped in the repository.

```nginx
server {
    listen 443 ssl;
    server_name cms.example.com;
    # ssl_certificate and ssl_certificate_key: your certificate files

    client_max_body_size 6m;   # image uploads are limited to 5 MB

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Use `TORQUE_TRUST_PROXY=1` with this proxy.

## Tests

`npm test` runs the Jest suite. CI runs it on Node 22 (`.github/workflows/ci.yml`).

## License

MIT. See `LICENSE.md`.
