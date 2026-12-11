// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** Questions a user pinned, kept in this browser. The chat's empty state and the command bar offer them. */
const KEY = 'daph.savedQuestions';
export const MAX_SAVED = 12;

export function readSaved(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v)
      ? v.filter((q): q is string => typeof q === 'string').slice(0, MAX_SAVED)
      : [];
  } catch {
    return [];
  }
}

export function writeSaved(questions: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(questions.slice(0, MAX_SAVED)));
  } catch {
    // Storage full or blocked: the pin lasts until the tab closes.
  }
}

/** The list with `question` pinned (first) or unpinned. */
export function toggled(list: readonly string[], question: string): string[] {
  const q = question.trim();
  return list.includes(q) ? list.filter((x) => x !== q) : [q, ...list].slice(0, MAX_SAVED);
}
