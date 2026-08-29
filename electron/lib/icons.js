'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const ICON_SIZE = 128;

/** Cache key ties the icon to the bundle's mtime so upgrades re-extract. */
function cacheKey(app) {
  return crypto
    .createHash('sha1')
    .update(`${app.path}:${app.modifiedAt ?? 0}:${ICON_SIZE}`)
    .digest('hex');
}

/** CFBundleIconFile is allowed to omit the extension, so add it if absent. */
function icnsCandidates(app) {
  const resources = path.join(app.path, 'Contents', 'Resources');
  const names = [app.iconFile, app.iconName, 'AppIcon', 'app'].filter(Boolean);

  const candidates = [];
  for (const name of names) {
    const withExt = name.endsWith('.icns') ? name : `${name}.icns`;
    candidates.push(path.join(resources, withExt));
  }
  return candidates;
}

async function firstExisting(paths) {
  for (const candidate of paths) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      /* try the next candidate */
    }
  }
  return null;
}

/** Last resort before Quick Look: any .icns sitting in Resources. */
async function anyIcnsInResources(app) {
  const resources = path.join(app.path, 'Contents', 'Resources');
  try {
    const entries = await fs.readdir(resources);
    const icns = entries.find((entry) => entry.endsWith('.icns'));
    return icns ? path.join(resources, icns) : null;
  } catch {
    return null;
  }
}

/**
 * Render an icon via Quick Look.
 *
 * Modern apps ship their icon inside a compiled asset catalog (Assets.car)
 * with only CFBundleIconName in Info.plist — there is no .icns to read, and a
 * scanner that only looks for .icns shows a blank tile. qlmanage asks the OS
 * for the same image Finder draws, which covers those.
 */
async function quickLookIcon(app, destination) {
  const outDir = path.dirname(destination);
  await execFileAsync(
    '/usr/bin/qlmanage',
    ['-t', '-s', String(ICON_SIZE), '-o', outDir, app.path],
    { timeout: 10_000 }
  );

  // qlmanage names its output "<bundle name>.png" rather than our target.
  const produced = path.join(outDir, `${path.basename(app.path)}.png`);
  await fs.rename(produced, destination);
}

/**
 * Return a data URL for the app's icon, or null if none could be produced.
 * Results are cached on disk; a cold scan of a few hundred apps is the only
 * time the conversions run.
 */
async function getIcon(app, cacheDir) {
  await fs.mkdir(cacheDir, { recursive: true });
  const target = path.join(cacheDir, `${cacheKey(app)}.png`);

  try {
    const cached = await fs.readFile(target);
    return `data:image/png;base64,${cached.toString('base64')}`;
  } catch {
    /* not cached yet */
  }

  const icns = (await firstExisting(icnsCandidates(app))) ?? (await anyIcnsInResources(app));

  try {
    if (icns) {
      await execFileAsync(
        '/usr/bin/sips',
        ['-s', 'format', 'png', '-Z', String(ICON_SIZE), icns, '--out', target],
        { timeout: 10_000 }
      );
    } else {
      await quickLookIcon(app, target);
    }
  } catch {
    // No icon is recoverable — the UI falls back to a lettered tile.
    return null;
  }

  try {
    const png = await fs.readFile(target);
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    return null;
  }
}

module.exports = { getIcon, ICON_SIZE };
