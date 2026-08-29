'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

/** Run a command and hand back its streams without throwing on non-zero exit. */
async function run(file, args, options = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(file, args, { timeout: 10_000, ...options });
    return { ok: true, stdout: stdout ?? '', stderr: stderr ?? '' };
  } catch (error) {
    return {
      ok: false,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
      code: error.code,
    };
  }
}

/**
 * Is this bundle in the Spotlight index?
 *
 * mdls prints "(null)" for an attribute it has no record of. An app that is
 * on disk but answers (null) here is exactly the failure being diagnosed:
 * present in /Applications, absent from search.
 */
async function isIndexed(appPath) {
  const { ok, stdout } = await run('/usr/bin/mdls', ['-name', 'kMDItemDisplayName', appPath]);
  if (!ok) return false;
  return !stdout.includes('(null)');
}

async function hasQuarantineFlag(appPath) {
  const { ok, stdout } = await run('/usr/bin/xattr', ['-p', 'com.apple.quarantine', appPath]);
  return ok && stdout.trim().length > 0;
}

async function signatureState(appPath) {
  // codesign reports on stderr; --verbose=2 includes the signing authority.
  const { ok, stderr } = await run('/usr/bin/codesign', ['-dv', '--verbose=2', appPath]);
  if (!ok) return { signed: false, adhoc: false, authority: null };

  const adhoc = /Signature=adhoc/i.test(stderr);
  const authority = stderr.match(/Authority=(.+)/)?.[1]?.trim() ?? null;
  return { signed: !adhoc, adhoc, authority };
}

/**
 * Explain, for one app, why Spotlight may be ignoring it.
 *
 * Ordered by how often each actually causes the "installed but unsearchable"
 * symptom, so the first issue listed is the one worth trying first.
 */
async function diagnoseApp(app) {
  const [indexed, quarantined, signature] = await Promise.all([
    isIndexed(app.path),
    hasQuarantineFlag(app.path),
    signatureState(app.path),
  ]);

  const issues = [];

  if (!indexed) {
    issues.push({
      id: 'not-indexed',
      severity: 'error',
      title: 'Not in the Spotlight index',
      detail:
        'macOS has no metadata record for this bundle, so it cannot appear in Spotlight or the apps search — even though it is installed.',
      fix: `sudo mdimport -f ${JSON.stringify(app.path)}`,
    });
  }

  if (!app.metadataOk) {
    issues.push({
      id: 'bad-info-plist',
      severity: 'error',
      title: 'Info.plist missing or unreadable',
      detail:
        'Spotlight identifies an application by its Info.plist. If the file is absent, malformed, or lacks CFBundleIdentifier, the bundle is not treated as an app and is never indexed.',
      fix: 'Rebuild the app so Contents/Info.plist is valid and includes CFBundleIdentifier, CFBundleName and CFBundleExecutable.',
    });
  } else if (!app.bundleId) {
    issues.push({
      id: 'no-bundle-id',
      severity: 'error',
      title: 'No CFBundleIdentifier',
      detail:
        'The bundle has no identifier. Launch Services cannot register an app without one, which keeps it out of search results.',
      fix: 'Set CFBundleIdentifier in Info.plist (electron-builder: the "appId" field).',
    });
  }

  if (quarantined) {
    issues.push({
      id: 'quarantined',
      severity: 'warning',
      title: 'Quarantine flag set',
      detail:
        'The bundle still carries com.apple.quarantine from its download. Quarantined apps are indexed inconsistently and warn on launch.',
      fix: `xattr -dr com.apple.quarantine ${JSON.stringify(app.path)}`,
    });
  }

  if (signature.adhoc) {
    issues.push({
      id: 'adhoc-signature',
      severity: 'warning',
      title: 'Ad-hoc signature',
      detail:
        'The app is signed ad-hoc rather than with a Developer ID. Gatekeeper treats it as unidentified, which commonly accompanies missing search entries on apps you built yourself.',
      fix: 'Sign with a Developer ID certificate and notarise before distributing.',
    });
  } else if (!signature.signed) {
    issues.push({
      id: 'unsigned',
      severity: 'warning',
      title: 'Not code signed',
      detail:
        'No valid signature was found. Unsigned bundles are blocked by Gatekeeper and are frequently skipped by Launch Services registration.',
      fix: 'Sign with a Developer ID certificate and notarise before distributing.',
    });
  }

  return { indexed, quarantined, signature, issues };
}

/** Machine-wide checks that explain whole directories going missing at once. */
async function diagnoseSystem() {
  const status = await run('/usr/bin/mdutil', ['-s', '/']);
  const text = `${status.stdout}${status.stderr}`;
  const indexingEnabled = /Indexing enabled/i.test(text);

  const issues = [];
  if (!indexingEnabled) {
    issues.push({
      id: 'indexing-disabled',
      severity: 'error',
      title: 'Spotlight indexing is disabled on this volume',
      detail:
        'Nothing on the startup disk will appear in search until indexing is turned back on. This alone explains an entire Applications folder going missing from search.',
      fix: 'sudo mdutil -i on /',
    });
  }

  return { indexingEnabled, raw: text.trim(), issues };
}

module.exports = { diagnoseApp, diagnoseSystem };
