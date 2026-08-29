# Launchpad

A grid application launcher for macOS, in the spirit of the Launchpad that
shipped with older versions of OS X — and a diagnostic tool for the problem
that prompted it: **applications that sit in `/Applications` but never appear
in the apps search.**

## Why apps go missing from search

macOS search does not read the Applications folder. It queries the **Spotlight
index**, and an app is only in that index if `mdworker` successfully imported
it. Several ordinary situations stop that happening:

| Cause | Effect |
| --- | --- |
| Indexing disabled on the volume | Nothing on the disk is searchable |
| `Info.plist` missing or malformed | The bundle is not recognised as an app |
| No `CFBundleIdentifier` | Launch Services will not register it |
| `com.apple.quarantine` still set | Indexed inconsistently; warns on launch |
| Ad-hoc or absent code signature | Gatekeeper treats it as unidentified |
| Copied in while indexing was busy | Silently skipped, never retried |

The last four are common in apps you build yourself, which is why a
self-produced app can be present on disk and invisible to search.

Launchpad addresses this from both ends:

1. **It does not use Spotlight.** The app list comes from walking the
   filesystem, so an app appears the moment it exists on disk, whatever the
   index thinks.
2. **It explains each omission.** Right-click any app to see whether it is
   indexed, whether it is quarantined, how it is signed, and the exact command
   that fixes each problem found.

## Features

- Paged icon grid with page dots, in the original Launchpad style.
- Fuzzy search — `ppt` finds PowerPoint — ranked by word-boundary and prefix
  matches, with the matched characters highlighted.
- Full keyboard control: type to filter, arrows to move, <kbd>Enter</kbd> to
  launch, <kbd>Esc</kbd> to clear.
- <kbd>Option</kbd>+<kbd>Space</kbd> global shortcut to summon or dismiss.
- Per-app diagnostics with copy-to-clipboard fix commands.
- A banner when Spotlight indexing is off machine-wide.
- Real icons extracted from each bundle, cached on disk between runs.

## How the scan works

`electron/lib/scanner.js` walks `/Applications`, `/System/Applications`,
`~/Applications` and the other conventional locations to a depth of four,
collecting `*.app` bundles. Three details matter:

- **It stops at a `.app`** rather than descending, so the login-item helpers
  nested inside an app are not reported as separate applications.
- **It resolves symlinks and de-duplicates by real path**, preferring the
  bundle itself over an alias pointing at it.
- **It keeps bundles whose metadata is unreadable**, flagging them instead of
  skipping them — those are precisely the apps Spotlight is hiding.

Metadata is read with `plutil`, which handles binary `Info.plist` files.
XML-only parsers silently fail on those, which is itself a common reason
naive scanners miss apps.

Icons come from `CFBundleIconFile`, falling back to any `.icns` in
`Contents/Resources`, then to a Quick Look thumbnail (which covers modern apps
whose icon lives in a compiled `Assets.car` with no `.icns` at all), then to a
lettered tile.

## Getting started

```bash
npm install
npm run dev      # Vite + Electron
```

| Script | Description |
| --- | --- |
| `npm run dev` | Renderer and Electron in development |
| `npm run build` | Typecheck and build the renderer |
| `npm run typecheck` | TypeScript only |
| `npm test` | Scanner and search unit tests |
| `npm run package` | Build a distributable via electron-builder |
| `npm run package:local` | Package, then ad-hoc sign so it opens locally |
| `npm run sign:local` | Ad-hoc sign an existing .app (fixes "damaged") |

## "…is damaged and can't be opened. You should move it to the Bin."

This is macOS refusing a locally-built app. The wording is misleading — the
bundle is almost never corrupt. It means Gatekeeper found no signature it
trusts, usually one of:

- the app still carries `com.apple.quarantine` from being downloaded or copied;
- it is unsigned, and on Apple Silicon an unsigned binary cannot launch at all;
- it *is* signed, but the seal is stale because a nested helper changed after
  the outer bundle was signed.

Fix a build you already have:

```bash
npm run sign:local -- /path/to/Launchpad.app
```

or by hand:

```bash
xattr -dr com.apple.quarantine /path/to/Launchpad.app
codesign --force --deep --sign - /path/to/Launchpad.app
```

`scripts/sign-local.sh` does this more carefully than `--deep` does: it signs
nested code **inner-most first**, because signing a container before its
contents invalidates the outer seal as soon as each inner signature is
written — a common way to end up with a signature that verifies as broken.

To stop it happening at all, build with:

```bash
npm run package:local
```

which packages and then ad-hoc signs in one step.

### Ad-hoc is enough to run, not to ship

An ad-hoc signature (`--sign -`) satisfies the loader on the machine that made
it. `spctl` will still reject it, and so will any other Mac. For distribution
you need a Developer ID certificate and notarisation:

```bash
export APPLE_ID="you@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
export APPLE_TEAM_ID="XXXXXXXXXX"
npm run package        # electron-builder signs and notarises when these are set
```

The `mac.hardenedRuntime` and entitlements in `package.json` exist for that
path — notarisation requires the hardened runtime, and Electron requires the
three JIT entitlements in `build/entitlements.mac.plist` or it crashes on
launch under it.

## Making your own apps searchable

If you ship Electron apps, the packaging config decides whether macOS will
index them. At minimum set an identifier, a category and a real signature:

```jsonc
"build": {
  "appId": "co.uk.drof.yourapp",        // becomes CFBundleIdentifier
  "productName": "Your App",
  "mac": {
    "category": "public.app-category.productivity",
    "hardenedRuntime": true,
    "gatekeeperAssess": false
  }
}
```

Then sign with a Developer ID certificate and notarise. An app that is
notarised, signed and carries a valid `Info.plist` is indexed reliably; one
that is ad-hoc signed with no category frequently is not.

To force a re-import of something already installed:

```bash
sudo mdimport -f /Applications/Your\ App.app
```

## Platform note

The scanning, icon and diagnostic layers call `plutil`, `sips`, `qlmanage`,
`mdls`, `mdutil`, `xattr` and `codesign`, so they are macOS-only. The
renderer, the search ranking and the scanner's traversal logic are portable
and covered by the test suite, which runs anywhere.
