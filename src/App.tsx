import { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, RefreshCw, Search, Stethoscope } from 'lucide-react';
import { AppTile } from './components/AppTile';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { bridge, hasBridge } from './lib/api';
import { searchApps } from './lib/search';
import type { AppEntry, SystemDiagnostics } from './types';

const COLUMNS = 7;
const ROWS = 5;
const PAGE_SIZE = COLUMNS * ROWS;

function chunk<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [[]];
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    pages.push(items.slice(index, index + size));
  }
  return pages;
}

export default function App() {
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [page, setPage] = useState(0);
  const [inspecting, setInspecting] = useState<AppEntry | null>(null);
  const [system, setSystem] = useState<SystemDiagnostics | null>(null);
  const [scanning, setScanning] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!hasBridge()) {
      setError('Run through Electron (npm run dev) — the app list needs filesystem access.');
      setScanning(false);
      return;
    }

    setScanning(true);
    setError(null);
    try {
      const [found, health] = await Promise.all([
        bridge().scan(),
        bridge().diagnoseSystem(),
      ]);
      setApps(found);
      setSystem(health);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const results = useMemo(() => searchApps(apps, query), [apps, query]);
  const pages = useMemo(() => chunk(results, PAGE_SIZE), [results]);

  // A narrowed result set can leave the cursor or page pointing past the end.
  useEffect(() => {
    setSelected(0);
    setPage(0);
  }, [query]);

  const launch = useCallback((app: AppEntry) => {
    void bridge()
      .launch(app.path)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)));
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (inspecting) setInspecting(null);
        else setQuery('');
        return;
      }

      if (event.key === 'Enter') {
        const app = results[selected]?.app;
        if (app) launch(app);
        return;
      }

      const deltas: Record<string, number> = {
        ArrowRight: 1,
        ArrowLeft: -1,
        ArrowDown: COLUMNS,
        ArrowUp: -COLUMNS,
      };
      const delta = deltas[event.key];
      if (delta === undefined) return;

      event.preventDefault();
      setSelected((current) => {
        const next = Math.min(Math.max(current + delta, 0), Math.max(results.length - 1, 0));
        setPage(Math.floor(next / PAGE_SIZE));
        return next;
      });
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [results, selected, launch, inspecting]);

  const current = pages[page] ?? [];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200 dark:from-slate-900 dark:via-slate-950 dark:to-black">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 px-6 pb-2 pt-10" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}>
          <div
            className="relative flex-1"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          >
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${apps.length} applications…`}
              className="w-full rounded-full border border-black/10 bg-white/70 py-2 pl-9 pr-3 text-sm text-slate-800 shadow-sm outline-none placeholder:text-slate-400 focus:border-sky-400 dark:border-white/10 dark:bg-white/10 dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={() => void refresh()}
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            className="rounded-full border border-black/10 bg-white/70 p-2 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-white/10 dark:text-slate-300"
            title="Rescan applications"
          >
            <RefreshCw size={16} className={scanning ? 'animate-spin' : undefined} />
          </button>
        </header>

        {system && !system.indexingEnabled && (
          <div className="mx-6 mb-2 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>
              Spotlight indexing is off for this volume, which is why apps are missing from search.
              Launchpad still lists them because it reads the filesystem directly. Re-enable with{' '}
              <code className="rounded bg-black/10 px-1">sudo mdutil -i on /</code>
            </span>
          </div>
        )}

        {error && (
          <p className="mx-6 mb-2 rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        <main className="flex-1 overflow-hidden px-6">
          {scanning && apps.length === 0 ? (
            <p className="pt-20 text-center text-sm text-slate-500">Scanning for applications…</p>
          ) : results.length === 0 ? (
            <p className="pt-20 text-center text-sm text-slate-500">No applications match “{query}”.</p>
          ) : (
            <div className="grid grid-cols-7 gap-x-2 gap-y-4 pt-2">
              {current.map(({ app, positions }, index) => (
                <AppTile
                  key={app.id}
                  app={app}
                  positions={positions}
                  selected={page * PAGE_SIZE + index === selected}
                  onLaunch={() => launch(app)}
                  onInspect={() => setInspecting(app)}
                />
              ))}
            </div>
          )}
        </main>

        <footer className="flex items-center justify-between px-6 py-4">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {results.length} of {apps.length} · right-click an app to diagnose
          </span>

          {pages.length > 1 && (
            <div className="flex items-center gap-1.5">
              {pages.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setPage(index)}
                  aria-label={`Page ${index + 1}`}
                  className={clsx(
                    'h-1.5 w-1.5 rounded-full transition',
                    index === page ? 'bg-slate-700 dark:bg-slate-200' : 'bg-slate-400/50'
                  )}
                />
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setInspecting(results[selected]?.app ?? null)}
            disabled={results.length === 0}
            className="flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400"
          >
            <Stethoscope size={13} />
            Diagnose selected
          </button>
        </footer>
      </div>

      {inspecting && <DiagnosticsPanel app={inspecting} onClose={() => setInspecting(null)} />}
    </div>
  );
}
