// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** The conversation is kept for this tab only: sessionStorage ends with it. */
const CHAT_KEY = 'daph.chat';

export function readChat(): string | null {
  try {
    return sessionStorage.getItem(CHAT_KEY);
  } catch {
    return null;
  }
}

export function writeChat(text: string): void {
  try {
    sessionStorage.setItem(CHAT_KEY, text);
  } catch {
    // Storage full or blocked: the chat works, it just does not survive a reload.
  }
}

/** Forgets the saved conversation, for sign-out. */
export function forgetChat(): void {
  try {
    sessionStorage.removeItem(CHAT_KEY);
  } catch {
    // Nothing to forget.
  }
}
