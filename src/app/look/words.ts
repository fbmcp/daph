// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { FieldMeta } from '../core/dataset';

/** An empty choice in the URL, where a missing one means "the first sensible one". */
export const NONE = '-';

/** "room_revenue" as "Room revenue". */
export function words(name: string): string {
  const s = name.replace(/[-_]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : name;
}

/** A field as people read it: its label, else its name in words. */
export function fieldWords(name: string, meta?: Record<string, FieldMeta>): string {
  return meta?.[name]?.label?.trim() || words(name);
}

/** The same inside a sentence: small letters, but abbreviations such as ADR and RevPAR stay as they are. */
export function fieldPhrase(name: string, meta?: Record<string, FieldMeta>): string {
  return fieldWords(name, meta)
    .split(' ')
    .map((w) => (/[A-Z].*[A-Z]/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}
