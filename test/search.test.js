'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

/**
 * search.ts is TypeScript for the renderer, so compile it to a temporary
 * CommonJS module rather than duplicating the logic in the test.
 */
const outDir = path.join(__dirname, '.compiled');
execFileSync('npx', [
  'tsc',
  path.join(__dirname, '..', 'src', 'lib', 'search.ts'),
  '--module', 'commonjs',
  '--target', 'ES2022',
  '--skipLibCheck',
  // Pin rootDir so the emitted path stays predictable: search.ts imports
  // ../types, which would otherwise move the inferred root up a level.
  '--rootDir', path.join(__dirname, '..', 'src'),
  '--outDir', outDir,
]);

const { fuzzyMatch, searchApps } = require(path.join(outDir, 'lib', 'search.js'));

const app = (name, bundleId = null) => ({
  id: name, path: `/Applications/${name}.app`, name, bundleId,
  version: null, executable: null, iconFile: null, iconName: null,
  isAgent: false, metadataOk: true, modifiedAt: 0,
});

test('matches non-contiguous initials', () => {
  assert.ok(fuzzyMatch('ppt', 'PowerPoint'), 'initials should match across word boundaries');
  assert.equal(fuzzyMatch('zzz', 'PowerPoint'), null);
});

test('ranks a prefix match above a mid-word match', () => {
  const results = searchApps([app('Notability'), app('Notes')], 'note');
  assert.equal(results[0].app.name, 'Notes');
});

test('falls back to the bundle identifier', () => {
  const results = searchApps([app('Preview', 'com.apple.Preview')], 'com.apple');
  assert.equal(results.length, 1);
});

test('an empty query returns everything unfiltered', () => {
  const results = searchApps([app('A'), app('B')], '   ');
  assert.equal(results.length, 2);
});
