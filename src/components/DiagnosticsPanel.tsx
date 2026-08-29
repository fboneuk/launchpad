import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Copy, FolderOpen, X } from 'lucide-react';
import { bridge } from '../lib/api';
import type { AppDiagnostics, AppEntry, Issue } from '../types';

interface Props {
  app: AppEntry;
  onClose: () => void;
}

function IssueRow({ issue }: { issue: Issue }) {
  const [copied, setCopied] = useState(false);
  // A fix is only worth a copy button when it is an actual command.
  const isCommand = /^(sudo |xattr |mdutil |mdimport |codesign )/.test(issue.fix);

  return (
    <div
      className={clsx(
        'rounded-xl border p-3',
        issue.severity === 'error'
          ? 'border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30'
          : 'border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30'
      )}
    >
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{issue.title}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{issue.detail}</p>

      <div className="mt-2 flex items-start gap-2">
        <code className="flex-1 break-all rounded-lg bg-slate-900/90 px-2 py-1.5 text-[11px] text-slate-100">
          {issue.fix}
        </code>
        {isCommand && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(issue.fix);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-white/60 hover:text-slate-800 dark:hover:bg-white/10"
            title="Copy command"
          >
            {copied ? <CheckCircle2 size={14} /> : <Copy size={14} />}
          </button>
        )}
      </div>
    </div>
  );
}

export function DiagnosticsPanel({ app, onClose }: Props) {
  const [result, setResult] = useState<AppDiagnostics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);

    bridge()
      .diagnoseApp(app.path)
      .then((value) => {
        if (!cancelled) setResult(value);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      });

    return () => {
      cancelled = true;
    };
  }, [app.path]);

  return (
    <aside className="flex h-full w-96 shrink-0 flex-col border-l border-black/10 bg-white/70 backdrop-blur dark:border-white/10 dark:bg-slate-900/70">
      <header className="flex items-start justify-between gap-2 border-b border-black/5 p-4 dark:border-white/10">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{app.name}</h2>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {app.bundleId ?? 'no bundle identifier'}
            {app.version ? ` · ${app.version}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-500 hover:bg-black/5 dark:hover:bg-white/10"
          aria-label="Close diagnostics"
        >
          <X size={16} />
        </button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <button
          type="button"
          onClick={() => void bridge().reveal(app.path)}
          className="flex w-full items-center gap-2 rounded-xl border border-black/10 px-3 py-2 text-xs text-slate-700 hover:bg-white/70 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
        >
          <FolderOpen size={14} />
          <span className="truncate">{app.path}</span>
        </button>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        {!result && !error && (
          <p className="text-xs text-slate-500 dark:text-slate-400">Checking Spotlight, quarantine and signature…</p>
        )}

        {result && (
          <>
            <div className="flex items-center gap-2 rounded-xl border border-black/10 px-3 py-2 dark:border-white/10">
              {result.indexed ? (
                <CheckCircle2 size={16} className="text-emerald-500" />
              ) : (
                <AlertTriangle size={16} className="text-red-500" />
              )}
              <span className="text-xs text-slate-700 dark:text-slate-200">
                {result.indexed ? 'Present in the Spotlight index' : 'Missing from the Spotlight index'}
              </span>
            </div>

            {result.issues.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No problems found — this app should appear in search normally.
              </p>
            ) : (
              result.issues.map((issue) => <IssueRow key={issue.id} issue={issue} />)
            )}

            {result.signature.authority && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Signed by {result.signature.authority}
              </p>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
