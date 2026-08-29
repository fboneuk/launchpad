'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test, before, after } = require('node:test');

const { scanApplications } = require('../electron/lib/scanner');

let root;

/** Build a bundle, optionally with an Info.plist (XML, so plutil is optional). */
async function makeApp(bundlePath, info) {
  await fs.mkdir(path.join(bundlePath, 'Contents', 'Resources'), { recursive: true });
  if (info) {
    await fs.writeFile(path.join(bundlePath, 'Contents', 'Info.plist'), info);
  }
}

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'launchpad-test-'));

  await makeApp(path.join(root, 'Alpha.app'), '<plist></plist>');
  await makeApp(path.join(root, 'Beta.app'), null); // no Info.plist at all

  // A helper nested inside another app must not be reported separately.
  await makeApp(path.join(root, 'Alpha.app', 'Contents', 'Library', 'LoginItems', 'Helper.app'), null);

  // Apps organised into a vendor subfolder still need to be found.
  await makeApp(path.join(root, 'Vendor', 'Gamma.app'), null);

  // A symlink to an app already found must not produce a duplicate.
  await fs.symlink(path.join(root, 'Alpha.app'), path.join(root, 'Alpha Alias.app'));
});

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

test('finds bundles at the top level and in subfolders', async () => {
  const apps = await scanApplications({ roots: [root] });
  const names = apps.map((app) => app.name).sort();

  assert.deepEqual(names, ['Alpha', 'Beta', 'Gamma']);
});

test('does not descend into a .app bundle', async () => {
  const apps = await scanApplications({ roots: [root] });

  assert.equal(
    apps.some((app) => app.name === 'Helper'),
    false,
    'a login-item helper inside an app was reported as a separate application'
  );
});

test('deduplicates symlinks pointing at an already-found bundle', async () => {
  const apps = await scanApplications({ roots: [root] });

  assert.equal(apps.filter((app) => app.path.includes('Alpha')).length, 1);
});

test('still lists an app whose Info.plist is missing', async () => {
  const apps = await scanApplications({ roots: [root] });
  const beta = apps.find((app) => app.name === 'Beta');

  // This is the whole point: a broken bundle is what Spotlight hides, so the
  // launcher must show it rather than skip it.
  assert.ok(beta, 'app with no Info.plist was dropped from the scan');
  assert.equal(beta.metadataOk, false);
});

test('missing roots are ignored rather than throwing', async () => {
  const apps = await scanApplications({ roots: ['/definitely/not/here', root] });

  assert.ok(apps.length > 0);
});
