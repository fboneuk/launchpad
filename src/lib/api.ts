import type { AppDiagnostics, AppEntry, SystemDiagnostics } from '../types';

interface LaunchpadBridge {
  scan(options?: { includeAgents?: boolean; roots?: string[] }): Promise<AppEntry[]>;
  icon(appPath: string): Promise<string | null>;
  launch(appPath: string): Promise<boolean>;
  reveal(appPath: string): Promise<boolean>;
  diagnoseApp(appPath: string): Promise<AppDiagnostics>;
  diagnoseSystem(): Promise<SystemDiagnostics>;
  clearIconCache(): Promise<boolean>;
}

declare global {
  interface Window {
    launchpad?: LaunchpadBridge;
  }
}

/**
 * The preload bridge is absent when the UI runs in a plain browser (vite dev
 * without Electron). Failing loudly here beats a screen of undefined errors.
 */
export function bridge(): LaunchpadBridge {
  if (!window.launchpad) {
    throw new Error('Launchpad bridge unavailable — run the app through Electron (npm run dev).');
  }
  return window.launchpad;
}

export const hasBridge = (): boolean => Boolean(window.launchpad);
