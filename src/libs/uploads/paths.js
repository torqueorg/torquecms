import path from 'node:path';

// Shared by src/index.js (server) and example/build.js (static build), so both
// read and write the same folder for a given database path.
export function resolveUploadsDir(dbPath) {
  return path.join(path.dirname(path.resolve(dbPath)), 'uploads');
}

export default resolveUploadsDir;
