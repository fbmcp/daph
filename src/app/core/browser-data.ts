// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { INVITATION_KEY } from './invitation';
import { THEME_KEY } from './theme';

const USER_KEY = 'daph.user';
/** When the account of this browser's user is deleted. */
const LEAVES_KEY = 'daph.leaves';

/**
 * What the app keeps in this browser belongs to one user: the assistant's conversation, saved questions, the last page. When
 * somebody else signs in here, it goes. The theme is the browser's own, and an invitation waits for whoever signs in next.
 */
export function keepOnlyFor(userId: string): void {
  try {
    if (localStorage.getItem(USER_KEY) === userId) return;
    sessionStorage.clear();
    for (const key of Object.keys(localStorage))
      if (key !== THEME_KEY && key !== INVITATION_KEY) localStorage.removeItem(key);
    localStorage.setItem(USER_KEY, userId);
  } catch {
    // Storage is blocked, so there is nothing in it either.
  }
}

/** Remembers that the account goes, so that this browser forgets its user too; null: it stays. */
export function leavesAt(time: string | null): void {
  try {
    if (time) localStorage.setItem(LEAVES_KEY, time);
    else localStorage.removeItem(LEAVES_KEY);
  } catch {
    // Storage is blocked, so there is nothing in it either.
  }
}

/** Nobody is signed in: what belonged to a user whose account is deleted by now goes. */
export function forgetLeaver(): void {
  try {
    const time = localStorage.getItem(LEAVES_KEY);
    if (!time || Date.parse(time) > Date.now()) return;
    sessionStorage.clear();
    for (const key of Object.keys(localStorage))
      if (key !== THEME_KEY && key !== INVITATION_KEY) localStorage.removeItem(key);
  } catch {
    // The same.
  }
}

/** What only this visit needs. */
export function forgetVisit(): void {
  try {
    sessionStorage.clear();
  } catch {
    // Nothing to forget.
  }
}
