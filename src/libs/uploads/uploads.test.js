import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  MAX_UPLOAD_BYTES,
  createUploadHandler,
  detectImageType
} from './index.js';
import { resolveUploadsDir } from './paths.js';

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const GIF = Buffer.from('GIF89a\u0001\u0000\u0001\u0000', 'latin1');
const WEBP = Buffer.concat([
  Buffer.from('RIFF', 'latin1'),
  Buffer.from([0x24, 0, 0, 0]),
  Buffer.from('WEBPVP8 ', 'latin1')
]);

describe('detectImageType', () => {
  it('detects png, jpeg, gif and webp by their first bytes', () => {
    expect(detectImageType(PNG)).toBe('png');
    expect(detectImageType(JPEG)).toBe('jpg');
    expect(detectImageType(GIF)).toBe('gif');
    expect(detectImageType(WEBP)).toBe('webp');
  });

  it('rejects svg, html, text and empty input', () => {
    expect(
      detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))
    ).toBeNull();
    expect(
      detectImageType(Buffer.from('<!DOCTYPE html><script>x</script>'))
    ).toBeNull();
    expect(
      detectImageType(Buffer.from('hello world, not an image'))
    ).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });

  it('rejects a RIFF file that is not WebP', () => {
    const wav = Buffer.concat([
      Buffer.from('RIFF', 'latin1'),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from('WAVE', 'latin1')
    ]);

    expect(detectImageType(wav)).toBeNull();
  });
});

describe('resolveUploadsDir', () => {
  it('uses an uploads folder next to the database file', () => {
    expect(resolveUploadsDir('/data/site/app.db')).toBe(
      path.join('/data/site', 'uploads')
    );
    expect(resolveUploadsDir('relative/x.db')).toBe(
      path.join(path.resolve('relative'), 'uploads')
    );
  });
});

describe('createUploadHandler', () => {
  let root;
  let uploadsDir;
  let tmpDir;
  let server;
  let base;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-uploads-'));
    uploadsDir = path.join(root, 'uploads');
    tmpDir = path.join(root, 'tmp');
    fs.mkdirSync(tmpDir);

    const app = express();

    app.post('/admin/uploads', createUploadHandler({ uploadsDir, tmpDir }));

    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', resolve);
    });

    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });

  const upload = (bytes, filename = 'image.png', type = 'image/png') => {
    const body = new FormData();

    body.append('file', new Blob([bytes], { type }), filename);

    return fetch(`${base}/admin/uploads`, { method: 'POST', body });
  };

  const tempFiles = () => fs.readdirSync(tmpDir);

  it.each([
    ['png', PNG, 'image.png'],
    ['jpg', JPEG, 'photo.jpg'],
    ['gif', GIF, 'anim.gif'],
    ['webp', WEBP, 'pic.webp']
  ])(
    'accepts a real %s and stores it with a uuid name',
    async (ext, bytes, name) => {
      const response = await upload(bytes, name);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.url).toMatch(new RegExp(`^/uploads/[0-9a-f-]{36}\\.${ext}$`));

      const stored = path.join(uploadsDir, path.basename(json.url));
      expect(fs.readFileSync(stored).subarray(0, 4)).toEqual(
        bytes.subarray(0, 4)
      );
      expect(tempFiles()).toEqual([]);
    }
  );

  it('accepts a real png even when its name says .jpg', async () => {
    const response = await upload(PNG, 'actually-png.jpg', 'image/jpeg');

    expect(response.status).toBe(200);
    expect((await response.json()).url).toMatch(/\.png$/);
  });

  it('rejects a text file named .png with 400', async () => {
    const response = await upload(Buffer.from('just text'), 'x.png');
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toMatch(/only png/i);
    expect(tempFiles()).toEqual([]);
  });

  it('rejects an svg image with 400', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );
    const response = await upload(svg, 'icon.svg', 'image/svg+xml');

    expect(response.status).toBe(400);
    expect(tempFiles()).toEqual([]);
  });

  it('rejects an html file named .gif with 400', async () => {
    const response = await upload(
      Buffer.from('<!DOCTYPE html><p>x</p>'),
      'page.gif',
      'image/gif'
    );

    expect(response.status).toBe(400);
  });

  it('rejects a file over 5 MB with 413 and removes the temp file', async () => {
    const big = Buffer.alloc(MAX_UPLOAD_BYTES + 1024, 0);
    PNG.copy(big, 0);

    const response = await upload(big, 'big.png');
    const json = await response.json();

    expect(response.status).toBe(413);
    expect(json.error).toMatch(/too large/i);
    expect(tempFiles()).toEqual([]);
  });

  it('rejects a request with no file with 400', async () => {
    const body = new FormData();

    body.append('other', 'value');

    const response = await fetch(`${base}/admin/uploads`, {
      method: 'POST',
      body
    });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('No file uploaded');
  });
});
