// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// An invitation to help with somebody's houses, from the link in the email until it is accepted. Signing in, or making an
// account first, leaves the portal and comes back, so the browser keeps it meanwhile.

export const INVITATION_KEY = 'daph.invitation';

/** As long as the service takes it. After that it is of no use to anyone. */
const LASTS_MS = 7 * 24 * 60 * 60 * 1000;

export function keepInvitation(token: string): void {
  try {
    localStorage.setItem(INVITATION_KEY, JSON.stringify({ token, at: Date.now() }));
  } catch {
    // Storage is blocked: the link in the email opens it again after signing in.
  }
}

/** The invitation that waits in this browser; null without one. */
export function waitingInvitation(): string | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(INVITATION_KEY) ?? 'null');
    const { token, at } = (kept ?? {}) as { token?: unknown; at?: unknown };
    if (typeof token === 'string' && typeof at === 'number' && Date.now() - at < LASTS_MS)
      return token;
  } catch {
    // Blocked, or not what was kept.
  }
  forgetInvitation();
  return null;
}

export function forgetInvitation(): void {
  try {
    localStorage.removeItem(INVITATION_KEY);
  } catch {
    // Nothing is kept where storage is blocked.
  }
}
