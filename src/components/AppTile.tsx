import clsx from 'clsx';
import { AlertTriangle } from 'lucide-react';
import { useIcon } from '../lib/useIcon';
import type { AppEntry } from '../types';

interface Props {
  app: AppEntry;
  /** Matched character indices, for highlighting the search term. */
  positions: number[];
  selected: boolean;
  onLaunch: () => void;
  onInspect: () => void;
}

/** Render the name with matched characters emphasised. */
function Highlighted({ text, positions }: { text: string; positions: number[] }) {
  if (positions.length === 0) return <>{text}</>;

  const marked = new Set(positions);
  return (
    <>
      {[...text].map((character, index) =>
        marked.has(index) ? (
          <span key={index} className="text-sky-600 dark:text-sky-300">
            {character}
          </span>
        ) : (
          <span key={index}>{character}</span>
        )
      )}
    </>
  );
}

export function AppTile({ app, positions, selected, onLaunch, onInspect }: Props) {
  const icon = useIcon(app.path);

  return (
    <button
      type="button"
      onClick={onLaunch}
      onContextMenu={(event) => {
        event.preventDefault();
        onInspect();
      }}
      title={app.path}
      className={clsx(
        'group flex w-full flex-col items-center gap-2 rounded-2xl px-2 py-4 text-center',
        'transition focus:outline-none',
        selected
          ? 'bg-white/70 ring-2 ring-sky-400 dark:bg-white/10'
          : 'hover:bg-white/50 dark:hover:bg-white/5'
      )}
    >
      <span className="relative">
        {icon ? (
          <img
            src={icon}
            alt=""
            draggable={false}
            className="h-16 w-16 rounded-xl object-contain drop-shadow-sm transition group-active:scale-95"
          />
        ) : (
          // No extractable icon — a lettered tile beats an empty square.
          <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-gradient-to-br from-slate-300 to-slate-400 text-2xl font-semibold text-white dark:from-slate-600 dark:to-slate-700">
            {app.name.charAt(0).toUpperCase()}
          </span>
        )}

        {!app.metadataOk && (
          <span
            className="absolute -right-1 -top-1 rounded-full bg-amber-500 p-0.5 text-white"
            title="Info.plist unreadable — this app cannot be indexed by Spotlight"
          >
            <AlertTriangle size={12} />
          </span>
        )}
      </span>

      <span className="line-clamp-2 text-xs font-medium leading-tight text-slate-700 dark:text-slate-200">
        <Highlighted text={app.name} positions={positions} />
      </span>
    </button>
  );
}
