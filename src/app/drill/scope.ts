// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/**
 * One drilled value: the lens it came from and the value picked. The picks are the levels of the drill under the
 * workflow, in the order they were made: "source T-007 › school A".
 */
export interface Pick {
  lens: string;
  value: string;
}

/** The URL form of the picks: `lens=value` pairs split by `;`, each part percent-encoded. */
export function encodePicks(picks: readonly Pick[]): string | undefined {
  if (!picks.length) return undefined;
  return picks.map((p) => `${encodeURIComponent(p.lens)}=${encodeURIComponent(p.value)}`).join(';');
}

export function decodePicks(raw: string | undefined): Pick[] {
  if (!raw) return [];
  const out: Pick[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      const lens = decodeURIComponent(part.slice(0, i));
      const value = decodeURIComponent(part.slice(i + 1));
      if (!lens || !value || seen.has(lens)) continue;
      seen.add(lens);
      out.push({ lens, value });
    } catch {
      // A malformed link drops that level, not the page.
    }
  }
  return out;
}

/** Adds a level. Picking again on the same lens replaces its value, and drops nothing else. */
export function addPick(picks: readonly Pick[], pick: Pick): Pick[] {
  const i = picks.findIndex((p) => p.lens === pick.lens);
  if (i < 0) return [...picks, pick];
  return picks.map((p, j) => (j === i ? pick : p));
}

/** Goes back up to a level: it and everything picked after it are dropped. */
export function removePick(picks: readonly Pick[], lens: string): Pick[] {
  const i = picks.findIndex((p) => p.lens === lens);
  return i < 0 ? [...picks] : picks.slice(0, i);
}
