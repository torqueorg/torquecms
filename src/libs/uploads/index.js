import debugSetup from 'debug';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import formidable from 'formidable';
import { v7 as uuid } from 'uuid';

export { resolveUploadsDir } from './paths.js';

const debug = debugSetup('app/src/libs/uploads');

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

// Type is decided by the first bytes of the file, never by its name or the
// mimetype the browser sends. SVG and HTML have no magic bytes, so they fail.
const SIGNATURES = [
  {
    ext: 'png',
    test: b =>
      b.length >= 4 &&
      b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  },
  {
    ext: 'jpg',
    test: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  },
  {
    ext: 'gif',
    test: b => b.length >= 4 && b.subarray(0, 4).toString('latin1') === 'GIF8'
  },
  {
    ext: 'webp',
    test: b =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('latin1') === 'RIFF' &&
      b.subarray(8, 12).toString('latin1') === 'WEBP'
  }
];

export function detectImageType(buffer) {
  const match = SIGNATURES.find(signature => signature.test(buffer));

  return match ? match.ext : null;
}

async function readHead(filepath) {
  const handle = await fs.promises.open(filepath, 'r');

  try {
    const buffer = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buffer, 0, 16, 0);

    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

// Returns an Express handler for POST /admin/uploads. Mount it behind auth.
// The temp file is removed before the response is sent, so a client that
// reads the response can rely on the cleanup.
export function createUploadHandler({
  uploadsDir,
  tmpDir = os.tmpdir(),
  maxFileSize = MAX_UPLOAD_BYTES
}) {
  return async function uploadHandler(req, res) {
    const outcome = await storeUpload(req, { uploadsDir, tmpDir, maxFileSize });

    if (outcome.error) {
      return sendError(res, outcome.status, outcome.error);
    }

    return res.json({ url: outcome.url });
  };
}

async function storeUpload(req, { uploadsDir, tmpDir, maxFileSize }) {
  // Every temp file formidable creates is recorded here. When the parser fails
  // (for example on size), it does not return the partial file, so the cleanup
  // below removes the whole list.
  const tempPaths = [];

  try {
    const form = formidable({
      maxFiles: 1,
      maxFileSize,
      maxTotalFileSize: maxFileSize,
      uploadDir: tmpDir,
      keepExtensions: false,
      multiples: false,
      filename: () => {
        const name = `upload-${uuid()}.part`;

        tempPaths.push(path.join(tmpDir, name));
        return name;
      }
    });
    const [, files] = await form.parse(req);
    const file = files.file && files.file[0];

    if (!file) {
      return { status: 400, error: 'No file uploaded' };
    }

    const ext = detectImageType(await readHead(file.filepath));

    if (!ext) {
      return {
        status: 400,
        error: 'Only PNG, JPEG, GIF and WebP images are allowed'
      };
    }

    const name = `${uuid()}.${ext}`;

    await fs.promises.mkdir(uploadsDir, { recursive: true });
    await fs.promises.copyFile(
      file.filepath,
      path.join(uploadsDir, name),
      fs.constants.COPYFILE_EXCL
    );

    return { status: 200, url: `/uploads/${name}` };
  } catch (err) {
    debug('upload failed', err.message, err.code, err.httpCode);

    if (err.httpCode === 413) {
      return { status: 413, error: 'File is too large (max 5 MB)' };
    }

    if (err.httpCode && err.httpCode < 500) {
      return { status: err.httpCode, error: 'Invalid upload' };
    }

    return { status: 500, error: 'Upload failed' };
  } finally {
    await Promise.all(
      tempPaths.map(tempPath => fs.promises.rm(tempPath, { force: true }))
    );
  }
}

export default createUploadHandler;
