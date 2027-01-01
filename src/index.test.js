import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import start from './index.js';
import theme from '../example/theme/index.js';

describe('start', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'torquecms-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('with a new database', () => {
    let cms;

    beforeEach(async () => {
      cms = await start({
        port: '0',
        dbPath: path.join(dir, 'test.db'),
        theme
      });
    });

    afterEach(async () => {
      await new Promise(resolve => cms.server.close(resolve));
      await cms.db.close();
    });

    it('has the theme tables ready', async () => {
      for (const { name } of theme.dbTables) {
        await expect(cms.db.get(name)).resolves.toEqual([]);
      }
    });

    it('serves the public home page', async () => {
      const res = await request(cms.app).get('/');

      expect(res.status).toBe(200);
      expect(res.text).toContain('Welcome to EXAMPLE!');
    });

    it('redirects anonymous visitors from admin to login', async () => {
      const res = await request(cms.app).get('/admin');

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/admin/auth/login');
    });

    it('returns 404 for unknown pages', async () => {
      const res = await request(cms.app).get('/missing');

      expect(res.status).toBe(404);
    });
  });

  it('rejects when the database cannot be read', async () => {
    const dbPath = path.join(dir, 'broken.db');
    fs.writeFileSync(dbPath, 'not a database '.repeat(100));

    await expect(start({ port: '0', dbPath, theme })).rejects.toThrow(
      'file is not a database'
    );
  });

  it('rejects when the port is in use', async () => {
    const blocker = net.createServer();
    await new Promise(resolve => blocker.listen(0, resolve));

    try {
      await expect(
        start({
          port: String(blocker.address().port),
          dbPath: path.join(dir, 'test.db'),
          theme
        })
      ).rejects.toMatchObject({ code: 'EADDRINUSE' });
    } finally {
      await new Promise(resolve => blocker.close(resolve));
    }
  });
});
