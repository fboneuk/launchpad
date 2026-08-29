export interface AppEntry {
  id: string;
  path: string;
  name: string;
  bundleId: string | null;
  version: string | null;
  executable: string | null;
  iconFile: string | null;
  iconName: string | null;
  isAgent: boolean;
  /** False when Info.plist could not be read — a prime cause of missing apps. */
  metadataOk: boolean;
  modifiedAt: number | null;
}

export type Severity = 'error' | 'warning';

export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  /** A shell command or a sentence describing the remedy. */
  fix: string;
}

export interface AppDiagnostics {
  indexed: boolean;
  quarantined: boolean;
  signature: { signed: boolean; adhoc: boolean; authority: string | null };
  issues: Issue[];
}

export interface SystemDiagnostics {
  indexingEnabled: boolean;
  raw: string;
  issues: Issue[];
}
