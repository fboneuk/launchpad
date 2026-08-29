import type { AppEntry } from '../types';

export interface Match {
  score: number;
  /** Indices in the display name that matched, for highlighting. */
  positions: number[];
}

const SEPARATORS = new Set([' ', '-', '_', '.', '/', '(', ')', '+']);

function isBoundary(text: string, index: number): boolean {
  if (index === 0) return true;
  const previous = text[index - 1];
  if (SEPARATORS.has(previous)) return true;
  // camelCase hump: the "C" in "VSCode" should behave like a word start.
  return previous === previous.toLowerCase() && text[index] !== text[index].toLowerCase();
}

/**
 * Subsequence match with positional scoring.
 *
 * Every query character must appear in order, which is what lets "ppt" find
 * "PowerPoint" — the behaviour people actually expect from a launcher and the
 * thing plain substring search cannot do. Score rewards matches at word
 * starts and runs of consecutive characters, so the intuitive result ranks
 * first rather than merely any result that happens to contain the letters.
 */
export function fuzzyMatch(query: string, text: string): Match | null {
  if (!query) return { score: 0, positions: [] };

  const needle = query.toLowerCase();
  const haystack = text.toLowerCase();

  const positions: number[] = [];
  let score = 0;
  let cursor = 0;
  let previousIndex = -1;

  for (const character of needle) {
    const index = haystack.indexOf(character, cursor);
    if (index === -1) return null;

    if (isBoundary(text, index)) score += 12;
    if (index === previousIndex + 1) score += 8;
    // Later matches are weaker, but never negative enough to invert a strong
    // boundary match on a long name.
    score += Math.max(0, 6 - index * 0.1);

    positions.push(index);
    previousIndex = index;
    cursor = index + 1;
  }

  if (haystack.startsWith(needle)) score += 40;
  else if (haystack.includes(needle)) score += 20;

  // Prefer the shorter of two otherwise equal names ("Mail" over "Mailbird").
  score -= text.length * 0.05;

  return { score, positions };
}

export interface ScoredApp {
  app: AppEntry;
  positions: number[];
}

/**
 * Rank apps against a query, matching the bundle identifier as a fallback so
 * "com.apple" or a vendor prefix finds a whole suite.
 */
export function searchApps(apps: AppEntry[], query: string): ScoredApp[] {
  const trimmed = query.trim();
  if (!trimmed) return apps.map((app) => ({ app, positions: [] }));

  const scored: Array<ScoredApp & { score: number }> = [];

  for (const app of apps) {
    const nameMatch = fuzzyMatch(trimmed, app.name);
    if (nameMatch) {
      scored.push({ app, positions: nameMatch.positions, score: nameMatch.score });
      continue;
    }

    if (app.bundleId) {
      const idMatch = fuzzyMatch(trimmed, app.bundleId);
      // Identifier hits are real but weaker signals than a name hit.
      if (idMatch) scored.push({ app, positions: [], score: idMatch.score - 30 });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.app.name.localeCompare(b.app.name))
    .map(({ app, positions }) => ({ app, positions }));
}
