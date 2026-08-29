'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

/**
 * Read a plist as JSON using macOS's built-in plutil.
 *
 * Info.plist is often a *binary* plist, which the common XML-only npm parsers
 * silently fail on — a big reason naive scanners drop half the apps they find.
 * plutil handles both encodings and ships with the OS, so there is no
 * dependency and no format to guess at.
 *
 * Returns null when the file is missing or unparseable; callers treat that as
 * "bundle present but metadata unreadable" rather than "no app here".
 */
async function readPlist(file) {
  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/plutil',
      ['-convert', 'json', '-o', '-', file],
      { maxBuffer: 8 * 1024 * 1024 }
    );
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

module.exports = { readPlist };
