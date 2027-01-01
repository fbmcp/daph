// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { label } from '../houses/words';

export const moment = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const day = (iso: string) =>
  new Date(iso + 'T00:00').toLocaleDateString(undefined, { dateStyle: 'medium' });

export const month = (iso: string) =>
  new Date(iso + 'T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/** A word as the database keeps it, such as `InProgress`, as people read it. */
export function plain(word: string | null): string {
  if (!word) return '';
  const parts = word.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  const known = label(parts);
  if (known !== parts) return known;
  const text = parts.replaceAll('-', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
