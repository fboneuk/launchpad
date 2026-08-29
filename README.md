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
