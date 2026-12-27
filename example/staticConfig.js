import path from 'node:path';
import { resolveUploadsDir } from '../src/libs/uploads/paths.js';

export const SITE_TITLE = 'EXAMPLE';

// Used by example/build.js and example/index.js (auto rebuild).
// Does not check DB_PATH: only example/build.js requires it.
export function buildGenerateArgs({ db, theme, dbPath, outDir }) {
  return {
    db,
    theme,
    outDir: path.resolve(
      outDir || path.join(import.meta.dirname, 'dist')
    ),
    siteTitle: SITE_TITLE,
    // Same folder the server uses for this DB_PATH, so uploaded images are copied.
    uploadsDir: resolveUploadsDir(dbPath)
  };
}
