import debugSetup from 'debug';
import ejs from 'ejs';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeRow } from '../html/sanitize.js';

const debug = debugSetup('app/src/libs/static/index');

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

function assertSafeOutDir(outDir) {
  if (typeof outDir !== 'string' || outDir.trim() === '') {
    throw new Error('outDir is required');
  }

  const resolved = path.resolve(outDir);

  if (resolved === path.parse(resolved).root || resolved === PROJECT_ROOT) {
    throw new Error(`Refusing to clean outDir: ${resolved}`);
  }
}

function resolveView(theme, name) {
  const dirs = [].concat(theme.views || []);
  const dir = dirs.find(candidate =>
    fs.existsSync(path.join(candidate, `${name}.ejs`))
  );

  if (!dir) {
    throw new Error(`View not found: ${name}`);
  }

  return path.join(dir, `${name}.ejs`);
}

function isPublished(page) {
  return page.published === '1' || page.published === 'true';
}

// Newest first. ISO timestamps sort correctly as strings.
function byCreatedDesc(a, b) {
  return String(b.created).localeCompare(String(a.created));
}

// Fields with sanitize: 'html' are cleaned again here, so rows saved before the
// sanitizer existed are still safe in the static output.
function sanitizedFields(theme, tableName) {
  const table = (theme.dbTables || []).find(item => item.name === tableName);

  return table ? table.fields : [];
}

function renderLayout(theme, title, body) {
  return ejs.renderFile(path.join(theme.layouts, 'layoutBase.ejs'), {
    title,
    body
  });
}

export async function generate({ db, theme, outDir, siteTitle, uploadsDir }) {
  assertSafeOutDir(outDir);

  const rows = await db.get('pages');
  const pageFields = sanitizedFields(theme, 'pages');
  const pages = rows
    .filter(isPublished)
    .filter(page => {
      if (SLUG_PATTERN.test(String(page.slug))) {
        return true;
      }

      debug('skip invalid slug', page.slug);
      return false;
    })
    .map(page => sanitizeRow(page, pageFields));
  const listed = [...pages].sort(byCreatedDesc);

  // Render everything in memory first, so a failed render leaves outDir intact.
  const files = new Map();

  for (const page of pages) {
    const body = await ejs.renderFile(resolveView(theme, 'publicPage'), {
      page
    });
    files.set(
      `${page.slug}/index.html`,
      await renderLayout(theme, page.title, body)
    );
  }

  const homeBody = await ejs.renderFile(resolveView(theme, 'publicIndex'), {
    pages: listed
  });
  files.set('index.html', await renderLayout(theme, siteTitle, homeBody));

  await fs.promises.rm(outDir, { recursive: true, force: true });
  await fs.promises.mkdir(outDir, { recursive: true });

  if (theme.assets) {
    await fs.promises.cp(theme.assets, outDir, { recursive: true });
  }

  if (uploadsDir && fs.existsSync(uploadsDir)) {
    await fs.promises.cp(uploadsDir, path.join(outDir, 'uploads'), {
      recursive: true
    });
  }

  for (const [file, html] of files) {
    const target = path.join(outDir, file);

    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, html);
  }

  debug('generated', pages.length, 'pages into', outDir);

  return { pages: pages.length, outDir };
}
