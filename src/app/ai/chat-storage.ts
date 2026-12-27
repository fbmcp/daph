// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** The conversation is kept for this tab only: sessionStorage ends with it. */
const CHAT_KEY = 'daph.chat';

function keyFor(vertical?: string | null): string {
  return vertical ? `${CHAT_KEY}.${vertical}` : CHAT_KEY;
}

export function readChat(vertical?: string | null): string | null {
  try {
    return sessionStorage.getItem(keyFor(vertical));
  } catch {
    return null;
  }
}

export function writeChat(text: string, vertical?: string | null): void {
  try {
    sessionStorage.setItem(keyFor(vertical), text);
  } catch {
    // Storage full or blocked: the chat works, it just does not survive a reload.
  }
}

/** Forgets every saved vertical conversation, for sign-out. */
export function forgetChat(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k === CHAT_KEY || k?.startsWith(`${CHAT_KEY}.`)) keys.push(k);
    }
    for (const k of keys) sessionStorage.removeItem(k);
  } catch {
    // Nothing to forget.
  }
}
