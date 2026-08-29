'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { readPlist } = require('./plist');
const { mapLimit } = require('./limit');

/**
 * Every place macOS conventionally keeps applications.
 *
 * Spotlight can be told to skip any of these (Privacy list, a
 * .metadata_never_index marker, an unindexed volume), which is exactly how an
 * app ends up installed-but-unsearchable. We read the directories directly, so
 * the index's opinion never matters.
 */
function defaultRoots() {
  const home = os.homedir();
  return [
    '/Applications',
    '/System/Applications',
    '/Developer/Applications',
    '/Network/Applications',
    path.join(home, 'Applications'),
    path.join(home, 'Developer', 'Applications'),
  ];
}

/** Directories that never contain user-facing apps but are expensive to walk. */
const SKIP_DIRECTORIES = new Set([
  'Contents',
  'Frameworks',
  'node_modules',
  '.git',
  'Library',
]);

const MAX_DEPTH = 4;

/**
 * Walk a root collecting .app bundles.
 *
 * A .app is a directory, so the walk must stop at one rather than descend —
 * otherwise every helper and login item nested inside an app
 * (Contents/Library/LoginItems/*.app) is reported as a separate application.
 * `seen` holds resolved real paths so a symlinked directory cannot loop.
 */
async function walk(dir, depth, seen, out) {
  if (depth > MAX_DEPTH) return;

  let real;
  try {
    real = await fs.realpath(dir);
  } catch {
    return;
  }
  if (seen.has(real)) return;
  seen.add(real);

  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (error) {
    // A permissions failure on one directory must not abort the whole scan;
    // macOS guards several app locations (TCC) and returns EPERM/EACCES.
    if (['EACCES', 'EPERM', 'ENOENT', 'ELOOP'].includes(error.code)) return;
    throw error;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);

    if (entry.name.endsWith('.app')) {
      out.push(full);
      continue;
    }

    // Follow symlinked directories too: /Applications commonly contains links.
    let isDirectory = entry.isDirectory();
    if (entry.isSymbolicLink()) {
      try {
        isDirectory = (await fs.stat(full)).isDirectory();
      } catch {
        isDirectory = false;
      }
    }

    if (!isDirectory) continue;
    if (entry.name.startsWith('.')) continue;
    if (SKIP_DIRECTORIES.has(entry.name)) continue;

    await walk(full, depth + 1, seen, out);
  }
}

/** Human-facing name, preferring what the bundle says over its filename. */
function displayName(info, bundlePath) {
  const fromPlist = info?.CFBundleDisplayName || info?.CFBundleName;
  if (typeof fromPlist === 'string' && fromPlist.trim()) return fromPlist.trim();
  return path.basename(bundlePath, '.app');
}

/**
 * Describe one bundle. Metadata is best-effort by design: an app with a
 * missing or broken Info.plist is precisely the kind Spotlight hides, so it
 * still gets listed — with `metadataOk: false` to drive the diagnostics view.
 */
async function describe(bundlePath) {
  const infoPath = path.join(bundlePath, 'Contents', 'Info.plist');
  const info = await readPlist(infoPath);

  let modifiedAt = null;
  try {
    modifiedAt = (await fs.stat(bundlePath)).mtimeMs;
  } catch {
    /* unreadable bundle; keep it listed anyway */
  }

  return {
    id: bundlePath,
    path: bundlePath,
    name: displayName(info, bundlePath),
    bundleId: info?.CFBundleIdentifier ?? null,
    version: info?.CFBundleShortVersionString ?? info?.CFBundleVersion ?? null,
    executable: info?.CFBundleExecutable ?? null,
    iconFile: info?.CFBundleIconFile ?? null,
    iconName: info?.CFBundleIconName ?? null,
    // LSUIElement apps are agents with no Dock presence — not launchable tiles.
    isAgent: info?.LSUIElement === true || info?.LSUIElement === 1 || info?.LSUIElement === '1',
    metadataOk: info !== null,
    modifiedAt,
  };
}

/**
 * Find every application on the machine.
 *
 * De-duplicates by resolved path, because /Applications frequently holds
 * symlinks to bundles that also live elsewhere.
 */
async function scanApplications({ roots = defaultRoots(), includeAgents = false } = {}) {
  const found = [];
  const seen = new Set();

  for (const root of roots) {
    await walk(root, 0, seen, found);
  }

  const unique = new Map();
  for (const bundlePath of found) {
    let real;
    try {
      real = await fs.realpath(bundlePath);
    } catch {
      real = bundlePath;
    }
    // Prefer the bundle itself over an alias pointing at it, so the tile shows
    // the application's own name rather than whatever the link was called.
    if (!unique.has(real) || bundlePath === real) unique.set(real, bundlePath);
  }

  const apps = await mapLimit([...unique.values()], 12, describe);
  const visible = includeAgents ? apps : apps.filter((app) => !app.isAgent);

  return visible.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

module.exports = { scanApplications, defaultRoots };
